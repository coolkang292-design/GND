-- 0154: 성장 7단계 표시 이름 재구성 v2 (2026-11-29 사용자 지시 "이름만 변경해줘")
-- 0122(2026-11-06)와 같은 모양. stage_key·레벨·필요 XP·캐릭터 그림은 그대로 — 이름 문자열만 바꾼다.
-- 코드 미러(src/lib/domain/progression.ts STAGES)와 같아야 한다(scripts/xp-test.mjs가 대조).
--
-- ⚠️ 기존 행 UPDATE — 실행 직전 사용자 승인. 앱 배포 **직후**에 돌린다(앱 화면은 코드 미러를,
--    이 표는 새 진화 알림·progress_event 글자를 만든다 → 둘이 어긋나는 시간을 짧게).
-- ⚠️ 과거 알림 13건·progress_note 2건·progress_event.stageName 6건의 옛 이름은 그대로 둔다(그때의 기록).
--
-- 되돌리기: 아래 case를 0122의 이름(개노답·꿈틀러·시동러·꾸준러·불꽃러·대장·전설)으로 다시 돌린다.
update public.level_definitions set stage_name = case stage_index
  when 1 then '개노답'
  when 2 then '도전자'
  when 3 then '각성자'
  when 4 then '개척자'
  when 5 then '정복자'
  when 6 then '초월자'
  when 7 then '전설'
end
where stage_index between 1 and 7;
