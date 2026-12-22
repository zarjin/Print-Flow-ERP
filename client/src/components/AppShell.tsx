import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Bell,
  Boxes,
  ClipboardList,
  CreditCard,
  Kanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { humanizeEnum, initials, isStaff } from "../utils/format";
import { BrandMark } from "./BrandMark";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout, sseConnected, unreadCount } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [trackQuery, setTrackQuery] = useState("");
  const navigate = useNavigate();

  const staff = isStaff(user?.role);
  const canManageTeam = user?.role === "ADMIN" || user?.role === "MANAGER";

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = trackQuery.trim().toUpperCase();
    if (!trimmed) return;
    setTrackQuery("");
    navigate(`/track?id=${encodeURIComponent(trimmed)}`);
  };

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <div
        className={`sidebar-backdrop${sidebarOpen ? " open" : ""}`}
        onClick={closeSidebar}
        aria-hidden="true"
      />

      <aside className={`sidebar${sidebarOpen ? " open" : ""}`} aria-label="Sidebar">
        <div className="sidebar-brand">
          <BrandMark size={30} />
          <div>
            <div className="brand-title">Print Flow ERP</div>
            <div className="brand-sub">Production Control</div>
          </div>
          <button
            type="button"
            className="btn-ghost"
            onClick={closeSidebar}
            aria-label="Close navigation"
            style={{ marginLeft: "auto", color: "#94a3b8", display: sidebarOpen ? "inline-flex" : "none" }}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Primary">
          <div>
            <div className="nav-group-label">Workflow</div>
            <ul className="nav-list">
              <li>
                <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                  <LayoutDashboard size={17} />
                  <span>Dashboard</span>
                </NavLink>
              </li>
              <li>
                <NavLink to="/orders" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                  <ClipboardList size={17} />
                  <span>Printing Orders</span>
                </NavLink>
              </li>
              {staff ? (
                <li>
                  <NavLink to="/board" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                    <Kanban size={17} />
                    <span>Production Board</span>
                  </NavLink>
                </li>
              ) : null}
              <li>
                <NavLink to="/track" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                  <Search size={17} />
                  <span>Track Order</span>
                </NavLink>
              </li>
            </ul>
          </div>

          {staff ? (
            <div>
              <div className="nav-group-label">Operations</div>
              <ul className="nav-list">
                <li>
                  <NavLink to="/customers" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                    <Users size={17} />
                    <span>Customers</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/inventory" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                    <Boxes size={17} />
                    <span>Inventory</span>
                  </NavLink>
                </li>
                <li>
                  <NavLink to="/payments" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                    <CreditCard size={17} />
                    <span>Payments</span>
                  </NavLink>
                </li>
              </ul>
            </div>
          ) : null}

          <div>
            <div className="nav-group-label">Workspace</div>
            <ul className="nav-list">
              <li>
                <NavLink to="/notifications" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                  <Bell size={17} />
                  <span>Notifications</span>
                  {unreadCount > 0 ? <span className="nav-badge">{unreadCount}</span> : null}
                </NavLink>
              </li>
              {canManageTeam ? (
                <li>
                  <NavLink to="/team" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`} onClick={closeSidebar}>
                    <UserCog size={17} />
                    <span>Team &amp; Roles</span>
                  </NavLink>
                </li>
              ) : null}
            </ul>
          </div>
        </nav>

        <div className="sidebar-footer">
          {user ? (
            <div className="sidebar-user">
              <div className="avatar" aria-hidden="true">
                {initials(user.name)}
              </div>
              <div className="sidebar-user-meta">
                <div className="sidebar-user-name">{user.name}</div>
                <div className="sidebar-user-role">{humanizeEnum(user.role)}</div>
              </div>
            </div>
          ) : null}
          <button type="button" className="btn btn-rail btn-sm" onClick={() => void logout()}>
            <LogOut size={14} />
            Sign out
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>
            <search style={{ width: "100%", maxWidth: 340 }}>
              <form className="topbar-search" onSubmit={handleTrackSubmit}>
                <Search size={15} style={{ color: "var(--ink-muted)", flexShrink: 0 }} />
                <label htmlFor="global-track-search" className="visually-hidden">
                  Track order by tracking ID
                </label>
                <input
                  id="global-track-search"
                  type="search"
                  placeholder="Track ID (e.g. PFE-2026-00007)"
                  value={trackQuery}
                  onChange={(e) => setTrackQuery(e.target.value)}
                  spellCheck={false}
                  autoCapitalize="characters"
                />
              </form>
            </search>
          </div>

          <div className="topbar-right">
            <div
              className={`live-indicator${sseConnected ? " connected" : ""}`}
              title={sseConnected ? "Real-time workflow updates connected" : "Reconnecting to live stream"}
            >
              <span className="live-dot" aria-hidden="true" />
              <span>{sseConnected ? "Live" : "Syncing"}</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => navigate("/notifications")}
              aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
            >
              <Bell size={17} />
              {unreadCount > 0 ? <span className="icon-btn-badge">{unreadCount > 9 ? "9+" : unreadCount}</span> : null}
            </button>
          </div>
        </header>

        <main id="main-content" className="page-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
