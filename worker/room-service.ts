import { applyAction, chooseAiAction, createGame, removePlayer, type Action, type GameState } from '../src/engine'
import { humanPlayers, isAiUid, nextAiPlayer } from '../src/rooms/aiSeats'
import { MAX_PLAYERS, MIN_PLAYERS, RoomError, type Room, type RoomPlayer } from '../src/rooms/types'

/** 大廳或對局超過這段時間沒有任何變動，房號視為可重新使用 */
export const ROOM_IDLE_MS = 24 * 60 * 60 * 1000

export interface Clock {
  now: number
  seed: number
}

function newGame(players: readonly RoomPlayer[], seed: number): GameState {
  return createGame(
    players.map((p) => ({ id: p.uid, name: p.name })),
    seed,
  )
}

function bump(room: Room, changes: Partial<Room>, now: number): Room {
  return { ...room, ...changes, version: room.version + 1, updatedAt: now }
}

function requireHost(room: Room, uid: string): void {
  if (room.hostId !== uid) throw RoomError.of('NOT_HOST')
}

function isMember(room: Room, uid: string): boolean {
  return room.players.some((p) => p.uid === uid)
}

/** 從 seat 往後（繞一圈）第一位符合條件的真人 */
function nextHuman(players: readonly RoomPlayer[], seat: number, accept: (p: RoomPlayer) => boolean): RoomPlayer | undefined {
  const ordered = [...players.slice(seat + 1), ...players.slice(0, seat)]
  return ordered.find((p) => !isAiUid(p.uid) && accept(p))
}

/** 房號可以給新房間用：沒有房間、已結束，或閒置超過 ROOM_IDLE_MS */
export function isCodeFree(existing: Room | null, now: number): boolean {
  if (!existing || existing.status === 'finished') return true
  return existing.updatedAt !== null && now - existing.updatedAt > ROOM_IDLE_MS
}

export function createRoom(code: string, host: RoomPlayer, clock: Clock): Room {
  return {
    code,
    hostId: host.uid,
    status: 'lobby',
    players: [host],
    kickedUids: [],
    offline: [],
    game: null,
    version: 0,
    updatedAt: clock.now,
  }
}

export function createSoloGame(code: string, host: RoomPlayer, aiCount: number, clock: Clock): Room {
  if (!Number.isInteger(aiCount) || aiCount < MIN_PLAYERS - 1 || aiCount > MAX_PLAYERS - 1) throw RoomError.of('BAD_PLAYER_COUNT')
  let players: RoomPlayer[] = [host]
  for (let i = 0; i < aiCount; i++) {
    const ai = nextAiPlayer(players)
    if (!ai) throw RoomError.of('ROOM_FULL')
    players = [...players, ai]
  }
  return { ...createRoom(code, host, clock), status: 'playing', players, game: newGame(players, clock.seed) }
}

export function addAi(room: Room, uid: string, clock: Clock): Room {
  requireHost(room, uid)
  if (room.status !== 'lobby') throw RoomError.of('NOT_LOBBY')
  const ai = room.players.length < MAX_PLAYERS ? nextAiPlayer(room.players) : null
  if (!ai) throw RoomError.of('ROOM_FULL')
  return bump(room, { players: [...room.players, ai] }, clock.now)
}

export function removeAi(room: Room, uid: string, aiUid: string, clock: Clock): Room {
  requireHost(room, uid)
  if (room.status !== 'lobby') throw RoomError.of('NOT_LOBBY')
  if (!isAiUid(aiUid) || !isMember(room, aiUid)) throw RoomError.of('NOT_MEMBER')
  return bump(room, { players: room.players.filter((p) => p.uid !== aiUid) }, clock.now)
}

export function joinRoom(room: Room, player: RoomPlayer, clock: Clock): Room {
  if (room.kickedUids.includes(player.uid)) throw RoomError.of('KICKED')
  if (isMember(room, player.uid)) return room
  if (room.status !== 'lobby') throw RoomError.of('ROOM_STARTED')
  if (room.players.length >= MAX_PLAYERS) throw RoomError.of('ROOM_FULL')
  return bump(room, { players: [...room.players, player] }, clock.now)
}

/** 回傳 null 代表房間已無真人、應刪除 */
export function leaveRoom(room: Room, uid: string, clock: Clock): Room | null {
  const seat = room.players.findIndex((p) => p.uid === uid)
  if (seat < 0) return room
  if (humanPlayers(room.players).length === 1) return null
  if (room.status === 'playing') throw RoomError.of('GAME_IN_PROGRESS')
  const players = room.players.filter((p) => p.uid !== uid)
  const hostId = room.hostId === uid ? (nextHuman(room.players, seat, (p) => p.uid !== uid)?.uid ?? room.hostId) : room.hostId
  return bump(room, { players, hostId, offline: room.offline.filter((id) => id !== uid) }, clock.now)
}

