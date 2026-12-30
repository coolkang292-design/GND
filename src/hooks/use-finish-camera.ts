"use client";

import { useCallback, useEffect, useRef } from "react";

export type FinishShot = { file: File; at: Date };
/** 종료 버튼에서 고른 것. `waiting`=카메라를 열었고 아직 답이 없다, `none`=안 찍기로 했다 */
export type FinishAnswer = FinishShot | "waiting" | "none";

/**
 * 종료 버튼 한 번으로 카메라까지 연다 (2026-12-30 사용자 결정).
 *
 * 폰은 **손가락으로 누른 그 순간**에만 기본 카메라를 열어 준다. 그래서 저장을 기다리지
 * 않고 누르자마자 열고, 저장은 뒤에서 한다. 저장과 촬영 중 무엇이 먼저 끝날지 모르므로
 * 답을 여기 들고 있다가 저장이 끝난 쪽이 읽는다.
 *
 * ⚠️ `open`은 누름 처리 안에서 **await 없이** 불러야 한다. 확인이 필요하면 `window.confirm`이
 *    아니라 앱 안 버튼으로 묻는다 — 그 버튼을 누르는 것이 새 누름이다.
 * ⚠️ 카메라가 안 열렸거나 닫은 것을 알려 주지 않는 옛 폰은 `waiting`에 머문다. 그때는
 *    저장 뒤 사진 화면을 그대로 보여 줘서 다시 누를 수 있게 한다.
 * ⚠️ `key`는 어느 운동의 답인가 — 지난 운동의 사진이 다음 운동에 붙지 않게 한다.
 */
export function useFinishCamera(onAnswer: (key: string, answer: FinishShot | "none") => void) {
  const input = useRef<HTMLInputElement | null>(null);
  const held = useRef<{ key: string; answer: FinishAnswer } | null>(null);
  const latest = useRef(onAnswer);
  useEffect(() => {
    latest.current = onAnswer;
  });

  const settle = useCallback((answer: FinishShot | "none") => {
    if (!held.current) return;
    held.current.answer = answer;
    latest.current(held.current.key, answer);
  }, []);

  // React는 파일 입력의 `cancel`(카메라를 그냥 닫음)을 전해 주지 않아 직접 듣는다
  const attach = useCallback(
    (node: HTMLInputElement | null) => {
      input.current = node;
      if (!node) return;
      const onCancel = () => settle("none");
      node.addEventListener("cancel", onCancel);
      return () => {
        node.removeEventListener("cancel", onCancel);
        input.current = null;
      };
    },
    [settle],
  );

  const open = useCallback((key: string) => {
    held.current = { key, answer: "waiting" };
    input.current?.click();
  }, []);
  const skip = useCallback((key: string) => {
    held.current = { key, answer: "none" };
  }, []);
  const clear = useCallback(() => {
    held.current = null;
  }, []);
  /** null = 종료 버튼에서 고른 적이 없다(저절로 끝났다) */
  const answerFor = useCallback(
    (key: string) => (held.current?.key === key ? held.current.answer : null),
    [],
  );
  const onChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (file) settle({ file, at: new Date() });
    },
    [settle],
  );

  return { attach, onChange, open, skip, clear, answerFor };
}
