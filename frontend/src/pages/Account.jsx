import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

export default function Account() {
  const { id } = useParams();
  const { user, token } = useAuth();
  const [account, setAccount] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setAccount(null);
      setError("");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    api
      .getAccount(id, token)
      .then((data) => setAccount(data && Object.keys(data).length ? data : null))
      .catch((err) => {
        setAccount(null);
        setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [id, token]);

  const isOwnAccount = user && String(user.id) === String(id);

  return (
    <div className="container" style={{ maxWidth: 640, padding: "40px 24px 64px" }}>
      <div className="eyebrow" style={{ marginBottom: 6 }}>My account</div>
      <h1 style={{ fontSize: 22, marginBottom: 18 }}>Account #{id}</h1>

      {!token && (
        <div className="card" style={{ padding: 24 }}>
          <p style={{ marginTop: 0, color: "var(--ink-soft)" }}>
            Please sign in to view your account details and order history.
          </p>
          <Link to="/login" className="btn btn-primary">Sign in</Link>
        </div>
      )}

      {token && loading && (
        <div className="card" style={{ padding: 24, color: "var(--ink-faint)" }}>Loading…</div>
      )}
      {token && error && <div className="banner banner-error">{error}</div>}

      {token && !loading && !error && !account && (
        <div className="card" style={{ padding: 24, color: "var(--ink-faint)" }}>
          No account found with that ID.
        </div>
      )}

      {account && (
        <>
          {!isOwnAccount && user?.role === "admin" && (
            <div className="banner banner-info" style={{ marginBottom: 18 }}>
              Viewing customer account #{id} with administrator access.
            </div>
          )}

          <div className="card" style={{ padding: 24, marginBottom: 20 }}>
            <h2 style={{ fontSize: 16, marginBottom: 14 }}>Profile</h2>
            <Row label="Name" value={account.name} />
            <Row label="Username" value={account.username} />
            <Row label="Email" value={account.email} />
            <Row label="Shipping address" value={account.address} />
            <Row
              label="Role"
              value={
                <span className={`badge ${account.role === "admin" ? "badge-admin" : "badge-user"}`}>
                  {account.role}
                </span>
              }
            />
          </div>

          <div className="card" style={{ padding: 24 }}>
            <h2 style={{ fontSize: 16, marginBottom: 14 }}>Order history</h2>
            {account.orders && account.orders.length > 0 ? (
              <table className="data-table">
                <thead>
                  <tr><th>Order</th><th>Title</th><th>Total</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {account.orders.map((o) => (
                    <tr key={o.ref}>
                      <td className="mono">{o.ref}</td>
                      <td>{o.title}</td>
                      <td>${o.total.toFixed(2)}</td>
                      <td>{o.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ color: "var(--ink-faint)" }}>No orders yet.</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: "1px solid var(--border)", gap: 16 }}>
      <dt style={{ color: "var(--ink-soft)", fontSize: 14, flexShrink: 0 }}>{label}</dt>
      <dd style={{ margin: 0, fontWeight: 600, textAlign: "right" }}>{value}</dd>
    </div>
  );
}
