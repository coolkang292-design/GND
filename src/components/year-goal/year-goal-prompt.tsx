"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/auth-provider";
import { YearGoalSheet } from "@/components/year-goal/year-goal-sheet";
import { getMyProfile } from "@/lib/crew";
import { useHoldSetupGuide } from "@/lib/guide-hold";
import { loadRun } from "@/lib/run-session";
import { loadDraft } from "@/lib/workout";
import { getYearGoal, getYearRecord, saveYearGoal } from "@/lib/year-goal";
import { totalsOf, yearOf, type YearTotals } from "@/lib/domain/year-goal";

const PAGES = ["/home", "/record"];

/**
 * 올해 목표가 없는 사람에게 창을 띄운다 (2027-01-01).
 *
 * ⚠️ 1월에만 띄우지 않는다 — 중간에 들어온 사람도 세운다(사용자 지시).
 * ⚠️ 알아보는 동안에도 설치·알림 안내를 붙든다. 안 그러면 안내가 먼저 뜨고 그 위에 겹친다.
 */
export function YearGoalPrompt() {
  const { userId, loading, configured } = useAuth();
  const pathname = usePathname();
  const onPage = PAGES.includes(pathname);
  const [now] = useState(() => new Date());
  const [settled, setSettled] = useState(false);
  const [done, setDone] = useState<YearTotals | null>(null);
  const ready = configured && !loading && userId !== null && onPage && !settled;
  useHoldSetupGuide(ready || done !== null);

  useEffect(() => {
    if (!ready || !userId) return;
    // 운동 중에는 묻지 않는다. 다음에 화면을 옮길 때 다시 본다
    if (loadDraft(userId).sessionId !== null || loadRun(userId) !== null) return;
    let cancelled = false;
    const year = yearOf(now);
    Promise.all([getMyProfile(userId), getYearGoal(userId, year), getYearRecord(userId, year)])
      .then(([profile, goal, record]) => {
        if (cancelled) return;
        setSettled(true);
        if (profile && goal === null) setDone(totalsOf(record));
      })
      .catch((error) => {
        console.error("[year-goal] 창을 띄울지 알아보지 못했다", error);
        if (!cancelled) setSettled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, userId, now]);

  if (!done || !userId || !onPage) return null;
  return (
    <YearGoalSheet
      userId={userId}
      now={now}
      done={done}
      goal={null}
      onClose={() => setDone(null)}
      onLater={() => {
        setDone(null);
        saveYearGoal(userId, yearOf(now), { workoutDays: null, distanceKm: null }).catch((error) =>
          // 못 남기면 다음에 앱을 열 때 한 번 더 뜬다
          console.error("[year-goal] '나중에'를 남기지 못했다", error),
        );
      }}
    />
  );
}
