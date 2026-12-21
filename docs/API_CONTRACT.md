# VERGE — REST API Contract (`/api/v1`)

This contract is the single source of truth between the **React TypeScript Frontend (`frontend/`)** and the **Go Backend (`backend/`)**.

---

## 1. Conventions

- **Base URL**: `/api/v1`
- **Content-Type**: `application/json`
- **Authentication**: Bearer JWT in `Authorization: Bearer <token>` (or `HttpOnly` cookie).
- **Error Format**:
  ```json
  {
    "error": {
      "code": "INVALID_PASSCODE",
      "message": "The 6-character passcode does not match."
    }
  }
  ```
- **Role Enforcement (Hard Server-Side Isolation)**:
  - `admin`: **ONLY** allowed to call `/auth/*` and `/admin/*`. Any call to `/changes/*` or `/settings/passcode` MUST return `403 Forbidden`.
  - `lead`: Allowed to call `/auth/*`, `/changes/*`, `/settings/passcode`. Denied `/admin/*` (`403`).
  - `dev`: Allowed to call `/auth/*`, `GET /changes/*`, `POST /changes`, `POST /changes/:id/comments`. Denied Lead actions (`direct-edit`, `reject`, `approve-merge`, `PUT /settings/passcode`) and `/admin/*` (`403`).
  - Users with `must_change_password = true` may **ONLY** call `POST /auth/change-password` and `GET /auth/me` until password is updated (`403 PASSWORD_CHANGE_REQUIRED` on all other routes).

---

## 2. Validation Rules

| Field | Rule |
| :--- | :--- |
| Employee `account` | Pure digits only: `^\d+$` (except built-in `admin`) |
| Work `email` | Derived dynamically: `<account>@<company_email_domain>` |
| Initial / Reset Password | Cryptographically random 8 chars containing letters + digits; stored as bcrypt/argon2id hash |
| New Password | Minimum 8 chars containing at least 1 letter and 1 digit |
| Submission Passcode | Exactly 6 chars containing at least 1 English letter and 1 digit: `^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6}$` |
| Company Email Domain | Valid domain format (e.g. `acme.com`), configured by `admin` |

---

## 3. Endpoints

### 3.1 Auth

- **`POST /api/v1/auth/login`**
  - Request: `{ "account": "10001", "password": "..." }`
  - Response `200`:
    ```json
    {
      "token": "<jwt>",
      "user": {
        "account": "10001",
        "name": "Lin Mo",
        "role": "lead",
        "email": "10001@company.com",
        "must_change_password": false
      },
      "company_email_domain": "company.com"
    }
    ```
- **`POST /api/v1/auth/change-password`** (Authenticated)
  - Request: `{ "current_password": "...", "new_password": "..." }`
  - Response `200`: `{ "ok": true, "user": { ... } }`
- **`GET /api/v1/auth/me`** (Authenticated)
  - Response `200`: `{ "user": { ... }, "company_email_domain": "company.com" }`

### 3.2 Admin Only (`role === "admin"`)

- **`GET /api/v1/admin/settings`**
  - Response `200`:
    ```json
    {
      "company_email_domain": "company.com",
      "smtp_host": "smtp.company.com",
      "smtp_port": 587,
      "smtp_from": "no-reply@company.com",
      "smtp_configured": true
    }
    ```
- **`PUT /api/v1/admin/settings`**
  - Request: `{ "company_email_domain": "acme.com", "smtp_host": "...", "smtp_port": 587, "smtp_user": "...", "smtp_pass": "...", "smtp_from": "no-reply@acme.com" }`
  - Response `200`: Updated settings object.
- **`GET /api/v1/admin/users?q=&role=`**
  - Response `200`: `{ "users": [ { "account": "10001", "name": "Lin Mo", "role": "lead", "email": "10001@company.com", "must_change_password": false, "created_at": "..." } ] }`
