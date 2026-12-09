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
