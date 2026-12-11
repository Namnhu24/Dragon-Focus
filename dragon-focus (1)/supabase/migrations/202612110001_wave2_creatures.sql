-- ============================================================================
-- Dragon Focus - Wave 2 Creatures Catalog Migration
-- Upserts #055 Thúi Địch (with evolutions #056-#057) and Wave 2 lines (#010-#024)
-- ============================================================================

INSERT INTO public.creatures (
  id,
  dex_number,
  name,
  element,
  stage,
  rarity,
  base_hp,
  base_atk,
  base_def,
  base_spd,
  skills,
  description,
  evolves_to,
  evolve_level
) VALUES
  ('thui_dich', '#055', 'Thúi Địch', 'grass', 1, 'Rare', 82, 18, 22, 16, '["Lá Độc Nhẹ", "Hương Rừng Nồng", "Bào Tử Gây Ngủ"]'::jsonb, 'Sinh vật Hệ Cỏ / Độc với chùm lá xanh rì trên đỉnh đầu, thân tím biếc và làn hương rừng đặc trưng giúp bảo vệ vườn cây.', NULL, 16),
  ('co_doc_rung', '#056', 'Cỏ Độc Rừng', 'grass', 2, 'Rare', 126, 30, 34, 26, '["Hương Rừng Nồng", "Bào Tử Gây Ngủ", "Vũ Điệu Dương Xỉ"]'::jsonb, 'Khoác tán lá dương xỉ phát sáng cùng bào tử tím lam, Cỏ Độc Rừng canh giữ những khu rừng rậm cổ xưa.', NULL, 36),
  ('hoa_huyen_tim', '#057', 'Hoa Huyền Tím', 'grass', 3, 'Epic', 196, 48, 52, 38, '["Vũ Điệu Dương Xỉ", "Màn Sương Thạch Thảo", "Phấn Hoa Huyền Ảo"]'::jsonb, 'Đóa hoa huyền bí nở rộ trên vương miện lá ngọc, lan tỏa phấn hoa ánh tím giúp đồng đội hồi phục và ru ngủ kẻ địch.', NULL, NULL),

  ('mang_non', '#010', 'Măng Non', 'grass', 1, 'Common', 74, 15, 19, 16, '["Đâm Chồi", "Sương Mai"]'::jsonb, 'Mầm măng tre mũm mĩm vươn mình sau cơn mưa rào, mang sức sống bền bỉ của lũy tre làng.', NULL, 16),
  ('tre_xanh', '#011', 'Tre Xanh', 'grass', 2, 'Rare', 120, 28, 32, 28, '["Đâm Chồi", "Lá Kiếm Xanh", "Đốt Tre Kiên Cường"]'::jsonb, 'Chiến binh tre xanh dẻo dai vung ngọn lá sắc bén như kiếm, không bao giờ khuất phục trước gió bão.', NULL, 36),
  ('than_truc', '#012', 'Thần Trúc Ngọc', 'grass', 3, 'Epic', 192, 46, 52, 42, '["Lá Kiếm Xanh", "Thần Trúc Hộ Mệnh", "Cơn Lốc Bạch Ngọc"]'::jsonb, 'Hộ thần rừng trúc khoác đốt ngọc vàng óng và vương miện lá xanh bất tử, biểu tượng của khí tiết kiên trung.', NULL, NULL),

  ('cao_than', '#013', 'Cáo Than Hồng', 'fire', 1, 'Common', 60, 19, 13, 26, '["Đuôi Than Hồng", "Lửa Ma Trơi"]'::jsonb, 'Chú cáo nhỏ lanh lợi với chóp đuôi cháy tí tách như ngọn than hồng giữa đêm rừng.', NULL, 16),
  ('ho_ly_lua', '#014', 'Hồ Ly Lửa', 'fire', 2, 'Rare', 102, 35, 22, 44, '["Lửa Ma Trơi", "Tam Vĩ Hỏa Ảnh", "Vũ Điệu Hoàng Hôn"]'::jsonb, 'Hồ ly ba đuôi rực rỡ lướt đi như tia chớp đỏ, kết ấn lửa từ bờm cổ màu kem vàng.', NULL, 36),
  ('cuu_vi_hoa_vuong', '#015', 'Cửu Vĩ Hỏa Vương', 'fire', 3, 'Epic', 162, 56, 34, 66, '["Tam Vĩ Hỏa Ảnh", "Vầng Hào Quang Lửa", "Cửu Vĩ Thiên Hỏa"]'::jsonb, 'Linh thú hồ ly chín đuôi tỏa hào quang mặt trời, triệu hồi biển lửa thanh tẩy bóng tối.', NULL, NULL),

  ('dom_dom_lua', '#022', 'Đom Đóm Nắng', 'fire', 1, 'Common', 56, 17, 14, 28, '["Đèn Lồng Bụng", "Tia Sáng Đêm"]'::jsonb, 'Đom đóm nhỏ mang chiếc đèn lồng ánh dương ấm áp dẫn đường cho các nhà thám hiểm trong đêm.', NULL, 16),
  ('buom_hoa_diem', '#023', 'Bướm Hỏa Diệm', 'fire', 2, 'Rare', 96, 32, 24, 46, '["Tia Sáng Đêm", "Bụi Phấn Than Hồng", "Cánh Lửa Mùa Hè"]'::jsonb, 'Đôi cánh rực hoa văn mặt trời vung vẩy bụi phấn nóng bỏng mỗi khi sải cánh qua Rừng Hỏa Diệm.', NULL, 36),
  ('hoa_phung_hoang', '#024', 'Hỏa Phụng Hoàng', 'fire', 3, 'Epic', 158, 60, 32, 68, '["Cánh Lửa Mùa Hè", "Tái Sinh Tro Tàn", "Thái Dương Chi Dực"]'::jsonb, 'Thần điểu phương nam sải đôi cánh phượng hoàng rực cháy như vầng thái dương bất diệt.', NULL, NULL),

  ('rua_con_ngoc', '#016', 'Rùa Con Hồ Xanh', 'water_earth', 1, 'Common', 90, 12, 24, 11, '["Rút Mai Ngọc", "Bong Bóng Hồ"]'::jsonb, 'Chú rùa nhỏ mang mai ngọc bích phủ rêu xanh, thích phơi nắng trên tảng đá giữa hồ.', NULL, 16),
  ('kim_quy_giap', '#017', 'Kim Quy Giáp', 'water_earth', 2, 'Rare', 152, 24, 44, 16, '["Bong Bóng Hồ", "Mai Đồng Cổ Tự", "Sóng Gầm Lục Thủy"]'::jsonb, 'Chiếc mai ánh đồng khắc phù văn cổ giúp Kim Quy Giáp đứng vững trước mọi đợt sóng dữ.', NULL, 36),
  ('than_quy_ho_guom', '#018', 'Thần Quy Hồ Gươm', 'water_earth', 3, 'Epic', 242, 38, 68, 22, '["Mai Đồng Cổ Tự", "Kiếm Khí Lục Thủy", "Thần Quy Thủ Thành"]'::jsonb, 'Linh quy truyền thuyết mang thanh thần kiếm ánh ngọc trên mai, bảo hộ hòa bình cho mọi hòn đảo.', NULL, NULL),

  ('ca_chep_vang', '#019', 'Cá Chép Vàng', 'water_earth', 1, 'Common', 72, 16, 17, 20, '["Vẫy Đuôi Nước", "Vượt Sóng Nhỏ"]'::jsonb, 'Chú cá chép vảy vàng óng ánh luôn mơ ước một ngày vượt qua thác Vũ Môn.', NULL, 16),
  ('ly_ngu_vu_mon', '#020', 'Lý Ngư Vũ Môn', 'water_earth', 2, 'Rare', 128, 32, 30, 34, '["Vượt Sóng Nhỏ", "Thác Bạc Xung Thiên", "Vảy Ngọc Bích"]'::jsonb, 'Đôi vây dài như cánh buồm giúp Lý Ngư phóng vút qua thác nước và gọi mưa thuận gió hòa.', NULL, 36),
  ('long_ngu_than', '#021', 'Thần Ngư Long', 'water_earth', 3, 'Epic', 206, 50, 48, 50, '["Thác Bạc Xung Thiên", "Vũ Môn Hóa Long", "Long Châu Thủy Triều"]'::jsonb, 'Cá chép vượt vũ môn hóa thành rồng nước uy nghiêm ôm viên minh châu xanh ngọc.', NULL, NULL)
