-- 20261208000009_fix_ledger_refs.sql
-- BUG FIX: "duplicate key value violates unique constraint game_transactions_once".
-- game_transactions_once is UNIQUE (user_id, type, ref_type, ref_id, currency) so that ONE thing (one egg, one building)
-- can never be charged twice. Five farm/care RPCs used a ref_id that is NOT unique per action, so the 2nd time a player did
-- the same thing the ledger insert failed and the whole action was rolled back:
--   plant_crop    ref 'building:plot'   -> replanting a plot after harvest failed
--   sell_food     ref crop              -> selling the same crop a 2nd time failed
--   buy_food      ref crop              -> buying the same crop a 2nd time failed
--   gem_food      ref 'magic'           -> 2nd purchase failed
--   claim_income  ref day               -> 2nd income claim on the same day failed
-- Fix: make each ledger row's ref_id unique per command by appending the command's idempotency key (p_key).
-- Retrying the SAME command still returns the stored result (cmd_begin) and never charges twice.
-- create or replace keeps existing grants.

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

