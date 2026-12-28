# Setup Guide

Commands for installing each pipeline tool locally or on a CI agent. Tested on
Ubuntu 22.04/24.04 and Amazon Linux 2023.

## Gitleaks (secrets scanning)

```bash
curl -sSfL https://raw.githubusercontent.com/gitleaks/gitleaks/master/scripts/install.sh \
  | sh -s -- -b /usr/local/bin
gitleaks version
```

## SonarQube (SAST)

SonarQube has two parts: a **server** that stores and displays results, and a
**scanner** that runs in the pipeline and uploads findings to it.

### 1. Run a SonarQube server (self-hosted, via Docker)

```bash
docker run -d --name sonarqube \
  -p 9000:9000 \
  sonarqube:community
# Wait ~1 min, then open http://<host>:9000  (default login: admin / admin)
```

On first login you will be forced to change the password. Create a project with
key `vulnshop`, and generate a **Project Analysis Token** scoped to `vulnshop`
under **Project → Administration → Analysis Method** (or **My Account →
Security → Generate Token**). Save it as `SONAR_TOKEN`.

> **If your pipeline fails with `You're not authorized to run analysis`,**
> check in order: (1) `SONAR_TOKEN` exists and is non-empty; (2) it is a
> **Project Analysis Token** for `vulnshop` (or a Global Analysis Token);
> (3) under **Project → Administration → Permissions**, the token's identity
> has **Execute Analysis** permission.

> SonarQube Cloud (https://sonarcloud.io) is a hosted alternative (free for
> public repositories). If you use SonarQube Cloud, only `SONAR_TOKEN` is
> required; `SONAR_HOST_URL` defaults to the cloud endpoint.

### 2. Install the scanner CLI (for local runs)

```bash
# Requires Java 17+ on the machine running the scanner
curl -sSLo /tmp/sonar-scanner.zip \
  https://binaries.sonarsource.com/Distribution/sonar-scanner-cli/sonar-scanner-cli-8.5.0.16571-linux-x64.zip
unzip -q /tmp/sonar-scanner.zip -d /opt
sudo ln -sf /opt/sonar-scanner-*/bin/sonar-scanner /usr/local/bin/sonar-scanner
sonar-scanner --version
```

Run an analysis from the repo root (reads `sonar-project.properties`):

```bash
export SONAR_TOKEN=<your-token>
export SONAR_HOST_URL=http://localhost:9000
sonar-scanner
```

## Trivy (SCA + container image scan)

```bash
curl -sfL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh \
  | sh -s -- -b /usr/local/bin
trivy --version
```

## Checkov (IaC scan)

```bash
python3 -m pip install checkov
checkov --version
```

## OWASP ZAP (DAST)

Run via Docker using the current GHCR image (replaces the deprecated Docker Hub
`owasp/zap2docker-stable` repository):

```bash
docker pull ghcr.io/zaproxy/zaproxy:stable
```

## Jenkins agent prerequisites

If running `jenkins/Jenkinsfile` on a self-hosted Jenkins agent:

```bash
sudo apt-get update
sudo apt-get install -y docker.io git
sudo usermod -aG docker jenkins
sudo systemctl restart jenkins
```

Configure SonarQube in Jenkins:
- Install the **SonarQube Scanner** plugin.
- Under **Manage Jenkins → Tools**, add a **SonarScanner** installation named
  `SonarScanner` (matches `tool 'SonarScanner'` in the Jenkinsfile).
- Under **Manage Jenkins → System → SonarQube servers**, add a server named
  `SonarQube` with your server URL and analysis token credential.

Configure these Jenkins credentials:
- `ec2-host` — Secret text credential with your EC2 host/IP
- `ec2-ssh-key` — SSH Username with private key credential for deploy
- `ec2-repo-url` — Secret text credential with your repo clone URL
  (e.g. `https://github.com/<you>/devsecops-demo.git`)

## GitHub Actions secrets

For `.github/workflows/devsecops-pipeline.yml`, add these optional secrets
under **Settings → Secrets and variables → Actions**:

- `SONAR_TOKEN` — SonarQube analysis token (skips SAST stage if unset)
- `SONAR_HOST_URL` — your SonarQube server URL (omit for SonarQube Cloud)
- `EC2_HOST` — EC2 public IP or hostname (skips Deploy & DAST stages if unset)
- `EC2_USERNAME` — SSH user (typically `ec2-user`)
- `EC2_SSH_KEY` — private SSH key (PEM format)
- `EC2_REPO_URL` — repo clone URL, e.g. `https://github.com/<you>/devsecops-demo.git`

### How optional stages behave

If `SONAR_TOKEN` is unset, the SonarQube job logs a notice and exits cleanly so
Trivy, Checkov, and the Docker build/scan still run. Likewise, if any of the
`EC2_*` secrets are unset (or on pull requests), Deploy and OWASP ZAP DAST skip
gracefully.

### First deploy

The deploy stage clones `EC2_REPO_URL` into `/opt/vulnshop` on first run and
pulls updates on every subsequent run. For private repositories, supply a deploy
key or credentialed clone URL.

### Why ZAP runs via `docker run` instead of a composite action

`.github/workflows/devsecops-pipeline.yml` invokes `ghcr.io/zaproxy/zaproxy:stable`
directly and uploads reports with `actions/upload-artifact@v7.0.2`. This avoids
two common issues with older ZAP composite actions: deprecated artifact-upload
APIs (`api-version=6.0-preview` errors) and unexpected `Resource not accessible
by integration` failures when an action tries to file GitHub Issues using a
read-only `GITHUB_TOKEN`.
