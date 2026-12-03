import "dotenv/config";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import net from "net";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

if (typeof net.setDefaultAutoSelectFamilyAttemptTimeout === "function") {
  net.setDefaultAutoSelectFamilyAttemptTimeout(2000);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MIN_PACKAGE_AMOUNT = 1;
const DEFAULT_STARTING_COINS = 1000;
const DEFAULT_REFERRAL_RATES = { A: 15, B: 2, C: 1 };
const REWARD_TYPES = [
  "team_reward",
  "new_member_reward",
  "upgrade_reward",
  "meeting_reward",
  "salary",
] as const;

const EDITABLE_SETTINGS = [
  "support_telegram",
  "support_channel",
  "join_recommendation",
  "coin_rate",
  "starting_coins",
  "referral_rates",
];

const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();
const SUPABASE_SERVICE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  ""
).trim();

const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32
    ? process.env.JWT_SECRET
    : crypto.randomBytes(32).toString("hex");

const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || "").trim();
const ADMIN_PASSWORD_HASH = (process.env.ADMIN_PASSWORD_HASH || "").trim();

const supabase: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_SERVICE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

interface SafeUser {
  id: string;
  name: string;
  phone: string;
  role: string;
  status: string;
  referral_code: string;
  created_at: string;
}

interface AuthedRequest extends Request {
  user?: SafeUser;
  admin?: { role: string; sub?: string | null; phone?: string | null };
}

class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function success(
  res: Response,
  data: Record<string, unknown> = {},
  message = "Success",
  status = 200
) {
  return res.status(status).json({ success: true, message, ...data });
}

function failure(res: Response, message = "Request failed", status = 400) {
  return res.status(status).json({ success: false, message });
}

function cleanText(value: unknown, maxLength = 200): string {
  if (value === undefined || value === null) return "";
  return String(value).trim().slice(0, maxLength);
}

function normalizePhone(value: unknown): string {
  return cleanText(value, 30).replace(/[\s()-]/g, "");
}

function validPhone(phone: string): boolean {
  return /^\+?[0-9]{9,15}$/.test(phone);
}

function validAmount(value: unknown): boolean {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0;
}

function money(value: unknown): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeReferralCode(): string {
  return crypto.randomBytes(5).toString("hex").toUpperCase();
}

function getBearerToken(req: Request): string | null {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return null;
  return header.slice(7).trim();
}

function createUserToken(user: { id: string; phone: string }): string {
  return jwt.sign({ sub: user.id, role: "user", phone: user.phone }, JWT_SECRET, {
    expiresIn: "7d",
  });
}

function createAdminToken(user: { id?: string; phone?: string } | null = null): string {
  return jwt.sign(
    { role: "admin", sub: user?.id || null, phone: user?.phone || null },
    JWT_SECRET,
    { expiresIn: "8h" }
  );
}

function safeUser(user: any): SafeUser {
  return {
    id: user.id,
    name: user.name || "",
    phone: user.phone,
    role: user.role || "user",
    status: user.status || "active",
    referral_code: user.referral_code || "",
    created_at: user.created_at,
  };
}

function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function storedPassword(user: any): string {
  return user?.password_hash || user?.password || "";
}

async function checkPassword(user: any, plain: string): Promise<boolean> {
  const stored = storedPassword(user);
  if (!stored) return false;

  if (/^\$2[aby]\$/.test(stored)) {
    return bcrypt.compare(plain, stored);
  }

  const a = Buffer.from(stored);
  const b = Buffer.from(String(plain));
  const same = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (same && supabase) {
    const hash = await bcrypt.hash(plain, 12);
    await supabase
      .from("users")
      .update({ password_hash: hash, password: hash, updated_at: nowIso() })
      .eq("id", user.id);
  }
  return same;
}

function isBlockedStatus(status: unknown): boolean {
  return ["banned", "suspended", "disabled"].includes(
    String(status || "").toLowerCase()
  );
}

function requireDb(): SupabaseClient {
  if (!supabase) {
    throw new AppError(
      "Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Secrets.",
      503
    );
  }
  return supabase;
}

function handleDatabaseError(
  res: Response,
  error: any,
  fallback = "Database operation failed"
) {
  console.error("Supabase error:", error?.message || error);
  if (error instanceof AppError) return failure(res, error.message, error.status);
  if (error?.code === "23505")
    return failure(res, "This record already exists.", 409);
  if (error?.code === "23503")
    return failure(res, "Related record was not found.", 400);
  if (error?.code === "42P01")
    return failure(
      res,
      "Database tables are missing. Run supabase/schema.sql in your Supabase SQL Editor.",
      503
    );
  return failure(res, error?.message || fallback, 500);
}

function sendError(res: Response, error: any, fallback = "Something went wrong.") {
  if (error instanceof AppError) return failure(res, error.message, error.status);
  if (error?.code) return handleDatabaseError(res, error, fallback);
  console.error(fallback, error);
  return failure(res, fallback, 500);
}

async function logAudit(action: string, details: Record<string, unknown> = {}) {
  if (!supabase) return;
  try {
    await supabase
      .from("admin_logs")
      .insert({ action, details, created_at: nowIso() });
  } catch (error: any) {
    console.error("Audit log error:", error.message);
  }
}

async function notifyUser(userId: string, title: string, message: string) {
  if (!supabase) return;
  try {
    await supabase.from("user_notifications").insert({
      user_id: userId,
      title,
      message,
      is_read: false,
      created_at: nowIso(),
    });
  } catch (error: any) {
    console.error("User notification error:", error.message);
  }
}

async function notifyAdmins(
  title: string,
  message: string,
  relatedId: string | null = null
) {
  if (!supabase) return;
  try {
    await supabase.from("admin_notifications").insert({
      title,
      message,
      related_id: relatedId,
      is_read: false,
      created_at: nowIso(),
    });
  } catch (error: any) {
    console.error("Admin notification error:", error.message);
  }
}

async function getSetting(key: string, fallback: any = null) {
  const db = requireDb();
  const { data, error } = await db
    .from("platform_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  if (error) {
    if (error.code === "42P01") return fallback;
    throw error;
  }
  return data && data.value !== null && data.value !== undefined
    ? data.value
    : fallback;
}

async function getReferralRates() {
  const stored = await getSetting("referral_rates", null);
  const rates = {
    ...DEFAULT_REFERRAL_RATES,
    ...(stored && typeof stored === "object" ? stored : {}),
  };
  return { A: Number(rates.A), B: Number(rates.B), C: Number(rates.C) };
}

async function adjustWallet(
  userId: string,
  delta: number,
  type: string,
  description = ""
): Promise<number> {
  const db = requireDb();
  delta = money(delta);
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: wallet, error } = await db
      .from("wallets")
      .select("balance")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!wallet) throw new AppError("Wallet not found.", 404);

    const current = money(wallet.balance || 0);
    const next = money(current + delta);
    if (next < 0) throw new AppError("Not enough practice coins.", 400);

    const { data: updated, error: updateError } = await db
      .from("wallets")
      .update({ balance: next, updated_at: nowIso() })
      .eq("user_id", userId)
      .eq("balance", wallet.balance)
      .select("balance")
      .maybeSingle();
    if (updateError) throw updateError;

    if (updated) {
      const { error: txError } = await db.from("transactions").insert({
        user_id: userId,
        type,
        amount: delta,
        status: "completed",
        description,
        created_at: nowIso(),
      });
      if (txError) console.error("Transaction log error:", txError.message);
      return next;
    }
  }
  throw new AppError("Wallet is busy. Please try again.", 409);
}

async function grantAutomaticReward(
  userId: string,
  type: string,
  note = ""
): Promise<any> {
  const db = requireDb();
  const { data: config, error: configError } = await db
    .from("reward_configs")
    .select("*")
    .eq("type", type)
    .eq("active", true)
    .eq("auto_approve", true)
    .maybeSingle();
  if (configError) throw configError;
  if (!config) return null;

  const amount = money(config.amount || 0);
  const { data: reward, error } = await db
    .from("user_rewards")
    .insert({
      user_id: userId,
      type,
      amount,
      status: "approved",
      note,
      created_at: nowIso(),
    })
    .select("*")
    .single();
  if (error) throw error;

  if (amount > 0) {
    await adjustWallet(
      userId,
      amount,
      "reward",
      `${type.replaceAll("_", " ")} reward`
    );
  }
  await notifyUser(
    userId,
    "Reward credited",
    `Your ${type.replaceAll("_", " ")} reward of ${amount} coins was credited.`
  );
  await notifyAdmins(
    "Automatic reward credited",
    `${type.replaceAll("_", " ")} reward of ${amount} coins credited to user ${userId}.`,
    userId
  );
  return reward;
}

// ------------------------------------------------------------
// EXPRESS APP & SECURITY MIDDLEWARE
// ------------------------------------------------------------

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const requestCounts = new Map<string, { startedAt: number; count: number }>();
app.use("/api", (req, res, next) => {
  const key = req.ip || "unknown";
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 240;
  let record = requestCounts.get(key);
  if (!record || now - record.startedAt > windowMs) {
    record = { startedAt: now, count: 0 };
  }
  record.count += 1;
  requestCounts.set(key, record);
  if (record.count > maxRequests) {
    return failure(res, "Too many requests. Please try again shortly.", 429);
  }
  next();
});

