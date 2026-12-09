-- 20261208000009_farm_upgrade_and_income_init.sql
-- Fixes runtime issues discovered when connecting Module 3 (farm, market, dragon care & income):
--  1. public.dragons lacked the `version` column referenced by evolve_dragon in 00008; also preserve cumulative XP on evolve.
--  2. game_transactions_once requires unique ref_id per transaction; repeatable wallet actions
--     (plant_crop, sell_food, buy_food, gem_food, claim_income) now include p_key in ref_id (still idempotent via cmd_begin/cmd_end).
--  3. dragon_status.last_income_at defaults to now() and is backfilled so newly hatched dragons accrue income immediately.
--  4. upgrade_building supports farm upgrades using both coins and world_food.farm_upgrade_food.

alter table public.dragons
  add column if not exists version bigint not null default 0;

alter table public.dragon_status
  alter column last_income_at set default now();

update public.dragon_status
   set last_income_at = coalesce(last_income_at, updated_at, now())
 where last_income_at is null;

create or replace function private.ensure_dragon_status(p_uid uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.dragon_status(dragon_id, user_id, last_income_at)
  select d.id, d.user_id, now() from public.dragons d
  where d.user_id = p_uid
    and not exists (select 1 from public.dragon_status s where s.dragon_id = d.id)
  on conflict do nothing $$;

create or replace function public.upgrade_building(p_key uuid, p_building uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid(); v_prm text := p_building::text; v_prev jsonb;
  b public.buildings; v_cat jsonb; v_cost bigint; v_res jsonb;
  v_req jsonb; v_crop text; v_qty int; v_have int;
begin
  v_prev := private.cmd_begin(p_key, 'upgrade_building', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into b from public.buildings where id = p_building and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  v_cat := private.cfg('buildings') -> b.type;
  if v_cat->>'max' is null or b.level >= (v_cat->>'max')::int then perform private.fail('max_level'); end if;
  v_cost := coalesce((v_cat->'ups'->>(b.level - 1))::bigint, (v_cat->>'up')::bigint * b.level);
  if v_cost is null then perform private.fail('not_upgradable'); end if;
  if coalesce((v_cat->>'needs_food')::boolean, false) then
    v_req := private.cfg('world_food')->'farm_upgrade_food'->(b.level - 1);
    if v_req is not null then
      v_crop := v_req->>0;
      v_qty := (v_req->>1)::int;
      select quantity into v_have from public.food_inventory where user_id = v_uid and crop = v_crop for update;
      if coalesce(v_have, 0) < v_qty then perform private.fail('insufficient_food'); end if;
      update public.food_inventory set quantity = quantity - v_qty, version = version + 1
       where user_id = v_uid and crop = v_crop;
    end if;
  end if;
  perform private.wallet_apply(v_uid, 'coins', -v_cost, 'building_upgrade', 'building', b.id::text || ':' || (b.level + 1), p_key);
  update public.buildings set level = level + 1, version = version + 1 where id = b.id returning * into b;
  v_res := jsonb_build_object('building', to_jsonb(b) - 'user_id', 'cost', v_cost, 'coins', (select coins from public.wallets where user_id = v_uid));
  perform private.cmd_end(p_key, 'upgrade_building', v_prm, v_res);
  return v_res;
end $$;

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
    'seed_purchase', 'farm', p_building::text || ':' || p_plot || ':' || p_key::text, p_key);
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
  perform private.wallet_apply(v_uid, 'coins', v_coins, 'food_sale', 'food', p_crop || ':' || p_key::text, p_key);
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
  perform private.wallet_apply(v_uid, 'coins', -v_cost, 'food_purchase', 'food', p_crop || ':' || p_key::text, p_key);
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
  perform private.wallet_apply(v_uid, 'gems', -v_cost, 'gem_food', 'food', 'magic:' || p_key::text, p_key);
  insert into public.food_inventory(user_id, crop, quantity) values (v_uid, 'magic', v_amount)
  on conflict (user_id, crop) do update
    set quantity = public.food_inventory.quantity + excluded.quantity,
        version  = public.food_inventory.version + 1;
  v_res := jsonb_build_object('gems', (select gems from public.wallets where user_id = v_uid),
                              'food', v_amount, 'crop', 'magic');
  perform private.cmd_end(p_key, 'gem_food', v_prm, v_res);
  return v_res;
end $$;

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
    perform private.wallet_apply(v_uid, 'coins', v_paid, 'dragon_income', 'day', v_day::text || ':' || p_key::text, p_key);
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
  update public.dragons set evolution = v_next, version = coalesce(version, 0) + 1
   where id = v_d.id returning * into v_d;
  perform private.ensure_dragon_status(v_uid);
  update public.dragon_status set hunger = 100, happiness = 100 where dragon_id = v_d.id;
  v_player_xp := private.grant_player_xp(v_uid, 50 * v_next);
  v_res := jsonb_build_object(
    'dragon',     to_jsonb(v_d) - 'user_id',
    'evolution',  v_d.evolution,
    'cost',       v_cost,
    'player',     v_player_xp,
    'server_now', now()
  );
  perform private.cmd_end(p_key, 'evolve_dragon', v_prm, v_res);
  return v_res;
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'public.upgrade_building(uuid,uuid)',
    'public.plant_crop(uuid,uuid,int,text)',
    'public.sell_food(uuid,text,int)',
    'public.buy_food(uuid,text,int)',
    'public.gem_food(uuid)',
    'public.claim_income(uuid)',
    'public.evolve_dragon(uuid,uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
