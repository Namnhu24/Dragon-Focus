-- Dragon Focus, Module 1: server-side logic. Every public.* function below is SECURITY DEFINER,
-- takes the user from auth.uid() (never from parameters), and runs as ONE transaction.

create or replace function private.require_uid() returns uuid language plpgsql stable as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'unauthenticated' using errcode = 'P0001'; end if;
  return v;
end $$;

create or replace function private.cfg(p_key text) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select value from public.game_config where key = p_key $$;

-- Idempotency: the per-user advisory lock serialises one user's commands, so a retry always sees the stored response.
create or replace function private.cmd_begin(p_key uuid, p_fn text, p_params text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); r public.idempotency_keys;
begin
  if p_key is null then raise exception 'invalid_request' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  select * into r from public.idempotency_keys where user_id = v_uid and key = p_key;
  if found then
    if r.fn <> p_fn or r.request_hash <> md5(p_params) then
      raise exception 'idempotency_mismatch' using errcode = 'P0001';
    end if;
    return r.response;
  end if;
  return null;
end $$;

create or replace function private.cmd_end(p_key uuid, p_fn text, p_params text, p_response jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.idempotency_keys(user_id, key, fn, request_hash, response)
  values (private.require_uid(), p_key, p_fn, md5(p_params), p_response);
end $$;

-- The only way Coins/Gems ever change. Balance can never go negative; every change writes a ledger row.
create or replace function private.wallet_apply(p_uid uuid, p_cur text, p_amt bigint, p_type text, p_ref_type text, p_ref_id text, p_key uuid, p_legacy boolean default false)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_bal bigint;
begin
  if p_amt = 0 then return null; end if;
  if p_cur = 'coins' then
    update public.wallets set coins = coins + p_amt, version = version + 1 where user_id = p_uid and coins + p_amt >= 0 returning coins into v_bal;
  elsif p_cur = 'gems' then
    update public.wallets set gems = gems + p_amt, version = version + 1 where user_id = p_uid and gems + p_amt >= 0 returning gems into v_bal;
  else
    raise exception 'invalid_currency' using errcode = 'P0001';
  end if;
  if v_bal is null then raise exception 'insufficient_funds' using errcode = 'P0001'; end if;
  insert into public.game_transactions(user_id, currency, amount, balance_after, type, ref_type, ref_id, idempotency_key, is_legacy)
  values (p_uid, p_cur, p_amt, v_bal, p_type, p_ref_type, p_ref_id, p_key, p_legacy);
  return v_bal;
end $$;

create or replace function private.ensure_account(p_uid uuid, p_name text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n int; v_st jsonb := private.cfg('starter'); b jsonb;
begin
  insert into public.profiles(user_id, display_name)
  values (p_uid, coalesce(nullif(left(trim(p_name), 40), ''), 'Người chơi')) on conflict (user_id) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then return; end if;
  insert into public.wallets(user_id, coins, gems) values (p_uid, 0, 0) on conflict do nothing;
  perform private.wallet_apply(p_uid, 'coins', coalesce((v_st->>'coins')::bigint, 0), 'starter_grant', 'account', p_uid::text, null);
  perform private.wallet_apply(p_uid, 'gems', coalesce((v_st->>'gems')::bigint, 0), 'starter_grant', 'account', p_uid::text, null);
  insert into public.user_settings(user_id) values (p_uid) on conflict do nothing;
  insert into public.islands(user_id, island_key) values (p_uid, coalesce(v_st->>'island', 'S')) on conflict do nothing;
  for b in select value from jsonb_array_elements(coalesce(v_st->'buildings', '[]'::jsonb)) loop
    insert into public.buildings(user_id, island_key, type, grid_x, grid_y) values (p_uid, v_st->>'island', b->>'type', (b->>'x')::int, (b->>'y')::int);
  end loop;
end $$;

create or replace function private.on_auth_user_created() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.ensure_account(new.id, coalesce(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)));
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.on_auth_user_created();

create or replace function private.unlock_islands(p_uid uuid) returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.islands(user_id, island_key)
  select p_uid, e->>'key' from jsonb_array_elements(private.cfg('islands')) e
  where (e->>'need')::int <= (select total_focus_minutes from public.profiles where user_id = p_uid)
  on conflict do nothing $$;

-- Hook for Module 3 (farming): focus minutes speed up growing crops. No-op until then.
create or replace function private.apply_focus_boost(p_uid uuid, p_minutes int) returns void language sql as $$ select 1 $$;

create or replace function private.tier_total(p_x int, p_tiers jsonb) returns int language plpgsql immutable as $$
declare t jsonb; prev int := 0; tot int := 0;
begin
  for t in select value from jsonb_array_elements(p_tiers) loop
    tot := tot + greatest(0, least(p_x, (t->>'upto')::int) - prev) * (t->>'rate')::int;
    prev := (t->>'upto')::int;
  end loop;
  return tot;
end $$;

-- ===== Focus engine (server clock only) =====
-- Heartbeat policy: time counts only while heartbeats arrive. If the last heartbeat is older than the timeout,
-- the session becomes Paused and only the time up to that last heartbeat is kept.
create or replace function private.settle_focus(p_uid uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_to int := coalesce((private.cfg('focus')->>'heartbeat_timeout_s')::int, 120);
begin
  update public.focus_sessions set
    accrued_ms = accrued_ms + greatest(0, (extract(epoch from (last_heartbeat_at - last_resume_at)) * 1000)::bigint),
    state = 'paused', pause_reason = 'heartbeat_timeout', last_resume_at = null
  where user_id = p_uid and state = 'running' and now() - last_heartbeat_at > make_interval(secs => v_to);
end $$;

create or replace function private.focus_elapsed_ms(s public.focus_sessions) returns bigint language sql stable as $$
  select s.accrued_ms + case when s.state = 'running' then greatest(0, (extract(epoch from (least(now(), s.last_heartbeat_at) - s.last_resume_at)) * 1000)::bigint) else 0 end $$;

create or replace function private.session_json(s public.focus_sessions) returns jsonb language sql stable as $$
  select jsonb_build_object('id', s.id, 'state', s.state, 'task_id', s.task_id, 'planned_seconds', s.planned_seconds,
    'elapsed_ms', private.focus_elapsed_ms(s), 'remaining_ms', greatest(0, s.planned_seconds * 1000::bigint - private.focus_elapsed_ms(s)),
    'pause_reason', s.pause_reason, 'started_at', s.started_at, 'credited_minutes', s.credited_minutes, 'server_now', now()) $$;

create or replace function public.focus_start(p_key uuid, p_planned_minutes int, p_task_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := concat_ws('|', p_planned_minutes, p_task_id); v_prev jsonb; s public.focus_sessions;
begin
  v_prev := private.cmd_begin(p_key, 'focus_start', v_prm);
  if v_prev is not null then return v_prev; end if;
  if p_planned_minutes is null or p_planned_minutes < 1 or p_planned_minutes > coalesce((private.cfg('focus')->>'max_planned_minutes')::int, 180) then
    raise exception 'invalid_request' using errcode = 'P0001';
  end if;
  if p_task_id is not null and not exists (select 1 from public.tasks where id = p_task_id and user_id = v_uid and not done) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform private.settle_focus(v_uid);
  if exists (select 1 from public.focus_sessions where user_id = v_uid and state in ('running','paused')) then
    raise exception 'session_active' using errcode = 'P0001';
  end if;
  insert into public.focus_sessions(user_id, task_id, planned_seconds, state, started_at, last_resume_at, last_heartbeat_at)
  values (v_uid, p_task_id, p_planned_minutes * 60, 'running', now(), now(), now()) returning * into s;
  perform private.cmd_end(p_key, 'focus_start', v_prm, private.session_json(s));
  return private.session_json(s);
end $$;

create or replace function public.focus_heartbeat(p_session uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); s public.focus_sessions;
begin
  perform private.settle_focus(v_uid);
  update public.focus_sessions set last_heartbeat_at = now() where id = p_session and user_id = v_uid and state = 'running';
  select * into s from public.focus_sessions where id = p_session and user_id = v_uid;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  return private.session_json(s);
end $$;

create or replace function public.focus_pause(p_key uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := p_session::text; v_prev jsonb; s public.focus_sessions;
begin
  v_prev := private.cmd_begin(p_key, 'focus_pause', v_prm);
  if v_prev is not null then return v_prev; end if;
  perform private.settle_focus(v_uid);
  select * into s from public.focus_sessions where id = p_session and user_id = v_uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if s.state = 'running' then
    update public.focus_sessions set accrued_ms = private.focus_elapsed_ms(s), state = 'paused', pause_reason = 'user', last_resume_at = null
    where id = s.id returning * into s;
  elsif s.state <> 'paused' then
    raise exception 'invalid_state' using errcode = 'P0001';
  end if;
  perform private.cmd_end(p_key, 'focus_pause', v_prm, private.session_json(s));
  return private.session_json(s);
end $$;

create or replace function public.focus_resume(p_key uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := p_session::text; v_prev jsonb; s public.focus_sessions;
begin
  v_prev := private.cmd_begin(p_key, 'focus_resume', v_prm);
  if v_prev is not null then return v_prev; end if;
  perform private.settle_focus(v_uid);
  select * into s from public.focus_sessions where id = p_session and user_id = v_uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if s.state = 'paused' then
    update public.focus_sessions set state = 'running', pause_reason = null, last_resume_at = now(), last_heartbeat_at = now()
    where id = s.id returning * into s;
  elsif s.state <> 'running' then
    raise exception 'invalid_state' using errcode = 'P0001';
  end if;
  perform private.cmd_end(p_key, 'focus_resume', v_prm, private.session_json(s));
  return private.session_json(s);
end $$;

create or replace function public.focus_cancel(p_key uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := p_session::text; v_prev jsonb; s public.focus_sessions;
begin
  v_prev := private.cmd_begin(p_key, 'focus_cancel', v_prm);
  if v_prev is not null then return v_prev; end if;
  perform private.settle_focus(v_uid);
  select * into s from public.focus_sessions where id = p_session and user_id = v_uid for update;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  if s.state in ('running','paused') then
    update public.focus_sessions set accrued_ms = private.focus_elapsed_ms(s), state = 'cancelled', last_resume_at = null, ended_at = now()
    where id = s.id returning * into s;
  elsif s.state <> 'cancelled' then
    raise exception 'invalid_state' using errcode = 'P0001';
  end if;
  perform private.cmd_end(p_key, 'focus_cancel', v_prm, private.session_json(s));
  return private.session_json(s);
end $$;

create or replace function public.focus_complete(p_key uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := private.require_uid(); v_prm text := p_session::text; v_prev jsonb; s public.focus_sessions; v_cfg jsonb := private.cfg('focus');
  v_el bigint; v_min int; v_tz text; v_day date; v_prior int; v_first boolean; v_coins int; v_bonus int; v_streak int; v_last date; v_total int; v_res jsonb;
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
  select timezone, streak, last_focus_date into v_tz, v_streak, v_last from public.profiles where user_id = v_uid for update;
  v_day := (now() at time zone v_tz)::date;
  select coalesce(sum(credited_minutes), 0), count(*) = 0 into v_prior, v_first from public.focus_transactions where user_id = v_uid and local_date = v_day;
  v_coins := v_min * coalesce((v_cfg->>'reward_per_minute')::int, 1);
  v_bonus := 0;

  update public.focus_sessions set state = 'completed', accrued_ms = v_el, last_resume_at = null, pause_reason = null, ended_at = now(), credited_minutes = v_min where id = s.id returning * into s;
  insert into public.focus_transactions(user_id, session_id, credited_minutes, coins_awarded, bonus_coins, local_date) values (v_uid, s.id, v_min, v_coins, v_bonus, v_day);
  perform private.wallet_apply(v_uid, 'coins', v_coins, 'focus_reward', 'focus_session', s.id::text, p_key);
  perform private.wallet_apply(v_uid, 'coins', v_bonus, 'daily_bonus', 'date', v_day::text, p_key);

  v_streak := case when v_last = v_day then v_streak when v_last = v_day - 1 then v_streak + 1 else 1 end;
  update public.profiles set total_focus_minutes = total_focus_minutes + v_min, streak = v_streak, last_focus_date = v_day
  where user_id = v_uid returning total_focus_minutes into v_total;
  perform private.unlock_islands(v_uid);
  perform private.apply_focus_boost(v_uid, v_min);

  v_res := jsonb_build_object('session', private.session_json(s), 'credited_minutes', v_min, 'coins_awarded', v_coins, 'bonus_coins', v_bonus,
                              'total_focus_minutes', v_total, 'streak', v_streak, 'coins', (select coins from public.wallets where user_id = v_uid));
  perform private.cmd_end(p_key, 'focus_complete', v_prm, v_res);
  return v_res;
end $$;

-- Full snapshot for any device. Also settles stale sessions and creates the account rows if missing.
create or replace function public.get_state() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_tz text; v_day date;
begin
  perform private.ensure_account(v_uid);
  perform private.settle_focus(v_uid);
  select timezone into v_tz from public.profiles where user_id = v_uid;
  v_day := (now() at time zone v_tz)::date;
  return jsonb_build_object(
    'server_now', now(),
    'profile', (select to_jsonb(p) - 'user_id' from public.profiles p where user_id = v_uid),
    'wallet', (select jsonb_build_object('coins', coins, 'gems', gems, 'version', version) from public.wallets where user_id = v_uid),
    'focus', (select private.session_json(s) from public.focus_sessions s where user_id = v_uid and state in ('running','paused')),
    'focus_today_minutes', (select coalesce(sum(credited_minutes), 0) from public.focus_transactions where user_id = v_uid and local_date = v_day),
    'focus_history', coalesce((select jsonb_agg(private.session_json(h) order by h.started_at desc) from (select * from public.focus_sessions where user_id = v_uid order by started_at desc limit 50) h), '[]'::jsonb),
    'tasks', coalesce((select jsonb_agg(to_jsonb(t) - 'user_id' order by t.created_at desc) from public.tasks t where user_id = v_uid), '[]'::jsonb),
    'islands', coalesce((select jsonb_agg(island_key) from public.islands where user_id = v_uid), '[]'::jsonb),
    'buildings', coalesce((select jsonb_agg(to_jsonb(b) - 'user_id') from public.buildings b where user_id = v_uid), '[]'::jsonb),
    'achievements', coalesce((select jsonb_agg(achievement_key) from public.achievements where user_id = v_uid), '[]'::jsonb),
    'settings', (select to_jsonb(u) - 'user_id' from public.user_settings u where user_id = v_uid),
    'transactions', coalesce((select jsonb_agg(to_jsonb(x) - 'user_id' order by x.created_at desc) from (select * from public.game_transactions where user_id = v_uid order by created_at desc limit 50) x), '[]'::jsonb),
    'config', jsonb_build_object('focus', private.cfg('focus'), 'islands', private.cfg('islands'))
  );
end $$;

-- Only signed-in users may call the public API functions.
do $$ declare f text; begin
  foreach f in array array[
    'public.focus_start(uuid,int,uuid)','public.focus_heartbeat(uuid)','public.focus_pause(uuid,uuid)','public.focus_resume(uuid,uuid)',
    'public.focus_cancel(uuid,uuid)','public.focus_complete(uuid,uuid)','public.get_state()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
