import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  evolutionAvatarSrc,
  normalizeCharacterVariant,
  type CharacterVariant,
} from "@/lib/domain/character-variant";

/**
 * 다른 사람의 **아바타용 캐릭터 얼굴** 경로 — 챌린지 참가자 목록·랭킹·활동 등.
 *
 * 단계·외형은 `get_character_faces` RPC(0123)가 준다. 그 사람과 크루·그룹·챌린지를 같이 할 때만
 * 값이 나오고, 아니면 빈 값이다 → 화면은 기존 아바타(이모지)로 남는다.
 *
 * 한 화면에 아바타가 수십 개라 **사람마다 부르면 요청이 수십 번**이다. 같은 틱에 요청된 id를
 * 모아 **한 번에** 묻고(배치), 받은 값은 세션 동안 기억한다(캐시). 단계가 바뀌는 건 하루에
 * 한 번 있을까 말까 하므로 새로고침 때 갱신되면 충분하다.
 */

type Entry = { stage: number; variant: string };

export type CharacterLook = { stage: number; variant: CharacterVariant };

const cache = new Map<string, string | null>(); // userId → face src(null = 값 없음)
/** userId → 단계·외형 (null = 값 없음). 같은 RPC 답에서 같이 채운다 — 대결 대기실의 전신 그림용 */
const looks = new Map<string, CharacterLook | null>();
const waiters = new Map<string, Set<() => void>>();
let queue = new Set<string>();
let scheduled = false;

function notify(id: string) {
  for (const fn of waiters.get(id) ?? []) fn();
}

async function flush() {
  scheduled = false;
  const ids = [...queue];
  queue = new Set();
  if (ids.length === 0) return;
  const found = new Map<string, Entry>();
  try {
    const supabase = getSupabaseBrowserClient();
    // RPC 상한이 200이라 나눠서 보낸다
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabase.rpc("get_character_faces", {
        p_user_ids: ids.slice(i, i + 200),
      });
      if (error) continue; // 실패하면 값 없음으로 둔다 — 아바타는 장식이다
      for (const row of (data ?? []) as {
        user_id: string;
        stage: number;
        variant: string;
      }[]) {
        found.set(row.user_id, { stage: row.stage, variant: row.variant });
      }
    }
  } catch {
    /* 네트워크 실패 — 아래에서 값 없음으로 처리 */
  }
  for (const id of ids) {
    const e = found.get(id);
    const variant = e ? normalizeCharacterVariant(e.variant) : null;
    cache.set(id, e && variant ? evolutionAvatarSrc(e.stage, variant) : null);
    looks.set(
      id,
      e && variant && Number.isInteger(e.stage) && e.stage >= 1 && e.stage <= 7
        ? { stage: e.stage, variant }
        : null,
    );
    notify(id);
  }
}

function request(id: string) {
  if ((cache.has(id) && looks.has(id)) || queue.has(id)) return;
  queue.add(id);
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(() => void flush());
  }
}

/**
 * 한 사람의 캐릭터 얼굴 경로. 아직 모르거나 값이 없으면 `null` — 부르는 쪽은 기존 아바타를 그린다.
 * `userId`가 없으면 조회하지 않는다.
 */
export function useCharacterFace(userId: string | null | undefined): string | null {
  const [, force] = useState(0);
  useEffect(() => {
    if (!userId) return;
    const bump = () => force((n) => n + 1);
    let set = waiters.get(userId);
    if (!set) {
      set = new Set();
      waiters.set(userId, set);
    }
    set.add(bump);
    if (!cache.has(userId)) request(userId);
    return () => {
      set.delete(bump);
    };
  }, [userId]);
  return userId ? (cache.get(userId) ?? null) : null;
}

/**
 * 한 사람의 진화 **단계와 외형** — 챌린지 대결 대기실의 전신 그림용 (2026-12-05).
 * `useCharacterFace`와 같은 배치·캐시를 쓴다(요청이 더 늘지 않는다). 모르면 `null`.
 */
export function useCharacterLook(userId: string | null | undefined): CharacterLook | null {
  const [, force] = useState(0);
  useEffect(() => {
    if (!userId) return;
    const bump = () => force((n) => n + 1);
    let set = waiters.get(userId);
    if (!set) {
      set = new Set();
      waiters.set(userId, set);
    }
    set.add(bump);
    if (!looks.has(userId)) request(userId);
    return () => {
      set.delete(bump);
    };
  }, [userId]);
  return userId ? (looks.get(userId) ?? null) : null;
}

/**
 * 한 사람의 **진화 단계**(1~7) — 프로필 편집 미리보기용 (2026-12-01).
 *
 * 미리보기는 사용자가 무쇠/하루를 고르는 대로 바로 바뀌어야 해서, 저장된 외형이 박힌
 * 얼굴 경로(`useCharacterFace`)가 아니라 **단계만** 받아 고른 외형으로 직접 그린다.
 * 같은 `get_character_faces` RPC라 "남에게 보이는 얼굴"과 단계가 갈리지 않는다.
 * 모르면 `null` — 부르는 쪽은 기존 아바타(이모지)를 그린다.
 */
export async function getCharacterStage(userId: string): Promise<number | null> {
  try {
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.rpc("get_character_faces", { p_user_ids: [userId] });
    if (error) return null;
    const row = ((data ?? []) as { user_id: string; stage: number }[]).find((r) => r.user_id === userId);
    return row ? row.stage : null;
  } catch {
    return null;
  }
}

/**
 * 저장으로 외형이 바뀌었을 때 그 사람의 얼굴을 **다시 묻는다** (2026-12-01).
 * ⚠️ 안 하면 세션 캐시에 옛 외형 얼굴이 남아, 무쇠→하루로 바꾸고 저장해도 위쪽 프로필
 *    동그라미가 새로고침 전까지 무쇠로 남는다.
 */
export function refreshCharacterFace(userId: string) {
  // 지금 그리는 화면이 없으면 기억만 버린다 — 다음에 그릴 때 새로 묻는다
  if (!waiters.get(userId)?.size) {
    cache.delete(userId);
    looks.delete(userId);
    return;
  }
  // ⚠️ 캐시를 먼저 지우지 않는다. 지우면 새 답이 올 때까지 동그라미가 이모지로 번쩍인다.
  //    옛 얼굴을 그대로 둔 채 다시 묻고, `flush`가 새 값으로 덮어쓴 뒤 알린다.
  if (queue.has(userId)) return;
  queue.add(userId);
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(() => void flush());
  }
}

/** 테스트용 — 캐시·대기열 초기화 */
export function __resetCharacterFacesForTest() {
  cache.clear();
  looks.clear();
  waiters.clear();
  queue = new Set();
  scheduled = false;
}
