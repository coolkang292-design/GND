"use client";

import { useState } from "react";
import { RUN_UNIT_CLASS, runNumberClass } from "@/components/run/run-tiles";

/** 소수점 입력 중의 `5.`는 유지하되, 기록 값은 입력 즉시 부모에 전달한다. */
export function RecordNumberInput({
  label, unit, value, decimal = false, max, busy, roomy, onChange,
}: {
  label: string;
  unit: string;
  value: number;
  decimal?: boolean;
  max?: number;
  busy: boolean;
  /** 큰 칸(`RunTile`) 안에 넣을 때 — 이 글자 수를 넘으면 숫자를 줄인다 */
  roomy?: number;
  onChange: (value: number) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const display = value === 0 ? "" : String(value);
  const shown = focused ? text : display;
  const tile = roomy !== undefined;
  return (
    <label className={`min-w-0 flex-1 text-left ${tile ? "flex flex-wrap items-center gap-x-1" : ""}`}>
      {!tile && <span className="text-[11px] font-bold text-muted">{unit}</span>}
      <input
        type="text"
        inputMode={decimal ? "decimal" : "numeric"}
        aria-label={label}
        aria-invalid={error !== null}
        value={shown}
        placeholder="0"
        disabled={busy}
        onFocus={() => { setText(display); setFocused(true); }}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const next = event.target.value;
          const valid = decimal ? /^\d*(?:\.\d*)?$/.test(next) : /^\d*$/.test(next);
          const number = Number(next || 0);
          if (!valid || !Number.isFinite(number) || (max !== undefined && number > max)) {
            setError(max === undefined ? "0 이상 숫자를 입력해 주세요" : `0~${max} 사이로 입력해 주세요`);
            return;
          }
          setError(null);
          setText(next);
          onChange(number);
        }}
        className={
          tile
            ? `flex-1 basis-0 ${runNumberClass(shown, roomy)}`
            : "mt-1 h-11 w-full min-w-0 rounded-[12px] border border-line bg-surface-2 px-2 text-center text-lg font-black tabular-nums outline-none focus:border-accent disabled:opacity-60"
        }
      />
      {tile && <span className={RUN_UNIT_CLASS}>{unit}</span>}
      {error && <span role="alert" className="mt-1 block basis-full text-[10px] text-warn">{error}</span>}
    </label>
  );
}