const loginAttempts = new Map<string, { startedAt: number; count: number }>();
function loginLimiter(req: Request, res: Response, next: NextFunction) {
  const key =
    (req.ip || "unknown") +
    ":" +
    normalizePhone(req.body?.phone || req.body?.username || "");
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (rec && now - rec.startedAt < 15 * 60 * 1000 && rec.count >= 10) {
    return failure(res, "Too many login attempts. Try again in 15 minutes.", 429);
  }
  res.on("finish", () => {
    if (res.statusCode === 401) {
      const r = loginAttempts.get(key);
      if (!r || now - r.startedAt >= 15 * 60 * 1000) {
        loginAttempts.set(key, { startedAt: now, count: 1 });
      } else {
        r.count += 1;
      }
    } else if (res.statusCode < 400) {
      loginAttempts.delete(key);
    }
  });
  next();
}

async function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const db = requireDb();
    const token = getBearerToken(req);
    if (!token) return failure(res, "Please log in to continue.", 401);

    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (decoded.role !== "user" || !decoded.sub) {
      return failure(res, "Invalid user session.", 401);
    }

    const { data: user, error } = await db
      .from("users")
      .select("id, name, phone, referral_code, role, status, created_at")
      .eq("id", decoded.sub)
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);

    if (!user || user.role === "admin") {
      return failure(res, "User account was not found.", 401);
    }
    if (isBlockedStatus(user.status)) {
      return failure(res, "This account is currently unavailable.", 403);
    }
    req.user = user;
    next();
  } catch (err: any) {
    if (err instanceof AppError) return failure(res, err.message, err.status);
    return failure(res, "Your session has expired. Please log in again.", 401);
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    requireDb();
    const token = getBearerToken(req);
    if (!token) return failure(res, "Admin authentication required.", 401);
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (decoded.role !== "admin") return failure(res, "Admin access denied.", 403);
    req.admin = decoded;
    next();
  } catch (err: any) {
    if (err instanceof AppError) return failure(res, err.message, err.status);
    return failure(res, "Invalid or expired admin session.", 401);
  }
}

// ------------------------------------------------------------
// HEALTH & SUPABASE SETUP DIAGNOSTICS
// ------------------------------------------------------------

async function checkNeedsAdminBootstrap(): Promise<boolean> {
  if (!supabase || ADMIN_PASSWORD_HASH) return false;
  const { count, error } = await supabase
    .from("users")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin");
  if (error) return false;
  return (count || 0) === 0;
}

app.get("/api/health", async (_req, res) => {
  if (!supabase) {
    return success(
      res,
      {
        server: "Trade Market",
        database: "needs_configuration",
        configured: false,
        schemaReady: false,
        mode: "PRACTICE COINS (no real money)",
        time: nowIso(),
      },
      "Server is running. Configure Supabase secrets to connect database."
    );
  }
  try {
    const { error } = await supabase.from("users").select("id").limit(1);
    if (error) {
      return success(res, {
        server: "Trade Market",
        database: error.code === "42P01" ? "schema_missing" : "error",
        configured: true,
        schemaReady: false,
        errorDetail: error.message,
        time: nowIso(),
      });
    }
    return success(
      res,
      {
        server: "Trade Market",
        database: "connected",
        configured: true,
        schemaReady: true,
        mode: "PRACTICE COINS (no real money)",
        time: nowIso(),
      },
      "Trade Market server is running."
    );
  } catch (error: any) {
    return res.status(503).json({
      success: false,
      server: "Trade Market",
      database: "disconnected",
      configured: true,
      schemaReady: false,
      message: error?.message || "Database connection failed.",
    });
  }
});

app.get("/api/setup/schema", (_req, res) => {
  try {
    const schemaPath = path.join(__dirname, "supabase", "schema.sql");
    const sql = fs.existsSync(schemaPath)
      ? fs.readFileSync(schemaPath, "utf8")
      : "";
    return success(res, { sql });
  } catch (error) {
    return sendError(res, error, "Could not read SQL schema.");
  }
});

// ------------------------------------------------------------
// PUBLIC SETTINGS & FIRST-RUN ADMIN BOOTSTRAP
// ------------------------------------------------------------

app.get("/api/public-settings", async (_req, res) => {
  const defaults = {
    support_telegram: "https://t.me/TE21HUSH",
    support_telegram_label: "@TE21HUSH",
    support_channel: "https://t.me/Lucky21_Wheel",
    join_recommendation:
      "Welcome! Join our Telegram channel and message customer service @TE21HUSH for help getting started.",
    coin_rate: "",
  };

  if (!supabase) {
    return success(res, {
      settings: defaults,
      configured: false,
      schemaReady: false,
      needsAdminBootstrap: false,
    });
  }

  try {
    const { data, error } = await supabase
      .from("platform_settings")
      .select("key, value")
      .in("key", [
        "support_telegram",
        "support_channel",
        "join_recommendation",
        "coin_rate",
      ]);

    if (error) {
      return success(res, {
        settings: defaults,
        configured: true,
        schemaReady: error.code !== "42P01",
        needsAdminBootstrap: false,
      });
    }

    const settings = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
    const tg = isSafeHttpUrl(String(settings.support_telegram || ""))
      ? String(settings.support_telegram)
      : defaults.support_telegram;
    const ch = isSafeHttpUrl(String(settings.support_channel || ""))
      ? String(settings.support_channel)
      : defaults.support_channel;

    const needsAdminBootstrap = await checkNeedsAdminBootstrap();

    return success(res, {
      settings: {
        support_telegram: tg,
        support_telegram_label: defaults.support_telegram_label,
        support_channel: ch,
        join_recommendation:
          settings.join_recommendation || defaults.join_recommendation,
        coin_rate: settings.coin_rate || "",
      },
      configured: true,
      schemaReady: true,
      needsAdminBootstrap,
    });
  } catch (error) {
    return sendError(res, error, "Could not load settings.");
  }
});

