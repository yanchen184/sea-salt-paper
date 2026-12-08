import type { RoomPlayer } from './types'

export const AI_UID_PREFIX = 'ai-'
export const AI_NAMES = ['AI 小蟹', 'AI 小魚', 'AI 小鯊'] as const

const AI_UID_PATTERN = /^ai-[1-3]$/

export function isAiUid(uid: string): boolean {
  return AI_UID_PATTERN.test(uid)
}

export function humanPlayers(players: readonly RoomPlayer[]): RoomPlayer[] {
  return players.filter((p) => !isAiUid(p.uid))
}

/** 名字與 uid 都沒被占用的第一個 AI；三個都在座時回傳 null */
export function nextAiPlayer(players: readonly RoomPlayer[]): RoomPlayer | null {
  const index = AI_NAMES.findIndex((_, i) => !players.some((p) => p.uid === `${AI_UID_PREFIX}${i + 1}`))
  const name = AI_NAMES[index]
  return name ? { uid: `${AI_UID_PREFIX}${index + 1}`, name } : null
}
