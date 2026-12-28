const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
const { app } = require("./server");

let server;
let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe("PageTurn Books hardened API security checks", () => {
  it("returns ok from /healthz with security headers", async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, { status: "ok" });
    assert.equal(res.headers.get("x-powered-by"), null);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  });

  it("blocks SQL injection in /api/search", async () => {
    const normal = await fetch(`${baseUrl}/api/search?q=dune`);
    const normalRows = await normal.json();
    assert.equal(normalRows.length, 1);
    assert.equal(normalRows[0].title, "Dune");

    const sqli = await fetch(
      `${baseUrl}/api/search?q=${encodeURIComponent("x' OR '1'='1")}`
    );
    const sqliRows = await sqli.json();
    assert.equal(sqliRows.length, 0);
  });

  it("blocks SQLi auth bypass and issues HS256 JWT with exp for valid creds", async () => {
    const bad = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "x' OR '1'='1" }),
    });
    assert.equal(bad.status, 401);

    const good = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alicepw" }),
    });
    assert.equal(good.status, 200);
    const { token } = await good.json();
    assert.ok(token);

    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    assert.equal(payload.username, "alice");
    assert.ok(typeof payload.exp === "number");
  });

  it("enforces authentication and ownership on /api/account/:id (IDOR fix)", async () => {
    const unauth = await fetch(`${baseUrl}/api/account/2`);
    assert.equal(unauth.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "alicepw" }),
    });
    const { token } = await loginRes.json();

    const other = await fetch(`${baseUrl}/api/account/1`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(other.status, 403);

    const own = await fetch(`${baseUrl}/api/account/2`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(own.status, 200);
    const data = await own.json();
    assert.equal(data.username, "alice");
    assert.equal("password_hash" in data, false);
  });

  it("blocks command injection on /api/admin/ping", async () => {
    const res = await fetch(
      `${baseUrl}/api/admin/ping?host=${encodeURIComponent("127.0.0.1; whoami")}`
    );
    assert.equal(res.status, 400);
  });

  it("prevents SSTI on /api/render-preview and escapes data", async () => {
    const res = await fetch(`${baseUrl}/api/render-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "<%= 7*7 %>",
        orderRef: "PT-99999",
        template: "<%= process.env %>",
      }),
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.equal(text.includes("49"), false);
    assert.match(text, /PT-99999/);
  });

  it("strips HTML tags from submitted book reviews (XSS defense in depth)", async () => {
    const res = await fetch(`${baseUrl}/api/books/3/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        author: "<b>Mallory</b>",
        rating: 5,
        body: '<img src=x onerror="alert(1)">Great book',
      }),
    });
    assert.equal(res.status, 201);
    const review = await res.json();
    assert.equal(review.author, "Mallory");
    assert.equal(review.body, "Great book");
  });
});
