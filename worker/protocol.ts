/**
 * WebSocket 協定：用戶端訊息的型別與參數驗證。這裡只做形狀檢查，規則由 room-service 與引擎判斷。
 */
import type { Action, PileIndex } from '../src/engine'
import { isRoomCode } from '../src/lib/roomCode'
import { RoomError } from '../src/rooms/types'

export const METHODS = [
  'createRoom',
  'createSoloGame',
  'joinRoom',
  'leaveRoom',
  'addAi',
  'removeAi',
  'startGame',
  'sendAction',
  'kickPlayer',
  'restartGame',
] as const

export type Method = (typeof METHODS)[number]

export const NICKNAME_MAX = 12

type Args = Record<string, unknown>

function bad(): RoomError {
  return RoomError.of('BAD_REQUEST')
}

function record(value: unknown): Args {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw bad()
  return value as Args
}

function str(value: unknown, max = 64): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > max) throw bad()
  return value
}

function pile(value: unknown): PileIndex {
  if (value !== 0 && value !== 1) throw bad()
  return value
}

export function parseMethod(value: unknown): Method {
  if (typeof value !== 'string' || !(METHODS as readonly string[]).includes(value)) throw bad()
  return value as Method
}

export function parseArgs(value: unknown): Args {
  return value === undefined ? {} : record(value)
}

export function parseCode(value: unknown): string {
  const code = str(value, 8)
  if (!isRoomCode(code)) throw RoomError.of('ROOM_NOT_FOUND')
  return code
}

/** 暱稱去頭尾空白後 1–12 字（以字元計，emoji 算 1 字） */
export function parseNickname(value: unknown): string {
  if (typeof value !== 'string') throw bad()
  const name = value.trim()
  const length = [...name].length
  if (length < 1 || length > NICKNAME_MAX) throw bad()
  return name
}

export function parseInteger(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw bad()
  return value
}

export function parseAction(value: unknown): Action {
  const a = record(value)
  switch (a.type) {
    case 'DRAW_DECK':
    case 'END_TURN':
    case 'NEXT_ROUND':
      return { type: a.type }
    case 'KEEP_DRAWN':
      return { type: 'KEEP_DRAWN', keepCardId: str(a.keepCardId), discardPile: pile(a.discardPile) }
    case 'TAKE_DISCARD':
      return { type: 'TAKE_DISCARD', pile: pile(a.pile) }
    case 'PICK_CRAB':
      return { type: 'PICK_CRAB', cardId: str(a.cardId) }
    case 'DECLARE':
      if (a.kind !== 'stop' && a.kind !== 'lastChance') throw bad()
      return { type: 'DECLARE', kind: a.kind }
    case 'PLAY_DUO': {
      if (!Array.isArray(a.cardIds) || a.cardIds.length !== 2) throw bad()
      const action: Extract<Action, { type: 'PLAY_DUO' }> = { type: 'PLAY_DUO', cardIds: [str(a.cardIds[0]), str(a.cardIds[1])] }
      if (a.crab !== undefined) action.crab = { pile: pile(record(a.crab).pile) }
      if (a.steal !== undefined) action.steal = { targetId: str(record(a.steal).targetId, 128) }
      return action
    }
    default:
      throw bad()
  }
}
