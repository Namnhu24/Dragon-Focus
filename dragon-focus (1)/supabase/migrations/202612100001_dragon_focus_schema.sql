-- ============================================================================
-- Dragon Focus: Pixel Art RPG - Initial Relational Schema & RLS
-- Safe, idempotent migration preserving existing player data
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Profiles (Authoritative Coin, Focus Minutes, Level, Storage)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL DEFAULT 'Nhà Thám Hiểm',
  avatar_id TEXT NOT NULL DEFAULT 'tamer_01',
  coins INTEGER NOT NULL DEFAULT 80 CHECK (coins >= 0),
  gems INTEGER NOT NULL DEFAULT 5 CHECK (gems >= 0),
  total_focus_minutes INTEGER NOT NULL DEFAULT 0 CHECK (total_focus_minutes >= 0),
  player_level INTEGER NOT NULL DEFAULT 1 CHECK (player_level >= 1),
  storage_level INTEGER NOT NULL DEFAULT 1 CHECK (storage_level >= 1 AND storage_level <= 6),
  streak_current INTEGER NOT NULL DEFAULT 1 CHECK (streak_current >= 0),
  streak_best INTEGER NOT NULL DEFAULT 1 CHECK (streak_best >= 0),
  last_focus_date DATE,
  legacy_imported BOOLEAN NOT NULL DEFAULT FALSE,
  legacy_imported_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Focus Sessions (Supports verified server timestamps & one-time legacy import)
CREATE TABLE IF NOT EXISTS public.focus_sessions (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Học tập',
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
  coins_earned INTEGER NOT NULL DEFAULT 0 CHECK (coins_earned >= 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('running', 'paused', 'completed', 'cancelled')),
  source TEXT NOT NULL DEFAULT 'verified' CHECK (source IN ('verified', 'legacy')),
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_completed
  ON public.focus_sessions(user_id, completed_at DESC);

-- 3. Personal Tasks (+1 Coin per completion, max 5 rewarded/day)
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  description TEXT NOT NULL DEFAULT '',
  scheduled_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  reward_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_user_date
  ON public.tasks(user_id, scheduled_date DESC);

-- 4. Daily Task Reward Cap Tracker (Max 5 rewarded tasks per user per day)
CREATE TABLE IF NOT EXISTS public.task_daily_rewards (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reward_date DATE NOT NULL DEFAULT CURRENT_DATE,
  rewarded_count INTEGER NOT NULL DEFAULT 0 CHECK (rewarded_count >= 0 AND rewarded_count <= 5),
  coins_earned INTEGER NOT NULL DEFAULT 0 CHECK (coins_earned >= 0 AND coins_earned <= 5),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, reward_date)
);

-- 5. Creature Species Catalog (Original Fantasy Creatures)
CREATE TABLE IF NOT EXISTS public.creatures (
  id TEXT PRIMARY KEY,
  dex_number TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  element TEXT NOT NULL CHECK (element IN ('grass', 'fire', 'water_earth')),
  stage SMALLINT NOT NULL CHECK (stage IN (1, 2, 3)),
  rarity TEXT NOT NULL,
  base_hp INTEGER NOT NULL,
  base_atk INTEGER NOT NULL,
  base_def INTEGER NOT NULL,
  base_spd INTEGER NOT NULL,
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  description TEXT NOT NULL,
  evolves_to TEXT REFERENCES public.creatures(id),
  evolve_level INTEGER
);

-- 6. Player Owned Creatures
CREATE TABLE IF NOT EXISTS public.player_creatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  species_id TEXT NOT NULL REFERENCES public.creatures(id),
  nickname TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  hp INTEGER NOT NULL,
  max_hp INTEGER NOT NULL,
  atk INTEGER NOT NULL,
  def INTEGER NOT NULL,
  spd INTEGER NOT NULL,
  hunger INTEGER NOT NULL DEFAULT 85 CHECK (hunger >= 0 AND hunger <= 100),
  happiness INTEGER NOT NULL DEFAULT 90 CHECK (happiness >= 0 AND happiness <= 100),
  energy INTEGER NOT NULL DEFAULT 95 CHECK (energy >= 0 AND energy <= 100),
  mood_state TEXT NOT NULL DEFAULT 'idle',
  habitat_building_id UUID,
  evolution_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_hunger_update_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  obtained_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_creatures_user
  ON public.player_creatures(user_id);

-- 7. Categorized Inventory (8 items: seed, rice, vegetable, fruit, creature_food, wood, stone, magic_crystal)
CREATE TABLE IF NOT EXISTS public.inventory (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('food', 'material')),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, item_id)
);

