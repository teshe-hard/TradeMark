export type UserRole = "user" | "admin";

export interface User {
  id: string;
  name: string;
  phone: string;
  role: UserRole | string;
  status: string;
  referral_code: string;
  created_at: string;
}

export interface PublicSettings {
  support_telegram: string;
  support_telegram_label?: string;
  support_channel: string;
  join_recommendation: string;
  coin_rate?: string;
}

export interface PublicBootstrapState {
  settings: PublicSettings;
  configured: boolean;
  schemaReady: boolean;
  needsAdminBootstrap: boolean;
}

export interface PackageItem {
  id: string;
  name: string;
  duration_days: number;
  price: number;
  daily_reward_rate: number;
  total_projected_reward_rate: number;
  description?: string;
  starts_at?: string | null;
  ends_at?: string | null;
  active: boolean;
  created_at?: string;
}

export interface UserPackage {
  id: string;
  user_id: string;
  package_id: string;
  amount: number;
  status: string;
  starts_at: string;
  ends_at?: string | null;
  last_claimed_at?: string | null;
  total_claimed?: number;
  created_at: string;
  packages?: PackageItem;
}

export interface TransactionItem {
  id: string;
  user_id: string;
  type: string;
  amount: number;
  status: string;
  description?: string;
  created_at: string;
}

export interface PracticeTrade {
  id: string;
  user_id: string;
  pair: string;
  direction: "LONG" | "SHORT";
  stake: number;
  entry_price: number;
  exit_price?: number | null;
  pnl?: number;
  status: "open" | "closed";
  created_at: string;
  closed_at?: string | null;
}

export interface ReferralMember {
  id: string;
  name: string;
  phone: string;
  status: string;
  created_at: string;
  invited_by: string;
  active: boolean;
}

export interface ReferralLevel {
  level: number;
  label: string;
  rate: number;
  members: ReferralMember[];
  total: number;
  active: number;
  inactive: number;
}

export interface ReferralCommission {
  level: number;
  rate: number;
  amount: number;
  base_amount: number;
  created_at: string;
  referrer?: { id: string; name: string; phone: string } | null;
  source?: { id: string; name: string; phone: string } | null;
}

export interface ReferralData {
  referralCode: string;
  referralLink: string;
  levels: ReferralLevel[];
  commissions: ReferralCommission[];
  rates: { A: number; B: number; C: number };
  totalTeam: number;
  totalActive: number;
  totalInactive: number;
}

export interface RewardConfig {
  type: string;
  amount: number;
  active: boolean;
  auto_approve: boolean;
  details?: string;
}

export interface UserReward {
  id: string;
  user_id: string;
  type: string;
  amount: number;
  status: string;
  note?: string;
  created_at: string;
}

export interface RewardRequest {
  id: string;
  user_id: string;
  type: string;
  note?: string;
  status: string;
  created_at: string;
  users?: { name: string; phone: string };
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface AdminStats {
  totalUsers: number;
  totalPackages: number;
  pendingRewardRequests: number;
  pendingPasswordRequests: number;
  coinsInCirculation: number;
}

export interface AdminUser extends User {
  referred_by?: string | null;
  balance: number;
  packages_bought: number;
  team_size: number;
  invited_by?: { id: string; name: string; phone: string } | null;
}

export interface AdminUserDetail {
  user: AdminUser;
  invited_by?: { id: string; name: string; phone: string } | null;
  invited_users: Array<{ id: string; name: string; phone: string; status: string; created_at: string }>;
  team: ReferralLevel[];
  team_size: number;
  packages: UserPackage[];
  transactions: TransactionItem[];
}

export interface PasswordRequest {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  status: string;
  created_at: string;
}

export interface AdminLog {
  id: string;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}
