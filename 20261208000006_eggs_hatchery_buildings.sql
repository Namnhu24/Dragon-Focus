-- Dragon Focus, Module 2: eggs, hatchery, dragons, buildings (all rules enforced in SQL).
-- Clients may only READ these tables. Every change goes through the SECURITY DEFINER RPCs below, each one transaction,
-- idempotent via p_key, and the time/price/odds/geometry all come from public.game_config (never from the client).

-- ===== Config (single source of truth; the prototype reads it back through get_world) =====
insert into public.game_config(key, value) values
 ('eggs', $cfg${"common":{"idx":0,"price":70,"minutes":5,"odds":{"fire":20,"water":20,"leaf":20,"corn":20,"rice":20}},"uncommon":{"idx":1,"price":150,"minutes":15,"odds":{"fire":15,"water":15,"leaf":15,"earth":20,"ice":20,"storm":10,"light":5}},"rare":{"idx":2,"price":300,"minutes":30,"odds":{"earth":20,"ice":20,"storm":25,"omni":20,"light":10,"shadow":5}},"epic":{"idx":3,"price":600,"minutes":60,"odds":{"fire":15,"water":15,"leaf":15,"storm":30,"light":15,"shadow":10}},"legendary":{"idx":4,"price":1200,"minutes":180,"odds":{"fire":10,"water":10,"leaf":10,"storm":25,"light":25,"shadow":20}},"mythical":{"idx":5,"price":2400,"minutes":360,"odds":{"storm":20,"light":40,"shadow":40}}}$cfg$::jsonb),
 ('buildings', $cfg${"castle":{"w":3,"h":3,"cost":0,"max":3,"up":300,"uniq":true},"hatchery":{"w":2,"h":2,"cost":0,"max":4,"uniq":true,"ups":[250,600,1200]},"habitat":{"w":2,"h":2,"cost":120,"max":3,"up":150},"farm":{"w":3,"h":2,"cost":100,"max":5,"up":120,"lim":3,"needs_food":true},"warehouse":{"w":2,"h":2,"cost":150,"max":3,"up":150,"lim":2},"tower":{"w":2,"h":2,"cost":400,"max":3,"up":500,"lim":2,"isle":"M"},"tree":{"w":1,"h":1,"cost":30,"deco":true},"flower":{"w":1,"h":1,"cost":20,"deco":true},"lantern":{"w":1,"h":1,"cost":40,"deco":true},"fountain":{"w":2,"h":2,"cost":150,"deco":true},"fence":{"w":1,"h":1,"cost":15,"deco":true},"rock":{"w":1,"h":1,"cost":25,"deco":true},"pond":{"w":2,"h":2,"cost":120,"deco":true},"market":{"w":2,"h":2,"cost":200,"max":1,"lim":1}}$cfg$::jsonb),
 ('species', $cfg${"fire":"Lửa","water":"Nước","leaf":"Lá","storm":"Sấm","light":"Quang","shadow":"Bóng","earth":"Đất","ice":"Băng","corn":"Bắp","rice":"Gạo","omni":"Ăn tạp"}$cfg$::jsonb),
 ('world', $cfg${"habitat_base":2,"hatchery_base_slots":1,"max_unhatched_eggs":50,"max_decorations":60,"refund_ratio":0.5,"rarity_mult":[1,1.5,2,3,5,8]}$cfg$::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();
-- islands: keep the unlock milestones (key/need) and add grid geometry + blocked terrain tiles.
update public.game_config set value = $cfg$[{"key":"S","need":0,"x":0,"y":0,"w":8,"h":8,"blocked":[[0,0],[7,7],[7,3],[6,6],[7,0]]},{"key":"E","need":120,"x":9,"y":0,"w":6,"h":8,"blocked":[[12,3],[13,3],[12,4],[13,4],[9,0],[14,0],[9,7],[14,7],[10,2]]},{"key":"V","need":300,"x":0,"y":9,"w":8,"h":6,"blocked":[[1,12],[5,13],[6,12],[6,10],[3,11],[3,12],[4,11],[4,12],[0,9],[7,14]]},{"key":"F","need":600,"x":9,"y":9,"w":8,"h":8,"blocked":[[12,12],[13,12],[12,13],[13,13],[9,9],[16,16],[16,9],[9,16],[15,10]]},{"key":"M","need":1200,"x":16,"y":0,"w":8,"h":8,"blocked":[[16,0],[23,0],[16,7],[23,7],[19,3]]}]$cfg$::jsonb, updated_at = now() where key = 'islands';

-- ===== Tables =====
create table public.eggs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  egg_type text not null check (egg_type in ('common','uncommon','rare','epic','legendary','mythical')),
  status text not null default 'owned' check (status in ('owned','incubating','hatched')),
  slot smallint check (slot between 0 and 4),
  purchased_at timestamptz not null default now(),
  hatch_started_at timestamptz,   -- hatchStartedAt
  hatch_ready_at timestamptz,     -- hatchReadyAt
  hatched_at timestamptz,         -- hatchedAt
  version bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (status = 'owned' and slot is null and hatch_started_at is null and hatch_ready_at is null and hatched_at is null)
 or (status = 'incubating' and slot is not null and hatch_started_at is not null and hatch_ready_at > hatch_started_at and hatched_at is null)
 or (status = 'hatched' and hatched_at is not null and slot is null))
);
create index eggs_user on public.eggs (user_id, status);
-- One egg per incubator slot: the database itself refuses a second egg in an occupied slot.
create unique index eggs_slot_once on public.eggs (user_id, slot) where status = 'incubating';

