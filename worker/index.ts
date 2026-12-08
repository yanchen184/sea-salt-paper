/**
 * Worker 入口：/api/ws 是對局伺服器的 WebSocket（轉給全域唯一的 GameRoom）。
 * 其他路徑由 [assets] 直接回應靜態網站，找不到的前端路由回傳 index.html（not_found_handling）。
 */
import type { Env } from './game-room'

export { GameRoom } from './game-room'

export const SOCKET_PATH = '/api/ws'

function allowedOrigins(env: Env): string[] {
  return String(env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname !== SOCKET_PATH) return new Response('Not Found', { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('需要 WebSocket', { status: 426 })
    if (!allowedOrigins(env).includes(request.headers.get('Origin') ?? '')) return new Response('來源不允許', { status: 403 })
    return env.GAME_ROOM.get(env.GAME_ROOM.idFromName('global')).fetch(request)
  },
} satisfies ExportedHandler<Env>
