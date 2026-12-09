# Changelog

## 0.2.0 — eggs, hatchery, buildings on the server
- Migration `00006`: bảng `eggs`, `dragons`; RPC `buy_egg`, `incubate_egg`, `hatch_egg`, `place_building`, `move_building`, `upgrade_building`, `recall_building`, `get_world`; trigger `buildings_guard`; config trứng/công trình/đảo (kèm hình học).
- Frontend: đăng nhập Email/Password, cầu nối `window.DF`, wrapper RPC có retry cùng idempotency key và bảng dịch mã lỗi.
- `prototype.html`: chế độ online (Focus, trứng, Hatchery, công trình qua RPC; farm/market bị khóa), chế độ offline giữ nguyên.
- Thêm `supabase/tests` (72 kiểm tra SQL + 25 end-to-end). Hai lỗi do kiểm thử phát hiện và đã sửa: biến trùng tên cột trong kiểm tra chồng lấn; toán tử `@>` của jsonb so sánh mảng như tập hợp nên ô (0,7) bị coi là trùng (7,0).

## 0.1.0 — baseline folder
- Chốt reward 1 Coin / verified Focus minute.
- Chốt island milestones 0/120/300/600/1200.
- Thêm one-time legacy import; legacy Focus không được tính là verified.
- Thêm Supabase client/RPC wrapper và tài liệu chạy dự án.

## 0.3.0 — Module 3: farm, market, dragon care & income online
- Migration `00009`: thêm cột `dragons.version`, sửa `ref_id` trùng khóa trong `game_transactions_once` cho các RPC lặp lại (`plant_crop`, `sell_food`, `buy_food`, `gem_food`, `claim_income`), mặc định `last_income_at = now()` khi nở rồng, và mở nâng cấp Farm bằng Coins + thức ăn.
- Frontend (`gameApi.ts`, `main.ts`, `prototype.html`): mở khóa và kết nối Nông trại (`plant_crop`, `harvest_crop`), Chợ (`sell_food`, `gem_food`), Chăm sóc rồng (`feed_dragon`, `pet_dragon`, `evolve_dragon`) và Thu nhập rồng (`claim_income`) lên máy chủ thay vì thông báo "chưa nối với máy chủ (module sau)".

## 0.2.2 — fixes from the Netlify screenshot
- Toast không còn bị bảng bên phải che: z-index cao hơn, rộng tối đa 560px và tự xuống dòng.
- Online: nút Gieo/Bán/Thu vàng bị khóa kèm thông báo ngay trong bảng, thay vì bấm rồi mới báo lỗi.
- Đổi tên migration `deepseek_sql_*.sql` thành `20261208000007_*.sql` và `20261208000008_*.sql` (Supabase CLI bỏ qua tên không có timestamp).

## 0.2.1 — dragon animations
- Thêm `frontend/public/dragon-art.js` (DragonArt) và nối vào `prototype.html`: thở/idle luôn chạy; Ăn khi cho ăn, Phun lửa khi lên cấp, Bay khi tiến hóa và khi rồng mới nở, Ngủ khi 23h–5h hoặc năng lượng thấp, mặt tim sau khi vuốt ve.
- Nút "Xem hoạt ảnh" trong chi tiết rồng để xem thử Ăn/Ngủ/Phun/Bay.
- Ảnh thu nhỏ trong Bộ sưu tập và rồng thứ 7 trở đi trên bản đồ không chạy animation để giữ hiệu năng.
