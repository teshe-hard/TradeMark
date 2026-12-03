import React, { useCallback, useEffect, useState } from "react";
import { apiRequest, setMemoryToken } from "./lib/api";
import { PublicBootstrapState, User } from "./types";
import { AuthScreen } from "./components/AuthScreen";
import { UserWorkspace } from "./components/UserWorkspace";
import { AdminConsole } from "./components/AdminConsole";
import { ToastItem, ToastStack } from "./components/UI";

const DEFAULT_BOOTSTRAP: PublicBootstrapState = {
  settings: {
    support_telegram: "https://t.me/TE21HUSH",
    support_channel: "https://t.me/Lucky21_Wheel",
    join_recommendation:
      "Welcome! Join our Telegram channel and message customer service @TE21HUSH for help getting started.",
  },
  configured: true,
  schemaReady: true,
  needsAdminBootstrap: false,
};

export default function App() {
  const [bootstrap, setBootstrap] = useState<PublicBootstrapState>(DEFAULT_BOOTSTRAP);
  const [sessionUser, setSessionUser] = useState<User | null>(null);
  const [sessionRole, setSessionRole] = useState<"user" | "admin" | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [initialRef] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return (new URLSearchParams(window.location.search).get("ref") || "").toUpperCase();
  });

  const pushToast = useCallback(
    (message: string, type: "success" | "error" | "info" = "success") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await apiRequest<PublicBootstrapState>("/api/public-settings");
      setBootstrap(data);
    } catch {
      // Keep safe defaults if server is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const handleAuthenticated = (
    user: User,
    role: "user" | "admin",
    token: string
  ) => {
    setMemoryToken(token);
    setSessionUser(user);
    setSessionRole(role);
    pushToast(
      role === "admin" ? "Administrator login successful." : "Welcome back to Trade Market.",
      "success"
    );
  };

  const handleLogout = () => {
    setMemoryToken("");
    setSessionUser(null);
    setSessionRole(null);
    loadBootstrap();
  };

  return (
    <>
      {!sessionUser || !sessionRole ? (
        <AuthScreen
          bootstrap={bootstrap}
          initialReferralCode={initialRef}
          onAuthenticated={handleAuthenticated}
          onToast={pushToast}
          onRefreshBootstrap={loadBootstrap}
        />
      ) : sessionRole === "admin" ? (
        <AdminConsole
          adminUser={sessionUser}
          onLogout={handleLogout}
          onToast={pushToast}
          onSettingsUpdated={loadBootstrap}
        />
      ) : (
        <UserWorkspace
          user={sessionUser}
          settings={bootstrap.settings}
          onUserUpdated={setSessionUser}
          onLogout={handleLogout}
          onToast={pushToast}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
