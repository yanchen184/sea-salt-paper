/** 大廳的統一登入：載入大廳 SDK，讀取登入狀態、轉到登入頁、登出、取得對局伺服器用的票證。 */
const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app'
/** 大廳 src/games.json 裡本遊戲的 id，也是票證的 aud。 */
export const LOBBY_GAME_ID = 'sea-salt-paper'

export interface LobbyUser {
  id: string
  name: string
}

interface LobbySdk {
  session(): Promise<{ user: LobbyUser | null }>
  loginUrl(returnTo?: string): string
  logout(): Promise<unknown>
  ticket(gameId: string): Promise<{ ticket: string; expiresIn: number }>
}

export function lobbyOrigin(): string {
  return (import.meta.env.VITE_LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN).replace(/\/$/, '')
}

/** 把大廳 SDK 的錯誤轉成給玩家看的訊息。 */
export function describeLobbyError(error: unknown): string {
  const { message, status } = (error ?? {}) as { message?: string; status?: number }
  if (typeof status === 'number' && message) return message
  return '無法連到大廳，請稍後再試'
}

let sdkPromise: Promise<LobbySdk> | null = null

function loadSdk(): Promise<LobbySdk> {
  if (!sdkPromise) {
    const url = `${lobbyOrigin()}/sdk/yc-game-auth.js`
    sdkPromise = (import(/* @vite-ignore */ url) as Promise<LobbySdk>).catch(error => {
      sdkPromise = null
      throw error
    })
  }
  return sdkPromise
}

/** 大廳目前登入的帳號；未登入回傳 null。 */
export async function lobbySession(): Promise<LobbyUser | null> {
  return (await (await loadSdk()).session()).user
}

/** 轉到大廳登入頁，登入後回到目前頁面。 */
export async function goToLobbyLogin(): Promise<void> {
  window.location.assign((await loadSdk()).loginUrl(window.location.href))
}

/** 登出大廳（所有 yanchen.app 遊戲）。 */
export async function lobbyLogout(): Promise<void> {
  await (await loadSdk()).logout()
}

/** 向大廳取一張給本遊戲的票證（短效、只能用一次）。 */
export async function lobbyTicket(): Promise<string> {
  return (await (await loadSdk()).ticket(LOBBY_GAME_ID)).ticket
}
