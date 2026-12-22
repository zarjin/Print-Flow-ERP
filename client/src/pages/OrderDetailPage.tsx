import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Lock,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { apiRequest, downloadAuthenticatedFile } from "../api/client";
import { ProgressBar, WorkflowStepper } from "../components/StageProgress";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { OrderDetail, PaymentMethod, StageStatus, User, WorkflowStage } from "../types";
import {
  formatBytes,
  formatCurrency,
  formatDate,
  formatDateTime,
  humanizeEnum,
  isStaff,
  paymentBadgeClass,
  priorityBadgeClass,
  stageStatusBadgeClass,
} from "../utils/format";

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, subscribeRealtime } = useAuth();
  const { pushToast } = useToast();
  const staff = isStaff(user?.role);
  const canAssign = ["ADMIN", "MANAGER", "SALES"].includes(user?.role || "");
  const canRecordPayment = ["ADMIN", "MANAGER", "SALES"].includes(user?.role || "");

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [staffList, setStaffList] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedStage, setSelectedStage] = useState<WorkflowStage | undefined>();
  const [activeTab, setActiveTab] = useState<"history" | "comments" | "files" | "items" | "payments">("history");

  // Transition form state
  const [transitionNote, setTransitionNote] = useState("");
  const [reworkTarget, setReworkTarget] = useState<WorkflowStage | "">("");
  const [busyTransition, setBusyTransition] = useState(false);

  // Assignment state
  const [assignUserId, setAssignUserId] = useState("");
  const [assigning, setAssigning] = useState(false);

  // Comment state
  const [commentBody, setCommentBody] = useState("");
  const [commentInternal, setCommentInternal] = useState(true);
  const [postingComment, setPostingComment] = useState(false);

  // Upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState("DESIGN");
  const [uploading, setUploading] = useState(false);

  // Payment quick form
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [payRef, setPayRef] = useState("");
  const [paying, setPaying] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!id) return;
    try {
      const res = await apiRequest<OrderDetail>(`/api/v1/orders/${id}`);
      setOrder(res.data);
      setSelectedStage((prev) => prev ?? res.data.currentStage);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load order.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadOrder();
    if (canAssign) {
      apiRequest<User[]>("/api/v1/users/staff")
        .then((res) => setStaffList(res.data))
        .catch(() => null);
    }
  }, [loadOrder, canAssign]);

  useEffect(() => {
    return subscribeRealtime((evt) => {
      if (evt.payload?.orderId === id) {
        void loadOrder();
      }
    });
  }, [subscribeRealtime, id, loadOrder]);

  useEffect(() => {
    if (!order || !selectedStage) return;
    const stageRow = order.stages.find((s) => s.stage === selectedStage);
    setAssignUserId(stageRow?.assignedTo?.id || "");
  }, [order, selectedStage]);

  const handleTransition = async (targetStage: WorkflowStage, status: StageStatus) => {
    if (!order) return;
    setBusyTransition(true);
    try {
      const res = await apiRequest<OrderDetail>(`/api/v1/orders/${order.id}/stages/${targetStage}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          note: transitionNote.trim() || undefined,
        }),
      });
      setOrder(res.data);
      setSelectedStage(res.data.currentStage);
      setTransitionNote("");
      setReworkTarget("");
      pushToast(res.message || "Workflow updated.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Workflow update rejected.", "error");
    } finally {
      setBusyTransition(false);
    }
  };

  const handleAssignStage = async () => {
    if (!order || !selectedStage) return;
    setAssigning(true);
    try {
      const res = await apiRequest<OrderDetail>(
        `/api/v1/orders/${order.id}/stages/${selectedStage}/assign`,
        {
          method: "PATCH",
          body: JSON.stringify({ assignedToId: assignUserId || null }),
        },
      );
      setOrder(res.data);
      pushToast("Responsible employee updated.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not assign employee.", "error");
    } finally {
      setAssigning(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !commentBody.trim()) return;
    setPostingComment(true);
    try {
      await apiRequest(`/api/v1/orders/${order.id}/comments`, {
        method: "POST",
        body: JSON.stringify({
          body: commentBody.trim(),
          stage: selectedStage || order.currentStage,
          isInternal: staff ? commentInternal : false,
        }),
      });
      setCommentBody("");
      pushToast("Comment added.", "success");
      await loadOrder();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not post comment.", "error");
    } finally {
      setPostingComment(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || !uploadFile) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", uploadFile);
      form.append("category", uploadCategory);
      form.append("stage", selectedStage || order.currentStage);
      await apiRequest(`/api/v1/orders/${order.id}/attachments`, {
        method: "POST",
        body: form,
      });
      setUploadFile(null);
      pushToast("File uploaded.", "success");
      await loadOrder();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Upload failed.", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!order) return;
    try {
      await apiRequest(`/api/v1/orders/${order.id}/attachments/${attachmentId}`, {
        method: "DELETE",
      });
      pushToast("Attachment removed.", "info");
      await loadOrder();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not remove attachment.", "error");
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setPaying(true);
    try {
      await apiRequest("/api/v1/payments", {
        method: "POST",
        body: JSON.stringify({
          orderId: order.id,
          amount: Number(payAmount),
          method: payMethod,
          reference: payRef || null,
        }),
      });
      setPayAmount("");
      setPayRef("");
      pushToast("Payment recorded.", "success");
      await loadOrder();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not record payment.", "error");
    } finally {
      setPaying(false);
    }
  };

  if (loading && !order) {
    return (
      <div className="empty-state">
        <div className="spinner" />
        <span>Loading order workspace...</span>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Link to="/orders" className="btn btn-sm" style={{ alignSelf: "flex-start" }}>
          <ArrowLeft size={14} /> Back to orders
        </Link>
        <div className="form-error">{error || "Order not found."}</div>
      </div>
    );
  }

  const currentStageObj = order.stages.find((s) => s.stage === order.currentStage);
  const inspectedStageObj = order.stages.find((s) => s.stage === (selectedStage || order.currentStage));
  const primaryAction = order.allowedActions.find((a) => a.action !== "REWORK");
  const reworkActions = order.allowedActions.filter((a) => a.action === "REWORK");

  return (
    <>
      <div className="page-header">
        <div>
          <Link to="/orders" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.8rem", fontWeight: 600, marginBottom: 6 }}>
            <ArrowLeft size={14} /> Back to Printing Orders
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1>{order.title}</h1>
            <span className="mono badge badge-neutral">{order.trackingId}</span>
            <span className={priorityBadgeClass(order.priority)}>{order.priority}</span>
            {order.isDelayed ? <span className="badge badge-magenta">Delayed</span> : null}
            <span className={paymentBadgeClass(order.paymentStatus)}>{order.paymentStatus}</span>
          </div>
          <p className="page-subtitle">
            {order.customer.companyName || order.customer.name} · {humanizeEnum(order.printType)} · Qty{" "}
            {order.quantity.toLocaleString()} · Due {formatDate(order.dueDate)}
          </p>
        </div>

        <div style={{ minWidth: 210 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "var(--ink-muted)", marginBottom: 5 }}>
            <span>Overall Progress</span>
            <span style={{ fontWeight: 600, color: "var(--ink-primary)" }}>{order.currentStageLabel}</span>
          </div>
          <ProgressBar value={order.progressPercent} label="Order progress" delayed={order.isDelayed} />
        </div>
      </div>

      {/* 11-Stage Interactive Stepper */}
      <section className="card card-pad">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
          <h2 style={{ fontSize: "0.98rem" }}>11-Stage Printing Workflow Timeline</h2>
          <span className="field-hint">Select any stage to inspect timestamps, owner, and notes.</span>
        </div>
        <WorkflowStepper
          stages={order.stages}
          currentStage={order.currentStage}
          selectedStage={selectedStage}
          onSelectStage={setSelectedStage}
        />
      </section>

      <div className="detail-grid">
        {/* Left column: Tabs for History, Comments, Attachments, Items, Payments */}
        <section className="card">
          <div className="tabs-bar" role="tablist" aria-label="Order workspace sections">
            {[
              { id: "history", label: `History (${order.workflowHistory.length})` },
              { id: "comments", label: `Comments (${order.comments.length})` },
              { id: "files", label: `Files (${order.attachments.length})` },
              { id: "items", label: `Specs & Items (${order.items.length})` },
              { id: "payments", label: `Payments (${order.payments.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`tab-btn${activeTab === tab.id ? " active" : ""}`}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="card-pad">
            {activeTab === "history" ? (
              <ul className="history-list">
                {order.workflowHistory.map((h) => (
                  <li key={h.id} className="history-item">
                    <span
                      className="history-dot"
                      style={{
                        background:
                          h.action === "REWORK_REQUESTED"
                            ? "var(--magenta)"
                            : h.action === "ORDER_DELIVERED" || h.action === "STAGE_COMPLETED"
                              ? "var(--teal)"
                              : "var(--brand)",
                      }}
                    />
                    <div>
                      <div style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                        {humanizeEnum(h.action)}
                        {h.fromStageLabel && h.toStageLabel && h.fromStage !== h.toStage
                          ? `: ${h.fromStageLabel} → ${h.toStageLabel}`
                          : ` · ${h.stageLabel}`}
                      </div>
                      {h.note ? <p style={{ fontSize: "0.83rem", color: "var(--ink-secondary)", marginTop: 2 }}>{h.note}</p> : null}
                      <div className="field-hint" style={{ marginTop: 2 }}>
                        {h.performedBy.name} ({humanizeEnum(h.performedBy.role)}) · {formatDateTime(h.createdAt)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}

            {activeTab === "comments" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <form onSubmit={handlePostComment} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <label htmlFor="comment-body" style={{ fontWeight: 600, fontSize: "0.83rem" }}>
                    <MessageSquare size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                    Add comment for {inspectedStageObj?.label || order.currentStageLabel}
                  </label>
                  <textarea
                    id="comment-body"
                    className="textarea"
                    placeholder="Record press notes, ink adjustments, QC checks, or client feedback..."
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    required
                  />
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    {staff ? (
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.82rem", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={commentInternal}
                          onChange={(e) => setCommentInternal(e.target.checked)}
                        />
                        Internal staff note (hidden from customer)
                      </label>
                    ) : (
                      <span className="field-hint">Visible to the print production team</span>
                    )}
                    <button type="submit" className="btn btn-primary btn-sm" disabled={postingComment}>
                      {postingComment ? "Posting..." : "Post Comment"}
                    </button>
                  </div>
                </form>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {order.comments.length === 0 ? (
                    <div className="empty-state">No comments yet.</div>
                  ) : (
                    order.comments.map((c) => (
                      <div key={c.id} className={`comment-item${c.isInternal ? " internal" : ""}`}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                          <div style={{ fontWeight: 600, fontSize: "0.83rem" }}>
                            {c.author.name}{" "}
                            <span style={{ color: "var(--ink-muted)", fontWeight: 400 }}>
                              ({humanizeEnum(c.author.role)})
                            </span>
                          </div>
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            {c.isInternal ? (
                              <span className="badge badge-amber">
                                <Lock size={10} /> Internal
                              </span>
                            ) : (
                              <span className="badge badge-brand">Shared</span>
                            )}
                            {c.stageLabel ? <span className="badge badge-neutral">{c.stageLabel}</span> : null}
                          </div>
                        </div>
                        <p style={{ fontSize: "0.86rem", whiteSpace: "pre-wrap" }}>{c.body}</p>
                        <div className="field-hint" style={{ marginTop: 4 }}>{formatDateTime(c.createdAt)}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {activeTab === "files" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <form onSubmit={handleUpload} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 150px auto", gap: 8, alignItems: "end" }}>
                  <div className="field">
                    <label htmlFor="order-file-input">
                      <Paperclip size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                      Upload artwork, proof, or QC report (max 15 MB)
                    </label>
                    <input
                      id="order-file-input"
                      type="file"
                      className="input"
                      style={{ paddingTop: 6 }}
                      onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="order-file-cat">Category</label>
                    <select id="order-file-cat" className="select" value={uploadCategory} onChange={(e) => setUploadCategory(e.target.value)}>
                      <option value="DESIGN">Design</option>
                      <option value="PROOF">Proof</option>
                      <option value="PRINT_READY">Print Ready</option>
                      <option value="QC_REPORT">QC Report</option>
                      <option value="DELIVERY_PROOF">Delivery Proof</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={!uploadFile || uploading}>
                    <Upload size={15} />
                    {uploading ? "Uploading..." : "Upload"}
                  </button>
                </form>

                {order.attachments.length === 0 ? (
                  <div className="empty-state">No files attached to this order yet.</div>
                ) : (
                  <ul className="queue-list" style={{ border: "1px solid var(--border-subtle)", borderRadius: "var(--radius-md)" }}>
                    {order.attachments.map((file) => (
                      <li key={file.id} className="queue-item">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: "0.86rem" }}>{file.originalName}</div>
                          <div className="field-hint">
                            {humanizeEnum(file.category)} · {formatBytes(file.sizeBytes)} · Uploaded by {file.uploadedBy.name} · {formatDateTime(file.createdAt)}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              void downloadAuthenticatedFile(file.downloadUrl, file.originalName).catch((err) =>
                                pushToast(err.message, "error"),
                              )
                            }
                          >
                            <Download size={14} /> Download
                          </button>
                          {(["ADMIN", "MANAGER"].includes(user?.role || "") || file.uploadedBy.id === user?.id) ? (
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Delete ${file.originalName}`}
                              onClick={() => void handleDeleteAttachment(file.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            {activeTab === "items" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div className="form-grid" style={{ background: "var(--bg-subtle)", padding: 14, borderRadius: "var(--radius-md)" }}>
                  <div><div className="field-hint">Substrate</div><strong>{order.substrate || "—"}</strong></div>
                  <div><div className="field-hint">Color Mode</div><strong>{order.colorMode || "—"}</strong></div>
                  <div><div className="field-hint">Finishing</div><strong>{order.finishingSpec || "—"}</strong></div>
                  <div><div className="field-hint">Inventory Deduction</div><strong>{order.inventoryConsumed ? "Auto-consumed on Print" : "Pending Printing stage"}</strong></div>
                </div>
                {order.description ? <p style={{ fontSize: "0.86rem", color: "var(--ink-secondary)" }}>{order.description}</p> : null}
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Item</th>
                        <th scope="col">Linked Stock</th>
                        <th scope="col">Qty</th>
                        <th scope="col">Unit Price</th>
                        <th scope="col">Line Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map((it) => (
                        <tr key={it.id}>
                          <td style={{ fontWeight: 600 }}>{it.name}</td>
                          <td>
                            {it.inventoryItem ? (
                              <span className="mono field-hint">
                                {it.inventoryItem.sku} ({it.materialQty} {it.inventoryItem.unit})
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="mono">{it.quantity}</td>
                          <td className="mono">{formatCurrency(it.unitPrice)}</td>
                          <td className="mono" style={{ fontWeight: 600 }}>{formatCurrency(it.lineTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {activeTab === "payments" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                <div className="grid-3" style={{ background: "var(--bg-subtle)", padding: 14, borderRadius: "var(--radius-md)" }}>
                  <div><div className="field-hint">Order Total</div><strong className="mono">{formatCurrency(order.totalAmount)}</strong></div>
                  <div><div className="field-hint">Amount Paid</div><strong className="mono" style={{ color: "var(--teal)" }}>{formatCurrency(order.amountPaid)}</strong></div>
                  <div><div className="field-hint">Balance Due</div><strong className="mono" style={{ color: order.balanceDue > 0 ? "var(--amber)" : undefined }}>{formatCurrency(order.balanceDue)}</strong></div>
                </div>

                {canRecordPayment && order.balanceDue > 0 ? (
                  <form onSubmit={handleRecordPayment} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 8, alignItems: "end" }}>
                    <div className="field">
                      <label htmlFor="quick-pay-amt">Amount ($)</label>
                      <input id="quick-pay-amt" type="number" step="0.01" min="0.01" className="input" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder={String(order.balanceDue)} required />
                    </div>
                    <div className="field">
                      <label htmlFor="quick-pay-method">Method</label>
                      <select id="quick-pay-method" className="select" value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}>
                        {["CASH", "BANK_TRANSFER", "CARD", "MOBILE_BANKING", "CHECK", "OTHER"].map((m) => (
                          <option key={m} value={m}>{humanizeEnum(m)}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="quick-pay-ref">Reference</label>
                      <input id="quick-pay-ref" className="input" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="TXN-..." />
                    </div>
                    <button type="submit" className="btn btn-success" disabled={paying}>
                      {paying ? "Saving..." : "Record"}
                    </button>
                  </form>
                ) : null}

                {order.payments.length === 0 ? (
                  <div className="empty-state">No payments recorded yet.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Method</th>
                          <th scope="col">Reference</th>
                          <th scope="col">Amount</th>
                          <th scope="col">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.payments.map((p) => (
                          <tr key={p.id}>
                            <td>{formatDateTime(p.paidAt)}</td>
                            <td>{humanizeEnum(p.method)}</td>
                            <td className="mono">{p.reference || "—"}</td>
                            <td className="mono" style={{ fontWeight: 600 }}>{formatCurrency(p.amount)}</td>
                            <td><span className="badge badge-teal">{p.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </section>

        {/* Right column: Active Stage Control Panel + Inspected Stage Metadata */}
        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <h2 style={{ fontSize: "1rem" }}>Workflow Control</h2>
              <span className={stageStatusBadgeClass(currentStageObj?.status)}>
                {humanizeEnum(currentStageObj?.status || order.status)}
              </span>
            </div>

            <div style={{ background: "var(--bg-subtle)", padding: 12, borderRadius: "var(--radius-md)", border: "1px solid var(--border-subtle)" }}>
              <div className="field-hint">Current Stage ({currentStageObj?.sequence}/11)</div>
              <div style={{ fontWeight: 700, fontSize: "1rem", marginTop: 2 }}>{order.currentStageLabel}</div>
              <p className="field-hint" style={{ marginTop: 4 }}>{currentStageObj?.description}</p>
            </div>

            {order.status === "COMPLETED" ? (
              <div className="form-success" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <CheckCircle2 size={17} />
                Delivered on {formatDateTime(order.deliveredAt)}. Workflow is finalized.
              </div>
            ) : primaryAction?.authorized ? (
              <>
                <div className="field">
                  <label htmlFor="wf-note">Transition / rework note</label>
                  <textarea
                    id="wf-note"
                    className="textarea"
                    style={{ minHeight: 70 }}
                    placeholder="Add status notes (required when blocking or sending back for rework)..."
                    value={transitionNote}
                    onChange={(e) => setTransitionNote(e.target.value)}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-success"
                    disabled={busyTransition}
                    onClick={() => void handleTransition(order.currentStage, "COMPLETED")}
                  >
                    <CheckCircle2 size={15} />
                    {order.currentStage === "DELIVERED"
                      ? "Confirm Delivery"
                      : `Complete ${order.currentStageLabel} → Next`}
                  </button>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busyTransition}
                      onClick={() => void handleTransition(order.currentStage, "IN_PROGRESS")}
                    >
                      Mark In Progress
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: "var(--danger)", borderColor: "var(--danger-border)" }}
                      disabled={busyTransition}
                      onClick={() => void handleTransition(order.currentStage, "BLOCKED")}
                    >
                      Mark Blocked
                    </button>
                  </div>
                </div>

                {reworkActions.length > 0 ? (
                  <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                    <div className="field-hint" style={{ fontWeight: 600 }}>Send Back for Rework</div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <select
                        className="select"
                        aria-label="Rework target stage"
                        value={reworkTarget}
                        onChange={(e) => setReworkTarget(e.target.value as WorkflowStage)}
                      >
                        <option value="">Choose earlier stage...</option>
                        {reworkActions.map((ra) => (
                          <option key={ra.stage} value={ra.stage}>
                            {ra.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={!reworkTarget || busyTransition}
                        onClick={() => reworkTarget && void handleTransition(reworkTarget, "IN_PROGRESS")}
                      >
                        <RotateCcw size={14} />
                        Rework
                      </button>
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="field-hint" style={{ padding: 10, background: "var(--bg-subtle)", borderRadius: "var(--radius-sm)" }}>
                Your role ({humanizeEnum(user?.role || "CUSTOMER")}) cannot advance <strong>{order.currentStageLabel}</strong>. Authorized roles handle this gate.
              </div>
            )}
          </div>

          {inspectedStageObj ? (
            <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h3 style={{ fontSize: "0.95rem" }}>Stage Inspector: {inspectedStageObj.label}</h3>
              <div className="field-hint">
                Status: <strong>{humanizeEnum(inspectedStageObj.status)}</strong>
              </div>
              <div className="field-hint">
                Started: <strong>{formatDateTime(inspectedStageObj.startedAt)}</strong>
              </div>
              <div className="field-hint">
                Completed: <strong>{formatDateTime(inspectedStageObj.completedAt)}</strong>
              </div>
              <div className="field-hint">
                Completed By: <strong>{inspectedStageObj.completedBy?.name || "—"}</strong>
              </div>
              {canAssign ? (
                <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                  <label htmlFor="stage-owner-select" style={{ fontSize: "0.78rem", fontWeight: 600 }}>
                    Responsible Employee
                  </label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <select
                      id="stage-owner-select"
                      className="select"
                      value={assignUserId}
                      onChange={(e) => setAssignUserId(e.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {staffList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({humanizeEnum(s.role)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={assigning}
                      onClick={() => void handleAssignStage()}
                    >
                      Assign
                    </button>
                  </div>
                </div>
              ) : (
                <div className="field-hint">
                  Owner: <strong>{inspectedStageObj.assignedTo?.name || "Unassigned"}</strong>
                </div>
              )}
            </div>
          ) : null}
        </aside>
      </div>
    </>
  );
}