-- 8. Islands / Open-World Regions Catalog + User Unlock Log
CREATE TABLE IF NOT EXISTS public.islands (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unlock_focus_minutes INTEGER NOT NULL CHECK (unlock_focus_minutes >= 0),
  biome TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.player_islands (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  island_id TEXT NOT NULL REFERENCES public.islands(id),
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, island_id)
);

-- 9. Buildings Placed on Open-World Grid (Prevents overlapping tiles)
CREATE TABLE IF NOT EXISTS public.buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  island_id TEXT NOT NULL REFERENCES public.islands(id),
  grid_x INTEGER NOT NULL CHECK (grid_x >= 0),
  grid_y INTEGER NOT NULL CHECK (grid_y >= 0),
  width INTEGER NOT NULL DEFAULT 2 CHECK (width >= 1),
  height INTEGER NOT NULL DEFAULT 2 CHECK (height >= 1),
  rotation SMALLINT NOT NULL DEFAULT 0 CHECK (rotation IN (0, 90, 180, 270)),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 5),
  placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_buildings_user_island
  ON public.buildings(user_id, island_id);

-- 10. Farms (Real planted_at / ready_at timestamps)
CREATE TABLE IF NOT EXISTS public.farms (
  building_id UUID PRIMARY KEY REFERENCES public.buildings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  crop_type TEXT,
  planted_at TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Seed Original Catalog Data (Idempotent Upserts)
-- ============================================================================

INSERT INTO public.islands (id, name, unlock_focus_minutes, biome, description) VALUES
  ('starter', 'Đảo Khởi Nguyên', 0, 'meadow', 'Vùng đất đầu tiên với nhà chính, nông trại, kho đồ và bãi cỏ xanh mát.'),
  ('rice_fields', 'Đồng Lúa Vàng', 120, 'rice_paddy', 'Cánh đồng lúa Việt Nam óng ả, ao sen và hệ sinh thái sinh vật hệ Cỏ.'),
  ('fire_forest', 'Rừng Hỏa Diệm', 300, 'ember_woods', 'Khu rừng cổ thụ đỏ cam, suối dung nham ấm áp và hang đá Kiến Lửa.'),
  ('aquatic_marsh', 'Đầm Lầy Thủy Sinh', 600, 'wetland', 'Vùng sông hồ lau sậy màu mỡ nơi Nghé và Trâu Nước sinh sống.'),
  ('spirit_mountain', 'Núi Linh Thạch', 1200, 'crystal_peak', 'Đỉnh núi linh thạch huyền bí giàu tinh thể phép thuật và thử thách khám phá.')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  unlock_focus_minutes = EXCLUDED.unlock_focus_minutes,
  biome = EXCLUDED.biome,
  description = EXCLUDED.description;

INSERT INTO public.creatures (id, dex_number, name, element, stage, rarity, base_hp, base_atk, base_def, base_spd, skills, description, evolves_to, evolve_level) VALUES
  ('hat_lua', '#001', 'Hạt Lúa', 'grass', 1, 'Common', 68, 12, 18, 14, '["Mầm Sống", "Quang Hợp Nhẹ"]'::jsonb, 'Hạt giống lúa vàng nhỏ nhắn mang tinh linh mùa màng Việt Nam.', NULL, 16),
  ('bong_lua', '#002', 'Bông Lúa', 'grass', 2, 'Rare', 112, 22, 32, 22, '["Mầm Sống", "Quang Hợp Nhẹ", "Gió Đồng Nội"]'::jsonb, 'Vươn cao cùng lá xanh mướt và bông lúa trĩu hạt tỏa sáng.', NULL, 36),
  ('lua_chin_cui_dau', '#003', 'Lúa Chín Cúi Đầu', 'grass', 3, 'Epic', 180, 36, 54, 30, '["Gió Đồng Nội", "Mùa Vàng Hồi Sinh", "Lá Chắn Ngọc Lúa"]'::jsonb, 'Tinh linh mùa màng tối thượng biểu trưng cho sự khiêm nhường và trù phú.', NULL, NULL),
  ('kien_lua', '#004', 'Kiến Lửa', 'fire', 1, 'Common', 52, 20, 11, 24, '["Cắn Tia Lửa", "Bước Chạy Nóng"]'::jsonb, 'Chiến binh kiến đỏ cam nhanh nhẹn sinh sống bên rìa rừng lửa.', NULL, 16),
  ('kien_canh', '#005', 'Kiến Cánh', 'fire', 2, 'Rare', 86, 36, 18, 40, '["Cắn Tia Lửa", "Đôi Cánh Tro Tàn", "Xung Kích Lửa"]'::jsonb, 'Kiến lửa mọc đôi cánh rực sáng, tốc độ áp đảo giữa bầu trời.', NULL, 36),
  ('kien_ba_khoang', '#006', 'Kiến Ba Khoang', 'fire', 3, 'Epic', 136, 58, 28, 62, '["Xung Kích Lửa", "Giáp Ba Khoang", "Bão Lửa Đỏ Đen"]'::jsonb, 'Hộ vệ lửa ba khoang dũng mãnh với giáp đen cam rực cháy.', NULL, NULL),
  ('nghe', '#007', 'Nghé', 'water_earth', 1, 'Common', 84, 14, 20, 12, '["Húc Bùn", "Làn Nước Mát"]'::jsonb, 'Chú nghé nhỏ hiền lành thích ngâm mình dưới ao làng.', NULL, 16),
  ('suu_nhi', '#008', 'Sửu Nhi', 'water_earth', 2, 'Rare', 142, 26, 36, 18, '["Làn Nước Mát", "Giáp Phù Sa", "Sóng Ruộng"]'::jsonb, 'Nghé trưởng thành mang giáp đất phù sa và cặp sừng uốn cong.', NULL, 36),
  ('trau_nuoc', '#009', 'Trâu Nước', 'water_earth', 3, 'Epic', 228, 42, 60, 24, '["Giáp Phù Sa", "Đại Hồng Thủy", "Bức Tường Đồng Bùn"]'::jsonb, 'Thần thú đồng quê vững chãi như thành đồng, bảo vệ nguồn nước vương quốc.', NULL, NULL)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  base_hp = EXCLUDED.base_hp,
  base_atk = EXCLUDED.base_atk,
  base_def = EXCLUDED.base_def,
  base_spd = EXCLUDED.base_spd,
  skills = EXCLUDED.skills,
  description = EXCLUDED.description,
  evolve_level = EXCLUDED.evolve_level;

UPDATE public.creatures SET evolves_to = 'bong_lua' WHERE id = 'hat_lua';
UPDATE public.creatures SET evolves_to = 'lua_chin_cui_dau' WHERE id = 'bong_lua';
UPDATE public.creatures SET evolves_to = 'kien_canh' WHERE id = 'kien_lua';
UPDATE public.creatures SET evolves_to = 'kien_ba_khoang' WHERE id = 'kien_canh';
UPDATE public.creatures SET evolves_to = 'suu_nhi' WHERE id = 'nghe';
UPDATE public.creatures SET evolves_to = 'trau_nuoc' WHERE id = 'suu_nhi';

-- ============================================================================
-- Enable Row Level Security (RLS) on All User Tables
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_daily_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_creatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.islands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_islands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farms ENABLE ROW LEVEL SECURITY;

-- Public read-only catalogs
DROP POLICY IF EXISTS "Catalog creatures readable by authenticated" ON public.creatures;
CREATE POLICY "Catalog creatures readable by authenticated" ON public.creatures
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Catalog islands readable by authenticated" ON public.islands;
CREATE POLICY "Catalog islands readable by authenticated" ON public.islands
  FOR SELECT USING (true);

-- Strict owner-only policies (No direct Coin/reward tampering from client)
DROP POLICY IF EXISTS "Users select own profile" ON public.profiles;
CREATE POLICY "Users select own profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users insert own profile" ON public.profiles;
CREATE POLICY "Users insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users select own focus_sessions" ON public.focus_sessions;
CREATE POLICY "Users select own focus_sessions" ON public.focus_sessions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own tasks select" ON public.tasks;
CREATE POLICY "Users manage own tasks select" ON public.tasks
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own tasks insert" ON public.tasks;
CREATE POLICY "Users manage own tasks insert" ON public.tasks
  FOR INSERT WITH CHECK (auth.uid() = user_id AND status = 'pending' AND reward_claimed = FALSE);

DROP POLICY IF EXISTS "Users manage own tasks delete" ON public.tasks;
CREATE POLICY "Users manage own tasks delete" ON public.tasks
  FOR DELETE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users select own daily rewards" ON public.task_daily_rewards;
CREATE POLICY "Users select own daily rewards" ON public.task_daily_rewards
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users select own creatures" ON public.player_creatures;
CREATE POLICY "Users select own creatures" ON public.player_creatures
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own creature nickname" ON public.player_creatures;
CREATE POLICY "Users update own creature nickname" ON public.player_creatures
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users select own inventory" ON public.inventory;
CREATE POLICY "Users select own inventory" ON public.inventory
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users select own islands" ON public.player_islands;
CREATE POLICY "Users select own islands" ON public.player_islands
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users select own buildings" ON public.buildings;
CREATE POLICY "Users select own buildings" ON public.buildings
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users select own farms" ON public.farms;
CREATE POLICY "Users select own farms" ON public.farms
  FOR SELECT USING (auth.uid() = user_id);
