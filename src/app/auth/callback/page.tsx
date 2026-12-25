"use client";

import { useEffect, useRef, useState } from "react";
import { ScreenError } from "@/components/screen-error";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getMyProfile } from "@/lib/crew";
import { pendingChallengeInvitePath } from "@/lib/challenge";
import { consumeCreatorReturn } from "@/lib/domain/creator-return";
import { APP_LANDING_PATH } from "@/lib/domain/landing";
import {
  identityError,
  linkFailureCode,
  signInWithProvider,
  takeAuthIntent,
  takeAuthProvider,
} from "@/lib/identity";

/**
 * 카카오·구글에서 돌아오는 착지점 (설계 §5.4).
 *
 * ⚠️ `(tabs)` 밖에 둔다. 안에 두면 `OnboardingGate`가 돌면서 **방금 신원을 붙인
 * 사람을 온보딩으로 밀어낸다** — `/login`·`/account`를 밖에 둔 것과 같은 이유다.
 *
 * 갈라 보내는 기준은 **프로필 유무 + 무엇을 하러 갔었나**다. 쿼리스트링에
 * 싣지 않는다 — 주소창·기록에 남고, 사용자가 링크를 저장하면 엉뚱한 곳으로 간다.
 * 대신 떠나기 직전에 `identity.ts`가 의도를 보관한다(`takeAuthIntent`).
 *   · 프로필 없음 = 온보딩 도중에 붙였다 → `/onboarding`으로 돌려보내 닉네임을 마저 받는다
 *   · 프로필 있음 + 로그인(signin) = 로그아웃했다 돌아왔다 → **`/home`**
 *   · 프로필 있음 + 연결(link) = 기존 사용자가 계정을 지켰다 → `/account`에서 결과를 보여준다
 */