create table public.dragons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  egg_id uuid not null unique references public.eggs(id),   -- UNIQUE(egg_id): one egg can never give two dragons
  species text not null check (species in ('fire','water','leaf','storm','light','shadow','earth','ice','corn','rice','omni')),
  rarity text not null check (rarity in ('common','uncommon','rare','epic','legendary','mythical')),
  name text not null check (char_length(name) between 1 and 40),
  level smallint not null default 1 check (level between 1 and 30),
  xp integer not null default 0 check (xp >= 0),
  evolution smallint not null default 0 check (evolution between 0 and 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index dragons_user on public.dragons (user_id, created_at);

create unique index buildings_one_castle on public.buildings (user_id) where type = 'castle';
create unique index buildings_one_hatchery on public.buildings (user_id) where type = 'hatchery';

do $$ declare t text; begin
  foreach t in array array['eggs','dragons'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t||'_select_own', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()', t||'_touch', t);
  end loop;
end $$;
-- buildings was already read-only for clients (migration 002); make that explicit for writes too.
revoke insert, update, delete on public.buildings from anon, authenticated;

-- ===== Helpers =====
-- hatchery level L gives L + 1 slots (level 1 -> 2 slots): base 1 + level.
create or replace function private.hatchery_slots(p_uid uuid) returns int language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select level + coalesce((private.cfg('world')->>'hatchery_base_slots')::int, 1) from public.buildings where user_id = p_uid and type = 'hatchery'), 0) $$;

create or replace function private.dragon_capacity(p_uid uuid) returns int language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(coalesce((private.cfg('world')->>'habitat_base')::int, 2) + level), 0)::int from public.buildings where user_id = p_uid and type = 'habitat' $$;

create or replace function private.fail(p_code text) returns void language plpgsql as $$
begin raise exception '%', p_code using errcode = 'P0001'; end $$;

create or replace function private.pick_species(p_odds jsonb) returns text language plpgsql volatile as $$
declare v_r numeric := random() * (select sum(value::numeric) from jsonb_each_text(p_odds)); v_acc numeric := 0; k text; v numeric; v_last text;
begin
  for k, v in select key, value::numeric from jsonb_each_text(p_odds) order by key loop
    v_acc := v_acc + v; v_last := k;
    if v_r < v_acc then return k; end if;
  end loop;
  return v_last;
end $$;

