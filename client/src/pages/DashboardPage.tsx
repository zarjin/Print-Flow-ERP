import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cog,
  FileCheck2,
  PackageCheck,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { StagePipelineChart, ThroughputChart, TurnaroundChart } from "../components/Charts";
import { ProgressBar } from "../components/StageProgress";
import { useAuth } from "../context/AuthContext";
import type { DashboardData } from "../types";
import { formatCurrency, formatDate, humanizeEnum, isStaff, priorityBadgeClass } from "../utils/format";

export function DashboardPage() {
  const { user, subscribeRealtime } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const staff = isStaff(user?.role);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<DashboardData>("/api/v1/dashboard");
      setData(res.data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Live SSE auto-refresh on any workflow/order/payment/inventory event
  useEffect(() => {
    return subscribeRealtime(() => {
      void load();
    });
  }, [subscribeRealtime, load]);

  if (loading && !data) {
    return (
      <div className="empty-state">
        <div className="spinner" />
        <span>Loading live production analytics...</span>
      </div>
    );
  }

  if (error && !data) {
    return <div className="form-error">{error}</div>;
  }

  if (!data) return null;

  const { kpis, performance } = data;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Production Dashboard</h1>
          <p className="page-subtitle">
            Real-time printing workflow overview across all 11 production stages.
          </p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn" onClick={() => void load()}>
            <RefreshCw size={15} />
            Refresh
          </button>
          <Link to="/orders" className="btn btn-primary">
            View All Orders
          </Link>
        </div>
      </div>

      {/* Required 7 Printing Workflow KPIs */}
      <section className="kpi-grid" aria-label="Printing workflow key metrics">
        <button type="button" className="kpi-card" onClick={() => navigate("/orders")}>
          <div className="kpi-top">
            <span>Total Printing Orders</span>
            <ClipboardList size={16} color="#0c59cf" />
          </div>
          <div className="kpi-value">{kpis.totalPrintingOrders}</div>
          <div className="kpi-foot">Active &amp; delivered jobs</div>
        </button>

        <button type="button" className="kpi-card" onClick={() => navigate("/orders?stage=ORDER_CREATED")}>
          <div className="kpi-top">
            <span>Pending Orders</span>
            <Clock size={16} color="#64748b" />
          </div>
          <div className="kpi-value">{kpis.pendingOrders}</div>
          <div className="kpi-foot">Created, review &amp; queue</div>
        </button>

        <button type="button" className="kpi-card" onClick={() => navigate("/board")}>
          <div className="kpi-top">
            <span>In Production</span>
            <Cog size={16} color="#0369a1" />
          </div>
          <div className="kpi-value">{kpis.inProductionOrders}</div>
          <div className="kpi-foot">Pre-press to packaging</div>
        </button>

        <button type="button" className="kpi-card" onClick={() => navigate("/orders?stage=DELIVERED")}>
          <div className="kpi-top">
            <span>Completed Orders</span>
            <CheckCircle2 size={16} color="#0f766e" />
          </div>
          <div className="kpi-value">{kpis.completedOrders}</div>
          <div className="kpi-foot">{kpis.readyForDelivery} ready for delivery</div>
        </button>

        <button type="button" className="kpi-card" onClick={() => navigate("/orders?delayed=true")}>
          <div className="kpi-top">
            <span>Delayed Orders</span>
            <AlertTriangle size={16} color="#be185d" />
          </div>
          <div className="kpi-value" style={{ color: kpis.delayedOrders > 0 ? "var(--magenta)" : undefined }}>
            {kpis.delayedOrders}
          </div>
          <div className="kpi-foot">Past target due date</div>
        </button>

        <button type="button" className="kpi-card" onClick={() => navigate("/orders?awaitingApproval=true")}>
          <div className="kpi-top">
            <span>Awaiting Approval</span>
            <FileCheck2 size={16} color="#b45309" />
          </div>
          <div className="kpi-value" style={{ color: kpis.awaitingApproval > 0 ? "var(--amber)" : undefined }}>
            {kpis.awaitingApproval}
          </div>
          <div className="kpi-foot">Design proofs pending sign-off</div>
        </button>

        <div className="kpi-card" style={{ cursor: "default" }}>
          <div className="kpi-top">
            <span>On-Time Performance</span>
            <TrendingUp size={16} color="#0f766e" />
          </div>
          <div className="kpi-value">{performance.onTimeRate}%</div>
          <div className="kpi-foot">Avg progress {performance.avgProgressPercent}%</div>
        </div>
      </section>

      {/* Pipeline & Throughput Charts */}
      <section className="grid-dashboard-top">
        <div className="card card-pad">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
            <div>
              <h2 style={{ fontSize: "1.02rem" }}>11-Stage Pipeline Distribution</h2>
              <p className="field-hint">Click any stage bar to filter matching printing orders.</p>
            </div>
            <PackageCheck size={17} color="#64748b" />
          </div>
          <StagePipelineChart
            data={data.stageBreakdown}
            onSelectStage={(stage) => navigate(`/orders?stage=${stage}`)}
          />
        </div>

        <div className="card card-pad" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 16 }}>
          <div>
            <h2 style={{ fontSize: "1.02rem" }}>14-Day Production Throughput</h2>
            <p className="field-hint">Orders created versus orders delivered.</p>
          </div>
          <ThroughputChart data={performance.dailyThroughput} />
          <div className="grid-3" style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 12, gap: 10 }}>
            <div>
              <div className="field-hint">Total Billed</div>
              <div className="mono" style={{ fontWeight: 700, fontSize: "0.95rem" }}>
                {formatCurrency(performance.totalRevenueBilled)}
              </div>
            </div>
            <div>
              <div className="field-hint">Collected</div>
              <div className="mono" style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--teal)" }}>
                {formatCurrency(performance.totalCollected)}
              </div>
            </div>
            <div>
              <div className="field-hint">Outstanding</div>
              <div className="mono" style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--amber)" }}>
                {formatCurrency(performance.outstandingBalance)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Queues: Delayed & Awaiting Approval */}
      <section className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2>Delayed Orders</h2>
            <Link to="/orders?delayed=true" style={{ fontSize: "0.8rem", fontWeight: 600 }}>
              View all
            </Link>
          </div>
          {data.delayedOrders.length === 0 ? (
            <div className="empty-state">All active orders are on schedule.</div>
          ) : (
            <ul className="queue-list">
              {data.delayedOrders.map((order) => (
                <li key={order.id} className="queue-item">
                  <div style={{ minWidth: 0 }}>
                    <Link to={`/orders/${order.id}`} style={{ fontWeight: 600, color: "var(--ink-primary)" }}>
                      {order.title}
                    </Link>
                    <div className="field-hint">
                      <span className="mono">{order.trackingId}</span> · {order.currentStageLabel} · Due {formatDate(order.dueDate)}
                    </div>
                  </div>
                  <span className={priorityBadgeClass(order.priority)}>{order.priority}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Awaiting Design Approval</h2>
            <Link to="/orders?awaitingApproval=true" style={{ fontSize: "0.8rem", fontWeight: 600 }}>
              Review queue
            </Link>
          </div>
          {data.awaitingApprovalOrders.length === 0 ? (
            <div className="empty-state">No proofs waiting for approval.</div>
          ) : (
            <ul className="queue-list">
              {data.awaitingApprovalOrders.map((order) => (
                <li key={order.id} className="queue-item">
                  <div style={{ minWidth: 0 }}>
                    <Link to={`/orders/${order.id}`} style={{ fontWeight: 600, color: "var(--ink-primary)" }}>
                      {order.title}
                    </Link>
                    <div className="field-hint">
                      <span className="mono">{order.trackingId}</span> · {order.customer.companyName || order.customer.name}
                    </div>
                  </div>
                  <Link to={`/orders/${order.id}`} className="btn btn-sm btn-primary">
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Performance Turnaround + Alerts / Workload */}
      <section className={staff ? "grid-3" : "grid-2"}>
        <div className="card card-pad">
          <h2 style={{ fontSize: "1rem", marginBottom: 4 }}>Avg. Stage Turnaround</h2>
          <p className="field-hint" style={{ marginBottom: 14 }}>
            Average elapsed hours from stage start to completion.
          </p>
          <TurnaroundChart data={performance.stageTurnaround} />
        </div>

        {staff ? (
          <div className="card">
            <div className="card-header">
              <h2>Low Stock Alerts</h2>
              <Link to="/inventory?lowStock=true" style={{ fontSize: "0.8rem", fontWeight: 600 }}>
                Inventory
              </Link>
            </div>
            {data.lowStockAlerts.length === 0 ? (
              <div className="empty-state">All stock levels are healthy.</div>
            ) : (
              <ul className="queue-list">
                {data.lowStockAlerts.map((item) => (
                  <li key={item.id} className="queue-item">
                    <div>
                      <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>{item.name}</div>
                      <div className="field-hint mono">
                        {item.sku} · Reorder at {item.reorderLevel} {item.unit}
                      </div>
                    </div>
                    <span className="badge badge-danger mono">
                      {item.quantityOnHand} {item.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {staff ? (
          <div className="card">
            <div className="card-header">
              <h2>Employee Workload</h2>
            </div>
            <ul className="queue-list">
              {data.workload.map((member) => (
                <li key={member.id} className="queue-item">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.85rem" }}>{member.name}</div>
                    <div className="field-hint">{humanizeEnum(member.role)}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span className="badge badge-brand">{member.activeStages} active</span>
                    <div className="field-hint">{member.completedStages} done</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="card">
            <div className="card-header">
              <h2>Recent Orders</h2>
            </div>
            <ul className="queue-list">
              {data.recentOrders.map((order) => (
                <li key={order.id} className="queue-item">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <Link to={`/orders/${order.id}`} style={{ fontWeight: 600, color: "var(--ink-primary)" }}>
                      {order.title}
                    </Link>
                    <div style={{ marginTop: 6 }}>
                      <ProgressBar value={order.progressPercent} label={order.title} delayed={order.isDelayed} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}
