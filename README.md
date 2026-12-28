# DevSecOps Demo — PageTurn Books (`hardened` branch)

Fully remediated version of **PageTurn Books** with every seeded `[VULN-xx]`
finding patched, modern pure-JS dependencies, security headers, container and
Terraform hardening, automated security tests, and strict CI gates.

> Looking for the intentionally vulnerable baseline to test scanners against?
> Switch to `main`: `git checkout main`.

## What's hardened on this branch

| ID | Vulnerability on `main` | Remediation on `hardened` |
|---|---|---|
| `[FIX-01]` | Hardcoded `JWT_SECRET` & fake AWS key | Required env var `JWT_SECRET` (min 16 chars), fail fast at startup |
| `[FIX-02]` | SQL injection in book search | Parameterized query (`LIKE ?`) with bound parameters |
| `[FIX-03]` | Login SQLi + plaintext passwords | Parameterized username lookup + `bcryptjs` hashing (cost 12) |
| `[FIX-04]` | Weak JWT with no expiry | `HS256` pinned algorithm + `expiresIn: "1h"` on sign & verify |
| `[FIX-05]` | Command injection in `/api/admin/ping` | Strict `net.isIP()` validation + shell-free `execFile()` with timeout |
| `[FIX-06]` | SSTI in `/api/render-preview` | Fixed server-owned EJS template; UI & API accept `{ name, orderRef }` data only |
| `[FIX-07]` | IDOR on `/api/account/:id` | `requireAuth` middleware + ownership/admin check; frontend sends `Bearer` token |
| `[FIX-08]` | Stored XSS in book reviews | HTML tags stripped on input + plain text rendering in React (no `dangerouslySetInnerHTML`) |
| `[FIX-09]` | Outdated/vulnerable npm dependencies | Minimal deps (`express` 5, `helmet` 9, `jsonwebtoken` 9, `bcryptjs` 3, `ejs` 7); zero native build deps; Node `--watch` instead of `nodemon` |
| `[FIX-D1..D5]` | Unpinned root Dockerfile with baked secrets | Multi-stage `node:22-alpine`, `npm ci`, non-root `appuser`, no secrets, `HEALTHCHECK`, hardened `docker-compose.yml` |
| `[FIX-T1]` | SSH open to `0.0.0.0/0` in Terraform | Validated `trusted_admin_cidr`, scoped egress, `ebs_optimized`, `monitoring`, IMDSv2 hop limit `1` |

## Quick start

```bash
# Backend (port 3000)
cd app
cp .env.example .env
# Edit .env with a random JWT_SECRET (min 16 chars):
#   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm ci
npm test          # runs node --test security test suite
set -a && source .env && set +a && npm start
```

```bash
# Frontend (port 5173, proxies /api -> localhost:3000)
cd frontend
npm ci
npm run build
npm run dev
```

Or via Docker Compose:
```bash
echo "JWT_SECRET=$(node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\")" > .env
docker compose up --build
```

## CI/CD pipeline

`.github/workflows/devsecops-pipeline.yml` runs on `main` and `hardened`:

1. Automated security tests (`app/`) & production frontend build (`frontend/`)
2. Secrets scan (Gitleaks — blocking on `hardened`)
3. SAST (SonarQube — skips cleanly if `SONAR_TOKEN` is unset)
4. SCA dependency scan (Trivy `fs` — blocking on CRITICAL/HIGH on `hardened`)
5. IaC scan (Checkov — Terraform)
6. Container build & Trivy image scan (blocking on CRITICAL/HIGH on `hardened`)
7. EC2 deploy & OWASP ZAP DAST (runs on push when EC2 secrets are configured)

See [docs/SETUP.md](docs/SETUP.md) for local tool installation and CI secret
configuration.

## License

MIT — for educational and demonstration use.