export function startGame(room: Room, uid: string, clock: Clock): Room {
  requireHost(room, uid)
  if (room.status !== 'lobby') throw RoomError.of('NOT_LOBBY')
  if (room.players.length < MIN_PLAYERS || room.players.length > MAX_PLAYERS) throw RoomError.of('BAD_PLAYER_COUNT')
  return bump(room, { status: 'playing', game: newGame(room.players, clock.seed) }, clock.now)
}

function commit(room: Room, game: GameState, now: number): Room {
  return bump(room, { game, status: game.status === 'gameOver' ? 'finished' : 'playing' }, now)
}

export function sendAction(room: Room, uid: string, action: Action, expectedVersion: number, clock: Clock): Room {
  if (!isMember(room, uid)) throw RoomError.of('NOT_MEMBER')
  if (room.status !== 'playing' || !room.game) throw RoomError.of('NOT_PLAYING')
  if (room.version !== expectedVersion) throw RoomError.of('STALE_VERSION')
  if (action.type === 'NEXT_ROUND') requireHost(room, uid)
  const result = applyAction(room.game, uid, action)
  if (!result.ok) throw RoomError.fromEngine(result.error)
  return commit(room, result.state, clock.now)
}

export function kickPlayer(room: Room, uid: string, targetUid: string, clock: Clock): Room {
  requireHost(room, uid)
  if (targetUid === uid) throw RoomError.of('KICK_SELF')
  if (isAiUid(targetUid)) throw RoomError.of('KICK_AI')
  if (!isMember(room, targetUid)) throw RoomError.of('NOT_MEMBER')
  if (!room.offline.includes(targetUid)) throw RoomError.of('TARGET_ONLINE')

  let game = room.game
  let status = room.status
  if (room.status === 'playing' && room.game) {
    const result = removePlayer(room.game, targetUid)
    if (!result.ok) throw RoomError.fromEngine(result.error)
    game = result.state
    if (game.status === 'gameOver') status = 'finished'
  }
  return bump(
    room,
    {
      players: room.players.filter((p) => p.uid !== targetUid),
      kickedUids: [...room.kickedUids, targetUid],
      offline: room.offline.filter((id) => id !== targetUid),
      game,
      status,
    },
    clock.now,
  )
}

export function restartGame(room: Room, uid: string, clock: Clock): Room {
  requireHost(room, uid)
  if (room.status !== 'finished') throw RoomError.of('NOT_FINISHED')
  if (room.players.length < MIN_PLAYERS) throw RoomError.of('BAD_PLAYER_COUNT')
  return bump(room, { status: 'playing', game: newGame(room.players, clock.seed) }, clock.now)
}

/**
 * 真人斷線超過寬限時間：標記離線。離線的是房主時，從房主座位往後第一位在線真人接手，
 * 沒有在線真人就維持原房主。presence 變動不動 version，避免打斷其他人送出中的動作。
 */
export function markOffline(room: Room, uid: string, now: number): Room {
  if (!isMember(room, uid) || isAiUid(uid) || room.offline.includes(uid)) return room
  const offline = [...room.offline, uid]
  let hostId = room.hostId
  if (room.hostId === uid) {
    const seat = room.players.findIndex((p) => p.uid === uid)
    hostId = nextHuman(room.players, seat, (p) => !offline.includes(p.uid))?.uid ?? room.hostId
  }
  return { ...room, offline, hostId, updatedAt: now }
}

export function markOnline(room: Room, uid: string, now: number): Room {
  if (!room.offline.includes(uid)) return room
  return { ...room, offline: room.offline.filter((id) => id !== uid), updatedAt: now }
}

/** 對局中輪到 AI 時回傳該 AI 的 uid */
export function aiToPlay(room: Room): string | null {
  const game = room.game
  if (room.status !== 'playing' || !game || game.status !== 'playing') return null
  const current = game.players[game.current]?.id
  return current && isAiUid(current) ? current : null
}

/** 替目前輪到的 AI 出一步；不是 AI 的回合時回傳原房間 */
export function playAiStep(room: Room, clock: Clock): Room {
  const aiUid = aiToPlay(room)
  if (!aiUid || !room.game) return room
  const action = chooseAiAction(room.game, aiUid)
  if (!action) return room
  const result = applyAction(room.game, aiUid, action)
  if (!result.ok) throw RoomError.fromEngine(result.error)
  return commit(room, result.state, clock.now)
}
