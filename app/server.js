/**
 * PageTurn Books — API Server (PATCHED / SECURE version)
 * ------------------------------------------------------
 * Hardened counterpart to the vulnerable baseline. Every [VULN-xx] issue is
 * remediated and tagged [FIX-xx].
 *
 * Pairs with db.js (parameterized queries + bcryptjs), api.js/Account.jsx
 * (Bearer token auth), and StoreOps.jsx (data-only email preview).
 */

const express = require("express");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const db = require("./db");
const { execFile } = require("child_process"); // [FIX-05] never exec()
const ejs = require("ejs");
const net = require("net");
const path = require("path");

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "100kb" }));

// [FIX-01] Secret loaded from environment, never hardcoded. Fail fast if missing.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  throw new Error("JWT_SECRET environment variable must be set (minimum 16 characters)");
}

const FRONTEND_DIST = path.join(__dirname, "..", "frontend", "dist");
app.use(express.static(FRONTEND_DIST));

// [FIX-04] Auth middleware: verifies JWT, pins HS256, attaches req.user.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    req.user = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

app.get("/api/status", (req, res) => {
  res.json({ service: "PageTurn Books API", status: "running" });
});

// ---------------------------------------------------------------------------
// Storefront
// ---------------------------------------------------------------------------

app.get("/api/books", (req, res) => res.json(db.listBooks()));

app.get("/api/books/:id", (req, res) => {
  const book = db.getBook(req.params.id);
  if (!book) return res.status(404).json({ error: "Book not found" });
  res.json(book);
});

app.get("/api/books/:id/reviews", (req, res) => {
  res.json(db.listReviews(req.params.id));
});

// [FIX-08] Stored XSS: tags stripped on input (db.js) and escaped in React.
app.post("/api/books/:id/reviews", (req, res) => {
  const book = db.getBook(req.params.id);
  if (!book) return res.status(404).json({ error: "Book not found" });
  const { author, rating, body } = req.body || {};
  if (!body || !String(body).trim()) {
    return res.status(400).json({ error: "Review text is required." });
  }
  const review = db.addReview(req.params.id, { author, rating, body });
  res.status(201).json(review);
});

// [FIX-02] SQL injection: parameterized query with wildcards inside params.
app.get("/api/search", (req, res) => {
  const { q } = req.query;
  const query =
    "SELECT id, title, author, genre, price, year, rating FROM books WHERE title LIKE ?";
  db.all(query, [`%${String(q ?? "")}%`], (err, rows) => {
    if (err) return res.status(500).json({ error: "Internal error" });
    res.json(rows);
  });
});

// [FIX-03] Login: parameterized lookup by username + bcryptjs compare.
// Generic error avoids user enumeration.
app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required." });
  }
  db.get("SELECT * FROM users WHERE username = ?", [String(username)], async (err, user) => {
    if (err) return res.status(500).json({ error: "Internal error" });
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    try {
      const ok = await bcrypt.compare(String(password), user.password_hash);
      if (!ok) return res.status(401).json({ error: "Invalid credentials" });

      // [FIX-04] Strong secret + expiry + pinned algorithm.
      const token = jwt.sign(
        { id: user.id, username: user.username, role: user.role },
        JWT_SECRET,
        { expiresIn: "1h", algorithm: "HS256" }
      );
      res.json({ token });
    } catch {
      return res.status(500).json({ error: "Internal error" });
    }
  });
});

// [FIX-07] IDOR: require authentication and enforce ownership or admin role.
app.get("/api/account/:id", requireAuth, (req, res) => {
  const requestedId = Number(req.params.id);
  if (!Number.isInteger(requestedId) || requestedId <= 0) {
    return res.status(400).json({ error: "Invalid account ID" });
  }
  if (req.user.role !== "admin" && req.user.id !== requestedId) {
    return res.status(403).json({ error: "Forbidden" });
  }
  db.get("SELECT * FROM users WHERE id = ?", [requestedId], (err, row) => {
    if (err) return res.status(500).json({ error: "Internal error" });
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json(row);
  });
});

app.post("/api/checkout", (req, res) => {
  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "Your cart is empty." });
  }
  const total = items.reduce((sum, it) => {
    const qty = Math.max(1, Number(it.qty) || 1);
    const book = db.getBook(it.id);
    const unitPrice = book ? book.price : Math.max(0, Number(it.price) || 0);
    return sum + unitPrice * qty;
  }, 0);
  const orderRef = "PT-" + Math.floor(20000 + Math.random() * 79999);
  res.json({
    orderRef,
    total: Math.round(total * 100) / 100,
    itemCount: items.reduce((n, it) => n + Math.max(1, Number(it.qty) || 1), 0),
    status: "Confirmed",
  });
});

// ---------------------------------------------------------------------------
// Store operations tools
// ---------------------------------------------------------------------------

// [FIX-05] Command injection: require IP address, run execFile without shell.
app.get("/api/admin/ping", (req, res) => {
  const host = String(req.query.host || "");
  if (!net.isIP(host)) {
    return res.status(400).json({ error: "Invalid IP address" });
  }
  const countFlag = process.platform === "win32" ? "-n" : "-c";
  execFile("ping", [countFlag, "1", host], { timeout: 5000 }, (error, stdout) => {
    if (error) return res.status(500).json({ error: "Ping failed" });
    res.json({ output: stdout });
  });
});

// [FIX-06] SSTI: fixed server-owned template; callers supply data only.
const ORDER_EMAIL_TEMPLATE = "Hi <%= name %>, your order <%= orderRef %> has shipped!";
app.post("/api/render-preview", (req, res) => {
  const { name, orderRef } = req.body || {};
  try {
    const output = ejs.render(ORDER_EMAIL_TEMPLATE, {
      name: String(name ?? "").slice(0, 100),
      orderRef: String(orderRef ?? "").slice(0, 40),
    });
    res.type("text/plain").send(output);
  } catch {
    res.status(500).json({ error: "Render failed" });
  }
});

app.get("/healthz", (req, res) => res.json({ status: "ok" }));

app.get(/^\/(?!api\/).*/, (req, res) => {
  res.sendFile(path.join(FRONTEND_DIST, "index.html"));
});

const PORT = process.env.PORT || 3000;
let server;
if (require.main === module) {
  server = app.listen(PORT, () => {
    console.log(`PageTurn Books API (hardened) listening on port ${PORT}`);
  });
}

module.exports = { app, server };