// One-time atomic first-run admin setup when no admin exists yet
app.post("/api/admin/bootstrap", async (req, res) => {
  try {
    const db = requireDb();
    if (ADMIN_PASSWORD_HASH) {
      return failure(res, "Admin bootstrap is locked by environment settings.", 403);
    }
    const { count, error: countErr } = await db
      .from("users")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin");
    if (countErr) return handleDatabaseError(res, countErr);
    if ((count || 0) > 0) {
      return failure(res, "An administrator account already exists.", 403);
    }

    const name = cleanText(req.body.name || "Administrator", 100);
    const phone = normalizePhone(req.body.phone);
    const password = String(req.body.password || "");
    if (!name) return failure(res, "Enter administrator name.");
    if (!validPhone(phone)) return failure(res, "Enter a valid phone number.");
    if (password.length < 8)
      return failure(res, "Password must contain at least 8 characters.");

    const { data: existing } = await db
      .from("users")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (existing) {
      return failure(res, "This phone number is already registered.", 409);
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const referralCode = makeReferralCode();

    const { data: adminUser, error: insertError } = await db
      .from("users")
      .insert({
        name,
        phone,
        password_hash: passwordHash,
        password: passwordHash,
        referral_code: referralCode,
        role: "admin",
        status: "active",
        created_at: nowIso(),
      })
      .select("id, name, phone, role, status, referral_code, created_at")
      .single();
    if (insertError) return handleDatabaseError(res, insertError);

    await db
      .from("wallets")
      .insert({ user_id: adminUser.id, balance: 0, created_at: nowIso() });

    await logAudit("ADMIN_BOOTSTRAPPED", { user_id: adminUser.id });

    return success(
      res,
      {
        token: createAdminToken(adminUser),
        role: "admin",
        user: safeUser(adminUser),
      },
      "Administrator account claimed.",
      201
    );
  } catch (error) {
    return sendError(res, error, "Could not claim administrator account.");
  }
});

// ------------------------------------------------------------
// AUTHENTICATION: REGISTER, LOGIN, ME, FORGOT PASSWORD
// ------------------------------------------------------------

app.post("/api/auth/register", async (req, res) => {
  try {
    const db = requireDb();
    const name = cleanText(req.body.name, 100);
    const phone = normalizePhone(req.body.phone);
    const password = String(req.body.password || "");
    const confirmPassword = String(
      req.body.confirmPassword || req.body.confirm_password || ""
    );
    const referralInput = cleanText(
      req.body.referralCode || req.body.referral_code,
      30
    ).toUpperCase();

    if (!name) return failure(res, "Please enter your full name.");
    if (!validPhone(phone)) return failure(res, "Enter a valid phone number.");
    if (password.length < 8)
      return failure(res, "Password must contain at least 8 characters.");
    if (confirmPassword && password !== confirmPassword)
      return failure(res, "Passwords do not match.");

    const { data: existingUser, error: existingError } = await db
      .from("users")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (existingError) return handleDatabaseError(res, existingError);
    if (existingUser)
      return failure(res, "An account with this phone number already exists.", 409);

    let referredBy: string | null = null;
    if (referralInput) {
      const { data: referrer, error: referralError } = await db
        .from("users")
        .select("id")
        .eq("referral_code", referralInput)
        .maybeSingle();
      if (referralError) return handleDatabaseError(res, referralError);
      if (!referrer) return failure(res, "The referral code is not valid.");
      referredBy = referrer.id;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    let referralCode = makeReferralCode();
    for (let attempts = 0; attempts < 5; attempts++) {
      const { data: codeOwner, error: codeError } = await db
        .from("users")
        .select("id")
        .eq("referral_code", referralCode)
        .maybeSingle();
      if (codeError) return handleDatabaseError(res, codeError);
      if (!codeOwner) break;
      referralCode = makeReferralCode();
    }

    const { data: user, error: insertError } = await db
      .from("users")
      .insert({
        name,
        phone,
        password_hash: passwordHash,
        password: passwordHash,
        referral_code: referralCode,
        referred_by: referredBy,
        role: "user",
        status: "active",
        created_at: nowIso(),
      })
      .select("id, name, phone, role, status, referral_code, created_at")
      .single();
    if (insertError) return handleDatabaseError(res, insertError);

    const startingCoins = money(
      Number(await getSetting("starting_coins", DEFAULT_STARTING_COINS)) || 0
    );
    const { error: walletError } = await db
      .from("wallets")
      .insert({ user_id: user.id, balance: 0, created_at: nowIso() });
    if (walletError) {
      console.error("Wallet creation failed:", walletError.message);
      return failure(
        res,
        "Account created, but wallet setup failed. Contact support.",
        500
      );
    }

    if (startingCoins > 0) {
      try {
        await adjustWallet(
          user.id,
          startingCoins,
          "starting_coins",
          "Practice starting coins"
        );
      } catch (e: any) {
        console.error("Starting coins failed:", e.message);
      }
    }

    try {
      await grantAutomaticReward(
        user.id,
        "new_member_reward",
        "Automatic new member reward"
      );
    } catch (rewardError: any) {
      console.error("Automatic new member reward failed:", rewardError.message);
    }

    await notifyAdmins(
      "New member registered",
      `${name} (${phone}) joined the platform.`,
      user.id
    );
    if (referredBy) {
      await notifyUser(
        referredBy,
        "New team member",
        `${name} joined your team with your referral code.`
      );
    }
    await logAudit("USER_REGISTERED", {
      user_id: user.id,
      referred_by: referredBy,
    });

    return success(
      res,
      {
        token: createUserToken(user),
        role: "user",
        user: safeUser(user),
      },
      "Your account has been created.",
      201
    );
  } catch (error) {
    return sendError(res, error, "Registration failed. Please try again.");
  }
});

app.post("/api/auth/login", loginLimiter, async (req, res) => {
  try {
    const db = requireDb();
    const phone = normalizePhone(req.body.phone);
    const password = String(req.body.password || "");
    if (!validPhone(phone) || !password) {
      return failure(res, "Enter your phone number and password.");
    }

    const { data: user, error } = await db
      .from("users")
      .select("*")
      .eq("phone", phone)
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    if (!user || !storedPassword(user)) {
      return failure(res, "Incorrect phone number or password.", 401);
    }

    const ok = await checkPassword(user, password);
    if (!ok) return failure(res, "Incorrect phone number or password.", 401);

    if (isBlockedStatus(user.status)) {
      return failure(res, "This account is currently unavailable.", 403);
    }

    if (user.role === "admin") {
      await logAudit("ADMIN_LOGIN", { user_id: user.id, via: "main_login" });
      return success(
        res,
        {
          token: createAdminToken(user),
          role: "admin",
          user: safeUser(user),
        },
        "Administrator login successful."
      );
    }

    await logAudit("USER_LOGIN", { user_id: user.id });
    return success(
      res,
      {
        token: createUserToken(user),
        role: "user",
        user: safeUser(user),
      },
      "Login successful."
    );
  } catch (error) {
    return sendError(res, error, "Login failed. Please try again.");
  }
});

app.get("/api/auth/me", requireUser, (req: AuthedRequest, res) =>
  success(res, { user: safeUser(req.user) })
);

app.post("/api/admin/login", loginLimiter, async (req, res) => {
  try {
    requireDb();
    if (!ADMIN_USERNAME || !ADMIN_PASSWORD_HASH) {
      return failure(res, "Admin environment login is not configured.", 503);
    }
    const username = cleanText(req.body.username, 100);
    const password = String(req.body.password || "");
    if (!username || !password)
      return failure(res, "Enter admin username and password.");

    const passwordMatches = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);
    if (username !== ADMIN_USERNAME || !passwordMatches) {
      return failure(res, "Invalid admin username or password.", 401);
    }
    await logAudit("ADMIN_LOGIN", { username });
    return success(
      res,
      {
        token: createAdminToken(),
        role: "admin",
        admin: { username, role: "admin" },
      },
      "Admin login successful."
    );
  } catch (error) {
    return sendError(res, error, "Admin login failed.");
  }
});

app.get("/api/admin/me", requireAdmin, (req: AuthedRequest, res) =>
  success(res, { admin: { role: "admin", id: req.admin?.sub || null } })
);

// ------------------------------------------------------------
// PROFILE & PASSWORD CHANGE
// ------------------------------------------------------------

app.get("/api/profile", requireUser, (req: AuthedRequest, res) =>
  success(res, { user: safeUser(req.user) })
);

app.put("/api/profile", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const name = cleanText(req.body.name, 100);
    if (!name) return failure(res, "Name cannot be empty.");
    const { data, error } = await db
      .from("users")
      .update({ name, updated_at: nowIso() })
      .eq("id", req.user!.id)
      .select("id, name, phone, role, status, referral_code, created_at")
      .single();
    if (error) return handleDatabaseError(res, error);
    return success(res, { user: safeUser(data) }, "Profile updated.");
  } catch (error) {
    return sendError(res, error, "Could not update profile.");
  }
});

app.put("/api/profile/password", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const currentPassword = String(req.body.currentPassword || "");
    const newPassword = String(req.body.newPassword || "");
    if (!currentPassword || newPassword.length < 8) {
      return failure(res, "New password must contain at least 8 characters.");
    }

    const { data: user, error } = await db
      .from("users")
      .select("*")
      .eq("id", req.user!.id)
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    if (!user) return failure(res, "User not found.", 404);

    const ok = await checkPassword(user, currentPassword);
    if (!ok) return failure(res, "Current password is incorrect.", 401);

    const hash = await bcrypt.hash(newPassword, 12);
    const { error: updateError } = await db
      .from("users")
      .update({ password_hash: hash, password: hash, updated_at: nowIso() })
      .eq("id", req.user!.id);
    if (updateError) return handleDatabaseError(res, updateError);

    return success(res, {}, "Password changed successfully.");
  } catch (error) {
    return sendError(res, error, "Could not change password.");
  }
});

// ------------------------------------------------------------
// WALLET, TRANSACTIONS, DASHBOARD, NOTIFICATIONS
// ------------------------------------------------------------

app.get("/api/wallet", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const { data: wallet, error } = await db
      .from("wallets")
      .select("*")
      .eq("user_id", req.user!.id)
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    const balance = Number(wallet?.balance || 0);
    return success(res, { balance, wallet: { ...(wallet || {}), balance } });
  } catch (error) {
    return sendError(res, error, "Could not load wallet.");
  }
});

app.get("/api/transactions", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("transactions")
      .select("*")
      .eq("user_id", req.user!.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return handleDatabaseError(res, error);
    return success(res, { transactions: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load transactions.");
  }
});

app.get("/api/dashboard", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const [wallet, packages, referrals, transactions, openTrades] =
      await Promise.all([
        db
          .from("wallets")
          .select("balance")
          .eq("user_id", req.user!.id)
          .maybeSingle(),
        db
          .from("user_packages")
          .select("id", { count: "exact", head: true })
          .eq("user_id", req.user!.id)
          .eq("status", "active"),
        db
          .from("users")
          .select("id", { count: "exact", head: true })
          .eq("referred_by", req.user!.id),
        db
          .from("transactions")
          .select("*")
          .eq("user_id", req.user!.id)
          .order("created_at", { ascending: false })
          .limit(6),
        db
          .from("practice_trades")
          .select("id", { count: "exact", head: true })
          .eq("user_id", req.user!.id)
          .eq("status", "open"),
      ]);

    for (const r of [wallet, packages, referrals, transactions]) {
      if (r.error) return handleDatabaseError(res, r.error);
    }

    return success(res, {
      balance: Number(wallet.data?.balance || 0),
      packages: packages.count || 0,
      orders: openTrades.error ? 0 : openTrades.count || 0,
      referrals: referrals.count || 0,
      transactions: transactions.data || [],
    });
  } catch (error) {
    return sendError(res, error, "Could not load dashboard.");
  }
});

app.get("/api/notifications", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("user_notifications")
      .select("*")
      .eq("user_id", req.user!.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return handleDatabaseError(res, error);
    return success(res, { notifications: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load notifications.");
  }
});

app.post(
  "/api/notifications/read-all",
  requireUser,
  async (req: AuthedRequest, res) => {
    try {
      const db = requireDb();
      const { error } = await db
        .from("user_notifications")
        .update({ is_read: true })
        .eq("user_id", req.user!.id)
        .eq("is_read", false);
      if (error) return handleDatabaseError(res, error);
      return success(res, {}, "Notifications marked as read.");
    } catch (error) {
      return sendError(res, error, "Could not update notifications.");
    }
  }
);

// ------------------------------------------------------------
// PACKAGES & DAILY PRACTICE YIELD CLAIMS
// ------------------------------------------------------------

function formatPackage(pkg: any) {
  const dailyRate = Number(pkg.daily_reward_rate || pkg.daily_return || 0);
  const days = Number(pkg.duration_days || 0);
  return {
    ...pkg,
    price: Number(pkg.price || 0),
    duration_days: days,
    daily_reward_rate: dailyRate,
    daily_return: dailyRate,
    total_projected_reward_rate: money(dailyRate * days),
    practice_only: true,
  };
}

function packageIsAvailable(pkg: any, now = Date.now()) {
  return (
    (!pkg.starts_at || new Date(pkg.starts_at).getTime() <= now) &&
    (!pkg.ends_at || new Date(pkg.ends_at).getTime() > now)
  );
}

app.get("/api/packages", requireUser, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("packages")
      .select("*")
      .eq("active", true)
      .order("duration_days", { ascending: true });
    if (error) return handleDatabaseError(res, error);
    return success(res, {
      packages: (data || [])
        .filter((p) => packageIsAvailable(p))
        .map(formatPackage),
      notice:
        "Packages use virtual practice coins only. Nothing here can be bought with or exchanged for real money.",
    });
  } catch (error) {
    return sendError(res, error, "Could not load packages.");
  }
});

