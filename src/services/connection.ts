/**
 * 瀏覽器到對局伺服器（Cloudflare Worker 的 /api/ws）的 WebSocket 連線。
 * 連線後第一則訊息送大廳票證，伺服器回 welcome{uid,name} 後才能呼叫方法與訂閱房間。
 * 斷線時進行中的呼叫以 CONNECTION 失敗；仍有訂閱時以新票證重連（1、2、4…最多 10 秒），重連後重送訂閱。
 */
import { RoomError, type Room } from '../rooms/types'

export interface Account {
  uid: string
  name: string
}

export type ConnectionStatus = 'connecting' | 'online' | 'offline'

type ServerMessage =
  | { type: 'welcome'; uid: string; name: string }
  | { type: 'result'; id: string; ok: true; value: unknown }
  | { type: 'result'; id: string; ok: false; error: { code: string; message: string } }
  | { type: 'room'; code: string; room: Room | null }
  | { type: 'error'; error: string }

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

type RoomListener = (room: Room | null) => void

export interface ConnectionOptions {
  url: string
  /** 每次連線都要一張新票證（伺服器拒絕用過的票證） */
  ticket: () => Promise<string>
  createSocket?: (url: string) => WebSocket
}

const MAX_BACKOFF_MS = 10_000

export class GameConnection {
  private socket: WebSocket | null = null
  private welcome: Promise<Account> | null = null
  private account: Account | null = null
  private readonly pending = new Map<string, Pending>()
  private readonly watches = new Map<string, Set<RoomListener>>()
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>()
  private nextId = 0
  private backoff = 1000
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private closed = false

  constructor(private readonly options: ConnectionOptions) {}

  /** 連線並登入，回傳伺服器認定的帳號；已連線時直接回傳 */
  connect(): Promise<Account> {
    this.closed = false
    if (!this.welcome) {
      this.setStatus('connecting')
      const welcome = this.open()
      this.welcome = welcome
      welcome.catch(() => {
        if (this.welcome === welcome) this.welcome = null
      })
    }
    return this.welcome
  }

  close(): void {
    this.closed = true
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    const socket = this.socket
    this.dropConnection()
    socket?.close(1000, 'closed')
  }

  async call<T>(method: string, args: Record<string, unknown>): Promise<T> {
    await this.connect()
    const id = (++this.nextId).toString(36)
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (v) => resolve(v as T), reject })
      if (!this.send({ type: 'call', id, method, args })) {
        this.pending.delete(id)
        reject(RoomError.of('CONNECTION'))
      }
    })
  }

  /** 訂閱房間；房間每次變動都會收到（依自己視角遮蔽），房間不存在收到 null */
  watch(code: string, onRoom: RoomListener, onError: (error: Error) => void): () => void {
    let listeners = this.watches.get(code)
    const first = !listeners
    if (!listeners) {
      listeners = new Set()
      this.watches.set(code, listeners)
    }
    listeners.add(onRoom)
    if (first && this.account) {
      this.send({ type: 'watch', code })
    } else if (first) {
      // 連上後 welcome 會重送所有訂閱
      this.connect().catch((error: unknown) => {
        const current = this.watches.get(code)
        if (!current?.delete(onRoom)) return
        if (current.size === 0) this.watches.delete(code)
        onError(error instanceof Error ? error : new Error(String(error)))
      })
    }
    return () => {
      const current = this.watches.get(code)
      if (!current?.delete(onRoom) || current.size > 0) return
      this.watches.delete(code)
      this.send({ type: 'unwatch', code })
    }
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener)
    return () => this.statusListeners.delete(listener)
  }

  private setStatus(status: ConnectionStatus): void {
    for (const listener of this.statusListeners) listener(status)
  }

  private send(message: Record<string, unknown>): boolean {
    if (!this.account || !this.socket || this.socket.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(message))
    return true
  }

  private async open(): Promise<Account> {
    const ticket = await this.options.ticket()
    const socket = (this.options.createSocket ?? ((url) => new WebSocket(url)))(this.options.url)
    this.socket = socket
    return new Promise<Account>((resolve, reject) => {
      let settled = false
      const settle = (error: Error | null, account?: Account) => {
        if (settled) return
        settled = true
        if (error || !account) reject(error ?? RoomError.of('CONNECTION'))
        else resolve(account)
      }
      socket.addEventListener('open', () => socket.send(JSON.stringify({ type: 'hello', ticket })))
      socket.addEventListener('message', (event) => {
        let message: ServerMessage
        try {
          message = JSON.parse(String(event.data)) as ServerMessage
        } catch {
          return
        }
        if (message.type === 'welcome') {
          this.account = { uid: message.uid, name: message.name }
          this.backoff = 1000
          settle(null, this.account)
          this.setStatus('online')
          for (const code of this.watches.keys()) this.send({ type: 'watch', code })
          return
        }
        if (message.type === 'error') {
          settle(new Error(message.error))
          return
        }
        this.handle(message)
      })
      socket.addEventListener('close', () => {
        if (this.socket !== socket) return
        settle(RoomError.of('CONNECTION'))
        this.dropConnection()
        this.scheduleReconnect()
      })
    })
  }

  private handle(message: ServerMessage): void {
    if (message.type === 'result') {
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      if (message.ok) pending.resolve(message.value)
      else pending.reject(new RoomError(message.error.code as RoomError['code'], message.error.message))
    } else if (message.type === 'room') {
      for (const listener of this.watches.get(message.code) ?? []) listener(message.room)
    }
  }

  private dropConnection(): void {
    this.socket = null
    this.welcome = null
    this.account = null
    for (const pending of this.pending.values()) pending.reject(RoomError.of('CONNECTION'))
    this.pending.clear()
    this.setStatus('offline')
  }

  private scheduleReconnect(): void {
    if (this.closed || this.watches.size === 0 || this.reconnectTimer) return
    const delay = this.backoff
    this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect().catch(() => this.scheduleReconnect())
    }, delay)
  }
}

/** 對局伺服器的 WebSocket 網址：與頁面同源的 /api/ws */
export function gameSocketUrl(location: Location = window.location): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${location.host}/api/ws`
}
