// Thin fetch wrapper around the PageTurn Books API.
// In dev, Vite proxies /api to the Express backend (see vite.config.js).
// In production, Express serves the built frontend directly on the same origin.

const BASE = "/api";

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });

  const contentType = res.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await res.json() : await res.text();

  if (!res.ok) {
    const message = typeof body === "string" ? body : body.error || "Request failed";
    const err = new Error(message);
    err.status = res.status;
    throw err;
  }
  return body;
}

export const api = {
  // Storefront
  listBooks: () => request("/books"),
  getBook: (id) => request(`/books/${id}`),
  search: (q) => request(`/search?q=${encodeURIComponent(q)}`),
  checkout: (items) => request("/checkout", { method: "POST", body: JSON.stringify({ items }) }),

  // Reviews
  listReviews: (bookId) => request(`/books/${bookId}/reviews`),
  addReview: (bookId, review) =>
    request(`/books/${bookId}/reviews`, { method: "POST", body: JSON.stringify(review) }),

  // Auth
  login: (username, password) =>
    request("/login", { method: "POST", body: JSON.stringify({ username, password }) }),

  // Account (protected — requires Bearer JWT)
  getAccount: (id, token) =>
    request(`/account/${id}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),

  // Store ops tools
  ping: (host) => request(`/admin/ping?host=${encodeURIComponent(host)}`),
  renderPreview: (name, orderRef) =>
    request("/render-preview", { method: "POST", body: JSON.stringify({ name, orderRef }) }),
};