app.get("/api/packages/my", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("user_packages")
      .select("*, packages(*)")
      .eq("user_id", req.user!.id)
      .order("created_at", { ascending: false });
    if (error) return handleDatabaseError(res, error);
    return success(res, { packages: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load your packages.");
  }
});

async function payFirstPurchaseCommissions(buyer: SafeUser, baseAmount: number) {
  const db = requireDb();
  const rates = await getReferralRates();
  const levelRates = [rates.A, rates.B, rates.C];
  let currentId = buyer.id;

  for (let level = 1; level <= 3; level++) {
    const { data: row, error } = await db
      .from("users")
      .select("referred_by")
      .eq("id", currentId)
      .maybeSingle();
    if (error) throw error;
    const beneficiaryId = row?.referred_by;
    if (!beneficiaryId) break;

    const rate = levelRates[level - 1];
    const amount = money((baseAmount * rate) / 100);
    if (amount > 0) {
      const { data: beneficiary } = await db
        .from("users")
        .select("id, status")
        .eq("id", beneficiaryId)
        .maybeSingle();
      if (beneficiary && !isBlockedStatus(beneficiary.status)) {
        await adjustWallet(
          beneficiaryId,
          amount,
          "referral_commission",
          `Level ${"ABC"[level - 1]} team commission`
        );
        const { error: insertError } = await db
          .from("referral_commissions")
          .insert({
            beneficiary_user_id: beneficiaryId,
            source_user_id: buyer.id,
            level,
            rate,
            base_amount: baseAmount,
            amount,
            created_at: nowIso(),
          });
        if (insertError)
          console.error("Commission record failed:", insertError.message);
        await notifyUser(
          beneficiaryId,
          "Team commission",
          `You earned ${amount} coins (${rate}%) from a level ${"ABC"[level - 1]} team member's first package.`
        );
      }
    }
    currentId = beneficiaryId;
  }
}

async function purchasePackageHandler(req: AuthedRequest, res: Response) {
  try {
    const db = requireDb();
    const packageId = cleanText(
      req.params.id || req.body.packageId || req.body.package_id,
      100
    );
    if (!packageId) return failure(res, "Choose a package.");

    const { data: pkg, error: packageError } = await db
      .from("packages")
      .select("*")
      .eq("id", packageId)
      .eq("active", true)
      .maybeSingle();
    if (packageError) return handleDatabaseError(res, packageError);
    if (!pkg) return failure(res, "Package not found or unavailable.", 404);
    if (!packageIsAvailable(pkg)) {
      return failure(
        res,
        "This package is outside its scheduled availability period.",
        403
      );
    }

    const price = money(pkg.price);
    if (!validAmount(price) || price < MIN_PACKAGE_AMOUNT) {
      return failure(res, "Package price is invalid.");
    }

    const { count: priorCount, error: countError } = await db
      .from("user_packages")
      .select("id", { count: "exact", head: true })
      .eq("user_id", req.user!.id);
    if (countError) return handleDatabaseError(res, countError);

    await adjustWallet(
      req.user!.id,
      -price,
      "package_purchase",
      `Package: ${pkg.name}`
    );

    const endsAt = new Date(
      Date.now() + Number(pkg.duration_days || 0) * 86400000
    ).toISOString();
    const { data: purchase, error: purchaseError } = await db
      .from("user_packages")
      .insert({
        user_id: req.user!.id,
        package_id: pkg.id,
        amount: price,
        status: "active",
        starts_at: nowIso(),
        ends_at: endsAt,
        created_at: nowIso(),
      })
      .select("*")
      .single();

    if (purchaseError) {
      await adjustWallet(
        req.user!.id,
        price,
        "refund",
        `Refund: ${pkg.name}`
      ).catch(() => {});
      return handleDatabaseError(res, purchaseError);
    }

    try {
      if ((priorCount || 0) === 0) {
        await payFirstPurchaseCommissions(req.user!, price);
      }
    } catch (commissionError: any) {
      console.error("Commission processing failed:", commissionError.message);
      await notifyAdmins(
        "Commission processing failed",
        `Purchase ${purchase.id} by user ${req.user!.id} needs a manual commission review.`,
        purchase.id
      );
    }

    try {
      await grantAutomaticReward(
        req.user!.id,
        "upgrade_reward",
        `Package upgrade: ${pkg.name}`
      );
    } catch (rewardError: any) {
      console.error("Automatic upgrade reward failed:", rewardError.message);
    }

    await logAudit("PACKAGE_PURCHASED", {
      user_id: req.user!.id,
      package_id: pkg.id,
      amount: price,
    });
    return success(
      res,
      { purchase, practice_only: true },
      "Package activated with practice coins."
    );
  } catch (error) {
    return sendError(res, error, "Could not purchase package.");
  }
}

app.post("/api/packages/purchase", requireUser, purchasePackageHandler);
app.post("/api/packages/:id/purchase", requireUser, purchasePackageHandler);

// Claim daily simulated yield for an active package (24h cooldown)
app.post(
  "/api/packages/my/:id/claim",
  requireUser,
  async (req: AuthedRequest, res) => {
    try {
      const db = requireDb();
      const id = cleanText(req.params.id, 100);
      const { data: up, error } = await db
        .from("user_packages")
        .select("*, packages(*)")
        .eq("id", id)
        .eq("user_id", req.user!.id)
        .maybeSingle();
      if (error) return handleDatabaseError(res, error);
      if (!up) return failure(res, "Package contract not found.", 404);
      if (up.status !== "active") {
        return failure(res, "This package contract has already completed.");
      }

      const now = Date.now();
      let lastRef = new Date(
        up.last_claimed_at || up.starts_at || up.created_at
      ).getTime();

      // Fallback cooldown check via transactions if last_claimed_at column doesn't exist
      if (!up.last_claimed_at) {
        const { data: recentClaim } = await db
          .from("transactions")
          .select("created_at")
          .eq("user_id", req.user!.id)
          .eq("type", "package_yield")
          .ilike("description", `%${id}%`)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (recentClaim?.created_at) {
          lastRef = Math.max(lastRef, new Date(recentClaim.created_at).getTime());
        }
      }

      const hoursSince = (now - lastRef) / 3600000;
      if (hoursSince < 24) {
        const remainingHrs = Math.ceil(24 - hoursSince);
        return failure(
          res,
          `Next daily practice yield available in ~${remainingHrs} hour(s).`,
          429
        );
      }

      const dailyRate = Number(
        up.packages?.daily_reward_rate || up.packages?.daily_return || 0
      );
      const yieldAmount = money((Number(up.amount || 0) * dailyRate) / 100);
      const ended = up.ends_at && new Date(up.ends_at).getTime() <= now;

      const { error: updateErr } = await db
        .from("user_packages")
        .update({
          last_claimed_at: nowIso(),
          total_claimed: money(Number(up.total_claimed || 0) + yieldAmount),
          status: ended ? "completed" : "active",
        })
        .eq("id", id)
        .eq("user_id", req.user!.id);

      if (updateErr) {
        if (updateErr.code === "42703") {
          // Older schema without last_claimed_at/total_claimed
          if (ended) {
            await db
              .from("user_packages")
              .update({ status: "completed" })
              .eq("id", id)
              .eq("user_id", req.user!.id);
          }
        } else {
          return handleDatabaseError(res, updateErr);
        }
      }

      if (yieldAmount > 0) {
        await adjustWallet(
          req.user!.id,
          yieldAmount,
          "package_yield",
          `Daily yield (${up.packages?.name || "Package"}) [${id}]`
        );
      }

      return success(
        res,
        { yieldAmount, completed: Boolean(ended) },
        `Claimed ${yieldAmount} practice coins.`
      );
    } catch (error) {
      return sendError(res, error, "Could not claim daily package yield.");
    }
  }
);

// ------------------------------------------------------------
// SERVER-AUTHORITATIVE SIMULATED MARKET ENGINE & PAPER TRADES
// ------------------------------------------------------------

interface SimPairConfig {
  pair: string;
  base: number;
  volatility: number;
  decimals: number;
}

const SIM_PAIRS: SimPairConfig[] = [
  { pair: "EUR/USD", base: 1.0842, volatility: 0.0022, decimals: 4 },
  { pair: "GBP/USD", base: 1.2715, volatility: 0.0028, decimals: 4 },
  { pair: "USD/JPY", base: 150.25, volatility: 0.35, decimals: 2 },
  { pair: "GOLD/USD", base: 2652.4, volatility: 4.5, decimals: 2 },
  { pair: "BTC/USD", base: 64250, volatility: 185, decimals: 2 },
];

type SimCandle = { open: number; high: number; low: number; close: number };
const simMarketState: Record<string, SimCandle[]> = {};

