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

`prototype.html` có hai chế độ:
- **Online** (mở qua trang chủ của app, sau khi đăng nhập): `main.ts` đăng nhập Supabase, nhúng prototype trong iframe và cung cấp cầu nối `window.DF`. Ở chế độ này **máy chủ là nguồn sự thật** cho: thời gian Focus + Coins, trứng, Hatchery, rồng (danh tính), công trình và mở khóa đảo.
- **Offline** (mở thẳng `/prototype.html`): không có cầu nối, mọi thứ vẫn chạy bằng localStorage như cũ. Chỉ để thử/demo, không cấp Coin thật.

Online, nông trại, chợ, thu nhập rồng, cho ăn, vuốt ve và tiến hóa đều đi qua RPC (migration 007-010). Nâng cấp Farm (trừ thức ăn), nhiệm vụ và thành tích cũng do máy chủ xử lý (migration 011).

## Áp dụng Supabase

1. Tạo project Supabase.
2. Chạy lần lượt các file trong `supabase/migrations/` theo tên tăng dần bằng Supabase CLI hoặc SQL Editor.
3. Bật Email/Password trong Authentication; cấu hình Google OAuth nếu muốn.
4. Không đưa `service_role` key vào frontend. Chỉ dùng anon/publishable key.
5. Kiểm thử các RPC bằng tài khoản test trước khi đưa dữ liệu thật vào.

### Module 2: trứng, Hatchery, rồng, công trình (migration `00006`)

| RPC | Việc làm (một transaction, idempotent theo `p_key`) |
|---|---|
| `buy_egg(key, type)` | Trừ Coins theo `game_config.eggs` + tạo trứng. Sổ cái chặn trả tiền 2 lần cho một trứng. |
| `incubate_egg(key, egg, slot?)` | Kiểm tra chủ sở hữu, đặt trứng vào ổ trống (số ổ = cấp Hatchery + 1). Ghi `hatch_started_at/hatch_ready_at` bằng `now()` của máy chủ. |
| `hatch_egg(key, egg)` | Chỉ khi `now() >= hatch_ready_at`; kiểm tra chỗ ở Habitat; quay loài theo tỷ lệ trong config; tạo rồng. `dragons.egg_id UNIQUE` nên một trứng không thể nở 2 lần. |
| `place_building / move_building` | Kiểm tra trong SQL: nằm trọn trong một đảo, đảo đã mở khóa theo Focus xác minh (không theo Coins), địa hình bị chặn, không chồng lấn (có tính xoay), giới hạn số lượng, công trình chỉ xây được trên đảo riêng (Magic Tower). |
| `upgrade_building / recall_building` | Giá nâng cấp/hoàn tiền (50%) theo config; Castle/Hatchery không thu hồi; Habitat đang chứa rồng không thu hồi. |
| `get_world()` | Snapshot: Coins, trứng, rồng, công trình, ổ ấp, sức chứa, danh mục config. |

Lớp bảo vệ cuối: trigger `buildings_guard` chạy cùng hàm kiểm tra vị trí nên mọi đường ghi (kể cả script service-role) cũng không tạo được công trình chồng lấn/ngoài đảo. Client chỉ có quyền `select` trên `eggs`, `dragons`, `buildings`.

Giá, thời gian ấp, tỷ lệ loài, kích thước công trình, hình học đảo và ô bị chặn nằm trong `game_config` (sửa bằng migration, không sửa trong client). Lưu ý: bản prototype cũ dùng mốc đảo 150/500/1200/2400; online nó tự dùng mốc của server (0/120/300/600/1200).

### Chạy bộ kiểm thử

`bash supabase/tests/run-tests.sh` (cần PostgreSQL cục bộ, python3, node). Script cài sạch cả 6 migration lên một DB tạm với schema `auth` giả lập, rồi chạy: 72 kiểm tra SQL (quyền, RLS, idempotency, đua tranh song song), 13 kiểm tra sổ cái nông trại/thu nhập rồng và 27 kiểm tra end-to-end (nạp `prototype.html` vào jsdom, nối với RPC thật).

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
- Module 2 (migration 00006): RPC trứng/ấp/nở/công trình với kiểm tra chồng lấn trong SQL, `get_world()`, trigger bảo vệ, bộ kiểm thử tự động.
- Trang chủ có đăng nhập Email/Password và cầu nối `window.DF`; `prototype.html` online dùng RPC cho Focus, trứng, Hatchery và công trình.

Chưa thể coi là production-ready:
- Giao diện game cũ chưa được refactor hoàn toàn; nó còn dùng localStorage và cơ chế lưu trữ cũ.
- Online, Focus, trứng, Hatchery, công trình, nông trại, chợ thức ăn, chăm/tiến hóa rồng, thu nhập rồng, nhiệm vụ và thành tích đều đi qua RPC (migration 006–012) và có test. Những phần khác của prototype (ví dụ cài đặt hiển thị, âm thanh, chọn nhà ở cho từng rồng) chưa được kiểm tra riêng và có thể vẫn lưu cục bộ; hãy rà trước khi coi là đã lên server.
- Đã kiểm thử trên PostgreSQL 16 thật (RLS, quyền, concurrency, idempotency) nhưng **chưa** chạy trên một project Supabase thật: chưa thử OAuth, backup, deploy, `auth.uid()` thật, extension/phiên bản Supabase cụ thể.
- Rồng tạo từ trứng ở chế độ online giữ chỉ số cục bộ (đói, vui, cấp...) trong localStorage; đổi trình duyệt sẽ mất các chỉ số này cho tới khi module rồng được đưa lên server.
- Heartbeat Focus chạy mỗi 15 giây trong tab. Tab bị trình duyệt làm chậm nặng ở nền có thể bị server tạm dừng phiên sau 120 giây (đúng thiết kế: chỉ tính thời gian có heartbeat).

**Không đưa người chơi thật vào sử dụng trước khi hoàn thành các mục chưa làm và chạy checklist trong `supabase/tests/TEST_PLAN.md`.**
