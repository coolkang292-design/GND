import { Icon } from "@/components/ui/icon";

/**
 * 기능 옆 한 줄 개인정보 안내 — 방패 아이콘 + 작은 글씨 (2026-12-02, Phase B).
 * 문구는 `PRIVACY_HINTS`(lib/domain/privacy-notice.ts) 한 곳에서만 가져온다.
 */
export function PrivacyHint({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p className={`flex items-start gap-1.5 text-left text-[12px] leading-relaxed text-muted ${className}`}>
      <Icon name="shield" size={14} className="mt-0.5 flex-none text-accent" />
      <span>{children}</span>
    </p>
  );
}
