/**
 * 全部房間共用一個 Durable Object。房間存在 SQLite 的 rooms 表，計時存在 timers 表並由 alarm 觸發。
 * 用戶端以 WebSocket 連線，第一則訊息必須是大廳票證（hello），驗過且 jti 沒用過才能呼叫方法與訂閱房間。
 * WebSocket 走 Hibernation API；每條連線的帳號與訂閱的房號存在 attachment，喚醒後照樣可用。
 *
 * 協定：
 *   hello{ticket}                    → welcome{uid,name}
 *   call{id,method,args}             → result{id,ok,value} | result{id,ok:false,error{code,message}}
 *   watch{code} / unwatch{code}      → 之後房間有變就推 room{code,room}（依觀看者遮蔽手牌，房間不存在送 null）
 */
import { DurableObject } from 'cloudflare:workers'
import { isRoomCode } from '../src/lib/roomCode'
import { RoomError, type Room } from '../src/rooms/types'
import { Hub, type Account, type RoomStore, type Timer, type TimerKind } from './hub'
import { createLobbyVerifier, DEFAULT_LOBBY_ORIGIN, TicketError, type LobbyVerifier } from './lobby-ticket'
import { TicketLedger } from './ticket-ledger'
import { roomViewFor } from './view'

export interface Env {
  ASSETS: Fetcher
  GAME_ROOM: DurableObjectNamespace<GameRoom>
  LOBBY_ORIGIN?: string
  ALLOWED_ORIGINS?: string
}

interface Attachment {
  account: Account | null
  watches: string[]
}

export const MAX_MESSAGE_BYTES = 64 * 1024
const MAX_WATCHES = 4
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/

function sqlStore(sql: SqlStorage): RoomStore {
  sql.exec('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, json TEXT NOT NULL)')
  sql.exec('CREATE TABLE IF NOT EXISTS timers (code TEXT NOT NULL, kind TEXT NOT NULL, uid TEXT NOT NULL, due INTEGER NOT NULL, PRIMARY KEY (code, kind, uid))')
  return {
    load: (code) => {
      const row = sql.exec<{ json: string }>('SELECT json FROM rooms WHERE code = ?', code).toArray()[0]
      return row ? (JSON.parse(row.json) as Room) : null
    },
    save: (room) => void sql.exec('INSERT OR REPLACE INTO rooms (code, json) VALUES (?, ?)', room.code, JSON.stringify(room)),
    remove: (code) => void sql.exec('DELETE FROM rooms WHERE code = ?', code),
    addTimer: (t) => void sql.exec('INSERT OR IGNORE INTO timers (code, kind, uid, due) VALUES (?, ?, ?, ?)', t.code, t.kind, t.uid, t.due),
    clearTimers: (code, kind?: TimerKind, uid?: string) => {
      if (kind === undefined) sql.exec('DELETE FROM timers WHERE code = ?', code)
      else if (uid === undefined) sql.exec('DELETE FROM timers WHERE code = ? AND kind = ?', code, kind)
      else sql.exec('DELETE FROM timers WHERE code = ? AND kind = ? AND uid = ?', code, kind, uid)
    },
    dueTimers: (now) =>
      sql.exec<{ code: string; kind: TimerKind; uid: string; due: number }>('SELECT code, kind, uid, due FROM timers WHERE due <= ? ORDER BY due', now).toArray() as Timer[],
    nextDue: () => sql.exec<{ due: number | null }>('SELECT MIN(due) AS due FROM timers').toArray()[0]?.due ?? null,
  }
}

function errorBody(error: unknown): { code: string; message: string } {
  if (error instanceof RoomError) return { code: error.code, message: error.message }
  return { code: 'SERVER', message: '伺服器錯誤，請稍後再試' }
}

export class GameRoom extends DurableObject<Env> {
  protected readonly hub: Hub
  private readonly verifier: LobbyVerifier
  private readonly tickets: TicketLedger

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    const sql = ctx.storage.sql
    this.hub = new Hub(sqlStore(sql))
    this.verifier = createLobbyVerifier(env.LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN)
    this.tickets = new TicketLedger(sql)
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('需要 WebSocket', { status: 426 })
    const { 0: client, 1: socket } = new WebSocketPair()
    this.ctx.acceptWebSocket(socket)
    socket.serializeAttachment({ account: null, watches: [] } satisfies Attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw)
    if (text.length > MAX_MESSAGE_BYTES) return this.fail(socket, '訊息太大')
    let message: Record<string, unknown>
    try {
      message = JSON.parse(text)
    } catch {
      return this.fail(socket, '訊息格式錯誤')
    }
    if (message === null || typeof message !== 'object') return this.fail(socket, '訊息格式錯誤')

    const attachment = socket.deserializeAttachment() as Attachment
    if (message.type === 'hello') return this.hello(socket, attachment, message.ticket)
    const account = attachment.account
    if (!account) return this.fail(socket, '尚未登入')

