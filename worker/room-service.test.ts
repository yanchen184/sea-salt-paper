import { describe, expect, it } from 'vitest'
import { chooseAiAction } from '../src/engine'
import { RoomError, type Room, type RoomErrorCode } from '../src/rooms/types'
import * as svc from './room-service'

const clock = { now: 1_000, seed: 42 }
const alice = { uid: 'u-alice', name: 'Alice' }
const bob = { uid: 'u-bob', name: 'Bob' }
const carol = { uid: 'u-carol', name: 'Carol' }

function expectCode(fn: () => unknown, code: RoomErrorCode | string): void {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(RoomError)
    expect((error as RoomError).code).toBe(code)
    return
  }
  throw new Error(`預期丟出 ${code}`)
}

function lobbyWith(...extra: (typeof bob)[]): Room {
  return extra.reduce((room, p) => svc.joinRoom(room, p, clock), svc.createRoom('ABCD', alice, clock))
}

describe('房間服務', () => {
  it('建房：房主在座、lobby、version 0', () => {
    const room = svc.createRoom('ABCD', alice, clock)
    expect(room).toMatchObject({ hostId: alice.uid, status: 'lobby', version: 0, players: [alice], offline: [] })
  })

  it('[A3-2][A5-1] 加入：重複加入不變；被踢、已開局、滿 4 人都擋下', () => {
    const room = lobbyWith(bob)
    expect(svc.joinRoom(room, bob, clock)).toBe(room)
    expectCode(() => svc.joinRoom({ ...room, kickedUids: [carol.uid] }, carol, clock), 'KICKED')
    expectCode(() => svc.joinRoom({ ...room, status: 'playing' }, carol, clock), 'ROOM_STARTED')
    const full = svc.addAi(svc.addAi(room, alice.uid, clock), alice.uid, clock)
    expectCode(() => svc.joinRoom(full, carol, clock), 'ROOM_FULL')
  })

  it('[A6-2][S2-3][S6-5] AI：只有房主能加減，最多到 4 人', () => {
    let room = svc.createRoom('ABCD', alice, clock)
    expectCode(() => svc.addAi(lobbyWith(bob), bob.uid, clock), 'NOT_HOST')
    for (let i = 0; i < 3; i++) room = svc.addAi(room, alice.uid, clock)
    expect(room.players.map((p) => p.uid)).toEqual([alice.uid, 'ai-1', 'ai-2', 'ai-3'])
    expectCode(() => svc.addAi(room, alice.uid, clock), 'ROOM_FULL')
    room = svc.removeAi(room, alice.uid, 'ai-2', clock)
    expect(room.players.map((p) => p.uid)).toEqual([alice.uid, 'ai-1', 'ai-3'])
    expectCode(() => svc.removeAi(room, alice.uid, alice.uid, clock), 'NOT_MEMBER')
  })

  it('[A6-1] 單人局：1–3 個 AI 直接開打，其他數量拒絕', () => {
    const room = svc.createSoloGame('ABCD', alice, 2, clock)
    expect(room.status).toBe('playing')
    expect(room.game?.players.map((p) => p.id)).toEqual([alice.uid, 'ai-1', 'ai-2'])
    for (const bad of [0, 4, 1.5]) expectCode(() => svc.createSoloGame('ABCD', alice, bad, clock), 'BAD_PLAYER_COUNT')
  })

  it('[S2-3] 開局：房主、lobby、至少 2 人', () => {
    expectCode(() => svc.startGame(svc.createRoom('ABCD', alice, clock), alice.uid, clock), 'BAD_PLAYER_COUNT')
    const room = lobbyWith(bob)
    expectCode(() => svc.startGame(room, bob.uid, clock), 'NOT_HOST')
    const started = svc.startGame(room, alice.uid, clock)
    expect(started.status).toBe('playing')
    expect(started.version).toBe(room.version + 1)
    expectCode(() => svc.startGame(started, alice.uid, clock), 'NOT_LOBBY')
  })

  it('[A6-4] 離開：最後一位真人離開刪房；房主離開由下一位真人接任；對局中不能離開', () => {
    expect(svc.leaveRoom(svc.addAi(svc.createRoom('ABCD', alice, clock), alice.uid, clock), alice.uid, clock)).toBeNull()
    const room = lobbyWith(bob, carol)
    const left = svc.leaveRoom(room, alice.uid, clock)
    expect(left?.hostId).toBe(bob.uid)
    expect(left?.players.map((p) => p.uid)).toEqual([bob.uid, carol.uid])
    expectCode(() => svc.leaveRoom(svc.startGame(room, alice.uid, clock), bob.uid, clock), 'GAME_IN_PROGRESS')
  })

  it('[S1-1][S1-2][S2-1][S2-3] 動作：非成員、版本過期、非房主送 NEXT_ROUND 都擋下；成功時 version +1', () => {
    const room = svc.startGame(lobbyWith(bob), alice.uid, clock)
    const game = room.game
    if (!game) throw new Error('沒開局')
    const actor = game.players[game.current]?.id ?? ''
    expectCode(() => svc.sendAction(room, carol.uid, { type: 'DRAW_DECK' }, room.version, clock), 'NOT_MEMBER')
    expectCode(() => svc.sendAction(room, actor, { type: 'DRAW_DECK' }, room.version - 1, clock), 'STALE_VERSION')
    const other = actor === alice.uid ? bob.uid : alice.uid
    expectCode(() => svc.sendAction(room, other, { type: 'DRAW_DECK' }, room.version, clock), 'NOT_YOUR_TURN')
    const next = svc.sendAction(room, actor, { type: 'DRAW_DECK' }, room.version, clock)
    expect(next.version).toBe(room.version + 1)
    expect(next.game?.phase).toBe('chooseDrawn')
    const roundEnd: Room = { ...room, game: { ...game, status: 'roundEnd' } }
    expectCode(() => svc.sendAction(roundEnd, bob.uid, { type: 'NEXT_ROUND' }, room.version, clock), 'NOT_HOST')
  })

  it('[A5-2][A6-3][S2-3] 踢人：只能踢離線的真人，AI 不能被踢；對局中被踢到剩 1 人時遊戲結束', () => {
    const room = svc.startGame(lobbyWith(bob), alice.uid, clock)
    expectCode(() => svc.kickPlayer(room, alice.uid, alice.uid, clock), 'KICK_SELF')
    expectCode(() => svc.kickPlayer(svc.addAi(lobbyWith(bob), alice.uid, clock), alice.uid, 'ai-1', clock), 'KICK_AI')
    expectCode(() => svc.kickPlayer(room, alice.uid, bob.uid, clock), 'TARGET_ONLINE')
    expectCode(() => svc.kickPlayer(room, bob.uid, alice.uid, clock), 'NOT_HOST')
    const offline = svc.markOffline(room, bob.uid, clock.now)
    const kicked = svc.kickPlayer(offline, alice.uid, bob.uid, clock)
    expect(kicked.kickedUids).toEqual([bob.uid])
    expect(kicked.status).toBe('finished')
    expect(kicked.game?.winnerId).toBe(alice.uid)
    expectCode(() => svc.joinRoom(kicked, bob, clock), 'KICKED')
  })

  it('再來一局：只有結束的房間能重開', () => {
    const room = svc.startGame(lobbyWith(bob), alice.uid, clock)
    expectCode(() => svc.restartGame(room, alice.uid, clock), 'NOT_FINISHED')
    const restarted = svc.restartGame({ ...room, status: 'finished' }, alice.uid, { now: 2_000, seed: 7 })
    expect(restarted.status).toBe('playing')
    expect(restarted.game?.round).toBe(1)
  })

  it('[S6-3] 離線：房主離線由下一位在線真人接任，不動 version；重連移出離線', () => {
    const room = lobbyWith(bob, carol)
    const off = svc.markOffline(svc.markOffline(room, bob.uid, 5), alice.uid, 6)
    expect(off.hostId).toBe(carol.uid)
    expect(off.offline).toEqual([bob.uid, alice.uid])
    expect(off.version).toBe(room.version)
    const back = svc.markOnline(off, alice.uid, 7)
    expect(back.offline).toEqual([bob.uid])
    expect(svc.markOffline(room, 'ai-1', 5)).toBe(room)
  })

  it('[A2-2] 房號：沒有房間、已結束或閒置超過 24 小時才可重用', () => {
    const room = svc.createRoom('ABCD', alice, clock)
    expect(svc.isCodeFree(null, 0)).toBe(true)
    expect(svc.isCodeFree(room, clock.now + 1)).toBe(false)
    expect(svc.isCodeFree({ ...room, status: 'finished' }, clock.now)).toBe(true)
    expect(svc.isCodeFree(room, clock.now + svc.ROOM_IDLE_MS + 1)).toBe(true)
  })

  it('[S6-1][S6-4] AI 回合：伺服器替 AI 一步步打，直到整場結束且每步合法', () => {
    let room = svc.createSoloGame('ABCD', alice, 3, clock)
    let steps = 0
    while (room.status === 'playing') {
      const game = room.game
      if (!game) throw new Error('沒有對局')
      if (game.status === 'roundEnd') {
        expect(svc.aiToPlay(room)).toBeNull()
        room = svc.sendAction(room, alice.uid, { type: 'NEXT_ROUND' }, room.version, clock)
      } else if (svc.aiToPlay(room)) {
        room = svc.playAiStep(room, clock)
      } else {
        const action = chooseAiAction(game, alice.uid)
        if (!action) throw new Error('沒有動作')
        room = svc.sendAction(room, alice.uid, action, room.version, clock)
      }
      if (++steps > 20_000) throw new Error('沒有結束')
    }
    expect(room.game?.winnerId).not.toBeNull()
  })
})
