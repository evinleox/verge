# VERGE

[![CI](https://github.com/YOUR_USERNAME/verge/actions/workflows/ci.yml/badge.svg)](https://github.com/YOUR_USERNAME/verge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-D11F2D.svg)](LICENSE)
[![Go](https://img.shields.io/badge/Backend-Go%201.22+-00ADD8.svg)](docs/API_CONTRACT.md)
[![React](https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript-1D1D1F.svg)](frontend/)

**Minimalist Pre-Merge Code Review & Approval Gate Platform**

VERGE enforces mandatory Lead Programmer review before any commit reaches protected Git branches. Developers submit changes through a 6-character passcode-gated two-step flow; Lead Programmers inspect side-by-side diffs, post inline code suggestions, edit code directly in the browser to create new patchsets, request changes, or approve and merge into a real Git repository. Every critical event dispatches formal corporate emails directly to `<employee-id>@<company-domain>`.

> _Add a screenshot or 15s GIF of the Apple-style Red & White split-diff workspace here before publishing._

---

## Key Engineering Features

- **Apple-Inspired Red & White UI** — Serene light canvas (`#F5F5F7`), rounded floating cards, frosted glass topbar, pill segmented controls, and restrained crimson accents.
- **Tri-Lingual i18n (EN / 中文 / 日本語)** — Defaults to English with instant switching across all screens.
- **Strict Role & Permission Isolation** — No self-registration. The built-in `admin` account has **zero code/repository access** and manages only numeric Employee IDs, real names, one-time 8-character random passwords (forced reset on first login), and the organization email domain.
- **6-Character Alphanumeric Passcode Gate** — Lead Programmers configure a 6-character letter+digit passcode required for developer two-step submission confirmation, backed by server-side rate limiting.
- **Side-by-Side Diff, Inline Suggestions & Web Direct Edit** — Dedicated left (`Before`) and right (`After`) code blocks, applyable line suggestions, and direct browser edits that create real Git Patchset commits.
- **Formal Corporate Email Delivery (`<ID>@<domain>`)** — Automatic HTML + plain-text SMTP emails on submit, comment, direct edit, reject, merge, and account provisioning (paired with **Mailpit** in Docker Compose for zero-config local preview).

---

## Architecture

```mermaid
flowchart LR
    Dev["Developer (Numeric ID)"] -->|"2-Step Confirm + 6-Char Passcode"| FE["Frontend (React + TS + Tailwind)"]
    Lead["Lead Programmer"] -->|"Split Diff / Direct Edit / Approve"| FE
    Admin["Admin (Isolated)"] -->|"User CRUD & Email Domain Config"| FE
    FE -->|"REST API (/api/v1)"| BE["Go Backend (JWT + bcrypt + Rate Limit)"]
    BE -->|"Bare Repo / Patchsets / Merge"| Git["Git Engine"]
    BE -->|"Formal SMTP Emails"| Mail["SMTP / Mailpit (<id>@domain)"]
```

---

## One-Command Deployment (Intranet IP or Extranet HTTPS)

VERGE bundles a unified **Caddy** reverse proxy so the exact same build works seamlessly on either an **Intranet IP** (`http://192.168.x.x:3000`) or an **Extranet HTTPS domain** (`https://review.company.com` with automatic Let's Encrypt TLS) — zero CORS issues, zero frontend rebuilds.

**Linux / macOS:**
```bash
chmod +x install.sh && ./install.sh
```

**Windows (PowerShell):**
```powershell
.\install.ps1
```

Or manually with Docker Compose:
```bash
cp .env.example .env
docker compose up -d --build
```

- **Web App**: `http://localhost:3000` (or your configured IP / HTTPS domain)
- **Mailpit Local Inbox** (when `SMTP_HOST=mailpit`): `http://localhost:8025`
- **Single-Mailbox Real SMTP Test**: Set `SMTP_TEST_RECIPIENT=your-test@domain.com` in `.env` to route all `<emp_id>@<domain>` notifications to one real inbox during testing.

On first startup, check backend logs for the one-time randomly generated `admin` initial password:
```bash
docker compose logs backend
```

---

## Frontend Standalone Dev (Interactive Mock Mode)

```bash
cd frontend
npm install
npm run dev
```

Runs immediately at `http://localhost:5173` in interactive mock mode (`VITE_USE_MOCK=true`).

---

## Security Design

- No plaintext passwords stored or returned in list APIs (`bcrypt` / `argon2id` hashes only).
- One-time initial & reset password reveal modal in `admin` console.
- Mandatory first-login password change enforced at API middleware level (`403 PASSWORD_CHANGE_REQUIRED`).
- Hard server-side route isolation for `admin` (`403 Forbidden` on all `/changes/*` and `/settings/passcode` endpoints).
- Login and passcode submission rate limiting.

---

## Repository Layout

```text
verge/
├── frontend/                   # React 19 + TypeScript + Vite + Tailwind CSS + Dockerfile
├── backend/                    # Go backend (see docs/CODEX_BACKEND_PROMPT.md)
├── docs/
│   ├── API_CONTRACT.md         # Strict REST API & JSON schema contract
│   └── CODEX_BACKEND_PROMPT.md # Complete Go backend handoff specification
├── .github/workflows/ci.yml    # GitHub Actions CI (Frontend build + Go race tests)
├── docker-compose.yml          # Full stack + Mailpit local SMTP inbox
├── LICENSE                     # MIT License
└── README.md
```

---

## License

MIT © 2026
