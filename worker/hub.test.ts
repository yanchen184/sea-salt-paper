import { describe, expect, it, vi } from 'vitest'
import { RoomError } from '../src/rooms/types'
import { AI_TURN_DELAY_MS, Hub, MemoryRoomStore, OFFLINE_GRACE_MS } from './hub'

const alice = { uid: 'u-alice', name: '大廳名A' }
const bob = { uid: 'u-bob', name: '大廳名B' }

function setup(codes: string[] = ['ABCD', 'EFGH', 'JKLM']) {
  let now = 1_000
  const queue = [...codes]
  const store = new MemoryRoomStore()
  const hub = new Hub(store, () => now, () => 7, () => (queue.length > 1 ? queue.shift() : queue[0]) ?? 'ZZZZ')
  return { hub, store, tick: (ms: number) => (now += ms) }
}

function errorCode(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof RoomError) return error.code
    throw error
  }
  return 'OK'
}

describe('房間中樞', () => {
  it('[A2-2] 建房用 client 傳的暱稱、uid 取自票證；房號被占用就換下一個', () => {
    const { hub } = setup(['ABCD', 'ABCD', 'EFGH'])
    expect(hub.call(alice, 'createRoom', { name: '小蟹' }).value).toBe('ABCD')
    expect(hub.read('ABCD')?.players).toEqual([{ uid: alice.uid, name: '小蟹' }])
    expect(hub.call(bob, 'createRoom', { name: '小魚' }).value).toBe('EFGH')
  })

  it('房號連續 10 次都被占用回 NO_FREE_CODE', () => {
    const { hub } = setup(['ABCD'])
    hub.call(alice, 'createRoom', { name: 'A' })
    expect(errorCode(() => hub.call(bob, 'createRoom', { name: 'B' }))).toBe('NO_FREE_CODE')
  })

  it('格式錯誤與找不到房間', () => {
    const { hub } = setup()
    expect(errorCode(() => hub.call(alice, 'dropTable', {}))).toBe('BAD_REQUEST')
    expect(errorCode(() => hub.call(alice, 'createRoom', { name: '' }))).toBe('BAD_REQUEST')
    expect(errorCode(() => hub.call(alice, 'joinRoom', { code: 'WXYZ', name: 'A' }))).toBe('ROOM_NOT_FOUND')
  })

  it('最後一位真人離開就刪房並清掉計時', () => {
    const { hub, store } = setup()
    hub.call(alice, 'createSoloGame', { name: 'A', aiCount: 1 })
    expect(hub.call(alice, 'leaveRoom', { code: 'ABCD' }).changed).toEqual(['ABCD'])
    expect(hub.read('ABCD')).toBeNull()
    expect(store.nextDue()).toBeNull()
  })

  it('[S6-3] 斷線寬限：期間重連不標離線；逾時才標離線並轉移房主', () => {
    const { hub, tick } = setup()
    hub.call(alice, 'createRoom', { name: 'A' })
    hub.call(bob, 'joinRoom', { code: 'ABCD', name: 'B' })

    hub.away('ABCD', alice.uid)
    tick(OFFLINE_GRACE_MS - 1)
    expect(hub.runTimers(() => false)).toEqual([])
    hub.online('ABCD', alice.uid)
    tick(10)
    expect(hub.runTimers(() => false)).toEqual([])
    expect(hub.read('ABCD')?.offline).toEqual([])

    hub.away('ABCD', alice.uid)
    tick(OFFLINE_GRACE_MS)
    expect(hub.runTimers(() => false)).toEqual(['ABCD'])
    expect(hub.read('ABCD')).toMatchObject({ offline: [alice.uid], hostId: bob.uid })
    expect(hub.online('ABCD', alice.uid)).toEqual(['ABCD'])
    expect(hub.read('ABCD')?.offline).toEqual([])
  })

  it('到期時仍有連線就不標離線', () => {
    const { hub, tick } = setup()
    hub.call(alice, 'createRoom', { name: 'A' })
    hub.away('ABCD', alice.uid)
    tick(OFFLINE_GRACE_MS)
    expect(hub.runTimers(() => true)).toEqual([])
  })

  it('[S6-1] AI 回合：輪到 AI 時排 1 秒計時，到期出一步', () => {
    const { hub, store, tick } = setup()
    hub.call(alice, 'createSoloGame', { name: 'A', aiCount: 3 })
    const room = hub.read('ABCD')
    const aiFirst = room?.game?.players[room.game.current]?.id !== alice.uid
    expect(store.nextDue() !== null).toBe(aiFirst)
    if (!aiFirst) return
    const version = room?.version ?? 0
    tick(AI_TURN_DELAY_MS)
    expect(hub.runTimers(() => true)).toEqual(['ABCD'])
    expect(hub.read('ABCD')?.version).toBe(version + 1)
  })

  it('[S6-2] 單一計時出錯不影響其他房間的計時', () => {
    let now = 1_000
    const queue = ['ABCD', 'EFGH']
    class BrokenStore extends MemoryRoomStore {
      override load(code: string) {
        if (code === 'ABCD' && now > 1_000) throw new Error('壞掉的房間')
        return super.load(code)
      }
    }
    const store = new BrokenStore()
    const hub = new Hub(store, () => now, () => 7, () => queue.shift() ?? 'ZZZZ')
    hub.call(alice, 'createRoom', { name: 'A' })
    hub.call(bob, 'createRoom', { name: 'B' })
    hub.away('ABCD', alice.uid)
    hub.away('EFGH', bob.uid)
    now += OFFLINE_GRACE_MS
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(hub.runTimers(() => false)).toEqual(['EFGH'])
      expect(error).toHaveBeenCalledTimes(1)
    } finally {
      error.mockRestore()
    }
    expect(store.nextDue()).toBeNull()
  })

  it('[S6-1] AI 計時連續推進到輪回真人為止', () => {
    const { hub, tick } = setup()
    hub.call(alice, 'createSoloGame', { name: 'A', aiCount: 3 })
    for (let i = 0; i < 200 && hub.nextDue() !== null; i++) {
      tick(AI_TURN_DELAY_MS)
      hub.runTimers(() => true)
    }
    const game = hub.read('ABCD')?.game
    expect(hub.nextDue()).toBeNull()
    expect(game?.status !== 'playing' || game.players[game.current]?.id === alice.uid).toBe(true)
  })
})