function initSimMarket() {
  for (const cfg of SIM_PAIRS) {
    const candles: SimCandle[] = [];
    let prev = cfg.base;
    for (let i = 0; i < 60; i++) {
      const open = prev;
      const close = Math.max(
        cfg.base * 0.5,
        open + (Math.random() - 0.49) * cfg.volatility
      );
      const wick = Math.random() * cfg.volatility * 0.5;
      candles.push({
        open: Number(open.toFixed(cfg.decimals)),
        high: Number((Math.max(open, close) + wick).toFixed(cfg.decimals)),
        low: Number(
          Math.max(0.0001, Math.min(open, close) - wick * 0.85).toFixed(
            cfg.decimals
          )
        ),
        close: Number(close.toFixed(cfg.decimals)),
      });
      prev = close;
    }
    simMarketState[cfg.pair] = candles;
  }
}
initSimMarket();

let simTickCount = 0;
setInterval(() => {
  simTickCount += 1;
  for (const cfg of SIM_PAIRS) {
    const arr = simMarketState[cfg.pair];
    if (!arr || !arr.length) continue;
    const last = arr[arr.length - 1];
    const delta = (Math.random() - 0.495) * cfg.volatility * 0.45;
    const nextClose = Number(
      Math.max(cfg.base * 0.5, last.close + delta).toFixed(cfg.decimals)
    );
    if (simTickCount % 6 === 0) {
      arr.push({
        open: last.close,
        high: Number(Math.max(last.close, nextClose).toFixed(cfg.decimals)),
        low: Number(Math.min(last.close, nextClose).toFixed(cfg.decimals)),
        close: nextClose,
      });
      if (arr.length > 75) arr.shift();
    } else {
      last.close = nextClose;
      last.high = Number(Math.max(last.high, nextClose).toFixed(cfg.decimals));
      last.low = Number(Math.min(last.low, nextClose).toFixed(cfg.decimals));
    }
  }
}, 2500);

function getServerMarkPrice(pair: string): number | null {
  const arr = simMarketState[pair];
  if (!arr || !arr.length) return null;
  return arr[arr.length - 1].close;
}

app.get("/api/market/prices", requireUser, (_req, res) => {
  const prices: Record<string, number> = {};
  for (const cfg of SIM_PAIRS) {
    prices[cfg.pair] = getServerMarkPrice(cfg.pair) ?? cfg.base;
  }
  return success(res, { prices, candles: simMarketState });
});

app.get("/api/trades", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("practice_trades")
      .select("*")
      .eq("user_id", req.user!.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) {
      if (error.code === "42P01") return success(res, { trades: [] });
      return handleDatabaseError(res, error);
    }
    return success(res, { trades: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load practice trades.");
  }
});

app.post("/api/trades/open", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const pair = cleanText(req.body.pair, 20).toUpperCase();
    const direction = cleanText(req.body.direction, 10).toUpperCase();
    const stake = money(req.body.stake);

    const serverPrice = getServerMarkPrice(pair);
    if (serverPrice === null) {
      return failure(res, "Select a valid market pair.");
    }
    if (!["LONG", "SHORT"].includes(direction)) {
      return failure(res, "Select LONG or SHORT direction.");
    }
    if (!validAmount(stake) || stake < 10) {
      return failure(res, "Minimum practice stake is 10 coins.");
    }

    await adjustWallet(
      req.user!.id,
      -stake,
      "practice_trade_open",
      `Opened ${direction} ${pair} @ ${serverPrice}`
    );

    const { data: trade, error } = await db
      .from("practice_trades")
      .insert({
        user_id: req.user!.id,
        pair,
        direction,
        stake,
        entry_price: serverPrice,
        status: "open",
        created_at: nowIso(),
      })
      .select("*")
      .single();
    if (error) {
      await adjustWallet(
        req.user!.id,
        stake,
        "refund",
        `Refund failed trade open ${pair}`
      ).catch(() => {});
      return handleDatabaseError(res, error);
    }

    return success(res, { trade }, `Practice ${direction} position opened.`, 201);
  } catch (error) {
    return sendError(res, error, "Could not open practice trade.");
  }
});

app.post(
  "/api/trades/:id/close",
  requireUser,
  async (req: AuthedRequest, res) => {
    try {
      const db = requireDb();
      const id = cleanText(req.params.id, 100);

      const { data: trade, error } = await db
        .from("practice_trades")
        .select("*")
        .eq("id", id)
        .eq("user_id", req.user!.id)
        .eq("status", "open")
        .maybeSingle();
      if (error) return handleDatabaseError(res, error);
      if (!trade) return failure(res, "Open practice trade not found.", 404);

      const exitPrice =
        getServerMarkPrice(trade.pair) ?? Number(trade.entry_price);
      const entry = Number(trade.entry_price);
      const pctMove =
        trade.direction === "LONG"
          ? (exitPrice - entry) / entry
          : (entry - exitPrice) / entry;
      const rawPnl = money(Number(trade.stake) * pctMove * 10);
      const pnl = Math.max(-Number(trade.stake), rawPnl);
      const payout = money(Math.max(0, Number(trade.stake) + pnl));

      const { data: closed, error: closeErr } = await db
        .from("practice_trades")
        .update({
          exit_price: exitPrice,
          pnl,
          status: "closed",
          closed_at: nowIso(),
        })
        .eq("id", id)
        .eq("status", "open")
        .select("*")
        .maybeSingle();
      if (closeErr) return handleDatabaseError(res, closeErr);
      if (!closed) return failure(res, "Trade already closed.", 409);

      if (payout > 0) {
        await adjustWallet(
          req.user!.id,
          payout,
          "practice_trade_close",
          `Closed ${trade.direction} ${trade.pair} (${pnl >= 0 ? "+" : ""}${pnl} coins)`
        );
      }

      return success(
        res,
        { trade: closed, pnl, payout },
        `Position closed (${pnl >= 0 ? "+" : ""}${pnl} coins).`
      );
    } catch (error) {
      return sendError(res, error, "Could not close practice trade.");
    }
  }
);

// ------------------------------------------------------------
// REFERRAL TEAM (A / B / C LEVELS)
// ------------------------------------------------------------

async function buildTeam(rootUserId: string) {
  const db = requireDb();
  const rates = await getReferralRates();
  const rateList = [rates.A, rates.B, rates.C];
  const levels = [];
  let parents = [rootUserId];

  for (let depth = 1; depth <= 3; depth++) {
    let members: any[] = [];
    if (parents.length) {
      const { data, error } = await db
        .from("users")
        .select("id, name, phone, referred_by, status, created_at")
        .in("referred_by", parents)
        .order("created_at", { ascending: false });
      if (error) throw error;
      members = data || [];
    }

    let activeIds = new Set<string>();
    if (members.length) {
      const { data: pk, error: pkError } = await db
        .from("user_packages")
        .select("user_id")
        .in(
          "user_id",
          members.map((m) => m.id)
        );
      if (pkError) throw pkError;
      activeIds = new Set((pk || []).map((r) => r.user_id));
    }

    const mapped = members.map((m) => ({
      id: m.id,
      name: m.name || "",
      phone: m.phone || "",
      status: m.status || "active",
      created_at: m.created_at,
      invited_by: m.referred_by,
      active: activeIds.has(m.id),
    }));
    const active = mapped.filter((m) => m.active).length;

    levels.push({
      level: depth,
      label: "ABC"[depth - 1],
      rate: rateList[depth - 1],
      members: mapped,
      total: mapped.length,
      active,
      inactive: mapped.length - active,
    });
    parents = members.map((m) => m.id);
  }
  return levels;
}

async function referralHandler(req: AuthedRequest, res: Response) {
  try {
    const db = requireDb();
    const levels = await buildTeam(req.user!.id);

    const { data: commissions, error: commissionError } = await db
      .from("referral_commissions")
      .select("level, rate, amount, base_amount, created_at")
      .eq("beneficiary_user_id", req.user!.id)
      .order("created_at", { ascending: false });
    if (commissionError && commissionError.code !== "42P01") {
      return handleDatabaseError(res, commissionError);
    }

    const referralCode = req.user!.referral_code || "";
    const baseUrl = (
      process.env.APP_URL || `${req.protocol}://${req.get("host")}`
    ).replace(/\/+$/, "");
    const referralLink = referralCode
      ? `${baseUrl}/?ref=${encodeURIComponent(referralCode)}`
      : "";
    const rates = await getReferralRates();

    return success(res, {
      referralCode,
      referralLink,
      levels,
      commissions: commissions || [],
      rates,
      totalTeam: levels.reduce((s, l) => s + l.total, 0),
      totalActive: levels.reduce((s, l) => s + l.active, 0),
      totalInactive: levels.reduce((s, l) => s + l.inactive, 0),
    });
  } catch (error) {
    return sendError(res, error, "Could not load your referral team.");
  }
}

app.get("/api/referrals/me", requireUser, referralHandler);
app.get("/api/referrals", requireUser, referralHandler);

// ------------------------------------------------------------
// PASSWORD RESET REQUESTS & REWARDS
// ------------------------------------------------------------

app.post("/api/auth/forgot-password", async (req, res) => {
  try {
    const db = requireDb();
    const name = cleanText(req.body.name, 100);
    const phone = normalizePhone(req.body.phone);
    if (!name || !validPhone(phone)) {
      return failure(res, "Enter your full name and a valid phone number.");
    }

    const { data: user, error } = await db
      .from("users")
      .select("id, name, phone, role")
      .eq("phone", phone)
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);

    const generic = "Request submitted. An administrator will review it.";
    if (
      !user ||
      user.role === "admin" ||
      String(user.name || "")
        .trim()
        .toLowerCase() !== name.toLowerCase()
    ) {
      return success(res, {}, generic);
    }

    const { data: open } = await db
      .from("password_requests")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .maybeSingle();
    if (!open) {
      const { data: reqRow, error: insertError } = await db
        .from("password_requests")
        .insert({
          user_id: user.id,
          name: user.name,
          phone: user.phone,
          status: "pending",
          created_at: nowIso(),
        })
        .select("id")
        .single();
      if (insertError) return handleDatabaseError(res, insertError);
      await notifyAdmins(
        "Password reset request",
        `${user.name} (${user.phone}) asked for a password reset.`,
        reqRow.id
      );
    }
    return success(res, {}, generic);
  } catch (error) {
    return sendError(res, error, "Could not submit request.");
  }
});

