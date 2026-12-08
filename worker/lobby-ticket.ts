/**
 * 驗大廳簽發的 ES256 票證（公鑰取自大廳的 /.well-known/jwks.json）。只用 WebCrypto，Worker 與 Node 都能跑。
 * jti 是否用過由呼叫端記錄（Durable Object 的 used_tickets 表）。
 */
export const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app'
export const LOBBY_AUDIENCE = 'sea-salt-paper'
export const PLAYER_NAME_MAX_LENGTH = 12

const MAX_TICKET_LENGTH = 4096
const CLOCK_SKEW_SECONDS = 30
const JWKS_TTL_MS = 10 * 60 * 1000
const JWKS_MIN_REFRESH_MS = 60 * 1000
const DEFAULT_NAME = '大廳玩家'
const TICKET_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const LOBBY_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/
const JTI_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

export class TicketError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TicketError'
  }
}

export interface LobbyJwk {
  kid?: string
  kty?: string
  crv?: string
  x?: string
  y?: string
}

export interface LobbyPlayer {
  id: string
  name: string
  ticket: { id: string; expiresAt: number }
}

export interface VerifyOptions {
  issuer: string
  audience: string
  /** refresh 為 true 時重新取公鑰（大廳換鑰匙後，舊快取找不到新的 kid）。 */
  keys: (refresh?: boolean) => Promise<LobbyJwk[]>
  nowSeconds?: () => number
}

type Json = Record<string, unknown>

function base64UrlToBytes(segment: string): Uint8Array {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function decodeJson(segment: string): Json {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)))
    if (value === null || typeof value !== 'object') throw new Error('not an object')
    return value as Json
  } catch {
    throw new TicketError('票證格式錯誤')
  }
}

function trimmed(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** 依字元（含表情符號）截斷，讓大廳暱稱符合遊戲的名稱長度上限。 */
export function lobbyPlayerName(name: string, maxLength: number = PLAYER_NAME_MAX_LENGTH): string {
  return [...name].slice(0, maxLength).join('')
}

async function signatureValid(jwk: LobbyJwk, signedPart: string, signature: string): Promise<boolean> {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256') return false
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    )
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      base64UrlToBytes(signature),
      new TextEncoder().encode(signedPart)
    )
  } catch {
    return false
  }
}

export async function verifyTicket(ticket: unknown, options: VerifyOptions): Promise<LobbyPlayer> {
  if (typeof ticket !== 'string' || ticket.length > MAX_TICKET_LENGTH || !TICKET_PATTERN.test(ticket)) {
    throw new TicketError('票證格式錯誤')
  }
  const [head = '', body = '', signature = ''] = ticket.split('.')
  const header = decodeJson(head)
  if (header.alg !== 'ES256') throw new TicketError('票證演算法不符')

  const matches = (k: LobbyJwk) => k.kid === header.kid
  const jwk = (await options.keys()).find(matches) ?? (await options.keys(true)).find(matches)
  if (!jwk) throw new TicketError('找不到對應的大廳公鑰')
  if (!(await signatureValid(jwk, `${head}.${body}`, signature))) throw new TicketError('票證簽章無效')

  const payload = decodeJson(body)
  const now = (options.nowSeconds ?? (() => Math.floor(Date.now() / 1000)))()
  if (payload.iss !== options.issuer) throw new TicketError('票證簽發者不符')
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!audiences.includes(options.audience)) throw new TicketError('票證不是給這款遊戲的')
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < now) throw new TicketError('票證已過期')
  if (typeof payload.iat === 'number' && payload.iat - CLOCK_SKEW_SECONDS > now) throw new TicketError('票證時間無效')
  if (typeof payload.sub !== 'string' || !LOBBY_ID_PATTERN.test(payload.sub)) throw new TicketError('票證帳號格式不符')
  if (typeof payload.jti !== 'string' || !JTI_PATTERN.test(payload.jti)) throw new TicketError('票證缺少編號')

  return {
    id: payload.sub,
    name: lobbyPlayerName(trimmed(payload.name) ?? DEFAULT_NAME),
    ticket: { id: payload.jti, expiresAt: payload.exp + CLOCK_SKEW_SECONDS },
  }
}

export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

/**
 * 取大廳公鑰並快取 10 分鐘；取不到時丟出 TicketError。
 * refresh 會略過快取重取，但距上次取得不滿 1 分鐘時仍用快取，避免亂填 kid 的票證讓每次請求都打大廳。
 */
export function jwksFetcher(origin: string, fetcher: Fetcher = url => fetch(url)): (refresh?: boolean) => Promise<LobbyJwk[]> {
  let cache: { keys: LobbyJwk[]; expiresAt: number; fetchedAt: number } | null = null
  return async (refresh = false) => {
    const now = Date.now()
    if (cache && (refresh ? now - cache.fetchedAt < JWKS_MIN_REFRESH_MS : cache.expiresAt > now)) return cache.keys
    let res: Awaited<ReturnType<Fetcher>>
    try {
      res = await fetcher(`${origin}/.well-known/jwks.json`)
    } catch {
      throw new TicketError('無法取得大廳公鑰（連線失敗）')
    }
    if (!res.ok) throw new TicketError(`無法取得大廳公鑰（HTTP ${res.status}）`)
    const keys = ((await res.json().catch(() => null)) as { keys?: unknown } | null)?.keys
    if (!Array.isArray(keys)) throw new TicketError('無法取得大廳公鑰（格式錯誤）')
    cache = { keys: keys as LobbyJwk[], expiresAt: now + JWKS_TTL_MS, fetchedAt: now }
    return cache.keys
  }
}

export interface LobbyVerifier {
  issuer: string
  verify: (ticket: unknown) => Promise<LobbyPlayer>
}

/** audience 是大廳 src/games.json 的遊戲 id。 */
export function createLobbyVerifier(origin: string = DEFAULT_LOBBY_ORIGIN, audience: string = LOBBY_AUDIENCE, fetcher?: Fetcher): LobbyVerifier {
  const issuer = origin.replace(/\/+$/, '')
  const keys = jwksFetcher(issuer, fetcher)
  return { issuer, verify: ticket => verifyTicket(ticket, { issuer, audience, keys }) }
}