    switch (message.type) {
      case 'call':
        return this.call(socket, account, message)
      case 'watch':
        return this.watch(socket, attachment, account, message.code)
      case 'unwatch':
        return this.unwatch(socket, attachment, account, message.code)
      default:
        return this.fail(socket, '不支援的訊息')
    }
  }

  async webSocketClose(socket: WebSocket, code: number): Promise<void> {
    const attachment = socket.deserializeAttachment() as Attachment | null
    try {
      socket.close(code === 1005 ? 1000 : code, 'closed')
    } catch {
      // 已關閉
    }
    if (!attachment?.account) return
    for (const room of attachment.watches) this.leaveWatch(room, attachment.account.uid, socket)
    await this.armAlarm()
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    await this.webSocketClose(socket, 1011)
  }

  async alarm(): Promise<void> {
    const changed = this.hub.runTimers((code, uid) => this.isConnected(code, uid))
    for (const code of changed) this.broadcast(code)
    await this.armAlarm()
  }

  private async hello(socket: WebSocket, attachment: Attachment, ticket: unknown): Promise<void> {
    if (attachment.account) return this.fail(socket, '已經登入')
    try {
      const player = await this.verifier.verify(ticket)
      if (!this.tickets.consume(player.ticket.id, player.ticket.expiresAt)) throw new TicketError('票證已使用過')
      const account: Account = { uid: player.id, name: player.name }
      socket.serializeAttachment({ account, watches: [] } satisfies Attachment)
      this.send(socket, { type: 'welcome', uid: account.uid, name: account.name })
    } catch (error) {
      this.fail(socket, error instanceof TicketError ? error.message : '票證驗證失敗')
    }
  }

  private async call(socket: WebSocket, account: Account, message: Record<string, unknown>): Promise<void> {
    const id = message.id
    if (typeof id !== 'string' || !REQUEST_ID_PATTERN.test(id)) return this.fail(socket, '訊息格式錯誤')
    let changed: string[] = []
    try {
      const result = this.hub.call(account, message.method, message.args)
      changed = result.changed
      this.send(socket, { type: 'result', id, ok: true, value: result.value })
    } catch (error) {
      this.send(socket, { type: 'result', id, ok: false, error: errorBody(error) })
    }
    for (const code of changed) this.broadcast(code)
    await this.armAlarm()
  }

  private async watch(socket: WebSocket, attachment: Attachment, account: Account, code: unknown): Promise<void> {
    if (typeof code !== 'string' || !isRoomCode(code)) return this.fail(socket, '房號格式錯誤')
    if (!attachment.watches.includes(code)) {
      if (attachment.watches.length >= MAX_WATCHES) return this.fail(socket, '訂閱數量過多')
      socket.serializeAttachment({ ...attachment, watches: [...attachment.watches, code] } satisfies Attachment)
    }
    const changed = this.hub.online(code, account.uid)
    if (changed.length) this.broadcast(code)
    else this.push(socket, account.uid, code, this.hub.read(code))
    await this.armAlarm()
  }

  private async unwatch(socket: WebSocket, attachment: Attachment, account: Account, code: unknown): Promise<void> {
    if (typeof code !== 'string' || !attachment.watches.includes(code)) return
    socket.serializeAttachment({ ...attachment, watches: attachment.watches.filter((c) => c !== code) } satisfies Attachment)
    this.leaveWatch(code, account.uid, socket)
    await this.armAlarm()
  }

  /** 這條連線不再看 code：同一 uid 已沒有其他連線在看，就開始離線寬限 */
  private leaveWatch(code: string, uid: string, leaving: WebSocket): void {
    if (!this.isConnected(code, uid, leaving)) this.hub.away(code, uid)
  }

  private isConnected(code: string, uid: string, except?: WebSocket): boolean {
    return this.ctx.getWebSockets().some((socket) => {
      if (socket === except || socket.readyState !== WebSocket.OPEN) return false
      const attachment = socket.deserializeAttachment() as Attachment | null
      return attachment?.account?.uid === uid && attachment.watches.includes(code)
    })
  }

  protected broadcast(code: string): void {
    const room = this.hub.read(code)
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as Attachment | null
      if (attachment?.account && attachment.watches.includes(code)) this.push(socket, attachment.account.uid, code, room)
    }
  }

  private push(socket: WebSocket, uid: string, code: string, room: Room | null): void {
    this.send(socket, { type: 'room', code, room: room ? roomViewFor(room, uid) : null })
  }

  protected async armAlarm(): Promise<void> {
    const due = this.hub.nextDue()
    if (due === null) await this.ctx.storage.deleteAlarm()
    else await this.ctx.storage.setAlarm(due)
  }

  private send(socket: WebSocket, message: unknown): void {
    try {
      socket.send(JSON.stringify(message))
    } catch {
      // 連線已關閉時 send 會丟錯，webSocketClose 會處理
    }
  }

  private fail(socket: WebSocket, error: string): void {
    this.send(socket, { type: 'error', error })
    socket.close(1008, 'policy violation')
  }
}
