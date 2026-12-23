"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { APP_LANDING_PATH } from "@/lib/domain/landing";
import { AuthFailureNotice } from "@/components/auth-failure-notice";
import { useAuth } from "@/components/auth-provider";
import { type CharacterVariant } from "@/lib/character-variant";
import { Icon } from "@/components/ui/icon";
import { LimeCta, ProviderButton } from "@/components/brand/entry";
import { NICKNAME_STEP_COPY, ONBOARDING_COPY as COPY } from "@/lib/domain/brand-copy";
import {
  ONBOARDING_INVITE_PATH,
  rememberOnboardingReturn,
} from "@/lib/domain/onboarding-return";
import { OnboardingLanding } from "./landing";
import { EvolutionStep, NicknameStep, TogetherStep, type TogetherChoice } from "./steps";
import { type NicknameBlockReason, recordFunnelEvent } from "@/lib/analytics-events";
import { GoogleBlockedNote, useUsableProviders } from "@/components/auth/usable-providers";
import { DEFAULT_AVATAR, DEFAULT_WEEKLY_GOAL } from "@/lib/domain/avatars";
import {
  PROVIDER_META,
  getMyIdentities,
  identityError,
  linkFailureCode,
  linkProvider,
  type OAuthProvider,
} from "@/lib/identity";
import {
  challengeJoinError,
  clearPendingChallengeInvite,
  isNotNewcomer,
  joinChallengeAsNewcomer,
  joinChallengeWithCode,
  peekPendingChallengeInviteDetail,
  pendingChallengeInvitePath,
  saveOnboardingNotice,
} from "@/lib/challenge";
// ⚠️ `joinGroupWithCode`를 직접 부르지 않는다. 코드가 친구 것인지 그룹 것인지
//    가리는 2단계는 `redeemInviteCode` 한 곳에만 있어야 한다(설계 §3.3).
import {
  clearPendingInvite,
  getMyProfile,
  peekPendingInvite,
  redeemInviteCode,
  updateMyCharacter,
  upsertMyProfile,
} from "@/lib/crew";
import { recordSignupConsents } from "@/lib/consents";

/**
 * ⚠️ 2026-08-08에 `crew`·`create`·`join` 단계를 **지웠다** (사용자 지시 —
 * "이 화면은 필요없지 않나? 바로 홈화면 접속하게 해도 될거 같은데",
 * "그 다음 단계도 같이 제거하면 되겠다").
 *
 * 왜 지워도 됐나:
 *  · **크루 만들기** — 0062가 챌린지를 만들 때 개인 그룹을 자동 생성하므로
 *    사용자가 그룹을 손으로 만들 이유가 사라졌다.
 *  · **초대 코드 손입력** — 0061 이후 초대는 링크(`/invite/<코드>`)가 주 경로다.
 *    코드만 받은 사람은 주소창에 `/invite/<코드>`를 넣으면 되고, 프로필이 생긴
 *    뒤에는 그 링크가 바로 친구를 맺는다.
 *
 * 되살리려면 그 두 전제가 아직 참인지 먼저 확인해라.
 */
/**
 * 2026-12-01 — 온보딩 5단계(`brand-copy.ts` 주석). `profile`은 STEP 01 랜딩 또는 STEP 02 닉네임이고
 * (어느 쪽인지는 아래 `showNicknameStep`), 프로필을 만든 뒤 `together`(STEP 03) →
 * `evolution`(STEP 04) → STEP 03에서 고른 곳으로 떠난다. 초대로 온 사람은 STEP 02에서 끝난다.
 */
type Step = "profile" | "together" | "evolution" | "done";

