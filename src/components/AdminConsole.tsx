import React, { useCallback, useEffect, useState } from "react";
import {
  LayoutGrid,
  Users,
  Package,
  ShoppingBag,
  Network,
  Award,
  KeyRound,
  Bell,
  Settings,
  ScrollText,
  LogOut,
  Menu,
  X,
  RefreshCw,
  Plus,
  Search,
} from "lucide-react";
import { apiRequest, fmtCoins, fmtDate, fmtNum, typeLabel } from "../lib/api";
import {
  AdminLog,
  AdminStats,
  AdminUser,
  AdminUserDetail,
  NotificationItem,
  PackageItem,
  PasswordRequest,
  ReferralCommission,
  RewardConfig,
  RewardRequest,
  User,
} from "../types";
import { ConfirmModal, Modal, StatusLabel } from "./UI";

type AdminPage =
  | "overview"
  | "users"
  | "packages"
  | "purchases"
  | "referrals"
  | "rewards"
  | "password-requests"
  | "notifications"
  | "settings"
  | "logs";

const REWARD_TYPES = [
  "team_reward",
  "new_member_reward",
  "upgrade_reward",
  "meeting_reward",
  "salary",
] as const;

function toLocalDatetimeInput(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function AdminConsole({
  adminUser,
  onLogout,
  onToast,
  onSettingsUpdated,
}: {
  adminUser: User | null;
  onLogout: () => void;
  onToast: (msg: string, type?: "success" | "error" | "info") => void;
  onSettingsUpdated: () => void;
}) {
  const [page, setPage] = useState<AdminPage>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Overview
  const [stats, setStats] = useState<AdminStats>({
    totalUsers: 0,
    totalPackages: 0,
    pendingRewardRequests: 0,
    pendingPasswordRequests: 0,
    coinsInCirculation: 0,
  });
  const [recentUsers, setRecentUsers] = useState<Array<Partial<AdminUser>>>([]);

  // Users
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [detailUser, setDetailUser] = useState<AdminUserDetail | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [balanceTarget, setBalanceTarget] = useState<AdminUser | null>(null);
  const [balanceMode, setBalanceMode] = useState<"adjust" | "set">("adjust");
  const [balanceAmount, setBalanceAmount] = useState("");
  const [balanceNote, setBalanceNote] = useState("");
  const [statusConfirm, setStatusConfirm] = useState<{
    user: AdminUser;
    nextStatus: "active" | "banned";
  } | null>(null);

  // Packages
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [pkgModalOpen, setPkgModalOpen] = useState(false);
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState("");
  const [pkgPrice, setPkgPrice] = useState("");
  const [pkgDailyRate, setPkgDailyRate] = useState("");
  const [pkgDuration, setPkgDuration] = useState("");
  const [pkgStarts, setPkgStarts] = useState("");
  const [pkgEnds, setPkgEnds] = useState("");
  const [pkgDesc, setPkgDesc] = useState("");
  const [pkgActive, setPkgActive] = useState(true);
  const [deactivateConfirm, setDeactivateConfirm] = useState<PackageItem | null>(null);

  // Purchases
  const [purchases, setPurchases] = useState<any[]>([]);

  // Referrals
  const [totalReferrals, setTotalReferrals] = useState(0);
  const [totalCommissions, setTotalCommissions] = useState(0);
  const [rateA, setRateA] = useState("15");
  const [rateB, setRateB] = useState("2");
  const [rateC, setRateC] = useState("1");
  const [commissions, setCommissions] = useState<ReferralCommission[]>([]);

  // Rewards
  const [rewardConfigs, setRewardConfigs] = useState<Record<string, RewardConfig>>({});
  const [rewardFilter, setRewardFilter] = useState("pending");
  const [rewardRequests, setRewardRequests] = useState<RewardRequest[]>([]);
  const [rewardReviewConfirm, setRewardReviewConfirm] = useState<{
    req: RewardRequest;
    approved: boolean;
  } | null>(null);

  // Password Requests
  const [pwRequests, setPwRequests] = useState<PasswordRequest[]>([]);
  const [resetModal, setResetModal] = useState<{
    requestId: string;
    userId: string;
    label: string;
  } | null>(null);
  const [resetNewPwd, setResetNewPwd] = useState("");

  // Notifications
  const [adminNotifs, setAdminNotifs] = useState<NotificationItem[]>([]);
  const [notifyTitle, setNotifyTitle] = useState("");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [notifyTarget, setNotifyTarget] = useState<"all" | "active" | "user">("all");
  const [notifyUserId, setNotifyUserId] = useState("");

  // Settings & Schema Diagnostics
  const [supportTelegram, setSupportTelegram] = useState("");
  const [supportChannel, setSupportChannel] = useState("");
  const [joinText, setJoinText] = useState("");
  const [startingCoins, setStartingCoins] = useState("1000");
  const [schemaStatus, setSchemaStatus] = useState<{
    practiceTradesReady: boolean;
    packageClaimsReady: boolean;
    passwordRequestsReady: boolean;
  } | null>(null);

  // Logs
  const [logs, setLogs] = useState<AdminLog[]>([]);

  const loadDashboard = useCallback(async () => {
    try {
      const d = await apiRequest<{
        stats: AdminStats;
        recentUsers: Array<Partial<AdminUser>>;
      }>("/api/admin/dashboard");
      setStats(d.stats);
      setRecentUsers(d.recentUsers || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadUsers = useCallback(
    async (search = "") => {
      try {
        const q = search ? `?search=${encodeURIComponent(search)}` : "";
        const d = await apiRequest<{ users: AdminUser[] }>(`/api/admin/users${q}`);
        setUsers(d.users || []);
      } catch (err: any) {
        onToast(err.message, "error");
      }
    },
    [onToast]
  );

  const loadPackages = useCallback(async () => {
    try {
      const d = await apiRequest<{ packages: PackageItem[] }>("/api/admin/packages");
      setPackages(d.packages || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadPurchases = useCallback(async () => {
    try {
      const d = await apiRequest<{ purchases: any[] }>("/api/admin/purchases");
      setPurchases(d.purchases || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadReferrals = useCallback(async () => {
    try {
      const d = await apiRequest<{
        rates: { A: number; B: number; C: number };
        totalReferrals: number;
        totalCommissions: number;
        commissions: ReferralCommission[];
      }>("/api/admin/referrals");
      setTotalReferrals(d.totalReferrals || 0);
      setTotalCommissions(d.totalCommissions || 0);
      setRateA(String(d.rates?.A ?? 15));
      setRateB(String(d.rates?.B ?? 2));
      setRateC(String(d.rates?.C ?? 1));
      setCommissions(d.commissions || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadRewards = useCallback(
    async (statusFilter = rewardFilter) => {
      try {
        const [cfg, reqs] = await Promise.all([
          apiRequest<{ configs: RewardConfig[] }>("/api/admin/reward-configs"),
          apiRequest<{ requests: RewardRequest[] }>(
            `/api/admin/reward-requests${
              statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ""
            }`
          ),
        ]);
        const map: Record<string, RewardConfig> = {};
        REWARD_TYPES.forEach((t) => {
          map[t] = {
            type: t,
            amount: 0,
            active: true,
            auto_approve: t === "new_member_reward" || t === "upgrade_reward",
            details: "",
          };
        });
        (cfg.configs || []).forEach((c) => {
          map[c.type] = c;
        });
        setRewardConfigs(map);
        setRewardRequests(reqs.requests || []);
      } catch (err: any) {
        onToast(err.message, "error");
      }
    },
    [onToast, rewardFilter]
  );

  const loadPwRequests = useCallback(async () => {
    try {
      const d = await apiRequest<{ requests: PasswordRequest[] }>(
        "/api/admin/password-requests"
      );
      setPwRequests(d.requests || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadNotifications = useCallback(async () => {
    try {
      const d = await apiRequest<{ notifications: NotificationItem[] }>(
        "/api/admin/notifications"
      );
      setAdminNotifs(d.notifications || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadSettings = useCallback(async () => {
    try {
      const [d, st] = await Promise.all([
        apiRequest<{ settings: Record<string, any> }>("/api/admin/settings"),
        apiRequest<{
          practiceTradesReady: boolean;
          packageClaimsReady: boolean;
          passwordRequestsReady: boolean;
        }>("/api/admin/schema-status").catch(() => null),
      ]);
      const s = d.settings || {};
      setSupportTelegram(String(s.support_telegram || ""));
      setSupportChannel(String(s.support_channel || ""));
      setJoinText(String(s.join_recommendation || ""));
      setStartingCoins(String(s.starting_coins ?? 1000));
      if (st) setSchemaStatus(st);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadLogs = useCallback(async () => {
    try {
      const d = await apiRequest<{ logs: AdminLog[] }>("/api/admin/logs");
      setLogs(d.logs || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  useEffect(() => {
    if (page === "overview") loadDashboard();
    if (page === "users") loadUsers(userSearch);
    if (page === "packages") loadPackages();
    if (page === "purchases") loadPurchases();
    if (page === "referrals") loadReferrals();
    if (page === "rewards") loadRewards(rewardFilter);
    if (page === "password-requests") loadPwRequests();
    if (page === "notifications") loadNotifications();
    if (page === "settings") loadSettings();
    if (page === "logs") loadLogs();
  }, [
    page,
    loadDashboard,
    loadUsers,
    loadPackages,
    loadPurchases,
    loadReferrals,
    loadRewards,
    loadPwRequests,
    loadNotifications,
    loadSettings,
    loadLogs,
    userSearch,
    rewardFilter,
  ]);

  const openUserDetail = async (id: string) => {
    setDetailUser(null);
    setDetailOpen(true);
    try {
      const d = await apiRequest<AdminUserDetail>(
        `/api/admin/users/${encodeURIComponent(id)}`
      );
      setDetailUser(d);
    } catch (err: any) {
      onToast(err.message, "error");
      setDetailOpen(false);
    }
  };

  const handleApplyBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!balanceTarget) return;
    setBusy(true);
    try {
      await apiRequest(
        `/api/admin/users/${encodeURIComponent(balanceTarget.id)}/balance`,
        {
          method: "POST",
          body: JSON.stringify({
            mode: balanceMode,
            amount: Number(balanceAmount),
            note: balanceNote.trim(),
          }),
        }
      );
      onToast("Coin balance updated.", "success");
      setBalanceTarget(null);
      loadUsers(userSearch);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserStatus = async () => {
    if (!statusConfirm) return;
    setBusy(true);
    try {
      await apiRequest(
        `/api/admin/users/${encodeURIComponent(statusConfirm.user.id)}/status`,
        {
          method: "POST",
          body: JSON.stringify({ status: statusConfirm.nextStatus }),
        }
      );
      onToast(
        statusConfirm.nextStatus === "active" ? "User restored." : "User banned.",
        "success"
      );
      setStatusConfirm(null);
      loadUsers(userSearch);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const openNewPackage = () => {
    setEditingPkgId(null);
    setPkgName("");
    setPkgPrice("");
    setPkgDailyRate("");
    setPkgDuration("");
    setPkgStarts("");
    setPkgEnds("");
    setPkgDesc("");
    setPkgActive(true);
    setPkgModalOpen(true);
  };

  const openEditPackage = (p: PackageItem) => {
    setEditingPkgId(p.id);
    setPkgName(p.name || "");
    setPkgPrice(String(p.price ?? ""));
    setPkgDailyRate(String(p.daily_reward_rate ?? ""));
    setPkgDuration(String(p.duration_days ?? ""));
    setPkgStarts(toLocalDatetimeInput(p.starts_at));
    setPkgEnds(toLocalDatetimeInput(p.ends_at));
    setPkgDesc(p.description || "");
    setPkgActive(Boolean(p.active));
    setPkgModalOpen(true);
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        name: pkgName.trim(),
        price: Number(pkgPrice),
        daily_reward_rate: Number(pkgDailyRate),
        duration_days: Number(pkgDuration),
        description: pkgDesc.trim(),
        starts_at: pkgStarts ? new Date(pkgStarts).toISOString() : null,
        ends_at: pkgEnds ? new Date(pkgEnds).toISOString() : null,
        active: pkgActive,
      };
      const url = editingPkgId
        ? `/api/admin/packages/${encodeURIComponent(editingPkgId)}`
        : "/api/admin/packages";
      await apiRequest(url, {
        method: editingPkgId ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      onToast("Package saved.", "success");
      setPkgModalOpen(false);
      loadPackages();
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivatePackage = async () => {
    if (!deactivateConfirm) return;
    setBusy(true);
    try {
      await apiRequest(
        `/api/admin/packages/${encodeURIComponent(deactivateConfirm.id)}`,
        { method: "DELETE" }
      );
      onToast("Package deactivated.", "success");
      setDeactivateConfirm(null);
      loadPackages();
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReferralRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest("/api/admin/referral-rates", {
        method: "PUT",
        body: JSON.stringify({
          A: Number(rateA),
          B: Number(rateB),
          C: Number(rateC),
        }),
      });
      onToast("Commission rates saved.", "success");
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRewardConfig = async (type: string) => {
    const cfg = rewardConfigs[type];
    if (!cfg) return;
    setBusy(true);
    try {
      await apiRequest(`/api/admin/reward-configs/${encodeURIComponent(type)}`, {
        method: "PUT",
        body: JSON.stringify({
          amount: Number(cfg.amount || 0),
          active: cfg.active,
          auto_approve: cfg.auto_approve,
          details: cfg.details || "",
        }),
      });
      onToast(`${typeLabel(type)} saved.`, "success");
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleReviewReward = async () => {
    if (!rewardReviewConfirm) return;
    setBusy(true);
    try {
      await apiRequest(
        `/api/admin/reward-requests/${encodeURIComponent(
          rewardReviewConfirm.req.id
        )}/review`,
        {
          method: "POST",
          body: JSON.stringify({ approved: rewardReviewConfirm.approved }),
        }
      );
      onToast(
        rewardReviewConfirm.approved
          ? "Reward approved and credited."
          : "Reward request rejected.",
        "success"
      );
      setRewardReviewConfirm(null);
      loadRewards(rewardFilter);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModal) return;
    setBusy(true);
    try {
      if (resetModal.requestId) {
        await apiRequest("/api/admin/password-requests/resolve", {
          method: "POST",
          body: JSON.stringify({
            requestId: resetModal.requestId,
            userId: resetModal.userId,
            newPassword: resetNewPwd,
          }),
        });
      } else {
        await apiRequest(
          `/api/admin/users/${encodeURIComponent(resetModal.userId)}/reset-password`,
          {
            method: "POST",
            body: JSON.stringify({ newPassword: resetNewPwd }),
          }
        );
      }
      onToast("Password reset successfully.", "success");
      setResetModal(null);
      setResetNewPwd("");
      if (page === "password-requests") loadPwRequests();
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/admin/notify", {
        method: "POST",
        body: JSON.stringify({
          title: notifyTitle.trim(),
          message: notifyMessage.trim(),
          target: notifyTarget,
          userId: notifyUserId.trim(),
        }),
      });
      onToast(res.message || "Announcement sent.", "success");
      setNotifyTitle("");
      setNotifyMessage("");
      setNotifyUserId("");
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          support_telegram: supportTelegram.trim(),
          support_channel: supportChannel.trim(),
          join_recommendation: joinText.trim(),
          starting_coins: Number(startingCoins || 0),
        }),
      });
      onToast("Platform settings updated.", "success");
      onSettingsUpdated();
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const navItems: Array<{ id: AdminPage; label: string; icon: React.ReactNode }> = [
    { id: "overview", label: "Overview", icon: <LayoutGrid className="h-4 w-4" /> },
    { id: "users", label: "Users", icon: <Users className="h-4 w-4" /> },
    { id: "packages", label: "Packages", icon: <Package className="h-4 w-4" /> },
    { id: "purchases", label: "Purchases", icon: <ShoppingBag className="h-4 w-4" /> },
    { id: "referrals", label: "Referrals", icon: <Network className="h-4 w-4" /> },
    { id: "rewards", label: "Rewards", icon: <Award className="h-4 w-4" /> },
    { id: "password-requests", label: "Password Resets", icon: <KeyRound className="h-4 w-4" /> },
    { id: "notifications", label: "Notifications", icon: <Bell className="h-4 w-4" /> },
    { id: "settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
    { id: "logs", label: "Audit Logs", icon: <ScrollText className="h-4 w-4" /> },
  ];

  const titles: Record<AdminPage, string> = {
    overview: "Admin Overview",
    users: "Manage Users",
    packages: "Manage Packages",
    purchases: "Package Purchases",
    referrals: "Referral Management",
    rewards: "Rewards & Requests",
    "password-requests": "Password Reset Requests",
    notifications: "Alerts & Announcements",
    settings: "Platform Settings",
    logs: "Audit Trail",
  };

  const goTo = (p: AdminPage) => {
    setPage(p);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#07111b] text-[#edf5fc]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-8 border-b border-[#1c2e40] bg-[#0a1622]/95 px-5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle admin navigation"
            className="rounded-lg p-2 text-[#8ca2b7] hover:bg-[#142435] hover:text-white lg:hidden"
          >
            {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <span className="text-base font-extrabold tracking-tight text-[#edf5fc] whitespace-nowrap shrink-0">
            Trade Market Console
          </span>
        </div>

        <div className="hidden text-xs font-medium text-[#8ca2b7] md:block">
          {titles[page]}
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span className="hidden text-xs text-[#00d890] sm:inline">
            {adminUser?.phone || "Administrator"}
          </span>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#263a4d] bg-[#132333] px-3.5 py-2 text-xs font-semibold text-[#edf5fc] hover:bg-[#1b3045] whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </header>

      <div className="flex">
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-black/60 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Admin Sidebar */}
        <aside
          className={`fixed top-16 bottom-0 left-0 z-30 w-60 overflow-y-auto border-r border-[#1c2e40] bg-[#0a1622] px-3 py-5 transition-transform duration-200 lg:sticky lg:h-[calc(100vh-4rem)] lg:translate-x-0 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <p className="px-3 pb-2 text-[11px] font-semibold text-[#607a90]">
            Administration
          </p>
          <div className="space-y-1">
            {navItems.map((item) => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goTo(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "border border-[#00d890]/25 bg-[#00d890]/10 text-[#00d890]"
                      : "border border-transparent text-[#8ca2b7] hover:bg-[#132333] hover:text-[#edf5fc]"
                  }`}
                >
                  {item.icon}
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#18293a] pb-4">
              <h1 className="text-2xl font-extrabold tracking-tight text-[#edf5fc]">
                {titles[page]}
              </h1>
              {page === "overview" && (
                <button
                  type="button"
                  onClick={loadDashboard}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#00d890] px-4 py-2 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Data
                </button>
              )}
              {page === "packages" && (
                <button
                  type="button"
                  onClick={openNewPackage}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#00d890] px-4 py-2 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0]"
                >
                  <Plus className="h-4 w-4" />
                  Add Package
                </button>
              )}
            </div>

            {/* ================= OVERVIEW ================= */}
            {page === "overview" && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-4">
                    <p className="text-xs text-[#8ca2b7]">Total Users</p>
                    <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                      {stats.totalUsers}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-4">
                    <p className="text-xs text-[#8ca2b7]">Packages Bought</p>
                    <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                      {stats.totalPackages}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-4">
                    <p className="text-xs text-[#8ca2b7]">Coins in Circulation</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#00d890] tabular-nums">
                      {fmtNum(stats.coinsInCirculation)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-4">
                    <p className="text-xs text-[#8ca2b7]">Pending Rewards</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#ffc857] tabular-nums">
                      {stats.pendingRewardRequests}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-4">
                    <p className="text-xs text-[#8ca2b7]">Password Requests</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#399bff] tabular-nums">
                      {stats.pendingPasswordRequests}
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="text-sm font-bold">Recent Users</h3>
                    <button
                      type="button"
                      onClick={() => goTo("users")}
                      className="text-xs font-semibold text-[#00d890] hover:underline"
                    >
                      Manage all users
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2.5 pr-4">Name</th>
                          <th className="py-2.5 pr-4">Phone</th>
                          <th className="py-2.5 pr-4">Status</th>
                          <th className="py-2.5">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {recentUsers.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-[#7f98ad]">
                              No users registered yet.
                            </td>
                          </tr>
                        ) : (
                          recentUsers.map((u) => (
                            <tr key={u.id}>
                              <td className="py-3 pr-4 font-semibold">{u.name}</td>
                              <td className="py-3 pr-4 font-mono">{u.phone}</td>
                              <td className="py-3 pr-4">
                                <StatusLabel status={u.status} />
                              </td>
                              <td className="py-3 font-mono text-[#8ca2b7] tabular-nums">
                                {fmtDate(u.created_at)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ================= USERS ================= */}
            {page === "users" && (
              <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-bold">All Accounts ({users.length})</h3>
                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#6d879c]" />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search name, phone, referral code..."
                      className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] py-2 pr-3 pl-9 text-xs text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                        <th className="py-2.5 pr-3">User</th>
                        <th className="py-2.5 pr-3">Phone</th>
                        <th className="py-2.5 pr-3 text-right">Coins</th>
                        <th className="py-2.5 pr-3 text-right">Team</th>
                        <th className="py-2.5 pr-3">Invited by</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 pr-3">Joined</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182838]">
                      {users.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-[#7f98ad]">
                            No users match your search.
                          </td>
                        </tr>
                      ) : (
                        users.map((u) => {
                          const isAdmin = u.role === "admin";
                          const banned = String(u.status).toLowerCase() !== "active";
                          return (
                            <tr key={u.id} className="hover:bg-[#132333]/60">
                              <td className="py-3 pr-3 font-semibold">
                                {u.name}
                                {isAdmin && (
                                  <span className="ml-2 font-mono text-[11px] text-[#399bff]">
                                    · Admin
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-3 font-mono">{u.phone}</td>
                              <td className="py-3 pr-3 text-right font-mono tabular-nums">
                                {fmtNum(u.balance)}
                              </td>
                              <td className="py-3 pr-3 text-right font-mono tabular-nums">
                                {u.team_size}
                              </td>
                              <td className="py-3 pr-3 text-[#9cb3c6]">
                                {u.invited_by
                                  ? u.invited_by.name || u.invited_by.phone
                                  : "—"}
                              </td>
                              <td className="py-3 pr-3">
                                <StatusLabel status={u.status} />
                              </td>
                              <td className="py-3 pr-3 font-mono text-[#8ca2b7] tabular-nums">
                                {fmtDate(u.created_at)}
                              </td>
                              <td className="py-3 text-right">
                                <div className="inline-flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openUserDetail(u.id)}
                                    className="rounded-lg border border-[#263a4d] px-2.5 py-1 hover:border-[#00d890]"
                                  >
                                    View
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBalanceTarget(u);
                                      setBalanceMode("adjust");
                                      setBalanceAmount("");
                                      setBalanceNote("");
                                    }}
                                    className="rounded-lg border border-[#263a4d] px-2.5 py-1 hover:border-[#00d890]"
                                  >
                                    Coins
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetModal({
                                        requestId: "",
                                        userId: u.id,
                                        label: `${u.name} (${u.phone})`,
                                      });
                                      setResetNewPwd("");
                                    }}
                                    className="rounded-lg border border-[#263a4d] px-2.5 py-1 hover:border-[#00d890]"
                                  >
                                    Password
                                  </button>
                                  {!isAdmin &&
                                    (banned ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setStatusConfirm({
                                            user: u,
                                            nextStatus: "active",
                                          })
                                        }
                                        className="rounded-lg bg-[#00d890] px-2.5 py-1 font-bold text-[#041810]"
                                      >
                                        Restore
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setStatusConfirm({
                                            user: u,
                                            nextStatus: "banned",
                                          })
                                        }
                                        className="rounded-lg border border-[#ff526b]/35 bg-[#ff526b]/15 px-2.5 py-1 font-bold text-[#ff526b]"
                                      >
                                        Ban
                                      </button>
                                    ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ================= PACKAGES ================= */}
            {page === "packages" && (
              <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                        <th className="py-2.5 pr-4">Package</th>
                        <th className="py-2.5 pr-4 text-right">Price (coins)</th>
                        <th className="py-2.5 pr-4 text-right">Daily Rate</th>
                        <th className="py-2.5 pr-4 text-right">Duration</th>
                        <th className="py-2.5 pr-4">Schedule</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182838]">
                      {packages.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-[#7f98ad]">
                            No packages created yet. Click Add Package to create one.
                          </td>
                        </tr>
                      ) : (
                        packages.map((p) => (
                          <tr key={p.id}>
                            <td className="py-3 pr-4 font-semibold">{p.name}</td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              {fmtNum(p.price)}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono text-[#00d890] tabular-nums">
                              {p.daily_reward_rate}%
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              {p.duration_days}d
                            </td>
                            <td className="py-3 pr-4 text-[#9cb3c6]">
                              {!p.starts_at && !p.ends_at
                                ? "Always available"
                                : `${p.starts_at ? fmtDate(p.starts_at) : "Now"} → ${
                                    p.ends_at ? fmtDate(p.ends_at) : "Open"
                                  }`}
                            </td>
                            <td className="py-3 pr-4">
                              <StatusLabel status={p.active ? "active" : "disabled"} />
                            </td>
                            <td className="py-3 text-right">
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditPackage(p)}
                                  className="rounded-lg border border-[#263a4d] px-2.5 py-1 hover:border-[#00d890]"
                                >
                                  Edit
                                </button>
                                {p.active && (
                                  <button
                                    type="button"
                                    onClick={() => setDeactivateConfirm(p)}
                                    className="rounded-lg border border-[#ff526b]/35 bg-[#ff526b]/15 px-2.5 py-1 font-bold text-[#ff526b]"
                                  >
                                    Deactivate
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ================= PURCHASES ================= */}
            {page === "purchases" && (
              <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                        <th className="py-2.5 pr-4">User</th>
                        <th className="py-2.5 pr-4">Package</th>
                        <th className="py-2.5 pr-4 text-right">Coins</th>
                        <th className="py-2.5 pr-4">Date</th>
                        <th className="py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182838]">
                      {purchases.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[#7f98ad]">
                            No package purchases yet.
                          </td>
                        </tr>
                      ) : (
                        purchases.map((p) => (
                          <tr key={p.id}>
                            <td className="py-3 pr-4 font-semibold">
                              {p.users?.name || p.user_id}
                            </td>
                            <td className="py-3 pr-4">
                              {p.packages?.name || "Package"}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              {fmtNum(p.amount)}
                            </td>
                            <td className="py-3 pr-4 font-mono text-[#8ca2b7] tabular-nums">
                              {fmtDate(p.created_at)}
                            </td>
                            <td className="py-3">
                              <StatusLabel status={p.status} />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ================= REFERRALS ================= */}
            {page === "referrals" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <p className="text-xs text-[#8ca2b7]">Total Invited Users</p>
                    <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
                      {totalReferrals}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <p className="text-xs text-[#8ca2b7]">Total Commissions Paid</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#00d890] tabular-nums">
                      {fmtCoins(totalCommissions)}
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleSaveReferralRates}
                  className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 space-y-4"
                >
                  <h3 className="text-sm font-bold">Commission Rates (%)</h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                        Level A (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        value={rateA}
                        onChange={(e) => setRateA(e.target.value)}
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 font-mono text-xs focus:border-[#00d890] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                        Level B (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        value={rateB}
                        onChange={(e) => setRateB(e.target.value)}
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 font-mono text-xs focus:border-[#00d890] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                        Level C (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        value={rateC}
                        onChange={(e) => setRateC(e.target.value)}
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 font-mono text-xs focus:border-[#00d890] focus:outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#00d890] px-5 py-2.5 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0]"
                  >
                    Save Commission Rates
                  </button>
                </form>

                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                  <h3 className="mb-4 text-sm font-bold">Commission Payout History</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2.5 pr-4">Earned by</th>
                          <th className="py-2.5 pr-4">Team Member</th>
                          <th className="py-2.5 pr-4">Level</th>
                          <th className="py-2.5 pr-4 text-right">Package</th>
                          <th className="py-2.5 pr-4 text-right">Commission</th>
                          <th className="py-2.5">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {commissions.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-[#7f98ad]">
                              No commissions recorded yet.
                            </td>
                          </tr>
                        ) : (
                          commissions.map((c, idx) => (
                            <tr key={idx}>
                              <td className="py-3 pr-4 font-semibold">
                                {c.referrer?.name || "—"}
                              </td>
                              <td className="py-3 pr-4 text-[#9cb3c6]">
                                {c.source?.name || "—"}
                              </td>
                              <td className="py-3 pr-4">
                                {"ABC"[Number(c.level) - 1] || c.level}
                              </td>
                              <td className="py-3 pr-4 text-right font-mono tabular-nums">
                                {fmtNum(c.base_amount)}
                              </td>
                              <td className="py-3 pr-4 text-right font-mono font-bold text-[#00d890] tabular-nums">
                                +{fmtNum(c.amount)}
                              </td>
                              <td className="py-3 font-mono text-[#8ca2b7] tabular-nums">
                                {fmtDate(c.created_at)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ================= REWARDS ================= */}
            {page === "rewards" && (
              <div className="space-y-6">
                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                  <h3 className="mb-4 text-sm font-bold">Reward Configurations</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2.5 pr-3">Reward</th>
                          <th className="py-2.5 pr-3">Amount (coins)</th>
                          <th className="py-2.5 pr-3">Enabled</th>
                          <th className="py-2.5 pr-3">Auto-approve</th>
                          <th className="py-2.5 pr-3">Details</th>
                          <th className="py-2.5 text-right">Save</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {REWARD_TYPES.map((t) => {
                          const cfg = rewardConfigs[t] || {
                            type: t,
                            amount: 0,
                            active: true,
                            auto_approve: false,
                            details: "",
                          };
                          const autoLocked =
                            t === "team_reward" ||
                            t === "meeting_reward" ||
                            t === "salary";
                          return (
                            <tr key={t}>
                              <td className="py-3 pr-3 font-semibold capitalize">
                                {typeLabel(t)}
                              </td>
                              <td className="py-3 pr-3">
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={cfg.amount}
                                  onChange={(e) =>
                                    setRewardConfigs((prev) => ({
                                      ...prev,
                                      [t]: { ...cfg, amount: Number(e.target.value) },
                                    }))
                                  }
                                  className="w-28 rounded-lg border border-[#263a4d] bg-[#0a1723] px-2.5 py-1.5 font-mono text-xs"
                                />
                              </td>
                              <td className="py-3 pr-3">
                                <input
                                  type="checkbox"
                                  checked={cfg.active}
                                  onChange={(e) =>
                                    setRewardConfigs((prev) => ({
                                      ...prev,
                                      [t]: { ...cfg, active: e.target.checked },
                                    }))
                                  }
                                />
                              </td>
                              <td className="py-3 pr-3">
                                <input
                                  type="checkbox"
                                  disabled={autoLocked}
                                  checked={cfg.auto_approve}
                                  onChange={(e) =>
                                    setRewardConfigs((prev) => ({
                                      ...prev,
                                      [t]: { ...cfg, auto_approve: e.target.checked },
                                    }))
                                  }
                                />
                              </td>
                              <td className="py-3 pr-3">
                                <input
                                  type="text"
                                  value={cfg.details || ""}
                                  onChange={(e) =>
                                    setRewardConfigs((prev) => ({
                                      ...prev,
                                      [t]: { ...cfg, details: e.target.value },
                                    }))
                                  }
                                  placeholder="Shown to users"
                                  className="w-full min-w-[160px] rounded-lg border border-[#263a4d] bg-[#0a1723] px-2.5 py-1.5 text-xs"
                                />
                              </td>
                              <td className="py-3 text-right">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSaveRewardConfig(t)}
                                  className="rounded-lg bg-[#00d890] px-3 py-1.5 font-bold text-[#041810]"
                                >
                                  Save
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-bold">User Reward Requests</h3>
                    <select
                      value={rewardFilter}
                      onChange={(e) => setRewardFilter(e.target.value)}
                      className="rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-1.5 text-xs"
                    >
                      <option value="pending">Pending</option>
                      <option value="">All</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2.5 pr-4">User</th>
                          <th className="py-2.5 pr-4">Reward</th>
                          <th className="py-2.5 pr-4">Details</th>
                          <th className="py-2.5 pr-4">Date</th>
                          <th className="py-2.5 pr-4">Status</th>
                          <th className="py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {rewardRequests.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-[#7f98ad]">
                              No reward requests found.
                            </td>
                          </tr>
                        ) : (
                          rewardRequests.map((r) => (
                            <tr key={r.id}>
                              <td className="py-3 pr-4">
                                <p className="font-semibold">
                                  {r.users?.name || r.user_id}
                                </p>
                                <p className="font-mono text-[#7f98ad]">
                                  {r.users?.phone || ""}
                                </p>
                              </td>
                              <td className="py-3 pr-4 capitalize">
                                {typeLabel(r.type)}
                              </td>
                              <td className="py-3 pr-4 text-[#9cb3c6]">
                                {r.note || "—"}
                              </td>
                              <td className="py-3 pr-4 font-mono text-[#8ca2b7] tabular-nums">
                                {fmtDate(r.created_at)}
                              </td>
                              <td className="py-3 pr-4">
                                <StatusLabel status={r.status} />
                              </td>
                              <td className="py-3 text-right">
                                {r.status === "pending" ? (
                                  <div className="inline-flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRewardReviewConfirm({
                                          req: r,
                                          approved: true,
                                        })
                                      }
                                      className="rounded-lg bg-[#00d890] px-2.5 py-1 font-bold text-[#041810]"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRewardReviewConfirm({
                                          req: r,
                                          approved: false,
                                        })
                                      }
                                      className="rounded-lg border border-[#ff526b]/35 bg-[#ff526b]/15 px-2.5 py-1 font-bold text-[#ff526b]"
                                    >
                                      Reject
                                    </button>
                                  </div>
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ================= PASSWORD REQUESTS ================= */}
            {page === "password-requests" && (
              <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                        <th className="py-2.5 pr-4">Name</th>
                        <th className="py-2.5 pr-4">Phone</th>
                        <th className="py-2.5 pr-4">Requested</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182838]">
                      {pwRequests.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[#7f98ad]">
                            No password reset requests.
                          </td>
                        </tr>
                      ) : (
                        pwRequests.map((item) => (
                          <tr key={item.id}>
                            <td className="py-3 pr-4 font-semibold">{item.name}</td>
                            <td className="py-3 pr-4 font-mono">{item.phone}</td>
                            <td className="py-3 pr-4 font-mono text-[#8ca2b7] tabular-nums">
                              {fmtDate(item.created_at)}
                            </td>
                            <td className="py-3 pr-4">
                              <StatusLabel status={item.status} />
                            </td>
                            <td className="py-3 text-right">
                              {item.status === "pending" ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetModal({
                                      requestId: item.id,
                                      userId: item.user_id,
                                      label: `${item.name} (${item.phone})`,
                                    });
                                    setResetNewPwd("");
                                  }}
                                  className="rounded-lg bg-[#00d890] px-3 py-1.5 font-bold text-[#041810]"
                                >
                                  Set Password
                                </button>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ================= NOTIFICATIONS & BROADCASTS ================= */}
            {page === "notifications" && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold">Administrator Alerts</h3>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest("/api/admin/notifications/read-all", {
                          method: "POST",
                          body: "{}",
                        });
                        loadNotifications();
                      }}
                      className="rounded-lg border border-[#263a4d] px-3 py-1 text-xs font-semibold hover:border-[#00d890]"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-96 divide-y divide-[#182838] overflow-y-auto">
                    {adminNotifs.length === 0 ? (
                      <p className="py-8 text-center text-xs text-[#7f98ad]">
                        No alerts yet.
                      </p>
                    ) : (
                      adminNotifs.map((n) => (
                        <div key={n.id} className="py-3 text-xs">
                          <div className="flex justify-between gap-2">
                            <p className="font-bold">
                              {n.title}
                              {!n.is_read && (
                                <span className="ml-2 text-[#ffc857]">· New</span>
                              )}
                            </p>
                            <span className="font-mono text-[#7f98ad] tabular-nums">
                              {fmtDate(n.created_at)}
                            </span>
                          </div>
                          <p className="mt-1 text-[#9cb3c6]">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <form
                  onSubmit={handleSendBroadcast}
                  className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 space-y-4"
                >
                  <h3 className="text-sm font-bold">Send Announcement</h3>
                  <div>
                    <label className="mb-1.5 block text-xs text-[#8ca2b7]">Title</label>
                    <input
                      type="text"
                      required
                      value={notifyTitle}
                      onChange={(e) => setNotifyTitle(e.target.value)}
                      placeholder="Announcement title"
                      className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 text-xs focus:border-[#00d890] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs text-[#8ca2b7]">Message</label>
                    <textarea
                      rows={4}
                      required
                      value={notifyMessage}
                      onChange={(e) => setNotifyMessage(e.target.value)}
                      placeholder="Write your announcement..."
                      className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 text-xs focus:border-[#00d890] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                        Audience
                      </label>
                      <select
                        value={notifyTarget}
                        onChange={(e) => setNotifyTarget(e.target.value as any)}
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2 text-xs"
                      >
                        <option value="all">All users</option>
                        <option value="active">Active accounts only</option>
                        <option value="user">Specific user ID</option>
                      </select>
                    </div>
                    {notifyTarget === "user" && (
                      <div>
                        <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                          User ID
                        </label>
                        <input
                          type="text"
                          required
                          value={notifyUserId}
                          onChange={(e) => setNotifyUserId(e.target.value)}
                          placeholder="Paste user UUID"
                          className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2 font-mono text-xs"
                        />
                      </div>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#00d890] px-5 py-2.5 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0]"
                  >
                    Send Announcement
                  </button>
                </form>
              </div>
            )}

            {/* ================= SETTINGS ================= */}
            {page === "settings" && (
              <div className="space-y-6 max-w-2xl">
                <form
                  onSubmit={handleSaveSettings}
                  className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-6 space-y-5"
                >
                  <h3 className="text-sm font-bold">Customer Service &amp; Community</h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                        Customer service link (https://)
                      </label>
                      <input
                        type="url"
                        value={supportTelegram}
                        onChange={(e) => setSupportTelegram(e.target.value)}
                        placeholder="https://t.me/TE21HUSH"
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 text-xs focus:border-[#00d890] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                        Channel link (https://)
                      </label>
                      <input
                        type="url"
                        value={supportChannel}
                        onChange={(e) => setSupportChannel(e.target.value)}
                        placeholder="https://t.me/Lucky21_Wheel"
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 text-xs focus:border-[#00d890] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                      Welcome recommendation shown to users
                    </label>
                    <textarea
                      rows={3}
                      value={joinText}
                      onChange={(e) => setJoinText(e.target.value)}
                      className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 text-xs focus:border-[#00d890] focus:outline-none"
                    />
                  </div>
                  <div className="max-w-xs border-t border-[#1e3144] pt-4">
                    <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                      Starting practice coins for new users
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={startingCoins}
                      onChange={(e) => setStartingCoins(e.target.value)}
                      className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 font-mono text-xs focus:border-[#00d890] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#00d890] px-5 py-2.5 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0]"
                  >
                    Save Settings
                  </button>
                </form>

                {schemaStatus && (
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-6 space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-sm font-bold">Supabase Feature Sync</h3>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const d = await apiRequest<{ sql: string }>("/api/setup/schema");
                            await navigator.clipboard.writeText(d.sql || "");
                            onToast("Full Supabase SQL schema copied.", "success");
                          } catch {
                            onToast("Could not copy SQL schema.", "error");
                          }
                        }}
                        className="rounded-lg border border-[#263a4d] bg-[#142435] px-3 py-1.5 font-semibold hover:border-[#00d890]"
                      >
                        Copy Full SQL Schema
                      </button>
                    </div>
                    <div className="divide-y divide-[#182838]">
                      <div className="flex justify-between py-2">
                        <span className="text-[#9cb3c6]">Paper Practice Trades (practice_trades)</span>
                        <span className={schemaStatus.practiceTradesReady ? "text-[#00d890] font-semibold" : "text-[#ffc857] font-semibold"}>
                          {schemaStatus.practiceTradesReady ? "Ready" : "Run schema.sql"}
                        </span>
                      </div>
                      <div className="flex justify-between py-2">
                        <span className="text-[#9cb3c6]">Daily Package Claim Columns (last_claimed_at)</span>
                        <span className={schemaStatus.packageClaimsReady ? "text-[#00d890] font-semibold" : "text-[#ffc857] font-semibold"}>
                          {schemaStatus.packageClaimsReady ? "Ready" : "Fallback active (run schema.sql to upgrade)"}
                        </span>
                      </div>
                      <div className="flex justify-between py-2">
                        <span className="text-[#9cb3c6]">Password Reset Queue (password_requests)</span>
                        <span className={schemaStatus.passwordRequestsReady ? "text-[#00d890] font-semibold" : "text-[#ffc857] font-semibold"}>
                          {schemaStatus.passwordRequestsReady ? "Ready" : "Run schema.sql"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ================= AUDIT LOGS ================= */}
            {page === "logs" && (
              <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                        <th className="py-2.5 pr-4">Action</th>
                        <th className="py-2.5 pr-4">Details</th>
                        <th className="py-2.5">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182838]">
                      {logs.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="py-8 text-center text-[#7f98ad]">
                            No audit entries yet.
                          </td>
                        </tr>
                      ) : (
                        logs.map((l) => (
                          <tr key={l.id}>
                            <td className="py-3 pr-4 font-mono font-semibold text-[#00d890]">
                              {l.action}
                            </td>
                            <td className="py-3 pr-4 font-mono text-[#9cb3c6]">
                              {JSON.stringify(l.details)}
                            </td>
                            <td className="py-3 font-mono text-[#8ca2b7] tabular-nums">
                              {fmtDate(l.created_at)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* User Details Modal */}
      <Modal
        open={detailOpen}
        title="User Account Details"
        onClose={() => setDetailOpen(false)}
        maxWidth="max-w-2xl"
      >
        {!detailUser ? (
          <p className="py-6 text-center text-xs text-[#8ca2b7]">Loading...</p>
        ) : (
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div>
                <p className="text-[#7f98ad]">Name</p>
                <p className="mt-1 font-bold">{detailUser.user.name}</p>
              </div>
              <div>
                <p className="text-[#7f98ad]">Phone</p>
                <p className="mt-1 font-mono">{detailUser.user.phone}</p>
              </div>
              <div>
                <p className="text-[#7f98ad]">Balance</p>
                <p className="mt-1 font-mono font-bold text-[#00d890]">
                  {fmtCoins(detailUser.user.balance)}
                </p>
              </div>
              <div>
                <p className="text-[#7f98ad]">Referral Code</p>
                <p className="mt-1 font-mono">{detailUser.user.referral_code}</p>
              </div>
              <div>
                <p className="text-[#7f98ad]">Team Size</p>
                <p className="mt-1 font-mono">{detailUser.team_size}</p>
              </div>
              <div>
                <p className="text-[#7f98ad]">Status</p>
                <p className="mt-1">
                  <StatusLabel status={detailUser.user.status} />
                </p>
              </div>
            </div>
            <div>
              <p className="text-[#7f98ad]">User UUID</p>
              <p className="mt-1 font-mono text-[#9cb3c6] break-all">
                {detailUser.user.id}
              </p>
            </div>
            <div>
              <h4 className="mb-2 font-bold">Team Levels</h4>
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                    <th className="py-1.5">Level</th>
                    <th className="py-1.5 text-right">Total</th>
                    <th className="py-1.5 text-right">Active</th>
                    <th className="py-1.5 text-right">Inactive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#182838]">
                  {detailUser.team.map((l) => (
                    <tr key={l.level}>
                      <td className="py-2 font-semibold">Level {l.label}</td>
                      <td className="py-2 text-right font-mono">{l.total}</td>
                      <td className="py-2 text-right font-mono text-[#00d890]">
                        {l.active}
                      </td>
                      <td className="py-2 text-right font-mono text-[#ffc857]">
                        {l.inactive}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Adjust Coins Modal */}
      <Modal
        open={Boolean(balanceTarget)}
        title="Adjust Practice Coin Balance"
        onClose={() => setBalanceTarget(null)}
      >
        <p className="mb-4 text-xs text-[#8ca2b7]">
          {balanceTarget?.name} · Current balance:{" "}
          <strong className="font-mono text-[#00d890]">
            {fmtCoins(balanceTarget?.balance || 0)}
          </strong>
        </p>
        <form onSubmit={handleApplyBalance} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs text-[#8ca2b7]">Mode</label>
            <select
              value={balanceMode}
              onChange={(e) => setBalanceMode(e.target.value as any)}
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2.5 text-xs"
            >
              <option value="adjust">Add or subtract coins (use negative to deduct)</option>
              <option value="set">Set exact balance</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#8ca2b7]">Coins</label>
            <input
              type="number"
              step="0.01"
              required
              value={balanceAmount}
              onChange={(e) => setBalanceAmount(e.target.value)}
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 font-mono text-xs"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#8ca2b7]">
              Note (optional)
            </label>
            <input
              type="text"
              value={balanceNote}
              onChange={(e) => setBalanceNote(e.target.value)}
              placeholder="Reason for adjustment"
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#00d890] py-2.5 text-xs font-extrabold text-[#041810]"
          >
            Apply Coin Adjustment
          </button>
        </form>
      </Modal>

      {/* Add/Edit Package Modal */}
      <Modal
        open={pkgModalOpen}
        title={editingPkgId ? "Edit Package" : "Add Package"}
        onClose={() => setPkgModalOpen(false)}
      >
        <form onSubmit={handleSavePackage} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs text-[#8ca2b7]">Package Name</label>
            <input
              type="text"
              required
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                Price (coins)
              </label>
              <input
                type="number"
                min={1}
                step="0.01"
                required
                value={pkgPrice}
                onChange={(e) => setPkgPrice(e.target.value)}
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                Daily Rate (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                required
                value={pkgDailyRate}
                onChange={(e) => setPkgDailyRate(e.target.value)}
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                Duration (days)
              </label>
              <input
                type="number"
                min={1}
                required
                value={pkgDuration}
                onChange={(e) => setPkgDuration(e.target.value)}
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                Available from (optional)
              </label>
              <input
                type="datetime-local"
                value={pkgStarts}
                onChange={(e) => setPkgStarts(e.target.value)}
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-[#8ca2b7]">
                Available until (optional)
              </label>
              <input
                type="datetime-local"
                value={pkgEnds}
                onChange={(e) => setPkgEnds(e.target.value)}
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-[#8ca2b7]">Description</label>
            <textarea
              rows={3}
              value={pkgDesc}
              onChange={(e) => setPkgDesc(e.target.value)}
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 text-xs"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-[#cbdbe8]">
            <input
              type="checkbox"
              checked={pkgActive}
              onChange={(e) => setPkgActive(e.target.checked)}
            />
            Active package (visible to users)
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#00d890] py-2.5 text-xs font-extrabold text-[#041810]"
          >
            Save Package
          </button>
        </form>
      </Modal>

      {/* Set Password Modal */}
      <Modal
        open={Boolean(resetModal)}
        title="Set New User Password"
        onClose={() => setResetModal(null)}
      >
        <p className="mb-4 text-xs text-[#8ca2b7]">
          Setting a new password for <strong className="text-white">{resetModal?.label}</strong>
        </p>
        <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs text-[#8ca2b7]">
              New Password (min 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={resetNewPwd}
              onChange={(e) => setResetNewPwd(e.target.value)}
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#00d890] py-2.5 text-xs font-extrabold text-[#041810]"
          >
            Update Password
          </button>
        </form>
      </Modal>

      {/* Confirm Modals */}
      <ConfirmModal
        open={Boolean(statusConfirm)}
        title={
          statusConfirm?.nextStatus === "active"
            ? "Restore User Account"
            : "Ban User Account"
        }
        message={`Do you want to ${
          statusConfirm?.nextStatus === "active" ? "restore" : "ban"
        } ${statusConfirm?.user.name || "this user"}?`}
        destructive={statusConfirm?.nextStatus !== "active"}
        loading={busy}
        onCancel={() => setStatusConfirm(null)}
        onConfirm={handleToggleUserStatus}
      />

      <ConfirmModal
        open={Boolean(deactivateConfirm)}
        title="Deactivate Package"
        message={`Deactivate ${deactivateConfirm?.name || "this package"}? Users will no longer see it.`}
        destructive
        loading={busy}
        onCancel={() => setDeactivateConfirm(null)}
        onConfirm={handleDeactivatePackage}
      />

      <ConfirmModal
        open={Boolean(rewardReviewConfirm)}
        title={
          rewardReviewConfirm?.approved
            ? "Approve Reward Request"
            : "Reject Reward Request"
        }
        message={`${rewardReviewConfirm?.approved ? "Approve and credit" : "Reject"} this ${
          rewardReviewConfirm ? typeLabel(rewardReviewConfirm.req.type) : ""
        } request?`}
        destructive={!rewardReviewConfirm?.approved}
        loading={busy}
        onCancel={() => setRewardReviewConfirm(null)}
        onConfirm={handleReviewReward}
      />
    </div>
  );
}
