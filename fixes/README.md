# PageTurn — Vulnerability Fixes

This folder is the remediation reference. For every vulnerability the pipeline
catches on `main`, there is a write-up explaining the vulnerable pattern, the
fixed code, and *why* the fix works. The fully applied version lives on the
**`hardened`** branch.

## How to use it

1. Run the pipeline on `main` and review the findings from Gitleaks,
   SonarQube, Trivy, Checkov, and OWASP ZAP.
2. Open the matching guide below for the **Before → After** diff.
3. Compare against `patched-files/` or switch to the `hardened` branch to see
   all fixes applied together.

## Index

| # | Vulnerability | File | Caught by |
|---|---|---|---|
| 01 | Hardcoded secrets | [01-hardcoded-secrets.md](01-hardcoded-secrets.md) | Gitleaks, SonarQube |
| 02 | SQL injection (book search) | [02-sql-injection-search.md](02-sql-injection-search.md) | SonarQube, ZAP |
| 03 | SQLi login + plaintext passwords | [03-login-and-passwords.md](03-login-and-passwords.md) | SonarQube |
| 04 | Weak / no-expiry JWT | [04-jwt.md](04-jwt.md) | SonarQube |
| 05 | Command injection | [05-command-injection.md](05-command-injection.md) | SonarQube, ZAP |
| 06 | Server-side template injection | [06-ssti.md](06-ssti.md) | SonarQube |
| 07 | IDOR / broken access control | [07-idor.md](07-idor.md) | manual / ZAP |
| 08 | Stored XSS (reviews) | [08-stored-xss.md](08-stored-xss.md) | SonarQube, ZAP |
| 09 | Vulnerable dependencies | [09-dependencies.md](09-dependencies.md) | Trivy |
| 10 | Dockerfile hardening | [10-dockerfile.md](10-dockerfile.md) | Trivy, Checkov |
| 11 | Terraform / open security group | [11-terraform-sg.md](11-terraform-sg.md) | Checkov |
| 12 | Removing secrets from git history | [12-removing-secrets-from-history.md](12-removing-secrets-from-history.md) | Gitleaks |

## `pre-commit-hook/`

Ready-to-copy files that block secrets **before** they are committed:

- `pre-commit` — plain git hook (zero framework dependencies); copy to `.git/hooks/`
- `.pre-commit-config.yaml` — `pre-commit` framework config (lives in repo root)

See [12-removing-secrets-from-history.md](12-removing-secrets-from-history.md)
for install steps and history-cleanup instructions.

## `patched-files/`

Drop-in hardened versions of the core source files:

- `server.js` — backend fixes (SQLi, command injection, SSTI, IDOR, secrets, JWT, security headers)
- `db.js` — parameterized queries + `bcryptjs` password hashing (pure JS, no native build deps)
- `BookDetail.jsx` — XSS fix (no `dangerouslySetInnerHTML`)
- `package.json` — dependencies bumped past known CVEs (regenerate `package-lock.json` after copying)
- `Dockerfile` — hardened multi-stage Node 22 Alpine build
- `main.tf` — locked-down security group (expects `trusted_admin_cidr` in `variables.tf`)

> Note: When applying `server.js` manually, also update the frontend API client
> (`api.js` / `Account.jsx`) to pass the `Authorization: Bearer <token>` header
> and update `StoreOps.jsx` to send `{ name, orderRef }` to `/api/render-preview`.
> All of those are already wired together on the **`hardened`** branch.

## Core principles

- **Never trust input.** Parameterize queries, validate/allow-list, escape output.
- **Never hardcode secrets.** Inject them at runtime from a secrets manager.
- **Least privilege.** Non-root containers, scoped SG rules, authz on every object.
- **Keep dependencies current.** Outdated libraries carry known, public CVEs.
- **Defense in depth.** Sanitize on input *and* escape on output.
