# Hardened Versions — "After" Reference

Before/after comparison for every seeded vulnerability in this repo. The fully
remediated code is also available on the **`hardened`** branch and in
`fixes/patched-files/`.

---

## [VULN-01 / VULN-04] Hardcoded secrets + weak JWT signing

**Before:**
```js
const JWT_SECRET = "supersecret123";
const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, JWT_SECRET);
```

**After:**
```js
const JWT_SECRET = process.env.JWT_SECRET; // injected at runtime, never committed
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable is required");
}

const token = jwt.sign(
  { id: user.id, username: user.username, role: user.role },
  JWT_SECRET,
  { expiresIn: "1h", algorithm: "HS256" }
);
```
In production, load `JWT_SECRET` from AWS Secrets Manager or SSM Parameter
Store rather than baking it into the image.

---

## [VULN-02] SQL injection in book search

**Before:**
```js
const query = `SELECT id, title, author FROM books WHERE title LIKE '%${q}%'`;
db.all(query, [], ...);
```

**After:**
```js
db.all(
  "SELECT id, title, author FROM books WHERE title LIKE ?",
  [`%${q}%`],
  ...
);
```
The wildcards are placed inside the *bound parameter*, never concatenated into
the SQL statement.

---

## [VULN-03 / VULN-04] Login SQL injection + plaintext passwords

**Before:**
```js
const query = `SELECT * FROM users WHERE username = '${username}' AND password = '${password}'`;
db.get(query, [], ...);
```

**After:**
```js
const bcrypt = require("bcryptjs");

db.get(
  "SELECT * FROM users WHERE username = ?",
  [username],
  async (err, user) => {
    if (err) return res.status(500).json({ error: "Internal error" });
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ error: "Invalid credentials" });

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: "1h", algorithm: "HS256" }
    );
    res.json({ token });
  }
);
```
Parameterized queries eliminate SQL injection; bcrypt hashing protects stored
passwords; identical generic errors prevent user enumeration.

---

## [VULN-05] Command injection

**Before:**
```js
exec(`ping -c 1 ${host}`, ...);
```

**After:**
```js
const { execFile } = require("child_process");
const net = require("net");

if (!net.isIP(String(host || ""))) {
  return res.status(400).json({ error: "Invalid host" });
}
execFile("ping", ["-c", "1", host], { timeout: 5000 }, (error, stdout) => { ... });
```
`execFile` avoids spawning a shell, and `net.isIP` validates the input first.

---

## [VULN-06] Server-side template injection

**Before:**
```js
const output = ejs.render(template, data || {});
```

**After:** Never render arbitrary template strings supplied by users. Use a
fixed, server-owned template and pass only escaped data values:
```js
const ORDER_EMAIL_TEMPLATE = "Hi <%= name %>, your order <%= orderRef %> has shipped!";
const output = ejs.render(ORDER_EMAIL_TEMPLATE, {
  name: String(name ?? ""),
  orderRef: String(orderRef ?? ""),
});
```

---

## [VULN-07] IDOR / missing authorization

**Before:**
```js
app.get("/api/account/:id", (req, res) => {
  db.get("SELECT * FROM users WHERE id = ?", [req.params.id], ...);
});
```

**After:**
```js
app.get("/api/account/:id", requireAuth, (req, res) => {
  const requestedId = Number(req.params.id);
  if (req.user.role !== "admin" && req.user.id !== requestedId) {
    return res.status(403).json({ error: "Forbidden" });
  }
  db.get("SELECT * FROM users WHERE id = ?", [requestedId], ...);
});
```
Ensure the frontend sends `Authorization: Bearer <token>` on authenticated
requests (fixed in `frontend/src/lib/api.js` on the `hardened` branch).

---

## [VULN-08] Stored cross-site scripting (XSS) in reviews

**Before (`BookDetail.jsx`):**
```jsx
<div dangerouslySetInnerHTML={{ __html: r.body }} />
```

**After:** Render as plain text so React auto-escapes `<`, `>`, and `&`:
```jsx
<div>{r.body}</div>
```
If rich formatting is genuinely required, sanitize with DOMPurify first and
strip unsafe markup server-side as defense in depth.

---

## [VULN-D1–D5] Dockerfile hardening

**Before:**
```dockerfile
FROM node:latest AS frontend-build
...
FROM node:latest
WORKDIR /srv/app
RUN npm install
ENV JWT_SECRET=supersecret123
EXPOSE 3000
CMD ["node", "server.js"]
```

**After:**
```dockerfile
FROM node:22-alpine AS frontend-build
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:22-alpine
WORKDIR /srv/app
ENV NODE_ENV=production

COPY app/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=appuser:appgroup app/ ./
COPY --chown=appuser:appgroup --from=frontend-build /build/frontend/dist /srv/frontend/dist

RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
```
*(Create `appgroup`/`appuser` before `COPY --chown`.)*

---

## [VULN-T1] Terraform security group hardening

**Before:**
```hcl
ingress {
  from_port   = 22
  to_port     = 22
  protocol    = "tcp"
  cidr_blocks = ["0.0.0.0/0"]
}
```

**After:**
```hcl
ingress {
  description = "SSH from trusted admin IP only"
  from_port   = 22
  to_port     = 22
  protocol    = "tcp"
  cidr_blocks = [var.trusted_admin_cidr] # e.g. "203.0.113.4/32"
}
```
Define `trusted_admin_cidr` in `terraform-ec2/variables.tf` and set it in
`terraform.tfvars`. Even better, use AWS Systems Manager Session Manager and
remove inbound port 22 altogether.
