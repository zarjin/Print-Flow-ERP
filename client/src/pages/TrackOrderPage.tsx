import React, { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Search, CheckCircle2, Clock } from "lucide-react";
import { apiRequest } from "../api/client";
import { BrandMark } from "../components/BrandMark";
import { ProgressBar } from "../components/StageProgress";
import { useAuth } from "../context/AuthContext";
import type { StageStatus, WorkflowStage } from "../types";
import { formatDate, formatDateTime, humanizeEnum, stageStatusBadgeClass } from "../utils/format";

interface TrackResult {
  id: string;
  trackingId: string;
  title: string;
  printType: string;
  quantity: number;
  priority: string;
  currentStage: WorkflowStage;
  currentStageLabel: string;
  progressPercent: number;
  status: string;
  isDelayed: boolean;
  dueDate: string | null;
  deliveredAt: string | null;
  customerName: string;
  stages: Array<{
    stage: WorkflowStage;
    label: string;
    sequence: number;
    status: StageStatus;
    startedAt: string | null;
    completedAt: string | null;
  }>;
  timeline: Array<{
    id: string;
    stageLabel: string;
    toStageLabel: string | null;
    action: string;
    createdAt: string;
  }>;
}

export function TrackOrderPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const initialId = params.get("id") || "";
  const [query, setQuery] = useState(initialId);
  const [result, setResult] = useState<TrackResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lookup = useCallback(async (id: string) => {
    const clean = id.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<TrackResult>(`/api/v1/orders/track/${encodeURIComponent(clean)}`, {
        skipAuthRefresh: true,
      });
      setResult(res.data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Order not found.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialId) {
      setQuery(initialId);
      void lookup(initialId);
    }
  }, [initialId, lookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim().toUpperCase();
    if (!clean) return;
    setParams({ id: clean });
    void lookup(clean);
  };

  const content = (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="page-header">
        <div>
          <h1>Track Printing Order</h1>
          <p className="page-subtitle">
            Enter a unique tracking ID (for example <span className="mono">PFE-2026-00007</span>) to inspect live 11-stage production progress.
          </p>
        </div>
        {!user ? (
          <Link to="/login" className="btn">
            <ArrowLeft size={15} />
            Back to Sign In
          </Link>
        ) : null}
      </div>

      <section className="card card-pad">
        <search>
          <form onSubmit={handleSubmit} style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 240, position: "relative" }}>
              <label htmlFor="tracking-lookup-input" className="visually-hidden">
                Tracking ID
              </label>
              <input
                id="tracking-lookup-input"
                type="search"
                className="input mono"
                placeholder="PFE-2026-00010"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              <Search size={16} />
              {loading ? "Looking up..." : "Track Order"}
            </button>
          </form>
        </search>

        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>Try sample IDs:</span>
          {["PFE-2026-00001", "PFE-2026-00007", "PFE-2026-00010"].map((sample) => (
            <button
              key={sample}
              type="button"
              className="btn btn-sm btn-ghost mono"
              onClick={() => {
                setQuery(sample);
                setParams({ id: sample });
                void lookup(sample);
              }}
            >
              {sample}
            </button>
          ))}
        </div>
      </section>

      {error ? (
        <div className="form-error" role="alert">
          {error}
        </div>
      ) : null}

      {result ? (
        <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="mono" style={{ fontWeight: 700, color: "var(--brand)", fontSize: "0.95rem" }}>
                  {result.trackingId}
                </span>
                <span className={result.isDelayed ? "badge badge-magenta" : "badge badge-brand"}>
                  {result.isDelayed ? "Delayed" : result.currentStageLabel}
                </span>
              </div>
              <h2 style={{ marginTop: 6, fontSize: "1.3rem" }}>{result.title}</h2>
              <p className="page-subtitle">
                {result.customerName} · {humanizeEnum(result.printType)} · Qty {result.quantity.toLocaleString()} · Due {formatDate(result.dueDate)}
              </p>
            </div>
            {user ? (
              <Link to={`/orders/${result.id}`} className="btn btn-primary btn-sm">
                Open Order Workspace
              </Link>
            ) : null}
          </div>

          <ProgressBar
            value={result.progressPercent}
            label={`Order ${result.trackingId} completion progress`}
            delayed={result.isDelayed}
          />

          <div className="grid-2">
            <div>
              <h3 style={{ fontSize: "0.95rem", marginBottom: 12 }}>11-Stage Progress</h3>
              <ol className="history-list">
                {result.stages.map((st) => (
                  <li key={st.stage} className="history-item" style={{ gridTemplateColumns: "22px minmax(0, 1fr)" }}>
                    {st.status === "COMPLETED" ? (
                      <CheckCircle2 size={18} color="#0f766e" style={{ marginTop: 2 }} />
                    ) : st.stage === result.currentStage ? (
                      <Clock size={18} color="#0c59cf" style={{ marginTop: 2 }} />
                    ) : (
                      <span
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: "50%",
                          border: "2px solid var(--border-strong)",
                          display: "inline-block",
                          marginTop: 2,
                        }}
                      />
                    )}
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: "0.86rem" }}>
                          {st.sequence}. {st.label}
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                          {st.completedAt
                            ? `Completed ${formatDateTime(st.completedAt)}`
                            : st.startedAt
                              ? `Started ${formatDateTime(st.startedAt)}`
                              : "Pending"}
                        </div>
                      </div>
                      <span className={stageStatusBadgeClass(st.status)}>
                        {humanizeEnum(st.status)}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <h3 style={{ fontSize: "0.95rem", marginBottom: 12 }}>Recent Milestones</h3>
              <ul className="history-list">
                {result.timeline.map((item) => (
                  <li key={item.id} className="history-item">
                    <span className="history-dot" aria-hidden="true" />
                    <div>
                      <div style={{ fontSize: "0.85rem", fontWeight: 600 }}>
                        {humanizeEnum(item.action)} — {item.toStageLabel || item.stageLabel}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                        {formatDateTime(item.createdAt)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );

  if (user) return content;

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-canvas)" }}>
      <header className="topbar">
        <Link to="/login" style={{ display: "flex", alignItems: "center", gap: 10, color: "inherit", textDecoration: "none" }}>
          <BrandMark size={28} />
          <strong style={{ fontFamily: "var(--font-display)" }}>Print Flow ERP</strong>
        </Link>
        <Link to="/login" className="btn btn-primary btn-sm">
          Sign In
        </Link>
      </header>
      <main className="page-content" style={{ maxWidth: 1060 }}>
        {content}
      </main>
    </div>
  );
}
