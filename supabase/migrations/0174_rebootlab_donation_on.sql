-- 0174: 리부트랩 기부챌린지에 예상 기부금(1km당 100원) 표시를 켠다 (2026-12-27, 사용자 승인)
-- ⚠️ 앱 배포 **뒤에** 적용한다. 옛 앱은 기부 방에서 방장의 거리를 뺀다. 기존 행 1개를 바꾼다.
-- 되돌리기: 같은 방의 donation_enabled를 false로.

update public.challenges
   set donation_enabled = true
 where invite_code = 'GND-J9ESQ'
   and goal_style = 'together'
   and donation_per_km = 100
   and donation_enabled is false;