ON CONFLICT (id) DO UPDATE SET
  dex_number = EXCLUDED.dex_number,
  name = EXCLUDED.name,
  element = EXCLUDED.element,
  stage = EXCLUDED.stage,
  rarity = EXCLUDED.rarity,
  base_hp = EXCLUDED.base_hp,
  base_atk = EXCLUDED.base_atk,
  base_def = EXCLUDED.base_def,
  base_spd = EXCLUDED.base_spd,
  skills = EXCLUDED.skills,
  description = EXCLUDED.description,
  evolve_level = EXCLUDED.evolve_level;

UPDATE public.creatures SET evolves_to = 'co_doc_rung' WHERE id = 'thui_dich';
UPDATE public.creatures SET evolves_to = 'hoa_huyen_tim' WHERE id = 'co_doc_rung';
UPDATE public.creatures SET evolves_to = 'tre_xanh' WHERE id = 'mang_non';
UPDATE public.creatures SET evolves_to = 'than_truc' WHERE id = 'tre_xanh';
UPDATE public.creatures SET evolves_to = 'ho_ly_lua' WHERE id = 'cao_than';
UPDATE public.creatures SET evolves_to = 'cuu_vi_hoa_vuong' WHERE id = 'ho_ly_lua';
UPDATE public.creatures SET evolves_to = 'buom_hoa_diem' WHERE id = 'dom_dom_lua';
UPDATE public.creatures SET evolves_to = 'hoa_phung_hoang' WHERE id = 'buom_hoa_diem';
UPDATE public.creatures SET evolves_to = 'kim_quy_giap' WHERE id = 'rua_con_ngoc';
UPDATE public.creatures SET evolves_to = 'than_quy_ho_guom' WHERE id = 'kim_quy_giap';
UPDATE public.creatures SET evolves_to = 'ly_ngu_vu_mon' WHERE id = 'ca_chep_vang';
UPDATE public.creatures SET evolves_to = 'long_ngu_than' WHERE id = 'ly_ngu_vu_mon';
