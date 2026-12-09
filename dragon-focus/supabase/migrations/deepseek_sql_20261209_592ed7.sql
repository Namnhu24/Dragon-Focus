-- 20261208000007_farm_dragon_care_combined.sql
-- Runs after 001-006. Idempotent: safe to re-run.
-- Bootstraps farm/food/dragon_status, then player progression and all care RPCs.

-- ============================================================
-- 0. Bootstrap tables (idempotent)
-- ============================================================
create table if not exists public.farm_plots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  building_id uuid not null references public.buildings(id) on delete cascade,
  plot_index smallint not null check (plot_index between 0 and 3),
  crop text not null,
  planted_at timestamptz not null default now(),
  ready_at timestamptz not null,
  harvested_at timestamptz,
  yield integer not null default 0 check (yield >= 0),
  version bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ready_at > planted_at)
);
create unique index if not exists farm_plots_one_crop
  on public.farm_plots (user_id, building_id, plot_index) where harvested_at is null;
create index if not exists farm_plots_user on public.farm_plots (user_id);

create table if not exists public.food_inventory (
  user_id uuid not null references auth.users(id) on delete cascade,
  crop text not null,
  quantity integer not null default 0 check (quantity >= 0),
  version bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, crop)
);

create table if not exists public.dragon_status (
  dragon_id uuid primary key references public.dragons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  hunger smallint not null default 80 check (hunger between 0 and 100),
  happiness smallint not null default 80 check (happiness between 0 and 100),
  last_fed_at timestamptz,
  last_pet_at timestamptz,
  last_income_at timestamptz,
  income_day date,
  income_day_total integer not null default 0 check (income_day_total >= 0),
  income_fraction numeric(12,6) not null default 0
    check (income_fraction >= 0 and income_fraction < 1),
  last_decay_at timestamptz not null default now(),
  decay_remainder_secs int not null default 0 check (decay_remainder_secs >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists dragon_status_user on public.dragon_status (user_id);

-- Bring an existing dragon_status up to date (no-op if just created).
alter table public.dragon_status drop column if exists energy;
alter table public.dragon_status
  add column if not exists last_income_at timestamptz,
  add column if not exists income_day date,
  add column if not exists income_day_total integer not null default 0 check (income_day_total >= 0),
  add column if not exists income_fraction numeric(12,6) not null default 0
    check (income_fraction >= 0 and income_fraction < 1),
  add column if not exists last_decay_at timestamptz not null default now(),
  add column if not exists decay_remainder_secs int not null default 0
    check (decay_remainder_secs >= 0);

alter table public.profiles
  add column if not exists player_xp    bigint   not null default 0 check (player_xp >= 0),
  add column if not exists player_level smallint not null default 1 check (player_level between 1 and 99);
create index if not exists profiles_level on public.profiles (player_level desc, player_xp desc);

-- RLS + grants + touch triggers for the three tables.
do $$ declare t text; begin
  foreach t in array array['farm_plots','food_inventory','dragon_status'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    begin
      execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t||'_select_own', t);
    exception when duplicate_object then null;
    end;
    begin
      execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()', t||'_touch', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ============================================================
-- 1. Config (idempotent upserts)
-- ============================================================
insert into public.game_config(key, value) values
 ('crops', $cfg${"corn":{"seed":3,"minutes":5,"xp":8,"dragon_xp":2,"hunger":20,"sell":2,"name":"Bắp"},"rice":{"seed":6,"minutes":10,"xp":14,"dragon_xp":3,"hunger":22,"sell":3,"name":"Lúa"},"veg":{"seed":9,"minutes":15,"xp":20,"dragon_xp":4,"hunger":25,"sell":4,"name":"Rau"},"fruit":{"seed":15,"minutes":30,"xp":35,"dragon_xp":6,"hunger":30,"sell":6,"name":"Trái cây"},"fish":{"seed":22,"minutes":45,"xp":50,"dragon_xp":8,"hunger":36,"sell":9,"name":"Cá"},"magic":{"seed":35,"minutes":60,"xp":80,"dragon_xp":12,"hunger":50,"sell":14,"name":"Thức ăn phép"},"spicy":{"seed":12,"minutes":25,"xp":30,"dragon_xp":5,"hunger":28,"sell":5,"name":"Đồ cay"},"aqua":{"seed":18,"minutes":40,"xp":45,"dragon_xp":7,"hunger":33,"sell":8,"name":"Thủy sản"}}$cfg$::jsonb),
 ('dragon', $cfg${"max_level":30,"evolve_at":[4,7],"evolve_cost":[0,250,600],"xp_curve":{"base":20,"step":20},"feed_xp":2,"feed_hunger":25,"pet_happiness":4,"pet_xp":1,"pet_cooldown_s":30,"income_base":3,"income_per_level":0.5,"income_rarity_mult":{"common":1,"uncommon":1.5,"rare":2,"epic":3,"legendary":5,"mythical":8},"income_boost_mult":[1,1.25,1.6],"income_cap_per_day":60,"claim_min_seconds":60,"decay_period_seconds":1800,"decay_amount":1}$cfg$::jsonb),
 ('world_food', $cfg${"cap_per_warehouse_level":60,"base_cap":0,"harvest_yield_base":10,"harvest_yield_per_farm_level":0.2,"boost_per_focus_minute":0.004,"boost_cap":0.5,"gem_food_cost":10,"gem_food_amount":5,"farm_upgrade_food":[["corn",10],["rice",15],["veg",20],["fruit",20]]}$cfg$::jsonb),
 ('player_levels', $cfg${"max_level":99,"curve":{"type":"linear","base":100,"step":50}}$cfg$::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

-- ============================================================
-- 2. Helpers
-- ============================================================
create or replace function private.xp_threshold(p_level int, p_base int, p_step int) returns int
language sql immutable as $$
  select coalesce(sum(p_base + p_step * l), 0)::int
  from generate_series(1, greatest(0, p_level - 1)) l $$;

create or replace function private.player_xp_threshold(p_level int) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    sum(coalesce((private.cfg('player_levels')->'curve'->>'base')::int, 100)
        + coalesce((private.cfg('player_levels')->'curve'->>'step')::int, 50) * (l - 1)),
    0)::bigint
  from generate_series(1, greatest(0, p_level - 1)) l $$;

create or replace function private.grant_player_xp(p_uid uuid, p_amount bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_max int := coalesce((private.cfg('player_levels')->>'max_level')::int, 99);
  v_lvl int; v_xp bigint; v_gained int := 0;
begin
  if p_amount is null or p_amount <= 0 then
    select player_level, player_xp into v_lvl, v_xp from public.profiles where user_id = p_uid;
    return jsonb_build_object('level', v_lvl, 'xp', v_xp, 'levels_gained', 0);
  end if;
  select player_level, player_xp into v_lvl, v_xp from public.profiles where user_id = p_uid for update;
  v_xp := v_xp + p_amount;
  while v_lvl < v_max and v_xp >= private.player_xp_threshold(v_lvl + 1) loop
    v_lvl := v_lvl + 1; v_gained := v_gained + 1;
  end loop;
  update public.profiles set player_level = v_lvl, player_xp = v_xp where user_id = p_uid;
  return jsonb_build_object('level', v_lvl, 'xp', v_xp, 'levels_gained', v_gained);
end $$;

create or replace function private.grant_dragon_xp(p_uid uuid, p_dragon uuid, p_amount int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_dcfg jsonb := private.cfg('dragon');
  v_max int := coalesce((v_dcfg->>'max_level')::int, 30);
  v_base int := coalesce((v_dcfg->'xp_curve'->>'base')::int, 20);
  v_step int := coalesce((v_dcfg->'xp_curve'->>'step')::int, 20);
  v_d public.dragons; v_before int;
begin
  select * into v_d from public.dragons where id = p_dragon and user_id = p_uid for update;
  if not found then perform private.fail('not_found'); end if;
  if v_d.level >= v_max then
    return jsonb_build_object('level', v_d.level, 'xp', v_d.xp, 'levels_gained', 0);
  end if;
  v_before := v_d.level;
  update public.dragons set xp = xp + greatest(0, coalesce(p_amount, 0))
   where id = v_d.id returning * into v_d;
  while v_d.level < v_max and v_d.xp >= private.xp_threshold(v_d.level + 1, v_base, v_step) loop
    update public.dragons set level = level + 1 where id = v_d.id returning * into v_d;
  end loop;
  return jsonb_build_object('level', v_d.level, 'xp', v_d.xp, 'levels_gained', v_d.level - v_before);
end $$;

create or replace function private.food_cap(p_uid uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((private.cfg('world_food')->>'base_cap')::int, 0)
       + coalesce(sum(level), 0)
         * coalesce((private.cfg('world_food')->>'cap_per_warehouse_level')::int, 60)
  from public.buildings where user_id = p_uid and type = 'warehouse' $$;

create or replace function private.food_used(p_uid uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(quantity), 0) from public.food_inventory where user_id = p_uid $$;

create or replace function private.farm_levels(p_uid uuid, p_building uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select level from public.buildings
                    where id = p_building and user_id = p_uid and type = 'farm'), 0) $$;

create or replace function private.crop_cfg(p_crop text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select private.cfg('crops') -> p_crop $$;

create or replace function private.ensure_dragon_status(p_uid uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.dragon_status(dragon_id, user_id)
  select d.id, d.user_id from public.dragons d
  where d.user_id = p_uid
    and not exists (select 1 from public.dragon_status s where s.dragon_id = d.id)
  on conflict do nothing $$;

create or replace function private.apply_focus_boost(p_uid uuid, p_minutes int) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_boost numeric := least(
  coalesce((private.cfg('world_food')->>'boost_cap')::numeric, 0.5),
  p_minutes * coalesce((private.cfg('world_food')->>'boost_per_focus_minute')::numeric, 0.004));
begin
  if v_boost <= 0 then return; end if;
  update public.farm_plots
     set ready_at = ready_at - (extract(epoch from (ready_at - now())) * v_boost) * interval '1 second',
         version = version + 1
   where user_id = p_uid and harvested_at is null and ready_at > now();
end $$;

create or replace function private.apply_dragon_decay(p_uid uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_period int := greatest(1, coalesce((private.cfg('dragon')->>'decay_period_seconds')::int, 1800));
  v_amount int := greatest(0, coalesce((private.cfg('dragon')->>'decay_amount')::int, 1));
begin
  if v_amount = 0 then return; end if;
  update public.dragon_status ds
     set hunger = greatest(0, ds.hunger
           - (((extract(epoch from (now() - ds.last_decay_at))::int
                + ds.decay_remainder_secs) / v_period) * v_amount)),
         happiness = greatest(0, ds.happiness
           - (((extract(epoch from (now() - ds.last_decay_at))::int
                + ds.decay_remainder_secs) / v_period) * v_amount)),
         decay_remainder_secs =
           (extract(epoch from (now() - ds.last_decay_at))::int
            + ds.decay_remainder_secs) % v_period,
         last_decay_at = now()
   where ds.user_id = p_uid
     and (extract(epoch from (now() - ds.last_decay_at))::int
          + ds.decay_remainder_secs) >= v_period;
end $$;

-- DB-level food cap guard.
create or replace function private.food_cap_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid; v_cap int; v_used int;
begin
  v_uid := coalesce(new.user_id, old.user_id);
  v_cap := private.food_cap(v_uid);
  select coalesce(sum(quantity), 0) into v_used from public.food_inventory where user_id = v_uid;
  if tg_op = 'UPDATE' and new.quantity is distinct from old.quantity then
    v_used := v_used - old.quantity + new.quantity;
  elsif tg_op = 'INSERT' then
    v_used := v_used + new.quantity;
  end if;
  if v_used > v_cap then perform private.fail('inventory_full'); end if;
  return coalesce(new, old);
end $$;
drop trigger if exists food_cap_guard on public.food_inventory;
create trigger food_cap_guard before insert or update of quantity on public.food_inventory
  for each row execute function private.food_cap_guard();

-- ============================================================
-- 3. Farm RPCs
-- ============================================================
create or replace function public.plant_crop(p_key uuid, p_building uuid, p_plot int, p_crop text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := concat_ws('|', p_building, p_plot, p_crop);
  v_prev jsonb; v_cfg jsonb := private.crop_cfg(p_crop);
  v_b public.buildings; v_plot public.farm_plots; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'plant_crop', v_prm);
  if v_prev is not null then return v_prev; end if;
  if v_cfg is null then perform private.fail('unknown_crop'); end if;
  select * into v_b from public.buildings
   where id = p_building and user_id = v_uid and type = 'farm' for update;
  if not found then perform private.fail('not_found'); end if;
  if p_plot is null or p_plot < 0 or p_plot > 3 then perform private.fail('invalid_plot'); end if;
  if exists (select 1 from public.farm_plots
              where user_id = v_uid and building_id = p_building
                and plot_index = p_plot and harvested_at is null) then
    perform private.fail('plot_occupied'); end if;
  perform private.wallet_apply(v_uid, 'coins', -(v_cfg->>'seed')::bigint,
    'seed_purchase', 'farm', p_building::text || ':' || p_plot, p_key);
  insert into public.farm_plots(user_id, building_id, plot_index, crop, planted_at, ready_at)
  values (v_uid, p_building, p_plot, p_crop, now(),
          now() + make_interval(mins => (v_cfg->>'minutes')::int))
  returning * into v_plot;
  v_res := jsonb_build_object('plot', to_jsonb(v_plot) - 'user_id',
                              'coins', (select coins from public.wallets where user_id = v_uid),
                              'server_now', now());
  perform private.cmd_end(p_key, 'plant_crop', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.harvest_crop(p_key uuid, p_building uuid, p_plot int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := concat_ws('|', p_building, p_plot);
  v_prev jsonb; v_plot public.farm_plots; v_cfg jsonb; v_lvl int;
  v_yield int; v_cap int; v_used int; v_take int; v_res jsonb;
  v_crop_xp int; v_gained_xp int; v_player_xp jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'harvest_crop', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into v_plot from public.farm_plots
   where user_id = v_uid and building_id = p_building
     and plot_index = p_plot and harvested_at is null for update;
  if not found then perform private.fail('not_found'); end if;
  if now() < v_plot.ready_at then perform private.fail('not_ready'); end if;
  v_lvl := private.farm_levels(v_uid, p_building);
  if v_lvl = 0 then perform private.fail('not_found'); end if;
  v_cfg := private.crop_cfg(v_plot.crop);
  v_yield := floor(coalesce((private.cfg('world_food')->>'harvest_yield_base')::numeric, 10)
                  * (1 + coalesce((private.cfg('world_food')->>'harvest_yield_per_farm_level')::numeric, 0.2) * (v_lvl - 1)));
  v_cap := private.food_cap(v_uid); v_used := private.food_used(v_uid);
  v_take := least(v_yield, greatest(0, v_cap - v_used));
  insert into public.food_inventory(user_id, crop, quantity) values (v_uid, v_plot.crop, v_take)
  on conflict (user_id, crop) do update
    set quantity = public.food_inventory.quantity + excluded.quantity,
        version  = public.food_inventory.version + 1;
  update public.farm_plots set harvested_at = now(), yield = v_take, version = version + 1
   where id = v_plot.id returning * into v_plot;
  v_crop_xp := coalesce((v_cfg->>'xp')::int, 0);
  if v_take > 0 and v_yield > 0 then
    v_gained_xp := greatest(1, floor(v_crop_xp::numeric * v_take / v_yield));
  else
    v_gained_xp := 0;
  end if;
  v_player_xp := private.grant_player_xp(v_uid, v_gained_xp);
  v_res := jsonb_build_object(
    'plot',           to_jsonb(v_plot) - 'user_id',
    'crop',           v_plot.crop,
    'harvested',      v_take,
    'inventory_full', v_take < v_yield,
    'xp_gained',      v_gained_xp,
    'player',         v_player_xp,
    'server_now',     now());
  perform private.cmd_end(p_key, 'harvest_crop', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.sell_food(p_key uuid, p_crop text, p_qty int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := concat_ws('|', p_crop, p_qty);
  v_prev jsonb; v_cfg jsonb := private.crop_cfg(p_crop);
  v_have int; v_coins bigint; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'sell_food', v_prm);
  if v_prev is not null then return v_prev; end if;
  if v_cfg is null then perform private.fail('unknown_crop'); end if;
  if p_qty is null or p_qty < 1 then perform private.fail('invalid_request'); end if;
  select quantity into v_have from public.food_inventory
   where user_id = v_uid and crop = p_crop for update;
  if coalesce(v_have, 0) < p_qty then perform private.fail('insufficient_food'); end if;
  update public.food_inventory set quantity = quantity - p_qty, version = version + 1
   where user_id = v_uid and crop = p_crop;
  v_coins := (v_cfg->>'sell')::bigint * p_qty;
  perform private.wallet_apply(v_uid, 'coins', v_coins, 'food_sale', 'food', p_crop, p_key);
  v_res := jsonb_build_object('crop', p_crop, 'sold', p_qty,
                              'coins', (select coins from public.wallets where user_id = v_uid));
  perform private.cmd_end(p_key, 'sell_food', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.buy_food(p_key uuid, p_crop text, p_qty int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := concat_ws('|', p_crop, p_qty);
  v_prev jsonb; v_cfg jsonb := private.crop_cfg(p_crop);
  v_cost bigint; v_res jsonb; v_cap int; v_used int;
begin
  v_prev := private.cmd_begin(p_key, 'buy_food', v_prm);
  if v_prev is not null then return v_prev; end if;
  if v_cfg is null then perform private.fail('unknown_crop'); end if;
  if p_qty is null or p_qty < 1 then perform private.fail('invalid_request'); end if;
  v_cap := private.food_cap(v_uid); v_used := private.food_used(v_uid);
  if v_used + p_qty > v_cap then perform private.fail('inventory_full'); end if;
  v_cost := ((v_cfg->>'sell')::bigint + 1) * p_qty;
  perform private.wallet_apply(v_uid, 'coins', -v_cost, 'food_purchase', 'food', p_crop, p_key);
  insert into public.food_inventory(user_id, crop, quantity) values (v_uid, p_crop, p_qty)
  on conflict (user_id, crop) do update
    set quantity = public.food_inventory.quantity + excluded.quantity,
        version  = public.food_inventory.version + 1;
  v_res := jsonb_build_object('crop', p_crop, 'bought', p_qty,
                              'coins', (select coins from public.wallets where user_id = v_uid));
  perform private.cmd_end(p_key, 'buy_food', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.gem_food(p_key uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := 'magic'; v_prev jsonb;
  v_cost int := coalesce((private.cfg('world_food')->>'gem_food_cost')::int, 10);
  v_amount int := coalesce((private.cfg('world_food')->>'gem_food_amount')::int, 5);
  v_cap int; v_used int; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'gem_food', v_prm);
  if v_prev is not null then return v_prev; end if;
  v_cap := private.food_cap(v_uid); v_used := private.food_used(v_uid);
  if v_used + v_amount > v_cap then perform private.fail('inventory_full'); end if;
  perform private.wallet_apply(v_uid, 'gems', -v_cost, 'gem_food', 'food', 'magic', p_key);
  insert into public.food_inventory(user_id, crop, quantity) values (v_uid, 'magic', v_amount)
  on conflict (user_id, crop) do update
    set quantity = public.food_inventory.quantity + excluded.quantity,
        version  = public.food_inventory.version + 1;
  v_res := jsonb_build_object('gems', (select gems from public.wallets where user_id = v_uid),
                              'food', v_amount, 'crop', 'magic');
  perform private.cmd_end(p_key, 'gem_food', v_prm, v_res);
  return v_res;
end $$;

-- ============================================================
-- 4. Dragon care RPCs
-- ============================================================
create or replace function public.feed_dragon(p_key uuid, p_dragon uuid, p_crop text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := concat_ws('|', p_dragon, p_crop);
  v_prev jsonb; v_d public.dragons;
  v_cfg jsonb := private.crop_cfg(p_crop);
  v_dcfg jsonb := private.cfg('dragon');
  v_have int; v_hunger_before smallint; v_hunger_after smallint;
  v_xp_res jsonb; v_dragon_xp int; v_hunger_gain int;
  v_player_xp jsonb; v_player_amount int; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'feed_dragon', v_prm);
  if v_prev is not null then return v_prev; end if;
  if v_cfg is null then perform private.fail('unknown_crop'); end if;
  select * into v_d from public.dragons where id = p_dragon and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  perform private.ensure_dragon_status(v_uid);
  perform private.apply_dragon_decay(v_uid);
  select hunger into v_hunger_before from public.dragon_status where dragon_id = v_d.id;
  if coalesce(v_hunger_before, 0) >= 100 then perform private.fail('dragon_not_hungry'); end if;
  select quantity into v_have from public.food_inventory
   where user_id = v_uid and crop = p_crop for update;
  if coalesce(v_have, 0) < 1 then perform private.fail('insufficient_food'); end if;
  update public.food_inventory set quantity = quantity - 1, version = version + 1
   where user_id = v_uid and crop = p_crop;
  v_dragon_xp := coalesce((v_cfg->>'dragon_xp')::int, (v_dcfg->>'feed_xp')::int, 2);
  v_hunger_gain := coalesce((v_cfg->>'hunger')::int, (v_dcfg->>'feed_hunger')::int, 25);
  v_xp_res := private.grant_dragon_xp(v_uid, v_d.id, v_dragon_xp);
  update public.dragon_status
     set hunger    = least(100, hunger + v_hunger_gain),
         happiness = least(100, happiness + 2),
         last_fed_at = now()
   where dragon_id = v_d.id
   returning hunger into v_hunger_after;
  v_player_amount := greatest(1, v_dragon_xp / 2);
  v_player_xp := private.grant_player_xp(v_uid, v_player_amount);
  select * into v_d from public.dragons where id = v_d.id;
  v_res := jsonb_build_object(
    'dragon',       to_jsonb(v_d) - 'user_id',
    'hunger',       v_hunger_after,
    'crop',         p_crop,
    'dragon_xp',    v_dragon_xp,
    'leveled_up',   (v_xp_res->>'levels_gained')::int > 0,
    'dragon_level', v_xp_res->'level',
    'player',       v_player_xp,
    'server_now',   now());
  perform private.cmd_end(p_key, 'feed_dragon', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.pet_dragon(p_key uuid, p_dragon uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid(); v_prm text := p_dragon::text; v_prev jsonb;
  v_d public.dragons; v_s public.dragon_status;
  v_dcfg jsonb := private.cfg('dragon');
  v_cooldown int := coalesce((v_dcfg->>'pet_cooldown_s')::int, 30);
  v_xp_res jsonb; v_player_xp jsonb; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'pet_dragon', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into v_d from public.dragons where id = p_dragon and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  perform private.ensure_dragon_status(v_uid);
  perform private.apply_dragon_decay(v_uid);
  select * into v_s from public.dragon_status where dragon_id = v_d.id for update;
  if v_s.last_pet_at is not null and now() - v_s.last_pet_at < make_interval(secs => v_cooldown) then
    perform private.fail('pet_cooldown'); end if;
  v_xp_res := private.grant_dragon_xp(v_uid, v_d.id, coalesce((v_dcfg->>'pet_xp')::int, 1));
  update public.dragon_status
     set happiness = least(100, happiness + coalesce((v_dcfg->>'pet_happiness')::int, 4)),
         last_pet_at = now()
   where dragon_id = v_d.id;
  v_player_xp := private.grant_player_xp(v_uid, 1);
  select * into v_d from public.dragons where id = v_d.id;
  v_res := jsonb_build_object(
    'dragon',     to_jsonb(v_d) - 'user_id',
    'leveled_up', (v_xp_res->>'levels_gained')::int > 0,
    'player',     v_player_xp,
    'server_now', now());
  perform private.cmd_end(p_key, 'pet_dragon', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.evolve_dragon(p_key uuid, p_dragon uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid(); v_prm text := p_dragon::text; v_prev jsonb;
  v_d public.dragons; v_dcfg jsonb := private.cfg('dragon');
  v_next int; v_cost bigint; v_res jsonb; v_player_xp jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'evolve_dragon', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into v_d from public.dragons where id = p_dragon and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  v_next := v_d.evolution + 1;
  if v_next > 2 then perform private.fail('max_evolution'); end if;
  if v_d.level < coalesce((v_dcfg->'evolve_at'->>(v_next - 1))::int, 4) then
    perform private.fail('level_too_low'); end if;
  v_cost := coalesce((v_dcfg->'evolve_cost'->>v_next)::bigint, 0);
  perform private.wallet_apply(v_uid, 'coins', -v_cost, 'dragon_evolve',
                               'dragon', v_d.id::text || ':' || v_next, p_key);
  update public.dragons set evolution = v_next, xp = 0, version = coalesce(version, 0) + 1
   where id = v_d.id returning * into v_d;
  perform private.ensure_dragon_status(v_uid);
  update public.dragon_status set hunger = 100, happiness = 100 where dragon_id = v_d.id;
  v_player_xp := private.grant_player_xp(v_uid, 50 * v_next);
  v_res := jsonb_build_object(
    'dragon',     to_jsonb(v_d) - 'user_id',
    'evolution',  v_d.evolution,
    'cost',       v_cost,
    'player',     v_player_xp,
    'server_now', now());
  perform private.cmd_end(p_key, 'evolve_dragon', v_prm, v_res);
  return v_res;
end $$;

-- ============================================================
-- 5. Replace hatch_egg (creates dragon_status) and recall_building (farm guard)
-- ============================================================
create or replace function public.hatch_egg(p_key uuid, p_egg uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid(); v_prm text := p_egg::text; v_prev jsonb;
  e public.eggs; d public.dragons; v_sp text; v_res jsonb; v_n int;
begin
  v_prev := private.cmd_begin(p_key, 'hatch_egg', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into e from public.eggs where id = p_egg and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  if e.status = 'hatched' then perform private.fail('already_hatched'); end if;
  if e.status <> 'incubating' then perform private.fail('invalid_state'); end if;
  if now() < e.hatch_ready_at then perform private.fail('not_ready'); end if;
  if (select count(*) from public.dragons where user_id = v_uid) >= private.dragon_capacity(v_uid) then
    perform private.fail('no_habitat_space'); end if;
  v_sp := private.pick_species(private.cfg('eggs') -> e.egg_type -> 'odds');
  select count(*) + 1 into v_n from public.dragons where user_id = v_uid;
  insert into public.dragons(user_id, egg_id, species, rarity, name)
  values (v_uid, e.id, v_sp, e.egg_type,
          'Rồng ' || coalesce(private.cfg('species')->>v_sp, v_sp) || ' #' || v_n)
  returning * into d;
  insert into public.dragon_status(dragon_id, user_id) values (d.id, v_uid)
  on conflict (dragon_id) do nothing;
  update public.eggs set status = 'hatched', slot = null, hatched_at = now(), version = version + 1
   where id = e.id returning * into e;
  v_res := jsonb_build_object(
    'dragon',     to_jsonb(d) - 'user_id',
    'egg',        to_jsonb(e) - 'user_id',
    'server_now', now());
  perform private.cmd_end(p_key, 'hatch_egg', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.recall_building(p_key uuid, p_building uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid(); v_prm text := p_building::text; v_prev jsonb;
  b public.buildings; v_cat jsonb; v_refund bigint; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'recall_building', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into b from public.buildings where id = p_building and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  v_cat := private.cfg('buildings') -> b.type;
  if coalesce((v_cat->>'uniq')::boolean, false) then perform private.fail('not_recallable'); end if;
  if b.type = 'habitat' and (select count(*) from public.dragons where user_id = v_uid)
       > private.dragon_capacity(v_uid)
         - (coalesce((private.cfg('world')->>'habitat_base')::int, 2) + b.level) then
    perform private.fail('habitat_in_use');
  end if;
  if b.type = 'farm' and exists (
    select 1 from public.farm_plots
     where user_id = v_uid and building_id = b.id and harvested_at is null
  ) then
    perform private.fail('farm_has_crops');
  end if;
  v_refund := floor((v_cat->>'cost')::numeric
                    * coalesce((private.cfg('world')->>'refund_ratio')::numeric, 0.5));
  delete from public.buildings where id = b.id;
  perform private.wallet_apply(v_uid, 'coins', v_refund, 'building_refund',
                               'building', b.id::text, p_key);
  v_res := jsonb_build_object('building_id', b.id, 'refund', v_refund,
                              'coins', (select coins from public.wallets where user_id = v_uid));
  perform private.cmd_end(p_key, 'recall_building', v_prm, v_res);
  return v_res;
end $$;

-- ============================================================
-- 6. Income claim
-- ============================================================
create or replace function public.claim_income(p_key uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := 'all'; v_prev jsonb;
  v_dcfg jsonb := private.cfg('dragon');
  v_tz text; v_day date;
  v_cap int := coalesce((v_dcfg->>'income_cap_per_day')::int, 60);
  v_min_s int := coalesce((v_dcfg->>'claim_min_seconds')::int, 60);
  v_prior_total int := 0; v_running_total int := 0; v_db_total int := 0;
  v_rate numeric; v_accrued numeric; v_pool numeric; v_raw_gain int; v_allowed int;
  v_paid bigint := 0; v_secs numeric; v_rewind_s numeric := 0; v_new_frac numeric;
  v_coins bigint; v_res jsonb; d record;
begin
  v_prev := private.cmd_begin(p_key, 'claim_income', v_prm);
  if v_prev is not null then return v_prev; end if;
  select timezone into v_tz from public.profiles where user_id = v_uid;
  v_day := (now() at time zone coalesce(v_tz, 'UTC'))::date;
  perform private.ensure_dragon_status(v_uid);
  update public.dragon_status
     set income_day = v_day, income_day_total = 0
   where user_id = v_uid and income_day is distinct from v_day;
  select coalesce(sum(income_day_total), 0) into v_prior_total
    from public.dragon_status where user_id = v_uid;
  v_running_total := least(v_cap, v_prior_total);
  for d in
    select s.dragon_id, s.last_income_at, s.income_fraction,
           dr.level, dr.rarity, dr.evolution
      from public.dragon_status s
      join public.dragons dr on dr.id = s.dragon_id
     where s.user_id = v_uid
     order by s.dragon_id
     for update of s
  loop
    if d.last_income_at is null then
      update public.dragon_status set last_income_at = now() where dragon_id = d.dragon_id;
      continue;
    end if;
    v_secs := extract(epoch from (now() - d.last_income_at));
    if v_secs < v_min_s then continue; end if;
    v_rate := (coalesce((v_dcfg->>'income_base')::numeric, 3)
            + coalesce((v_dcfg->>'income_per_level')::numeric, 0.5) * d.level)
            * coalesce((v_dcfg->'income_rarity_mult'->>d.rarity)::numeric, 1)
            * coalesce((v_dcfg->'income_boost_mult'->>d.evolution)::numeric, 1);
    v_accrued := v_rate * v_secs / 86400.0;
    v_pool    := v_accrued + d.income_fraction;
    v_raw_gain := floor(v_pool)::int;
    v_new_frac := v_pool - v_raw_gain;
    if v_raw_gain = 0 then
      update public.dragon_status set income_fraction = round(v_new_frac, 6)
       where dragon_id = d.dragon_id;
      continue;
    end if;
    v_allowed := least(v_raw_gain, greatest(0, v_cap - v_running_total));
    if v_allowed < v_pool then
      v_rewind_s := v_secs * (1.0 - (v_allowed::numeric / v_pool));
    else
      v_rewind_s := 0;
    end if;
    if v_rewind_s = 0 then v_new_frac := v_pool - v_raw_gain; end if;
    v_paid := v_paid + v_allowed;
    v_running_total := v_running_total + v_allowed;
    update public.dragon_status
       set last_income_at   = now() - make_interval(secs => v_rewind_s),
           income_day_total = least(v_cap, income_day_total + v_allowed),
           income_fraction  = round(v_new_frac, 6)
     where dragon_id = d.dragon_id;
  end loop;
  if v_paid > 0 then
    perform private.wallet_apply(v_uid, 'coins', v_paid, 'dragon_income', 'day', v_day::text, p_key);
  end if;
  select coalesce(sum(income_day_total), 0) into v_db_total
    from public.dragon_status where user_id = v_uid;
  v_coins := (select coins from public.wallets where user_id = v_uid);
  v_res := jsonb_build_object(
    'paid',               v_paid,
    'coins',              v_coins,
    'income_day_total',   v_db_total,
    'income_cap_per_day', v_cap,
    'server_now',         now());
  perform private.cmd_end(p_key, 'claim_income', v_prm, v_res);
  return v_res;
end $$;

-- ============================================================
-- 7. Snapshots
-- ============================================================
create or replace function public.get_player() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_lvl int; v_xp bigint; v_cur bigint; v_next bigint;
  v_max int := coalesce((private.cfg('player_levels')->>'max_level')::int, 99);
begin
  select player_level, player_xp into v_lvl, v_xp from public.profiles where user_id = v_uid;
  v_cur  := private.player_xp_threshold(v_lvl);
  v_next := private.player_xp_threshold(v_lvl + 1);
  return jsonb_build_object(
    'level',              v_lvl,
    'xp',                 v_xp,
    'xp_into_level',      v_xp - v_cur,
    'xp_for_next_level',  case when v_lvl >= v_max then null else v_next - v_cur end,
    'max_level',          v_max,
    'total_focus_minutes',(select total_focus_minutes from public.profiles where user_id = v_uid),
    'server_now',         now());
end $$;

create or replace function public.get_farm() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid();
begin
  perform private.ensure_account(v_uid);
  perform private.ensure_dragon_status(v_uid);
  perform private.apply_dragon_decay(v_uid);
  return jsonb_build_object(
    'server_now',  now(),
    'coins',       (select coins from public.wallets where user_id = v_uid),
    'gems',        (select gems  from public.wallets where user_id = v_uid),
    'player',      public.get_player(),
    'food_cap',    private.food_cap(v_uid),
    'food_used',   private.food_used(v_uid),
    'food',        coalesce((select jsonb_object_agg(crop, quantity)
                             from public.food_inventory where user_id = v_uid), '{}'::jsonb),
    'plots',       coalesce((select jsonb_agg(to_jsonb(p) - 'user_id' order by p.building_id, p.plot_index)
                             from public.farm_plots p
                             where p.user_id = v_uid and p.harvested_at is null), '[]'::jsonb),
    'dragon_status', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id')
                               from public.dragon_status s where s.user_id = v_uid), '[]'::jsonb),
    'catalog', jsonb_build_object(
      'crops',         private.cfg('crops'),
      'dragon',        private.cfg('dragon'),
      'world_food',    private.cfg('world_food'),
      'player_levels', private.cfg('player_levels')));
end $$;

create or replace function public.get_world() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid();
begin
  perform private.ensure_account(v_uid);
  perform private.ensure_dragon_status(v_uid);
  perform private.apply_dragon_decay(v_uid);
  return jsonb_build_object(
    'server_now',          now(),
    'total_focus_minutes', (select total_focus_minutes from public.profiles where user_id = v_uid),
    'coins',               (select coins from public.wallets where user_id = v_uid),
    'player',              public.get_player(),
    'hatchery_slots',      private.hatchery_slots(v_uid),
    'dragon_capacity',     private.dragon_capacity(v_uid),
    'islands_unlocked',    coalesce((select jsonb_agg(island_key)
                                     from public.islands where user_id = v_uid), '[]'::jsonb),
    'buildings',           coalesce((select jsonb_agg(to_jsonb(b) - 'user_id' order by b.created_at, b.id)
                                     from public.buildings b where user_id = v_uid), '[]'::jsonb),
    'eggs',                coalesce((select jsonb_agg(to_jsonb(e) - 'user_id' order by e.created_at, e.id)
                                     from public.eggs e
                                     where user_id = v_uid and status <> 'hatched'), '[]'::jsonb),
    'dragons',             coalesce((select jsonb_agg(to_jsonb(d) - 'user_id' order by d.created_at, d.id)
                                     from public.dragons d where user_id = v_uid), '[]'::jsonb),
    'dragon_status',       coalesce((select jsonb_agg(to_jsonb(s) - 'user_id')
                                     from public.dragon_status s where s.user_id = v_uid), '[]'::jsonb),
    'catalog', jsonb_build_object(
      'eggs',          private.cfg('eggs'),
      'buildings',     private.cfg('buildings'),
      'islands',       private.cfg('islands'),
      'species',       private.cfg('species'),
      'world',         private.cfg('world'),
      'world_food',    private.cfg('world_food'),
      'crops',         private.cfg('crops'),
      'dragon',        private.cfg('dragon'),
      'player_levels', private.cfg('player_levels')));
end $$;

-- ============================================================
-- 8. Grants
-- ============================================================
do $$ declare f text; begin
  foreach f in array array[
    'public.plant_crop(uuid,uuid,int,text)',
    'public.harvest_crop(uuid,uuid,int)',
    'public.sell_food(uuid,text,int)',
    'public.buy_food(uuid,text,int)',
    'public.gem_food(uuid)',
    'public.feed_dragon(uuid,uuid,text)',
    'public.pet_dragon(uuid,uuid)',
    'public.evolve_dragon(uuid,uuid)',
    'public.hatch_egg(uuid,uuid)',
    'public.recall_building(uuid,uuid)',
    'public.claim_income(uuid)',
    'public.get_player()',
    'public.get_farm()',
    'public.get_world()'
  ] loop
    begin
      execute format('revoke all on function %s from public, anon, authenticated', f);
      execute format('grant execute on function %s to authenticated', f);
    exception when undefined_function then null;
    end;
  end loop;
end $$;

-- ============================================================
-- 9. Verification (optional — remove for silent run)
-- ============================================================
do $$ declare t text; begin
  foreach t in array array['farm_plots','food_inventory','dragon_status'] loop
    if not exists (select 1 from information_schema.tables
                    where table_schema = 'public' and table_name = t) then
      raise exception 'missing table %', t;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name='profiles' and column_name='player_xp') then
    raise exception 'missing profiles.player_xp';
  end if;
  raise notice 'OK: farm + dragon care migrated.';
end $$;