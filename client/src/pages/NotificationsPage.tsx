import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, CheckCheck, Radar } from "lucide-react";
import { apiRequest } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { NotificationItem } from "../types";
import { formatDateTime, humanizeEnum } from "../utils/format";

export function NotificationsPage() {
  const { user, setUnreadCount, subscribeRealtime } = useAuth();
  const { pushToast } = useToast();
  const canScan = ["ADMIN", "MANAGER"].includes(user?.role || "");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: NotificationItem[]; unreadCount: number }>(
        "/api/v1/notifications?limit=60",
      );
      setItems(res.data.items);
      setUnreadCount(res.data.unreadCount);
    } finally {
      setLoading(false);
    }
  }, [setUnreadCount]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return subscribeRealtime((evt) => {
      if (evt.type === "notification.created") void load();
    });
  }, [subscribeRealtime, load]);

  const markRead = async (id: string) => {
    await apiRequest(`/api/v1/notifications/${id}/read`, { method: "PATCH" });
    await load();
  };

  const markAllRead = async () => {
    await apiRequest("/api/v1/notifications/read-all", { method: "PATCH" });
    pushToast("All notifications marked read.", "success");
    await load();
  };

  const runDelayScan = async () => {
    const res = await apiRequest<{ delayedOrdersScanned: number }>("/api/v1/notifications/scan-delayed", {
      method: "POST",
    });
    pushToast(`Delayed order scan finished (${res.data.delayedOrdersScanned} overdue).`, "info");
    await load();
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Notifications</h1>
          <p className="page-subtitle">Automated alerts for stage changes, approvals, rework requests, delays, and low stock.</p>
        </div>
        <div className="page-actions">
          {canScan ? (
            <button type="button" className="btn" onClick={() => void runDelayScan()}>
              <Radar size={15} /> Scan Delayed Orders
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={() => void markAllRead()}>
            <CheckCheck size={15} /> Mark All Read
          </button>
        </div>
      </div>

      <section className="card">
        {loading ? (
          <div className="empty-state"><div className="spinner" /></div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <Bell size={24} />
            <span>No notifications yet.</span>
          </div>
        ) : (
          <ul className="queue-list">
            {items.map((n) => (
              <li
                key={n.id}
                className="queue-item"
                style={{ background: n.isRead ? undefined : "var(--brand-soft)" }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "0.88rem" }}>{n.title}</strong>
                    <span className="badge badge-neutral">{humanizeEnum(n.type)}</span>
                    {!n.isRead ? <span className="badge badge-brand">Unread</span> : null}
                  </div>
                  <p style={{ fontSize: "0.83rem", color: "var(--ink-secondary)", marginTop: 3 }}>
                    {n.message}
                  </p>
                  <div className="field-hint" style={{ marginTop: 3 }}>
                    {formatDateTime(n.createdAt)}
                    {n.order ? (
                      <>
                        {" · "}
                        <Link to={`/orders/${n.order.id}`} className="mono">{n.order.trackingId}</Link>
                      </>
                    ) : null}
                  </div>
                </div>
                {!n.isRead ? (
                  <button type="button" className="btn btn-sm" onClick={() => void markRead(n.id)}>
                    Mark read
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
