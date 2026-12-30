"use client";

import { useSyncExternalStore } from "react";
import { greetingAt } from "@/lib/domain/greeting";
import { resolveTimeZone } from "@/lib/domain/time";

/** 앱을 켜 둔 채 시간대가 넘어가거나, 한참 뒤에 다시 열어도 맞는 인사를 한다 */
function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

/**
 * 홈 맨 위 인사말. 홈의 기준 시각(`now`)은 앱을 연 순간에 멈춰 있어서 받지 않는다.
 * ⚠️ 이름이 길면 이름만 줄인다 — `님`까지 잘리면 반말처럼 보인다.
 */
export function HomeGreeting({ nickname }: { nickname: string }) {
  const greeting = useSyncExternalStore(
    subscribe,
    () => greetingAt(new Date(), resolveTimeZone()),
    () => "안녕하세요",
  );
  return (
    <p className="flex text-[19px] font-extrabold leading-tight">
      <span className="flex-none whitespace-pre">{greeting}, </span>
      <span className="min-w-0 truncate">{nickname}</span>
      <span className="flex-none">님</span>
    </p>
  );
}
