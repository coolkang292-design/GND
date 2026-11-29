-- 0153 과거 보정 되돌리기 — ⚠️ 실행하지 마라. 사용자가 "되돌려"라고 할 때만 쓴다.
--
-- 2026-11-29 19시대(KST) 사용자 지시("과거 52건도 좋아요로 채워줘")로
-- convert_session_cheers_to_likes()를 완료된 응원 세션 전부에 한 번 돌렸다.
--   결과: 52건 삽입 · 47개 세션 · reaction_received 알림 114 → 114 (새 알림 0)
--
-- 보정 직후 source='cheer' 행은 이 52건이 전부였다. 그 뒤로는 트리거가 새 완료 운동에
-- source='cheer'를 계속 만든다 — 그래서 "source='cheer' 전부 삭제"로 되돌리면 안 된다.
-- 아래 목록(세션·사람 쌍)만 정확히 지운다. 지워도 알림·포인트는 바뀌지 않는다
-- (reactions 삭제에는 트리거가 없다).

delete from public.reactions r
 using (values
  ('079ca805-6a78-407d-be47-af558493497b','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('29919add-8984-4dbd-9f31-3d10384bb34b','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('6de609d6-662d-437e-926a-73e26cecda28','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('597941c3-8707-4f82-9c68-a3a4673675b5','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('ebc6eae9-a36b-44cb-bd08-75d7bbabc083','ac6c5b78-0318-4437-b244-cf22f051278e'),
  ('e4e62a21-adec-42bd-ac55-97e0f06521b2','ac6c5b78-0318-4437-b244-cf22f051278e'),
  ('1ca5364a-a9a5-4317-8f15-6425da0332f1','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('080ec7f3-1946-4e26-b05b-461f38d67864','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('21569d11-fbb8-439a-aa56-ca0e436d55cb','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('e915d3ff-fb1e-46b4-a49b-95218a1f4db7','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('c58ca9d1-4c74-4e11-96f5-31d8ee1202b0','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('b895052f-fd63-4564-bdec-f1a98614f051','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('c73c2824-2f25-43f6-95ae-30def0a50c4d','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('9d1bd843-27ac-4577-afa5-a34c540e13b3','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('9d1bd843-27ac-4577-afa5-a34c540e13b3','ac6c5b78-0318-4437-b244-cf22f051278e'),
  ('bab818be-adbe-4465-8b6b-be8efa053ed0','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('5d2b76c6-be7a-4f44-be77-70c29445f654','2d195bec-6a36-4ceb-b914-f934436a9d22'),
  ('09701683-d38d-4b74-a6ff-70d83c1525cb','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('7e4abc81-c686-4442-bb30-4f1245f5fb32','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('c8923ae6-e353-4e99-a356-7e4632fff00f','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('64361956-220d-4d2f-a20b-b8fb01e759e2','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('1f5b9e34-2146-4689-a4e6-151ec1e0562b','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('1f5b9e34-2146-4689-a4e6-151ec1e0562b','ac6c5b78-0318-4437-b244-cf22f051278e'),
  ('0aea1340-3269-4f58-b72c-5b5f057021d1','ac6c5b78-0318-4437-b244-cf22f051278e'),
  ('bb171698-c0b8-481b-97ce-1210891ba08e','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('3039b9a4-9ce9-4de0-890a-1935ca43b9d2','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('dd497784-5b12-43f4-91f5-3e5944d63efc','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('29f944d4-655f-41e4-851d-0388e3c34b72','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('e205b13d-339b-4f4f-9a03-9e9f24268f2d','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('d64dd880-3bb8-4924-9215-772db32202f4','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('104aeacc-603e-4584-9e28-d804ed1cbbcb','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('93cd662f-d378-45aa-bd9e-8b8325918dd0','ac6c5b78-0318-4437-b244-cf22f051278e'),
  ('c1bdc7c4-f2a9-4a2a-b524-ba7ac78de858','2732aa81-3d57-4e7b-be62-87fc1b7b1b69'),
  ('d5a8229d-2dda-4186-bfe9-7445aa95cf38','2d195bec-6a36-4ceb-b914-f934436a9d22'),
  ('53454fb1-78ab-4488-a026-6c030553673c','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('d28ad5c5-28d2-427f-9dd0-308a8357e3fe','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('da1bced2-e883-49e4-971a-279106f5d5ea','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('93c51fdd-9a55-4e09-9934-daf4f89bbcd5','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('36c7048c-2328-4d5a-bb46-324e7fa2324e','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('c237c6d5-f237-4be0-843f-2478e1163e50','2d195bec-6a36-4ceb-b914-f934436a9d22'),
  ('c237c6d5-f237-4be0-843f-2478e1163e50','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('5282c111-e469-4e64-9211-6cc719a1ac20','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('d79bbf0d-8e56-4ac9-8d58-ee800f67c767','2d195bec-6a36-4ceb-b914-f934436a9d22'),
  ('d79bbf0d-8e56-4ac9-8d58-ee800f67c767','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('03c33fdb-9349-4db6-a3f9-b3effd4530c2','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('03c33fdb-9349-4db6-a3f9-b3effd4530c2','ac6c5b78-0318-4437-b244-cf22f051278e'),
  ('44fe8a58-88cd-4aa9-b582-6b7e774dc722','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('b5ba9dee-3b62-4e4e-b96a-211c5b9837e8','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('a253c67b-dbe7-4fff-84c7-c6300720e095','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('4524d3ba-08f6-46cc-b537-3db257c1bebf','2d195bec-6a36-4ceb-b914-f934436a9d22'),
  ('c3e30248-ca07-43fa-b434-e756ad896d2d','4fa751c8-8ee6-4e74-bcac-68f963ff032f'),
  ('0c56500d-785f-46e4-9456-f8cd2d11f779','4fa751c8-8ee6-4e74-bcac-68f963ff032f')
 ) as v(session_id, user_id)
 where r.session_id = v.session_id::uuid
   and r.user_id = v.user_id::uuid
   and r.reaction_type = 'like'
   and r.source = 'cheer';
-- 기대: DELETE 52 (그 사이 사람이 직접 지운 것이 있으면 그만큼 적다)
