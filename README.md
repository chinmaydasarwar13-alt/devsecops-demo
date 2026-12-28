# DevSecOps Demo — PageTurn Books

End-to-end DevSecOps reference project demonstrating a 7-stage CI/CD security
pipeline around **PageTurn Books**, a Node/Express + React bookstore app deployed
via Docker and Terraform.

> **Branch structure**
> - **`main`** *(default)* — Intentionally vulnerable teaching baseline so
>   Gitleaks, SonarQube, Trivy, Checkov, and OWASP ZAP all have realistic
>   findings to catch. **Do not deploy `main` to a public host.**
> - **`hardened`** — Fully remediated version with every `[VULN-xx]` issue
>   patched, dependencies upgraded, frontend/API auth wired up, Dockerfile &
>   Terraform locked down, and strict CI gates enabled.

## What's in this repo

```
.
├── app/                      # PageTurn backend — Node/Express API
│   ├── server.js             #   API routes + serves the built frontend
│   ├── db.js                 #   in-memory data layer (books, customers, reviews)
│   ├── package.json
│   ├── .gitleaks.toml        #   Gitleaks rules (extends default ruleset)
│   └── .env.example
├── frontend/                 # React storefront UI (Vite)
│   ├── src/
│   │   ├── pages/            #   Home, BookDetail, Search, Cart, Checkout, Login, Account, StoreOps
│   │   ├── components/       #   Layout / nav / BookCover
│   │   └── lib/              #   API client + auth + cart contexts
│   └── package.json
├── Dockerfile                # Multi-stage: builds frontend, serves via Express
├── docker-compose.yml        # Run the full app via Docker Compose
├── terraform-ec2/            # IaC for the EC2 deploy target
├── jenkins/Jenkinsfile       # Alternative CI/CD pipeline (Jenkins)
├── .github/workflows/        # Primary CI/CD pipeline (GitHub Actions)
├── sonar-project.properties  # SonarQube analysis config
├── fixes/                    # Remediation guide — per-vuln before/after + patched files
│   ├── 01..12-*.md
│   ├── pre-commit-hook/      #   Gitleaks git hook & pre-commit framework config
│   └── patched-files/        #   drop-in hardened server.js, db.js, Dockerfile, etc.
└── docs/
    ├── FIXES.md              # Consolidated before/after reference
    └── SETUP.md              # Tool, SonarQube, Jenkins, and GitHub Actions setup
```

## The app

**PageTurn** is a small online bookstore (browse catalog, book detail, reviews,
cart, checkout, account, and internal store ops tools). On the `main` branch,
each seeded vulnerability lives inside an ordinary-looking feature:

| Feature (in the UI) | Seeded vulnerability (`main`) |
|---|---|
| Book search bar | SQL injection (`[VULN-02]`) |
| Sign-in form | SQLi auth bypass, plaintext passwords, weak JWT (`[VULN-03/04]`) |
| Book reviews | Stored cross-site scripting / XSS (`[VULN-08]`) |
| Account page (name/email/address/orders) | IDOR — view any customer by ID (`[VULN-07]`) |
| Store Ops → Supplier connectivity check | Command injection (`[VULN-05]`) |
| Store Ops → Order email preview | Server-side template injection (`[VULN-06]`) |
| Source / Dockerfile / Terraform | Hardcoded secrets (`[VULN-01]`), container (`[VULN-D1..D5]`), open SSH SG (`[VULN-T1]`) |

> The internal package/image name stays `vulnshop` (used as the Docker image
> tag and SonarQube project key) so pipeline identifiers stay consistent.

## The pipeline

| Stage | Tool | Catches |
|---|---|---|
| 1. Secrets scan | Gitleaks | Hardcoded keys/tokens |
| 2. SAST | SonarQube | Insecure code patterns (SQLi, XSS, command injection, etc.) |
| 3. SCA | Trivy (`fs` scan) | Vulnerable npm dependencies |
| 4. IaC scan | Checkov | Misconfigured Terraform |
| 5. Container scan | Trivy (`image` scan) | CVEs in the built Docker image |
| 6. Deploy | SSH + Docker Compose | Ships to EC2 (runs on `main` when EC2 secrets are configured) |
| 7. DAST | OWASP ZAP (`ghcr.io/zaproxy/zaproxy:stable`) | Runtime vulnerabilities on the live app |

On a fresh repository or fork without SonarQube/EC2 secrets configured yet,
stages 2, 6, and 7 skip cleanly with a notice so stages 1, 3, 4, and 5 still
run and upload reports. See [docs/SETUP.md](docs/SETUP.md) to enable every
stage.

## Quick start

### Run locally (two terminals, with hot reload)

Backend (Express API on port 3000):
```bash
cd app
cp .env.example .env
npm install   # pure JS dependencies, no native build tools required
npm start
```

Frontend (Vite dev server on port 5173, proxies `/api` to the backend):
```bash
cd frontend
npm install
npm run dev
# -> http://localhost:5173
```

### Run as a single server (production-style)

Build the frontend, then let Express serve it:
```bash
cd frontend && npm install && npm run build && cd ..
cd app && npm install && npm start
# -> http://localhost:3000  (UI + API on one port)
```

Or use Docker Compose (performs the full multi-stage build):
```bash
docker compose up --build
# -> http://localhost:3000
```

### Try the seeded vulnerabilities (`main` branch only)

```bash
# Normal book search
curl "http://localhost:3000/api/search?q=dune"

# SQLi bypass — dumps the entire catalog through the search box
curl -G "http://localhost:3000/api/search" --data-urlencode "q=x' OR '1'='1"

# SQLi bypass on login — authenticates without a real password
curl -X POST http://localhost:3000/api/login -H "Content-Type: application/json" \
  -d "{\"username\":\"admin\",\"password\":\"x' OR '1'='1\"}"

# IDOR — read any customer's full account (PII + orders), unauthenticated
curl "http://localhost:3000/api/account/2"

# Stored XSS — plant a payload in a book review (visit /book/3 after posting)
curl -X POST http://localhost:3000/api/books/3/reviews -H "Content-Type: application/json" \
  -d '{"author":"Mallory","rating":5,"body":"<img src=x onerror=\"alert(document.cookie)\">nice"}'
```

### Deploy infrastructure

```bash
cd terraform-ec2
cp terraform.tfvars.example terraform.tfvars
# edit terraform.tfvars with your key pair name
terraform init
terraform plan
terraform apply
```

### Run the security scans locally

See [docs/SETUP.md](docs/SETUP.md) for install commands, then from the repo root:

```bash
gitleaks detect --source . --config app/.gitleaks.toml

# SonarQube (requires a running server + token)
export SONAR_TOKEN=<your-token>
export SONAR_HOST_URL=http://localhost:9000
sonar-scanner

trivy fs .
checkov -d terraform-ec2
```

## Remediation

Every deliberate issue on `main` is tagged `[VULN-xx]` directly in source
comments. Compare against [docs/FIXES.md](docs/FIXES.md), browse
[fixes/](fixes/README.md), or switch to the **`hardened`** branch:

```bash
git checkout hardened
```

## License

MIT — for educational and demonstration use. See the disclaimer above.
