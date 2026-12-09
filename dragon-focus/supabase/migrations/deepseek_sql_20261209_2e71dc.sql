-- 20261208000007_player_progression_and_crop_feed.sql
-- Player XP/level + per-crop dragon XP + per-crop hunger + income_fraction.
-- Replaces feed_dragon, pet_dragon, harvest_crop, evolve_dragon, focus_complete,
-- claim_income, get_world, get_farm; adds get_player.

-- ============================================================
-- 1. Schema
-- ============================================================
alter table public.profiles
  add column if not exists player_xp    bigint   not null default 0 check (player_xp >= 0),
  add column if not exists player_level smallint not null default 1 check (player_level between 1 and 99);
create index if not exists profiles_level on public.profiles (player_level desc, player_xp desc);

alter table public.dragon_status
  add column if not exists income_fraction numeric(12,6) not null default 0
    check (income_fraction >= 0 and income_fraction < 1);

-- ============================================================
-- 2. Config
-- ============================================================
insert into public.game_config(key, value) values
 ('player_levels', $cfg${"max_level":99,"curve":{"type":"linear","base":100,"step":50}}$cfg$::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

-- Per-crop: player XP on harvest (xp), dragon XP on feed (dragon_xp), hunger restored (hunger).
update public.game_config
   set value = jsonb_build_object(
     'corn',  jsonb_build_object('seed',3, 'minutes',5,  'xp',8,  'dragon_xp',2,  'hunger',20, 'sell',2,  'name','Bắp'),
     'rice',  jsonb_build_object('seed',6, 'minutes',10, 'xp',14, 'dragon_xp',3,  'hunger',22, 'sell',3,  'name','Lúa'),
     'veg',   jsonb_build_object('seed',9, 'minutes',15, 'xp',20, 'dragon_xp',4,  'hunger',25, 'sell',4,  'name','Rau'),
     'fruit', jsonb_build_object('seed',15,'minutes',30, 'xp',35, 'dragon_xp',6,  'hunger',30, 'sell',6,  'name','Trái cây'),
     'fish',  jsonb_build_object('seed',22,'minutes',45, 'xp',50, 'dragon_xp',8,  'hunger',36, 'sell',9,  'name','Cá'),
     'magic', jsonb_build_object('seed',35,'minutes',60, 'xp',80, 'dragon_xp',12, 'hunger',50, 'sell',14, 'name','Thức ăn phép'),
     'spicy', jsonb_build_object('seed',12,'minutes',25, 'xp',30, 'dragon_xp',5,  'hunger',28, 'sell',5,  'name','Đồ cay'),
     'aqua',  jsonb_build_object('seed',18,'minutes',40, 'xp',45, 'dragon_xp',7,  'hunger',33, 'sell',8,  'name','Thủy sản')
   ),
   updated_at = now()
 where key = 'crops';

-- ============================================================
-- 3. Helpers
-- ============================================================
create or replace function private.player_xp_threshold(p_level int) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    sum(coalesce((private.cfg('player_levels')->'curve'->>'base')::int, 100)
        + coalesce((private.cfg('player_levels')->'curve'->>'step')::int, 50) * (l - 1)),
    0)::bigint
  from generate_series(1, greatest(0, p_level - 1)) l
$$;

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
    v_lvl := v_lvl + 1;
    v_gained := v_gained + 1;
  end loop;
  update public.profiles set player_level = v_lvl, player_xp = v_xp where user_id = p_uid;
  return jsonb_build_object('level', v_lvl, 'xp', v_xp, 'levels_gained', v_gained);
end $$;

