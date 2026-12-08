-- Forward migration for projects where the original migrations were already applied.
update public.game_config set value = jsonb_build_object(
  'max_planned_minutes', 180,
  'heartbeat_interval_s', 15,
  'heartbeat_timeout_s', 120,
  'complete_tolerance_ms', 2000,
  'reward_per_minute', 1,
  'first_session_bonus', 0
), updated_at = now() where key = 'focus';
update public.game_config set value = '[{"key":"S","need":0},{"key":"E","need":120},{"key":"V","need":300},{"key":"F","need":600},{"key":"M","need":1200}]'::jsonb,
 updated_at = now() where key = 'islands';

create or replace function private.focus_elapsed_ms(s public.focus_sessions) returns bigint language sql stable as $$
  select s.accrued_ms + case when s.state = 'running'
    then greatest(0, (extract(epoch from (least(now(), s.last_heartbeat_at) - s.last_resume_at)) * 1000)::bigint)
    else 0 end $$;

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
