/**
 * 房間中樞：把協定方法分派到 room-service、存檔，並管理兩種計時：
 * - offline：真人最後一條連線斷掉後 OFFLINE_GRACE_MS 仍沒回來，標記離線（房主會轉移）。
 * - ai：輪到 AI 時 AI_TURN_DELAY_MS 後替它出一步。
 * 不碰 WebSocket；呼叫端拿回傳的房號清單去廣播。
 */
import { generateRoomCode, randomSeed } from '../src/lib/roomCode'
import { RoomError, type Room } from '../src/rooms/types'
import { parseAction, parseArgs, parseCode, parseInteger, parseMethod, parseNickname } from './protocol'
import * as svc from './room-service'

export const OFFLINE_GRACE_MS = 10_000
export const AI_TURN_DELAY_MS = 1_000
const CODE_ATTEMPTS = 10

export interface Account {
  uid: string
  name: string
}

export type TimerKind = 'offline' | 'ai'

export interface Timer {
  code: string
  kind: TimerKind
  uid: string
  due: number
}

export interface RoomStore {
  load(code: string): Room | null
  save(room: Room): void
  remove(code: string): void
  /** 同一 (code, kind, uid) 已有計時就保留原本的 due */
  addTimer(timer: Timer): void
  clearTimers(code: string, kind?: TimerKind, uid?: string): void
  dueTimers(now: number): Timer[]
  nextDue(): number | null
}

export interface CallResult {
  value: unknown
  /** 內容有變、要重推給訂閱者的房號 */
  changed: string[]
}

export class Hub {
  constructor(
    private readonly store: RoomStore,
    private readonly now: () => number = Date.now,
    private readonly seed: () => number = randomSeed,
    private readonly newCode: () => string = generateRoomCode,
  ) {}

  call(account: Account, rawMethod: unknown, rawArgs: unknown): CallResult {
    const method = parseMethod(rawMethod)
    const args = parseArgs(rawArgs)
    const clock: svc.Clock = { now: this.now(), seed: this.seed() }
    const me = (name: unknown) => ({ uid: account.uid, name: parseNickname(name) })

    switch (method) {
      case 'createRoom':
        return this.create((code) => svc.createRoom(code, me(args.name), clock))
      case 'createSoloGame': {
        const player = me(args.name)
        const aiCount = parseInteger(args.aiCount)
        return this.create((code) => svc.createSoloGame(code, player, aiCount, clock))
      }
      case 'joinRoom': {
        const player = me(args.name)
        return this.update(parseCode(args.code), (room) => svc.joinRoom(room, player, clock))
      }
      case 'leaveRoom':
        return this.update(parseCode(args.code), (room) => svc.leaveRoom(room, account.uid, clock))
      case 'addAi':
        return this.update(parseCode(args.code), (room) => svc.addAi(room, account.uid, clock))
      case 'removeAi':
        return this.update(parseCode(args.code), (room) => svc.removeAi(room, account.uid, String(args.aiUid), clock))
      case 'startGame':
        return this.update(parseCode(args.code), (room) => svc.startGame(room, account.uid, clock))
      case 'sendAction': {
        const action = parseAction(args.action)
        const expected = parseInteger(args.expectedVersion)
        return this.update(parseCode(args.code), (room) => svc.sendAction(room, account.uid, action, expected, clock))
      }
      case 'kickPlayer':
        return this.update(parseCode(args.code), (room) => svc.kickPlayer(room, account.uid, String(args.target), clock))
      case 'restartGame':
        return this.update(parseCode(args.code), (room) => svc.restartGame(room, account.uid, clock))
    }
  }

  /** 訂閱者看得到的房間；不存在回傳 null */
  read(code: string): Room | null {
    return this.store.load(code)
  }

  /** 真人的連線回到房間：取消離線計時，已標離線的改回在線 */
  online(code: string, uid: string): string[] {
    this.store.clearTimers(code, 'offline', uid)
    const room = this.store.load(code)
    if (!room) return []
    const next = svc.markOnline(room, uid, this.now())
    if (next === room) return []
    this.store.save(next)
    return [code]
  }

