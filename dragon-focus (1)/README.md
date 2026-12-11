# Dragon Focus — Pixel Art RPG & Original Creature Island

> **Focus your time. Raise original creatures. Explore open-world pixel islands.**

Dragon Focus là ứng dụng web quản lý thời gian tập trung kết hợp trò chơi nhập vai **Pixel Art RPG** với 9 sinh vật nguyên bản lấy cảm hứng từ thiên nhiên và nông nghiệp Việt Nam, bản đồ thế giới mở 5 vùng (camera cố định theo từng vùng), xây dựng đảo trực quan và đồng bộ Supabase.

---

## Tính năng chính

1. **9 Sinh vật nguyên bản (#001 – #009) & 10 trạng thái hoạt ảnh Pixel Art**
   - **Hệ Cỏ:** `#001 Hạt Lúa` → (Lv.16) `#002 Bông Lúa` → (Lv.36) `#003 Lúa Chín Cúi Đầu`
   - **Hệ Lửa:** `#004 Kiến Lửa` → (Lv.16) `#005 Kiến Cánh` → (Lv.36) `#006 Kiến Ba Khoang`
   - **Hệ Nước/Đất:** `#007 Nghé` → (Lv.16) `#008 Sửu Nhi` → (Lv.36) `#009 Trâu Nước`
   - 10 trạng thái hoạt ảnh (`idle`, `walk`, `run`, `eat`, `sleep`, `happy`, `attack`, `hurt`, `level_up`, `evolution`) vẽ bằng pixel-art canvas sắc nét (`image-rendering: pixelated`).
   - Tiến hóa yêu cầu xác nhận rõ ràng, cập nhật chỉ số (`HP`, `ATK`, `DEF`, `SPD`), kỹ năng và lưu lịch sử tiến hóa (chống tiến hóa trùng).

2. **Bản đồ Thế giới mở 2D Top-Down (5 khu vực, camera cố định theo vùng)**
   - **Đảo Khởi Nguyên** (0p) → **Đồng Lúa Vàng** (120p) → **Rừng Hỏa Diệm** (300p) → **Đầm Lầy Thủy Sinh** (600p) → **Núi Linh Thạch** (1200p).
   - Di chuyển bằng `WASD` / phím mũi tên, D-pad trên màn hình hoặc click chuột.
   - Tương tác với NPC bản địa, điểm tài nguyên trên bản đồ và cổng dịch chuyển giữa các vùng đã mở khóa.

3. **Hệ thống Công trình (9 loại), Nông trại & Kho đồ phân loại**
   - **Build Mode trực quan:** Hiện bóng công trình theo con trỏ chuột (màu **xanh** = hợp lệ, màu **đỏ** = trùng ô/địa hình cấm/chưa mở khóa). Không trừ Coin nếu đặt thất bại.
   - Hỗ trợ **Di chuyển, Xoay (0°/90°/180°/270°), Nâng cấp (Lv.1–5), Tháo dỡ**.
   - Nông trại thời gian thực (`plantedAt` / `readyAt`) và Kho đồ 8 vật phẩm (`seed`, `rice`, `vegetable`, `fruit`, `creature_food`, `wood`, `stone`, `magic_crystal`) có giới hạn sức chứa.

4. **Focus Timer, Nhiệm vụ ngày (+1 Coin, tối đa 5/ngày) & Legacy Import**
   - `1 phút Focus hợp lệ = 1 Coin`, chống nhận thưởng trùng lặp.
   - Task cá nhân: tạo/xóa/lọc theo ngày & trạng thái, hoàn thành nhận `+1 Coin` (tối đa **5 task được thưởng Coin/ngày**).
   - **Legacy Focus Importer:** Cho phép nhập dữ liệu Focus cũ 1 lần duy nhất (`legacy_imported`).

---

## Cài đặt & Chạy Local

```bash
npm install
cp .env.example .env
npm run dev
```

### Kiểm tra TypeScript, Build & Test

```bash
npm run lint
npm run build
npx tsx tests/gameRules.test.ts
```

---

## Cấu hình Supabase & Deploy Netlify

1. Tạo dự án trên [Supabase](https://supabase.com) và chạy lần lượt 3 file SQL trong `supabase/migrations/`:
   - `202612100001_dragon_focus_schema.sql` (10 bảng + seed dữ liệu + RLS policies)
   - `202612100002_dragon_focus_rpcs.sql` (`bootstrap_new_player`, `complete_focus_session`, `import_legacy_focus`, `complete_task_with_reward`, `buy_and_place_building`, `upgrade_building`, `plant_farm`, `harvest_farm`, `evolve_creature`)
   - `202612100003_dragon_focus_extra_rpcs.sql` (`move_or_rotate_building`, `remove_building`, `feed_creature`, `upgrade_storage`)
2. Điền biến môi trường vào `.env` (chỉ dùng **Anon Key** ở frontend, tuyệt đối không đưa `service_role` key vào client):
   ```env
   VITE_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
   VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
   ```
   *(Nếu chưa cấu hình `.env`, ứng dụng tự động chạy ở chế độ Local Preview an toàn và tự động chuyển dữ liệu `dragon_focus_state_v1` nếu có.)*
3. Deploy lên **Netlify**: repo đã có sẵn `netlify.toml` (`npm run build`, publish `dist`, SPA redirect `/* -> /index.html`).
