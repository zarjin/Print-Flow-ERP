import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, RefreshCw } from "lucide-react";
import { apiRequest } from "../api/client";
import { ProgressBar } from "../components/StageProgress";
import { useAuth } from "../context/AuthContext";
import type { OrderSummary } from "../types";
import { WORKFLOW_STAGES, formatDate, priorityBadgeClass } from "../utils/format";

export function BoardPage() {
  const { user, subscribeRealtime } = useAuth();
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [priorityFilter, setPriorityFilter] = useState("");

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ limit: "100" });
      if (priorityFilter) qs.set("priority", priorityFilter);
      const res = await apiRequest<OrderSummary[]>(`/api/v1/orders?${qs.toString()}`);
      setOrders(res.data);
    } finally {
      setLoading(false);
    }
  }, [priorityFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return subscribeRealtime(() => {
      void load();
    });
  }, [subscribeRealtime, load]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Production Board</h1>
          <p className="page-subtitle">
            Live 11-stage Kanban view across design, pre-press, press floor, QC, packaging, and delivery.
          </p>
        </div>
        <div className="page-actions">
          <label htmlFor="board-priority" className="visually-hidden">
            Filter by priority
          </label>
          <select
            id="board-priority"
            className="select"
            style={{ width: 150 }}
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="NORMAL">Normal</option>
            <option value="LOW">Low</option>
          </select>
          <button type="button" className="btn" onClick={() => void load()}>
            <RefreshCw size={15} />
            Refresh
          </button>
          {["ADMIN", "MANAGER", "SALES"].includes(user?.role || "") ? (
            <Link to="/orders?new=1" className="btn btn-primary">
              <Plus size={15} />
              New Order
            </Link>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="empty-state">
          <div className="spinner" />
          <span>Loading production lanes...</span>
        </div>
      ) : (
        <div className="board-scroll" role="region" aria-label="11-stage production board">
          {WORKFLOW_STAGES.map((stage) => {
            const laneOrders = orders.filter(
              (o) => o.currentStage === stage.stage && o.status !== "CANCELLED",
            );
            return (
              <section key={stage.stage} className="board-col">
                <header className="board-col-header">
                  <span className="board-col-title">{stage.label}</span>
                  <span className="badge badge-neutral mono">{laneOrders.length}</span>
                </header>
                {laneOrders.length === 0 ? (
                  <div style={{ padding: "14px 8px", fontSize: "0.78rem", color: "var(--ink-muted)", textAlign: "center" }}>
                    Empty
                  </div>
                ) : (
                  laneOrders.map((order) => (
                    <Link key={order.id} to={`/orders/${order.id}`} className="board-card">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span className="mono" style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--brand)" }}>
                          {order.trackingId}
                        </span>
                        <span className={priorityBadgeClass(order.priority)}>{order.priority}</span>
                      </div>
                      <div style={{ fontWeight: 600, fontSize: "0.86rem", lineHeight: 1.3 }}>
                        {order.title}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                        {order.customer.companyName || order.customer.name}
                      </div>
                      <ProgressBar
                        value={order.progressPercent}
                        label={`${order.trackingId} progress`}
                        delayed={order.isDelayed}
                      />
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", color: order.isDelayed ? "var(--magenta)" : "var(--ink-muted)", fontWeight: order.isDelayed ? 600 : 400 }}>
                        <span>{order.assignedTo?.name?.split(" ")[0] || "Unassigned"}</span>
                        <span>{order.isDelayed ? "Overdue" : `Due ${formatDate(order.dueDate)}`}</span>
                      </div>
                    </Link>
                  ))
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
