import React, { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { apiRequest } from "../api/client";
import { Modal } from "../components/Modal";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { User, UserRole } from "../types";
import { humanizeEnum } from "../utils/format";

const ALL_ROLES: UserRole[] = [
  "ADMIN",
  "MANAGER",
  "SALES",
  "DESIGNER",
  "PREPRESS",
  "PRINTER",
  "FINISHER",
  "QC",
  "DISPATCH",
  "CUSTOMER",
];

export function TeamPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const isAdmin = user?.role === "ADMIN";

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("PRINTER");
  const [department, setDepartment] = useState("");
  const [phone, setPhone] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<User[]>("/api/v1/users?limit=100");
      setUsers(res.data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/v1/users", {
        method: "POST",
        body: JSON.stringify({ name, email, password, role, department: department || null, phone: phone || null }),
      });
      pushToast("Team member created.", "success");
      setModalOpen(false);
      setName("");
      setEmail("");
      setPassword("");
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not create user.", "error");
    }
  };

  const toggleActive = async (target: User) => {
    try {
      await apiRequest(`/api/v1/users/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !target.isActive }),
      });
      pushToast(`${target.name} ${target.isActive ? "deactivated" : "activated"}.`, "info");
      await load();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Update failed.", "error");
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Team &amp; Roles</h1>
          <p className="page-subtitle">Manage employee accounts and stage-based workflow authorization roles.</p>
        </div>
        {isAdmin ? (
          <button type="button" className="btn btn-primary" onClick={() => setModalOpen(true)}>
            <Plus size={16} /> Add Team Member
          </button>
        ) : null}
      </div>

      <section className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Name / Email</th>
                <th scope="col">Role</th>
                <th scope="col">Department</th>
                <th scope="col">Active Stages</th>
                <th scope="col">Status</th>
                {isAdmin ? <th scope="col">Action</th> : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={isAdmin ? 6 : 5} style={{ textAlign: "center", padding: 32 }}><div className="spinner" style={{ margin: "0 auto" }} /></td></tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{u.name}</div>
                      <div className="field-hint">{u.email}</div>
                    </td>
                    <td><span className="badge badge-brand">{humanizeEnum(u.role)}</span></td>
                    <td>{u.department || "—"}</td>
                    <td className="mono">{u._count?.assignedStages ?? 0}</td>
                    <td>
                      <span className={u.isActive ? "badge badge-teal" : "badge badge-neutral"}>
                        {u.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    {isAdmin ? (
                      <td>
                        <button type="button" className="btn btn-sm" disabled={u.id === user?.id} onClick={() => void toggleActive(u)}>
                          {u.isActive ? "Deactivate" : "Activate"}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Team Member">
        <form onSubmit={handleCreate} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="usr-name">Full name *</label>
              <input id="usr-name" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="usr-role">Workflow role</label>
              <select id="usr-role" className="select" value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                {ALL_ROLES.map((r) => <option key={r} value={r}>{humanizeEnum(r)}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="usr-email">Email *</label>
              <input id="usr-email" type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="usr-pass">Temporary password *</label>
              <input id="usr-pass" type="password" minLength={8} className="input" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="usr-dept">Department</label>
              <input id="usr-dept" className="input" value={department} onChange={(e) => setDepartment(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="usr-phone">Phone</label>
              <input id="usr-phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Create Account</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