async function rewardsHandler(req: AuthedRequest, res: Response) {
  try {
    const db = requireDb();
    const [configs, rewards, requests] = await Promise.all([
      db.from("reward_configs").select("*").eq("active", true),
      db
        .from("user_rewards")
        .select("*")
        .eq("user_id", req.user!.id)
        .order("created_at", { ascending: false }),
      db
        .from("reward_requests")
        .select("*")
        .eq("user_id", req.user!.id)
        .order("created_at", { ascending: false }),
    ]);
    for (const r of [configs, rewards, requests]) {
      if (r.error) return handleDatabaseError(res, r.error);
    }
    return success(res, {
      configs: configs.data || [],
      rewards: rewards.data || [],
      requests: requests.data || [],
    });
  } catch (error) {
    return sendError(res, error, "Could not load rewards.");
  }
}
app.get("/api/rewards/me", requireUser, rewardsHandler);
app.get("/api/rewards", requireUser, rewardsHandler);

app.post("/api/rewards/request", requireUser, async (req: AuthedRequest, res) => {
  try {
    const db = requireDb();
    const type = cleanText(req.body.type, 40).toLowerCase() as any;
    const note = cleanText(req.body.note, 500);

    if (!REWARD_TYPES.includes(type))
      return failure(res, "Choose a valid reward category.");
    if (type === "new_member_reward" || type === "upgrade_reward") {
      return failure(res, "This reward is credited automatically when you qualify.");
    }

    const { data: config, error: ce } = await db
      .from("reward_configs")
      .select("*")
      .eq("type", type)
      .eq("active", true)
      .maybeSingle();
    if (ce) return handleDatabaseError(res, ce);
    if (!config)
      return failure(res, "This reward is not currently available.", 404);

    const { data: pending, error: pe } = await db
      .from("reward_requests")
      .select("id")
      .eq("user_id", req.user!.id)
      .eq("type", type)
      .eq("status", "pending")
      .maybeSingle();
    if (pe) return handleDatabaseError(res, pe);
    if (pending)
      return failure(
        res,
        "You already have a pending request for this reward.",
        409
      );

    const { data, error } = await db
      .from("reward_requests")
      .insert({
        user_id: req.user!.id,
        type,
        note,
        status: "pending",
        created_at: nowIso(),
      })
      .select("*")
      .single();
    if (error) return handleDatabaseError(res, error);

    await notifyAdmins(
      "New reward request",
      `${type.replaceAll("_", " ")} requested by ${req.user!.name || req.user!.phone}`,
      data.id
    );
    return success(
      res,
      { request: data },
      "Reward request sent to administrators.",
      201
    );
  } catch (error) {
    return sendError(res, error, "Could not submit reward request.");
  }
});

// ============================================================
// ADMIN PANEL ROUTES
// ============================================================

app.get("/api/admin/dashboard", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const [users, purchases, rewardReqs, pwReqs, wallets, recent] =
      await Promise.all([
        db.from("users").select("id", { count: "exact", head: true }),
        db.from("user_packages").select("id", { count: "exact", head: true }),
        db
          .from("reward_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
        db
          .from("password_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
        db.from("wallets").select("balance"),
        db
          .from("users")
          .select("id, name, phone, status, created_at")
          .order("created_at", { ascending: false })
          .limit(8),
      ]);
    for (const r of [users, purchases, rewardReqs, pwReqs, wallets, recent]) {
      if (r.error && r.error.code !== "42P01")
        return handleDatabaseError(res, r.error);
    }
    const coins = money(
      (wallets.data || []).reduce((s, w) => s + Number(w.balance || 0), 0)
    );
    return success(res, {
      stats: {
        totalUsers: users.count || 0,
        totalPackages: purchases.count || 0,
        pendingRewardRequests: rewardReqs.count || 0,
        pendingPasswordRequests: pwReqs.count || 0,
        coinsInCirculation: coins,
      },
      recentUsers: recent.data || [],
    });
  } catch (error) {
    return sendError(res, error, "Could not load admin overview.");
  }
});

app.get("/api/admin/users", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const search = cleanText(req.query.search, 100)
      .replace(/[,%()]/g, " ")
      .trim();
    let query = db
      .from("users")
      .select(
        "id, name, phone, role, referral_code, referred_by, status, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(500);
    if (search) {
      query = query.or(
        `name.ilike.%${search}%,phone.ilike.%${search}%,referral_code.ilike.%${search}%`
      );
    }
    const { data, error } = await query;
    if (error) return handleDatabaseError(res, error);
    const users = data || [];
    const ids = users.map((u) => u.id);

    const [walletRes, pkgRes, allRes] = await Promise.all([
      ids.length
        ? db.from("wallets").select("user_id, balance").in("user_id", ids)
        : Promise.resolve({ data: [], error: null }),
      ids.length
        ? db.from("user_packages").select("user_id").in("user_id", ids)
        : Promise.resolve({ data: [], error: null }),
      db.from("users").select("id, referred_by"),
    ]);
    for (const r of [walletRes, pkgRes, allRes]) {
      if (r.error) return handleDatabaseError(res, r.error);
    }

    const balances = new Map(
      (walletRes.data || []).map((w: any) => [w.user_id, Number(w.balance || 0)])
    );
    const pkgCount = new Map<string, number>();
    for (const p of pkgRes.data || [])
      pkgCount.set(p.user_id, (pkgCount.get(p.user_id) || 0) + 1);

    const children = new Map<string, string[]>();
    for (const row of allRes.data || []) {
      const parent = row.referred_by || "";
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent)!.push(row.id);
    }
    const teamSize = (id: string) => {
      let parents = [id],
        total = 0;
      for (let d = 0; d < 3; d++) {
        const members = parents.flatMap((p) => children.get(p) || []);
        total += members.length;
        parents = members;
      }
      return total;
    };

    const inviterIds = [
      ...new Set(users.map((u) => u.referred_by).filter(Boolean)),
    ];
    let inviters: any[] = [];
    if (inviterIds.length) {
      const r = await db
        .from("users")
        .select("id, name, phone")
        .in("id", inviterIds);
      if (r.error) return handleDatabaseError(res, r.error);
      inviters = r.data || [];
    }
    const inviterMap = new Map(inviters.map((u) => [u.id, u]));

    return success(res, {
      users: users.map((u) => ({
        ...u,
        balance: balances.get(u.id) || 0,
        packages_bought: pkgCount.get(u.id) || 0,
        team_size: teamSize(u.id),
        invited_by: inviterMap.get(u.referred_by) || null,
      })),
    });
  } catch (error) {
    return sendError(res, error, "Could not load users.");
  }
});

app.get("/api/admin/users/:id", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const userId = cleanText(req.params.id, 100);
    const { data: user, error } = await db
      .from("users")
      .select(
        "id, name, phone, role, referral_code, referred_by, status, created_at"
      )
      .eq("id", userId)
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    if (!user) return failure(res, "User not found.", 404);

    const [wallet, inviter, invitees, packages, transactions, levels] =
      await Promise.all([
        db.from("wallets").select("balance").eq("user_id", userId).maybeSingle(),
        user.referred_by
          ? db
              .from("users")
              .select("id, name, phone")
              .eq("id", user.referred_by)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        db
          .from("users")
          .select("id, name, phone, status, created_at")
          .eq("referred_by", userId),
        db
          .from("user_packages")
          .select("*, packages(name)")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(20),
        db
          .from("transactions")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(20),
        buildTeam(userId),
      ]);
    for (const r of [wallet, inviter, invitees, packages, transactions]) {
      if (r.error) return handleDatabaseError(res, r.error);
    }

    return success(res, {
      user: { ...user, balance: Number(wallet.data?.balance || 0) },
      invited_by: inviter.data || null,
      invited_users: invitees.data || [],
      team: levels,
      team_size: levels.reduce((s, l) => s + l.total, 0),
      packages: packages.data || [],
      transactions: transactions.data || [],
    });
  } catch (error) {
    return sendError(res, error, "Could not load user details.");
  }
});

app.post(
  "/api/admin/users/:id/status",
  requireAdmin,
  async (req: AuthedRequest, res) => {
    try {
      const db = requireDb();
      const userId = cleanText(req.params.id, 100);
      const status = cleanText(req.body.status, 30).toLowerCase();
      if (!["active", "banned", "suspended", "disabled"].includes(status)) {
        return failure(res, "Invalid user status.");
      }
      if (userId === req.admin?.sub)
        return failure(res, "You cannot change your own status.");

      const { data: target } = await db
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();
      if (target?.role === "admin")
        return failure(res, "Administrator accounts cannot be banned here.", 403);

      const { data, error } = await db
        .from("users")
        .update({ status, updated_at: nowIso() })
        .eq("id", userId)
        .select("id, name, phone, status")
        .maybeSingle();
      if (error) return handleDatabaseError(res, error);
      if (!data) return failure(res, "User not found.", 404);

      await logAudit("ADMIN_USER_STATUS_CHANGED", { user_id: userId, status });
      return success(res, { user: data }, `User status changed to ${status}.`);
    } catch (error) {
      return sendError(res, error, "Could not update user status.");
    }
  }
);

