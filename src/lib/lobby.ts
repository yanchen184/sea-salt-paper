import { FirebaseError } from 'firebase/app'
import { NICKNAME_MAX, normalizeNickname } from './nickname'

/** 大廳 games.json 的遊戲 id，也是票證的 aud；與 functions/index.js 一致 */
export const LOBBY_GAME_ID = 'sea-salt-paper'
/** 大廳帳號在 Firebase Auth 的 uid 前綴；與 functions/lobbyLogin.js 一致 */
export const LOBBY_UID_PREFIX = 'lobby-'
export const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app'

export function lobbyOrigin(configured: string | undefined): string {
  const origin = (configured ?? '').trim().replace(/\/+$/, '')
  return origin || DEFAULT_LOBBY_ORIGIN
}

export function isLobbyUid(uid: string): boolean {
  return uid.startsWith(LOBBY_UID_PREFIX)
}

/** 大廳名稱轉成暱稱：去頭尾空白、截到 NICKNAME_MAX 字；空字串代表不能用 */
export function lobbyNickname(name: string | null | undefined): string {
  return Array.from(normalizeNickname(name ?? '')).slice(0, NICKNAME_MAX).join('')
}

/** lobbyLogin 拒絕時回傳伺服器的原因（例如「票證不是給這款遊戲的」），其餘錯誤給通用訊息 */
export function describeLobbyError(error: unknown): string {
  if (error instanceof FirebaseError) {
    // Firebase Functions SDK 會在伺服器訊息後面加上「 [HTTP 狀態碼]」
    if (error.code === 'functions/unauthenticated') return error.message.replace(/ \[\d{3}\]$/, '')
    if (error.code === 'functions/unavailable' || error.code === 'functions/internal') return '登入服務暫時無法使用，請稍後再試'
  }
  // 大廳 SDK 的錯誤帶 HTTP status，message 是大廳給的中文原因
  if (error instanceof Error && typeof (error as Error & { status?: unknown }).status === 'number') return error.message
  return '無法連到遊戲王大廳，請稍後再試'
}
