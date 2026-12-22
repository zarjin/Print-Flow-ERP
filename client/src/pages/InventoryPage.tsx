import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowDownUp, Plus, Search } from "lucide-react";
import { apiRequest } from "../api/client";
import { Modal } from "../components/Modal";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { InventoryCategory, InventoryItem } from "../types";
import { formatCurrency, humanizeEnum } from "../utils/format";

export function InventoryPage() {
  const { user, subscribeRealtime } = useAuth();
  const { pushToast } = useToast();
  const [params] = useSearchParams();
  const canEdit = ["ADMIN", "MANAGER", "PREPRESS", "PRINTER"].includes(user?.role || "");
  const canMove = ["ADMIN", "MANAGER", "PREPRESS", "PRINTER", "FINISHER"].includes(user?.role || "");

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(params.get("lowStock") === "true");
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [newCat, setNewCat] = useState<InventoryCategory>("PAPER");
  const [unit, setUnit] = useState("sheets");
  const [qty, setQty] = useState("100");
  const [reorder, setReorder] = useState("25");
  const [unitCost, setUnitCost] = useState("0.20");
  const [supplier, setSupplier] = useState("");

  const [moveItem, setMoveItem] = useState<InventoryItem | null>(null);
  const [moveType, setMoveType] = useState("PURCHASE");
  const [moveQty, setMoveQty] = useState("10");
  const [moveNote, setMoveNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "100" });
      if (search.trim()) qs.set("search", search.trim());
      if (category) qs.set("category", category);
      if (lowStockOnly) qs.set("lowStock", "true");
      const res = await apiRequest<InventoryItem[]>(`/api/v1/inventory?${qs.toString()}`);
      setItems(res.data);
    } finally {
      setLoading(false);
    }
  }, [search, category, lowStockOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return subscribeRealtime((evt) => {
      if (evt.type === "inventory.updated" || evt.type === "workflow.updated") {
        void load();
      }
    });
  }, [subscribeRealtime, load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/v1/inventory", {
        method: "POST",
        body: JSON.stringify({
          sku,
          name,
          category: newCat,
          unit,
          quantityOnHand: Number(qty) || 0,
          reorderLevel: Number(reorder) || 0,
          unitCost: Number(unitCost) || 0,
          supplier: supplier || null,
        }),
      });
      pushToast("Inventory item added.", "success");
      setCreateOpen(false);
      setSku("");
      setName("");
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not add item.", "error");
    }
  };

  const handleMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveItem) return;
    try {
      await apiRequest(`/api/v1/inventory/${moveItem.id}/movements`, {
        method: "POST",
        body: JSON.stringify({
          type: moveType,
          quantity: Number(moveQty),
          note: moveNote || undefined,
        }),
      });
      pushToast("Stock movement recorded.", "success");
      setMoveItem(null);
      setMoveNote("");
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Stock update failed.", "error");
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Inventory &amp; Materials</h1>
          <p className="page-subtitle">Paper, inks, vinyl, banners, and packaging stock synced with press-floor auto-consumption.</p>
        </div>
        {canEdit ? (
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> Add Stock Item
          </button>
        ) : null}
      </div>

      <section className="card">
        <div className="filter-bar">
          <div className="filter-search">
            <Search size={15} />
            <input type="search" className="input" placeholder="Search SKU, material, or supplier..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select" style={{ width: 175 }} aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {["PAPER", "INK", "VINYL", "BANNER", "FINISHING_SUPPLY", "PACKAGING", "OTHER"].map((c) => (
              <option key={c} value={c}>{humanizeEnum(c)}</option>
            ))}
          </select>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.82rem", cursor: "pointer" }}>
            <input type="checkbox" checked={lowStockOnly} onChange={(e) => setLowStockOnly(e.target.checked)} />
            Low stock only
          </label>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">SKU</th>
                <th scope="col">Material</th>
                <th scope="col">Category</th>
                <th scope="col">On Hand</th>
                <th scope="col">Reorder At</th>
                <th scope="col">Unit Cost</th>
                <th scope="col">Status</th>
                {canMove ? <th scope="col">Stock Move</th> : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={canMove ? 8 : 7} style={{ textAlign: "center", padding: 32 }}><div className="spinner" style={{ margin: "0 auto" }} /></td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={canMove ? 8 : 7} style={{ textAlign: "center", padding: 32, color: "var(--ink-muted)" }}>No inventory items found.</td></tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>{item.sku}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.name}</div>
                      <div className="field-hint">{item.supplier || item.location || "—"}</div>
                    </td>
                    <td>{humanizeEnum(item.category)}</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{item.quantityOnHand} {item.unit}</td>
                    <td className="mono">{item.reorderLevel} {item.unit}</td>
                    <td className="mono">{formatCurrency(item.unitCost)}</td>
                    <td>
                      <span className={item.isLowStock ? "badge badge-danger" : "badge badge-teal"}>
                        {item.isLowStock ? "Low Stock" : "Healthy"}
                      </span>
                    </td>
                    {canMove ? (
                      <td>
                        <button type="button" className="btn btn-sm" onClick={() => setMoveItem(item)}>
                          <ArrowDownUp size={13} /> Adjust
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add Inventory Item">
        <form onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="inv-sku">SKU *</label>
              <input id="inv-sku" className="input mono" required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="PAP-350-GLS" />
            </div>
            <div className="field">
              <label htmlFor="inv-cat">Category</label>
              <select id="inv-cat" className="select" value={newCat} onChange={(e) => setNewCat(e.target.value as InventoryCategory)}>
                {["PAPER", "INK", "VINYL", "BANNER", "FINISHING_SUPPLY", "PACKAGING", "OTHER"].map((c) => (
                  <option key={c} value={c}>{humanizeEnum(c)}</option>
                ))}
              </select>
            </div>
            <div className="field span-2">
              <label htmlFor="inv-name">Item name *</label>
              <input id="inv-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="inv-unit">Unit *</label>
              <input id="inv-unit" className="input" required value={unit} onChange={(e) => setUnit(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="inv-qty">Opening stock</label>
              <input id="inv-qty" type="number" step="any" min="0" className="input" value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="inv-reorder">Reorder level</label>
              <input id="inv-reorder" type="number" step="any" min="0" className="input" value={reorder} onChange={(e) => setReorder(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="inv-cost">Unit cost ($)</label>
              <input id="inv-cost" type="number" step="0.01" min="0" className="input" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
            </div>
            <div className="field span-2">
              <label htmlFor="inv-supplier">Supplier</label>
              <input id="inv-supplier" className="input" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Save Item</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(moveItem)} onClose={() => setMoveItem(null)} title={`Adjust Stock: ${moveItem?.sku || ""}`}>
        {moveItem ? (
          <form onSubmit={handleMove} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="field-hint">
              {moveItem.name} — Current balance: <strong>{moveItem.quantityOnHand} {moveItem.unit}</strong>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="mv-type">Movement type</label>
                <select id="mv-type" className="select" value={moveType} onChange={(e) => setMoveType(e.target.value)}>
                  <option value="PURCHASE">Purchase (+)</option>
                  <option value="RETURN">Return (+)</option>
                  <option value="CONSUME">Consume (-)</option>
                  <option value="RESERVE">Reserve (-)</option>
                  <option value="ADJUSTMENT">Manual Adjustment (+/-)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="mv-qty">Quantity ({moveItem.unit})</label>
                <input id="mv-qty" type="number" step="any" className="input" required value={moveQty} onChange={(e) => setMoveQty(e.target.value)} />
              </div>
              <div className="field span-2">
                <label htmlFor="mv-note">Note</label>
                <input id="mv-note" className="input" value={moveNote} onChange={(e) => setMoveNote(e.target.value)} placeholder="PO #, press sheet waste, cycle count..." />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setMoveItem(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary">Record Movement</button>
            </div>
          </form>
        ) : null}
      </Modal>
    </>
  );
}