/**
 * 온보딩 (설계 §4.2).
 *
 * ⚠️⚠️ **첫 화면은 카카오·구글 두 버튼이다. 닉네임 입력은 기본으로 안 보인다.**
 * 3차 결정(2026-08-08) — *"처음부터 가입할 때 카카오·구글로 가는 게 더 안전한
 * 방법인 것 같음."*
 *
 * 왜 닉네임 경로를 첫 화면에서 뺐나: 같은 카카오는 GND 계정 **하나에만** 붙는다.
 * 닉네임으로 시작해 기록을 쌓다가, 그 사이 다른 기기에서 카카오로 시작해 버리면
 * 그 카카오는 빈 계정이 가져간다 → 원래 계정에 붙이려 하면 `identity_already_exists`
 * 이고 **기록은 옮겨지지 않는다.** "나중에 연결하면 된다"가 항상 되는 게 아니다.
 *
 * ⚠️ 그래도 **지우지는 않았다.** `enabledProviders()`가 빈 배열일 때만 닉네임
 * 입력이 뜬다 — 카카오 장애나 설정 사고로 플래그를 꺼야 할 때 이게 없으면
 * **신규 가입이 0이 된다.** 사용자에겐 안 보이는 비상구다.
 *
 * ⚠️ 주 버튼은 닉네임을 요구하지 않는다. 리다이렉트로 화면을 떠나므로 입력한
 * 값이 사라진다. 닉네임은 **돌아온 뒤**(모드 2) 받는다.
 */
