"use client";

import { useState } from "react";
import { useThemeMode } from "@/components/theme-provider";
import { saveThemeMode, type ThemeMode } from "@/lib/theme";

const MODES: { value: ThemeMode; label: string }[] = [
  { value: "dark", label: "어둡게" },
  { value: "light", label: "밝게" },
  { value: "system", label: "폰 설정대로" },
];

export function ThemePicker() {
  const mode = useThemeMode();
  const [failed, setFailed] = useState(false);

  return (
    <fieldset>
      <legend className="text-sm font-bold">화면 모드</legend>
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-card-sm bg-surface-2 p-1">
        {MODES.map(({ value, label }) => (
          <label
            key={value}
            className={`flex min-h-11 items-center justify-center rounded-[9px] text-[13px] font-extrabold has-focus-visible:outline-2 has-focus-visible:outline-accent ${
              mode === value ? "bg-accent text-accent-ink" : "text-muted"
            }`}
          >
            <input
              type="radio"
              name="theme-mode"
              value={value}
              checked={mode === value}
              onChange={() => setFailed(!saveThemeMode(value))}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-xs break-keep text-warn">
          이 브라우저에는 저장할 수 없어요. 앱을 다시 열면 어두운 화면으로 돌아가요.
        </p>
      )}
    </fieldset>
  );
}
