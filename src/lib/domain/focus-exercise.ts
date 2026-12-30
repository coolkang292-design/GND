/**
 * 큰 팝업이 지금 보여줄 **한 종목** 고르기 (2026-08-04, 설계 ②).
 *
 * 팝업은 전체 목록이 아니라 지금 하는 종목 하나만 보여준다 — 그게 "집중"이다.
 *
 * ⚠️ 현재 종목은 **상태로 들고 간다.** "미완료 첫 세트가 있는 종목"으로 매번
 * 파생하면, 사용자가 뒤 종목으로 옮겨 기록하는 순간 앞 종목에 미완료가 남아
 * 있어 화면이 앞으로 튕겨 돌아간다. 이 파일은 그 상태를 옮길 때의 규칙만 갖는다.
 */
export type FocusExercise = {
  name: string;
  sets: { done: boolean }[];
};

/** 종목을 지우거나 불러와 개수가 바뀌어도 인덱스가 범위를 벗어나지 않게 */
export function clampFocusIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(Math.max(0, index), total - 1);
}

function hasPending(exercise: FocusExercise | undefined): boolean {
  return Boolean(exercise?.sets.some((set) => !set.done));
}

/**
 * 세트를 완료한 뒤 어느 종목을 보여줄지.
 *
 * 현재 종목에 남은 세트가 있으면 머문다. 다 끝냈으면 **뒤에서 먼저** 찾고,
 * 뒤가 없으면 앞으로 돌아간다 — 순서를 건너뛰며 한 사람의 남은 종목을 놓치지
 * 않기 위해서다. 전부 끝났으면 그 자리에 머문다(임의로 튀지 않는다).
 */
export function advanceFocusAfterComplete(
  exercises: FocusExercise[],
  currentIndex: number,
): number {
  if (exercises.length === 0) return 0;

  const current = clampFocusIndex(currentIndex, exercises.length);
  if (hasPending(exercises[current])) return current;

  for (let i = current + 1; i < exercises.length; i++) {
    if (hasPending(exercises[i])) return i;
  }
  for (let i = 0; i < current; i++) {
    if (hasPending(exercises[i])) return i;
  }
  return current;
}

// ── 세트 단위 초점 (2026-08-04, 사용자 목업) ──────────────────────
//
// 목업은 `현재 세트 1 / 5`처럼 세트 하나를 보여준다. 종목만이 아니라 세트까지
// 가리켜야 하므로 좌표가 둘이다.

export type SetFocus = { exerciseIndex: number; setIndex: number };

const ORIGIN: SetFocus = { exerciseIndex: 0, setIndex: 0 };

/** 종목·세트를 지워 좌표가 범위를 벗어나도 화면이 깨지지 않게 당긴다 */
export function clampSetFocus(
  exercises: FocusExercise[],
  focus: SetFocus,
): SetFocus {
  if (exercises.length === 0) return ORIGIN;

  const exerciseIndex = clampFocusIndex(focus.exerciseIndex, exercises.length);
  const sets = exercises[exerciseIndex].sets.length;
  return {
    exerciseIndex,
    setIndex: sets === 0 ? 0 : clampFocusIndex(focus.setIndex, sets),
  };
}

/**
 * 세트를 완료한 뒤 어느 세트를 보여줄지.
 *
 * 지금 위치 **뒤에서 먼저** 찾고, 뒤가 없으면 앞으로 돌아간다. 순서대로
 * 진행하는 중이므로 건너뛴 앞 세트보다 다음 세트가 먼저다. 전부 끝났으면
 * 그 자리에 머문다 — 임의로 튀면 방금 한 기록을 놓친다.
 */
export function advanceSetFocus(
  exercises: FocusExercise[],
  focus: SetFocus,
): SetFocus {
  if (exercises.length === 0) return ORIGIN;

  const current = clampSetFocus(exercises, focus);

  // 1) 같은 종목의 뒤쪽 세트
  const sets = exercises[current.exerciseIndex].sets;
  for (let i = current.setIndex + 1; i < sets.length; i++) {
    if (!sets[i].done) return { exerciseIndex: current.exerciseIndex, setIndex: i };
  }

  // 2) 뒤 종목 → 앞 종목 순으로 첫 미완료 세트
  const order = [
    ...exercises.keys(),
  ].filter((i) => i !== current.exerciseIndex);
  const after = order.filter((i) => i > current.exerciseIndex);
  const before = order.filter((i) => i < current.exerciseIndex);
  for (const exerciseIndex of [...after, ...before]) {
    const index = exercises[exerciseIndex].sets.findIndex((set) => !set.done);
    if (index !== -1) return { exerciseIndex, setIndex: index };
  }

  // 3) 같은 종목의 앞쪽 세트 (건너뛰고 진행한 경우)
  for (let i = 0; i < current.setIndex; i++) {
    if (!sets[i].done) return { exerciseIndex: current.exerciseIndex, setIndex: i };
  }

  return current;
}

