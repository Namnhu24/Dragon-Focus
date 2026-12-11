-- Fixes: (1) explicit Complete/Pause count time up to NOW (elapsed was capped at the last heartbeat, up to 15 s old, so an on-time
-- Complete could fail with not_finished and a Pause could drop 15 s). Passive polling and stale devices still cannot extend a session.
-- (2) legacy import can no longer mint up to 1 billion Coins.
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
  if s.state = 'running' then
    update public.focus_sessions set last_heartbeat_at = now() where id = s.id returning * into s;   -- an explicit Complete/Pause is a live contact
  end if;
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
    update public.focus_sessions set last_heartbeat_at = now() where id = s.id returning * into s;   -- an explicit Complete/Pause is a live contact
  end if;
  if s.state = 'running' then
    update public.focus_sessions set accrued_ms = private.focus_elapsed_ms(s), state = 'paused', pause_reason = 'user', last_resume_at = null
    where id = s.id returning * into s;
  elsif s.state <> 'paused' then
    raise exception 'invalid_state' using errcode = 'P0001';
  end if;
  perform private.cmd_end(p_key, 'focus_pause', v_prm, private.session_json(s));
  return private.session_json(s);
end $$;

-- ===== Legacy import: grant is capped by server config and ADDED to the wallet (never replaces it) =====
insert into public.game_config(key, value) values ('legacy', '{"max_coins":500,"max_focus_minutes":6000}'::jsonb) on conflict (key) do nothing;
alter table public.legacy_imports
  add column if not exists claimed_coins bigint not null default 0,
  add column if not exists claimed_focus_minutes integer not null default 0;

create or replace function public.import_legacy_state(p_source_version text, p_source_hash text, p_legacy_coins bigint, p_legacy_focus_minutes integer)
returns jsonb language plpgsql security definer set search_path = public, private, pg_temp as $$
declare
  v_uid uuid := private.require_uid(); v_cfg jsonb := private.cfg('legacy');
  v_claimed_c bigint := greatest(0, least(coalesce(p_legacy_coins, 0), 1000000000));
  v_claimed_m integer := greatest(0, least(coalesce(p_legacy_focus_minutes, 0), 10000000));
  v_coins bigint := least(v_claimed_c, coalesce((v_cfg->>'max_coins')::bigint, 500));
  v_minutes integer := least(v_claimed_m, coalesce((v_cfg->>'max_focus_minutes')::int, 6000));
begin
  if coalesce(length(trim(p_source_version)), 0) = 0 or coalesce(length(trim(p_source_hash)), 0) < 16 then
    raise exception 'invalid_legacy_payload' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  if exists (select 1 from public.legacy_imports where user_id = v_uid) then
    raise exception 'legacy_already_imported' using errcode = 'P0001';
  end if;
  perform private.ensure_account(v_uid);
  insert into public.legacy_imports(user_id, source_version, source_hash, legacy_coins, legacy_focus_minutes, claimed_coins, claimed_focus_minutes)
  values (v_uid, left(p_source_version, 40), left(p_source_hash, 128), v_coins, v_minutes, v_claimed_c, v_claimed_m);
  update public.profiles set legacy_focus_minutes = v_minutes, imported_at = now(), import_source = left(p_source_version, 40) where user_id = v_uid;
  if v_coins > 0 then
    perform private.wallet_apply(v_uid, 'coins', v_coins, 'legacy_import', 'legacy_import', v_uid::text, null, true);   -- flagged is_legacy in the ledger
  end if;
  return jsonb_build_object('imported', true, 'legacy_coins', v_coins, 'claimed_coins', v_claimed_c, 'capped', v_coins < v_claimed_c,
    'legacy_focus_minutes', v_minutes, 'verified_focus_minutes', (select total_focus_minutes from public.profiles where user_id = v_uid),
    'coins', (select coins from public.wallets where user_id = v_uid));
end $$;
revoke all on function public.import_legacy_state(text,text,bigint,integer) from public, anon, authenticated;
grant execute on function public.import_legacy_state(text,text,bigint,integer) to authenticated;
