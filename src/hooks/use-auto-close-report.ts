import { useEffect, useRef } from "react";

import { reportWorkoutActivity } from "@/lib/auto-close";
import type { AutoCloseBasis } from "@/lib/domain/auto-close";

/** 세트를 누를 때마다 보내지 않는다 — 1분에 한 번이면 규칙(60분)에 충분하다 */
const EVERY_MS = 60_000;

type Signal = { sessionId: string; basis: AutoCloseBasis };

const keyOf = ({ sessionId, basis }: Signal) =>
  `${sessionId}:${basis.kind}:${basis.targetSeconds}:${basis.anchorMs}`;
const sameRule = (a: Signal, b: Signal) =>
  a.sessionId === b.sessionId &&
  a.basis.kind === b.basis.kind &&
  a.basis.targetSeconds === b.basis.targetSeconds;

/**
 * 마지막 동작을 서버에 알린다 (설계 2027-01-02).
 *
 * **운동을 절대 막지 않는다** — 실패는 삼키고, 다시 연결되거나 화면으로 돌아오면 최신 값만 보낸다.
 * 못 보낸 채 서버가 닫았으면 기록 화면이 알아서 다시 연다(`restoreAction`).
 */
export function useAutoCloseReport({
  sessionId,
  basis,
}: {
  sessionId: string | null;
  basis: AutoCloseBasis | null;
}): void {
  const latest = useRef<Signal | null>(null);
  const sent = useRef<Signal | null>(null);
  const triedAtMs = useRef(0);
  const sending = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const flushRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const pending = () =>
      latest.current !== null &&
      (sent.current === null || keyOf(latest.current) !== keyOf(sent.current));
    const plan = () => {
      window.clearTimeout(timer.current);
      if (!pending()) return;
      const wait = Math.max(0, triedAtMs.current + EVERY_MS - Date.now());
      timer.current = window.setTimeout(flush, wait);
    };
    async function flush() {
      const signal = latest.current;
      if (!signal || !pending() || sending.current) return;
      window.clearTimeout(timer.current);
      sending.current = true;
      triedAtMs.current = Date.now();
      try {
        await reportWorkoutActivity(signal.sessionId, signal.basis);
        sent.current = signal;
      } catch {
        // 오프라인이거나 서버가 이미 닫았다 — 다음 기회에 최신 값을 보낸다
      } finally {
        sending.current = false;
        const next = latest.current;
        // 보내는 사이 규칙이 바뀌었으면 기다리지 않는다
        if (next && !sameRule(next, signal)) void flush();
        else plan();
      }
    }
    flushRef.current = () => {
      const signal = latest.current;
      if (signal && (sent.current === null || !sameRule(signal, sent.current)) && !sending.current) {
        // 실패한 뒤에는 동작마다 다시 두드리지 않는다
        if (sent.current !== null || Date.now() - triedAtMs.current >= EVERY_MS) return void flush();
      }
      plan();
    };
    const now = () => void flush();
    window.addEventListener("online", now);
    document.addEventListener("visibilitychange", now);
    return () => {
      window.removeEventListener("online", now);
      document.removeEventListener("visibilitychange", now);
      window.clearTimeout(timer.current);
    };
  }, []);

  const kind = basis?.kind;
  const anchorMs = basis?.anchorMs;
  const targetSeconds = basis?.targetSeconds ?? null;
  useEffect(() => {
    if (!sessionId || kind === undefined || anchorMs === undefined) {
      latest.current = null;
      window.clearTimeout(timer.current);
      return;
    }
    latest.current = { sessionId, basis: { kind, anchorMs, targetSeconds } };
    flushRef.current();
  }, [sessionId, kind, anchorMs, targetSeconds]);
}
