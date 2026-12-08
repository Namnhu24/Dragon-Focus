-- Dragon Focus, Module 1: RLS + grants. Rule: clients can READ their own rows; they cannot write economy tables.
do $$ declare t text; begin
  foreach t in array array['profiles','wallets','game_transactions','tasks','focus_sessions','focus_transactions','islands','buildings','achievements','user_settings','idempotency_keys','game_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
  foreach t in array array['profiles','wallets','game_transactions','tasks','focus_sessions','focus_transactions','islands','buildings','achievements','user_settings'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t||'_select_own', t);
  end loop;
end $$;

grant select on public.game_config to authenticated;
create policy game_config_read on public.game_config for select to authenticated using (true);
-- idempotency_keys: no policy and no grant, only the server functions touch it.

-- Non-economic tables the client may edit directly (still only its own rows).
grant insert, update, delete on public.tasks to authenticated;
create policy tasks_insert_own on public.tasks for insert to authenticated with check (user_id = (select auth.uid()));
create policy tasks_update_own on public.tasks for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tasks_delete_own on public.tasks for delete to authenticated using (user_id = (select auth.uid()));

grant insert, update on public.user_settings to authenticated;
create policy settings_insert_own on public.user_settings for insert to authenticated with check (user_id = (select auth.uid()));
create policy settings_update_own on public.user_settings for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
