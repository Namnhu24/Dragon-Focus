-- One-time legacy import. Legacy progress is preserved for display, never counted as verified Focus.
create table if not exists public.legacy_imports (
  user_id uuid primary key references auth.users(id) on delete cascade,
  source_version text not null,
  source_hash text not null,
  imported_at timestamptz not null default now(),
  legacy_coins bigint not null default 0 check (legacy_coins >= 0),
  legacy_focus_minutes integer not null default 0 check (legacy_focus_minutes >= 0)
);
alter table public.legacy_imports enable row level security;
revoke all on public.legacy_imports from anon, authenticated;

create or replace function public.import_legacy_state(
  p_source_version text,
  p_source_hash text,
  p_legacy_coins bigint,
  p_legacy_focus_minutes integer
) returns jsonb
language plpgsql security definer set search_path = public, private, pg_temp as $$
declare
  v_uid uuid := private.require_uid();
  v_coins bigint := greatest(0, least(coalesce(p_legacy_coins, 0), 1000000000));
  v_minutes integer := greatest(0, least(coalesce(p_legacy_focus_minutes, 0), 10000000));
  v_current_coins bigint;
begin
  if coalesce(length(trim(p_source_version)),0) = 0 or coalesce(length(trim(p_source_hash)),0) < 16 then
    raise exception 'invalid_legacy_payload' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));
  if exists(select 1 from public.legacy_imports where user_id = v_uid) then
    raise exception 'legacy_already_imported' using errcode = 'P0001';
  end if;
  perform private.ensure_account(v_uid);
  insert into public.legacy_imports(user_id, source_version, source_hash, legacy_coins, legacy_focus_minutes)
  values (v_uid, left(p_source_version, 40), left(p_source_hash, 128), v_coins, v_minutes);
  update public.profiles set legacy_focus_minutes = v_minutes, imported_at = now(), import_source = left(p_source_version,40)
  where user_id = v_uid;
  select coins into v_current_coins from public.wallets where user_id = v_uid for update;
  if v_coins <> v_current_coins then
    perform private.wallet_apply(v_uid, 'coins', v_coins - v_current_coins, 'legacy_import', 'legacy_import', v_uid::text, null, true);
  end if;
  return jsonb_build_object('imported', true, 'legacy_coins', v_coins, 'legacy_focus_minutes', v_minutes, 'verified_focus_minutes',
    (select total_focus_minutes from public.profiles where user_id = v_uid));
end $$;
revoke all on function public.import_legacy_state(text,text,bigint,integer) from public, anon, authenticated;
grant execute on function public.import_legacy_state(text,text,bigint,integer) to authenticated;
