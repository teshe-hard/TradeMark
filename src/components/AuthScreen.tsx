import React, { useState } from "react";
import { ArrowUpRight, Copy, Check, ShieldCheck, Database, KeyRound } from "lucide-react";
import { WaveCanvas } from "./MarketChart";
import { Modal } from "./UI";
import { apiRequest, handleLabelFromUrl, setMemoryToken } from "../lib/api";
import { PublicBootstrapState, User } from "../types";

interface AuthScreenProps {
  bootstrap: PublicBootstrapState;
  initialReferralCode?: string;
  onAuthenticated: (user: User, role: "user" | "admin", token: string) => void;
  onToast: (msg: string, type?: "success" | "error" | "info") => void;
  onRefreshBootstrap: () => void;
}

export function AuthScreen({
  bootstrap,
  initialReferralCode = "",
  onAuthenticated,
  onToast,
  onRefreshBootstrap,
}: AuthScreenProps) {
  const [tab, setTab] = useState<"login" | "register">(
    initialReferralCode ? "register" : "login"
  );
  const [authMsg, setAuthMsg] = useState<{ text: string; type: "error" | "success" } | null>(null);
  const [busy, setBusy] = useState(false);

  // Login fields
  const [loginPhone, setLoginPhone] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register fields
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");
  const [regReferral, setRegReferral] = useState(initialReferralCode);

  // Modals
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotName, setForgotName] = useState("");
  const [forgotPhone, setForgotPhone] = useState("");

  const [adminClaimOpen, setAdminClaimOpen] = useState(false);
  const [claimName, setClaimName] = useState("Administrator");
  const [claimPhone, setClaimPhone] = useState("");
  const [claimPassword, setClaimPassword] = useState("");

  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [sqlText, setSqlText] = useState("");
  const [copiedSql, setCopiedSql] = useState(false);

  const supportUrl = bootstrap.settings.support_telegram || "https://t.me/TE21HUSH";
  const channelUrl = bootstrap.settings.support_channel || "https://t.me/Lucky21_Wheel";
  const supportLabel = handleLabelFromUrl(supportUrl);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    setBusy(true);
    try {
      const res = await apiRequest<{
        token: string;
        role: "user" | "admin";
        user: User;
      }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ phone: loginPhone.trim(), password: loginPassword }),
      });
      setMemoryToken(res.token);
      setLoginPassword("");
      onAuthenticated(res.user, res.role === "admin" || res.user.role === "admin" ? "admin" : "user", res.token);
    } catch (err: any) {
      setAuthMsg({ text: err.message, type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg(null);
    if (regPassword !== regConfirm) {
      setAuthMsg({ text: "Passwords do not match.", type: "error" });
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: regName.trim(),
          phone: regPhone.trim(),
          password: regPassword,
          confirmPassword: regConfirm,
          referralCode: regReferral.trim(),
        }),
      });
      setRegName("");
      setRegPhone("");
      setRegPassword("");
      setRegConfirm("");
      setTab("login");
      setAuthMsg({
        text: `${res.message || "Account created."} Please sign in with your phone number and password.`,
        type: "success",
      });
    } catch (err: any) {
      setAuthMsg({ text: err.message, type: "error" });
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ name: forgotName.trim(), phone: forgotPhone.trim() }),
      });
      onToast(res.message || "Reset request submitted.", "success");
      setForgotName("");
      setForgotPhone("");
      setForgotOpen(false);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleAdminBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>("/api/admin/bootstrap", {
        method: "POST",
        body: JSON.stringify({
          name: claimName.trim(),
          phone: claimPhone.trim(),
          password: claimPassword,
        }),
      });
      setMemoryToken(res.token);
      setClaimPassword("");
      setAdminClaimOpen(false);
      onToast("Administrator account created and signed in.", "success");
      onAuthenticated(res.user, "admin", res.token);
    } catch (err: any) {
      onToast(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const openSchemaGuide = async () => {
    setSqlModalOpen(true);
    if (!sqlText) {
      try {
        const data = await apiRequest<{ sql: string }>("/api/setup/schema");
        setSqlText(data.sql || "");
      } catch {
        setSqlText("Could not load schema file.");
      }
    }
  };

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(sqlText);
      setCopiedSql(true);
      onToast("Supabase SQL schema copied to clipboard.", "success");
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      onToast("Copy failed — select and copy manually.", "error");
    }
  };

  const tickerPairs = [
    { pair: "EUR/USD", price: "1.0800", delta: "+0.12%", up: true },
    { pair: "GBP/USD", price: "1.2700", delta: "-0.08%", up: false },
    { pair: "USD/JPY", price: "150.00", delta: "+0.21%", up: true },
    { pair: "GOLD/USD", price: "2,650.00", delta: "+0.35%", up: true },
    { pair: "BTC/USD", price: "64,200", delta: "-0.40%", up: false },
    { pair: "OIL/USD", price: "78.40", delta: "+0.18%", up: true },
  ];

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#07111b] px-4 pb-10 pt-16">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 15% 20%, rgba(0,216,144,.14), transparent 42%), radial-gradient(ellipse at 90% 80%, rgba(57,155,255,.14), transparent 42%)",
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "linear-gradient(rgba(38,58,77,.28) 1px, transparent 1px), linear-gradient(90deg, rgba(38,58,77,.28) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
        }}
      />
      <WaveCanvas active />

      {/* Top Market Ticker */}
      <div
        className="absolute inset-x-0 top-0 z-10 flex h-9 items-center overflow-hidden border-b border-[#1d2e3f] bg-[#07111b]/85 backdrop-blur-xs"
        aria-hidden="true"
      >
        <div className="ticker-animate gap-10 px-6 font-mono text-xs tabular-nums text-[#8ca2b7]">
          {[...tickerPairs, ...tickerPairs, ...tickerPairs].map((t, idx) => (
            <span key={idx} className="flex items-center gap-2 whitespace-nowrap">
              <strong className="font-semibold text-[#edf5fc]">{t.pair}</strong>
              <span>{t.price}</span>
              <span className={t.up ? "text-[#00d890]" : "text-[#ff526b]"}>
                {t.delta}
              </span>
            </span>
          ))}
        </div>
      </div>

      {/* Supabase Setup Notice if Secrets or Schema Missing */}
      {(!bootstrap.configured || !bootstrap.schemaReady) && (
        <div className="relative z-10 mb-5 w-full max-w-md rounded-xl border border-[#ffc857]/35 bg-[#101c29]/95 p-4 text-xs leading-relaxed text-[#f2dba0] shadow-xl">
          <div className="flex items-start gap-3">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#ffc857]" />
            <div className="flex-1">
              <p className="font-semibold text-[#ffe8ad]">
                {!bootstrap.configured
                  ? "Supabase environment variables needed"
                  : "Supabase tables not initialized yet"}
              </p>
              <p className="mt-1 text-[#d5c393]">
                {!bootstrap.configured
                  ? "Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in AI Studio Secrets, then run the SQL schema in your Supabase SQL Editor."
                  : "Connected to Supabase, but the application tables were not found. Run the SQL schema in your Supabase SQL Editor."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={openSchemaGuide}
                  className="rounded-lg border border-[#ffc857]/40 bg-[#ffc857]/15 px-3 py-1.5 font-semibold text-[#ffe8ad] hover:bg-[#ffc857]/25 transition-colors"
                >
                  View Supabase SQL Schema
                </button>
                <button
                  type="button"
                  onClick={onRefreshBootstrap}
                  className="rounded-lg border border-[#263a4d] bg-[#162637] px-3 py-1.5 font-semibold text-[#edf5fc] hover:bg-[#1e3247] transition-colors"
                >
                  Re-check Connection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Auth Card */}
      <div className="relative z-10 w-full max-w-md rounded-2xl border border-[#00d890]/25 bg-[#101c29]/95 p-7 shadow-2xl backdrop-blur-md">
        <div className="mb-6 text-center">
          <div className="inline-flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-[#edf5fc]">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#00d890] to-[#087caa] text-[#04131b]">
              <ArrowUpRight className="h-5 w-5 stroke-[2.5]" />
            </span>
            <span>
              Trade <span className="text-[#00d890]">Market</span>
            </span>
          </div>
          <p className="mt-2 text-xs text-[#8ca2b7]">
            Practice trading with virtual coins · Supabase backend
          </p>
        </div>

        {/* Segmented Auth Tabs */}
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-[#091521] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("login");
              setAuthMsg(null);
            }}
            className={`rounded-lg py-2.5 text-xs font-bold transition-colors ${
              tab === "login"
                ? "bg-[#1a2d40] text-[#00d890]"
                : "text-[#8ca2b7] hover:text-[#edf5fc]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("register");
              setAuthMsg(null);
            }}
            className={`rounded-lg py-2.5 text-xs font-bold transition-colors ${
              tab === "register"
                ? "bg-[#1a2d40] text-[#00d890]"
                : "text-[#8ca2b7] hover:text-[#edf5fc]"
            }`}
          >
            Create Account
          </button>
        </div>

        {authMsg && (
          <div
            className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
              authMsg.type === "error"
                ? "border-[#ff526b]/35 bg-[#ff526b]/10 text-[#ffb8c3]"
                : "border-[#00d890]/35 bg-[#00d890]/10 text-[#b7fae1]"
            }`}
          >
            {authMsg.text}
          </div>
        )}

        {tab === "login" ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
                Phone number
              </label>
              <input
                type="tel"
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
                placeholder="Enter your phone number"
                autoComplete="tel"
                required
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] placeholder:text-[#556d82] focus:border-[#00d890] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
                Password
              </label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] placeholder:text-[#556d82] focus:border-[#00d890] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#00d890] py-3 text-xs font-extrabold uppercase tracking-wide text-[#041810] hover:bg-[#19e6a0] transition-colors disabled:opacity-50"
            >
              {busy ? "Signing in..." : "Sign In to Account"}
            </button>
            <div className="flex items-center justify-between pt-1 text-xs">
              {bootstrap.needsAdminBootstrap ? (
                <button
                  type="button"
                  onClick={() => setAdminClaimOpen(true)}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#ffc857] hover:underline"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Claim First Admin Account
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="font-semibold text-[#00d890] hover:underline"
              >
                Forgot Password?
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8ca2b7]">
                Full name
              </label>
              <input
                type="text"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Enter your full name"
                autoComplete="name"
                required
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] placeholder:text-[#556d82] focus:border-[#00d890] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8ca2b7]">
                Phone number
              </label>
              <input
                type="tel"
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="Enter your phone number"
                autoComplete="tel"
                required
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] placeholder:text-[#556d82] focus:border-[#00d890] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#8ca2b7]">
                  Password
                </label>
                <input
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Min 8 chars"
                  minLength={8}
                  autoComplete="new-password"
                  required
                  className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] placeholder:text-[#556d82] focus:border-[#00d890] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#8ca2b7]">
                  Confirm password
                </label>
                <input
                  type="password"
                  value={regConfirm}
                  onChange={(e) => setRegConfirm(e.target.value)}
                  placeholder="Repeat password"
                  minLength={8}
                  autoComplete="new-password"
                  required
                  className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] placeholder:text-[#556d82] focus:border-[#00d890] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#8ca2b7]">
                Referral code (optional)
              </label>
              <input
                type="text"
                value={regReferral}
                onChange={(e) => setRegReferral(e.target.value.toUpperCase())}
                placeholder="Enter referral code"
                className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 font-mono text-sm text-[#edf5fc] placeholder:font-sans placeholder:text-[#556d82] focus:border-[#00d890] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#00d890] py-3 text-xs font-extrabold uppercase tracking-wide text-[#041810] hover:bg-[#19e6a0] transition-colors disabled:opacity-50"
            >
              {busy ? "Creating account..." : "Create Practice Account"}
            </button>
          </form>
        )}

        {/* Community & Customer Service */}
        <div className="mt-5 rounded-xl border border-dashed border-[#00d890]/35 bg-[#00d890]/5 p-3.5 text-center text-xs leading-relaxed text-[#a8f5d5]">
          <p>{bootstrap.settings.join_recommendation}</p>
          <div className="mt-2 flex items-center justify-center gap-3 text-xs">
            <a
              href={supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#00d890] hover:underline"
            >
              Support: {supportLabel}
            </a>
            <span className="text-[#5e7d94]" aria-hidden="true">
              ·
            </span>
            <a
              href={channelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#00d890] hover:underline"
            >
              Telegram Channel
            </a>
          </div>
        </div>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-[#7c94a8]">
          Practice coins have no cash value.{" "}
          {bootstrap.configured && bootstrap.schemaReady && (
            <button
              type="button"
              onClick={openSchemaGuide}
              className="text-[#8ca2b7] underline hover:text-white"
            >
              View SQL Schema
            </button>
          )}
        </p>
      </div>

      {/* Forgot Password Modal */}
      <Modal
        open={forgotOpen}
        title="Reset Password Request"
        onClose={() => setForgotOpen(false)}
      >
        <p className="mb-4 text-xs leading-relaxed text-[#8ca2b7]">
          Enter your full name and registered phone number. An administrator will review your request and assign a new password.
        </p>
        <form onSubmit={handleForgotSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
              Full Name
            </label>
            <input
              type="text"
              required
              value={forgotName}
              onChange={(e) => setForgotName(e.target.value)}
              placeholder="Enter your full name"
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
              Phone Number
            </label>
            <input
              type="tel"
              required
              value={forgotPhone}
              onChange={(e) => setForgotPhone(e.target.value)}
              placeholder="Enter your phone number"
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#00d890] py-2.5 text-xs font-bold text-[#041810] hover:bg-[#19e6a0] transition-colors disabled:opacity-50"
          >
            {busy ? "Submitting..." : "Submit Request"}
          </button>
        </form>
      </Modal>

      {/* First-Run Admin Claim Modal */}
      <Modal
        open={adminClaimOpen}
        title="Claim First Administrator Account"
        onClose={() => setAdminClaimOpen(false)}
      >
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#ffc857]/30 bg-[#ffc857]/10 p-3 text-xs text-[#f2dba0]">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#ffc857]" />
          <p>
            No administrator exists in Supabase yet. Create the primary administrator account now—this one-time setup locks automatically afterward.
          </p>
        </div>
        <form onSubmit={handleAdminBootstrap} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
              Administrator Name
            </label>
            <input
              type="text"
              required
              value={claimName}
              onChange={(e) => setClaimName(e.target.value)}
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
              Phone Number
            </label>
            <input
              type="tel"
              required
              value={claimPhone}
              onChange={(e) => setClaimPhone(e.target.value)}
              placeholder="e.g. +251900000000"
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#8ca2b7]">
              Password (minimum 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={claimPassword}
              onChange={(e) => setClaimPassword(e.target.value)}
              className="w-full rounded-xl border border-[#263a4d] bg-[#0a1723] px-3.5 py-2.5 text-sm text-[#edf5fc] focus:border-[#00d890] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#00d890] py-2.5 text-xs font-bold text-[#041810] hover:bg-[#19e6a0] transition-colors disabled:opacity-50"
          >
            {busy ? "Creating Admin..." : "Create Administrator Account"}
          </button>
        </form>
      </Modal>

      {/* Supabase SQL Schema Guide Modal */}
      <Modal
        open={sqlModalOpen}
        title="Supabase Database Schema"
        onClose={() => setSqlModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <p className="mb-3 text-xs leading-relaxed text-[#9bb1c4]">
          1. In AI Studio Secrets, add <code className="font-mono text-[#00d890]">SUPABASE_URL</code> and{" "}
          <code className="font-mono text-[#00d890]">SUPABASE_SERVICE_ROLE_KEY</code>.<br />
          2. Open your Supabase Dashboard → SQL Editor, paste the script below, and click Run.
        </p>
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={copySql}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#00d890] px-3 py-1.5 text-xs font-bold text-[#041810] hover:bg-[#19e6a0]"
          >
            {copiedSql ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedSql ? "Copied" : "Copy SQL Schema"}
          </button>
        </div>
        <pre className="max-h-80 overflow-auto rounded-xl border border-[#263a4d] bg-[#060e16] p-4 font-mono text-[11px] leading-relaxed text-[#b7d1e6]">
          {sqlText || "Loading schema..."}
        </pre>
      </Modal>
    </div>
  );
}