app.post("/api/admin/users/:id/reset-password", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const userId = cleanText(req.params.id, 100);
    const newPassword = String(req.body.newPassword || "");
    if (newPassword.length < 8)
      return failure(res, "New password must contain at least 8 characters.");

    const hash = await bcrypt.hash(newPassword, 12);
    const { data, error } = await db
      .from("users")
      .update({ password_hash: hash, password: hash, updated_at: nowIso() })
      .eq("id", userId)
      .select("id, name, phone")
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    if (!data) return failure(res, "User not found.", 404);

    await logAudit("ADMIN_USER_PASSWORD_RESET", { user_id: userId });
    return success(res, { user: data }, "User password reset successfully.");
  } catch (error) {
    return sendError(res, error, "Could not reset user password.");
  }
});

app.post("/api/admin/users/:id/balance", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const userId = cleanText(req.params.id, 100);
    const amount = Number(req.body.amount);
    const mode = cleanText(req.body.mode || "adjust", 20);
    const note = cleanText(req.body.note, 300);

    if (
      !Number.isFinite(amount) ||
      !["adjust", "set"].includes(mode) ||
      (mode === "adjust" && amount === 0) ||
      (mode === "set" && amount < 0)
    ) {
      return failure(res, "Enter a valid balance adjustment.");
    }

    const { data: wallet, error: we } = await db
      .from("wallets")
      .select("balance")
      .eq("user_id", userId)
      .maybeSingle();
    if (we) return handleDatabaseError(res, we);
    if (!wallet) return failure(res, "User wallet not found.", 404);

    const delta =
      mode === "set"
        ? money(amount - Number(wallet.balance || 0))
        : money(amount);
    if (delta === 0)
      return success(
        res,
        { balance: Number(wallet.balance) },
        "Balance unchanged."
      );

    const balance = await adjustWallet(
      userId,
      delta,
      "admin_adjustment",
      note || "Administrator coin adjustment"
    );
    await notifyUser(
      userId,
      "Balance updated",
      `An administrator ${delta > 0 ? "added" : "removed"} ${Math.abs(delta)} coins.`
    );
    await logAudit("ADMIN_BALANCE_ADJUSTED", {
      user_id: userId,
      mode,
      delta,
      balance_after: balance,
      note,
    });
    return success(res, { balance }, "User balance updated.");
  } catch (error) {
    return sendError(res, error, "Could not update user balance.");
  }
});

function parseSchedule(value: unknown) {
  if (value === undefined) return undefined;
  if (!value) return null;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) throw new AppError("Invalid schedule date.");
  return d.toISOString();
}

app.get("/api/admin/packages", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("packages")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return handleDatabaseError(res, error);
    return success(res, { packages: (data || []).map(formatPackage) });
  } catch (error) {
    return sendError(res, error, "Could not load packages.");
  }
});

app.get("/api/admin/packages/:id", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("packages")
      .select("*")
      .eq("id", cleanText(req.params.id, 100))
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    if (!data) return failure(res, "Package not found.", 404);
    return success(res, { package: formatPackage(data) });
  } catch (error) {
    return sendError(res, error, "Could not load package.");
  }
});

app.post("/api/admin/packages", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const name = cleanText(req.body.name, 100);
    const durationDays = Number(
      req.body.duration_days ?? req.body.durationDays
    );
    const price = money(req.body.price);
    const dailyRate = Number(
      req.body.daily_reward_rate ?? req.body.daily_return ?? 0
    );
    const startsAt = parseSchedule(req.body.starts_at) ?? null;
    const endsAt = parseSchedule(req.body.ends_at) ?? null;

    if (!name) return failure(res, "Package name is required.");
    if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
      return failure(res, "Enter a valid package duration.");
    }
    if (!validAmount(price) || price < MIN_PACKAGE_AMOUNT)
      return failure(res, "Enter a valid package price.");
    if (!Number.isFinite(dailyRate) || dailyRate < 0 || dailyRate > 100) {
      return failure(res, "Enter a valid daily rate (0-100).");
    }
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      return failure(res, "The end date must be after the start date.");
    }

    const { data, error } = await db
      .from("packages")
      .insert({
        name,
        duration_days: durationDays,
        price,
        daily_reward_rate: dailyRate,
        description: cleanText(req.body.description, 1000),
        starts_at: startsAt,
        ends_at: endsAt,
        active: req.body.active !== false,
        created_at: nowIso(),
      })
      .select("*")
      .single();
    if (error) return handleDatabaseError(res, error);

    await logAudit("ADMIN_PACKAGE_CREATED", { package_id: data.id, name });
    return success(res, { package: formatPackage(data) }, "Package created.", 201);
  } catch (error) {
    return sendError(res, error, "Could not create package.");
  }
});

app.put("/api/admin/packages/:id", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const patch: Record<string, unknown> = { updated_at: nowIso() };
    if (req.body.name !== undefined) {
      patch.name = cleanText(req.body.name, 100);
      if (!patch.name) return failure(res, "Package name is required.");
    }
    if (req.body.price !== undefined) {
      const price = money(req.body.price);
      if (!validAmount(price))
        return failure(res, "Enter a valid package price.");
      patch.price = price;
    }
    if (req.body.duration_days !== undefined) {
      const days = Number(req.body.duration_days);
      if (!Number.isInteger(days) || days < 1 || days > 3650)
        return failure(res, "Invalid package duration.");
      patch.duration_days = days;
    }
    const rateInput = req.body.daily_reward_rate ?? req.body.daily_return;
    if (rateInput !== undefined) {
      const rate = Number(rateInput);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100)
        return failure(res, "Invalid daily rate.");
      patch.daily_reward_rate = rate;
    }
    if (req.body.description !== undefined)
      patch.description = cleanText(req.body.description, 1000);
    if (req.body.active !== undefined) patch.active = Boolean(req.body.active);
    const s = parseSchedule(req.body.starts_at);
    const e = parseSchedule(req.body.ends_at);
    if (s !== undefined) patch.starts_at = s;
    if (e !== undefined) patch.ends_at = e;

    const { data, error } = await db
      .from("packages")
      .update(patch)
      .eq("id", cleanText(req.params.id, 100))
      .select("*")
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    if (!data) return failure(res, "Package not found.", 404);

    await logAudit("ADMIN_PACKAGE_UPDATED", { package_id: data.id });
    return success(res, { package: formatPackage(data) }, "Package updated.");
  } catch (error) {
    return sendError(res, error, "Could not update package.");
  }
});

app.delete("/api/admin/packages/:id", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("packages")
      .update({ active: false, updated_at: nowIso() })
      .eq("id", cleanText(req.params.id, 100))
      .select("*")
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    if (!data) return failure(res, "Package not found.", 404);
    await logAudit("ADMIN_PACKAGE_DEACTIVATED", { package_id: data.id });
    return success(res, { package: data }, "Package deactivated.");
  } catch (error) {
    return sendError(res, error, "Could not deactivate package.");
  }
});

app.get("/api/admin/purchases", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("user_packages")
      .select("*, users(name, phone), packages(name)")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) return handleDatabaseError(res, error);
    return success(res, { purchases: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load purchases.");
  }
});

app.get("/api/admin/referrals", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("referral_commissions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error && error.code !== "42P01") return handleDatabaseError(res, error);
    const rows = data || [];

    const ids = [
      ...new Set(
        rows
          .flatMap((r) => [r.beneficiary_user_id, r.source_user_id])
          .filter(Boolean)
      ),
    ];
    let names = new Map<string, any>();
    if (ids.length) {
      const u = await db.from("users").select("id, name, phone").in("id", ids);
      if (u.error) return handleDatabaseError(res, u.error);
      names = new Map((u.data || []).map((x) => [x.id, x]));
    }
    const { count: totalReferrals } = await db
      .from("users")
      .select("id", { count: "exact", head: true })
      .not("referred_by", "is", null);

    return success(res, {
      rates: await getReferralRates(),
      totalReferrals: totalReferrals || 0,
      totalCommissions: money(
        rows.reduce((s, r) => s + Number(r.amount || 0), 0)
      ),
      commissions: rows.map((r) => ({
        ...r,
        referrer: names.get(r.beneficiary_user_id) || null,
        source: names.get(r.source_user_id) || null,
      })),
    });
  } catch (error) {
    return sendError(res, error, "Could not load referrals.");
  }
});

app.put("/api/admin/referral-rates", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const rates = {
      A: Number(req.body.A ?? req.body.a),
      B: Number(req.body.B ?? req.body.b),
      C: Number(req.body.C ?? req.body.c),
    };
    for (const v of Object.values(rates)) {
      if (!Number.isFinite(v) || v < 0 || v > 100)
        return failure(res, "Rates must be between 0 and 100.");
    }
    const { error } = await db
      .from("platform_settings")
      .upsert(
        { key: "referral_rates", value: rates, updated_at: nowIso() },
        { onConflict: "key" }
      );
    if (error) return handleDatabaseError(res, error);
    await logAudit("ADMIN_REFERRAL_RATES_UPDATED", rates);
    return success(res, { rates }, "Commission rates saved.");
  } catch (error) {
    return sendError(res, error, "Could not save rates.");
  }
});

app.get("/api/admin/reward-configs", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("reward_configs")
      .select("*")
      .order("type");
    if (error) return handleDatabaseError(res, error);
    return success(res, { configs: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load reward settings.");
  }
});

