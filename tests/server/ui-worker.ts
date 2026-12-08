/**
 * e2e 用的對局伺服器：正式 Worker 再加 /__test/* 管理端點，讓測試讀房間、佈置牌面、標記離線。
 * 只由 tests/server/wrangler.ui.toml 部署到本機 wrangler dev，正式的 wrangler.toml 不含這支。
 *
 *   GET  /__test/room?code=ABCD          → 房間原始 JSON（不遮蔽），不存在回 404
 *   PUT  /__test/room                    body: Room → 覆寫房間並推播
 *   POST /__test/offline?code=ABCD&uid=X → 把 uid 標成離線並推播
 */
import { isRoomCode } from '../../src/lib/roomCode'
import type { Room } from '../../src/rooms/types'
import { GameRoom as ProductionRoom, type Env } from '../../worker/game-room'
import productionWorker from '../../worker/index'
import { markOffline } from '../../worker/room-service'

const TEST_PREFIX = '/__test/'

export class GameRoom extends ProductionRoom {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith(TEST_PREFIX)) return super.fetch(request)
    const code = url.searchParams.get('code') ?? ''
    const route = `${request.method} ${url.pathname.slice(TEST_PREFIX.length)}`

    if (route === 'PUT room') {
      const room = (await request.json()) as Room
      if (!isRoomCode(room.code)) return new Response('房號格式錯誤', { status: 400 })
      return this.commit(room)
    }
    if (!isRoomCode(code)) return new Response('房號格式錯誤', { status: 400 })
    const room = this.hub.read(code)
    if (!room) return new Response('找不到房間', { status: 404 })
    if (route === 'GET room') return Response.json(room)
    if (route === 'POST offline') return this.commit(markOffline(room, url.searchParams.get('uid') ?? '', Date.now()))
    return new Response('Not Found', { status: 404 })
  }

  private async commit(room: Room): Promise<Response> {
    this.hub.put(room)
    this.broadcast(room.code)
    await this.armAlarm()
    return Response.json(room)
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (new URL(request.url).pathname.startsWith(TEST_PREFIX)) return env.GAME_ROOM.get(env.GAME_ROOM.idFromName('global')).fetch(request)
    return productionWorker.fetch(request, env, ctx)
  },
} satisfies ExportedHandler<Env>
