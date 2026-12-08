import { useEffect, useState } from 'react'
import { describeError, navigate } from '../../app/hooks'
import { ErrorBanner } from '../../app/ErrorBanner'
import { type Room } from '../../rooms/types'
import type { ConnectionStatus } from '../../services/connection'
import { rooms } from '../../services/rooms'
import { GameView } from '../game/GameView'
import { LobbyView } from '../lobby/LobbyView'

interface RoomPageProps {
  code: string
  uid: string
  nickname: string
}

type JoinState = { status: 'joining' } | { status: 'joined' } | { status: 'failed'; message: string }

export function RoomPage({ code, uid, nickname }: RoomPageProps) {
  const [join, setJoin] = useState<JoinState>({ status: 'joining' })
  const [room, setRoom] = useState<Room | null | undefined>(undefined)
  const [connection, setConnection] = useState<ConnectionStatus>('online')
  const [error, setError] = useState<string | null>(null)

  const joined = join.status === 'joined'
  const kicked = room?.kickedUids.includes(uid) ?? false

  useEffect(() => rooms.onStatus(setConnection), [])

  useEffect(() => {
    let cancelled = false
    setJoin({ status: 'joining' })
    rooms
      .joinRoom(code, nickname)
      .then(() => !cancelled && setJoin({ status: 'joined' }))
      .catch((e: unknown) => !cancelled && setJoin({ status: 'failed', message: describeError(e) }))
    return () => {
      cancelled = true
    }
  }, [code, nickname])

  useEffect(() => {
    if (!joined) return
    return rooms.subscribeRoom(code, setRoom, (e) => setError(describeError(e)))
  }, [joined, code])

  const offline = (playerUid: string) => playerUid !== uid && (room?.offline.includes(playerUid) ?? false)

  async function run(task: () => Promise<void>) {
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(describeError(e))
    }
  }

  async function leave() {
    await run(async () => {
      await rooms.leaveRoom(code)
      navigate({ name: 'home' })
    })
  }

  let body
  let inGame = false
  if (join.status === 'failed') body = <Notice text={join.message} />
  else if (!joined || room === undefined) body = <p className="text-center text-ink-muted">連線中…</p>
  else if (room === null) body = <Notice text="這個房間已不存在" />
  else if (kicked) body = <Notice text="你已被房主移出這個房間" testId="kicked-notice" />
  else if (room.status === 'lobby')
    body = (
      <LobbyView
        room={room}
        uid={uid}
        isOffline={offline}
        onStart={() => run(() => rooms.startGame(code))}
        onAddAi={() => run(() => rooms.addAi(code))}
        onRemoveAi={(aiUid) => run(() => rooms.removeAi(code, aiUid))}
        onLeave={leave}
      />
    )
  else if (room.game) {
    inGame = true
    body = <GameView room={room} game={room.game} uid={uid} isOffline={offline} run={run} onLeave={leave} />
  }
  else body = <Notice text="找不到對局資料" />

  const reconnecting =
    joined && connection !== 'online' ? (
      <p data-testid="reconnecting" role="status" className="fixed inset-x-0 top-2 z-40 mx-auto w-fit rounded-full bg-ink/80 px-4 py-1.5 text-sm text-surface shadow">
        連線中斷，重新連線中…
      </p>
    ) : null
  const banner = <ErrorBanner message={kicked ? null : error} onDismiss={() => setError(null)} />
  if (inGame)
    return (
      <main className="mx-auto flex h-[100dvh] max-w-6xl flex-col overflow-hidden px-2 py-2 sm:px-4 desk:max-w-none desk:px-3">
        {reconnecting}
        {body}
        <div className="fixed inset-x-2 bottom-2 z-30 mx-auto max-w-xl">{banner}</div>
      </main>
    )
  return (
    <main className={`mx-auto flex min-h-screen flex-col gap-4 px-4 pb-8 pt-14 ${room?.status === 'lobby' || !room ? 'max-w-2xl' : 'max-w-4xl'}`}>
      {reconnecting}
      {body}
      {banner}
    </main>
  )
}

function Notice({ text, testId }: { text: string; testId?: string }) {
  return (
    <section data-testid={testId ?? 'room-notice'} className="space-y-4 rounded-2xl bg-surface p-6 text-center shadow-sm">
      <p className="text-lg text-ink">{text}</p>
      <button type="button" onClick={() => navigate({ name: 'home' })} className="rounded-lg bg-accent px-5 py-2 font-semibold text-on-accent hover:brightness-110">
        回首頁
      </button>
    </section>
  )
}
