"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AuthFailureNotice } from "@/components/auth-failure-notice";
import { useAuth } from "@/components/auth-provider";
import { useHoldSetupGuide } from "@/lib/guide-hold";
import { useChallengeLive } from "@/lib/hooks/use-challenge-live";
import { goUrl, useUrlParam } from "@/lib/url-state";
import { BattleLobbyCard, type LobbyCrewMember } from "@/components/challenge/battle/battle-lobby-card";
import { ChallengeDetail } from "@/components/challenge/challenge-detail";
import { ChallengeManageSheet } from "@/components/challenge/challenge-manage-sheet";
import { CreateChallengeFlow, type ChallengeInvitee } from "@/components/challenge/create-challenge-flow";
import { GoalSetupFlow } from "@/components/challenge/goal-setup-flow";
import { MyChallengeList } from "@/components/challenge/my-challenge-list";
import { MemberProfileSheet } from "@/components/crew/member-profile-sheet";
import {
  DiscoverableChallengeList,
  useDiscoverableChallenges,
} from "@/components/feed/discoverable-challenges";
import { recordFunnelEvent } from "@/lib/analytics-events";
import {
  acceptChallengeInvite,
  approveChallengeGoals,
  cancelChallenge,
  clearPendingChallengeInvite,
  declineChallengeInvite,
  finalizeChallenge,
  getChallengeApprovals,
  getChallengeGoals,
  getChallengeParticipantProfiles,
  getChallengeParticipants,
  getMyChallenges,
  getMyGoalChallengeIds,
  getMyPreviousGoals,
  foldPeriodStats,
  getChallengePeriodSessions,
  joinChallengeWithCode,
  leaveSetupChallenge,
  saveMyGoals,
  getConsentReminders,
  remindChallengeConsent,
  requestConsentIfReady,
  savePendingChallengeInvite,
  startChallenge,
  takeOnboardingNotice,
  unapproveChallengeGoals,
  type ChallengeParticipantProfile,
  type GoalDraft,
  type MyChallenge,
  type PeriodSessionRow,
  type PeriodStats,
} from "@/lib/challenge";
import { isTogetherChallenge, type DonationParticipant } from "@/lib/domain/challenge-donation";
import { errorMessage } from "@/lib/challenge-errors";
import {
  consentErrorMessage,
  goalSaveMessage,
  remindResultMessage,
} from "@/lib/domain/challenge-consent";
import {
  assignChallengeTeam,
  getChallengeTeamAssignments,
  getChallengeTeams,
  isTeamChallenge,
  randomizeChallengeTeams,
  renameChallengeTeam,
  type ChallengeTeam,
  type TeamAssignment,
} from "@/lib/team-challenge";
import { shareChallengeInvite, type ShareResult } from "@/lib/challenge-share";
import { getCrewProfiles, getMyGroups, getMyProfile } from "@/lib/crew";
import { needsBattleLobby, sectionOf } from "@/lib/domain/my-challenges";
import { inviteShareMessage } from "@/lib/domain/challenge-invite";
import { formatMonthDay } from "@/lib/domain/challenge-time";
import type { PlanInput } from "@/lib/domain/challenge-report";
import { getWorkoutPlans } from "@/lib/workout-plan";
import { dayKey, resolveTimeZone } from "@/lib/domain/time";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getCompletedSessions } from "@/lib/workout";
import type { Group, UserGoal } from "@/lib/types";
import { Icon } from "@/components/ui/icon";
import Image from "next/image";

const NO_CHALLENGE_MEMBERS: ChallengeParticipantProfile[] = [];
/** 참조 동일성 유지 — 성과 카드의 effect가 매 렌더마다 다시 돌지 않게 한다 */
const NO_COMPLETED_ATS: Date[] = [];
const NO_CHALLENGE_GOALS: UserGoal[] = [];
const NO_PLANS: PlanInput[] = [];
const NO_REMINDER_MAP: Map<string, string> = new Map();
const NO_CHALLENGE_APPROVALS = new Set<string>();

/* ── 주소 = 화면 상태 (2026-09-18) ──────────────────────────────────────────
   `?open=<id>`가 있으면 상세, 없으면 목록이다. `?goal=1|joined`는 상세를 열면서
   목표 설정 시트를 같이 연다(`joined`는 "참여 완료!"를 붙인다).

   ⚠️ `useSearchParams`를 쓰지 않는다 — Suspense 경계를 요구해 빌드가 깨진다
      (이 저장소가 그 훅을 네 번 거부했다: feed·login·auth/callback·record-view).
      `useSyncExternalStore` + popstate + 자체 이벤트로 주소를 읽는다.
   ⚠️ 옛 화면은 `?open=`을 읽자마자 **주소에서 지웠다** — 칩으로 다른 챌린지를
      고를 수 있게 하려던 것이다. 이제는 목록이 따로 있고 뒤로가기가 목록으로
      돌아가야 하므로 **지우지 않는다.** 푸시·홈 카드·피드·온보딩이 여는 주소가
      그대로 상세의 고정 링크가 된다.
   ⚠️ 네이티브 `history.pushState`는 Next 14.1+에서 라우터와 연동된다(같은
      경로라 페이지는 다시 마운트되지 않는다).
   2026-12-08 — 읽기·쓰기를 `@/lib/url-state`로 옮겼다. 피드·기록 탭이 같은 방식을 쓴다. */
function detailUrl(id: string, goal?: "1" | "joined"): string {
  return `/challenge?open=${encodeURIComponent(id)}${goal ? `&goal=${goal}` : ""}`;
}