export default function AuthCallbackPage() {
  const [error, setError] = useState<string | null>(null);
  /**
   * 오류 화면의 탈출구 — **프로필 유무로 갈린다** (2026-08-09).
   *
   * ⚠️⚠️ 옛 코드는 `/account` 한 곳이었다. 그러면 **초대 링크로 처음 온 사람**이
   * 구글에서 `identity_already_exists`를 맞았을 때 갈 곳이 계정 화면뿐인데,
   * 그 사람은 프로필이 없다 — `/account`는 `(tabs)` 밖이라 `OnboardingGate`가
   * 없어서 온보딩으로 안 보내주고, 신원이 0개라 로그아웃 버튼도 안 그려진다
   * (`account/page.tsx:83`의 fail-closed). **나갈 문이 없는 화면에 앉는다.**
   * 온보딩에서 고친 D2와 같은 함정이 바로 옆 파일에 남아 있었다.
   */
  const [exitHref, setExitHref] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    /**
     * ⚠️ **여기서 딱 한 번 꺼낸다.** `destination()` 안에서 꺼내면 오류 경로가
     * 이걸 두 번 부르는데(탈출구 계산 + 이동), 두 번째는 이미 비어 있어서
     * 화면의 "돌아가기" 링크와 실제 착지점이 **서로 다른 곳**을 가리킨다.
     */
    const intent = takeAuthIntent();
    const provider = takeAuthProvider();

    async function run() {
      // useSearchParams를 쓰지 않는다 — Suspense 경계를 요구해서 이 화면 하나
      // 때문에 빌드가 깨진다. 착지 직후 한 번만 읽으면 되는 값이다.
      const params = new URLSearchParams(window.location.search);

      // ⚠️⚠️ **`error`가 오면 전부 "취소"로 뭉개지 마라.** 2026-08-08에 그렇게 했다가
      //    실제로 이런 응답을 조용히 삼켰다(개발 서버 로그에서 발견):
      //
      //      ?error=server_error&error_code=identity_already_exists
      //       &error_description=Identity+is+already+linked+to+another+user
      //
      //    사용자는 계정을 지키려고 눌렀는데 **아무 말 없이** 제자리로 돌아왔다.
      //    그러면 지켜진 줄 알고 브라우저를 지운다 — 그 순간 기록이 사라진다.
      //
      //    취소는 `access_denied`다. 그것만 조용히 보내고 나머지는 이유를 말한다.
      const err = params.get("error");
      if (err) {
        const code = params.get("error_code") ?? err;
        const cancelled = /access_denied/i.test(code);
        if (cancelled) {
          await leave();
          return;
        }
        const failure = new Error(params.get("error_description") ?? code);
        /*
          이미 회원인 사람이 다른 브라우저(카톡 안 화면 → 사파리·크롬)에서 「카카오로 시작하기」를 눌렀다
          (2026-12-25). 카톡에서 가입하고 앱을 깔러 나온 사람은 **전부** 여기를 지난다. 오류를 보여주고
          가입 화면으로 돌려보내면 같은 버튼을 또 누르고 같은 오류를 본다 — 같은 버튼으로 **로그인을
          이어 준다.**

          ⚠️ 프로필이 **없다고 확인됐을 때만**이다. 프로필이 있으면 이 브라우저에 지킬 기록이 있는
             것이라, 말없이 다른 계정으로 갈아타면 기록이 사라진 것처럼 보인다. 조회 실패(null)도 같다.
        */
        if (linkFailureCode(failure) === "identity_already_exists" && (await hasProfile()) === false) {
          if (provider) {
            try {
              await signInWithProvider(provider);
              return; // 브라우저가 카카오·구글로 떠난다. 돌아오면 signin으로 이 화면을 다시 지난다
            } catch {
              // 못 떠났다 — 아래 로그인 화면 안내로
            }
          }
          setError("이미 가입한 계정이에요. 로그인하면 바로 이어서 할 수 있어요.");
          setExitHref("/login");
          return;
        }
        setError(identityError(failure));
        // 문구를 먼저 띄우고 탈출구를 이어서 정한다 — 조회를 기다리느라
        // 사용자가 빈 화면을 보지 않게.
        setExitHref(await destination());
        return;
      }

      const supabase = getSupabaseBrowserClient();
      const code = params.get("code");

      // @supabase/ssr의 createBrowserClient는 detectSessionInUrl이 켜져 있어
      // `?code=`를 **스스로 교환한다.** 그래서 무조건 교환하면 "이미 쓴 코드"로
      // 실패한다. 세션이 아직 없을 때만 우리가 교환한다.
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session && code) {
        const { error: exchangeError } =
          await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          setError(
            "연결을 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.",
          );
          setExitHref(await destination());
          return;
        }
      }

      /*
        ⚠️⚠️ **토큰을 반드시 새로 받는다** (0094, 2026-08-31).

        GND는 익명 계정에 카카오·구글을 붙여 **그 자리에서** 승격시킨다.
        그런데 JWT는 발급 시점에 굳는다 — 실측(`scripts/anon-upgrade-jwt-check.mjs`):
          승격 직후 서버는 이미 is_anonymous=false인데
          **갱신하지 않은 옛 토큰은 여전히 true를 들고 있다.**

        0094가 그 클레임으로 익명을 막으므로, 토큰이 옛것이면 **방금 정식 가입한
        사람이 크루 요청·챌린지 생성에서 거부당한다.** 가장 나쁜 순간에 나는 고장이다.

        위 `if (!session && code)`는 supabase-js가 이미 코드를 교환했을 때 건너뛴다.
        그 경로에서도 토큰이 확실히 새것이 되도록 여기서 한 번 더 갱신한다.
        실패해도 진행한다 — 자동 갱신이 한 시간 안에 따라잡고, 여기서 막으면
        사용자가 콜백 화면에 갇힌다.
      */
      try {
        await supabase.auth.refreshSession();
      } catch {
        // 갱신 실패는 치명적이지 않다. 위 주석 참조.
      }

      await leave();
    }

    /** 프로필이 있는가. **못 물어봤으면 `null`** — "모른다"를 "없다"로 보지 않는다 */
    async function hasProfile(): Promise<boolean | null> {
      try {
        const {
          data: { user },
        } = await getSupabaseBrowserClient().auth.getUser();
        return user ? (await getMyProfile(user.id)) !== null : false;
      } catch {
        return null;
      }
    }

    /**
     * 프로필 유무로 갈 곳을 정한다. 조회가 실패해도 갇히지 않게 온보딩으로 보낸다.
     *
     * ⚠️ 성공한 이동(`leave`)과 실패했을 때의 탈출구(`exitHref`)가 **같은 함수**를
     * 쓴다. 갈라 두면 한쪽만 고쳐져 어긋난다 — 실제로 그래서 오류 화면이
     * `/account` 한 곳에 굳어 있었다.
     */
    async function destination(): Promise<string> {
      // 일시적인 조회 실패(null)도 온보딩이다. 온보딩은 프로필이 있으면 알아서
      // 넘어가므로 여기서 잘못 보내도 사용자가 갇히지 않는다. 반대로 `/account`로
      // 잘못 보내면 프로필 없는 사람이 나갈 문 없는 화면에 앉는다.
      if (!(await hasProfile())) return "/onboarding";

      // ⚠️ 프로필이 있어도 **챌린지 초대가 기다리고 있으면 그쪽이 먼저다**
      //    (2026-08-08). 초대 링크를 탭한 사람을 `/account`로 보내면, 계정
      //    화면에서 "내가 왜 여기 있지"가 되고 초대는 조용히 사라진다.
      //    `/challenge`가 보관된 코드로 참가까지 마무리한다.
      const pendingChallenge = pendingChallengeInvitePath();
      if (pendingChallenge) return pendingChallenge;

      // Creator Studio 링크에서 로그인하러 왔다면 그 화면으로(2026-10-24, `/login`이 맡겨 둔 값).
      // 방장이 아니면 그 페이지가 서버에서 다시 404를 낸다.
      const creatorReturn = consumeCreatorReturn();
      if (creatorReturn) return creatorReturn;

      // ⚠️ 로그아웃했다가 `/login`으로 다시 들어온 사람을 `/account`(설정)에
      //    떨어뜨리지 마라 — 사용자 지적 2026-08-10. 그 사람이 하려던 일은
      //    "돌아오기"지 "설정 보기"가 아니다.
      // ⚠️ 의도를 모를 때(저장소가 막혔거나 주소를 직접 친 경우)는 `/account`에
      //    남긴다. 연결하러 간 사람을 홈으로 보내면 **연결됐다는 말을 어디서도
      //    못 본다** — 그 침묵이 2026-08-08 사고의 원인이었다(위 주석).
      return intent === "signin" ? APP_LANDING_PATH : "/account";
    }

    async function leave() {
      // ⚠️ router.replace가 아니라 **전체 페이지 로드**다. `AuthProvider`가 루트
      // 레이아웃에 있어 클라이언트 이동으로는 세션을 다시 읽지 않고, **연결 전의
      // userId를 그대로 들고** 조회한다(`/login`이 같은 이유로 이렇게 한다).
      window.location.assign(await destination());
    }

    void run();
  }, []);

  // ⚠️ 오류만 띄우고 끝내면 사용자가 이 화면에 갇힌다. `ScreenError`가 나갈 문을
  //    같이 그린다. **문의 행선지가 사람마다 다르다** — 프로필이 없는 신규
  //    가입자를 `/account`로 보내면 나갈 문이 또 없다(위 exitHref 주석).
  if (error) {
    return (
      <ScreenError
        icon="🔐"
        message={error}
        exitHref={exitHref}
        // ⚠️⚠️ 문구가 행선지를 **따라와야** 한다. 여기에 주소를 손으로 적으면
        //    랜딩을 바꿀 때 조용히 거짓말이 된다 — 2026-08-19에 실제로 그럴 뻔했다.
        //    랜딩을 `/home` → `/record`로 옮기자 이 비교가 어긋나면서 "계정 화면으로
        //    돌아가기"로 떨어졌다. **lint도 typecheck도 못 잡는다.**
        //    그래서 상수와 비교하고, 문구도 화면 이름 대신 **앱 이름**으로 적는다.
        exitLabel={
          exitHref === "/onboarding"
            ? "가입 화면으로 돌아가기"
            : exitHref === "/login"
              ? "로그인하기"
              : exitHref === APP_LANDING_PATH
                ? "개노답 챌린지로 돌아가기"
                : "계정 화면으로 돌아가기"
        }
      />
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="text-4xl">🔐</div>
      <p className="text-sm text-muted">계정을 연결하는 중…</p>
    </main>
  );
}
