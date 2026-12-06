import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import type { Room } from '../../src/firebase/types'
import { rulesEnv } from './client'

let env: RulesTestEnvironment

const LOBBY_HOST = 'lobby-host-1'
const LOBBY_OTHER = 'lobby-other-2'
const GUEST = 'anonGuest123'

/** lobbyLogin 簽出的自訂 token 帶 lobby: true，登入方式是 custom */
const lobbyDb = (uid: string) =>
  env.authenticatedContext(uid, { lobby: true, firebase: { sign_in_provider: 'custom' } }).firestore()
const guestDb = (uid: string) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore()

const newRoom: Room = {
  code: 'LOBY',
  hostId: LOBBY_HOST,
  status: 'lobby',
  players: [{ uid: LOBBY_HOST, name: '大廳阿明' }],
  playerUids: [LOBBY_HOST],
  kickedUids: [],
  game: null,
  version: 0,
  updatedAt: null,
}

function joinOf(room: Room, uid: string): Partial<Room> {
  const players = [...room.players, { uid, name: uid }]
  return { players, playerUids: players.map((p) => p.uid), version: room.version + 1 }
}

beforeAll(async () => {
  env = await rulesEnv()
})

beforeEach(() => env.clearFirestore())

afterAll(() => env.cleanup())

describe('大廳帳號（lobby-<id>）', () => {
  it('[LOBBY-RULES-1] 可建立房間、讓訪客加入、開局並更新對局', async () => {
    await assertSucceeds(setDoc(doc(lobbyDb(LOBBY_HOST), 'rooms', 'LOBY'), newRoom))
    await assertSucceeds(updateDoc(doc(guestDb(GUEST), 'rooms', 'LOBY'), joinOf(newRoom, GUEST)))
    await assertSucceeds(
      updateDoc(doc(lobbyDb(LOBBY_HOST), 'rooms', 'LOBY'), { status: 'playing', game: { round: 1 }, version: 2 }),
    )
    await assertSucceeds(updateDoc(doc(guestDb(GUEST), 'rooms', 'LOBY'), { game: { round: 1, turn: 1 }, version: 3 }))
    await assertSucceeds(setDoc(doc(lobbyDb(LOBBY_HOST), 'rooms', 'LOBY', 'presence', LOBBY_HOST), { lastSeen: serverTimestamp() }))
  })

  it('[LOBBY-RULES-2] 另一個大廳帳號可加入訪客開的房間', async () => {
    const guestRoom: Room = { ...newRoom, hostId: GUEST, players: [{ uid: GUEST, name: '訪客' }], playerUids: [GUEST] }
    await assertSucceeds(setDoc(doc(guestDb(GUEST), 'rooms', 'LOBY'), guestRoom))
    await assertSucceeds(updateDoc(doc(lobbyDb(LOBBY_OTHER), 'rooms', 'LOBY'), joinOf(guestRoom, LOBBY_OTHER)))
  })

  it('[LOBBY-RULES-3] 不能冒用別的大廳帳號建立房間或加入', async () => {
    await assertFails(setDoc(doc(lobbyDb(LOBBY_OTHER), 'rooms', 'LOBY'), newRoom))
    await assertFails(setDoc(doc(guestDb(GUEST), 'rooms', 'LOBY'), newRoom))
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'rooms', 'LOBY'), newRoom))
    await assertFails(updateDoc(doc(guestDb(GUEST), 'rooms', 'LOBY'), joinOf(newRoom, LOBBY_OTHER)))
  })

  it('[LOBBY-RULES-4] 非成員不能改大廳帳號的進行中房間、不能寫它的 presence', async () => {
    const playing: Room = { ...newRoom, ...joinOf(newRoom, GUEST), status: 'playing', game: null } as Room
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'rooms', 'LOBY'), playing))
    await assertFails(updateDoc(doc(lobbyDb(LOBBY_OTHER), 'rooms', 'LOBY'), { version: playing.version + 1 }))
    await assertFails(getDoc(doc(lobbyDb(LOBBY_OTHER), 'rooms', 'LOBY')))
    await assertFails(setDoc(doc(guestDb(GUEST), 'rooms', 'LOBY', 'presence', LOBBY_HOST), { lastSeen: serverTimestamp() }))
  })
})
