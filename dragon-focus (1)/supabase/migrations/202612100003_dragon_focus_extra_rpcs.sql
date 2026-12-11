-- ============================================================================
-- Dragon Focus: Additional Server RPCs (Move/Rotate/Remove Building, Care, Storage, Foraging)
-- ============================================================================

-- Move or Rotate Building with server-side collision & bounds verification
CREATE OR REPLACE FUNCTION public.move_or_rotate_building(
  p_building_id UUID,
  p_island_id TEXT,
  p_grid_x INTEGER,
  p_grid_y INTEGER,
  p_rotation SMALLINT DEFAULT 0
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_b public.buildings%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_island public.islands%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_rotation NOT IN (0, 90, 180, 270) THEN RAISE EXCEPTION 'Invalid rotation'; END IF;

  SELECT * INTO v_b FROM public.buildings WHERE id = p_building_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Building not found'; END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  SELECT * INTO v_island FROM public.islands WHERE id = p_island_id;
  IF NOT FOUND OR v_profile.total_focus_minutes < v_island.unlock_focus_minutes THEN
    RAISE EXCEPTION 'Target region is locked';
  END IF;

  IF p_grid_x < 1 OR p_grid_y < 1 OR p_grid_x + v_b.width > 31 OR p_grid_y + v_b.height > 19 THEN
    RAISE EXCEPTION 'Out of region bounds';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.buildings b
    WHERE b.user_id = v_uid
      AND b.id <> p_building_id
      AND b.island_id = p_island_id
      AND NOT (
        b.grid_x + b.width <= p_grid_x OR
        p_grid_x + v_b.width <= b.grid_x OR
        b.grid_y + b.height <= p_grid_y OR
        p_grid_y + v_b.height <= b.grid_y
      )
  ) THEN
    RAISE EXCEPTION 'Tile overlap detected';
  END IF;

  UPDATE public.buildings
  SET island_id = p_island_id, grid_x = p_grid_x, grid_y = p_grid_y, rotation = p_rotation
  WHERE id = p_building_id;
END;
$$;

-- Dismantle/Remove non-core building & refund 50% Coin cost
CREATE OR REPLACE FUNCTION public.remove_building(p_building_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_b public.buildings%ROWTYPE;
  v_refund INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;

  SELECT * INTO v_b FROM public.buildings WHERE id = p_building_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Building not found'; END IF;
  IF v_b.type = 'main_hall' THEN RAISE EXCEPTION 'Cannot dismantle main hall'; END IF;

  v_refund := CASE v_b.type
    WHEN 'creature_house' THEN 20
    WHEN 'farm_plot' THEN 15
    WHEN 'food_storage' THEN 30
    WHEN 'material_storage' THEN 25
    WHEN 'water_pond' THEN 20
    WHEN 'tree_garden' THEN 25
    WHEN 'research_lab' THEN 55
    WHEN 'decor_lantern' THEN 12
    ELSE 0
  END;

  DELETE FROM public.buildings WHERE id = p_building_id AND user_id = v_uid;
  UPDATE public.profiles SET coins = coins + v_refund, updated_at = NOW() WHERE id = v_uid;
  RETURN v_refund;
END;
$$;

-- Feed Creature (Consumes 1 food item, boosts Hunger, Happiness, EXP & Levels)
CREATE OR REPLACE FUNCTION public.feed_creature(
  p_player_creature_id UUID,
  p_item_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_pc public.player_creatures%ROWTYPE;
  v_inv public.inventory%ROWTYPE;
  v_xp_gain INTEGER;
  v_new_xp INTEGER;
  v_new_level INTEGER;
  v_xp_cap INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF p_item_id NOT IN ('seed', 'rice', 'vegetable', 'fruit', 'creature_food') THEN
    RAISE EXCEPTION 'Item is not edible';
  END IF;

  SELECT * INTO v_inv FROM public.inventory WHERE user_id = v_uid AND item_id = p_item_id FOR UPDATE;
  IF NOT FOUND OR v_inv.quantity < 1 THEN
    RAISE EXCEPTION 'Not enough food in inventory';
  END IF;

  SELECT * INTO v_pc FROM public.player_creatures WHERE id = p_player_creature_id AND user_id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Creature not found'; END IF;

  v_xp_gain := CASE p_item_id
    WHEN 'creature_food' THEN 45
    WHEN 'fruit' THEN 32
    WHEN 'vegetable' THEN 26
    WHEN 'rice' THEN 22
    ELSE 15
  END;

  v_new_xp := v_pc.xp + v_xp_gain;
  v_new_level := v_pc.level;
  v_xp_cap := 25 + (v_new_level - 1) * 10;

  WHILE v_new_xp >= v_xp_cap LOOP
    v_new_xp := v_new_xp - v_xp_cap;
    v_new_level := v_new_level + 1;
    v_xp_cap := 25 + (v_new_level - 1) * 10;
  END LOOP;

  UPDATE public.inventory SET quantity = quantity - 1, updated_at = NOW()
  WHERE user_id = v_uid AND item_id = p_item_id;

  UPDATE public.player_creatures
  SET level = v_new_level,
      xp = v_new_xp,
      max_hp = v_pc.max_hp + (v_new_level - v_pc.level) * 4,
      hp = LEAST(v_pc.max_hp + (v_new_level - v_pc.level) * 4, v_pc.hp + 15),
      atk = v_pc.atk + (v_new_level - v_pc.level) * 2,
      def = v_pc.def + (v_new_level - v_pc.level) * 2,
      spd = v_pc.spd + (v_new_level - v_pc.level) * 2,
      hunger = LEAST(100, v_pc.hunger + 25),
      happiness = LEAST(100, v_pc.happiness + 12),
      energy = LEAST(100, v_pc.energy + 8),
      mood_state = 'eat',
      last_hunger_update_at = NOW()
  WHERE id = p_player_creature_id;

  RETURN jsonb_build_object('level', v_new_level, 'xp', v_new_xp);
END;
$$;

-- Upgrade Storage Capacity
CREATE OR REPLACE FUNCTION public.upgrade_storage()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_cost INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  IF v_profile.storage_level >= 6 THEN RAISE EXCEPTION 'Storage at max level'; END IF;

  v_cost := v_profile.storage_level * 80;
  IF v_profile.coins < v_cost THEN RAISE EXCEPTION 'Insufficient coins'; END IF;

  UPDATE public.profiles
  SET coins = coins - v_cost,
      storage_level = storage_level + 1,
      updated_at = NOW()
  WHERE id = v_uid;

  RETURN v_profile.storage_level + 1;
END;
$$;
