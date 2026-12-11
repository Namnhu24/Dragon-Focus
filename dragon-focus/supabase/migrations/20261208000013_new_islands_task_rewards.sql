-- Dragon Focus: 3 new islands, task completion rewards (+1 Coin, max 5 rewarded tasks per local day), per-user timezone.

-- ===== 1. New islands (geometry + blocked tiles must match the prototype's ISL list) =====
update public.game_config set value = value || $cfg$[
 {"key":"D","need":1800,"x":25,"y":0,"w":8,"h":8,"blocked":[[25,0],[32,0],[32,7],[25,7],[28,3],[29,4],[29,5],[30,4],[30,5]]},
 {"key":"L","need":2600,"x":18,"y":9,"w":8,"h":8,"blocked":[[18,9],[25,16],[25,9],[18,16],[21,12],[22,12],[21,13],[22,13],[23,14]]},
 {"key":"C","need":3600,"x":0,"y":16,"w":8,"h":8,"blocked":[[0,16],[7,16],[0,23],[7,23],[3,19]]}
]$cfg$::jsonb, updated_at = now()
where key = 'islands' and not (value @> '[{"key":"D"}]'::jsonb);

-- ===== 2. Config =====
insert into public.game_config(key, value) values ('tasks', '{"reward_coins":1,"daily_cap":5}'::jsonb) on conflict (key) do nothing;

-- ===== 3. Timezone (decides where "today" starts for the daily task cap and the Focus stats) =====
alter table public.profiles add column if not exists timezone_changed_at timestamptz;

create or replace function public.set_timezone(p_tz text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); p public.profiles;
begin
  if p_tz is null or not exists (select 1 from pg_timezone_names where name = p_tz) then perform private.fail('invalid_timezone'); end if;
  select * into p from public.profiles where user_id = v_uid for update;
  if p.timezone = p_tz then return p.timezone; end if;
  -- one change per 24 h: shifting the day boundary back and forth must not reset the daily cap
  if p.timezone_changed_at is not null and now() - p.timezone_changed_at < interval '24 hours' then perform private.fail('timezone_locked'); end if;
  update public.profiles set timezone = p_tz, timezone_changed_at = now() where user_id = v_uid;
  return p_tz;
end $$;

-- ===== 4. Task rewards =====
create or replace function private.task_rewards_today(p_uid uuid) returns int language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int from public.game_transactions g, public.profiles p
  where p.user_id = p_uid and g.user_id = p_uid and g.type = 'task_reward'
    and (g.created_at at time zone p.timezone)::date = (now() at time zone p.timezone)::date $$;

create or replace function public.task_reward_status() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_cfg jsonb := private.cfg('tasks');
begin
  perform private.ensure_account(v_uid);
  return jsonb_build_object('rewarded_today', private.task_rewards_today(v_uid), 'daily_cap', (v_cfg->>'daily_cap')::int, 'reward_coins', (v_cfg->>'reward_coins')::int, 'server_now', now());
end $$;

-- The player completes a task (the row is marked done), then claims. One reward per task for ever; at most daily_cap per local day.
create or replace function public.claim_task_reward(p_key uuid, p_task uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := p_task::text; v_prev jsonb; v_cfg jsonb := private.cfg('tasks'); t public.tasks;
  v_cap int := coalesce((v_cfg->>'daily_cap')::int, 5); v_amt bigint := coalesce((v_cfg->>'reward_coins')::bigint, 1); v_n int; v_reason text; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'claim_task_reward', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into t from public.tasks where id = p_task and user_id = v_uid for update;       -- other users' tasks are "not found"
  if not found then perform private.fail('not_found'); end if;
  if not t.done then perform private.fail('task_not_done'); end if;
  v_n := private.task_rewards_today(v_uid);
  if exists (select 1 from public.game_transactions where user_id = v_uid and type = 'task_reward' and ref_type = 'task' and ref_id = t.id::text) then
    v_reason := 'already_rewarded';
  elsif v_n >= v_cap then
    v_reason := 'daily_cap';
  else
    perform private.wallet_apply(v_uid, 'coins', v_amt, 'task_reward', 'task', t.id::text, p_key);
    v_reason := 'paid'; v_n := v_n + 1;
  end if;
  v_res := jsonb_build_object('task_id', t.id, 'rewarded', v_reason = 'paid', 'reason', v_reason, 'coins_awarded', case when v_reason = 'paid' then v_amt else 0 end,
    'rewarded_today', v_n, 'daily_cap', v_cap, 'coins', (select coins from public.wallets where user_id = v_uid), 'server_now', now());
  perform private.cmd_end(p_key, 'claim_task_reward', v_prm, v_res);
  return v_res;
end $$;

do $$ declare f text; begin
  foreach f in array array['public.set_timezone(text)','public.task_reward_status()','public.claim_task_reward(uuid,uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
