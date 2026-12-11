-- Allowed foods per species are enforced on the server (the client list is only a hint).
insert into public.game_config(key, value) values ('species_foods', $cfg${
 "fire":["spicy"],"water":["fish","aqua"],"leaf":["corn","rice","veg","fruit"],"storm":["spicy","fruit"],
 "light":["magic","fruit"],"shadow":["magic","fish"],"earth":["veg","corn"],"ice":["fish","fruit"],
 "corn":["corn"],"rice":["rice"],"omni":["corn","rice","veg","fruit","fish","magic","spicy","aqua"]}$cfg$::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

alter function public.feed_dragon(uuid, uuid, text) set schema private;
alter function private.feed_dragon(uuid, uuid, text) rename to feed_dragon_core;

create or replace function public.feed_dragon(p_key uuid, p_dragon uuid, p_crop text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_sp text;
begin
  select species into v_sp from public.dragons where id = p_dragon and user_id = v_uid;
  if v_sp is not null and not (coalesce(private.cfg('species_foods')->v_sp, '[]'::jsonb) ? p_crop) then
    perform private.fail('food_not_allowed');
  end if;
  return private.feed_dragon_core(p_key, p_dragon, p_crop);
end $$;
revoke all on function public.feed_dragon(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.feed_dragon(uuid, uuid, text) to authenticated;

-- Two defects found by tests/module4_farm_care_test.py, patched on the live definitions:
-- 1) evolve_dragon updated a column that does not exist (dragons.version), so no dragon could ever evolve.
-- 2) harvest used a linear +20%/level (level 5 = 18), the design is 100/120/140/170/200%.
update public.game_config set value = value || '{"yield_mult":[1,1.2,1.4,1.7,2]}'::jsonb where key = 'world_food';
do $$ declare d text; n text; begin
  d := pg_get_functiondef('public.evolve_dragon(uuid,uuid)'::regprocedure);
  n := replace(d, ', version = coalesce(version, 0) + 1', '');
  if n = d then raise exception 'evolve_dragon patch did not match'; end if; execute n;
  d := pg_get_functiondef('public.harvest_crop(uuid,uuid,integer)'::regprocedure);
  n := regexp_replace(d, 'v_yield := floor\([^;]*\);', 'v_yield := floor(coalesce((private.cfg(''world_food'')->>''harvest_yield_base'')::numeric, 10) * coalesce((private.cfg(''world_food'')->''yield_mult''->>(least(v_lvl, 5) - 1))::numeric, 1));');
  if n = d then raise exception 'harvest_crop patch did not match'; end if; execute n;
end $$;

-- 3) Selling 10 units paid 2-14 Coins per unit while a seed cost 3-35 for 10 units: planting was a money printer.
--    Selling now returns 40% of the seed price per 10 units (same rule as the offline game), so it can never profit.
do $$ declare d text; n text; begin
  d := pg_get_functiondef('public.sell_food(uuid,text,integer)'::regprocedure);
  n := regexp_replace(d, 'v_coins := \(v_cfg->>''sell''\)::bigint \* p_qty;', 'v_coins := floor((v_cfg->>''seed'')::numeric * 0.04 * p_qty);');
  if n = d then raise exception 'sell_food patch did not match'; end if; execute n;
end $$;
