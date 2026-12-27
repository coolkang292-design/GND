import { describe, expect, it } from "vitest";
import { challengeConfirmationLabel, hasPendingChallengeProof, upcomingPhotoRoom } from "./challenge-confirmation";
const gain = [{ type: "workout_days" as const, delta: 1, label: "운동일", target: 10, unit: "일" }];
describe("independent per-challenge verification", () => {
  const goals = [{ id: "goal" } as never];
  it("one photo-required challenge holds the link, even with a no-photo sibling", () => {
    expect(hasPendingChallengeProof([
      { context: { photoRequired: false, goals }, gains: gain },
      { context: { photoRequired: true, goals }, gains: gain },
    ], false)).toBe(true);
    expect(hasPendingChallengeProof([
      { context: { photoRequired: false, goals }, gains: gain },
      { context: { photoRequired: true, goals }, gains: gain },
    ], true)).toBe(false);
  });
  it("zero provisional contribution still needs proof: combined daily sessions may qualify", () => {
    expect(hasPendingChallengeProof([{ context: { photoRequired: true, goals }, gains: [{ ...gain[0], delta: 0 }] }], false)).toBe(true);
    expect(hasPendingChallengeProof([{ context: { photoRequired: true, goals: [] }, gains: [] }], false)).toBe(false);
    // 함께 모으는 방은 목표가 없어도, 보탤 거리가 있으면 사진을 부탁한다 (0169)
    const room = { photoRequired: true, goals: [], together: true };
    expect(hasPendingChallengeProof([{ context: room, gains: [], distanceKm: 5 }], false)).toBe(true);
    expect(hasPendingChallengeProof([{ context: room, gains: [], distanceKm: 5 }], true)).toBe(false);
    expect(hasPendingChallengeProof([{ context: room, gains: [], distanceKm: 0 }], false)).toBe(false);
  });
  it("upload alone never confirms a result if server did not respond", () => {
    expect(challengeConfirmationLabel(true, true, "checking")).toBe("checking");
    expect(challengeConfirmationLabel(true, true, "unavailable")).toBe("unavailable");
    expect(challengeConfirmationLabel(true, true, "confirmed")).toBe("confirmed");
    expect(challengeConfirmationLabel(true, false, "confirmed")).toBe("pending");
  });
});

describe("upcomingPhotoRoom — 시작 전인 사진 필수 방", () => {
  const room = { status: "setup", myStatus: "joined" as string | null, photoRequired: true, together: true, startDate: "2027-01-01", paceLimit: 600 as number | null };
  it("가장 먼저 시작하는 방을 고른다", () => {
    expect(upcomingPhotoRoom([{ ...room, startDate: "2027-02-01", paceLimit: null }, room])).toEqual({ startDate: "2027-01-01", paceLimit: 600 });
  });
  it("시작한 방·초대만 받은 방·사진이 없어도 되는 방·겨루는 방은 아니다", () => {
    for (const over of [{ status: "active" }, { status: "ended" }, { myStatus: "invited" }, { myStatus: null }, { photoRequired: false }, { together: false }]) {
      expect(upcomingPhotoRoom([{ ...room, ...over }]), JSON.stringify(over)).toBeNull();
    }
  });
});
