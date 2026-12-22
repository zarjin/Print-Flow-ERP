import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search } from "lucide-react";
import { apiRequest } from "../api/client";
import { Modal } from "../components/Modal";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { Customer, PaginationMeta } from "../types";
import { formatCurrency } from "../utils/format";

export function CustomersPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const canEdit = ["ADMIN", "MANAGER", "SALES"].includes(user?.role || "");

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: "15" });
      if (search.trim()) qs.set("search", search.trim());
      const res = await apiRequest<Customer[]>(`/api/v1/customers?${qs.toString()}`);
      setCustomers(res.data);
      if (res.meta) setMeta(res.meta);
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setCompanyName("");
    setEmail("");
    setPhone("");
    setCity("");
    setAddress("");
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setCompanyName(c.companyName || "");
    setEmail(c.email || "");
    setPhone(c.phone);
    setCity(c.city || "");
    setAddress(c.address || "");
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        companyName: companyName || null,
        email: email || null,
        phone,
        city: city || null,
        address: address || null,
      };
      if (editing) {
        await apiRequest(`/api/v1/customers/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        pushToast("Customer updated.", "success");
      } else {
        await apiRequest("/api/v1/customers", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        pushToast("Customer added.", "success");
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save customer.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Customers</h1>
          <p className="page-subtitle">Client directory with order volume, billing totals, and outstanding balances.</p>
        </div>
        {canEdit ? (
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> Add Customer
          </button>
        ) : null}
      </div>

      <section className="card">
        <div className="filter-bar">
          <div className="filter-search">
            <Search size={15} />
            <input
              type="search"
              className="input"
              placeholder="Search customer, company, phone, or code..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Code</th>
                <th scope="col">Customer / Company</th>
                <th scope="col">Contact</th>
                <th scope="col">Orders</th>
                <th scope="col">Billed</th>
                <th scope="col">Balance Due</th>
                {canEdit ? <th scope="col">Action</th> : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={canEdit ? 7 : 6} style={{ textAlign: "center", padding: 32 }}><div className="spinner" style={{ margin: "0 auto" }} /></td></tr>
              ) : customers.length === 0 ? (
                <tr><td colSpan={canEdit ? 7 : 6} style={{ textAlign: "center", padding: 32, color: "var(--ink-muted)" }}>No customers found.</td></tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{c.code}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      <div className="field-hint">{c.companyName || c.city || "—"}</div>
                    </td>
                    <td>
                      <div>{c.phone}</div>
                      <div className="field-hint">{c.email || "—"}</div>
                    </td>
                    <td className="mono">{c._count?.orders ?? 0}</td>
                    <td className="mono">{formatCurrency(c.totalBilled ?? 0)}</td>
                    <td className="mono" style={{ color: (c.balanceDue ?? 0) > 0 ? "var(--amber)" : "var(--teal)", fontWeight: 600 }}>
                      {formatCurrency(c.balanceDue ?? 0)}
                    </td>
                    {canEdit ? (
                      <td>
                        <button type="button" className="btn btn-sm" onClick={() => openEdit(c)}>Edit</button>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="pagination-bar">
          <span>Showing {customers.length} of {meta.total} customers</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
            <button type="button" className="btn btn-sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        </div>
      </section>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit Customer" : "Add Customer"}>
        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="cust-name">Full name *</label>
              <input id="cust-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cust-company">Company</label>
              <input id="cust-company" className="input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cust-phone">Phone *</label>
              <input id="cust-phone" className="input" required value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cust-email">Email</label>
              <input id="cust-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="cust-city">City</label>
              <input id="cust-city" className="input" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div className="field span-2">
              <label htmlFor="cust-addr">Address</label>
              <textarea id="cust-addr" className="textarea" value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Saving..." : "Save Customer"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
