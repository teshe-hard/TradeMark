import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  TrendingUp,
  Package,
  Wallet,
  ArrowUpDown,
  Layers,
  Users,
  Award,
  Bell,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  ArrowUpRight,
  Copy,
  Download,
  Check,
  Search,
  Sparkles,
} from "lucide-react";
import {
  apiRequest,
  downloadCsv,
  fmtCoins,
  fmtDate,
  fmtNum,
  handleLabelFromUrl,
  typeLabel,
} from "../lib/api";
import {
  NotificationItem,
  PackageItem,
  PracticeTrade,
  PublicSettings,
  ReferralData,
  RewardConfig,
  RewardRequest,
  TransactionItem,
  User,
  UserPackage,
  UserReward,
} from "../types";
import { CandlePoint, PriceChartCanvas } from "./MarketChart";
import { ConfirmModal, StatusLabel } from "./UI";

type UserPage =
  | "dashboard"
  | "market"
  | "packages"
  | "wallet"
  | "transactions"
  | "orders"
  | "referrals"
  | "rewards"
  | "notifications"
  | "profile";

interface PairMeta {
  pair: string;
  label: string;
  base: number;
  volatility: number;
  decimals: number;
}

const MARKET_PAIRS: PairMeta[] = [
  { pair: "EUR/USD", label: "Euro / US Dollar", base: 1.0842, volatility: 0.0022, decimals: 4 },
  { pair: "GBP/USD", label: "British Pound / US Dollar", base: 1.2715, volatility: 0.0028, decimals: 4 },
  { pair: "USD/JPY", label: "US Dollar / Japanese Yen", base: 150.25, volatility: 0.35, decimals: 2 },
  { pair: "GOLD/USD", label: "Gold Spot / US Dollar", base: 2652.4, volatility: 4.5, decimals: 2 },
  { pair: "BTC/USD", label: "Bitcoin / US Dollar", base: 64250, volatility: 185, decimals: 2 },
];

function generateCandles(base: number, vol: number, count = 55): CandlePoint[] {
  const out: CandlePoint[] = [];
  let prev = base;
  for (let i = 0; i < count; i++) {
    const open = prev;
    const change = (Math.random() - 0.485) * vol;
    const close = Math.max(base * 0.5, open + change);
    const wick = Math.random() * vol * 0.5;
    const high = Math.max(open, close) + wick;
    const low = Math.max(0.0001, Math.min(open, close) - wick * 0.85);
    out.push({ open, high, low, close });
    prev = close;
  }
  return out;
}

