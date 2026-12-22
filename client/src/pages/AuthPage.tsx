import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Search } from "lucide-react";
import { BrandMark } from "../components/BrandMark";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { WORKFLOW_STAGES } from "../utils/format";

const DEMO_ACCOUNTS = [
  { label: "Admin", email: "admin@printflow.erp", desc: "Full system control" },
  { label: "Manager", email: "manager@printflow.erp", desc: "Approve & oversee" },
  { label: "Designer", email: "designer@printflow.erp", desc: "Review & Pre-Press" },
  { label: "Printer", email: "printer@printflow.erp", desc: "Queue & Press floor" },
  { label: "QC Inspector", email: "qc@printflow.erp", desc: "Quality & rework" },
  { label: "Client Portal", email: "client@apexretail.example", desc: "Approve proofs" },
];

export function AuthPage() {
  const { login, register, verifyEmail } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register" | "verify">("login");
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("admin@printflow.erp");
  const [password, setPassword] = useState("PrintFlow@2026");
  const [code, setCode] = useState("");
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email, password);
      pushToast(`Welcome back, ${user.name}.`, "success");
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await register({
        name,
        email,
        password,
        phone: phone || undefined,
        companyName: companyName || undefined,
      });
      if (result.devVerificationCode) {
        setDevCodeHint(result.devVerificationCode);
        setCode(result.devVerificationCode);
      }
      setMode("verify");
      pushToast("Account created! Verify your email to continue.", "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await verifyEmail(email, code);
      pushToast("Email verified successfully.", "success");
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-layout">
      <section className="auth-showcase">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <BrandMark size={38} />
          <div>
            <div style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "1.15rem" }}>
              Print Flow ERP
            </div>
            <div style={{ fontSize: "0.75rem", color: "#98a8be", letterSpacing: "0.06em", textTransform: "uppercase" }}>
              Commercial Print Operations
            </div>
          </div>
        </div>

        <div>
          <h1>Track every print job from order intake to final delivery.</h1>
          <p style={{ color: "#b6c3d6", marginTop: 14, maxWidth: 470, lineHeight: 1.65 }}>
            Enforce strict 11-stage production gates, role-based approvals, inventory auto-consumption, artwork proofs, internal comments, payments, and live analytics in one unified ERP.
          </p>
          <div className="auth-pipeline-preview" aria-label="11 printing workflow stages">
            {WORKFLOW_STAGES.map((st, idx) => (
              <span key={st.stage} className="auth-stage-chip">
                {idx + 1}. {st.label}
              </span>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, borderTop: "1px solid #233044", paddingTop: 20 }}>
          <span style={{ fontSize: "0.82rem", color: "#98a8be" }}>
            Need to check an order status?
          </span>
          <Link
            to="/track"
            className="btn btn-sm"
            style={{ background: "#1b273b", borderColor: "#2f415c", color: "#f8fafc" }}
          >
            <Search size={14} />
            Track by Order ID
          </Link>
        </div>
      </section>

      <main className="auth-form-pane">
        <div className="auth-card">
          <div>
            <h2 style={{ fontSize: "1.35rem" }}>
              {mode === "login"
                ? "Sign in to your workspace"
                : mode === "register"
                  ? "Create a customer account"
                  : "Verify your email"}
            </h2>
            <p className="page-subtitle">
              {mode === "login"
                ? "Use your staff or client portal credentials."
                : mode === "register"
                  ? "Track proofs, approvals, and deliveries online."
                  : `Enter the 6-digit code sent to ${email}.`}
            </p>
          </div>

          {error ? (
            <div className="form-error" role="alert">
              {error}
            </div>
          ) : null}

          {mode === "login" ? (
            <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="field">
                <label htmlFor="login-email">Email address</label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  className="input"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="login-password">Password</label>
                <div style={{ position: "relative" }}>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    className="input"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    style={{ paddingRight: 40 }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    style={{
                      position: "absolute",
                      right: 6,
                      top: "50%",
                      transform: "translateY(-50%)",
                      background: "transparent",
                      border: 0,
                      padding: 6,
                      cursor: "pointer",
                      color: "var(--ink-muted)",
                    }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Signing in..." : "Sign in"}
              </button>

              <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 14 }}>
                <div style={{ fontSize: "0.73rem", fontWeight: 600, color: "var(--ink-muted)", marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Seeded RBAC Demo Accounts (Password: PrintFlow@2026)
                </div>
                <div className="demo-accounts">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      className="demo-btn"
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword("PrintFlow@2026");
                      }}
                    >
                      <strong>{acc.label}</strong>
                      <span>{acc.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <p style={{ fontSize: "0.82rem", color: "var(--ink-muted)", textAlign: "center" }}>
                New client?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode("register");
                    setEmail("");
                    setPassword("");
                  }}
                  style={{ background: "none", border: 0, color: "var(--brand)", fontWeight: 600, cursor: "pointer", padding: 0 }}
                >
                  Create an account
                </button>
              </p>
            </form>
          ) : null}

          {mode === "register" ? (
            <form onSubmit={handleRegister} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="field">
                <label htmlFor="reg-name">Full name</label>
                <input id="reg-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="reg-company">Company (optional)</label>
                <input id="reg-company" className="input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="reg-phone">Phone</label>
                <input id="reg-phone" type="tel" className="input" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="reg-email">Email address</label>
                <input id="reg-email" type="email" className="input" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="reg-password">Password (8+ characters)</label>
                <input id="reg-password" type="password" minLength={8} className="input" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Creating account..." : "Create account"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("login")}>
                Back to sign in
              </button>
            </form>
          ) : null}

          {mode === "verify" ? (
            <form onSubmit={handleVerify} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {devCodeHint ? (
                <div className="form-success">
                  SMTP is not configured locally. Development verification code:{" "}
                  <strong className="mono">{devCodeHint}</strong>
                </div>
              ) : null}
              <div className="field">
                <label htmlFor="verify-code">6-digit verification code</label>
                <input
                  id="verify-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  className="input mono"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Verifying..." : "Verify email"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("/")}>
                Continue to workspace
              </button>
            </form>
          ) : null}
        </div>
      </main>
    </div>
  );
}
