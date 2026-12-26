-- 0173: 리부트랩 기부챌린지에 1km 10분 기준을 켠다 (2026-12-26, 사용자 승인)
-- ⚠️ 앱 배포 **뒤에** 적용한다. 기존 행 1개를 바꾼다. 되돌리기: 같은 조건으로 null.

update public.challenges
   set pace_limit_seconds = 600
 where invite_code = 'GND-J9ESQ'
   and goal_style = 'together'
   and pace_limit_seconds is null;