export function UserWorkspace({
  user: initialUser,
  settings,
  onUserUpdated,
  onLogout,
  onToast,
}: {
  user: User;
  settings: PublicSettings;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
  onToast: (msg: string, type?: "success" | "error" | "info") => void;
}) {
  const [user, setUser] = useState<User>(initialUser);
  const [page, setPage] = useState<UserPage>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Dashboard & Wallet
  const [balance, setBalance] = useState(0);
  const [activePackageCount, setActivePackageCount] = useState(0);
  const [directReferrals, setDirectReferrals] = useState(0);
  const [recentTransactions, setRecentTransactions] = useState<TransactionItem[]>([]);
  const [allTransactions, setAllTransactions] = useState<TransactionItem[]>([]);
  const [txSearch, setTxSearch] = useState("");
  const [txFilter, setTxFilter] = useState("all");

  // Packages
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [myPackages, setMyPackages] = useState<UserPackage[]>([]);
  const [confirmPkg, setConfirmPkg] = useState<PackageItem | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Referrals
  const [referralData, setReferralData] = useState<ReferralData | null>(null);
  const [refLevel, setRefLevel] = useState(1);
  const [copiedRef, setCopiedRef] = useState(false);

  // Rewards
  const [rewardConfigs, setRewardConfigs] = useState<RewardConfig[]>([]);
  const [myRewards, setMyRewards] = useState<UserReward[]>([]);
  const [myRewardRequests, setMyRewardRequests] = useState<RewardRequest[]>([]);
  const [rewardType, setRewardType] = useState("");
  const [rewardNote, setRewardNote] = useState("");

  // Notifications
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Profile
  const [editName, setEditName] = useState(initialUser.name);
  const [currPwd, setCurrPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");

  // Market & Practice Trades
  const [selectedPair, setSelectedPair] = useState<string>("EUR/USD");
  const [chartMode, setChartMode] = useState<"area" | "candles">("candles");
  const [timeframe, setTimeframe] = useState<"1M" | "5M" | "1H" | "1D">("1M");
  const [seriesByPair, setSeriesByPair] = useState<Record<string, CandlePoint[]>>(() => {
    const init: Record<string, CandlePoint[]> = {};
    MARKET_PAIRS.forEach((m) => {
      init[m.pair] = generateCandles(m.base, m.volatility);
    });
    return init;
  });
  const [tradeStake, setTradeStake] = useState("50");
  const [trades, setTrades] = useState<PracticeTrade[]>([]);

  useEffect(() => {
    setUser(initialUser);
    setEditName(initialUser.name);
  }, [initialUser]);

  const loadDashboard = useCallback(async () => {
    try {
      const d = await apiRequest<{
        balance: number;
        packages: number;
        referrals: number;
        transactions: TransactionItem[];
      }>("/api/dashboard");
      setBalance(Number(d.balance || 0));
      setActivePackageCount(d.packages || 0);
      setDirectReferrals(d.referrals || 0);
      setRecentTransactions(d.transactions || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadWalletAndTx = useCallback(async () => {
    try {
      const [w, tx] = await Promise.all([
        apiRequest<{ balance: number }>("/api/wallet"),
        apiRequest<{ transactions: TransactionItem[] }>("/api/transactions"),
      ]);
      setBalance(Number(w.balance || 0));
      setAllTransactions(tx.transactions || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadPackages = useCallback(async () => {
    try {
      const d = await apiRequest<{ packages: PackageItem[] }>("/api/packages");
      setPackages(d.packages || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadMyPackages = useCallback(async () => {
    try {
      const d = await apiRequest<{ packages: UserPackage[] }>("/api/packages/my");
      setMyPackages(d.packages || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadReferrals = useCallback(async () => {
    try {
      const d = await apiRequest<ReferralData>("/api/referrals/me");
      setReferralData(d);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadRewards = useCallback(async () => {
    try {
      const d = await apiRequest<{
        configs: RewardConfig[];
        rewards: UserReward[];
        requests: RewardRequest[];
      }>("/api/rewards/me");
      setRewardConfigs(d.configs || []);
      setMyRewards(d.rewards || []);
      setMyRewardRequests(d.requests || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadNotifications = useCallback(async () => {
    try {
      const d = await apiRequest<{ notifications: NotificationItem[] }>("/api/notifications");
      setNotifications(d.notifications || []);
    } catch (err: any) {
      onToast(err.message, "error");
    }
  }, [onToast]);

  const loadTrades = useCallback(async () => {
    try {
      const d = await apiRequest<{ trades: PracticeTrade[] }>("/api/trades");
      setTrades(d.trades || []);
    } catch {
      // Ignore if trades table hasn't been created yet
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    loadNotifications();
  }, [loadDashboard, loadNotifications]);

  useEffect(() => {
    if (page === "dashboard") loadDashboard();
    if (page === "market") {
      loadDashboard();
      loadTrades();
    }
    if (page === "packages") loadPackages();
    if (page === "wallet" || page === "transactions") loadWalletAndTx();
    if (page === "orders") loadMyPackages();
    if (page === "referrals") loadReferrals();
    if (page === "rewards") loadRewards();
    if (page === "notifications") loadNotifications();
  }, [
    page,
    loadDashboard,
    loadTrades,
    loadPackages,
    loadWalletAndTx,
    loadMyPackages,
    loadReferrals,
    loadRewards,
    loadNotifications,
  ]);

  // Sync live simulated market prices & candles with server engine
  const syncMarketPrices = useCallback(async () => {
    try {
      const data = await apiRequest<{
        prices: Record<string, number>;
        candles: Record<string, CandlePoint[]>;
      }>("/api/market/prices");
      if (data.candles) {
        setSeriesByPair(data.candles);
      }
    } catch {
      // Fall back to local state if temporarily offline
    }
  }, []);

  useEffect(() => {
    syncMarketPrices();
    const timer = setInterval(syncMarketPrices, 2500);
    return () => clearInterval(timer);
  }, [syncMarketPrices]);

  const currentPairMeta =
    MARKET_PAIRS.find((m) => m.pair === selectedPair) || MARKET_PAIRS[0];
  const currentCandles = seriesByPair[currentPairMeta.pair] || [];
  const currentPrice = currentCandles.length
    ? currentCandles[currentCandles.length - 1].close
    : currentPairMeta.base;

  const handleTimeframeChange = (tf: "1M" | "5M" | "1H" | "1D") => {
    setTimeframe(tf);
    syncMarketPrices();
  };

  const handleConfirmPurchase = async () => {
    if (!confirmPkg) return;
    setBusyAction(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/packages/${encodeURIComponent(confirmPkg.id)}/purchase`,
        { method: "POST", body: JSON.stringify({}) }
      );
      onToast(res.message || "Package activated.", "success");
      setConfirmPkg(null);
      await Promise.all([loadDashboard(), loadPackages()]);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleClaimYield = async (upId: string) => {
    setBusyAction(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/packages/my/${encodeURIComponent(upId)}/claim`,
        { method: "POST", body: JSON.stringify({}) }
      );
      onToast(res.message || "Daily yield claimed.", "success");
      await Promise.all([loadMyPackages(), loadDashboard()]);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenTrade = async (direction: "LONG" | "SHORT") => {
    const stake = Number(tradeStake);
    if (!Number.isFinite(stake) || stake < 10) {
      onToast("Minimum practice stake is 10 coins.", "error");
      return;
    }
    setBusyAction(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/trades/open", {
        method: "POST",
        body: JSON.stringify({
          pair: currentPairMeta.pair,
          direction,
          stake,
        }),
      });
      onToast(res.message, "success");
      await Promise.all([loadTrades(), loadDashboard()]);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleCloseTrade = async (trade: PracticeTrade) => {
    setBusyAction(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/trades/${encodeURIComponent(trade.id)}/close`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );
      onToast(res.message, "success");
      await Promise.all([loadTrades(), loadDashboard()]);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rewardType) return;
    setBusyAction(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/rewards/request", {
        method: "POST",
        body: JSON.stringify({ type: rewardType, note: rewardNote.trim() }),
      });
      onToast(res.message || "Reward request submitted.", "success");
      setRewardType("");
      setRewardNote("");
      loadRewards();
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleMarkNotificationsRead = async () => {
    try {
      await apiRequest("/api/notifications/read-all", { method: "POST", body: "{}" });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      onToast("All notifications marked as read.", "success");
    } catch (err: any) {
      onToast(err.message, "error");
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      const res = await apiRequest<{ user: User; message: string }>("/api/profile", {
        method: "PUT",
        body: JSON.stringify({ name: editName.trim() }),
      });
      setUser(res.user);
      onUserUpdated(res.user);
      onToast(res.message || "Profile updated.", "success");
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/profile/password", {
        method: "PUT",
        body: JSON.stringify({ currentPassword: currPwd, newPassword: newPwd }),
      });
      setCurrPwd("");
      setNewPwd("");
      onToast(res.message || "Password changed.", "success");
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusyAction(false);
    }
  };

  const copyReferral = async () => {
    const target = referralData?.referralLink || referralData?.referralCode || user.referral_code;
    try {
      await navigator.clipboard.writeText(target);
      setCopiedRef(true);
      onToast("Referral link copied to clipboard.", "success");
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      onToast("Could not copy referral link.", "error");
    }
  };

  const filteredTx = useMemo(() => {
    return allTransactions.filter((t) => {
      const matchFilter =
        txFilter === "all" ||
        (txFilter === "packages" && t.type.includes("package")) ||
        (txFilter === "trades" && t.type.includes("trade")) ||
        (txFilter === "referrals" && t.type.includes("referral")) ||
        (txFilter === "rewards" && (t.type.includes("reward") || t.type === "starting_coins")) ||
        (txFilter === "adjustments" && t.type === "admin_adjustment");
      const q = txSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        t.type.toLowerCase().includes(q) ||
        String(t.description || "").toLowerCase().includes(q);
      return matchFilter && matchSearch;
    });
  }, [allTransactions, txFilter, txSearch]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const navGroups: Array<{
    label: string;
    items: Array<{ id: UserPage; label: string; icon: React.ReactNode; badge?: number }>;
  }> = [
    {
      label: "Workspace",
      items: [
        { id: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: "market", label: "Practice Market", icon: <TrendingUp className="h-4 w-4" /> },
        { id: "packages", label: "Packages", icon: <Package className="h-4 w-4" /> },
      ],
    },
    {
      label: "Practice Coins",
      items: [
        { id: "wallet", label: "Wallet", icon: <Wallet className="h-4 w-4" /> },
        { id: "transactions", label: "Transactions", icon: <ArrowUpDown className="h-4 w-4" /> },
        { id: "orders", label: "My Packages", icon: <Layers className="h-4 w-4" /> },
      ],
    },
    {
      label: "Account",
      items: [
        { id: "referrals", label: "My Team", icon: <Users className="h-4 w-4" /> },
        { id: "rewards", label: "Rewards", icon: <Award className="h-4 w-4" /> },
        {
          id: "notifications",
          label: "Notifications",
          icon: <Bell className="h-4 w-4" />,
          badge: unreadCount > 0 ? unreadCount : undefined,
        },
        { id: "profile", label: "Profile", icon: <UserIcon className="h-4 w-4" /> },
      ],
    },
  ];

  const pageMeta: Record<UserPage, { title: string; subtitle: string }> = {
    dashboard: { title: "Dashboard", subtitle: "Overview of your practice coin portfolio" },
    market: { title: "Practice Market", subtitle: "Simulated market feed and paper-trading desk" },
    packages: { title: "Packages", subtitle: "Scheduled practice contracts powered by virtual coins" },
    wallet: { title: "My Wallet", subtitle: "Virtual practice coin balance and summary" },
    transactions: { title: "Transactions", subtitle: "Complete virtual coin ledger and CSV export" },
    orders: { title: "My Packages", subtitle: "Track active contracts and claim daily practice yield" },
    referrals: { title: "My Team", subtitle: "A, B, and C level referral team and commission earnings" },
    rewards: { title: "Rewards", subtitle: "Platform reward programs and submission tracking" },
    notifications: { title: "Notifications", subtitle: "Account alerts and administrator announcements" },
    profile: { title: "Profile & Security", subtitle: "Manage your display name and account password" },
  };

  const supportUrl = settings.support_telegram || "https://t.me/TE21HUSH";
  const channelUrl = settings.support_channel || "https://t.me/Lucky21_Wheel";
  const supportLabel = handleLabelFromUrl(supportUrl);

  const goTo = (p: UserPage) => {
    setPage(p);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-[#07111b] text-[#edf5fc]">
      {/* Top Bar (Clean 3-Zone Contract) */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-8 border-b border-[#1c2e40] bg-[#0a1622]/95 px-5 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="rounded-lg p-2 text-[#8ca2b7] hover:bg-[#142435] hover:text-white lg:hidden"
          >
            {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <span className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight text-[#edf5fc] whitespace-nowrap shrink-0">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-[#00d890] to-[#087caa] text-[#04131b]">
              <ArrowUpRight className="h-4 w-4 stroke-[2.5]" />
            </span>
            Trade Market
          </span>
        </div>

        <nav className="hidden items-center gap-6 text-sm font-medium text-[#8ca2b7] md:flex">
          <button
            type="button"
            onClick={() => goTo("dashboard")}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              page === "dashboard" ? "text-[#00d890]" : ""
            }`}
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => goTo("market")}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              page === "market" ? "text-[#00d890]" : ""
            }`}
          >
            Market
          </button>
          <button
            type="button"
            onClick={() => goTo("packages")}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              page === "packages" ? "text-[#00d890]" : ""
            }`}
          >
            Packages
          </button>
          <button
            type="button"
            onClick={() => goTo("referrals")}
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
              page === "referrals" ? "text-[#00d890]" : ""
            }`}
          >
            Team
          </button>
        </nav>

        <div className="flex items-center gap-4 shrink-0">
          <span className="hidden font-mono text-xs text-[#8ca2b7] sm:inline tabular-nums">
            {user.phone}
          </span>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#263a4d] bg-[#132333] px-3.5 py-2 text-xs font-semibold text-[#edf5fc] hover:bg-[#1b3045] transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </header>

      <div className="flex">
        {/* Mobile Backdrop */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-black/60 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* Sidebar */}
        <aside
          className={`fixed top-16 bottom-0 left-0 z-30 w-60 overflow-y-auto border-r border-[#1c2e40] bg-[#0a1622] px-3 py-5 transition-transform duration-200 lg:sticky lg:h-[calc(100vh-4rem)] lg:translate-x-0 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="space-y-6">
            {navGroups.map((grp) => (
              <div key={grp.label}>
                <p className="px-3 pb-2 text-[11px] font-semibold text-[#607a90]">
                  {grp.label}
                </p>
                <div className="space-y-1">
                  {grp.items.map((item) => {
                    const active = page === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => goTo(item.id)}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                          active
                            ? "border border-[#00d890]/25 bg-[#00d890]/10 text-[#00d890]"
                            : "border border-transparent text-[#8ca2b7] hover:bg-[#132333] hover:text-[#edf5fc]"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          {item.icon}
                          <span className="whitespace-nowrap">{item.label}</span>
                        </span>
                        {item.badge !== undefined && (
                          <span className="font-mono text-xs font-bold text-[#00d890] tabular-nums">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:pb-10">
          <div className="mx-auto max-w-6xl space-y-6">
            {/* Page Heading */}
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#18293a] pb-4">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-[#edf5fc]">
                  {pageMeta[page].title}
                </h1>
                <p className="mt-1 text-sm text-[#8ca2b7]">
                  {pageMeta[page].subtitle}
                </p>
              </div>
              <div className="font-mono text-xs text-[#8ca2b7] tabular-nums">
                Balance: <strong className="text-[#00d890]">{fmtCoins(balance)}</strong>
              </div>
            </div>

            {/* ================= DASHBOARD ================= */}
            {page === "dashboard" && (
              <div className="space-y-6">
                {/* Community Notice */}
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#22394e] bg-[#0e1c2a] p-4">
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-[#edf5fc]">
                      Community &amp; Support
                    </p>
                    <p className="text-xs text-[#9cb3c6]">
                      {settings.join_recommendation}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                      <a
                        href={supportUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#00d890] hover:underline"
                      >
                        Customer service: {supportLabel}
                      </a>
                      <span className="text-[#4a647a]" aria-hidden="true">·</span>
                      <a
                        href={channelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#00d890] hover:underline"
                      >
                        Join Telegram Channel
                      </a>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#ffc857]">
                    Practice coins · no cash value
                  </span>
                </div>

                {/* Primary Hero */}
                <div className="rounded-2xl border border-[#214e44] bg-gradient-to-br from-[#0e262e] via-[#0f1e2e] to-[#12293e] p-6">
                  <h2 className="max-w-xl text-xl font-extrabold text-[#edf5fc] text-balance">
                    Practice Strategies with Virtual Coins
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm text-[#a7c2d2]">
                    Activate scheduled practice packages, test directional paper trades on live-ticking charts, and build your three-level team.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => goTo("packages")}
                      className="rounded-xl bg-[#00d890] px-5 py-2.5 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0] transition-colors whitespace-nowrap shrink-0"
                    >
                      Explore Packages
                    </button>
                    <button
                      type="button"
                      onClick={() => goTo("market")}
                      className="rounded-xl border border-[#2a455d] bg-[#142739] px-5 py-2.5 text-xs font-bold text-[#edf5fc] hover:bg-[#1b334a] transition-colors whitespace-nowrap shrink-0"
                    >
                      Open Practice Desk
                    </button>
                  </div>
                </div>

                {/* 3 KPI Strip */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <p className="text-xs font-medium text-[#8ca2b7]">Coin Balance</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#edf5fc] tabular-nums">
                      {fmtNum(balance)}
                    </p>
                    <p className="mt-1.5 text-xs text-[#00d890]">Virtual practice coins</p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <p className="text-xs font-medium text-[#8ca2b7]">Active Packages</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#edf5fc] tabular-nums">
                      {activePackageCount}
                    </p>
                    <p className="mt-1.5 text-xs text-[#8ca2b7]">Running contracts</p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <p className="text-xs font-medium text-[#8ca2b7]">Direct Referrals</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#edf5fc] tabular-nums">
                      {directReferrals}
                    </p>
                    <p className="mt-1.5 text-xs text-[#8ca2b7]">Level A team members</p>
                  </div>
                </div>

                {/* Chart + Quick Actions */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 lg:col-span-2">
                    <div className="mb-3 flex items-center justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-bold text-[#edf5fc]">
                          Market Movement · {currentPairMeta.pair}
                        </h3>
                        <p className="font-mono text-xl font-extrabold text-[#00d890] tabular-nums">
                          {currentPrice.toFixed(currentPairMeta.decimals)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => goTo("market")}
                        className="rounded-lg border border-[#263a4d] bg-[#162637] px-3 py-1.5 text-xs font-semibold text-[#edf5fc] hover:bg-[#1e3247] whitespace-nowrap shrink-0"
                      >
                        Trade Desk
                      </button>
                    </div>
                    <PriceChartCanvas
                      candles={currentCandles}
                      mode="area"
                      height={210}
                      decimals={currentPairMeta.decimals}
                    />
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <div>
                      <h3 className="text-sm font-bold text-[#edf5fc]">Quick Actions</h3>
                      <div className="mt-4 grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => goTo("packages")}
                          className="rounded-lg bg-[#00d890] px-3 py-2.5 text-xs font-bold text-[#041810] hover:bg-[#19e6a0]"
                        >
                          Packages
                        </button>
                        <button
                          type="button"
                          onClick={() => goTo("referrals")}
                          className="rounded-lg border border-[#263a4d] bg-[#162637] px-3 py-2.5 text-xs font-semibold text-[#edf5fc] hover:bg-[#1e3247]"
                        >
                          My Team
                        </button>
                        <button
                          type="button"
                          onClick={() => goTo("rewards")}
                          className="rounded-lg border border-[#263a4d] bg-[#162637] px-3 py-2.5 text-xs font-semibold text-[#edf5fc] hover:bg-[#1e3247]"
                        >
                          Rewards
                        </button>
                        <button
                          type="button"
                          onClick={() => goTo("orders")}
                          className="rounded-lg border border-[#263a4d] bg-[#162637] px-3 py-2.5 text-xs font-semibold text-[#edf5fc] hover:bg-[#1e3247]"
                        >
                          Claim Yield
                        </button>
                      </div>
                    </div>
                    <div className="mt-5 rounded-lg border border-[#ffc857]/25 bg-[#ffc857]/8 p-3 text-xs leading-relaxed text-[#ecd69d]">
                      All balances and returns use virtual practice coins only. Coins cannot be exchanged for real money.
                    </div>
                  </div>
                </div>

                {/* Recent Transactions */}
                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#edf5fc]">Recent Transactions</h3>
                    <button
                      type="button"
                      onClick={() => goTo("transactions")}
                      className="text-xs font-semibold text-[#00d890] hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2.5 pr-4 font-semibold">Activity</th>
                          <th className="py-2.5 pr-4 text-right font-semibold">Amount</th>
                          <th className="py-2.5 pr-4 font-semibold">Date</th>
                          <th className="py-2.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {recentTransactions.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-[#7f98ad]">
                              No transactions yet.
                            </td>
                          </tr>
                        ) : (
                          recentTransactions.map((tx) => (
                            <tr key={tx.id} className="hover:bg-[#132333]/60">
                              <td className="py-3 pr-4 text-[#edf5fc]">
                                {tx.description || typeLabel(tx.type)}
                              </td>
                              <td
                                className={`py-3 pr-4 text-right font-mono font-semibold tabular-nums ${
                                  Number(tx.amount) < 0 ? "text-[#ff526b]" : "text-[#00d890]"
                                }`}
                              >
                                {Number(tx.amount) >= 0 ? "+" : ""}
                                {fmtCoins(tx.amount)}
                              </td>
                              <td className="py-3 pr-4 font-mono text-[#8ca2b7] tabular-nums">
                                {fmtDate(tx.created_at)}
                              </td>
                              <td className="py-3">
                                <StatusLabel status={tx.status} />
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

            {/* ================= PRACTICE MARKET & PAPER TRADING ================= */}
            {page === "market" && (
              <div className="space-y-6">
                {/* Pair Selector Bar */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {MARKET_PAIRS.map((m) => {
                    const arr = seriesByPair[m.pair] || [];
                    const price = arr.length ? arr[arr.length - 1].close : m.base;
                    const first = arr.length ? arr[0].open : m.base;
                    const pct = ((price - first) / first) * 100;
                    const active = m.pair === selectedPair;
                    return (
                      <button
                        key={m.pair}
                        type="button"
                        onClick={() => setSelectedPair(m.pair)}
                        className={`rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? "border-[#00d890]/50 bg-[#112536]"
                            : "border-[#1f3245] bg-[#0f1d2b] hover:border-[#2d4862]"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-[#edf5fc]">
                          <span>{m.pair}</span>
                          <span
                            className={`font-mono tabular-nums ${
                              pct >= 0 ? "text-[#00d890]" : "text-[#ff526b]"
                            }`}
                          >
                            {pct >= 0 ? "+" : ""}
                            {pct.toFixed(2)}%
                          </span>
                        </div>
                        <p className="mt-1.5 font-mono text-sm font-bold text-[#d8e7f4] tabular-nums">
                          {price.toFixed(m.decimals)}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Chart + Order Ticket */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 lg:col-span-2">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#8ca2b7]">{currentPairMeta.label}</p>
                        <p className="font-mono text-2xl font-extrabold text-[#edf5fc] tabular-nums">
                          {currentPrice.toFixed(currentPairMeta.decimals)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex rounded-lg bg-[#091521] p-1">
                          {(["candles", "area"] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setChartMode(m)}
                              className={`rounded-md px-2.5 py-1 text-xs font-semibold capitalize ${
                                chartMode === m
                                  ? "bg-[#1a2d40] text-[#00d890]"
                                  : "text-[#8ca2b7] hover:text-white"
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                        <div className="flex rounded-lg bg-[#091521] p-1">
                          {(["1M", "5M", "1H", "1D"] as const).map((tf) => (
                            <button
                              key={tf}
                              type="button"
                              onClick={() => handleTimeframeChange(tf)}
                              className={`rounded-md px-2.5 py-1 font-mono text-xs font-semibold ${
                                timeframe === tf
                                  ? "bg-[#1a2d40] text-[#00d890]"
                                  : "text-[#8ca2b7] hover:text-white"
                              }`}
                            >
                              {tf}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <PriceChartCanvas
                      candles={currentCandles}
                      mode={chartMode}
                      height={290}
                      decimals={currentPairMeta.decimals}
                    />
                    <p className="mt-3 text-xs text-[#7f98ad]">
                      Simulated price feed for practice orders. Not a live financial exchange.
                    </p>
                  </div>

                  {/* Practice Order Ticket */}
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <h3 className="text-sm font-bold text-[#edf5fc]">
                      Practice Paper Order
                    </h3>
                    <p className="mt-1 text-xs text-[#8ca2b7]">
                      Open a 10x simulated position using virtual coins.
                    </p>

                    <div className="mt-4 space-y-4">
                      <div className="rounded-xl border border-[#1e3144] bg-[#0a1622] p-3 text-xs">
                        <div className="flex justify-between text-[#8ca2b7]">
                          <span>Instrument</span>
                          <span className="font-bold text-[#edf5fc]">
                            {currentPairMeta.pair}
                          </span>
                        </div>
                        <div className="mt-1.5 flex justify-between text-[#8ca2b7]">
                          <span>Simulated Mark</span>
                          <span className="font-mono font-bold text-[#00d890] tabular-nums">
                            {currentPrice.toFixed(currentPairMeta.decimals)}
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
                          Stake (practice coins, min 10)
                        </label>
                        <input
                          type="number"
                          min={10}
                          step={10}
                          value={tradeStake}
                          onChange={(e) => setTradeStake(e.target.value)}
                          className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 font-mono text-sm text-[#edf5fc] focus:border-[#00d890] focus:outline-none tabular-nums"
                        />
                        <div className="mt-2 flex gap-2">
                          {[25, 50, 100, 250].map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setTradeStake(String(amt))}
                              className="flex-1 rounded-lg border border-[#263a4d] bg-[#132333] py-1 font-mono text-xs text-[#b7cadb] hover:border-[#00d890] hover:text-white"
                            >
                              {amt}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleOpenTrade("LONG")}
                          className="rounded-xl bg-[#00d890] py-3 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0] transition-colors disabled:opacity-50"
                        >
                          Buy / Long
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleOpenTrade("SHORT")}
                          className="rounded-xl bg-[#ff526b] py-3 text-xs font-extrabold text-white hover:bg-[#ff6b81] transition-colors disabled:opacity-50"
                        >
                          Sell / Short
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Practice Positions Table */}
                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                  <h3 className="mb-4 text-sm font-bold text-[#edf5fc]">
                    Practice Positions ({trades.filter((t) => t.status === "open").length} open)
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2.5 pr-4 font-semibold">Pair</th>
                          <th className="py-2.5 pr-4 font-semibold">Side</th>
                          <th className="py-2.5 pr-4 text-right font-semibold">Stake</th>
                          <th className="py-2.5 pr-4 text-right font-semibold">Entry</th>
                          <th className="py-2.5 pr-4 text-right font-semibold">Mark / Exit</th>
                          <th className="py-2.5 pr-4 text-right font-semibold">PnL (coins)</th>
                          <th className="py-2.5 pr-4 font-semibold">Status</th>
                          <th className="py-2.5 text-right font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {trades.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-[#7f98ad]">
                              No practice trades placed yet. Use the order ticket above to open a simulated position.
                            </td>
                          </tr>
                        ) : (
                          trades.map((tr) => {
                            const meta = MARKET_PAIRS.find((m) => m.pair === tr.pair);
                            const dec = meta?.decimals ?? 4;
                            const liveSeries = seriesByPair[tr.pair] || [];
                            const liveMark = liveSeries.length
                              ? liveSeries[liveSeries.length - 1].close
                              : tr.entry_price;
                            const mark = tr.status === "closed" ? Number(tr.exit_price || tr.entry_price) : liveMark;
                            const pct =
                              tr.direction === "LONG"
                                ? (mark - Number(tr.entry_price)) / Number(tr.entry_price)
                                : (Number(tr.entry_price) - mark) / Number(tr.entry_price);
                            const unrealized = Math.max(
                              -Number(tr.stake),
                              Number(tr.stake) * pct * 10
                            );
                            const pnl = tr.status === "closed" ? Number(tr.pnl || 0) : unrealized;

                            return (
                              <tr key={tr.id} className="hover:bg-[#132333]/60">
                                <td className="py-3 pr-4 font-bold text-[#edf5fc]">{tr.pair}</td>
                                <td
                                  className={`py-3 pr-4 font-mono font-bold ${
                                    tr.direction === "LONG" ? "text-[#00d890]" : "text-[#ff526b]"
                                  }`}
                                >
                                  {tr.direction}
                                </td>
                                <td className="py-3 pr-4 text-right font-mono tabular-nums">
                                  {fmtNum(tr.stake)}
                                </td>
                                <td className="py-3 pr-4 text-right font-mono tabular-nums">
                                  {Number(tr.entry_price).toFixed(dec)}
                                </td>
                                <td className="py-3 pr-4 text-right font-mono tabular-nums">
                                  {mark.toFixed(dec)}
                                </td>
                                <td
                                  className={`py-3 pr-4 text-right font-mono font-bold tabular-nums ${
                                    pnl >= 0 ? "text-[#00d890]" : "text-[#ff526b]"
                                  }`}
                                >
                                  {pnl >= 0 ? "+" : ""}
                                  {fmtNum(pnl)}
                                </td>
                                <td className="py-3 pr-4">
                                  <StatusLabel status={tr.status} />
                                </td>
                                <td className="py-3 text-right">
                                  {tr.status === "open" ? (
                                    <button
                                      type="button"
                                      disabled={busyAction}
                                      onClick={() => handleCloseTrade(tr)}
                                      className="rounded-lg border border-[#2d4862] bg-[#162739] px-3 py-1 text-xs font-semibold text-[#edf5fc] hover:border-[#00d890] hover:text-[#00d890]"
                                    >
                                      Close
                                    </button>
                                  ) : (
                                    <span className="text-[#6d879c]">Settled</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* ================= PACKAGES ================= */}
            {page === "packages" && (
              <div className="space-y-5">
                <div className="rounded-xl border border-[#ffc857]/25 bg-[#ffc857]/8 p-4 text-xs leading-relaxed text-[#ecd69d]">
                  Packages use virtual practice coins only. Projected daily rates illustrate simulated practice yields and have no monetary value.
                </div>

                {packages.length === 0 ? (
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-10 text-center text-sm text-[#8ca2b7]">
                    No active packages are scheduled right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {packages.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-col justify-between rounded-2xl border border-[#22364a] bg-[#0f1d2b] p-6 transition-colors hover:border-[#00d890]/45"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-[#8ca2b7]">
                            <span>{p.duration_days} days</span>
                            <span>Practice contract</span>
                          </div>
                          <h3 className="mt-2 text-lg font-extrabold text-[#edf5fc]">
                            {p.name}
                          </h3>
                          <p className="mt-4 font-mono text-2xl font-extrabold text-[#edf5fc] tabular-nums">
                            {fmtCoins(p.price)}
                          </p>
                          <p className="mt-1 font-mono text-xs font-semibold text-[#00d890] tabular-nums">
                            {p.daily_reward_rate}% daily · {p.total_projected_reward_rate}% total projection
                          </p>
                          {p.description && (
                            <p className="mt-4 border-t border-[#1d3042] pt-3 text-xs leading-relaxed text-[#9bb2c5]">
                              {p.description}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmPkg(p)}
                          className="mt-6 w-full rounded-xl bg-[#00d890] py-2.5 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0] transition-colors"
                        >
                          Activate with Practice Coins
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ================= WALLET ================= */}
            {page === "wallet" && (
              <div className="space-y-6">
                <div className="rounded-2xl border border-[#00d890]/30 bg-gradient-to-br from-[#084635] via-[#0d2732] to-[#12263b] p-7">
                  <p className="text-xs font-semibold text-[#a5e7cd]">Practice Coin Balance</p>
                  <p className="mt-2 font-mono text-4xl font-extrabold text-white tabular-nums">
                    {fmtCoins(balance)}
                  </p>
                  <p className="mt-2 text-xs text-[#b9dfd2]">
                    Virtual coins for strategy testing and package activation. No real-money value.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => goTo("packages")}
                      className="rounded-xl bg-[#00d890] px-5 py-2.5 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0]"
                    >
                      Activate a Package
                    </button>
                    <button
                      type="button"
                      onClick={() => goTo("transactions")}
                      className="rounded-xl border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-bold text-white hover:bg-white/15"
                    >
                      View Coin Ledger
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 text-xs leading-relaxed text-[#9cb3c6]">
                  Need more practice coins? Claim daily yields from your active packages under{" "}
                  <button
                    type="button"
                    onClick={() => goTo("orders")}
                    className="font-semibold text-[#00d890] hover:underline"
                  >
                    My Packages
                  </button>
                  , request eligible bonuses in{" "}
                  <button
                    type="button"
                    onClick={() => goTo("rewards")}
                    className="font-semibold text-[#00d890] hover:underline"
                  >
                    Rewards
                  </button>
                  , or contact support.
                </div>
              </div>
            )}

            {/* ================= TRANSACTIONS ================= */}
            {page === "transactions" && (
              <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#6d879c]" />
                    <input
                      type="search"
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                      placeholder="Search description or type..."
                      className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] py-2 pr-3 pl-9 text-xs text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-lg bg-[#091521] p-1 text-xs">
                      {[
                        { id: "all", label: "All" },
                        { id: "packages", label: "Packages" },
                        { id: "trades", label: "Trades" },
                        { id: "referrals", label: "Referrals" },
                        { id: "rewards", label: "Rewards" },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setTxFilter(f.id)}
                          className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                            txFilter === f.id
                              ? "bg-[#1a2d40] text-[#00d890]"
                              : "text-[#8ca2b7] hover:text-white"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={!filteredTx.length}
                      onClick={() =>
                        downloadCsv(
                          "trade-market-transactions.csv",
                          filteredTx.map((t) => ({
                            type: t.type,
                            description: t.description || "",
                            amount: t.amount,
                            status: t.status,
                            created_at: t.created_at,
                          }))
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#263a4d] bg-[#142435] px-3 py-1.5 text-xs font-semibold text-[#edf5fc] hover:bg-[#1c3248] disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export CSV
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                        <th className="py-2.5 pr-4 font-semibold">Type</th>
                        <th className="py-2.5 pr-4 font-semibold">Description</th>
                        <th className="py-2.5 pr-4 text-right font-semibold">Amount</th>
                        <th className="py-2.5 pr-4 font-semibold">Status</th>
                        <th className="py-2.5 font-semibold">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182838]">
                      {filteredTx.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[#7f98ad]">
                            No matching transactions.
                          </td>
                        </tr>
                      ) : (
                        filteredTx.map((t) => (
                          <tr key={t.id} className="hover:bg-[#132333]/60">
                            <td className="py-3 pr-4 capitalize text-[#edf5fc]">
                              {typeLabel(t.type)}
                            </td>
                            <td className="py-3 pr-4 text-[#9cb3c6]">
                              {t.description || "—"}
                            </td>
                            <td
                              className={`py-3 pr-4 text-right font-mono font-semibold tabular-nums ${
                                Number(t.amount) < 0 ? "text-[#ff526b]" : "text-[#00d890]"
                              }`}
                            >
                              {Number(t.amount) >= 0 ? "+" : ""}
                              {fmtCoins(t.amount)}
                            </td>
                            <td className="py-3 pr-4">
                              <StatusLabel status={t.status} />
                            </td>
                            <td className="py-3 font-mono text-[#8ca2b7] tabular-nums">
                              {fmtDate(t.created_at)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ================= MY PACKAGES ================= */}
            {page === "orders" && (
              <div className="space-y-4">
                {myPackages.length === 0 ? (
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-10 text-center">
                    <p className="text-sm text-[#8ca2b7]">
                      You have not activated any packages yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => goTo("packages")}
                      className="mt-4 rounded-xl bg-[#00d890] px-5 py-2.5 text-xs font-extrabold text-[#041810]"
                    >
                      Browse Packages
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {myPackages.map((up) => {
                      const startMs = new Date(up.starts_at || up.created_at).getTime();
                      const endMs = up.ends_at ? new Date(up.ends_at).getTime() : startMs + 86400000;
                      const pct = Math.min(
                        100,
                        Math.max(0, ((Date.now() - startMs) / Math.max(1, endMs - startMs)) * 100)
                      );
                      const dailyYield =
                        (Number(up.amount) *
                          Number(up.packages?.daily_reward_rate || 0)) /
                        100;

                      return (
                        <div
                          key={up.id}
                          className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5 space-y-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <h3 className="text-base font-bold text-[#edf5fc]">
                                {up.packages?.name || "Package"}
                              </h3>
                              <p className="mt-0.5 text-xs text-[#8ca2b7]">
                                Activated {fmtDate(up.starts_at || up.created_at)}
                              </p>
                            </div>
                            <StatusLabel status={up.status} />
                          </div>

                          <div className="grid grid-cols-3 gap-3 text-xs">
                            <div>
                              <p className="text-[#7f98ad]">Principal</p>
                              <p className="mt-1 font-mono font-bold text-[#edf5fc] tabular-nums">
                                {fmtNum(up.amount)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[#7f98ad]">Daily Yield</p>
                              <p className="mt-1 font-mono font-bold text-[#00d890] tabular-nums">
                                +{fmtNum(dailyYield)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[#7f98ad]">Claimed</p>
                              <p className="mt-1 font-mono font-bold text-[#edf5fc] tabular-nums">
                                {fmtNum(up.total_claimed || 0)}
                              </p>
                            </div>
                          </div>

                          <div>
                            <div className="mb-1 flex justify-between text-[11px] text-[#8ca2b7]">
                              <span>Contract progress</span>
                              <span className="font-mono tabular-nums">{pct.toFixed(0)}%</span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-[#192b3d]">
                              <div
                                className="h-full bg-[#00d890] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-1 text-xs">
                            <span className="text-[#7f98ad]">
                              Ends: {fmtDate(up.ends_at)}
                            </span>
                            {up.status === "active" && (
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => handleClaimYield(up.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#00d890] px-3.5 py-2 text-xs font-bold text-[#041810] hover:bg-[#19e6a0] disabled:opacity-50"
                              >
                                <Sparkles className="h-3.5 w-3.5" />
                                Claim Daily Yield
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ================= MY TEAM / REFERRALS ================= */}
            {page === "referrals" && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <p className="text-xs text-[#8ca2b7]">Total Team</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#edf5fc] tabular-nums">
                      {referralData?.totalTeam || 0}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <p className="text-xs text-[#8ca2b7]">Active Members</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#00d890] tabular-nums">
                      {referralData?.totalActive || 0}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <p className="text-xs text-[#8ca2b7]">Inactive Members</p>
                    <p className="mt-2 font-mono text-2xl font-bold text-[#ffc857] tabular-nums">
                      {referralData?.totalInactive || 0}
                    </p>
                  </div>
                </div>

                {/* Invite Code Card */}
                <div className="rounded-xl border border-dashed border-[#00d890]/45 bg-[#0c1c29] p-5">
                  <p className="text-xs font-semibold text-[#8ca2b7]">
                    Your Referral Code &amp; Invite Link
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-mono text-2xl font-extrabold text-[#edf5fc] tabular-nums">
                        {referralData?.referralCode || user.referral_code}
                      </p>
                      <p className="mt-1 truncate font-mono text-xs text-[#00d890]">
                        {referralData?.referralLink || ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={copyReferral}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#00d890] px-4 py-2.5 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0] whitespace-nowrap shrink-0"
                    >
                      {copiedRef ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      {copiedRef ? "Copied" : "Copy Invite Link"}
                    </button>
                  </div>
                </div>

                {/* Commission Rates */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {(["A", "B", "C"] as const).map((lvl, idx) => (
                    <div
                      key={lvl}
                      className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5"
                    >
                      <p className="text-xs text-[#8ca2b7]">Level {lvl} Commission</p>
                      <p className="mt-2 font-mono text-2xl font-bold text-[#00d890] tabular-nums">
                        {referralData?.rates?.[lvl] ?? [15, 2, 1][idx]}%
                      </p>
                      <p className="mt-1 text-xs text-[#7f98ad]">
                        {idx === 0
                          ? "Direct invites · first package"
                          : idx === 1
                            ? "Second level · first package"
                            : "Third level · first package"}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Team Roster by Level */}
                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-[#edf5fc]">Team Members</h3>
                    <div className="flex gap-1.5 rounded-lg bg-[#091521] p-1">
                      {(referralData?.levels || []).map((l) => (
                        <button
                          key={l.level}
                          type="button"
                          onClick={() => setRefLevel(l.level)}
                          className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                            refLevel === l.level
                              ? "bg-[#1a2d40] text-[#00d890]"
                              : "text-[#8ca2b7] hover:text-white"
                          }`}
                        >
                          Level {l.label} ({l.total})
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const lvl =
                      referralData?.levels.find((l) => l.level === refLevel) ||
                      referralData?.levels[0];
                    if (!lvl || lvl.members.length === 0) {
                      return (
                        <p className="py-8 text-center text-xs text-[#7f98ad]">
                          No members at this level yet.
                        </p>
                      );
                    }
                    return (
                      <div className="divide-y divide-[#182838]">
                        {lvl.members.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-4 py-3 text-xs"
                          >
                            <div>
                              <p className="font-bold text-[#edf5fc]">{m.name || "Member"}</p>
                              <p className="mt-0.5 font-mono text-[#7f98ad]">
                                {m.phone} · joined {fmtDate(m.created_at)}
                              </p>
                            </div>
                            <StatusLabel status={m.active ? "active" : "inactive"} />
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Commission History */}
                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                  <h3 className="mb-4 text-sm font-bold text-[#edf5fc]">
                    Commission History
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2.5 pr-4 font-semibold">Level</th>
                          <th className="py-2.5 pr-4 text-right font-semibold">Rate</th>
                          <th className="py-2.5 pr-4 text-right font-semibold">Earned</th>
                          <th className="py-2.5 font-semibold">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {!referralData?.commissions.length ? (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-[#7f98ad]">
                              No commissions earned yet.
                            </td>
                          </tr>
                        ) : (
                          referralData.commissions.map((c, idx) => (
                            <tr key={idx}>
                              <td className="py-3 pr-4 font-bold text-[#edf5fc]">
                                Level {"ABC"[Number(c.level) - 1] || c.level}
                              </td>
                              <td className="py-3 pr-4 text-right font-mono tabular-nums">
                                {c.rate}%
                              </td>
                              <td className="py-3 pr-4 text-right font-mono font-semibold text-[#00d890] tabular-nums">
                                +{fmtCoins(c.amount)}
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
                  <h3 className="mb-4 text-sm font-bold text-[#edf5fc]">
                    Available Reward Programs
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2.5 pr-4 font-semibold">Program</th>
                          <th className="py-2.5 pr-4 text-right font-semibold">Amount</th>
                          <th className="py-2.5 font-semibold">How it works</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {rewardConfigs.map((c) => (
                          <tr key={c.type}>
                            <td className="py-3 pr-4 font-bold capitalize text-[#edf5fc]">
                              {typeLabel(c.type)}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono font-bold text-[#00d890] tabular-nums">
                              {fmtCoins(c.amount)}
                            </td>
                            <td className="py-3 text-[#9cb3c6]">
                              {c.auto_approve
                                ? "Credited automatically"
                                : "Submit request for administrator approval"}
                              {c.details ? ` · ${c.details}` : ""}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                  <h3 className="mb-4 text-sm font-bold text-[#edf5fc]">Request a Reward</h3>
                  <form onSubmit={handleSubmitReward} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
                        Reward Category
                      </label>
                      <select
                        required
                        value={rewardType}
                        onChange={(e) => setRewardType(e.target.value)}
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2.5 text-xs text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
                      >
                        <option value="">Choose category</option>
                        <option value="team_reward">Team reward</option>
                        <option value="meeting_reward">Meeting reward</option>
                        <option value="salary">Salary</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
                        Details (optional)
                      </label>
                      <input
                        type="text"
                        value={rewardNote}
                        onChange={(e) => setRewardNote(e.target.value)}
                        placeholder="Add supporting details"
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3 py-2.5 text-xs text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="w-full rounded-xl bg-[#00d890] py-2.5 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0] disabled:opacity-50"
                      >
                        Submit Request
                      </button>
                    </div>
                  </form>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <h3 className="mb-4 text-sm font-bold text-[#edf5fc]">My Credited Rewards</h3>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3 text-right">Amount</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {myRewards.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="py-6 text-center text-[#7f98ad]">
                              No rewards credited yet.
                            </td>
                          </tr>
                        ) : (
                          myRewards.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2.5 pr-3 capitalize">{typeLabel(r.type)}</td>
                              <td className="py-2.5 pr-3 text-right font-mono text-[#00d890] tabular-nums">
                                +{fmtCoins(r.amount)}
                              </td>
                              <td className="py-2.5">
                                <StatusLabel status={r.status} />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                    <h3 className="mb-4 text-sm font-bold text-[#edf5fc]">My Reward Requests</h3>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1e3144] text-[#7f98ad]">
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">Details</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#182838]">
                        {myRewardRequests.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="py-6 text-center text-[#7f98ad]">
                              No requests submitted yet.
                            </td>
                          </tr>
                        ) : (
                          myRewardRequests.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2.5 pr-3 capitalize">{typeLabel(r.type)}</td>
                              <td className="py-2.5 pr-3 text-[#9cb3c6]">{r.note || "—"}</td>
                              <td className="py-2.5">
                                <StatusLabel status={r.status} />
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

            {/* ================= NOTIFICATIONS ================= */}
            {page === "notifications" && (
              <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#edf5fc]">
                    Account Alerts ({unreadCount} unread)
                  </h3>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkNotificationsRead}
                      className="rounded-lg border border-[#263a4d] bg-[#142435] px-3 py-1.5 text-xs font-semibold text-[#edf5fc] hover:bg-[#1c3248]"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#7f98ad]">
                    No notifications yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[#182838]">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className="flex flex-wrap items-start justify-between gap-3 py-3.5 text-xs"
                      >
                        <div>
                          <p className="font-bold text-[#edf5fc]">
                            {n.title}
                            {!n.is_read && (
                              <span className="ml-2 font-mono text-[11px] font-semibold text-[#00d890]">
                                · Unread
                              </span>
                            )}
                          </p>
                          <p className="mt-1 text-[#9cb3c6]">{n.message}</p>
                        </div>
                        <span className="font-mono text-[#7f98ad] tabular-nums">
                          {fmtDate(n.created_at)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ================= PROFILE & SECURITY ================= */}
            {page === "profile" && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-6 space-y-5">
                  <div className="flex items-center gap-4">
                    <div className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-[#00d890] to-[#1674ac] text-xl font-extrabold text-[#041810]">
                      {(user.name || "U").trim().charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="text-lg font-bold text-[#edf5fc]">{user.name}</h3>
                      <p className="font-mono text-xs text-[#8ca2b7]">{user.phone}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 border-t border-[#1e3144] pt-4 text-xs">
                    <div>
                      <p className="text-[#7f98ad]">Referral Code</p>
                      <p className="mt-1 font-mono font-bold text-[#00d890]">
                        {user.referral_code}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#7f98ad]">Account Status</p>
                      <p className="mt-1">
                        <StatusLabel status={user.status} />
                      </p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-[#7f98ad]">Joined</p>
                      <p className="mt-1 font-mono text-[#cbdbe8] tabular-nums">
                        {fmtDate(user.created_at)}
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleUpdateProfile} className="space-y-3 border-t border-[#1e3144] pt-4">
                    <label className="block text-xs font-medium text-[#8ca2b7]">
                      Update Display Name
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="flex-1 rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2 text-xs text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busyAction}
                        className="rounded-xl bg-[#00d890] px-4 py-2 text-xs font-extrabold text-[#041810] hover:bg-[#19e6a0] whitespace-nowrap shrink-0"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                </div>

                <div className="rounded-xl border border-[#1f3245] bg-[#0f1d2b] p-6">
                  <h3 className="text-sm font-bold text-[#edf5fc]">Change Password</h3>
                  <p className="mt-1 text-xs text-[#8ca2b7]">
                    Keep your practice account secure with a strong password (minimum 8 characters).
                  </p>
                  <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
                        Current Password
                      </label>
                      <input
                        type="password"
                        required
                        value={currPwd}
                        onChange={(e) => setCurrPwd(e.target.value)}
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-xs text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
                        New Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-xs text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busyAction}
                      className="rounded-xl border border-[#2d4862] bg-[#162739] px-5 py-2.5 text-xs font-bold text-[#edf5fc] hover:border-[#00d890] hover:text-[#00d890]"
                    >
                      Update Password
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Nav (Compact < 15% height) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-[#1c2e40] bg-[#0a1622]/95 px-2 backdrop-blur-md lg:hidden">
        {(
          [
            { id: "dashboard", label: "Home", icon: <LayoutDashboard className="h-4 w-4" /> },
            { id: "market", label: "Market", icon: <TrendingUp className="h-4 w-4" /> },
            { id: "packages", label: "Packages", icon: <Package className="h-4 w-4" /> },
            { id: "referrals", label: "Team", icon: <Users className="h-4 w-4" /> },
            { id: "wallet", label: "Wallet", icon: <Wallet className="h-4 w-4" /> },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => goTo(item.id)}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-semibold ${
              page === item.id ? "text-[#00d890]" : "text-[#8ca2b7]"
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Package Purchase Confirmation */}
      <ConfirmModal
        open={Boolean(confirmPkg)}
        title="Activate Practice Package"
        message={
          confirmPkg
            ? `Activate ${confirmPkg.name} for ${fmtCoins(confirmPkg.price)}?`
            : ""
        }
        confirmLabel="Activate Package"
        loading={busyAction}
        onCancel={() => setConfirmPkg(null)}
        onConfirm={handleConfirmPurchase}
      />
    </div>
  );
}