export default function ChallengePage() {
  const { userId, loading, configured } = useAuth();

  if (!configured) {
    return (
      <p className="pt-10 text-center text-sm text-muted">
        Supabase 설정(.env.local)이 필요해요.
      </p>
    );
  }
  if (loading) {
    return <p className="pt-10 text-center text-sm text-muted">불러오는 중…</p>;
  }
  if (!userId) {
    return (
      <div className="pt-10">
        <AuthFailureNotice />
      </div>
    );
  }
  return <ChallengeScreen userId={userId} />;
}

function ChallengeScreen({ userId }: { userId: string }) {
  /*
    챌린지 화면을 **봤다**는 기록 (배포 D). 참가는 `challenge_participants`가
    이미 정확히 알고 있어서 여기서 기록하지 않는다.
  */
  useEffect(() => {
    void recordFunnelEvent("challenge_viewed", userId);
  }, [userId]);

  const openId = useUrlParam("open");
  const goalParam = useUrlParam("goal");
  const rankingParam = useUrlParam("ranking");
  /** 알림에서 온 주소 `&tab=feed[&workout=<세션>]` — 피드 칸을 열고 그 운동을 강조한다 (2027-01-01) */
  const tabParam = useUrlParam("tab");
  const workoutParam = useUrlParam("workout");
  /** 목록에서 상세로 **우리가** 밀어 넣었는가 — 그렇다면 ←는 history.back()이다 */
  const pushedFromList = useRef(false);

  /**
   * 참가자 프로필 시트 (2026-08-19 사용자 요청).
   * ⚠️ **시트는 화면당 하나다.** 시상대(`ResultView`)도 이 상태를 쓴다.
   */
  const [profileTarget, setProfileTarget] = useState<{
    id: string;
    nickname: string;
    avatar_url: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<Group | null>(null);
  const [challenges, setChallenges] = useState<MyChallenge[]>([]);
  const [goalChallengeIds, setGoalChallengeIds] = useState<Set<string>>(new Set());
  const [loadedMembers, setMembers] = useState<ChallengeParticipantProfile[]>([]);
  const [loadedGoals, setGoals] = useState<UserGoal[]>([]);
  const [loadedApprovals, setApprovals] = useState<Set<string>>(new Set());
  const [loadedStats, setStats] = useState<Map<string, PeriodStats> | null>(null);
  /** 종료 챌린지 결과 화면 재료 — 점수와 같은 RPC 행 (2026-10-07). 진행 중엔 null */
  const [loadedRows, setRows] = useState<PeriodSessionRow[] | null>(null);
  /** 기부 챌린지만 (0165) — 방장·탈퇴자를 가르는 명단. 못 읽으면 null, 화면의 나머지는 뜬다 */
  const [loadedParticipants, setParticipants] = useState<DonationParticipant[] | null>(null);
  /** 상세 조회가 실패했다 — 기부 카드가 "불러오는 중"에 멈추지 않고 다시 시도를 보여 준다 */
  const [detailsFailed, setDetailsFailed] = useState(false);
  /** 결과 화면 '계획' 막대 — 내 계획만. 실패해도 결과 화면은 뜬다 */
  const [loadedPlans, setPlans] = useState<PlanInput[]>(NO_PLANS);
  const [timeZone, setTimeZone] = useState("Asia/Seoul");
  const [completedAts, setCompletedAts] = useState<Date[]>(NO_COMPLETED_ATS);
  const [loadedPrevGoals, setPrevGoals] = useState<UserGoal[] | null>(null);
  /** 단체전 팀·배정 (Issue #35). 개인전은 null */
  const [loadedTeam, setTeam] = useState<{
    /** 어느 방의 팀인가 — 늦게 도착한 `refreshTeam` 응답이 다른 방에 붙지 않게 */
    challengeId: string;
    teams: ChallengeTeam[];
    assignments: TeamAssignment[];
  } | null>(null);
  const [loadedChallengeId, setLoadedChallengeId] = useState<string | null>(null);
  const [tab, setTab] = useState<"discover" | "mine" | null>(null);
  const [goalSheet, setGoalSheet] = useState<{ justJoined: boolean } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  // 목표를 정하거나 방을 만드는 동안 알림·설치 안내가 덮지 않게 붙든다. 닫으면 이어서 뜬다.
  useHoldSetupGuide(goalSheet !== null || createOpen);
  /** 만들기 창의 "누구와" 처음 선택 — 빈 대결 대기실의 "친구 불러오기"만 friends로 연다 */
  const [createAudience, setCreateAudience] = useState<"friends" | undefined>(undefined);
  /** 빈 대결 대기실에서 고른 크루 — 방을 만든 직후 앱 안에서 초대한다(P1) */
  const [createInvitees, setCreateInvitees] = useState<ChallengeInvitee[]>([]);
  /** 빈 대결 대기실(NEXT BATTLE)의 내 이름·얼굴 */
  const [myFace, setMyFace] = useState<{ nickname: string; avatar_url: string | null } | null>(null);
  /** 빈 대결 대기실의 크루 줄. null = 아직 안 읽음(줄을 숨긴다) */
  const [lobbyCrew, setLobbyCrew] = useState<LobbyCrewMember[] | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [share, setShare] = useState<ShareResult | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  /** 목록을 마지막으로 다 읽은 refreshKey — 참가 직후 새 방이 아직 목록에 없을 때
   *  "찾을 수 없어요"를 번쩍 띄우지 않으려고 둔다 */
  const [listLoadedKey, setListLoadedKey] = useState(-1);
  const [busy, setBusy] = useState(false);
  /** 방장 화면 — 미동의자별 "다시 보낼 수 있는 시각" (0158). 방장이 아니면 빈 Map */
  const [consentReminderState, setConsentReminderState] = useState<{ id: string; map: Map<string, string> } | null>(null);
  /** 목표 저장 직후 — 상세의 목표 확인 섹션으로 스크롤 (Issue #38) */
  const [focusConsent, setFocusConsent] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { items: discoverItems, setItems: setDiscoverItems } =
    useDiscoverableChallenges(refreshKey);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  /** 목록 카드의 "N명 운동 중" — 목록을 볼 때만 묻는다. 상세는 자기 줄이 따로 묻는다 */
  const liveByChallenge = useChallengeLive(
    openId
      ? []
      : challenges.filter((c) => c.status === "active" && c.myStatus === "joined").map((c) => c.id),
  );

  const openDetail = useCallback((id: string, goal?: "1" | "joined") => {
    pushedFromList.current = true;
    goUrl(detailUrl(id, goal));
  }, []);

  const backToList = useCallback(() => {
    setShare(null);
    setGoalSheet(null);
    setManageOpen(false);
    if (pushedFromList.current) {
      pushedFromList.current = false;
      window.history.back();
      return;
    }
    // 알림·홈 카드로 상세에 **바로** 들어왔다 — 뒤로가기는 앱 밖일 수 있다
    goUrl("/challenge", "replace");
  }, []);

  /**
   * 온보딩이 참가·친구 연결을 이미 끝냈을 때 남겨 둔 한 줄 (0063, 설계 §3.6).
   * `takeOnboardingNotice`가 한 번만 꺼내므로 새로고침해도 다시 뜨지 않는다.
   */
  useEffect(() => {
    const notice = takeOnboardingNotice();
    if (!notice) return;
    // ⚠️ effect 본문에서 바로 부르면 렌더가 연쇄된다(react-hooks/set-state-in-effect).
    queueMicrotask(() => showToast(notice));
  }, [showToast]);

  // 0049: 초대 링크(/challenge?join=GND-XXXXX)로 들어온 경우 먼저 참가시킨다.
  //
  // ⚠ 가드는 state가 아니라 ref다. state로 두면 개발 모드(StrictMode)에서 effect가
  //   두 번 도는 동안 첫 실행이 취소되며 가드도 주소 정리도 건너뛰고, 두 번째가
  //   같은 코드로 다시 참가를 시도해 "이미 참가한 챌린지예요"가 뜬다.
  /**
   * `/challenge?create=1` — 챌린지 만들기를 바로 연다 (2026-10-05 사용자 지시: 피드 하단
   * 고정 배너 "함께하는 크루가 더 강하게 만듭니다"를 누르면 챌린지 생성으로 바로).
   *
   * ⚠️ 연 뒤 주소에서 `create`를 지운다. 남겨 두면 새로고침·뒤로가기 때마다 만들기 창이
   *    다시 뜬다(`join`과 같은 처리).
   * ⚠️ 새 기능이 아니다 — 목록의 `+ 만들기` 버튼과 **같은 상태**(`createOpen`)를 켤 뿐이다.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("create") !== "1") return;
    params.delete("create");
    const rest = params.toString();
    window.history.replaceState(
      null,
      "",
      rest ? `${window.location.pathname}?${rest}` : window.location.pathname,
    );
    // effect 본문에서 바로 setState하면 렌더가 연쇄된다(react-hooks/set-state-in-effect)
    queueMicrotask(() => setCreateOpen(true));
  }, []);

  const joinAttempted = useRef(false);
  useEffect(() => {
    if (joinAttempted.current) return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("join");
    if (!code) return;
    // 0091: 링크를 준 사람. 못 믿는 값이라 서버가 "그 방의 참가자인가"를 확인한다.
    const invitedBy = params.get("by");
    joinAttempted.current = true;

    // 프로필이 없는 첫 방문자는 OnboardingGate가 곧바로 온보딩으로 보낸다.
    // 그 전에 코드를 보관해 둬야 닉네임을 정한 뒤 이어서 참가할 수 있다.
    savePendingChallengeInvite(code, invitedBy);

    (async () => {
      // 새 사용자는 아직 프로필이 없다. 여기서 먼저 참가시키면 보관 코드를 지워
      // 온보딩이 일반 화면으로 열린다 — 닉네임을 저장한 뒤 OnboardingPage가 참가시킨다.
      let profile;
      try {
        profile = await getMyProfile(userId);
      } catch {
        // 일시적인 조회 실패면 코드를 보존한다.
        return;
      }
      if (!profile) return;

      // 기존 사용자만 여기서 바로 참가한다. 주소에서 join을 먼저 지워
      // 새로고침·뒤로가기 때 같은 참가를 반복하지 않게 한다.
      window.history.replaceState(null, "", window.location.pathname);

      try {
        // Already-joined members should open the room, not rejoin it. The
        // user-scoped list only includes rooms visible to this account.
        const mine = await getMyChallenges(userId);
        const existing = mine.find(
          (c) => c.invite_code === code && c.myStatus === "joined",
        );
        if (existing) {
          goUrl(detailUrl(existing.id), "replace");
          clearPendingChallengeInvite();
          reload();
          return;
        }
        const r = await joinChallengeWithCode(code);
        // 참가한 방을 열고 목표 설정을 바로 띄운다 — "참여 → 주 몇 번 → 운동"
        goUrl(detailUrl(r.challengeId, "joined"), "replace");
        showToast(`${r.challengeName}에 참가했어요! 🎉`);
        clearPendingChallengeInvite();
      } catch (e) {
        // Concurrent joins can return already_joined even after the first
        // lookup. Recheck membership without exposing any other user's room.
        const message = e instanceof Error ? e.message : String(e);
        if (message.includes("already_joined")) {
          try {
            const mine = await getMyChallenges(userId);
            const existing = mine.find(
              (c) => c.invite_code === code && c.myStatus === "joined",
            );
            if (existing) {
              goUrl(detailUrl(existing.id), "replace");
              clearPendingChallengeInvite();
              return;
            }
          } catch {
            // Preserve the original error when membership cannot be verified.
          }
        }
        showToast(errorMessage(e));
        clearPendingChallengeInvite();
      } finally {
        reload();
      }
    })();
  }, [userId, showToast, reload]);

  // ── 목록 ──────────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // 0044: 크론(09:00 KST)을 기다리지 않고 화면 진입 시에도 도래분을 넘긴다.
        // 멱등이라 여러 번 불려도 안전하다. 실패는 무시한다.
        try {
          const sb = getSupabaseBrowserClient();
          await Promise.all([
            sb.rpc("autostart_due_challenges"),
            sb.rpc("autofinalize_due_challenges"),
          ]);
        } catch {
          /* 전환 실패는 조용히 넘긴다 */
        }

        // 챌린지 목록은 그룹과 무관하게 가져온다(타 그룹에서 초대받은 사람 포함).
        const [groups, profile, myChallenges, sessions, goalIds] = await Promise.all([
          getMyGroups(),
          getMyProfile(userId),
          getMyChallenges(userId),
          getCompletedSessions(userId),
          // 카드의 대표 버튼(내 목표 정하기 / 시작 준비 보기)을 가른다. 실패해도
          // 목록은 연다 — 버튼이 "내 목표 정하기"로 보일 뿐이다.
          getMyGoalChallengeIds(userId).catch(() => new Set<string>()),
        ]);
        if (cancelled) return;
        setCompletedAts(sessions.map((s) => s.completedAt));
        setGroup(groups[0] ?? null);
        setTimeZone(profile?.timezone || resolveTimeZone());
        setMyFace(profile ? { nickname: profile.nickname, avatar_url: profile.avatar_url } : null);
        setChallenges(myChallenges);
        setGoalChallengeIds(goalIds);
        setListLoadedKey(refreshKey);
      } catch {
        if (!cancelled) showToast("데이터를 불러오지 못했어요");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey, showToast]);

  // 빈 대결 대기실 (2026-12-06, 계획서 `2026-12-06-challenge-empty-battle-lobby.md` P0).
  // 지금 할 챌린지(진행·준비·초대)가 없으면 `내 챌린지` 맨 위에 NEXT BATTLE을 세운다.
  // ⚠️ 목록을 한 번이라도 다 읽은 뒤에만 판단한다 — 읽기 전 빈 배열을 "챌린지 없음"으로 읽으면 크루를 헛되이 읽는다
  const showLobby = listLoadedKey >= 0 && needsBattleLobby(challenges);
  const endedCount = challenges.filter((c) => sectionOf(c) === "ended").length;
  useEffect(() => {
    // 크루는 로비가 필요할 때만, 한 번만 읽는다. 실패하면 크루 줄만 숨긴다(빈 배열) — 로비는 그대로 선다
    if (!showLobby || lobbyCrew !== null) return;
    let cancelled = false;
    void getCrewProfiles(userId)
      .then((list) => list.map((p) => ({ id: p.id, nickname: p.nickname, avatar_url: p.avatar_url })))
      .catch(() => [] as LobbyCrewMember[])
      .then((list) => {
        if (!cancelled) setLobbyCrew(list);
      });
    return () => {
      cancelled = true;
    };
  }, [showLobby, lobbyCrew, userId]);

  const challenge = challenges.find((c) => c.id === openId) ?? null;
  // 선택 번호와 상세 정보의 주인이 다르면 화면에 그리지 않는다 — 한 프레임에도
  // 이전 챌린지 정보가 새 제목 아래 보이지 않게 하는 안전장치다.
  const detailsAreCurrent = openId !== null && loadedChallengeId === openId;
  const members = detailsAreCurrent ? loadedMembers : NO_CHALLENGE_MEMBERS;
  const goals = detailsAreCurrent ? loadedGoals : NO_CHALLENGE_GOALS;
  const approvals = detailsAreCurrent ? loadedApprovals : NO_CHALLENGE_APPROVALS;
  const stats = detailsAreCurrent ? loadedStats : null;
  const sessionRows = detailsAreCurrent ? loadedRows : null;
  const participants = detailsAreCurrent ? loadedParticipants : null;
  const plans = detailsAreCurrent ? loadedPlans : NO_PLANS;
  const prevGoals = detailsAreCurrent ? loadedPrevGoals : null;
  const team = detailsAreCurrent && loadedTeam?.challengeId === openId ? loadedTeam : null;

  // ── 상세 ── **openId에 반드시 반응해야 한다** (2026-07-31 사용자 신고:
  // "챌린지를 추가해도 기존 챌린지 멤버가 포함돼 구성된다").
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ch = challenges.find((c) => c.id === openId) ?? null;
      if (!ch) {
        if (!cancelled) {
          setMembers([]);
          setGoals([]);
          setApprovals(new Set());
          setStats(null);
          setRows(null);
          setParticipants(null);
          setPlans(NO_PLANS);
          setPrevGoals(null);
          setTeam(null);
          setLoadedChallengeId(null);
        }
        return;
      }

      // 새 응답을 기다리거나 조회가 실패했을 때 이전 챌린지의 정보가 남지 않게 비운다.
      setMembers([]);
      setGoals([]);
      setApprovals(new Set());
      setStats(null);
      setRows(null);
      setDetailsFailed(false);
      setParticipants(null);
      setPlans(NO_PLANS);
      setPrevGoals(null);
      setTeam(null);
      setLoadedChallengeId(null);

      try {
        // 참여자 명단은 그룹이 아니라 **이 챌린지의 참가자**다.
        // 단체전이면 팀·배정도 같이 읽는다. ⚠️ 실패하면 아래 catch로 간다 — 빈 팀으로
        //    화면을 그려 "0점"을 보여 주지 않는다(설계 §4-3).
        const teamMode = isTeamChallenge(ch);
        const togetherLive = isTogetherChallenge(ch) && (ch.status === "active" || ch.status === "ended");
        const [profiles, chGoals, appr, teams, assignments, donationPeople] = await Promise.all([
          getChallengeParticipantProfiles(ch.id),
          getChallengeGoals(ch.id),
          getChallengeApprovals(ch.id),
          teamMode ? getChallengeTeams(ch.id) : Promise.resolve(null),
          teamMode ? getChallengeTeamAssignments(ch.id) : Promise.resolve(null),
          togetherLive ? getChallengeParticipants(ch.id).catch(() => null) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setMembers(profiles);
        setParticipants(donationPeople);
        setGoals(chGoals);
        setApprovals(appr);
        setTeam(teams && assignments ? { challengeId: ch.id, teams, assignments } : null);

        if (ch.status === "active" || ch.status === "ended") {
          // 행을 한 번 받아 점수(stats)와 결과·경쟁 화면(rows)이 **같은 원천**을 쓴다 (2026-10-07)
          const rows = await getChallengePeriodSessions(ch.id);
          const statsByUser = foldPeriodStats(rows, ch.start_date, ch.end_date, timeZone);
          if (cancelled) return;
          setStats(statsByUser);
          setRows(rows);
          setLoadedChallengeId(ch.id);
          if (ch.status === "ended" || ch.status === "active") {
            // 같은 개인 계획 원천을 진행 중/종료 분석 모두에 사용한다.
            getWorkoutPlans(userId)
              .then((all) => {
                if (cancelled) return;
                setPlans(
                  all
                    .filter((p) => p.planDate >= ch.start_date && p.planDate <= ch.end_date)
                    .map((p) => ({
                      planDate: p.planDate,
                      setCount: p.exercises.reduce((n, e) => n + e.sets.length, 0),
                    })),
                );
              })
              .catch(() => {});
          }
        } else {
          setStats(null);
          setRows(null);
          setPlans(NO_PLANS);
          setLoadedChallengeId(ch.id);
        }

        // 지난 목표 불러오기 재료 — 그룹 기준 조회라 그룹이 있을 때만 채운다.
        if (group && ch.status === "setup") {
          const prev = await getMyPreviousGoals(userId, group.id, ch.id);
          if (cancelled) return;
          setPrevGoals(prev);
        }
      } catch {
        if (cancelled) return;
        setDetailsFailed(true);
        showToast("챌린지 정보를 불러오지 못했어요");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, openId, challenges, group, timeZone, refreshKey, showToast]);

  // ── 목표 동의 대기실 (Issue #38, 0158) ──
  // 단체전 대기실을 열면 서버가 "동의를 받을 수 있는 상태인가"를 판정해 미동의자에게 한 번 요청한다.
  // 이미 대기 중이던 방에도 이렇게 적용된다(일괄 발송 대신). 같은 합의 지문이면 다시 안 간다.
  // 방장이면 미동의자별 "다시 보낼 수 있는 시각"도 읽는다 — 요청 버튼이 서버 쿨다운을 그대로 따른다.
  const consentWatchKey =
    detailsAreCurrent && challenge && challenge.status === "setup" && challenge.myStatus === "joined" && isTeamChallenge(challenge)
      ? `${challenge.id}:${goals.length}:${approvals.size}:${team?.assignments.length ?? 0}`
      : null;
  const consentChallengeId = consentWatchKey ? (challenge?.id ?? null) : null;
  const consentIsHost = Boolean(challenge && challenge.created_by === userId);
  useEffect(() => {
    if (!consentWatchKey || !consentChallengeId) return;
    let cancelled = false;
    (async () => {
      await requestConsentIfReady(consentChallengeId);
      if (!consentIsHost) return;
      try {
        const m = await getConsentReminders(consentChallengeId);
        if (!cancelled) setConsentReminderState({ id: consentChallengeId, map: m });
      } catch {
        /* 버튼이 "보낼 수 있음"으로 보일 뿐 — 서버가 쿨다운을 다시 막는다 */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [consentWatchKey, consentChallengeId, consentIsHost]);
  // 다른 챌린지의 쿨다운이 섞이지 않게 — 지금 연 챌린지 것만 쓴다
  const consentReminders =
    consentChallengeId && consentReminderState?.id === consentChallengeId ? consentReminderState.map : NO_REMINDER_MAP;

  const myGoals = useMemo(() => goals.filter((g) => g.user_id === userId), [goals, userId]);
  const todayKey = dayKey(new Date(), timeZone);

  // `?goal=` — 상세를 열면서 목표 시트를 띄운다. 참가했고, 준비 중이고, **아직
  // 목표가 없을 때만**(목표가 있는 사람에게 시트를 억지로 띄우지 않는다).
  // 한 번 쓰면 주소에서 뗀다 — 새로고침마다 다시 뜨지 않게.
  useEffect(() => {
    if (!goalParam || !openId || !detailsAreCurrent || !challenge) return;
    const eligible =
      challenge.status === "setup" &&
      challenge.myStatus === "joined" &&
      // 함께 모으는 방에는 목표 단계가 없다 (0169)
      !isTogetherChallenge(challenge) &&
      myGoals.length === 0;
    const justJoined = goalParam === "joined";
    goUrl(detailUrl(openId), "replace");
    if (!eligible) return;
    queueMicrotask(() => setGoalSheet({ justJoined }));
  }, [goalParam, openId, detailsAreCurrent, challenge, myGoals.length]);

  // ── 행동 ──────────────────────────────────────────────────────────────

  async function handleSaveGoals(v: {
    goals: GoalDraft[];
    plannedDays: number;
    consented?: boolean;
  }) {
    if (!challenge) return;
    setBusy(true);
    try {
      const saved = await saveMyGoals({
        userId,
        challengeId: challenge.id,
        // 0044: 내 그룹이 아니라 **챌린지의** 그룹이다(goals_insert_own_setup).
        groupId: challenge.group_id,
        goals: v.goals,
        plannedDays: v.plannedDays,
        // 최종 동의까지 마쳤으면 서버가 같은 트랜잭션에서 목표 동의도 남긴다 (2026-11-11 규칙).
        // ⚠️ 단, 전원이 목표를 정했을 때만이다(0158). 예전 화면은 그 전에 "다른 참가자가 목표를
        //    정하면 동의가 이어서 완료돼요"라고 말했지만 **그걸 하는 코드는 없었다** — Issue #38의 원인.
        approve: Boolean(v.consented),
      });
      setGoalSheet(null);
      showToast(
        goalSaveMessage({
          saved,
          consented: Boolean(v.consented),
          teamMode: isTeamChallenge(challenge),
          startLabel: challenge.start_date > todayKey ? formatMonthDay(challenge.start_date) : null,
        }),
      );
      // 저장한 뒤엔 목표 확인 섹션으로 데려간다 — 다음 할 일(남의 목표 확인·동의)이 거기 있다
      if (isTeamChallenge(challenge)) setFocusConsent(true);
      reload();
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** 초대 수락 — 챌린지 참가 상태만 joined로 바꾸며 크루 관계는 만들지 않는다. */
  async function handleAcceptInvite() {
    if (!challenge) return;
    setBusy(true);
    try {
      await acceptChallengeInvite(challenge.id);
      showToast("참가했어요! 🎉");
      if (!isTogetherChallenge(challenge)) setGoalSheet({ justJoined: true });
      reload();
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeclineInvite() {
    if (!challenge) return;
    setBusy(true);
    try {
      await declineChallengeInvite(challenge.id);
      // 거절은 참가 행을 지운다 = 이 챌린지를 더 못 읽는다. 목록에서도 뺀다.
      setChallenges((list) => list.filter((c) => c.id !== challenge.id));
      showToast("초대를 거절했어요");
      backToList();
      reload();
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleStart() {
    if (!challenge) return;
    setBusy(true);
    try {
      await startChallenge(challenge.id);
      showToast("🏁 챌린지 시작! 오늘부터 기록이 반영돼요");
      reload();
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /**
   * 단체전 — 팀·배정만 다시 읽는다.
   *
   * ⚠️ `reload()`를 쓰지 않는 이유: 상세 effect가 새로 읽기 전에 명단·목표를 **비워서**
   *    화면이 통째로 다시 그려지고 맨 위로 튄다(2026-12-04 화면 확인에서 배정 한 번마다
   *    튀었다). 팀 배정·이름·무작위는 팀 표 두 개만 바꾸고 목표·확인은 건드리지 않으므로
   *    (0157 — approvals를 지우지 않는다) 그 두 개만 갈아 끼운다.
   *    읽기에 실패하면 전체 다시 읽기로 물러난다 — 옛 배정을 그대로 두지 않는다.
   */
  async function refreshTeam(challengeId: string) {
    try {
      const [teams, assignments] = await Promise.all([
        getChallengeTeams(challengeId),
        getChallengeTeamAssignments(challengeId),
      ]);
      setTeam({ challengeId, teams, assignments });
    } catch {
      reload();
    }
  }

  /** 단체전 — 방장이 한 명을 팀에 넣거나 뺀다 (서버가 방장·setup·정원을 검사한다) */
  async function handleAssignTeam(targetUserId: string, teamId: string | null) {
    if (!challenge || busy) return;
    setBusy(true);
    try {
      await assignChallengeTeam(challenge.id, targetUserId, teamId);
      await refreshTeam(challenge.id);
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleRandomizeTeams() {
    if (!challenge || busy) return;
    if (!window.confirm("지금 참가한 사람을 무작위로 두 팀에 나눌까요? 지금 배정은 바뀌어요.")) return;
    setBusy(true);
    try {
      await randomizeChallengeTeams(challenge.id);
      showToast("팀을 무작위로 나눴어요");
      await refreshTeam(challenge.id);
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleRenameTeam(teamId: string, name: string) {
    if (!challenge || busy) return;
    setBusy(true);
    try {
      await renameChallengeTeam(teamId, name);
      await refreshTeam(challenge.id);
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove(currentlyApproved: boolean) {
    if (!challenge) return;
    setBusy(true);
    try {
      if (currentlyApproved) {
        await unapproveChallengeGoals(challenge.id);
        showToast("동의를 취소했어요");
      } else {
        await approveChallengeGoals(challenge.id);
        showToast("목표에 동의했어요 ✓");
      }
      reload();
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** 방장의 동의 요청 (0158) — `target`이 null이면 미동의자 전원 */
  async function handleRemindConsent(target: string | null) {
    if (!challenge || busy) return;
    setBusy(true);
    try {
      const r = await remindChallengeConsent(challenge.id, target);
      showToast(remindResultMessage(r));
    } catch (e) {
      const raw = String(e instanceof Error ? e.message : (e as { message?: string })?.message ?? e);
      showToast(consentErrorMessage(raw) ?? errorMessage(e));
    } finally {
      // 성공이든 쿨다운이든 서버가 기억하는 "다시 보낼 수 있는 시각"을 다시 읽는다
      const cid = challenge.id;
      getConsentReminders(cid)
        .then((m) => setConsentReminderState({ id: cid, map: m }))
        .catch(() => {});
      setBusy(false);
    }
  }

  /**
   * setup 단계에서 나가기 (0085). ⚠️ 참가 버튼만 있고 나갈 문이 없으면 안 된다 —
   * 공개 모집은 "발견 → 참여하기"라 잘못 누르는 일이 필연이다.
   * 방장은 여기 안 온다(서버 `host_cannot_leave`) — 방장에게는 ⋯의 취소가 있다.
   */
  async function handleLeave() {
    if (!challenge || busy) return;
    const ask = isTogetherChallenge(challenge)
      ? "이 챌린지에서 나갈까요?"
      : "이 챌린지에서 나갈까요? 세운 목표도 지워져요.";
    if (!window.confirm(ask)) return;
    setBusy(true);
    try {
      await leaveSetupChallenge(challenge.id);
      showToast("챌린지에서 나왔어요");
      setChallenges((list) => list.filter((c) => c.id !== challenge.id));
      backToList();
      reload();
    } catch {
      showToast("나가지 못했어요");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (!challenge) return;
    if (!window.confirm("챌린지를 취소할까요? 되돌릴 수 없어요.")) return;
    setBusy(true);
    try {
      await cancelChallenge(challenge.id);
      setChallenges((list) => list.filter((c) => c.id !== challenge.id));
      showToast("챌린지를 취소했어요");
      // 목표 설정 시트에서도 부른다 (2026-10-07) — 취소한 방의 시트가 떠 있으면 안 된다
      setGoalSheet(null);
      setManageOpen(false);
      backToList();
      reload();
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalize() {
    if (!challenge) return;
    setBusy(true);
    try {
      await finalizeChallenge(challenge.id);
      showToast("🏆 결과가 발표됐어요!");
      reload();
    } catch (e) {
      showToast(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleShare() {
    if (!challenge) return;
    const r = await shareChallengeInvite({
      challengeId: challenge.id,
      challengeName: challenge.name,
      inviteCode: challenge.invite_code ?? null,
      userId,
    });
    setShare(r);
    if (r.url) showToast(inviteShareMessage(r.outcome));
  }

  if (loading) {
    return <p className="pt-10 text-center text-sm text-muted">불러오는 중…</p>;
  }

  // 2026-12-06: 늘 `내 챌린지`부터. 예전엔 챌린지가 0개면 `둘러보기`부터 열었는데(빈 목록 대신),
  // 이제 0개면 빈 대결 대기실(NEXT BATTLE)이 서고, 모집 중인 챌린지가 있으면 그 카드가 둘러보기로 이어 준다.
  // 모집이 0개일 때 `둘러보기`부터 열면 빈 목록만 보이는 막다른 길이었다.
  const activeTab = tab ?? "mine";
  const createButton = (
    <button
      type="button"
      onClick={() => setCreateOpen(true)}
      className="flex h-11 items-center gap-1 rounded-card bg-accent px-5 text-[14px] font-extrabold text-accent-ink"
    >
      <Icon name="plus" size={16} strokeWidth={2.4} />
      챌린지 만들기
    </button>
  );

  return (
    <>
      {openId ? (
        !challenge && listLoadedKey !== refreshKey ? (
          <p className="pt-10 text-center text-sm text-muted">불러오는 중…</p>
        ) : challenge ? (
          <ChallengeDetail
            key={`${challenge.id}:${rankingParam === "overall" ? "overall" : "detail"}`}
            openOverallRanking={rankingParam === "overall"}
            landing={tabParam === "feed" ? { sessionId: workoutParam } : null}
            onLandingLeft={() => goUrl(detailUrl(challenge.id), "replace")}
            challenge={challenge}
            userId={userId}
            todayKey={todayKey}
            detailsAreCurrent={detailsAreCurrent}
            members={members}
            goals={goals}
            approvals={approvals}
            stats={stats}
            sessionRows={sessionRows}
            plans={plans}
            timeZone={timeZone}
            completedAts={completedAts}
            busy={busy}
            share={share}
            onBack={backToList}
            onOpenGoals={() => setGoalSheet({ justJoined: false })}
            onAcceptInvite={() => void handleAcceptInvite()}
            onDeclineInvite={() => void handleDeclineInvite()}
            onStart={() => void handleStart()}
            onApprove={(approved) => void handleApprove(approved)}
            consentReminders={consentReminders}
            onRemindConsent={(target) => void handleRemindConsent(target)}
            focusConsent={focusConsent}
            onConsentFocused={() => setFocusConsent(false)}
            onLeave={() => void handleLeave()}
            onCancelChallenge={() => void handleCancel()}
            onFinalize={() => void handleFinalize()}
            onShare={() => void handleShare()}
            onOpenManage={() => setManageOpen(true)}
            onProfile={setProfileTarget}
            onDiscover={() => {
              // 목록으로 돌아가며 둘러보기 탭을 연다 — 모집 중 챌린지에 바로 참여
              setTab("discover");
              backToList();
            }}
            onGoalRaised={reload}
            participants={participants}
            detailsFailed={detailsFailed}
            onRefresh={reload}
            team={team}
            onAssignTeam={(uid, tid) => void handleAssignTeam(uid, tid)}
            onRandomizeTeams={() => void handleRandomizeTeams()}
            onRenameTeam={(tid, name) => void handleRenameTeam(tid, name)}
          />
        ) : (
          <div className="flex flex-col items-center gap-3 pt-16 text-center">
            <p className="text-sm font-bold">챌린지를 찾을 수 없어요</p>
            <p className="text-xs text-muted">
              취소됐거나 참가하지 않은 챌린지예요.
            </p>
            <button
              type="button"
              onClick={backToList}
              className="h-10 rounded-card-sm border border-line bg-surface px-4 text-[13px] font-bold"
            >
              챌린지 목록으로
            </button>
          </div>
        )
      ) : (
        <div className="flex flex-col gap-3 pb-10">
          {/* 시안 머리 (2026-10-05 Performance Social): 로고 · `챌린지` · 한 줄 소개 · `+ 만들기`.
              ⚠️ 만들기는 **언제나** 보인다 — 챌린지가 있든 없든 (0044 이후 개수 제한 없음).
              시안처럼 라임 **테두리** 버튼이다 — 채움은 카드의 `오늘 운동하기` 몫이다. */}
          <header className="pt-1 pb-0.5">
            <Image
              src="/gnd/brand/logo.png"
              alt="GND"
              width={240}
              height={80}
              unoptimized
              className="h-[26px] w-auto"
            />
            <div className="mt-2 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-[28px] font-black tracking-tight">챌린지</h1>
                <p className="mt-0.5 text-[13px] text-muted">
                  함께하는 운동이 더 멀리 가게 만듭니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="tap-44 flex h-10 flex-none items-center gap-1 rounded-full border border-accent/70 bg-shade/30 px-4 text-[13.5px] font-extrabold text-accent"
              >
                <Icon name="plus" size={16} strokeWidth={2.4} />
                만들기
              </button>
            </div>
          </header>

          {/* 시안의 밑줄 탭. 탭은 그대로 둘이다(둘러보기·내 챌린지) — 시안의 `추천·완료`는
              새 분류라 만들지 않는다. 완료는 `내 챌린지`의 `종료` 칸에 있다. */}
          <div
            role="tablist"
            aria-label="챌린지 보기"
            className="grid grid-cols-2 border-b border-line"
          >
            {(
              [
                ["discover", "둘러보기"],
                ["mine", "내 챌린지"],
              ] as const
            ).map(([key, label]) => {
              const on = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(key)}
                  className={`relative h-11 text-[14.5px] font-extrabold ${
                    on
                      ? "text-text after:absolute after:inset-x-6 after:-bottom-px after:h-[3px] after:rounded-full after:bg-accent-fill after:content-['']"
                      : "text-muted"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {activeTab === "discover" ? (
            <DiscoverableChallengeList
              variant="compact"
              items={discoverItems}
              setItems={setDiscoverItems}
              onOpen={(id, joined) => {
                reload();
                openDetail(id, joined === "now" ? "joined" : undefined);
              }}
              emptyAction={createButton}
            />
          ) : (
            <div className="flex flex-col gap-4">
              {showLobby && (
                // 챌린지 0개일 때의 옛 빈 카드("아직 참여한 챌린지가 없어요")를 대신한다
                <BattleLobbyCard
                  userId={userId}
                  myNickname={myFace?.nickname ?? "나"}
                  myAvatarUrl={myFace?.avatar_url ?? null}
                  crew={lobbyCrew}
                  discoverCount={discoverItems.length}
                  endedCount={endedCount}
                  onInvite={(picked) => {
                    setCreateAudience("friends");
                    setCreateInvitees(picked.map((p) => ({ id: p.id, nickname: p.nickname })));
                    setCreateOpen(true);
                  }}
                  onDiscover={() => setTab("discover")}
                />
              )}
              {challenges.length > 0 && (
                <MyChallengeList
                  challenges={challenges}
                  goalChallengeIds={goalChallengeIds}
                  todayKey={todayKey}
                  live={liveByChallenge}
                  onOpen={(id) => openDetail(id)}
                  onSetGoal={(id) => openDetail(id, "1")}
                />
              )}
            </div>
          )}
        </div>
      )}

      {goalSheet && challenge && (
        <GoalSetupFlow
          key={challenge.id}
          userId={userId}
          challengeName={challenge.name}
          startDate={challenge.start_date}
          endDate={challenge.end_date}
          todayKey={todayKey}
          photoRequired={challenge.photo_required}
          myGoals={myGoals}
          prevGoals={prevGoals}
          justJoined={goalSheet.justJoined}
          requireConsent={challenge.status === "setup"}
          scoringVersion={challenge.scoring_version}
          singleGoalOk={isTogetherChallenge(challenge)}
          minDetailGoals={
            // 함께 모으는 방(공동 목표·기부)은 겨루지 않으니 목표 1개로도 참가한다 (사용자 결정 2026-12-23)
            challenge.scoring_version === 2 &&
            challenge.status === "setup" &&
            !isTogetherChallenge(challenge)
              ? 2
              : 0
          }
          busy={busy}
          onSubmit={(v) => void handleSaveGoals(v)}
          onClose={() => setGoalSheet(null)}
          onCancelChallenge={
            challenge.created_by === userId &&
            (challenge.status === "setup" || challenge.status === "active")
              ? () => void handleCancel()
              : undefined
          }
        />
      )}

      {createOpen && (
        <CreateChallengeFlow
          userId={userId}
          todayKey={todayKey}
          initialAudience={createAudience}
          invitees={createInvitees}
          onCreated={() => {
            // ⚠️ 여기서 reload()해도 초대가 닫히지 않는다 — 시작일이 최소 내일이라
            //    autostart가 이 방을 건드리지 않는다(`challengePeriodFor`).
            reload();
          }}
          onClose={(createdId) => {
            setCreateOpen(false);
            setCreateAudience(undefined);
            setCreateInvitees([]);
            if (createdId) openDetail(createdId);
          }}
          onSetGoal={(id) => {
            setCreateOpen(false);
            setCreateAudience(undefined);
            setCreateInvitees([]);
            openDetail(id, "1");
          }}
        />
      )}

      {manageOpen && challenge && (
        <ChallengeManageSheet
          challenge={challenge}
          busy={busy}
          onChanged={reload}
          onCancelChallenge={() => void handleCancel()}
          onClose={() => {
            setManageOpen(false);
            reload();
          }}
        />
      )}

      {profileTarget && (
        <MemberProfileSheet
          userId={profileTarget.id}
          nickname={profileTarget.nickname}
          avatarUrl={profileTarget.avatar_url}
          viewerId={userId}
          source="challenge"
          onClose={() => setProfileTarget(null)}
        />
      )}

      {toast && (
        <div
          className="fixed inset-x-8 z-[60] rounded-card border border-line bg-surface px-4 py-3 text-center text-sm font-bold shadow-card"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 90px)" }}
        >
          {toast}
        </div>
      )}
    </>
  );
}
