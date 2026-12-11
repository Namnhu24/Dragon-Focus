-- Module 5: farm upgrades paid in food, server-side feed rule (hunger < 90), income preview, achievements.
update public.game_config set value = value || '{"farm_upgrade_food":[["corn",10],["rice",15],["veg",20],["fruit",20]]}'::jsonb where key = 'world_food';
update public.game_config set value = value || '{"feed_max_hunger":90}'::jsonb where key = 'dragon';
insert into public.game_config(key, value) values ('achievements', $cfg${
 "t100":{"gems":5,"minutes":100},"t500":{"gems":10,"minutes":500},"t1500":{"gems":20,"minutes":1500},"t3000":{"gems":30,"minutes":3000},
 "s7":{"gems":10},"d5":{"gems":10},"adult":{"gems":15}}$cfg$::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

create or replace function private.upgrade_food(p_uid uuid, p_level int) returns void language plpgsql as $$
declare v jsonb := private.cfg('world_food')->'farm_upgrade_food'->(p_level - 1);
begin
  if v is null then return; end if;
  update public.food_inventory set quantity = quantity - (v->>1)::int
   where user_id = p_uid and crop = v->>0 and quantity >= (v->>1)::int;
  if not found then perform private.fail('insufficient_food'); end if;
end $$;

do $$ declare d text; n text; begin
  -- farm upgrade: take the food, in the same transaction as the Coins
  d := pg_get_functiondef('public.upgrade_building(uuid,uuid)'::regprocedure);
  n := replace(d, 'then perform private.fail(''upgrade_needs_food_module''); end if;', 'then perform private.upgrade_food(v_uid, b.level); end if;');
  if n = d then raise exception 'upgrade_building patch did not match'; end if; execute n;
  -- feed rule: refuse when hunger >= feed_max_hunger (90), same as the offline game
  d := pg_get_functiondef('private.feed_dragon_core(uuid,uuid,text)'::regprocedure);
  n := regexp_replace(d, '>= 100', '>= coalesce((private.cfg(''dragon'')->>''feed_max_hunger'')::int, 100)');
  if n = d then raise exception 'feed_dragon_core patch did not match'; end if; execute n;
end $$;

-- What claim_income would pay right now: run it in a sub-transaction and roll it back.
create function private.income_preview() returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare r jsonb;
begin
  begin
    r := public.claim_income(gen_random_uuid());
    raise exception 'preview' using errcode = 'P0099';
  exception when others then
    if sqlstate <> 'P0099' then r := null; end if;
  end;
  return coalesce((r->>'paid')::bigint, 0);
end $$;
alter function public.get_farm() set schema private;
alter function private.get_farm() rename to get_farm_core;
create function public.get_farm() returns jsonb language sql security definer set search_path = public, pg_temp as $$
  select private.get_farm_core() || jsonb_build_object('income_pending', private.income_preview())
$$;
revoke all on function public.get_farm() from public, anon, authenticated;
grant execute on function public.get_farm() to authenticated;

-- Achievements: evaluated on the server, paid once (unique row + unique ledger reference).
create function public.claim_achievements() returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_cfg jsonb := private.cfg('achievements'); v_p public.profiles; k text; v_new text[] := '{}'; v_ok boolean;
begin
  select * into v_p from public.profiles where user_id = v_uid;
  for k in select jsonb_object_keys(v_cfg) loop
    v_ok := case
      when v_cfg->k ? 'minutes' then v_p.total_focus_minutes >= (v_cfg->k->>'minutes')::int
      when k = 's7' then v_p.streak >= 7
      when k = 'd5' then (select count(distinct species) from public.dragons where user_id = v_uid) >= 5
      when k = 'adult' then exists (select 1 from public.dragons where user_id = v_uid and evolution >= 2)
      else false end;
    if v_ok then
      insert into public.achievements(user_id, achievement_key) values (v_uid, k) on conflict do nothing;
      if found then
        perform private.wallet_apply(v_uid, 'gems', (v_cfg->k->>'gems')::int, 'achievement', 'achievement', k, gen_random_uuid());
        v_new := v_new || k;
      end if;
    end if;
  end loop;
  return jsonb_build_object('earned', to_jsonb(v_new),
    'all', (select coalesce(jsonb_agg(achievement_key), '[]') from public.achievements where user_id = v_uid),
    'gems', (select gems from public.wallets where user_id = v_uid));
end $$;
revoke all on function public.claim_achievements() from public, anon, authenticated;
grant execute on function public.claim_achievements() to authenticated;