export default function OnboardingPage() {
  const router = useRouter();
  const { userId, loading, configured } = useAuth();

  const [step, setStep] = useState<Step>("profile");
  const [nickname, setNickname] = useState("");
  const [variant, setVariant] = useState<CharacterVariant>("male");
  // /invite/[code]로 들어온 경우 저장된 코드를 미리 채움
  const [joinCode] = useState<string>(() =>
    typeof window === "undefined" ? "" : (peekPendingInvite() ?? ""),
  );
  // 챌린지 초대 링크(/challenge?join=CODE)로 들어온 경우. 이 사람은 크루가
  // 아니라 **챌린지**에 초대받은 것이라 크루 선택 단계가 통째로 무의미하다.
  // 0091: 코드와 **초대자**를 같이 꺼낸다. 초대자는 서버가 검증하므로 여기서는
  // 그대로 나르기만 한다.
  const [pendingInvite] = useState<{ code: string; by: string | null } | null>(
    () => (typeof window === "undefined" ? null : peekPendingChallengeInviteDetail()),
  );
  const challengeCode = pendingInvite?.code ?? "";

  /**
   * 신원이 붙어 있는가 = 모드 2인가.
   *
   * ⚠️ 쿼리스트링으로 판정하지 않는다. 새로고침·뒤로가기로 쉽게 어긋나고, 이미
   * 그 방식으로 한 번 샌 전례가 있다(`challenge/page.tsx`의 `join` 정리).
   * `null`은 "아직 모름" — 그동안은 아무 버튼도 그리지 않는다. 안 그러면 모드 1이
   * 한 프레임 번쩍이고 모드 2로 바뀐다.
   */
  const [linked, setLinked] = useState<boolean | null>(null);
  const [linking, setLinking] = useState<OAuthProvider | null>(null);
  /**
   * **랜딩(STEP 01)의 「친구와 챌린지 시작하기」를 눌렀다** → STEP 02 닉네임으로 간다.
   * (2026-10-11엔 보조 버튼 "닉네임만 정하고 바로 시작"이었고, 2026-12-01 사용자 결정
   *  "닉네임 먼저, 필요할 때 연결"로 **주 경로**가 됐다.)
   *
   * 익명 계정 그대로 프로필을 만든다. DB는 이미 허용한다 — 0094가 익명에게 막는 것은
   * 초대 링크 발급·크루 요청·챌린지 방 생성 셋뿐이고, 기록·프로필은 열려 있다.
   * 카카오·구글은 나중에 `linkIdentity`로 **같은 UID에** 붙으므로 기록이 따라간다.
   *
   * ⚠️ 08-08 3차 결정이 경고한 위험은 그대로 있다: 다른 기기에서 같은 카카오로 먼저
   *    가입하면 이 계정에는 그 카카오를 못 붙인다(`identity_already_exists`).
   *    그래서 첫 운동 완료 화면에서 바로 연결을 권한다(`ProtectRecordsCard`).
   * ⚠️ 챌린지 초대에는 열지 않는다 — 여러 주짜리 경쟁이라 계정이 먼저다.
   */
  const [tryFirst, setTryFirst] = useState(false);
  /** STEP 03에서 고른 것 — STEP 04를 마치면 이걸 보고 떠난다 */
  const [choice, setChoice] = useState<TogetherChoice | null>(null);
  /** STEP 03 「친구 초대하기」인데 카카오·구글이 없다 → 연결 안내를 펼친다 (0094) */
  const [needLink, setNeedLink] = useState(false);
  /**
   * STEP 02 만 14세 확인 (2026-12-02, 0155). 체크 전에는 동의 기록도 프로필도 만들지 않는다.
   * ⚠️ 「다음」 버튼을 비활성화하지 않는다 — 누르면 `ageError`로 이유를 말한다(토스 사례:
   *    막힌 버튼은 왜 안 눌리는지 찾느라 헤매게 만든다).
   */
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [ageError, setAgeError] = useState(false);
  // ⚠️ 인스타·카톡 웹뷰에서는 구글이 빠진다 — `components/auth/usable-providers.tsx`
  const { providers, googleBlocked } = useUsableProviders();

  const [doneInfo, setDoneInfo] = useState<
    | { mode: "join"; crewName: string }
    | { mode: "friend"; nickname: string; alreadyFriends: boolean }
    | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ⚠️⚠️ **여기서 `clearPendingInvite()`를 부르지 마라.** 2026-08-08까지 마운트에서
  //    지웠는데, 초대로 온 사람도 카카오·구글을 먼저 거치도록 바뀌면서 그게
  //    치명적이 됐다 — 제공자로 떠났다가 돌아오면 화면이 **다시 마운트**되고,
  //    그때는 코드가 이미 지워져 있어 **친구 초대 링크가 통째로 증발한다.**
  //    챌린지 코드가 성공한 뒤에만 지워지는 것과 규칙을 맞춘다(아래 submitProfile).

  useEffect(() => {
    if (!configured || loading || !userId) return;
    let cancelled = false;
    void (async () => {
      try {
        const ids = await getMyIdentities();
        if (!cancelled) setLinked(ids.length > 0);
      } catch {
        // 조회 실패는 모드 1로 둔다 — 주 버튼을 다시 눌러 볼 수 있다.
        if (!cancelled) setLinked(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [configured, loading, userId]);

  /**
   * 온보딩 화면을 **실제로 봤다**는 기록 (배포 D).
   *
   * ⚠️ 신원 판정 중(`linked === null`)에는 기록하지 않는다. 그동안 화면은
   *    `확인 중…`이라 아직 아무것도 안 보여준 상태이고, 거기서 나간 사람을
   *    "온보딩을 봤다"로 세면 이탈률이 거짓이 된다.
   *    (카카오·구글이 둘 다 꺼져 있으면 판정 없이 바로 닉네임 칸이 뜨므로 예외다.)
   *
   * ⚠️ `onboarding_completed`는 만들지 않는다 — 그건 `profiles.created_at`이
   *    이미 정확히 안다(`upsertMyProfile` 한 번이 온보딩을 끝낸다).
   *    같은 사실을 두 곳에 저장하지 않는다. 감사표:
   *    docs/analytics/public-beta-funnel-audit.md
   */
  useEffect(() => {
    if (!configured || loading || !userId) return;
    const screenShown = providers.length === 0 || linked !== null;
    if (!screenShown) return;
    void recordFunnelEvent("onboarding_started", userId);
  }, [configured, loading, userId, linked, providers.length]);

  /**
   * ⚠️⚠️ **이미 가입한 사람은 이 화면에 머물지 않는다** (D8, 2026-08-09).
   *
   * 이 화면은 `(tabs)` 밖이라 `OnboardingGate`가 없다. 그래서 프로필이 있는
   * 사람이 주소를 치거나 링크를 타고 들어오면 그냥 열리는데, 신원이 이미 붙어
   * 있으므로 **닉네임 칸**이 뜬다. 거기서 저장하면 `upsertMyProfile`이
   * (`crew.ts:23`) `nickname`뿐 아니라 **`avatar_url`·`weekly_goal`·`timezone`까지
   * 기본값으로 덮어쓴다** — 이모지와 주간 목표가 조용히 초기화된다.
   * 공지에 온보딩 링크를 넣지 못한 이유가 이것이었다.
   *
   * ⚠️ 마운트에서 **한 번만** 본다(`profileChecked`). 매번 보면 아래
   * `submitProfile`이 프로필을 만든 직후 이 검사가 다시 돌아 친구 초대의
   * `done` 화면(`친구가 됐어요!`)에서 사용자를 쫓아낸다.
   *
   * ⚠️ 조회에 실패하면 **보내지 않는다.** 기존 사용자를 잘못 튕기는 쪽이,
   * 신규 사용자가 온보딩을 한 번 늦게 보는 것보다 훨씬 나쁘다 —
   * `OnboardingGate`가 같은 이유로 같은 선택을 한다(`onboarding-gate.tsx:57`).
   */
  const profileChecked = useRef(false);
  useEffect(() => {
    if (!configured || loading || !userId || profileChecked.current) return;
    profileChecked.current = true;
    let cancelled = false;
    void (async () => {
      let existing;
      try {
        existing = await getMyProfile(userId);
      } catch {
        return; // 못 읽었으면 그대로 둔다
      }
      if (cancelled || !existing) return;
      // 챌린지 초대를 들고 온 기존 사용자는 그 챌린지로 이어 보낸다.
      // 홈으로 떨어뜨리면 초대가 조용히 사라진다(`/auth/callback`과 같은 규칙).
      // 0091: 초대자도 같이 실어 보낸다. 안 실으면 이 경로를 거친 사람만
      // 초대자를 잃는다 — 기존 사용자는 크루 연결이 없어 티가 안 나지만,
      // 링크가 반쪽이 되는 것을 남겨 두면 다음에 신입 경로로 새어 들어온다.
      router.replace(pendingChallengeInvitePath() ?? APP_LANDING_PATH);
    })();
    return () => {
      cancelled = true;
    };
  }, [configured, loading, userId, router]);

  /** 떠났으면(또는 떠나는 중이면) `true`, 오류로 못 떠났으면 `false` */
  async function startWithProvider(provider: OAuthProvider): Promise<boolean> {
    if (linking) return false;
    setLinking(provider);
    setError(null);
    /*
      ⚠️ 퍼널에서 **가장 큰 공백이 여기다**(배포 D). "가입이 싫어서 안 눌렀다"와
         "눌렀는데 카카오가 죽어서 못 들어왔다"는 고칠 것이 완전히 다른데,
         지금까지 둘 다 똑같이 "정식 전환 안 됨"으로만 보였다.
      ⚠️ `await`하지 않는다 — 계측이 OAuth 이동을 한 프레임도 늦추면 안 된다.
    */
    void recordFunnelEvent("identity_link_started", userId);
    try {
      // ⚠️ linkIdentity다. signInWithOAuth를 쓰면 AuthProvider가 방금 발급한
      //    익명 계정을 버리고 새 계정으로 갈아탄다(설계 §5.4).
      await linkProvider(provider);
      return true;
    } catch (e) {
      setError(identityError(e));
      setLinking(null);
      // ⚠️ **분류 코드만 보낸다.** raw error 전문·스택·주소를 저장하지 않는다.
      void recordFunnelEvent("identity_link_failed", userId, linkFailureCode(e));
      return false;
    }
  }

  /** 「다음」이 막힌 이유 (0162). `await`하지 않는다 — 계측이 화면을 늦추면 안 된다. */
  function noteBlocked(reason: NicknameBlockReason) {
    void recordFunnelEvent("nickname_submit_blocked", userId, reason);
  }

  async function submitProfile() {
    if (!userId) return;
    const nick = nickname.trim();
    if (!nick) {
      setError("닉네임을 입력해주세요");
      noteBlocked("empty_nickname");
      return;
    }
    if (!ageConfirmed) {
      setAgeError(true);
      noteBlocked("age_unchecked");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // ⚠️ 동의 기록이 **먼저**다(0155). 실패하면 프로필을 만들지 않는다 — "언제 확인했는지"
      //    근거 없는 계정이 생기면 나중에 보여줄 것이 없다. `finally`가 busy를 푼다.
      try {
        await recordSignupConsents(userId);
      } catch {
        setError("저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.");
        noteBlocked("consent_failed");
        return;
      }
      // 이모지·주간목표는 여기서 묻지 않는다(§4.2). 컬럼이 not null이라 기본값을
      // 반드시 넣고, 바꾸는 자리는 `/profile`의 프로필 편집 시트다(§4.3).
      await upsertMyProfile({
        id: userId,
        nickname: nick,
        avatar_url: DEFAULT_AVATAR,
        weekly_goal: DEFAULT_WEEKLY_GOAL,
        // ⚠️ 캐릭터는 여기서 정하지 않는다(2026-12-01 — STEP 04로 옮겼다). 키를 빼면
        //    DB 기본값(male)이 들어가고, STEP 04에서 고르면 `updateMyCharacter`가 바꾼다.
      });

      // 챌린지 초대로 온 사람은 크루 단계를 통째로 건너뛴다.
      if (challengeCode) {
        let challengeId: string;
        try {
          // 0063: 방금 프로필을 만든 사람은 **신입**이라 방장과 친구까지 맺는다.
          // ⚠️ 폴백을 빼지 마라 — 신입이 아닌 사람이 이 흐름에 올 수 있고,
          //    폴백이 없으면 그 사람은 챌린지에 아예 못 들어간다.
          let joined;
          try {
            joined = await joinChallengeAsNewcomer(
              challengeCode,
              pendingInvite?.by,
            );
          } catch (e) {
            if (!isNotNewcomer(e)) throw e;
            joined = await joinChallengeWithCode(challengeCode);
          }
          challengeId = joined.challengeId;
          const hostNick =
            "hostNickname" in joined ? joined.hostNickname : undefined;
          saveOnboardingNotice(
            joined.crewLinked > 0 && hostNick
              ? `${joined.challengeName}에 참가하고 ${hostNick}님과 친구가 됐어요 🤝`
              : `${joined.challengeName}에 참가했어요! 목표를 세워 주세요 🎯`,
          );
        } catch (e) {
          // ⚠️⚠️ **`catch {}`로 되돌리지 마라.** 원인을 버리면 화면이 거짓말을 한다
          //    — `초대 링크를 다시 확인해 주세요`가 코드·상태·중복참가를 전부
          //    뭉개서, 링크가 멀쩡한데 링크를 의심하게 만들었다(2026-08-08 실측).
          const { message, recoverable } = challengeJoinError(e);
          if (recoverable) {
            // 다시 눌러 볼 값어치가 있는 실패(네트워크 등)만 화면에 붙잡아 둔다.
            setError(message);
            return;
          }
          // ⚠️ 되돌릴 수 없는 실패면 **가입은 이미 끝났다.** 여기서 붙잡아 두면
          //    사용자가 온보딩에 갇힌다 — 이 화면은 `(tabs)` 밖이라
          //    `OnboardingGate`가 없어서 새로고침해도 못 나간다(2026-08-08 실측).
          //    친구 초대 경로가 이미 같은 이유로 홈에 보내고 있었다.
          // ⚠️ 코드도 지운다. 남겨두면 이 브라우저의 **다음 가입**까지
          //    "챌린지에 초대받았어요"로 열려 같은 실패를 반복한다.
          clearPendingChallengeInvite();
          saveOnboardingNotice(message);
          router.replace(APP_LANDING_PATH);
          return;
        }
        clearPendingChallengeInvite();
        // 링크를 만든 **그 챌린지**로 데려간다. 여러 개를 만들 수 있게 된 뒤로
        // `/challenge`만 열면 대표 챌린지가 잡혀 엉뚱한 방이 보일 수 있다.
        // `goal=joined`(2026-09-18): 방금 참가했으니 목표 설정을 바로 연다 —
        // "참여 → 주 몇 번 → 운동". 목표가 이미 있으면 챌린지 화면이 무시한다.
        router.replace(`/challenge?open=${challengeId}&goal=joined`);
        return;
      }

      // 친구 초대 링크로 진입했으면 그 자리에서 친구를 맺는다.
      // ⚠️ 옛 그룹 코드는 `redeemInviteCode`가 하위 호환으로 받는다(설계 §3.3).
      if (joinCode) {
        try {
          const redeemed = await redeemInviteCode(joinCode);
          // 다 쓴 코드는 여기서 지운다. ⚠️ 마운트에서 지우면 카카오·구글 왕복 뒤
          //    다시 마운트될 때 이미 없어서 **링크가 증발한다**(위 주석 참조).
          clearPendingInvite();
          setDoneInfo(
            redeemed.kind === "friend"
              ? {
                  mode: "friend",
                  nickname: redeemed.nickname,
                  alreadyFriends: redeemed.alreadyFriends,
                }
              : { mode: "join", crewName: redeemed.groupName },
          );
          setStep("done");
          return;
        } catch {
          // 링크가 깨졌어도 **가입은 끝났다.** 여기서 붙잡아 두지 않고 홈으로
          // 보낸다 — 프로필이 생긴 뒤에는 같은 링크를 다시 눌렀을 때
          // `/invite/[code]`가 바로 친구를 맺어 주므로 되돌릴 수 있다.
          // ⚠️ 그래서 코드는 **지우지 않는다.** 다시 누르면 살아난다.
          router.replace(APP_LANDING_PATH);
          return;
        }
      }

      // 초대 없이 온 사람 → STEP 03 「누구와 함께 도전할까요?」
      setStep("together");
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장 실패");
      noteBlocked("save_failed");
    } finally {
      setBusy(false);
    }
  }

  if (!configured) {
    return (
      <Shell>
        <p className="text-sm text-warn">
          Supabase 설정이 필요합니다 (.env.local)
        </p>
      </Shell>
    );
  }

  if (loading || !userId) {
    return (
      <Shell>
        {loading ? (
          <p className="text-sm text-muted">신원 확인 중…</p>
        ) : (
          <AuthFailureNotice />
        )}
      </Shell>
    );
  }

  /**
   * ⚠️⚠️ **초대로 온 사람도 카카오·구글을 먼저 거친다** (사용자 지시 2026-08-08 —
   * *"모든 유저는 카카오/구글 회원 가입 > 닉네임 세팅하기 > 홈 or 챌린지"*).
   *
   * 옛 동작은 `invited || providers.length === 0`이었다. 초대 링크로 온 사람에게는
   * 가입 선택지를 건너뛰고 닉네임만 물었는데, 그러면 그 사람은 **소셜 신원이 하나도
   * 없는 브라우저 전용 계정**으로 GND를 시작한다 — 브라우저를 지우면 기록·XP·배지가
   * 사라지는, 배치 3이 통째로 없애려던 그 상태다. 초대로 들어온 사람이야말로
   * 친구가 부른 사람이라 오래 남는데, 가장 약한 계정을 쥐여주고 있었다.
   *
   * ⚠️ `providers.length === 0`은 **남겨 둔다.** 카카오·구글이 동시에 죽거나
   * 플래그를 꺼야 할 때 이게 없으면 **신규 가입이 0이 된다.** 2026-08-08에 카카오가
   * KOE205로 실제로 죽었다 — 가정이 아니다.
   */
  const mustAskNickname = providers.length === 0;
  // 챌린지 초대는 계정이 먼저다(2026-10-11) — 랜딩에서 카카오·구글을 바로 본다
  const canTryFirst = !challengeCode;
  const showNicknameStep =
    mustAskNickname || linked === true || (canTryFirst && tryFirst);
  const waiting = !mustAskNickname && !tryFirst && linked === null;

  /** STEP 03·04를 마치고 고른 곳으로 떠난다 */
  function leaveTo(picked: TogetherChoice | null) {
    if (picked === "invite") router.replace(ONBOARDING_INVITE_PATH);
    // 챌린지가 하나도 없는 새 사람에게 챌린지 탭은 **둘러보기(모집 중)** 로 열린다
    else if (picked === "join") router.replace("/challenge");
    else router.replace(APP_LANDING_PATH);
  }

  /**
   * STEP 03 고르기.
   * ⚠️ 「친구 초대하기」는 초대 링크·챌린지 방을 만든다 — 0094가 익명 계정에게 막는 두 가지다.
   *    카카오·구글이 없으면 STEP 04로 넘기지 않고 **그 자리에서 연결을 권한다**(사용자 결정
   *    2026-12-01 "필요할 때 연결"). 넘겼다가 챌린지 화면에서 `permanent_account_required`로
   *    막히면 사용자는 방금 고른 일이 왜 안 되는지 모른다.
   */
  function pickTogether(picked: TogetherChoice) {
    setError(null);
    if (picked === "invite" && linked !== true) {
      setNeedLink(true);
      return;
    }
    setNeedLink(false);
    setChoice(picked);
    setStep("evolution");
  }

  /**
   * STEP 03에서 친구를 초대하려고 카카오·구글을 붙이러 간다.
   * 돌아오면 `/auth/callback`이 프로필이 있으니 맡겨 둔 챌린지 만들기로 보낸다.
   * ⚠️ 이 길은 STEP 04(캐릭터)를 건너뛴다 — 캐릭터는 내 정보 → 프로필 편집에서 고를 수 있다.
   */
  async function linkForInvite(provider: OAuthProvider) {
    rememberOnboardingReturn(ONBOARDING_INVITE_PATH);
    // ⚠️ 성공하면 `linkIdentity`가 이동을 **건 뒤에** 돌아온다 — 그때 지우면 떠나는 중에
    //    값이 사라진다. **못 떠났을 때만** 치운다(남기면 나중의 상관없는 연결을 가로챈다).
    if (!(await startWithProvider(provider))) rememberOnboardingReturn(null);
  }

  /** STEP 04 — 고른 캐릭터를 저장하고 떠난다 */
  async function saveCharacter() {
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      await updateMyCharacter(userId, variant);
      leaveTo(choice);
    } catch {
      setError("캐릭터를 저장하지 못했어요. 다시 눌러 주세요.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "together") {
    return (
      <TogetherStep
        onPick={pickTogether}
        needLink={needLink}
        providers={providers}
        linking={linking}
        onLink={(p) => void linkForInvite(p)}
        googleBlocked={googleBlocked}
        error={error}
      />
    );
  }

  if (step === "evolution") {
    return (
      <EvolutionStep
        variant={variant}
        onVariantChange={setVariant}
        onConfirm={() => void saveCharacter()}
        onLater={() => leaveTo(choice)}
        busy={busy}
        error={error}
      />
    );
  }

  if (step === "profile" && showNicknameStep) {
    // ⚠️ 초대로 온 사람은 이 화면에서 끝난다(가입 → 초대받은 곳) — 진행 막대 `01 / 02`를
    //    보여주면 없는 2단계를 약속하게 된다.
    const invited = Boolean(challengeCode || joinCode);
    return (
      <NicknameStep
        value={nickname}
        onChange={setNickname}
        onSubmit={() => void submitProfile()}
        busy={busy}
        progress={invited ? undefined : 1}
        ctaLabel={challengeCode ? NICKNAME_STEP_COPY.joinChallenge : NICKNAME_STEP_COPY.next}
        showLinkLater={linked !== true && !mustAskNickname}
        error={error}
        ageConfirmed={ageConfirmed}
        onAgeConfirmedChange={(v) => {
          setAgeConfirmed(v);
          if (v) setAgeError(false);
        }}
        ageError={ageError}
      />
    );
  }

  /**
   * STEP 01 랜딩. 신원 판정 중(`waiting`)에도 같은 화면을 깔아 둔다 — 대부분의 손님이
   * 이쪽이고, 판정은 시작 그림(1.5초) 뒤에서 끝난다. 챌린지 초대만 카카오·구글을 바로 본다
   * (판정 중에는 `확인 중…` — 눌러서 엉뚱한 쪽으로 가지 않게).
   */
  if (step === "profile") {
    return (
      <OnboardingLanding
        onStart={() => {
          setTryFirst(true);
          setError(null);
          // 0162 — 첫 화면에서 나간 사람과 닉네임 화면에서 나간 사람을 가른다
          void recordFunnelEvent("onboarding_cta_clicked", userId);
        }}
        error={error}
        choices={
          challengeCode ? (
            waiting ? (
              <p className="text-sm text-muted">확인 중…</p>
            ) : (
              <div className="flex flex-col gap-3">
                {/* 순서는 `ALL_PROVIDERS`가 정한다. 색은 각 회사 가이드(`ProviderButton`) */}
                {providers.map((p) => (
                  <ProviderButton
                    key={p}
                    provider={p}
                    onClick={() => void startWithProvider(p)}
                    disabled={linking !== null}
                    label={
                      linking === p
                        ? "이동 중…"
                        : `${PROVIDER_META[p].short}${COPY.providerSuffix}`
                    }
                  />
                ))}
                {googleBlocked && <GoogleBlockedNote className="mt-1" />}
              </div>
            )
          ) : undefined
        }
      />
    );
  }

  return (
    <Shell>
      {step === "done" && doneInfo && (
        <>
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-accent/50 bg-accent-weak text-accent">
            <Icon name={doneInfo.mode === "friend" ? "handshake" : "success"} size={32} strokeWidth={2} />
          </span>
          {/* ⚠️ `friend`를 "크루 참여 완료"로 뭉개지 마라 (0061). 초대 링크는 이제
              그룹이 아니라 **친구**를 맺으므로, 그렇게 쓰면 화면이 거짓말을 한다.
              같은 이유로 크루 이름을 말하지 않는다 — 그룹에 들어간 게 아니다. */}
          <h1 className="mt-4 text-[24px] font-black tracking-tight">
            {doneInfo.mode === "friend"
              ? doneInfo.alreadyFriends
                ? "이미 친구예요"
                : "친구가 됐어요!"
              : "크루 참여 완료!"}
          </h1>
          <p className="mt-1.5 text-[14px] text-muted">
            {doneInfo.mode === "friend"
              ? `${doneInfo.nickname}님과 서로의 기록을 보고 콕 찌를 수 있어요.`
              : `이제 "${doneInfo.crewName}"의 챌린지에 함께해요. 각자 목표를 세우면 시작!`}
          </p>

          <div className="mt-7">
            <LimeCta onClick={() => router.replace(APP_LANDING_PATH)}>오늘의 첫 운동 시작하기</LimeCta>
          </div>
        </>
      )}

      {error && <p className="relative mt-3 text-sm font-semibold text-danger">{error}</p>}
    </Shell>
  );
}

/** 가운데 정렬 틀 — 로딩·설정 안내·친구 맺기 완료 화면 */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 flex-col justify-center overflow-y-auto px-6 pb-10 text-center">
      <div className="mx-auto w-full max-w-sm">{children}</div>
    </main>
  );
}
