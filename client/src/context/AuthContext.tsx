import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiRequest, clearTokens, getAccessToken, getRefreshToken, setTokens } from "../api/client";
import type { User } from "../types";

export interface RealtimePayload {
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  sseConnected: boolean;
  unreadCount: number;
  setUnreadCount: React.Dispatch<React.SetStateAction<number>>;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    companyName?: string;
  }) => Promise<{ user: User; devVerificationCode?: string }>;
  verifyEmail: (email: string, code: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  subscribeRealtime: (listener: (event: RealtimePayload) => void) => () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const listenersRef = useRef(new Set<(event: RealtimePayload) => void>());

  const subscribeRealtime = useCallback((listener: (event: RealtimePayload) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const fetchUnread = useCallback(async () => {
    try {
      const res = await apiRequest<{ unreadCount: number }>("/api/v1/notifications?limit=1");
      setUnreadCount(res.data.unreadCount);
    } catch {
      // ignore transient errors
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const token = getAccessToken();
    if (!token && !getRefreshToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiRequest<User>("/api/v1/auth/me");
      setUser(res.data);
      await fetchUnread();
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [fetchUnread]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  // Real-time Server-Sent Events subscription for instant workflow progress
  useEffect(() => {
    if (!user) {
      setSseConnected(false);
      return;
    }
    const token = getAccessToken();
    const url = token ? `/api/v1/events?token=${encodeURIComponent(token)}` : "/api/v1/events";
    const source = new EventSource(url, { withCredentials: true });

    source.onopen = () => {
      setSseConnected(true);
    };

    source.addEventListener("connected", () => {
      setSseConnected(true);
    });

    source.addEventListener("update", (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as RealtimePayload;
        if (parsed.type === "notification.created") {
          setUnreadCount((c) => c + 1);
        }
        for (const fn of listenersRef.current) {
          fn(parsed);
        }
      } catch {
        // ignore malformed event payload
      }
    });

    source.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      setSseConnected(false);
      source.close();
    };
  }, [user]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{
      user: User;
      accessToken: string;
      refreshToken: string;
    }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      skipAuthRefresh: true,
    });
    setTokens(res.data.accessToken, res.data.refreshToken);
    setUser(res.data.user);
    void fetchUnread();
    return res.data.user;
  }, [fetchUnread]);

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      phone?: string;
      companyName?: string;
    }) => {
      const res = await apiRequest<{
        user: User;
        accessToken: string;
        refreshToken: string;
        devVerificationCode?: string;
      }>("/api/v1/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
        skipAuthRefresh: true,
      });
      setTokens(res.data.accessToken, res.data.refreshToken);
      setUser(res.data.user);
      return {
        user: res.data.user,
        devVerificationCode: res.data.devVerificationCode,
      };
    },
    [],
  );

  const verifyEmail = useCallback(async (email: string, code: string) => {
    await apiRequest("/api/v1/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    });
    await refreshProfile();
  }, [refreshProfile]);

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    try {
      await apiRequest("/api/v1/auth/logout", {
        method: "POST",
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
        skipAuthRefresh: true,
      });
    } catch {
      // clear locally regardless
    }
    clearTokens();
    setUser(null);
    setUnreadCount(0);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sseConnected,
        unreadCount,
        setUnreadCount,
        login,
        register,
        verifyEmail,
        refreshProfile,
        logout,
        subscribeRealtime,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
