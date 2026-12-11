# Changelog

## 0.5.0 — islands, task rewards, build safeguards (on top of the verified 0.4.1)
- Migration `00013_new_islands_task_rewards.sql`: 3 đảo mới (Desert Dunes 1800p, Lotus Lake 2600p, Sakura Grove 3600p); `claim_task_reward` (+1 Coin mỗi nhiệm vụ hoàn thành, tối đa 5 nhiệm vụ được thưởng mỗi ngày theo múi giờ người chơi, mỗi nhiệm vụ chỉ thưởng một lần); `task_reward_status`; `set_timezone` (đổi tối đa 1 lần/24 giờ). Cấu hình ở `game_config`: `tasks`, `islands`.
- `prototype.html`: 3 đảo mới; hoàn thành nhiệm vụ gọi `claim_task_reward` và hiện "hôm nay x/5"; cửa hàng ghi rõ còn thiếu bao nhiêu Coins; thao tác bị chặn khi đang xử lý giờ báo lý do thay vì im lặng, và tự mở khóa sau 20 giây nếu máy chủ không phản hồi; tự gửi múi giờ trình duyệt lên máy chủ.
- Tests: `module7_tasks_islands_test.py` (23 kiểm tra) và một kiểm tra mới trong `e2e/bridge_e2e.js` (hoàn thành nhiệm vụ = +1 Coin trên server và trên trang). CHƯA được chạy, hãy chạy `run-tests.sh`.

## 0.4.1 — test fix (no game change)
- `module6_fixes_test.py`: the check "stale device cannot complete a longer session" used a 1-minute plan, which the 2 minutes verified up to the last heartbeat legitimately satisfy, so it failed and stopped the whole suite before the end-to-end tests ran. It now uses a 4-minute and a 10-minute plan (Complete refused, no Coins paid, session frozen at the last heartbeat after the next read). The server logic was already correct.

## 0.3.0 — focus contact + legacy cap
- Migration `00012_focus_contact_and_legacy_cap.sql`:
  - `focus_complete` và `focus_pause` coi lệnh của người chơi là một lần liên lạc trực tiếp (cập nhật heartbeat) trước khi tính giờ. Trước đây thời gian bị chặn ở heartbeat cuối (tối đa 15 giây cũ), nên Complete đúng giờ vẫn có thể bị `not_finished`. Thiết bị cũ không gửi heartbeat vẫn không kéo dài được phiên.
  - `import_legacy_state` không còn cho nhập tới 1 tỷ Coins: số Coins được cấp bị giới hạn theo `game_config.legacy` (`max_coins` 500, `max_focus_minutes` 6000, có thể chỉnh), được CỘNG vào ví (không ghi đè), ledger gắn `is_legacy`; số khai và số được cấp đều lưu trong `legacy_imports`.
- Thêm `supabase/tests/module6_fixes_test.py` (9 kiểm tra).

## 0.4.0 — the four open items closed (migration 00011)
- Farm upgrade: `upgrade_building` takes the food (10 corn, 15 rice, 20 vegetable, 20 fruit for levels 1-4) in the same transaction as the Coins; the "module sau" block in the client is gone.
- Feed rule: the server now refuses food at hunger >= 90 (`feed_max_hunger`), the same as the offline game.
- Income: `get_farm()` returns `income_pending` (the exact amount `claim_income` would pay, computed in a rolled-back sub-transaction); the client shows it instead of its own clock.
- Tasks: stored in `tasks` (RLS, per-user limit) and synced; a Focus session started on a task sends its id.
- Achievements: `claim_achievements()` evaluates t100/t500/t1500/t3000/s7/d5/adult on the server and pays gems once (unique row + unique ledger reference). Client-side unlocking is disabled online.
- Client also re-syncs every 60 s while idle (other devices, offline income).
- Tests: `module5_upgrade_income_ach_test.py` (21), e2e 40; module 2 check for the old upgrade block updated.

## 0.3.0 — farm and dragon care wired to the server
- Frontend: `gameApi.ts` + bridge `window.DF` get `farm, plant, harvest, sell, gemFood, feed, pet, evolve, claim`. Online, `prototype.html` now plants, harvests, sells, feeds, pets, evolves and claims income through RPCs; food, plots, hunger/happiness, dragon level/xp/evolution and the warehouse cap come from `get_farm()`. The old "locked" banner is gone.
- Migration `00010`: server-side allowed foods per species (`food_not_allowed`), and three defects found by the new tests:
  1. `evolve_dragon` updated a column that does not exist (`dragons.version`): no dragon could ever evolve.
  2. Harvest yield was +20%/level (level 5 = 18); now 100/120/140/170/200% (10/12/14/17/20).
  3. Selling paid 2-14 Coins per unit against a 3-35 Coin seed for 10 units, so planting printed money. Selling 10 now returns 40% of one seed price.
- Tests: `module4_farm_care_test.py` (34 checks); e2e gains farm/feed checks (32 total). Two outdated e2e checks (lock banner, local-only dragon level) were replaced.
- Still local/blocked online: Farm upgrade (needs food on the server: `upgrade_needs_food_module`), tasks, achievements.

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

## 0.2.3 — ledger duplicate-key bug
- Migration `00009_fix_ledger_refs.sql`: sửa lỗi `duplicate key value violates unique constraint "game_transactions_once"` khi trồng lại cùng một ô, bán/mua thức ăn lần thứ hai, mua thức ăn bằng gem lần thứ hai, nhận thu nhập rồng lần thứ hai trong ngày. Nguyên nhân: 5 RPC ở migration 007 dùng `ref_id` không duy nhất cho mỗi lần thao tác. Mỗi dòng sổ cái nay có `ref_id` kèm khóa idempotency của lệnh.
- Thêm `supabase/tests/module3_farm_ledger_test.py` (13 kiểm tra, 6 trong số đó tái hiện đúng lỗi trước khi sửa).
- `gameApi.ts`: thông báo tiếng Việt cho lỗi nông trại/chăm rồng; mã lỗi kỹ thuật `game_transactions_once` không còn hiện thô ra màn hình.

## 0.2.2 — fixes from the Netlify screenshot
- Toast không còn bị bảng bên phải che: z-index cao hơn, rộng tối đa 560px và tự xuống dòng.
- Online: nút Gieo/Bán/Thu vàng bị khóa kèm thông báo ngay trong bảng, thay vì bấm rồi mới báo lỗi.
- Đổi tên migration `deepseek_sql_*.sql` thành `20261208000007_*.sql` và `20261208000008_*.sql` (Supabase CLI bỏ qua tên không có timestamp).

## 0.2.1 — dragon animations
- Thêm `frontend/public/dragon-art.js` (DragonArt) và nối vào `prototype.html`: thở/idle luôn chạy; Ăn khi cho ăn, Phun lửa khi lên cấp, Bay khi tiến hóa và khi rồng mới nở, Ngủ khi 23h–5h hoặc năng lượng thấp, mặt tim sau khi vuốt ve.
- Nút "Xem hoạt ảnh" trong chi tiết rồng để xem thử Ăn/Ngủ/Phun/Bay.
- Ảnh thu nhỏ trong Bộ sưu tập và rồng thứ 7 trở đi trên bản đồ không chạy animation để giữ hiệu năng.
