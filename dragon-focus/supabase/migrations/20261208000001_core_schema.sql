-- Dragon Focus, Module 1: core schema (accounts, wallet ledger, focus, tasks, world seed).
-- Later modules add: dragons, eggs, hatchery_slots, farms, farm_productions, food_inventory, dragon_species.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create or replace function private.block_update() returns trigger language plpgsql as $$
begin raise exception 'append_only' using errcode = 'P0001'; end $$;

create table public.game_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Người chơi' check (char_length(display_name) between 1 and 40),
  avatar_path text,
  timezone text not null default 'UTC',
  total_focus_minutes integer not null default 0 check (total_focus_minutes >= 0),   -- verified by server only
  legacy_focus_minutes integer not null default 0 check (legacy_focus_minutes >= 0), -- imported, NOT verified
  streak integer not null default 0 check (streak >= 0),
  last_focus_date date,
  imported_at timestamptz,
  import_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  coins bigint not null default 0 check (coins >= 0),
  gems bigint not null default 0 check (gems >= 0),
  version bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Append-only ledger of every Coins/Gems change.
create table public.game_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  currency text not null check (currency in ('coins','gems')),
  amount bigint not null check (amount <> 0),
  balance_after bigint not null check (balance_after >= 0),
  type text not null check (type ~ '^[a-z_]+$'),
  ref_type text,
  ref_id text,
  idempotency_key uuid,
  is_legacy boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index game_transactions_user_time on public.game_transactions (user_id, created_at desc);
-- A one-time reward can never be written twice for the same reference.
create unique index game_transactions_once on public.game_transactions (user_id, type, ref_type, ref_id, currency) where ref_id is not null;
create trigger game_transactions_no_update before update on public.game_transactions for each row execute function private.block_update();

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 200),
  priority smallint not null default 2 check (priority in (1,2,3)),
  category text not null default 'Khác' check (char_length(category) between 1 and 20),
  target_minutes integer not null default 25 check (target_minutes between 1 and 180),
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_user on public.tasks (user_id, created_at desc);

create or replace function private.limit_tasks() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.tasks where user_id = new.user_id) >= 200 then
    raise exception 'limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger tasks_limit before insert on public.tasks for each row execute function private.limit_tasks();

create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete set null,
  planned_seconds integer not null check (planned_seconds between 60 and 10800),
  state text not null check (state in ('running','paused','completed','cancelled')),
  started_at timestamptz not null default now(),
  last_resume_at timestamptz,
  last_heartbeat_at timestamptz,
  accrued_ms bigint not null default 0 check (accrued_ms >= 0),
  pause_reason text check (pause_reason in ('user','heartbeat_timeout')),
  ended_at timestamptz,
  credited_minutes integer check (credited_minutes between 0 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (state <> 'running' or (last_resume_at is not null and last_heartbeat_at is not null))
);
create unique index focus_one_active on public.focus_sessions (user_id) where state in ('running','paused');
create index focus_user_time on public.focus_sessions (user_id, started_at desc);

-- One row per completed session: UNIQUE(session_id) makes a double reward impossible.
create table public.focus_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null unique references public.focus_sessions(id) on delete cascade,
  credited_minutes integer not null check (credited_minutes between 1 and 180),
  coins_awarded integer not null check (coins_awarded >= 0),
  bonus_coins integer not null default 0 check (bonus_coins >= 0),
  local_date date not null,
  is_legacy boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index focus_tx_day on public.focus_transactions (user_id, local_date);
create trigger focus_tx_no_update before update on public.focus_transactions for each row execute function private.block_update();

create table public.islands (
  user_id uuid not null references auth.users(id) on delete cascade,
  island_key text not null,
  unlocked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, island_key)
);

create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  island_key text not null,
  type text not null check (type in ('castle','hatchery','habitat','farm','warehouse','tower','market','tree','flower','lantern','fountain','fence','rock','pond')),
  grid_x integer not null check (grid_x between 0 and 60),
  grid_y integer not null check (grid_y between 0 and 60),
  rotated boolean not null default false,
  level integer not null default 1 check (level between 1 and 5),
  version bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index buildings_user on public.buildings (user_id);

create table public.achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_key text not null,
  unlocked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, achievement_key)
);

create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'system' check (theme in ('light','dark','system')),
  audio jsonb not null default '{}'::jsonb check (pg_column_size(audio) < 2048),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.idempotency_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  key uuid not null,
  fn text not null,
  request_hash text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

do $$ declare t text; begin
  foreach t in array array['profiles','wallets','tasks','focus_sessions','islands','buildings','achievements','user_settings','game_config'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()', t||'_touch', t);
  end loop;
end $$;

insert into public.game_config(key, value) values
 ('focus', '{"max_planned_minutes":180,"heartbeat_interval_s":15,"heartbeat_timeout_s":120,"complete_tolerance_ms":2000,"reward_per_minute":1,"first_session_bonus":0}'),
 ('islands', '[{"key":"S","need":0},{"key":"E","need":120},{"key":"V","need":300},{"key":"F","need":600},{"key":"M","need":1200}]'),
 ('starter', '{"coins":30,"gems":0,"island":"S","buildings":[{"type":"castle","x":2,"y":0},{"type":"hatchery","x":5,"y":1},{"type":"habitat","x":0,"y":3},{"type":"farm","x":3,"y":4},{"type":"warehouse","x":0,"y":6}]}')
on conflict (key) do nothing;
