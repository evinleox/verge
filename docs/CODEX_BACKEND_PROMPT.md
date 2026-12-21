# Backend Implementation Spec for Codex (Golang)

Implement the production-grade Go backend inside `backend/` strictly matching `docs/API_CONTRACT.md` and compatible with `docker-compose.yml` and `.github/workflows/ci.yml`.

## Architecture & Packages
```text
backend/
├── cmd/server/main.go
├── internal/
│   ├── config/        # Env config (PORT, DB_PATH, GIT_REPO_ROOT, JWT_SECRET, SMTP_*, CORS_ORIGINS)
│   ├── db/            # SQLite (modernc.org/sqlite, zero-CGO) migrations & repository layer
│   ├── auth/          # JWT HS256, bcrypt hashing, crypto/rand 8-char password generator, RBAC & must_change_password middlewares
│   ├── ratelimit/     # Per-IP / per-account token-bucket rate limiter for login & passcode endpoints
│   ├── gitengine/     # Real Git Bare Repo engine (init bare repo, create Patchset commits, compute diffs, FF/Squash merge to protected branch)
│   ├── mailer/        # Formal HTML + plain-text SMTP email templates (Mailpit-compatible)
│   └── handlers/      # HTTP handlers matching docs/API_CONTRACT.md
├── Dockerfile         # Multi-stage alpine build exposing :8080 (with git installed)
├── go.mod
└── go.sum
```

## Mandatory Security & Business Rules
1. **No Hardcoded Admin Password**: On first boot, if `admin` does not exist, read `ADMIN_INITIAL_PASSWORD` from env; if empty, generate a cryptographically random 12-char password, store its `bcrypt` hash with `must_change_password = true`, and print it ONCE to stdout with a clear banner.
2. **Strict Role Isolation**:
   - `admin` may ONLY access `/api/v1/auth/*` and `/api/v1/admin/*`. Any access to `/api/v1/changes/*` or `/api/v1/settings/passcode` MUST return `403 Forbidden`.
   - Any user with `must_change_password = true` is blocked (`403 PASSWORD_CHANGE_REQUIRED`) on all routes except `GET /api/v1/auth/me` and `POST /api/v1/auth/change-password`.
   - `GET /api/v1/admin/users` MUST NEVER return password hashes or plaintext passwords. Plaintext initial/temporary 8-char passwords are returned ONLY once in `POST /api/v1/admin/users` and `POST /api/v1/admin/users/:account/reset-password`.
3. **Numeric Employee IDs & Dynamic Email Domain**:
   - Validate non-admin employee `account` strictly against `^\d+$`.
   - Persist `company_email_domain` in `org_settings` (default `company.com`), editable via `PUT /api/v1/admin/settings`.
   - Derive every employee email dynamically as `<account>@<company_email_domain>`.
4. **6-Character Alphanumeric Passcode + Rate Limiting**:
   - Validate passcode is exactly 6 ASCII alphanumeric chars containing at least 1 English letter AND at least 1 digit.
   - Apply rate limiting on `POST /api/v1/auth/login` and `POST /api/v1/changes` (passcode verification).
5. **Real Git Bare Repo Engine (`internal/gitengine`)**:
   - Initialize a real local bare repository under `GIT_REPO_ROOT/core-engine.git` with an initial `main` branch commit on first startup if missing.
   - Submitting a change creates a real Git commit under `refs/changes/<id>/v1`; Lead direct edits and applied suggestions create real commits `refs/changes/<id>/v2`, `v3`, etc.
   - `POST /api/v1/changes/:id/approve-merge` refuses if status is `rejected`, otherwise merges the latest Patchset commit into `refs/heads/<target_branch>` cleanly.
6. **Formal Corporate Email Notifications (`internal/mailer`)**:
   - Support both standard SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_TLS=true|false`) and Mailpit (unauthenticated when `SMTP_USER` is empty).
   - **Single-Mailbox Test Redirect (`SMTP_TEST_RECIPIENT`)**: When `SMTP_TEST_RECIPIENT` is non-empty (e.g. `test-inbox@example.com` in local `.env`), route the actual SMTP envelope `RCPT TO` to `SMTP_TEST_RECIPIENT` while prefixing the Subject with `[TEST -> <original_to>]` and preserving the intended `<employee_id>@<domain>` inside the formal email body. When empty (production), send directly to the real recipient.
   - Use `PUBLIC_URL` (e.g. `http://192.168.1.50:3000` or `https://review.company.com`) to render clickable review links inside emails.
   - Trigger formal HTML + plain-text emails on:
     - Change submitted (`To: Lead`, `CC: Author`)
     - Inline comment posted (`To: Author`)
     - Lead direct edit / suggestion applied (`To: Author`)
     - Change rejected (`To: Author`, `CC: Lead`)
     - Change approved & merged (`To: Author`, `CC: Lead`)
     - Employee created / password reset (`To: Employee`)
7. **Automated Tests**:
   - Write comprehensive `go test -race ./...` unit & HTTP integration tests covering: `admin` zero-code isolation (`403`), `must_change_password` lock, numeric ID validation, 6-char passcode validation, rate limiting, and real Git Patchset + Merge lifecycle.