create or replace function private.grant_dragon_xp(p_uid uuid, p_dragon uuid, p_amount int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_dcfg jsonb := private.cfg('dragon');
  v_max int := coalesce((v_dcfg->>'max_level')::int, 30);
  v_base int := coalesce((v_dcfg->'xp_curve'->>'base')::int, 20);
  v_step int := coalesce((v_dcfg->'xp_curve'->>'step')::int, 20);
  v_d public.dragons; v_before int;
begin
  select * into v_d from public.dragons where id = p_dragon and user_id = p_uid for update;
  if not found then perform private.fail('not_found'); end if;
  v_before := v_d.level;
  update public.dragons set xp = xp + greatest(0, coalesce(p_amount, 0)) where id = v_d.id returning * into v_d;
  while v_d.level < v_max and v_d.xp >= private.xp_threshold(v_d.level + 1, v_base, v_step) loop
    update public.dragons set level = level + 1 where id = v_d.id returning * into v_d;
  end loop;
  return jsonb_build_object('level', v_d.level, 'xp', v_d.xp, 'levels_gained', v_d.level - v_before);
end $$;

-- ============================================================
-- 4. RPCs: feed, pet, harvest, evolve, focus_complete, claim_income
-- ============================================================

-- Feeding uses per-crop dragon_xp and per-crop hunger. Player also gains XP.
create or replace function public.feed_dragon(p_key uuid, p_dragon uuid, p_crop text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := concat_ws('|', p_dragon, p_crop);
  v_prev jsonb; v_d public.dragons;
  v_cfg jsonb := private.crop_cfg(p_crop);
  v_dcfg jsonb := private.cfg('dragon');
  v_have int; v_hunger smallint; v_res jsonb;
  v_xp_res jsonb; v_dragon_xp int; v_hunger_gain int;
  v_player_xp jsonb; v_player_amount int;
begin
  v_prev := private.cmd_begin(p_key, 'feed_dragon', v_prm);
  if v_prev is not null then return v_prev; end if;
  if v_cfg is null then perform private.fail('unknown_crop'); end if;

  select * into v_d from public.dragons where id = p_dragon and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;

  select quantity into v_have from public.food_inventory
   where user_id = v_uid and crop = p_crop for update;
  if coalesce(v_have, 0) < 1 then perform private.fail('insufficient_food'); end if;

  perform private.ensure_dragon_status(v_uid);
  update public.food_inventory set quantity = quantity - 1, version = version + 1
   where user_id = v_uid and crop = p_crop;

  v_dragon_xp := coalesce((v_cfg->>'dragon_xp')::int,
                          (v_dcfg->>'feed_xp')::int, 2);
  v_hunger_gain := coalesce((v_cfg->>'hunger')::int,
                            (v_dcfg->>'feed_hunger')::int, 25);

  v_xp_res := private.grant_dragon_xp(v_uid, v_d.id, v_dragon_xp);

  update public.dragon_status
     set hunger    = least(100, hunger + v_hunger_gain),
         happiness = least(100, happiness + 2),
         energy    = least(100, energy + 1),
         last_fed_at = now()
   where dragon_id = v_d.id
   returning hunger into v_hunger;

  v_player_amount := greatest(1, v_dragon_xp / 2);
  v_player_xp := private.grant_player_xp(v_uid, v_player_amount);

  select * into v_d from public.dragons where id = v_d.id;

  v_res := jsonb_build_object(
    'dragon',       to_jsonb(v_d) - 'user_id',
    'hunger',       v_hunger,
    'crop',         p_crop,
    'dragon_xp',    v_dragon_xp,
    'leveled_up',   (v_xp_res->>'levels_gained')::int > 0,
    'dragon_level', v_xp_res->'level',
    'player',       v_player_xp,
    'server_now',   now()
  );
  perform private.cmd_end(p_key, 'feed_dragon', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.pet_dragon(p_key uuid, p_dragon uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := p_dragon::text;
  v_prev jsonb; v_d public.dragons; v_s public.dragon_status;
  v_dcfg jsonb := private.cfg('dragon');
  v_cooldown int := coalesce((v_dcfg->>'pet_cooldown_s')::int, 30);
  v_xp_res jsonb; v_player_xp jsonb; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'pet_dragon', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into v_d from public.dragons where id = p_dragon and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  perform private.ensure_dragon_status(v_uid);
  select * into v_s from public.dragon_status where dragon_id = v_d.id for update;
  if v_s.last_pet_at is not null and now() - v_s.last_pet_at < make_interval(secs => v_cooldown) then
    perform private.fail('pet_cooldown');
  end if;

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
    'server_now', now()
  );
  perform private.cmd_end(p_key, 'pet_dragon', v_prm, v_res);
  return v_res;
end $$;

-- Harvest grants player XP proportional to what was actually stored.
-- If storage was full and nothing came in, no XP (the crop was wasted).
create or replace function public.harvest_crop(p_key uuid, p_building uuid, p_plot int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := concat_ws('|', p_building, p_plot);
  v_prev jsonb; v_plot public.farm_plots; v_cfg jsonb; v_lvl int; v_yield int;
  v_cap int; v_used int; v_take int; v_res jsonb;
  v_crop_xp int; v_gained_xp int; v_player_xp jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'harvest_crop', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into v_plot from public.farm_plots
   where user_id = v_uid and building_id = p_building and plot_index = p_plot and harvested_at is null
   for update;
  if not found then perform private.fail('not_found'); end if;
  if now() < v_plot.ready_at then perform private.fail('not_ready'); end if;
  v_lvl := private.farm_levels(v_uid, p_building);
  if v_lvl = 0 then perform private.fail('not_found'); end if;
  v_cfg := private.crop_cfg(v_plot.crop);

  v_yield := floor(coalesce((private.cfg('world_food')->>'harvest_yield_base')::numeric, 10)
                  * (1 + coalesce((private.cfg('world_food')->>'harvest_yield_per_farm_level')::numeric, 0.2) * (v_lvl - 1)));
  v_cap := private.food_cap(v_uid);
  v_used := private.food_used(v_uid);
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
    'server_now',     now()
  );
  perform private.cmd_end(p_key, 'harvest_crop', v_prm, v_res);
  return v_res;
end $$;

-- Evolution restores the dragon and grants player XP.
create or replace function public.evolve_dragon(p_key uuid, p_dragon uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := p_dragon::text;
  v_prev jsonb; v_d public.dragons;
  v_dcfg jsonb := private.cfg('dragon');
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
  update public.dragon_status set hunger = 100, happiness = 100, energy = 100
   where dragon_id = v_d.id;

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

-- Focus rewards player XP at 1 per minute.
create or replace function public.focus_complete(p_key uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid(); v_prm text := p_session::text; v_prev jsonb;
  s public.focus_sessions; v_cfg jsonb := private.cfg('focus');
  v_el bigint; v_min int; v_tz text; v_day date; v_prior int; v_first boolean;
  v_coins int; v_bonus int; v_streak int; v_last date; v_total int; v_res jsonb; v_player_xp jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'focus_complete', v_prm);
  if v_prev is not null then return v_prev; end if;
  perform private.settle_focus(v_uid);
  select * into s from public.focus_sessions where id = p_session and user_id = v_uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if s.state not in ('running','paused') then raise exception 'invalid_state' using errcode = 'P0001'; end if;
  v_el := private.focus_elapsed_ms(s);
  if v_el < s.planned_seconds * 1000::bigint - coalesce((v_cfg->>'complete_tolerance_ms')::int, 2000) then
    raise exception 'not_finished' using errcode = 'P0001';
  end if;
  v_min := s.planned_seconds / 60;

  select timezone, streak, last_focus_date into v_tz, v_streak, v_last
    from public.profiles where user_id = v_uid for update;
  v_day := (now() at time zone v_tz)::date;
  select coalesce(sum(credited_minutes), 0), count(*) = 0 into v_prior, v_first
    from public.focus_transactions where user_id = v_uid and local_date = v_day;

  v_coins := v_min * coalesce((v_cfg->>'reward_per_minute')::int, 1);
  v_bonus := 0;

  update public.focus_sessions
     set state = 'completed', accrued_ms = v_el, last_resume_at = null,
         pause_reason = null, ended_at = now(), credited_minutes = v_min
   where id = s.id returning * into s;

  insert into public.focus_transactions(user_id, session_id, credited_minutes, coins_awarded, bonus_coins, local_date)
  values (v_uid, s.id, v_min, v_coins, v_bonus, v_day);

  perform private.wallet_apply(v_uid, 'coins', v_coins, 'focus_reward', 'focus_session', s.id::text, p_key);
  perform private.wallet_apply(v_uid, 'coins', v_bonus, 'daily_bonus',  'date',          v_day::text, p_key);

  v_streak := case when v_last = v_day then v_streak
                   when v_last = v_day - 1 then v_streak + 1
                   else 1 end;

  update public.profiles
     set total_focus_minutes = total_focus_minutes + v_min,
         streak = v_streak,
         last_focus_date = v_day
   where user_id = v_uid returning total_focus_minutes into v_total;

  perform private.unlock_islands(v_uid);
  perform private.apply_focus_boost(v_uid, v_min);
  v_player_xp := private.grant_player_xp(v_uid, v_min);

  v_res := jsonb_build_object(
    'session',             private.session_json(s),
    'credited_minutes',    v_min,
    'coins_awarded',       v_coins,
    'bonus_coins',         v_bonus,
    'total_focus_minutes', v_total,
    'streak',              v_streak,
    'coins',               (select coins from public.wallets where user_id = v_uid),
    'player',              v_player_xp,
    'server_now',          now()
  );
  perform private.cmd_end(p_key, 'focus_complete', v_prm, v_res);
  return v_res;
end $$;

-- Passive income claim with sub-coin fraction tracking and cap-safe rewind.
create or replace function public.claim_income(p_key uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_prm text := 'all';
  v_prev jsonb;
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

    if v_rewind_s = 0 then
      v_new_frac := v_pool - v_raw_gain;
    end if;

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
    'server_now',         now()
  );
  perform private.cmd_end(p_key, 'claim_income', v_prm, v_res);
  return v_res;
end $$;

-- ============================================================
-- 5. Snapshots
-- ============================================================
create or replace function public.get_player() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_lvl int; v_xp bigint; v_cur bigint; v_next bigint;
begin
  select player_level, player_xp into v_lvl, v_xp from public.profiles where user_id = v_uid;
  v_cur  := private.player_xp_threshold(v_lvl);
  v_next := private.player_xp_threshold(v_lvl + 1);
  return jsonb_build_object(
    'level',               v_lvl,
    'xp',                  v_xp,
    'xp_into_level',       v_xp - v_cur,
    'xp_for_next_level',   v_next - v_cur,
    'total_focus_minutes', (select total_focus_minutes from public.profiles where user_id = v_uid),
    'server_now',          now()
  );
end $$;

create or replace function public.get_farm() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid();
begin
  perform private.ensure_account(v_uid);
  perform private.ensure_dragon_status(v_uid);
  return jsonb_build_object(
    'server_now', now(),
    'coins',      (select coins from public.wallets where user_id = v_uid),
    'gems',       (select gems  from public.wallets where user_id = v_uid),
    'player',     public.get_player(),
    'food_cap',   private.food_cap(v_uid),
    'food_used',  private.food_used(v_uid),
    'food',       coalesce((select jsonb_object_agg(crop, quantity) from public.food_inventory where user_id = v_uid), '{}'::jsonb),
    'plots',      coalesce((select jsonb_agg(to_jsonb(p) - 'user_id' order by p.building_id, p.plot_index)
                            from public.farm_plots p where p.user_id = v_uid and p.harvested_at is null), '[]'::jsonb),
    'dragon_status', coalesce((select jsonb_agg(to_jsonb(s) - 'user_id')
                               from public.dragon_status s where s.user_id = v_uid), '[]'::jsonb),
    'catalog', jsonb_build_object(
      'crops',      private.cfg('crops'),
      'dragon',     private.cfg('dragon'),
      'world_food', private.cfg('world_food'),
      'player_levels', private.cfg('player_levels')
    )
  );
end $$;

create or replace function public.get_world() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid();
begin
  perform private.ensure_account(v_uid);
  return jsonb_build_object(
    'server_now',         now(),
    'total_focus_minutes',(select total_focus_minutes from public.profiles where user_id = v_uid),
    'coins',              (select coins from public.wallets where user_id = v_uid),
    'player',             public.get_player(),
    'hatchery_slots',     private.hatchery_slots(v_uid),
    'dragon_capacity',    private.dragon_capacity(v_uid),
    'islands_unlocked',   coalesce((select jsonb_agg(island_key) from public.islands where user_id = v_uid), '[]'::jsonb),
    'buildings',          coalesce((select jsonb_agg(to_jsonb(b) - 'user_id' order by b.created_at, b.id)
                                    from public.buildings b where user_id = v_uid), '[]'::jsonb),
    'eggs',               coalesce((select jsonb_agg(to_jsonb(e) - 'user_id' order by e.created_at, e.id)
                                    from public.eggs e where user_id = v_uid and status <> 'hatched'), '[]'::jsonb),
    'dragons',            coalesce((select jsonb_agg(to_jsonb(d) - 'user_id' order by d.created_at, d.id)
                                    from public.dragons d where user_id = v_uid), '[]'::jsonb),
    'dragon_status',      coalesce((select jsonb_agg(to_jsonb(s) - 'user_id')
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
      'player_levels', private.cfg('player_levels')
    )
  );
end $$;

-- ============================================================
-- 6. Grants
-- ============================================================
do $$ declare f text; begin
  foreach f in array array[
    'public.get_player()',
    'public.get_farm()',
    'public.get_world()',
    'public.feed_dragon(uuid,uuid,text)',
    'public.pet_dragon(uuid,uuid)',
    'public.harvest_crop(uuid,uuid,int)',
    'public.evolve_dragon(uuid,uuid)',
    'public.focus_complete(uuid,uuid)',
    'public.claim_income(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;