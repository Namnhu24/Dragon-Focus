# Dragon Focus — project folder

Bộ mã nguồn được tổ chức lại từ `files.zip`, áp dụng ba quyết định đã chốt:

- Focus hợp lệ: **1 phút = 1 Coin**; không thưởng phiên đầu tiên, không giới hạn theo ngày.
- Mốc đảo: **0 / 120 / 300 / 600 / 1.200 phút Focus đã xác minh**.
- Dữ liệu cũ: **nhập một lần/tài khoản**, ghi nhận riêng là legacy; thời gian Focus cũ không cộng vào thời gian Focus đã xác minh.

## Cấu trúc

```text
dragon-focus/
├── frontend/
│   ├── public/prototype.html       # giao diện game hiện có, giữ nguyên làm prototype
│   ├── src/lib/supabase.ts         # Supabase client
│   ├── src/lib/gameApi.ts          # API Focus + import legacy
│   ├── src/main.ts                 # app shell kiểm tra kết nối
│   ├── index.html
│   ├── package.json
│   └── .env.example
├── supabase/
│   ├── migrations/                 # 5 migration theo thứ tự
│   └── tests/                      # checklist kiểm thử
└── docs/
    └── Dragon_Focus.original-upload.html
```

## Chạy frontend

1. Cài Node.js 20.19+ hoặc 22.12+.
2. `cd frontend`
3. `npm install`
4. Sao chép `.env.example` thành `.env`, điền URL và anon key của Supabase.
5. `npm run dev`

`prototype.html` là bản giao diện cũ được bảo toàn để tham khảo. Nó vẫn có state/gameplay phía trình duyệt và chưa được chuyển hoàn toàn sang API Supabase. Không dùng file đó như bản production hoặc cấp Coin thật.

## Áp dụng Supabase

1. Tạo project Supabase.
2. Chạy lần lượt các file trong `supabase/migrations/` theo tên tăng dần bằng Supabase CLI hoặc SQL Editor.
3. Bật Email/Password trong Authentication; cấu hình Google OAuth nếu muốn.
4. Không đưa `service_role` key vào frontend. Chỉ dùng anon/publishable key.
5. Kiểm thử các RPC bằng tài khoản test trước khi đưa dữ liệu thật vào.

### Lưu ý nâng cấp database đã tồn tại

Các migration `20261208000001`–`00003` đã được điều chỉnh cho cài đặt mới. Nếu database đã từng chạy migration cũ, phải chạy migration `20261208000004_policy_alignment.sql` và `20261208000005_legacy_import.sql` theo thứ tự. Migration 004 đồng bộ config và thay logic Focus hiện tại.

## Quy tắc dữ liệu legacy

RPC `import_legacy_state` chỉ nhập số dư Coin cũ và tổng Focus cũ dưới dạng legacy. `profiles.total_focus_minutes` chỉ chứa Focus được máy chủ xác minh; `profiles.legacy_focus_minutes` lưu thời gian cũ để hiển thị/đối chiếu. Giao dịch Coin nhập cũ có `is_legacy=true`. Mỗi tài khoản chỉ có một bản ghi trong `legacy_imports`.

Không gửi trực tiếp toàn bộ object localStorage lên RPC. Frontend cần đọc đúng key cũ, chuyển đổi qua allowlist và tạo `source_hash` ổn định trước khi gọi RPC. Không nhập lịch sử Focus cũ thành phiên hoàn tất mới.

## Phạm vi đã làm và chưa làm

Đã làm trong gói này:
- Tổ chức lại file nguồn thành project folder.
- Điều chỉnh cấu hình SQL và logic phần thưởng Focus về 1 Coin/phút.
- Điều chỉnh mốc mở đảo.
- Sửa phép tính elapsed để không tính vượt `last_heartbeat_at`.
- Thêm RPC nhập legacy một lần, phân biệt thời gian cũ với Focus xác minh.
- Thêm Supabase client và lớp gọi RPC Focus cơ bản.

Chưa thể coi là production-ready:
- Giao diện game cũ chưa được refactor hoàn toàn; nó còn dùng localStorage và cơ chế lưu trữ cũ.
- Chưa có backend đầy đủ cho rồng, trứng, Hatchery, farm, kho thức ăn, thu hoạch và tăng tốc cây trồng.
- Chưa chạy migration trên một project Supabase thật; chưa kiểm thử concurrency, RLS thực tế, OAuth, backup hoặc deploy.
- Chưa có bộ kiểm thử tự động chạy trên PostgreSQL/Supabase trong gói này.

**Không đưa người chơi thật vào sử dụng trước khi hoàn thành các mục chưa làm và chạy checklist trong `supabase/tests/TEST_PLAN.md`.**