/**
 * 운동 중에 `exerciseIndex` 종목에 세트를 **더하기 직전**의 목록으로, 더한 뒤 초점을 정한다
 * (2026-11-22, 오뎅끼데스까님 11/21 기록).
 *
 * 문제: 랫풀다운(1세트)을 끝내면 초점은 뒤 종목(DY 로우 머신)으로 넘어간다. 그 뒤 랫풀다운에
 * 세트를 더해도 초점이 DY에 남아, 휴식 화면은 "다음 운동: 랫풀다운"(`nextUpSet` = 목록 순서의
 * 첫 미완료)이라고 하면서 휴식이 끝나면 **DY가 떴고**, 랫풀다운을 하고 `이 세트 완료`를 누르면
 * DY가 완료 처리됐다. 같은 "다음"을 두 규칙이 다르게 말한 것이다.
 *
 * 규칙: 이미 **지나온** 종목에 더했으면 그 새 세트로 간다 — 더했다는 것은 그것을 하겠다는 뜻이다.
 * 끝내면 `advanceSetFocus`가 원래 하려던 뒤 종목으로 이어 준다. 지금 종목의 마지막 세트를 끝낸
 * 자리에서 더했을 때도 새 세트로 간다. 뒤 종목에 더했거나 지금 세트가 진행 중이면 건드리지 않는다.
 */
export function focusAfterAddSet(
  exercisesBefore: FocusExercise[],
  focus: SetFocus,
  exerciseIndex: number,
): SetFocus {
  const target = exercisesBefore[exerciseIndex];
  if (!target) return focus;
  const newSetIndex = target.sets.length; // 더하면 맨 뒤에 붙는다
  const current = clampSetFocus(exercisesBefore, focus);

  if (exerciseIndex < current.exerciseIndex) {
    return { exerciseIndex, setIndex: newSetIndex };
  }
  if (exerciseIndex === current.exerciseIndex) {
    const focusedSet = exercisesBefore[current.exerciseIndex]?.sets[current.setIndex];
    if (focusedSet?.done) return { exerciseIndex, setIndex: newSetIndex };
  }
  return focus;
}

/**
 * **목록이 바뀐 뒤** 초점을 성한 자리로 데려온다 (2026-08-09, 사용자 신고
 * "A 계정에서 운동완료 버튼이 안눌림").
 *
 * `advanceSetFocus`와 다르다. 저건 "방금 이 세트를 끝냈다"는 전제라 **지금
 * 좌표 다음**부터 찾는다. 종목을 건너뛰거나 바꿔서 배열이 줄어든 경우엔 전제가
 * 다르다 — 같은 인덱스가 **다른 종목**을 가리키게 되고, 그 자리가 이미 완료된
 * 세트일 수 있다.
 *
 * 그러면 이런 일이 벌어졌다:
 * - `onCompleteSet`이 `focusedSet.done`에서 그냥 return → **`✓ 운동 완료`가
 *   눌러도 아무 일이 없다**
 * - `canReplaceExercise`가 false → `⇄ 운동 바꾸기`가 사라진다
 * - `isLastPendingSet`가 false → 마지막 세트 안내도 안 뜬다
 *
 * 규칙: **지금 자리가 미완료면 그대로 둔다**(임의로 튀지 않는다). 완료된
 * 자리면 다음 미완료로 옮긴다. 아무 데도 미완료가 없으면 그대로 둔다 —
 * 그때는 완료 화면이 뜰 차례다.
 */
export function ensurePendingFocus(
  exercises: FocusExercise[],
  focus: SetFocus,
): SetFocus {
  if (exercises.length === 0) return ORIGIN;

  const current = clampSetFocus(exercises, focus);
  const set = exercises[current.exerciseIndex]?.sets[current.setIndex];
  // ⚠️ 미완료면 **그대로 둔다.** `advanceSetFocus`를 무조건 부르면 지금 자리를
  //    건너뛰고 다음 세트로 가 버린다(저건 setIndex + 1부터 찾는다).
  if (set && !set.done) return current;
  return advanceSetFocus(exercises, current);
}

// ── 목록이 바뀔 때 초점 (2026-12-30) ─────────────────────────────
//
// 초점은 순번(`종목 번호:세트 번호`)이라, 목록이 바뀌면 같은 번호가 **다른 종목**을 가리킨다.
// 순서를 바꾸면 끝낸 종목이 떠서 `이 세트 완료`가 안 눌리거나 1세트를 건너뛰었다.
// 그래서 목록을 바꾸는 모든 경로는 아래 함수로 **key를 따라** 초점을 옮긴다.

