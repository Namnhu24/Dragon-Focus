-- ============================================================================
-- Dragon Focus - PokéVinaDex Gen 1 & Gen 2 Creatures Migration (17 New Species)
-- Preserves standalone #055 Thúi Địch and adds #056-#063 & #192-#200
-- ============================================================================

-- Restore standalone #055 Thúi Địch and clean up temporary placeholder species if present
UPDATE public.creatures
SET evolves_to = NULL, evolve_level = NULL
WHERE id = 'thui_dich';

DELETE FROM public.creatures
WHERE id IN ('co_doc_rung', 'hoa_huyen_tim');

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
  -- Gen 1 (#056 - #063)
  ('sa', '#056', 'Sả', 'grass', 1, 'Common', 70, 22, 16, 26, '["Song Côn Sả", "Hương Tinh Dầu", "Đá Lốc Lá"]'::jsonb, 'Sinh vật Hệ Cỏ / Giác Đấu năng động, cầm hai đoạn thân sả làm song côn luyện võ mỗi sáng.', NULL, 16),
  ('huong_mao', '#057', 'Hương Mao', 'grass', 2, 'Epic', 132, 44, 32, 52, '["Trường Côn Hương Thảo", "Liên Hoàn Bạch Thảo", "Cước Phong Cỏ Xanh"]'::jsonb, 'Võ sư Hệ Cỏ / Giác Đấu thanh thoát với mái tóc lá sả dài và trường côn tre ngọc sắc bén.', NULL, NULL),
  ('mam_tom', '#058', 'Mắm Tôm', 'water_earth', 1, 'Rare', 78, 20, 24, 14, '["Bọt Tím Nồng", "Nắp Bát Đỡ Đòn", "Sóng Gốm Men Xanh"]'::jsonb, 'Sinh vật Hệ Độc tinh nghịch trú trong chiếc bát gốm hoa lam, đội nắp sứ nghiêng và tỏa mùi nồng đặc trưng.', NULL, 16),
  ('u_mam', '#059', 'Ủ Mắm', 'water_earth', 2, 'Epic', 156, 38, 52, 20, '["Chum Sành Bất Hoại", "Xúc Tu Men Tím", "Hương Nồng Áp Đảo"]'::jsonb, 'Ẩn mình trong chum sành cổ buộc dây thừng dưới chiếc nón rơm, vươn các xúc tu mắm tím bảo vệ kho bếp.', NULL, NULL),
  ('cho_phu_quoc', '#060', 'Chó Phú Quốc', 'fire', 1, 'Epic', 118, 38, 28, 48, '["Xoáy Lưng Nhanh Nhẹn", "Giác Quan Đảo Ngọc", "Ngoạm Tâm Linh"]'::jsonb, 'Quốc khuyển đảo ngọc Hệ Thường / Siêu Linh với dải xoáy lông dựng dọc sống lưng và bộ lông vện oai vệ.', NULL, NULL),
  ('rieng_1', '#061', 'Riềng Cấp 1', 'grass', 1, 'Common', 80, 16, 22, 14, '["Củ Cứng Cáp", "Chồi Lá Cay Nồng"]'::jsonb, 'Củ riềng non Hệ Cỏ / Đất mũm mĩm có khoanh hồng đỏ đặc trưng và hai chiếc lá xanh mọc trên đỉnh đầu.', NULL, 16),
  ('rieng_2', '#062', 'Riềng Cấp 2', 'grass', 2, 'Rare', 138, 30, 40, 22, '["Húc Sừng Củ Riềng", "Rễ Đất Vững Chãi", "Lá Xanh Quật Ngã"]'::jsonb, 'Thân củ chắc nịch như đá với chiếc sừng hồng trên trán và tán lá xanh vươn cao đầy uy lực.', NULL, 36),
  ('rieng_3', '#063', 'Riềng Cấp 3', 'grass', 3, 'Epic', 220, 48, 64, 28, '["Giáp Khoanh Đại Địa", "Rừng Lá Riềng Già", "Chấn Động Thảo Mộc"]'::jsonb, 'Cự thú Hệ Cỏ / Đất khổng lồ với bộ giáp củ riềng khoanh đỏ vững chãi như pháo đài và chùm lá đại thụ.', NULL, NULL),

  -- Gen 2 (#192 - #200)
  ('co_lau', '#192', 'Cỏ Lau', 'grass', 1, 'Common', 76, 12, 20, 20, '["Bông Lau Xoa Dịu", "Gió Đồng Bằng"]'::jsonb, 'Sinh vật nhỏ nhắn mềm mại mang chùm bông lau trắng muốt đung đưa trong gió nội.', NULL, 16),
  ('mia_lau', '#193', 'Mía Lau', 'grass', 2, 'Epic', 168, 24, 42, 36, '["Trượng Mía Lau", "Thanh Tẩy Dịu Êm", "Khúc Ca Hồi Sinh"]'::jsonb, 'Sinh vật y tá thanh khiết cầm cây trượng mía lau nở bông trắng xóa, chuyên chữa lành mệt mỏi cho cả đội.', NULL, NULL),
  ('vooc_mong_trang', '#194', 'Voọc Mông Trắng', 'grass', 1, 'Epic', 108, 32, 26, 46, '["Phi Thân Vách Đá", "Tiếng Hú Tràng An", "Đuôi Cân Bằng"]'::jsonb, 'Linh trưởng quý hiếm vùng đá vôi Ninh Bình với bộ lông đen nhánh tương phản cùng chỏm mông trắng muốt.', NULL, NULL),
  ('muoi', '#195', 'Muối', 'water_earth', 1, 'Common', 72, 14, 26, 12, '["Kết Tinh Bạc Liêu", "Hạt Muối Lấp Lánh"]'::jsonb, 'Khối tinh thể muối trắng tinh khiết hình thành trên ruộng muối Bạc Liêu dưới nắng gió phương nam.', NULL, 16),
  ('ket', '#196', 'Kết', 'water_earth', 2, 'Rare', 126, 30, 46, 20, '["Quyền Muối Kết Tinh", "Giáp Khoáng Trắng", "Phản Chiếu Ánh Nắng"]'::jsonb, 'Các hạt muối Bạc Liêu kết tụ thành chiến binh tinh thể góc cạnh, sở hữu đôi nắm đấm đá muối cứng rắn.', NULL, 36),
  ('tinh', '#197', 'Tinh', 'water_earth', 3, 'Epic', 214, 48, 74, 22, '["Giáp Khoáng Trắng", "Bão Tinh Thể Bạc Liêu", "Pháo Đài Muối Biển"]'::jsonb, 'Người khổng lồ muối kết tinh tối thượng vùng Bạc Liêu, đứng sừng sững như ngọn núi băng tuyết lấp lánh.', NULL, NULL),
  ('sa_moc', '#198', 'Sa Mộc', 'grass', 1, 'Epic', 124, 34, 36, 38, '["Lá Thông Tuyết Phủ", "Quả Thông Băng Giá", "Bước Chạy Hà Giang"]'::jsonb, 'Linh thú Hệ Cỏ / Băng vùng núi đá Hà Giang mang tán lá sa mộc phủ tuyết trắng và cặp quả thông vàng trước ngực.', NULL, NULL),
  ('nhan', '#199', 'Nhãn', 'grass', 1, 'Rare', 78, 24, 20, 26, '["Ánh Nhìn Huyền Bí", "Vỏ Nhãn Hưng Yên"]'::jsonb, 'Sinh vật Hệ Cỏ / Bóng Tối từ vùng nhãn Hưng Yên: lớp vỏ vàng nứt mở để lộ con mắt đỏ rực đầy bí ẩn.', NULL, 16),
  ('nhan_long', '#200', 'Nhãn Lồng', 'grass', 2, 'Epic', 154, 48, 38, 40, '["Ba Mắt Nhãn Lồng", "Lồng Trúc Giam Hãm", "Bóng Tối Vườn Hưng Yên"]'::jsonb, 'Chùm ba quả nhãn mắt đỏ treo trong khung lồng gỗ sáu chân sắc nhọn, canh giữ vườn cây Hưng Yên về đêm.', NULL, NULL)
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

UPDATE public.creatures SET evolves_to = 'huong_mao' WHERE id = 'sa';
UPDATE public.creatures SET evolves_to = 'u_mam' WHERE id = 'mam_tom';
UPDATE public.creatures SET evolves_to = 'rieng_2' WHERE id = 'rieng_1';
UPDATE public.creatures SET evolves_to = 'rieng_3' WHERE id = 'rieng_2';
UPDATE public.creatures SET evolves_to = 'mia_lau' WHERE id = 'co_lau';
UPDATE public.creatures SET evolves_to = 'ket' WHERE id = 'muoi';
UPDATE public.creatures SET evolves_to = 'tinh' WHERE id = 'ket';
UPDATE public.creatures SET evolves_to = 'nhan_long' WHERE id = 'nhan';
