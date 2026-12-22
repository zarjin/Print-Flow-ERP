import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { apiRequest } from "../api/client";
import { Modal } from "../components/Modal";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { OrderSummary, PaymentMethod, PaymentRecord } from "../types";
import { formatCurrency, formatDateTime, humanizeEnum } from "../utils/format";

export function PaymentsPage() {
  const { user, subscribeRealtime } = useAuth();
  const { pushToast } = useToast();
  const canRecord = ["ADMIN", "MANAGER", "SALES"].includes(user?.role || "");
  const canRefund = ["ADMIN", "MANAGER"].includes(user?.role || "");

  const [items, setItems] = useState<PaymentRecord[]>([]);
  const [totalCollected, setTotalCollected] = useState(0);
  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [orderId, setOrderId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "50" });
      if (search.trim()) qs.set("search", search.trim());
      if (methodFilter) qs.set("method", methodFilter);
      const res = await apiRequest<{ items: PaymentRecord[]; totalCollected: number }>(`/api/v1/payments?${qs.toString()}`);
      setItems(res.data.items);
      setTotalCollected(res.data.totalCollected);
    } finally {
      setLoading(false);
    }
  }, [search, methodFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return subscribeRealtime((evt) => {
      if (evt.type === "payment.recorded") void load();
    });
  }, [subscribeRealtime, load]);

  const openModal = async () => {
    setModalOpen(true);
    const res = await apiRequest<OrderSummary[]>("/api/v1/orders?limit=100");
    setOrders(res.data.filter((o) => o.status !== "CANCELLED"));
    const first = res.data.find((o) => o.balanceDue > 0) || res.data[0];
    if (first) {
      setOrderId(first.id);
      setAmount(String(first.balanceDue || first.totalAmount || ""));
    }
  };

  const handleRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/v1/payments", {
        method: "POST",
        body: JSON.stringify({
          orderId,
          amount: Number(amount),
          method,
          reference: reference || null,
          note: note || null,
        }),
      });
      pushToast("Payment recorded and order balance updated.", "success");
      setModalOpen(false);
      setReference("");
      setNote("");
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not record payment.", "error");
    }
  };

  const handleRefund = async (id: string) => {
    try {
      await apiRequest(`/api/v1/payments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "REFUNDED", note: "Marked refunded via Payments ledger" }),
      });
      pushToast("Payment marked as refunded.", "info");
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Refund update failed.", "error");
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Payments Ledger</h1>
          <p className="page-subtitle">
            Total completed collections: <strong className="mono" style={{ color: "var(--teal)" }}>{formatCurrency(totalCollected)}</strong>
          </p>
        </div>
        {canRecord ? (
          <button type="button" className="btn btn-primary" onClick={() => void openModal()}>
            <Plus size={16} /> Record Payment
          </button>
        ) : null}
      </div>

      <section className="card">
        <div className="filter-bar">
          <div className="filter-search">
            <Search size={15} />
            <input type="search" className="input" placeholder="Search tracking ID, customer, or reference..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select" style={{ width: 170 }} aria-label="Filter by method" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
            <option value="">All methods</option>
            {["CASH", "BANK_TRANSFER", "CARD", "MOBILE_BANKING", "CHECK", "OTHER"].map((m) => (
              <option key={m} value={m}>{humanizeEnum(m)}</option>
            ))}
          </select>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Order</th>
                <th scope="col">Customer</th>
                <th scope="col">Method</th>
                <th scope="col">Reference</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
                {canRefund ? <th scope="col">Action</th> : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={canRefund ? 8 : 7} style={{ textAlign: "center", padding: 32 }}><div className="spinner" style={{ margin: "0 auto" }} /></td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={canRefund ? 8 : 7} style={{ textAlign: "center", padding: 32, color: "var(--ink-muted)" }}>No payment records found.</td></tr>
              ) : (
                items.map((p) => (
                  <tr key={p.id}>
                    <td>{formatDateTime(p.paidAt)}</td>
                    <td>
                      <Link to={`/orders/${p.order.id}`} className="mono" style={{ fontWeight: 700 }}>{p.order.trackingId}</Link>
                      <div className="field-hint">{p.order.title}</div>
                    </td>
                    <td>{p.customer.companyName || p.customer.name}</td>
                    <td>{humanizeEnum(p.method)}</td>
                    <td className="mono">{p.reference || "—"}</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{formatCurrency(p.amount)}</td>
                    <td>
                      <span className={p.status === "COMPLETED" ? "badge badge-teal" : p.status === "REFUNDED" ? "badge badge-magenta" : "badge badge-amber"}>
                        {p.status}
                      </span>
                    </td>
                    {canRefund ? (
                      <td>
                        {p.status === "COMPLETED" ? (
                          <button type="button" className="btn btn-sm" onClick={() => void handleRefund(p.id)}>
                            Refund
                          </button>
                        ) : "—"}
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Payment">
        <form onSubmit={handleRecord} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="field">
            <label htmlFor="pay-order">Order *</label>
            <select
              id="pay-order"
              className="select"
              required
              value={orderId}
              onChange={(e) => {
                setOrderId(e.target.value);
                const selected = orders.find((o) => o.id === e.target.value);
                if (selected) setAmount(String(selected.balanceDue || selected.totalAmount || ""));
              }}
            >
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.trackingId} — {o.title} (Due: {formatCurrency(o.balanceDue)})
                </option>
              ))}
            </select>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="pay-amount">Amount ($) *</label>
              <input id="pay-amount" type="number" step="0.01" min="0.01" className="input" required value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pay-method">Method</label>
              <select id="pay-method" className="select" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {["CASH", "BANK_TRANSFER", "CARD", "MOBILE_BANKING", "CHECK", "OTHER"].map((m) => (
                  <option key={m} value={m}>{humanizeEnum(m)}</option>
                ))}
              </select>
            </div>
            <div className="field span-2">
              <label htmlFor="pay-ref">Transaction reference</label>
              <input id="pay-ref" className="input mono" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
            <div className="field span-2">
              <label htmlFor="pay-note">Note</label>
              <input id="pay-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Payment</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
