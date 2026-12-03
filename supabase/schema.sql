-- ============================================================
-- TRADE MARKET (PRACTICE-COIN VERSION) — SUPABASE SQL SCHEMA
-- Run this once in your Supabase Dashboard -> SQL Editor.
-- Safe to re-run (uses IF NOT EXISTS and ON CONFLICT DO NOTHING).
-- ============================================================

create extension if not exists pgcrypto;

-- 1. USERS
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text unique not null,
  password_hash text,
  password text,
  referral_code text unique not null,
  referred_by uuid references users(id) on delete set null,
  role text not null default 'user',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

alter table users add column if not exists password_hash text;
alter table users alter column password drop not null;
update users set password_hash = password
  where password_hash is null and password is not null;

create index if not exists idx_users_referred_by on users(referred_by);
create index if not exists idx_users_referral_code on users(referral_code);

-- 2. WALLETS
create table if not exists wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references users(id) on delete cascade,
  balance numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

-- 3. TRANSACTIONS
create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  amount numeric not null,
  status text not null default 'completed',
  description text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_created on transactions(user_id, created_at desc);

-- 4. PACKAGES
create table if not exists packages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  duration_days integer not null,
  price numeric not null,
  daily_reward_rate numeric not null default 0,
  daily_return numeric not null default 0,
  description text default '',
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

-- 5. USER PACKAGES
create table if not exists user_packages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  package_id uuid not null references packages(id) on delete cascade,
  amount numeric not null default 0,
  status text not null default 'active',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  last_claimed_at timestamptz,
  total_claimed numeric not null default 0,
  created_at timestamptz not null default now()
);

alter table user_packages
  add column if not exists status text default 'active',
  add column if not exists amount numeric default 0,
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists last_claimed_at timestamptz,
  add column if not exists total_claimed numeric default 0;

create index if not exists idx_user_packages_user on user_packages(user_id, created_at desc);

-- 6. REFERRAL COMMISSIONS
create table if not exists referral_commissions (
  id uuid primary key default gen_random_uuid(),
  beneficiary_user_id uuid not null references users(id) on delete cascade,
  source_user_id uuid references users(id) on delete set null,
  level integer not null,
  rate numeric not null,
  base_amount numeric not null default 0,
  amount numeric not null,
  created_at timestamptz not null default now()
);

alter table referral_commissions
  add column if not exists source_user_id uuid,
  add column if not exists base_amount numeric default 0;

create index if not exists idx_ref_commissions_beneficiary on referral_commissions(beneficiary_user_id, created_at desc);

-- 7. REWARD CONFIGS, USER REWARDS, REWARD REQUESTS
create table if not exists reward_configs (
  type text primary key,
  amount numeric not null default 0,
  active boolean not null default true,
  auto_approve boolean not null default false,
  details text default '',
  updated_at timestamptz
);

create table if not exists user_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  amount numeric not null default 0,
  status text not null default 'approved',
  note text default '',
  created_at timestamptz not null default now()
);

create table if not exists reward_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  note text default '',
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- 8. PASSWORD RESET REQUESTS
create table if not exists password_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete cascade,
  name text,
  phone text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- 9. NOTIFICATIONS
create table if not exists user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_notifications_user on user_notifications(user_id, created_at desc);

create table if not exists admin_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  related_id text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 10. PLATFORM SETTINGS & AUDIT LOGS
create table if not exists platform_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz
);

create table if not exists admin_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  details jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 11. PAPER PRACTICE TRADES (interactive simulator history)
create table if not exists practice_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  pair text not null,
  direction text not null,
  stake numeric not null,
  entry_price numeric not null,
  exit_price numeric,
  pnl numeric default 0,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create index if not exists idx_practice_trades_user on practice_trades(user_id, created_at desc);

-- ============================================================
-- DEFAULT SEED DATA
-- ============================================================

insert into platform_settings (key, value, updated_at) values
  ('support_telegram', '"https://t.me/TE21HUSH"'::jsonb, now()),
  ('support_channel', '"https://t.me/Lucky21_Wheel"'::jsonb, now()),
  ('join_recommendation', '"Welcome! Join our Telegram channel and message customer service @TE21HUSH for help getting started."'::jsonb, now()),
  ('starting_coins', '1000'::jsonb, now()),
  ('referral_rates', '{"A": 15, "B": 2, "C": 1}'::jsonb, now())
on conflict (key) do nothing;

insert into reward_configs (type, amount, active, auto_approve, details, updated_at) values
  ('new_member_reward', 150, true, true, 'Automatic welcome bonus for new members', now()),
  ('upgrade_reward', 100, true, true, 'Automatic bonus when activating a package', now()),
  ('team_reward', 250, true, false, 'Milestone reward for growing your active team', now()),
  ('meeting_reward', 75, true, false, 'Community session attendance bonus', now()),
  ('salary', 500, true, false, 'Weekly active team leader allowance', now())
on conflict (type) do nothing;

insert into packages (name, duration_days, price, daily_reward_rate, daily_return, description, active)
select * from (values
  ('Starter Desk', 7, 250, 1.8, 1.8, 'Short 7-day introductory practice contract for testing daily yield cycles.', true),
  ('Momentum Desk', 15, 600, 2.2, 2.2, 'Balanced 15-day practice package with steady daily virtual coin yield.', true),
  ('Pro Liquidity', 30, 1200, 2.8, 2.8, 'Full-month high-capacity practice package for active strategy testing.', true)
) as v(name, duration_days, price, daily_reward_rate, daily_return, description, active)
where not exists (select 1 from packages limit 1);
