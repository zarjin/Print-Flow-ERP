import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import { AuthPage } from "./pages/AuthPage";
import { BoardPage } from "./pages/BoardPage";
import { CustomersPage } from "./pages/CustomersPage";
import { DashboardPage } from "./pages/DashboardPage";
import { InventoryPage } from "./pages/InventoryPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { OrderDetailPage } from "./pages/OrderDetailPage";
import { OrdersPage } from "./pages/OrdersPage";
import { PaymentsPage } from "./pages/PaymentsPage";
import { TeamPage } from "./pages/TeamPage";
import { TrackOrderPage } from "./pages/TrackOrderPage";
import { isStaff } from "./utils/format";

function Protected({
  children,
  staffOnly,
  managerOnly,
}: {
  children: React.ReactNode;
  staffOnly?: boolean;
  managerOnly?: boolean;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="empty-state" style={{ minHeight: "100vh", justifyContent: "center" }}>
        <div className="spinner" />
        <span>Loading Print Flow ERP...</span>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (staffOnly && !isStaff(user.role)) return <Navigate to="/" replace />;
  if (managerOnly && !["ADMIN", "MANAGER"].includes(user.role)) return <Navigate to="/" replace />;
  return <AppShell>{children}</AppShell>;
}

function TrackRoute() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) {
    return (
      <AppShell>
        <TrackOrderPage />
      </AppShell>
    );
  }
  return <TrackOrderPage />;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route path="/track" element={<TrackRoute />} />
            <Route path="/" element={<Protected><DashboardPage /></Protected>} />
            <Route path="/orders" element={<Protected><OrdersPage /></Protected>} />
            <Route path="/orders/:id" element={<Protected><OrderDetailPage /></Protected>} />
            <Route path="/board" element={<Protected staffOnly><BoardPage /></Protected>} />
            <Route path="/customers" element={<Protected staffOnly><CustomersPage /></Protected>} />
            <Route path="/inventory" element={<Protected staffOnly><InventoryPage /></Protected>} />
            <Route path="/payments" element={<Protected staffOnly><PaymentsPage /></Protected>} />
            <Route path="/notifications" element={<Protected><NotificationsPage /></Protected>} />
            <Route path="/team" element={<Protected managerOnly><TeamPage /></Protected>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
