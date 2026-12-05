import React, { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import useAuth from "../../hooks/useAuth";
import BrandIcon from "../../components/common/BrandIcon";

function messageFor(error) {
  const status = error?.response?.status;
  if (status === 401) return "Invalid email or password.";
  if (status === 429) {
    const seconds = Number(error?.response?.headers?.["retry-after"]);
    const minutes = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds / 60) : null;
    return minutes
      ? `Too many failed attempts. Try again in about ${minutes} minute${minutes === 1 ? "" : "s"}.`
      : "Too many failed attempts. Try again later.";
  }
  if (status === 403) return "Password sign-in is turned off on this deployment.";
  return "Could not sign in. Check your connection and try again.";
}

export default function Login() {
  const { login, status, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const from = location.state?.from;
  const target = from?.pathname
    ? `${from.pathname}${from.search || ""}${from.hash || ""}`
    : "/dashboard";

  if (status === "authenticated" && user) {
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      await login({ email, password });
      navigate(target, { replace: true });
    } catch (err) {
      setError(messageFor(err));
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-shell">
      <aside className="auth-side" aria-hidden="true">
        <div className="brand">
          <div className="brand-icon"><BrandIcon size={22} /></div>
          <div><strong>HERA</strong><span>Recruitment</span></div>
        </div>
        <h2>Hire with evidence, decide as a team.</h2>
        <p>Sign in to review candidates, screening results and interviews.</p>
      </aside>
      <div className="auth-card-wrap">
        <section className="auth-card panel" aria-labelledby="login-title">
          <h1 id="login-title">Sign in</h1>
          <p className="auth-subtitle">Use your HERA email and password.</p>
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <label htmlFor="login-email">
              Email
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </label>
            <label htmlFor="login-password">
              Password
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {error ? (
              <p className="login-error" role="alert">{error}</p>
            ) : null}
            <button
              className="btn btn-primary wide"
              type="submit"
              disabled={submitting || !email.trim() || !password}
            >
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
