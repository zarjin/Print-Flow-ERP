import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowUpDown, Plus, Search, Trash2 } from "lucide-react";
import { apiRequest } from "../api/client";
import { Modal } from "../components/Modal";
import { ProgressBar } from "../components/StageProgress";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type {
  Customer,
  InventoryItem,
  OrderPriority,
  OrderSummary,
  PaginationMeta,
  PrintType,
  User,
} from "../types";
import {
  WORKFLOW_STAGES,
  formatCurrency,
  formatDate,
  humanizeEnum,
  isStaff,
  paymentBadgeClass,
  priorityBadgeClass,
  stageStatusBadgeClass,
} from "../utils/format";

interface DraftItem {
  name: string;
  inventoryItemId: string;
  quantity: string;
  unitPrice: string;
  materialQty: string;
}

export function OrdersPage() {
  const { user, subscribeRealtime } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const staff = isStaff(user?.role);
  const canCreate = ["ADMIN", "MANAGER", "SALES"].includes(user?.role || "");

  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 12, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [stageFilter, setStageFilter] = useState(searchParams.get("stage") || "");
  const [priorityFilter, setPriorityFilter] = useState(searchParams.get("priority") || "");
  const [delayedOnly, setDelayedOnly] = useState(searchParams.get("delayed") === "true");
  const [awaitingOnly, setAwaitingOnly] = useState(searchParams.get("awaitingApproval") === "true");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  // Create modal state
  const [modalOpen, setModalOpen] = useState(searchParams.get("new") === "1" && canCreate);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [staffList, setStaffList] = useState<User[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [printType, setPrintType] = useState<PrintType>("DIGITAL");
  const [priority, setPriority] = useState<OrderPriority>("NORMAL");
  const [quantity, setQuantity] = useState("100");
  const [substrate, setSubstrate] = useState("300gsm Gloss Art Card");
  const [colorMode, setColorMode] = useState("CMYK");
  const [finishingSpec, setFinishingSpec] = useState("");
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [assignedToId, setAssignedToId] = useState("");
  const [description, setDescription] = useState("");
  const [items, setItems] = useState<DraftItem[]>([
    { name: "", inventoryItemId: "", quantity: "100", unitPrice: "2.50", materialQty: "10" },
  ]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "12",
        sortBy,
        sortDir,
      });
      if (search.trim()) qs.set("search", search.trim());
      if (stageFilter) qs.set("stage", stageFilter);
      if (priorityFilter) qs.set("priority", priorityFilter);
      if (delayedOnly) qs.set("delayed", "true");
      if (awaitingOnly) qs.set("awaitingApproval", "true");
      const res = await apiRequest<OrderSummary[]>(`/api/v1/orders?${qs.toString()}`);
      setOrders(res.data);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Failed to load orders.", "error");
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, sortDir, search, stageFilter, priorityFilter, delayedOnly, awaitingOnly, pushToast]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    return subscribeRealtime(() => {
      void loadOrders();
    });
  }, [subscribeRealtime, loadOrders]);

  const loadLookups = useCallback(async () => {
    if (!canCreate) return;
    const [custRes, invRes, staffRes] = await Promise.all([
      apiRequest<Customer[]>("/api/v1/customers?limit=100"),
      apiRequest<InventoryItem[]>("/api/v1/inventory?limit=100"),
      apiRequest<User[]>("/api/v1/users/staff"),
    ]);
    setCustomers(custRes.data);
    setInventory(invRes.data);
    setStaffList(staffRes.data);
    if (!customerId && custRes.data[0]) setCustomerId(custRes.data[0].id);
  }, [canCreate, customerId]);

  useEffect(() => {
    if (modalOpen) {
      void loadLookups();
    }
  }, [modalOpen, loadLookups]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
    setPage(1);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const preparedItems = items
        .filter((it) => it.name.trim())
        .map((it) => ({
          name: it.name.trim(),
          inventoryItemId: it.inventoryItemId || null,
          quantity: Math.max(0.01, Number(it.quantity) || 1),
          unitPrice: Math.max(0, Number(it.unitPrice) || 0),
          materialQty: Math.max(0, Number(it.materialQty) || 0),
        }));

      const res = await apiRequest<{ id: string; trackingId: string }>("/api/v1/orders", {
        method: "POST",
        body: JSON.stringify({
          customerId,
          title,
          description: description || null,
          printType,
          priority,
          quantity: Math.max(1, Number(quantity) || 1),
          substrate: substrate || null,
          colorMode: colorMode || null,
          finishingSpec: finishingSpec || null,
          dueDate: dueDate ? new Date(`${dueDate}T17:00:00Z`).toISOString() : null,
          assignedToId: assignedToId || null,
          items: preparedItems,
        }),
      });
      pushToast(`Order ${res.data.trackingId} created with 11 workflow stages.`, "success");
      setModalOpen(false);
      setSearchParams({});
      navigate(`/orders/${res.data.id}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not create order.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Printing Orders</h1>
          <p className="page-subtitle">
            Search, filter, sort, and manage orders across the 11-stage production lifecycle.
          </p>
        </div>
        <div className="page-actions">
          {canCreate ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setFormError(null);
                setModalOpen(true);
              }}
            >
              <Plus size={16} />
              New Printing Order
            </button>
          ) : null}
        </div>
      </div>

      <section className="card">
        <search>
          <div className="filter-bar">
            <div className="filter-search">
              <Search size={15} />
              <label htmlFor="orders-search" className="visually-hidden">
                Search printing orders
              </label>
              <input
                id="orders-search"
                type="search"
                className="input"
                placeholder="Search tracking ID, title, or customer..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <select
              className="select"
              style={{ width: 175 }}
              aria-label="Filter by workflow stage"
              value={stageFilter}
              onChange={(e) => {
                setStageFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All 11 stages</option>
              {WORKFLOW_STAGES.map((s) => (
                <option key={s.stage} value={s.stage}>
                  {s.label}
                </option>
              ))}
            </select>

            <select
              className="select"
              style={{ width: 140 }}
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All priorities</option>
              <option value="URGENT">Urgent</option>
              <option value="HIGH">High</option>
              <option value="NORMAL">Normal</option>
              <option value="LOW">Low</option>
            </select>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.82rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={delayedOnly}
                onChange={(e) => {
                  setDelayedOnly(e.target.checked);
                  setPage(1);
                }}
              />
              Delayed
            </label>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.82rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={awaitingOnly}
                onChange={(e) => {
                  setAwaitingOnly(e.target.checked);
                  setPage(1);
                }}
              />
              Awaiting Approval
            </label>
          </div>
        </search>

        <div className="table-wrap">
          <table className="data-table">
            <caption className="visually-hidden">Printing workflow orders</caption>
            <thead>
              <tr>
                <th scope="col">
                  <button type="button" className="btn-ghost" style={{ padding: 0, fontWeight: 600, fontSize: "0.73rem", textTransform: "uppercase", display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", border: 0 }} onClick={() => toggleSort("trackingId")}>
                    Tracking ID <ArrowUpDown size={12} />
                  </button>
                </th>
                <th scope="col">Order / Customer</th>
                <th scope="col">Stage</th>
                <th scope="col">
                  <button type="button" className="btn-ghost" style={{ padding: 0, fontWeight: 600, fontSize: "0.73rem", textTransform: "uppercase", display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", border: 0 }} onClick={() => toggleSort("progressPercent")}>
                    Progress <ArrowUpDown size={12} />
                  </button>
                </th>
                <th scope="col">Priority</th>
                <th scope="col">
                  <button type="button" className="btn-ghost" style={{ padding: 0, fontWeight: 600, fontSize: "0.73rem", textTransform: "uppercase", display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", border: 0 }} onClick={() => toggleSort("dueDate")}>
                    Due Date <ArrowUpDown size={12} />
                  </button>
                </th>
                {staff ? (
                  <th scope="col">
                    <button type="button" className="btn-ghost" style={{ padding: 0, fontWeight: 600, fontSize: "0.73rem", textTransform: "uppercase", display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", border: 0 }} onClick={() => toggleSort("totalAmount")}>
                      Total / Payment <ArrowUpDown size={12} />
                    </button>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={staff ? 7 : 6} style={{ textAlign: "center", padding: 36 }}>
                    <div className="spinner" style={{ margin: "0 auto" }} />
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={staff ? 7 : 6} style={{ textAlign: "center", padding: 36, color: "var(--ink-muted)" }}>
                    No printing orders match the active filters.
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={`/orders/${order.id}`} className="mono" style={{ fontWeight: 700 }}>
                        {order.trackingId}
                      </Link>
                      {order.isDelayed ? (
                        <div>
                          <span className="badge badge-magenta" style={{ marginTop: 4 }}>
                            Delayed
                          </span>
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <Link to={`/orders/${order.id}`} style={{ fontWeight: 600, color: "var(--ink-primary)" }}>
                        {order.title}
                      </Link>
                      <div className="field-hint">
                        {order.customer.companyName || order.customer.name} · {humanizeEnum(order.printType)} ({order.quantity.toLocaleString()})
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: "0.82rem" }}>{order.currentStageLabel}</div>
                      <span className={stageStatusBadgeClass(order.currentStageStatus)} style={{ marginTop: 3 }}>
                        {humanizeEnum(order.currentStageStatus || order.status)}
                      </span>
                    </td>
                    <td style={{ minWidth: 145 }}>
                      <ProgressBar
                        value={order.progressPercent}
                        label={`${order.trackingId} progress`}
                        delayed={order.isDelayed}
                      />
                    </td>
                    <td>
                      <span className={priorityBadgeClass(order.priority)}>{order.priority}</span>
                    </td>
                    <td className="tabular">
                      <span style={{ color: order.isDelayed ? "var(--magenta)" : undefined, fontWeight: order.isDelayed ? 600 : 400 }}>
                        {formatDate(order.dueDate)}
                      </span>
                      <div className="field-hint">{order.assignedTo?.name || "Unassigned"}</div>
                    </td>
                    {staff ? (
                      <td className="tabular">
                        <div className="mono" style={{ fontWeight: 600 }}>
                          {formatCurrency(order.totalAmount)}
                        </div>
                        <span className={paymentBadgeClass(order.paymentStatus)} style={{ marginTop: 3 }}>
                          {order.paymentStatus}
                        </span>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="pagination-bar">
          <span>
            Showing <strong>{orders.length}</strong> of <strong>{meta.total}</strong> orders
          </span>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <span className="mono" style={{ padding: "0 6px" }}>
              {meta.page} / {meta.totalPages}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          if (searchParams.get("new")) setSearchParams({});
        }}
        title="Create Printing Order"
        wide
      >
        <form id="create-order-form" onSubmit={handleCreateOrder} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {formError ? <div className="form-error">{formError}</div> : null}

          <div className="form-grid">
            <div className="field span-2">
              <label htmlFor="ord-title">Order title *</label>
              <input id="ord-title" className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Q1 Product Catalogs (A4)" />
            </div>

            <div className="field">
              <label htmlFor="ord-customer">Customer *</label>
              <select id="ord-customer" className="select" required value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName ? `${c.companyName} (${c.name})` : c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ord-assignee">Initial assignee</label>
              <select id="ord-assignee" className="select" value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">Auto / Unassigned</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({humanizeEnum(s.role)})
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ord-type">Print type</label>
              <select id="ord-type" className="select" value={printType} onChange={(e) => setPrintType(e.target.value as PrintType)}>
                {["OFFSET", "DIGITAL", "LARGE_FORMAT", "SCREEN", "FLEX", "PACKAGING", "OTHER"].map((t) => (
                  <option key={t} value={t}>
                    {humanizeEnum(t)}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="ord-priority">Priority</label>
              <select id="ord-priority" className="select" value={priority} onChange={(e) => setPriority(e.target.value as OrderPriority)}>
                <option value="LOW">Low</option>
                <option value="NORMAL">Normal</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="ord-qty">Print quantity *</label>
              <input id="ord-qty" type="number" min="1" className="input" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>

            <div className="field">
              <label htmlFor="ord-due">Target due date</label>
              <input id="ord-due" type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>

            <div className="field">
              <label htmlFor="ord-substrate">Substrate / paper</label>
              <input id="ord-substrate" className="input" value={substrate} onChange={(e) => setSubstrate(e.target.value)} />
            </div>

            <div className="field">
              <label htmlFor="ord-color">Color mode</label>
              <input id="ord-color" className="input" value={colorMode} onChange={(e) => setColorMode(e.target.value)} />
            </div>

            <div className="field span-2">
              <label htmlFor="ord-finishing">Finishing specification</label>
              <input id="ord-finishing" className="input" value={finishingSpec} onChange={(e) => setFinishingSpec(e.target.value)} placeholder="e.g. Matte lamination, saddle stitch, die-cut" />
            </div>

            <div className="field span-2">
              <label htmlFor="ord-desc">Production notes / description</label>
              <textarea id="ord-desc" className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
          </div>

          <fieldset style={{ border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)", padding: 14 }}>
            <legend style={{ fontWeight: 700, fontSize: "0.82rem", padding: "0 6px" }}>
              Line Items &amp; Inventory Material Allocation
            </legend>
            <p className="field-hint" style={{ marginBottom: 10 }}>
              Linked materials are automatically deducted from inventory when the order enters Printing.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {items.map((item, idx) => (
                <div key={idx} style={{ display: "grid", gridTemplateColumns: "1.4fr 1.2fr 0.7fr 0.7fr 0.7fr auto", gap: 6, alignItems: "center" }}>
                  <input
                    className="input"
                    placeholder="Item description"
                    value={item.name}
                    onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it)))}
                  />
                  <select
                    className="select"
                    value={item.inventoryItemId}
                    aria-label="Linked inventory item"
                    onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, inventoryItemId: e.target.value } : it)))}
                  >
                    <option value="">No stock link</option>
                    {inventory.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.sku} ({inv.quantityOnHand} {inv.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    className="input"
                    type="number"
                    min="0.01"
                    step="any"
                    title="Order quantity"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it)))}
                  />
                  <input
                    className="input"
                    type="number"
                    min="0"
                    step="0.01"
                    title="Unit price ($)"
                    placeholder="Price"
                    value={item.unitPrice}
                    onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, unitPrice: e.target.value } : it)))}
                  />
                  <input
                    className="input"
                    type="number"
                    min="0"
                    step="any"
                    title="Material stock to consume"
                    placeholder="Mat. qty"
                    value={item.materialQty}
                    onChange={(e) => setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, materialQty: e.target.value } : it)))}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Remove line item"
                    disabled={items.length === 1}
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      { name: "", inventoryItemId: "", quantity: "1", unitPrice: "0", materialQty: "0" },
                    ])
                  }
                >
                  + Add line item
                </button>
              </div>
            </div>
          </fieldset>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, paddingTop: 6 }}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Creating..." : "Create Order & Start Workflow"}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
