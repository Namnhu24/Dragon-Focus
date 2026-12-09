-- 20261208000008_dragon_care_fixes.sql
-- Fixes and completes dragon care + farm:
--  1. income_rarity_mult config fixed (array -> object; now actually applies).
--  2. feed_dragon refuses to waste food on a full dragon (dragon_not_hungry).
--  3. grant_dragon_xp is a no-op at max level (no runaway xp).
--  4. hatch_egg creates the dragon_status row immediately.
--  5. recall_building refuses farms that still have crops (farm_has_crops).
--  6. Lazy hunger/happiness decay — no pg_cron; computed on read and before feed.
--  7. Dead "energy" column removed.
-- Replaces: feed_dragon, evolve_dragon, hatch_egg, recall_building,
--           grant_dragon_xp, get_player, get_farm, get_world.

-- ============================================================
-- 1. Config
-- ============================================================
update public.game_config
   set value = value || jsonb_build_object(
     'income_rarity_mult', jsonb_build_object(
       'common', 1, 'uncommon', 1.5, 'rare', 2,
       'epic', 3, 'legendary', 5, 'mythical', 8),
     'decay_period_seconds', 1800,
     'decay_amount', 1
   ),
   updated_at = now()
 where key = 'dragon';

-- ============================================================
-- 2. Schema
-- ============================================================
alter table public.dragon_status drop column if exists energy;
alter table public.dragon_status
  add column if not exists last_decay_at timestamptz not null default now(),
  add column if not exists decay_remainder_secs int not null default 0
    check (decay_remainder_secs >= 0);

-- ============================================================
-- 3. Helpers
-- ============================================================

-- Lazy decay: 1 hunger + 1 happiness per decay_period_seconds. Fractional time
-- is carried in decay_remainder_secs so it never drifts across calls.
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
    'server_now',   now()
  );
  perform private.cmd_end(p_key, 'feed_dragon', v_prm, v_res);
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
    'server_now', now()
  );
  perform private.cmd_end(p_key, 'evolve_dragon', v_prm, v_res);
  return v_res;
end $$;

-- ============================================================
-- 5. Hatch creates dragon_status; recall blocks farm with crops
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
    'server_now', now()
  );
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
-- 6. Snapshots (apply decay on read)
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
    'server_now',         now()
  );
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
      'player_levels', private.cfg('player_levels')
    )
  );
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
      'player_levels', private.cfg('player_levels')
    )
  );
end $$;

-- ============================================================
-- 7. Grants
-- ============================================================
do $$ declare f text; begin
  foreach f in array array[
    'public.get_player()',
    'public.get_farm()',
    'public.get_world()',
    'public.feed_dragon(uuid,uuid,text)',
    'public.evolve_dragon(uuid,uuid)',
    'public.hatch_egg(uuid,uuid)',
    'public.recall_building(uuid,uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;