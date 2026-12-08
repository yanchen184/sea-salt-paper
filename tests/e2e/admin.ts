/**
 * 測試伺服器（tests/server/ui-worker.ts）的管理端點：讀房間原始資料、佈置牌面、標記離線。
 */
import type { GameState } from '../../src/engine'
import { setup, type SetupOptions } from '../../src/engine/test-helpers'
import type { Room } from '../../src/rooms/types'

import { GAME_SERVER } from './ports'

async function admin<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${GAME_SERVER}/__test/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${await res.text()}`)
  return (await res.json()) as T
}

export function readRoom(code: string): Promise<Room> {
  return admin<Room>('GET', `room?code=${code}`)
}

/** 依 setup() 佈置牌面，座位換成房間裡真正的玩家 */
export async function placeGame(code: string, opts: SetupOptions & { round?: number; targetScore?: number }): Promise<GameState> {
  const room = await readRoom(code)
  const base = setup({ ...opts, players: room.players.length })
  const game: GameState = {
    ...base,
    round: opts.round ?? base.round,
    targetScore: opts.targetScore ?? base.targetScore,
    players: base.players.map((p, i) => ({ ...p, id: room.players[i]?.uid ?? p.id, name: room.players[i]?.name ?? p.name })),
  }
  await admin('PUT', 'room', { ...room, game, version: room.version + 1 })
  return game
}

export async function markOffline(code: string, uid: string): Promise<void> {
  await admin('POST', `offline?code=${code}&uid=${encodeURIComponent(uid)}`)
}

export async function currentPlayerName(code: string): Promise<string> {
  const game = (await readRoom(code)).game
  if (!game) throw new Error('沒有對局')
  return game.players[game.current]?.name ?? ''
}