-- Footprint of a building type (rotation swaps width and height).
create or replace function private.footprint(p_type text, p_rot boolean, out fw int, out fh int) language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c jsonb := private.cfg('buildings') -> p_type;
begin
  if c is null then fw := null; fh := null; return; end if;
  fw := case when p_rot then (c->>'h')::int else (c->>'w')::int end;
  fh := case when p_rot then (c->>'w')::int else (c->>'h')::int end;
end $$;

-- The island whose rectangle fully contains the footprint (null if it sticks out of every island).
create or replace function private.island_at(p_x int, p_y int, p_fw int, p_fh int) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select i.value from jsonb_array_elements(private.cfg('islands')) i
  where p_x >= (i.value->>'x')::int and p_y >= (i.value->>'y')::int
    and p_x + p_fw <= (i.value->>'x')::int + (i.value->>'w')::int
    and p_y + p_fh <= (i.value->>'y')::int + (i.value->>'h')::int
  limit 1 $$;

-- Single source of truth for "may this building stand here?". Returns null when OK, otherwise an error code.
create or replace function private.placement_error(p_uid uuid, p_type text, p_x int, p_y int, p_rot boolean, p_ignore uuid) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_fw int; v_fh int; v_cat jsonb := private.cfg('buildings') -> p_type; v_isl jsonb; v_all jsonb := private.cfg('buildings'); a int; b int;
begin
  if v_cat is null then return 'unknown_building'; end if;
  select f.fw, f.fh into v_fw, v_fh from private.footprint(p_type, coalesce(p_rot, false)) f;
  if p_x is null or p_y is null or p_x < 0 or p_y < 0 then return 'outside_island'; end if;
  v_isl := private.island_at(p_x, p_y, v_fw, v_fh);
  if v_isl is null then return 'outside_island'; end if;
  if not exists (select 1 from public.islands where user_id = p_uid and island_key = v_isl->>'key') then return 'island_locked'; end if;
  if v_cat->>'isle' is not null and v_cat->>'isle' <> v_isl->>'key' then return 'wrong_island'; end if;
  for a in 0 .. v_fw - 1 loop
    for b in 0 .. v_fh - 1 loop
      -- exact (x,y) match; do NOT use jsonb @> here: it compares arrays as sets, so [0,7] would wrongly match [7,0].
      if exists (select 1 from jsonb_array_elements(v_isl->'blocked') t where (t->>0)::int = p_x + a and (t->>1)::int = p_y + b) then return 'blocked_terrain'; end if;
    end loop;
  end loop;
  if exists (
    select 1 from public.buildings o
    cross join lateral private.footprint(o.type, o.rotated) f
    where o.user_id = p_uid and o.id is distinct from p_ignore
      and p_x < o.grid_x + f.fw and o.grid_x < p_x + v_fw
      and p_y < o.grid_y + f.fh and o.grid_y < p_y + v_fh) then return 'overlap'; end if;
  return null;
end $$;

-- Last line of defence: even a future code path (or a service-role script) cannot create overlapping/out-of-island buildings.
create or replace function private.buildings_guard() returns trigger language plpgsql as $$
declare v_e text;
begin
  v_e := private.placement_error(new.user_id, new.type, new.grid_x, new.grid_y, new.rotated, new.id);
  if v_e is not null then raise exception '%', v_e using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists buildings_guard on public.buildings;
create trigger buildings_guard before insert or update of type, grid_x, grid_y, rotated on public.buildings for each row execute function private.buildings_guard();