export type KeyedFocusExercise = {
  key: string;
  sets: readonly { key: string; done: boolean }[];
};

/** 도메인 함수들이 `name`을 요구하지만 판정에는 안 쓴다 */
function asFocus(exercises: readonly KeyedFocusExercise[]): FocusExercise[] {
  return exercises.map((ex) => ({ name: ex.key, sets: [...ex.sets] }));
}

/**
 * 목록이 `before` → `after`로 바뀐 뒤에도 **보던 세트를 계속 본다.**
 *
 * 보던 종목이 없어졌으면(빼기·바꾸기) 그 자리에 들어온 종목의 첫 세트부터 본다.
 * 옛 세트 번호를 그대로 들고 가면 새 종목의 1세트를 건너뛴다.
 */
export function followFocus(
  before: readonly KeyedFocusExercise[],
  after: readonly KeyedFocusExercise[],
  focus: SetFocus,
): SetFocus {
  const current = clampSetFocus(asFocus(before), focus);
  const exercise = before[current.exerciseIndex];
  const nextIndex = exercise
    ? after.findIndex((ex) => ex.key === exercise.key)
    : -1;
  if (nextIndex === -1) {
    return ensurePendingFocus(asFocus(after), {
      exerciseIndex: current.exerciseIndex,
      setIndex: 0,
    });
  }
  const setKey = exercise.sets[current.setIndex]?.key;
  const setIndex = after[nextIndex].sets.findIndex((set) => set.key === setKey);
  return ensurePendingFocus(asFocus(after), {
    exerciseIndex: nextIndex,
    setIndex: setIndex === -1 ? current.setIndex : setIndex,
  });
}

/**
 * 순서 이동을 **마쳤을 때** 어디를 볼지.
 *
 * - 시간을 재는 중이면 그대로 — 재던 운동이 화면에서 사라지면 안 된다
 * - 세트를 하던 종목이고 그 종목을 직접 옮기지 않았으면 그대로
 * - 아직 시작 안 한 종목이거나 지금 종목을 직접 옮겼으면 새 순서의 첫 미완료 세트.
 *   "기구가 차서 뒤로 미룬다"가 순서 이동의 이유라, 미룬 종목을 계속 보여주면 안 된다
 */
export function focusAfterReorder(
  exercises: readonly KeyedFocusExercise[],
  focus: SetFocus,
  options: { timing: boolean; movedKeys: ReadonlySet<string> },
): SetFocus {
  const list = asFocus(exercises);
  const current = ensurePendingFocus(list, focus);
  if (options.timing || options.movedKeys.size === 0) return current;
  const exercise = exercises[current.exerciseIndex];
  if (!exercise) return current;
  const started = exercise.sets.some((set) => set.done);
  if (started && !options.movedKeys.has(exercise.key)) return current;
  return ensurePendingFocus(list, ORIGIN);
}

/**
 * 세트를 체크한 뒤 초점 — 카드 목록에서는 **보고 있지 않은 세트**도 체크할 수 있다.
 *
 * 예전엔 무엇을 체크하든 지금 초점의 다음 세트로 옮겨서, 다른 종목을 체크하면 보고 있던
 * 세트를 건너뛰었다. `after`는 체크가 반영된 목록이다.
 */
export function focusAfterComplete(
  after: FocusExercise[],
  focus: SetFocus,
  checked: SetFocus,
): SetFocus {
  const current = clampSetFocus(after, focus);
  if (checked.exerciseIndex !== current.exerciseIndex) {
    // 다른 종목을 하고 있다 — 그 종목의 남은 세트, 없으면 그다음 종목
    const pending = after[checked.exerciseIndex]?.sets.findIndex((set) => !set.done) ?? -1;
    return pending === -1
      ? advanceSetFocus(after, checked)
      : { exerciseIndex: checked.exerciseIndex, setIndex: pending };
  }
  if (checked.setIndex !== current.setIndex) return ensurePendingFocus(after, current);
  return advanceSetFocus(after, current);
}

/** 이 종목 다음에 할 종목의 위치 — `advanceSetFocus`와 같은 순서(뒤 먼저, 없으면 앞) */
export function nextExerciseIndex(
  exercises: FocusExercise[],
  currentIndex: number,
): number | null {
  for (let i = currentIndex + 1; i < exercises.length; i++) {
    if (hasPending(exercises[i])) return i;
  }
  for (let i = 0; i < currentIndex && i < exercises.length; i++) {
    if (hasPending(exercises[i])) return i;
  }
  return null;
}