  /** 真人在這個房間已沒有任何連線：開始離線寬限 */
  away(code: string, uid: string): void {
    const room = this.store.load(code)
    if (!room || !room.players.some((p) => p.uid === uid) || room.offline.includes(uid)) return
    this.store.addTimer({ code, kind: 'offline', uid, due: this.now() + OFFLINE_GRACE_MS })
  }

  /** 處理到期計時；isConnected 用來確認寬限期間有沒有重連。單一計時出錯只記錄，不影響其他計時 */
  runTimers(isConnected: (code: string, uid: string) => boolean): string[] {
    const now = this.now()
    const changed = new Set<string>()
    for (const timer of this.store.dueTimers(now)) {
      this.store.clearTimers(timer.code, timer.kind, timer.uid)
      try {
        if (this.runTimer(timer, now, isConnected)) changed.add(timer.code)
      } catch (error) {
        console.error(`timer ${timer.kind} ${timer.code} failed`, error)
      }
    }
    return [...changed]
  }

  nextDue(): number | null {
    return this.store.nextDue()
  }

  /** 直接寫入整個房間並重排 AI 計時（只給測試伺服器佈置牌面用） */
  put(room: Room): void {
    this.persist(room)
  }

  /** 回傳房間是否有變 */
  private runTimer(timer: Timer, now: number, isConnected: (code: string, uid: string) => boolean): boolean {
    const room = this.store.load(timer.code)
    if (!room) return false
    let next = room
    if (timer.kind === 'offline' && !isConnected(timer.code, timer.uid)) next = svc.markOffline(room, timer.uid, now)
    if (timer.kind === 'ai') next = svc.playAiStep(room, { now, seed: this.seed() })
    if (next === room) return false
    this.persist(next)
    return true
  }

  private create(build: (code: string) => Room): CallResult {
    const now = this.now()
    for (let i = 0; i < CODE_ATTEMPTS; i++) {
      const code = this.newCode()
      const existing = this.store.load(code)
      if (!svc.isCodeFree(existing, now)) continue
      this.store.clearTimers(code)
      this.persist(build(code))
      return { value: code, changed: [code] }
    }
    throw RoomError.of('NO_FREE_CODE')
  }

  private update(code: string, change: (room: Room) => Room | null): CallResult {
    const room = this.store.load(code)
    if (!room) throw RoomError.of('ROOM_NOT_FOUND')
    const next = change(room)
    if (next === null) {
      this.store.remove(code)
      this.store.clearTimers(code)
      return { value: code, changed: [code] }
    }
    if (next === room) return { value: code, changed: [] }
    this.persist(next)
    return { value: code, changed: [code] }
  }

  private persist(room: Room): void {
    this.store.save(room)
    if (svc.aiToPlay(room)) this.store.addTimer({ code: room.code, kind: 'ai', uid: '', due: this.now() + AI_TURN_DELAY_MS })
    else this.store.clearTimers(room.code, 'ai')
  }
}

/** 記憶體版 RoomStore，給測試與本機工具用 */
export class MemoryRoomStore implements RoomStore {
  private readonly rooms = new Map<string, Room>()
  private timers: Timer[] = []

  load(code: string): Room | null {
    return this.rooms.get(code) ?? null
  }

  save(room: Room): void {
    this.rooms.set(room.code, room)
  }

  remove(code: string): void {
    this.rooms.delete(code)
  }

  addTimer(timer: Timer): void {
    if (this.timers.some((t) => t.code === timer.code && t.kind === timer.kind && t.uid === timer.uid)) return
    this.timers = [...this.timers, timer]
  }

  clearTimers(code: string, kind?: TimerKind, uid?: string): void {
    this.timers = this.timers.filter((t) => !(t.code === code && (kind === undefined || t.kind === kind) && (uid === undefined || t.uid === uid)))
  }

  dueTimers(now: number): Timer[] {
    return this.timers.filter((t) => t.due <= now).sort((a, b) => a.due - b.due)
  }

  nextDue(): number | null {
    return this.timers.length ? Math.min(...this.timers.map((t) => t.due)) : null
  }
}