app.put("/api/admin/reward-configs/:type", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const type = cleanText(req.params.type, 40).toLowerCase() as any;
    if (!REWARD_TYPES.includes(type))
      return failure(res, "Unknown reward type.");
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount < 0)
      return failure(res, "Reward amount must be zero or greater.");

    const { data, error } = await db
      .from("reward_configs")
      .upsert(
        {
          type,
          amount: money(amount),
          active: req.body.active !== false,
          auto_approve: Boolean(req.body.auto_approve),
          details: cleanText(req.body.details, 500),
          updated_at: nowIso(),
        },
        { onConflict: "type" }
      )
      .select("*")
      .single();
    if (error) return handleDatabaseError(res, error);

    await logAudit("ADMIN_REWARD_CONFIG_UPDATED", { type, amount });
    return success(res, { config: data }, "Reward configuration saved.");
  } catch (error) {
    return sendError(res, error, "Could not save reward configuration.");
  }
});

app.get("/api/admin/reward-requests", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const status = cleanText(req.query.status, 20);
    let q = db
      .from("reward_requests")
      .select("*, users(name, phone)")
      .order("created_at", { ascending: false })
      .limit(500);
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    if (error) return handleDatabaseError(res, error);
    return success(res, { requests: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load reward requests.");
  }
});

app.post("/api/admin/reward-requests/:id/review", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const id = cleanText(req.params.id, 100);
    const approved =
      req.body.approved !== undefined
        ? Boolean(req.body.approved)
        : String(req.body.status || "").toLowerCase() === "approved";

    const { data: request, error: re } = await db
      .from("reward_requests")
      .update({
        status: approved ? "approved" : "rejected",
        reviewed_at: nowIso(),
      })
      .eq("id", id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (re) return handleDatabaseError(res, re);
    if (!request)
      return failure(res, "Reward request not found or already reviewed.", 404);

    if (approved) {
      const { data: config } = await db
        .from("reward_configs")
        .select("amount")
        .eq("type", request.type)
        .maybeSingle();
      const amount = money(config?.amount || 0);

      const { error: rewardError } = await db.from("user_rewards").insert({
        user_id: request.user_id,
        type: request.type,
        amount,
        status: "approved",
        note: request.note || "",
        created_at: nowIso(),
      });
      if (rewardError) return handleDatabaseError(res, rewardError);
      if (amount > 0) {
        await adjustWallet(
          request.user_id,
          amount,
          "reward",
          `${request.type.replaceAll("_", " ")} reward`
        );
      }
    }

    await notifyUser(
      request.user_id,
      approved ? "Reward request approved" : "Reward request rejected",
      approved
        ? `Your ${request.type.replaceAll("_", " ")} reward was approved and credited.`
        : `Your ${request.type.replaceAll("_", " ")} reward request was rejected.`
    );
    await logAudit("ADMIN_REWARD_REVIEWED", { request_id: id, approved });
    return success(
      res,
      { request },
      approved ? "Reward request approved." : "Reward request rejected."
    );
  } catch (error) {
    return sendError(res, error, "Could not review reward request.");
  }
});

app.get("/api/admin/password-requests", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("password_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return handleDatabaseError(res, error);
    return success(res, { requests: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load password requests.");
  }
});

app.post("/api/admin/password-requests/resolve", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const requestId = cleanText(req.body.requestId, 100);
    const userId = cleanText(req.body.userId, 100);
    const newPassword = String(req.body.newPassword || "");
    if (newPassword.length < 8) {
      return failure(res, "New password must contain at least 8 characters.");
    }

    const hash = await bcrypt.hash(newPassword, 12);
    const { data: user, error } = await db
      .from("users")
      .update({ password_hash: hash, password: hash, updated_at: nowIso() })
      .eq("id", userId)
      .select("id, name, phone")
      .maybeSingle();
    if (error) return handleDatabaseError(res, error);
    if (!user) return failure(res, "User not found.", 404);

    if (requestId) {
      await db
        .from("password_requests")
        .update({ status: "resolved", resolved_at: nowIso() })
        .eq("id", requestId);
    }
    await notifyUser(
      userId,
      "Password updated",
      "An administrator reset your password."
    );
    await logAudit("ADMIN_PASSWORD_REQUEST_RESOLVED", {
      user_id: userId,
      request_id: requestId,
    });
    return success(res, { user }, "Password reset successfully.");
  } catch (error) {
    return sendError(res, error, "Could not reset password.");
  }
});

app.get("/api/admin/notifications", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("admin_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) return handleDatabaseError(res, error);
    return success(res, { notifications: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load notifications.");
  }
});

app.post("/api/admin/notifications/read-all", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { error } = await db
      .from("admin_notifications")
      .update({ is_read: true })
      .eq("is_read", false);
    if (error) return handleDatabaseError(res, error);
    return success(res, {}, "Notifications marked as read.");
  } catch (error) {
    return sendError(res, error, "Could not update notifications.");
  }
});

app.post("/api/admin/notify", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const title = cleanText(req.body.title, 120);
    const message = cleanText(req.body.message, 1000);
    const target = cleanText(req.body.target || "all", 20);
    if (!title || !message) return failure(res, "Enter a title and a message.");

    let ids: string[] = [];
    if (target === "user") {
      ids = [cleanText(req.body.userId, 100)].filter(Boolean);
    } else {
      let q = db.from("users").select("id").eq("role", "user");
      if (target === "active") q = q.eq("status", "active");
      const { data, error } = await q;
      if (error) return handleDatabaseError(res, error);
      ids = (data || []).map((u) => u.id);
    }
    if (!ids.length) return failure(res, "No matching users.", 404);

    for (let i = 0; i < ids.length; i += 500) {
      const rows = ids.slice(i, i + 500).map((user_id) => ({
        user_id,
        title,
        message,
        is_read: false,
        created_at: nowIso(),
      }));
      const { error } = await db.from("user_notifications").insert(rows);
      if (error) return handleDatabaseError(res, error);
    }
    await logAudit("ADMIN_BROADCAST", { target, count: ids.length, title });
    return success(
      res,
      { sent: ids.length },
      `Notification sent to ${ids.length} user(s).`
    );
  } catch (error) {
    return sendError(res, error, "Could not send notification.");
  }
});

app.get("/api/admin/settings", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("platform_settings")
      .select("key, value")
      .in("key", EDITABLE_SETTINGS);
    if (error) return handleDatabaseError(res, error);
    return success(res, {
      settings: Object.fromEntries((data || []).map((r) => [r.key, r.value])),
    });
  } catch (error) {
    return sendError(res, error, "Could not load platform settings.");
  }
});

app.put("/api/admin/settings", requireAdmin, async (req, res) => {
  try {
    const db = requireDb();
    const rows = Object.entries(req.body || {})
      .filter(([key]) => EDITABLE_SETTINGS.includes(key))
      .map(([key, value]) => ({ key, value, updated_at: nowIso() }));
    if (!rows.length) return failure(res, "No supported settings supplied.");

    for (const row of rows) {
      if (["support_telegram", "support_channel"].includes(row.key)) {
        const v = String(row.value || "");
        if (v && !/^https:\/\//i.test(v))
          return failure(res, "Links must start with https://");
      }
      if (row.key === "starting_coins" && !(Number(row.value) >= 0)) {
        return failure(res, "Starting coins must be zero or greater.");
      }
    }
    const { error } = await db
      .from("platform_settings")
      .upsert(rows, { onConflict: "key" });
    if (error) return handleDatabaseError(res, error);

    await logAudit("ADMIN_PLATFORM_SETTINGS_UPDATED", {
      keys: rows.map((r) => r.key),
    });
    return success(res, {}, "Platform settings updated.");
  } catch (error) {
    return sendError(res, error, "Could not update platform settings.");
  }
});

app.get("/api/admin/logs", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const { data, error } = await db
      .from("admin_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return handleDatabaseError(res, error);
    return success(res, { logs: data || [] });
  } catch (error) {
    return sendError(res, error, "Could not load audit logs.");
  }
});

app.get("/api/admin/schema-status", requireAdmin, async (_req, res) => {
  try {
    const db = requireDb();
    const [tradesRes, claimColsRes, pwRes] = await Promise.all([
      db.from("practice_trades").select("id").limit(1),
      db.from("user_packages").select("last_claimed_at, total_claimed").limit(1),
      db.from("password_requests").select("id").limit(1),
    ]);

    return success(res, {
      practiceTradesReady: !tradesRes.error || tradesRes.error.code !== "42P01",
      packageClaimsReady: !claimColsRes.error || claimColsRes.error.code !== "42703",
      passwordRequestsReady: !pwRes.error || pwRes.error.code !== "42P01",
    });
  } catch (error) {
    return sendError(res, error, "Could not check schema status.");
  }
});

app.use("/api", (_req, res) => failure(res, "API endpoint not found.", 404));

app.use((error: any, _req: Request, res: Response, next: NextFunction) => {
  console.error("Unhandled server error:", error);
  if (res.headersSent) return next(error);
  return failure(res, "An unexpected server error occurred.", 500);
});

// ------------------------------------------------------------
// VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD)
// ------------------------------------------------------------

async function startServer() {
  const serveStaticDist = () => {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  };

  const isProd =
    process.env.NODE_ENV === "production" ||
    process.env.npm_lifecycle_event === "start";

  if (!isProd) {
    try {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } catch {
      serveStaticDist();
    }
  } else {
    serveStaticDist();
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Trade Market running on http://0.0.0.0:${PORT}`);
    if (!supabase) {
      console.log(
        "Supabase env vars not set yet — running in guided setup mode until SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY are provided."
      );
    }
  });
}

startServer();
