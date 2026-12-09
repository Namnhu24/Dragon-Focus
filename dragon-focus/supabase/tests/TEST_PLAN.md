# Dragon Focus — backend test plan

Run against a disposable Supabase project, never production data.

## Focus rewards
- [ ] Complete a verified 15-minute session: exactly 15 Coins.
- [ ] Complete 25 / 45 / 60 / 90-minute sessions: reward equals credited minutes.
- [ ] Complete multiple sessions on the same day: still exactly 1 Coin per verified minute.
- [ ] No first-session bonus is awarded.
- [ ] Replaying the same idempotency key returns the same response and does not double-credit.
- [ ] Two concurrent completion requests for one session create one focus transaction.
- [ ] A heartbeat timeout pauses the session; elapsed time is capped at the last heartbeat.
- [ ] Paused sessions do not accrue time until explicit resume.
- [ ] A cancelled session cannot be completed for rewards.

## Island unlocks
- [ ] 0 verified minutes: Starter Island only.
- [ ] 120: Emerald Forest.
- [ ] 300: Volcano Island.
- [ ] 600: Frozen Island.
- [ ] 1,200: Magic Island.
- [ ] `legacy_focus_minutes` never contributes to unlock calculations.

## Legacy import
- [ ] First import stores legacy coin balance with `is_legacy=true`.
- [ ] Legacy Focus is stored in `profiles.legacy_focus_minutes` only.
- [ ] `profiles.total_focus_minutes` is unchanged by import.
- [ ] Second import for the same account fails with `legacy_already_imported`.
- [ ] Negative, excessive, malformed or missing values are rejected/clamped as documented.
- [ ] No old session is created as a verified completed focus session.

## Security and account isolation
- [ ] Anonymous user cannot call protected RPCs.
- [ ] User A cannot read or mutate User B's rows.
- [ ] Authenticated client cannot directly update wallet, transactions, focus sessions or islands.
- [ ] `service_role` key is absent from frontend assets and environment variables.
- [ ] SECURITY DEFINER functions have fixed search paths and only intended execute grants.
