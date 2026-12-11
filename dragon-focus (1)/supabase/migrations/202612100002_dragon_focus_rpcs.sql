-- ============================================================================
-- Dragon Focus: Authoritative Server RPC Functions (PostgreSQL)
-- Prevents client coin tampering, double claims, tile overlaps, and overflow
-- ============================================================================

-- Helper: Compute storage capacity from storage_level
CREATE OR REPLACE FUNCTION public.fn_storage_capacity(p_level INTEGER)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_level
    WHEN 1 THEN 120
    WHEN 2 THEN 200
    WHEN 3 THEN 320
    WHEN 4 THEN 500
    WHEN 5 THEN 760
    ELSE 1200
  END;
$$;

-- Helper: Initialize starter kingdom state for newly registered user
CREATE OR REPLACE FUNCTION public.bootstrap_new_player(p_username TEXT DEFAULT 'Nhà Thám Hiểm')
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_farm_id UUID;
  v_habitat_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = v_uid) THEN
    RETURN;
  END IF;

  INSERT INTO public.profiles (id, username, coins, gems, total_focus_minutes, player_level, storage_level)
  VALUES (v_uid, COALESCE(NULLIF(trim(p_username), ''), 'Nhà Thám Hiểm'), 80, 5, 0, 1, 1);

  INSERT INTO public.player_islands (user_id, island_id) VALUES (v_uid, 'starter')
  ON CONFLICT DO NOTHING;

  -- Starter buildings (non-overlapping 2x2 tiles on 32x20 map)
  INSERT INTO public.buildings (user_id, type, island_id, grid_x, grid_y, width, height, level)
  VALUES (v_uid, 'main_hall', 'starter', 14, 7, 2, 2, 1);

  INSERT INTO public.buildings (user_id, type, island_id, grid_x, grid_y, width, height, level)
  VALUES (v_uid, 'creature_house', 'starter', 10, 7, 2, 2, 1)
  RETURNING id INTO v_habitat_id;

  INSERT INTO public.buildings (user_id, type, island_id, grid_x, grid_y, width, height, level)
  VALUES (v_uid, 'food_storage', 'starter', 18, 7, 2, 2, 1);

  INSERT INTO public.buildings (user_id, type, island_id, grid_x, grid_y, width, height, level)
  VALUES (v_uid, 'farm_plot', 'starter', 10, 11, 2, 2, 1)
  RETURNING id INTO v_farm_id;

  INSERT INTO public.farms (building_id, user_id) VALUES (v_farm_id, v_uid);

  -- Starter inventory
  INSERT INTO public.inventory (user_id, item_id, category, quantity) VALUES
    (v_uid, 'seed', 'food', 12),
    (v_uid, 'rice', 'food', 10),
    (v_uid, 'vegetable', 'food', 8),
    (v_uid, 'fruit', 'food', 6),
    (v_uid, 'creature_food', 'food', 8),
    (v_uid, 'wood', 'material', 15),
    (v_uid, 'stone', 'material', 10),
    (v_uid, 'magic_crystal', 'material', 2)
  ON CONFLICT DO NOTHING;

  -- Starter creature (#001 Hạt Lúa)
  INSERT INTO public.player_creatures (
    user_id, species_id, nickname, level, xp, hp, max_hp, atk, def, spd, habitat_building_id
  ) VALUES (
    v_uid, 'hat_lua', 'Hạt Lúa', 1, 0, 68, 68, 12, 18, 14, v_habitat_id
  );
END;
$$;

-- 1. Complete Focus Session (1 min valid Focus = 1 Coin, verified server elapsed time)
CREATE OR REPLACE FUNCTION public.complete_focus_session(
  p_session_id TEXT,
  p_task_title TEXT,
  p_category TEXT,
  p_duration_minutes INTEGER,
  p_started_at TIMESTAMPTZ,
  p_accumulated_pause_ms BIGINT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_elapsed_ms BIGINT;
  v_required_ms BIGINT;
  v_new_total_minutes INTEGER;
  v_new_coins INTEGER;
  v_today DATE := CURRENT_DATE;
  v_next_streak INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_duration_minutes NOT IN (15, 25, 45, 60, 90) THEN
    RAISE EXCEPTION 'Invalid focus duration';
  END IF;

  -- Anti-duplicate claim check
  IF EXISTS (SELECT 1 FROM public.focus_sessions WHERE id = p_session_id AND user_id = v_uid) THEN
    RAISE EXCEPTION 'Focus session already claimed';
  END IF;

  -- Server-side elapsed time check (allows 10s network tolerance)
  v_elapsed_ms := (EXTRACT(EPOCH FROM (NOW() - p_started_at)) * 1000)::BIGINT - GREATEST(0, COALESCE(p_accumulated_pause_ms, 0));
  v_required_ms := (p_duration_minutes * 60 * 1000) - 10000;
  IF v_elapsed_ms < v_required_ms THEN
    RAISE EXCEPTION 'Focus session has not elapsed required duration on server';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  IF v_profile.last_focus_date = v_today THEN
    v_next_streak := v_profile.streak_current;
  ELSIF v_profile.last_focus_date = (v_today - 1) THEN
    v_next_streak := v_profile.streak_current + 1;
  ELSE
    v_next_streak := 1;
  END IF;

  v_new_total_minutes := v_profile.total_focus_minutes + p_duration_minutes;
  v_new_coins := v_profile.coins + p_duration_minutes;

  INSERT INTO public.focus_sessions (id, user_id, task_title, category, duration_minutes, coins_earned, status, source, started_at, completed_at)
  VALUES (p_session_id, v_uid, COALESCE(NULLIF(trim(p_task_title), ''), 'Phiên tập trung'), COALESCE(p_category, 'Học tập'), p_duration_minutes, p_duration_minutes, 'completed', 'verified', p_started_at, NOW());

  UPDATE public.profiles
  SET coins = v_new_coins,
      total_focus_minutes = v_new_total_minutes,
      player_level = GREATEST(1, 1 + (v_new_total_minutes / 60)),
      streak_current = v_next_streak,
      streak_best = GREATEST(v_profile.streak_best, v_next_streak),
      last_focus_date = v_today,
      updated_at = NOW()
  WHERE id = v_uid;

  -- Unlock islands according to milestones (0, 120, 300, 600, 1200)
  INSERT INTO public.player_islands (user_id, island_id)
  SELECT v_uid, i.id
  FROM public.islands i
  WHERE i.unlock_focus_minutes <= v_new_total_minutes
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'coins', v_new_coins,
    'total_focus_minutes', v_new_total_minutes,
    'coins_earned', p_duration_minutes
  );
END;
$$;

-- 2. One-Time Legacy Focus Importer
CREATE OR REPLACE FUNCTION public.import_legacy_focus(
  p_legacy_minutes INTEGER,
  p_legacy_coins INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_safe_minutes INTEGER;
  v_safe_coins INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  IF v_profile.legacy_imported THEN
    RAISE EXCEPTION 'Legacy data has already been imported once';
  END IF;

  v_safe_minutes := GREATEST(0, LEAST(COALESCE(p_legacy_minutes, 0), 100000));
  v_safe_coins := GREATEST(0, LEAST(COALESCE(p_legacy_coins, 0), 100000));

  IF v_safe_minutes > 0 THEN
    INSERT INTO public.focus_sessions (id, user_id, task_title, category, duration_minutes, coins_earned, status, source, started_at, completed_at)
    VALUES ('legacy_' || v_uid::TEXT, v_uid, 'Dữ liệu Focus cũ (Legacy)', 'Legacy', v_safe_minutes, v_safe_coins, 'completed', 'legacy', NOW(), NOW());
  END IF;

  UPDATE public.profiles
  SET coins = coins + v_safe_coins,
      total_focus_minutes = total_focus_minutes + v_safe_minutes,
      player_level = GREATEST(1, 1 + ((total_focus_minutes + v_safe_minutes) / 60)),
      legacy_imported = TRUE,
      legacy_imported_at = NOW(),
      updated_at = NOW()
  WHERE id = v_uid;

  INSERT INTO public.player_islands (user_id, island_id)
  SELECT v_uid, i.id
  FROM public.islands i
  WHERE i.unlock_focus_minutes <= (v_profile.total_focus_minutes + v_safe_minutes)
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('imported_minutes', v_safe_minutes, 'imported_coins', v_safe_coins);
END;
$$;

-- 3. Complete Personal Task (+1 Coin, strict max 5 rewarded tasks/day)
CREATE OR REPLACE FUNCTION public.complete_task_with_reward(p_task_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_task public.tasks%ROWTYPE;
  v_daily public.task_daily_rewards%ROWTYPE;
  v_today DATE := CURRENT_DATE;
  v_coin_awarded INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_task FROM public.tasks WHERE id = p_task_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Task not found';
  END IF;

  IF v_task.status = 'completed' OR v_task.reward_claimed THEN
    RAISE EXCEPTION 'Task already completed or claimed';
  END IF;

  INSERT INTO public.task_daily_rewards (user_id, reward_date, rewarded_count, coins_earned)
  VALUES (v_uid, v_today, 0, 0)
  ON CONFLICT (user_id, reward_date) DO NOTHING;

  SELECT * INTO v_daily FROM public.task_daily_rewards
  WHERE user_id = v_uid AND reward_date = v_today
  FOR UPDATE;

  IF v_daily.rewarded_count < 5 THEN
    v_coin_awarded := 1;
    UPDATE public.task_daily_rewards
    SET rewarded_count = rewarded_count + 1,
        coins_earned = coins_earned + 1,
        updated_at = NOW()
    WHERE user_id = v_uid AND reward_date = v_today;

    UPDATE public.profiles
    SET coins = coins + 1,
        updated_at = NOW()
    WHERE id = v_uid;
  END IF;

  UPDATE public.tasks
  SET status = 'completed',
      reward_claimed = TRUE,
      completed_at = NOW()
  WHERE id = p_task_id AND user_id = v_uid;

  RETURN jsonb_build_object(
    'coin_awarded', v_coin_awarded,
    'daily_rewarded_count', v_daily.rewarded_count + v_coin_awarded
  );
END;
$$;

-- 4. Buy & Place Building (Server validates Coins, Island unlock, Bounds, Collision)
CREATE OR REPLACE FUNCTION public.buy_and_place_building(
  p_type TEXT,
  p_island_id TEXT,
  p_grid_x INTEGER,
  p_grid_y INTEGER,
  p_rotation SMALLINT DEFAULT 0
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_island public.islands%ROWTYPE;
  v_cost INTEGER;
  v_w INTEGER := 2;
  v_h INTEGER := 2;
  v_building_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_rotation NOT IN (0, 90, 180, 270) THEN
    RAISE EXCEPTION 'Invalid rotation';
  END IF;

  v_cost := CASE p_type
    WHEN 'creature_house' THEN 40
    WHEN 'farm_plot' THEN 30
    WHEN 'food_storage' THEN 60
    WHEN 'material_storage' THEN 55
    WHEN 'water_pond' THEN 45
    WHEN 'tree_garden' THEN 50
    WHEN 'research_lab' THEN 110
    WHEN 'decor_lantern' THEN 25
    WHEN 'main_hall' THEN 150
    ELSE -1
  END;

  IF v_cost < 0 THEN
    RAISE EXCEPTION 'Invalid building type';
  END IF;

  IF p_type = 'decor_lantern' THEN
    v_w := 1;
    v_h := 1;
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_profile.coins < v_cost THEN
    RAISE EXCEPTION 'Insufficient coins';
  END IF;

  SELECT * INTO v_island FROM public.islands WHERE id = p_island_id;
  IF NOT FOUND OR v_profile.total_focus_minutes < v_island.unlock_focus_minutes THEN
    RAISE EXCEPTION 'Island is locked';
  END IF;

  IF p_grid_x < 1 OR p_grid_y < 1 OR p_grid_x + v_w > 31 OR p_grid_y + v_h > 19 THEN
    RAISE EXCEPTION 'Out of island bounds';
  END IF;

  -- Overlap check (AABB intersection)
  IF EXISTS (
    SELECT 1 FROM public.buildings b
    WHERE b.user_id = v_uid
      AND b.island_id = p_island_id
      AND NOT (
        b.grid_x + b.width <= p_grid_x OR
        p_grid_x + v_w <= b.grid_x OR
        b.grid_y + b.height <= p_grid_y OR
        p_grid_y + v_h <= b.grid_y
      )
  ) THEN
    RAISE EXCEPTION 'Tile collision detected';
  END IF;

  UPDATE public.profiles SET coins = coins - v_cost, updated_at = NOW() WHERE id = v_uid;

  INSERT INTO public.buildings (user_id, type, island_id, grid_x, grid_y, width, height, rotation, level)
  VALUES (v_uid, p_type, p_island_id, p_grid_x, p_grid_y, v_w, v_h, p_rotation, 1)
  RETURNING id INTO v_building_id;

  IF p_type = 'farm_plot' THEN
    INSERT INTO public.farms (building_id, user_id) VALUES (v_building_id, v_uid);
  END IF;

  RETURN v_building_id;
END;
$$;

-- 5. Upgrade Building (Level 1 -> 5)
CREATE OR REPLACE FUNCTION public.upgrade_building(p_building_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_b public.buildings%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_cost INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT * INTO v_b FROM public.buildings WHERE id = p_building_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Building not found'; END IF;
  IF v_b.level >= 5 THEN RAISE EXCEPTION 'Max level reached'; END IF;

  v_cost := v_b.level * 50;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF v_profile.coins < v_cost THEN RAISE EXCEPTION 'Insufficient coins'; END IF;

  UPDATE public.profiles SET coins = coins - v_cost, updated_at = NOW() WHERE id = v_uid;
  UPDATE public.buildings SET level = level + 1 WHERE id = p_building_id;
  RETURN v_b.level + 1;
END;
$$;

-- 6. Plant & Harvest Farm (Enforces Storage Cap & Double-Harvest Lock)
CREATE OR REPLACE FUNCTION public.plant_farm(p_building_id UUID, p_crop_type TEXT)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_farm public.farms%ROWTYPE;
  v_duration_sec INTEGER;
  v_ready_at TIMESTAMPTZ;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT * INTO v_farm FROM public.farms WHERE building_id = p_building_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Farm not found'; END IF;
  IF v_farm.crop_type IS NOT NULL THEN RAISE EXCEPTION 'Farm already planted'; END IF;

  v_duration_sec := CASE p_crop_type
    WHEN 'seed' THEN 180
    WHEN 'rice' THEN 300
    WHEN 'vegetable' THEN 600
    WHEN 'fruit' THEN 900
    WHEN 'creature_food' THEN 1200
    ELSE -1
  END;
  IF v_duration_sec < 0 THEN RAISE EXCEPTION 'Invalid crop type'; END IF;

  v_ready_at := NOW() + make_interval(secs => v_duration_sec);

  UPDATE public.farms
  SET crop_type = p_crop_type, planted_at = NOW(), ready_at = v_ready_at, updated_at = NOW()
  WHERE building_id = p_building_id;

  RETURN v_ready_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.harvest_farm(p_building_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_farm public.farms%ROWTYPE;
  v_b public.buildings%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_total_qty INTEGER;
  v_cap INTEGER;
  v_yield INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT * INTO v_farm FROM public.farms WHERE building_id = p_building_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND OR v_farm.crop_type IS NULL THEN RAISE EXCEPTION 'Nothing to harvest'; END IF;
  IF NOW() < v_farm.ready_at THEN RAISE EXCEPTION 'Crop not ready yet'; END IF;

  SELECT * INTO v_b FROM public.buildings WHERE id = p_building_id;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;

  v_yield := 8 + (v_b.level - 1) * 3;
  SELECT COALESCE(SUM(quantity), 0) INTO v_total_qty FROM public.inventory WHERE user_id = v_uid;
  v_cap := public.fn_storage_capacity(v_profile.storage_level);

  IF v_total_qty + v_yield > v_cap THEN
    RAISE EXCEPTION 'Storage capacity exceeded';
  END IF;

  INSERT INTO public.inventory (user_id, item_id, category, quantity)
  VALUES (v_uid, v_farm.crop_type, 'food', v_yield)
  ON CONFLICT (user_id, item_id) DO UPDATE
  SET quantity = public.inventory.quantity + EXCLUDED.quantity, updated_at = NOW();

  UPDATE public.farms SET crop_type = NULL, planted_at = NULL, ready_at = NULL, updated_at = NOW()
  WHERE building_id = p_building_id;

  RETURN v_yield;
END;
$$;

-- 7. Feed & Evolve Creature (No Double Evolution, Server-Authoritative)
CREATE OR REPLACE FUNCTION public.evolve_creature(p_player_creature_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pc public.player_creatures%ROWTYPE;
  v_cur_sp public.creatures%ROWTYPE;
  v_next_sp public.creatures%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT * INTO v_pc FROM public.player_creatures WHERE id = p_player_creature_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Creature not found'; END IF;

  SELECT * INTO v_cur_sp FROM public.creatures WHERE id = v_pc.species_id;
  IF v_cur_sp.evolves_to IS NULL OR v_cur_sp.evolve_level IS NULL THEN
    RAISE EXCEPTION 'Creature is already at max stage';
  END IF;

  IF v_pc.level < v_cur_sp.evolve_level THEN
    RAISE EXCEPTION 'Creature level too low for evolution';
  END IF;

  SELECT * INTO v_next_sp FROM public.creatures WHERE id = v_cur_sp.evolves_to;

  UPDATE public.player_creatures
  SET species_id = v_next_sp.id,
      max_hp = v_next_sp.base_hp + (v_pc.level - 1) * 4,
      hp = v_next_sp.base_hp + (v_pc.level - 1) * 4,
      atk = v_next_sp.base_atk + (v_pc.level - 1) * 2,
      def = v_next_sp.base_def + (v_pc.level - 1) * 2,
      spd = v_next_sp.base_spd + (v_pc.level - 1) * 2,
      evolution_history = v_pc.evolution_history || jsonb_build_array(jsonb_build_object('from', v_cur_sp.id, 'to', v_next_sp.id, 'at', NOW()))
  WHERE id = p_player_creature_id;

  RETURN v_next_sp.id;
END;
$$;