- **`POST /api/v1/admin/users`**
  - Request: `{ "account": "10205", "name": "Zhang Ming", "role": "dev" }`
  - Behavior: Validates `^\d+$`, generates random 8-char password, sets `must_change_password = true`, sends formal onboarding email to `<account>@<company_email_domain>`.
  - Response `201`: `{ "user": { ... }, "initial_password": "<8-char-random>" }`
- **`PUT /api/v1/admin/users/:account`**
  - Request: `{ "name": "Zhang Ming", "role": "lead" }`
  - Response `200`: `{ "user": { ... } }`
- **`POST /api/v1/admin/users/:account/reset-password`**
  - Behavior: Generates new random 8-char password, sets `must_change_password = true`, sends formal reset email.
  - Response `200`: `{ "account": "10205", "temporary_password": "<8-char-random>" }`
- **`DELETE /api/v1/admin/users/:account`**
  - Response `200`: `{ "ok": true }`

### 3.3 Passcode (`role === "lead"`)

- **`GET /api/v1/settings/passcode`**
  - Response `200`: `{ "passcode": "V9K4M2", "updated_at": "..." }`
- **`PUT /api/v1/settings/passcode`**
  - Request: `{ "passcode": "K8M3P9" }`
  - Response `200`: `{ "passcode": "K8M3P9", "updated_at": "..." }`

### 3.4 Code Review Changes (`role === "lead" | "dev"`)

- **`GET /api/v1/changes?status=pending|rejected|merged`**
  - Response `200`: `{ "changes": [ ChangeSummary... ] }`
- **`GET /api/v1/changes/:id`**
  - Response `200`: `{ "change": ChangeDetail }` (includes `files[]` with `base_lines`, `head_lines`, `comments[]`, and `events[]`).
- **`POST /api/v1/changes`** (Developer Submit — Passcode Gated)
  - Request: `{ "title": "...", "target_branch": "main", "passcode": "V9K4M2", "files": [ { "path": "...", "base_lines": [...], "head_lines": [...] } ] }`
  - Behavior: Verifies 6-char passcode (`403 INVALID_PASSCODE` if mismatch); creates Change + Patchset v1; dispatches formal email to Lead (`<lead_id>@<domain>`, CC author).
  - Response `201`: `{ "change": ChangeDetail }`
- **`POST /api/v1/changes/:id/comments`**
  - Request: `{ "file_path": "...", "line": 12, "body": "...", "suggestion": "..." }`
  - Behavior: Adds comment; dispatches formal email to change author.
  - Response `201`: `{ "comment": ReviewComment }`
- **`POST /api/v1/changes/:id/comments/:commentId/resolve`**
  - Response `200`: `{ "comment": ReviewComment }`
- **`POST /api/v1/changes/:id/comments/:commentId/apply`** (Lead only)
  - Behavior: Applies suggested line replacement, creates Patchset `v+1`, sends formal email to author.
  - Response `200`: `{ "change": ChangeDetail }`
- **`POST /api/v1/changes/:id/direct-edit`** (Lead only)
  - Request: `{ "file_path": "...", "head_lines": [...], "note": "..." }`
  - Behavior: Updates file in Git repo as new Patchset `v+1`, resets `rejected` -> `pending` if applicable, sends formal email to author.
  - Response `200`: `{ "change": ChangeDetail }`
- **`POST /api/v1/changes/:id/reject`** (Lead only)
  - Request: `{ "reason": "..." }`
  - Behavior: Sets status to `rejected`, locks merge, sends formal rejection email to author.
  - Response `200`: `{ "change": ChangeDetail }`
- **`POST /api/v1/changes/:id/approve-merge`** (Lead only)
  - Behavior: Verifies status is not `rejected`, merges Patchset into `target_branch` in Git bare repo, sets status `merged`, sends formal merge confirmation email to author.
  - Response `200`: `{ "change": ChangeDetail }`