-- ===== Eggs =====
create or replace function public.buy_egg(p_key uuid, p_type text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prev jsonb; v_cfg jsonb := private.cfg('eggs') -> p_type; e public.eggs; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'buy_egg', coalesce(p_type, ''));
  if v_prev is not null then return v_prev; end if;
  if v_cfg is null then perform private.fail('unknown_egg'); end if;
  if (select count(*) from public.eggs where user_id = v_uid and status <> 'hatched') >= coalesce((private.cfg('world')->>'max_unhatched_eggs')::int, 50) then
    perform private.fail('limit_reached');
  end if;
  e.id := gen_random_uuid();
  perform private.wallet_apply(v_uid, 'coins', -(v_cfg->>'price')::bigint, 'egg_purchase', 'egg', e.id::text, p_key);  -- raises insufficient_funds
  insert into public.eggs(id, user_id, egg_type) values (e.id, v_uid, p_type) returning * into e;
  v_res := jsonb_build_object('egg', to_jsonb(e) - 'user_id', 'coins', (select coins from public.wallets where user_id = v_uid), 'server_now', now());
  perform private.cmd_end(p_key, 'buy_egg', coalesce(p_type, ''), v_res);
  return v_res;
end $$;

create or replace function public.incubate_egg(p_key uuid, p_egg uuid, p_slot int default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := concat_ws('|', p_egg, p_slot); v_prev jsonb; e public.eggs; v_n int; v_slot int; v_min int; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'incubate_egg', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into e from public.eggs where id = p_egg and user_id = v_uid for update;   -- ownership check: other users' eggs are "not found"
  if not found then perform private.fail('not_found'); end if;
  if e.status <> 'owned' then perform private.fail('invalid_state'); end if;
  v_n := private.hatchery_slots(v_uid);
  if p_slot is null then
    select s into v_slot from generate_series(0, v_n - 1) s
    where not exists (select 1 from public.eggs x where x.user_id = v_uid and x.status = 'incubating' and x.slot = s) order by s limit 1;
    if v_slot is null then perform private.fail('no_free_slot'); end if;
  else
    if p_slot < 0 or p_slot >= v_n then perform private.fail('invalid_slot'); end if;
    if exists (select 1 from public.eggs x where x.user_id = v_uid and x.status = 'incubating' and x.slot = p_slot) then perform private.fail('slot_occupied'); end if;
    v_slot := p_slot;
  end if;
  v_min := (private.cfg('eggs') -> e.egg_type ->> 'minutes')::int;
  update public.eggs set status = 'incubating', slot = v_slot, hatch_started_at = now(), hatch_ready_at = now() + make_interval(mins => v_min), version = version + 1
  where id = e.id returning * into e;
  v_res := jsonb_build_object('egg', to_jsonb(e) - 'user_id', 'server_now', now());
  perform private.cmd_end(p_key, 'incubate_egg', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.hatch_egg(p_key uuid, p_egg uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := p_egg::text; v_prev jsonb; e public.eggs; d public.dragons; v_sp text; v_res jsonb; v_n int;
begin
  v_prev := private.cmd_begin(p_key, 'hatch_egg', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into e from public.eggs where id = p_egg and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  if e.status = 'hatched' then perform private.fail('already_hatched'); end if;
  if e.status <> 'incubating' then perform private.fail('invalid_state'); end if;
  if now() < e.hatch_ready_at then perform private.fail('not_ready'); end if;                       -- server clock only
  if (select count(*) from public.dragons where user_id = v_uid) >= private.dragon_capacity(v_uid) then perform private.fail('no_habitat_space'); end if;
  v_sp := private.pick_species(private.cfg('eggs') -> e.egg_type -> 'odds');
  select count(*) + 1 into v_n from public.dragons where user_id = v_uid;
  insert into public.dragons(user_id, egg_id, species, rarity, name)
  values (v_uid, e.id, v_sp, e.egg_type, 'Rồng ' || coalesce(private.cfg('species')->>v_sp, v_sp) || ' #' || v_n) returning * into d;
  update public.eggs set status = 'hatched', slot = null, hatched_at = now(), version = version + 1 where id = e.id returning * into e;
  v_res := jsonb_build_object('dragon', to_jsonb(d) - 'user_id', 'egg', to_jsonb(e) - 'user_id', 'server_now', now());
  perform private.cmd_end(p_key, 'hatch_egg', v_prm, v_res);
  return v_res;
end $$;

-- ===== Buildings =====
create or replace function public.place_building(p_key uuid, p_type text, p_x int, p_y int, p_rotated boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := concat_ws('|', p_type, p_x, p_y, p_rotated); v_prev jsonb; v_cat jsonb := private.cfg('buildings') -> p_type;
  v_err text; v_id uuid := gen_random_uuid(); v_fw int; v_fh int; v_isl jsonb; b public.buildings; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'place_building', v_prm);
  if v_prev is not null then return v_prev; end if;
  if v_cat is null then perform private.fail('unknown_building'); end if;
  if coalesce((v_cat->>'uniq')::boolean, false) then perform private.fail('not_purchasable'); end if;
  if v_cat->>'lim' is not null and (select count(*) from public.buildings where user_id = v_uid and type = p_type) >= (v_cat->>'lim')::int then perform private.fail('limit_reached'); end if;
  if coalesce((v_cat->>'deco')::boolean, false) and (select count(*) from public.buildings x where x.user_id = v_uid and (private.cfg('buildings') -> x.type ->> 'deco') = 'true') >= coalesce((private.cfg('world')->>'max_decorations')::int, 60) then perform private.fail('limit_reached'); end if;
  v_err := private.placement_error(v_uid, p_type, p_x, p_y, coalesce(p_rotated, false), null);
  if v_err is not null then perform private.fail(v_err); end if;
  select f.fw, f.fh into v_fw, v_fh from private.footprint(p_type, coalesce(p_rotated, false)) f;
  v_isl := private.island_at(p_x, p_y, v_fw, v_fh);
  perform private.wallet_apply(v_uid, 'coins', -(v_cat->>'cost')::bigint, 'building_purchase', 'building', v_id::text, p_key);
  insert into public.buildings(id, user_id, island_key, type, grid_x, grid_y, rotated) values (v_id, v_uid, v_isl->>'key', p_type, p_x, p_y, coalesce(p_rotated, false)) returning * into b;
  v_res := jsonb_build_object('building', to_jsonb(b) - 'user_id', 'coins', (select coins from public.wallets where user_id = v_uid));
  perform private.cmd_end(p_key, 'place_building', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.move_building(p_key uuid, p_building uuid, p_x int, p_y int, p_rotated boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := concat_ws('|', p_building, p_x, p_y, p_rotated); v_prev jsonb; b public.buildings; v_err text; v_fw int; v_fh int; v_isl jsonb; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'move_building', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into b from public.buildings where id = p_building and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  v_err := private.placement_error(v_uid, b.type, p_x, p_y, coalesce(p_rotated, false), b.id);   -- ignores the building itself
  if v_err is not null then perform private.fail(v_err); end if;
  select f.fw, f.fh into v_fw, v_fh from private.footprint(b.type, coalesce(p_rotated, false)) f;
  v_isl := private.island_at(p_x, p_y, v_fw, v_fh);
  update public.buildings set grid_x = p_x, grid_y = p_y, rotated = coalesce(p_rotated, false), island_key = v_isl->>'key', version = version + 1 where id = b.id returning * into b;
  v_res := jsonb_build_object('building', to_jsonb(b) - 'user_id');
  perform private.cmd_end(p_key, 'move_building', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.upgrade_building(p_key uuid, p_building uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := p_building::text; v_prev jsonb; b public.buildings; v_cat jsonb; v_cost bigint; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'upgrade_building', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into b from public.buildings where id = p_building and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  v_cat := private.cfg('buildings') -> b.type;
  if coalesce((v_cat->>'needs_food')::boolean, false) then perform private.fail('upgrade_needs_food_module'); end if;   -- farm upgrade consumes food; enable with the farm/food module
  if v_cat->>'max' is null or b.level >= (v_cat->>'max')::int then perform private.fail('max_level'); end if;
  v_cost := coalesce((v_cat->'ups'->>(b.level - 1))::bigint, (v_cat->>'up')::bigint * b.level);
  if v_cost is null then perform private.fail('not_upgradable'); end if;
  perform private.wallet_apply(v_uid, 'coins', -v_cost, 'building_upgrade', 'building', b.id::text || ':' || (b.level + 1), p_key);
  update public.buildings set level = level + 1, version = version + 1 where id = b.id returning * into b;
  v_res := jsonb_build_object('building', to_jsonb(b) - 'user_id', 'cost', v_cost, 'coins', (select coins from public.wallets where user_id = v_uid));
  perform private.cmd_end(p_key, 'upgrade_building', v_prm, v_res);
  return v_res;
end $$;

create or replace function public.recall_building(p_key uuid, p_building uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid(); v_prm text := p_building::text; v_prev jsonb; b public.buildings; v_cat jsonb; v_refund bigint; v_res jsonb;
begin
  v_prev := private.cmd_begin(p_key, 'recall_building', v_prm);
  if v_prev is not null then return v_prev; end if;
  select * into b from public.buildings where id = p_building and user_id = v_uid for update;
  if not found then perform private.fail('not_found'); end if;
  v_cat := private.cfg('buildings') -> b.type;
  if coalesce((v_cat->>'uniq')::boolean, false) then perform private.fail('not_recallable'); end if;
  if b.type = 'habitat' and (select count(*) from public.dragons where user_id = v_uid)
       > private.dragon_capacity(v_uid) - (coalesce((private.cfg('world')->>'habitat_base')::int, 2) + b.level) then
    perform private.fail('habitat_in_use');
  end if;
  v_refund := floor((v_cat->>'cost')::numeric * coalesce((private.cfg('world')->>'refund_ratio')::numeric, 0.5));
  delete from public.buildings where id = b.id;
  perform private.wallet_apply(v_uid, 'coins', v_refund, 'building_refund', 'building', b.id::text, p_key);
  v_res := jsonb_build_object('building_id', b.id, 'refund', v_refund, 'coins', (select coins from public.wallets where user_id = v_uid));
  perform private.cmd_end(p_key, 'recall_building', v_prm, v_res);
  return v_res;
end $$;

-- ===== Snapshot of the world (eggs, hatchery, dragons, buildings, catalogs) =====
create or replace function public.get_world() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := private.require_uid();
begin
  perform private.ensure_account(v_uid);
  return jsonb_build_object(
    'server_now', now(),
    'total_focus_minutes', (select total_focus_minutes from public.profiles where user_id = v_uid),
    'coins', (select coins from public.wallets where user_id = v_uid),
    'hatchery_slots', private.hatchery_slots(v_uid),
    'dragon_capacity', private.dragon_capacity(v_uid),
    'islands_unlocked', coalesce((select jsonb_agg(island_key) from public.islands where user_id = v_uid), '[]'::jsonb),
    'buildings', coalesce((select jsonb_agg(to_jsonb(b) - 'user_id' order by b.created_at, b.id) from public.buildings b where user_id = v_uid), '[]'::jsonb),
    'eggs', coalesce((select jsonb_agg(to_jsonb(e) - 'user_id' order by e.created_at, e.id) from public.eggs e where user_id = v_uid and status <> 'hatched'), '[]'::jsonb),
    'dragons', coalesce((select jsonb_agg(to_jsonb(d) - 'user_id' order by d.created_at, d.id) from public.dragons d where user_id = v_uid), '[]'::jsonb),
    'catalog', jsonb_build_object('eggs', private.cfg('eggs'), 'buildings', private.cfg('buildings'), 'islands', private.cfg('islands'), 'species', private.cfg('species'), 'world', private.cfg('world'))
  );
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'public.buy_egg(uuid,text)','public.incubate_egg(uuid,uuid,int)','public.hatch_egg(uuid,uuid)',
    'public.place_building(uuid,text,int,int,boolean)','public.move_building(uuid,uuid,int,int,boolean)',
    'public.upgrade_building(uuid,uuid)','public.recall_building(uuid,uuid)','public.get_world()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
