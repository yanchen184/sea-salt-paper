import { useState } from 'react'
import { useHashRoute, useSession } from './app/hooks'
import { HomePage } from './features/home/HomePage'
import { RoomPage } from './features/room/RoomPage'
import { isValidNickname, loadNickname } from './lib/nickname'
import { goToLobbyLogin, lobbyLogout } from './services/lobby'
import { rooms } from './services/rooms'

async function logout(): Promise<void> {
  try {
    await lobbyLogout()
  } finally {
    rooms.close()
    window.location.reload()
  }
}

export default function App() {
  const session = useSession()
  const route = useHashRoute()
  const [nickname, setNickname] = useState(loadNickname)

  if (session.status === 'loading') {
    return (
      <p data-testid="session-loading" role="status" className="flex min-h-screen items-center justify-center text-ink-muted">
        連線中…
      </p>
    )
  }
  if (session.status === 'anonymous') return <SignIn />
  if (session.status === 'error') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert" data-testid="session-error" className="text-rose-700">
          無法連線：{session.message}
        </p>
        <button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-lg bg-accent px-5 font-semibold text-on-accent hover:brightness-110">
          重試
        </button>
      </main>
    )
  }

  const { account } = session
  if (route.name === 'room' && isValidNickname(nickname)) {
    return <RoomPage key={route.code} code={route.code} uid={account.uid} nickname={nickname} />
  }
  return <HomePage account={account} initialCode={route.name === 'room' ? route.code : ''} onEnter={setNickname} onLogout={logout} />
}

function SignIn() {
  const [busy, setBusy] = useState(false)
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-10 text-center">
      <header>
        <h1 className="text-4xl font-bold tracking-tight text-heading">海鹽與紙</h1>
        <p className="mt-2 text-sm text-ink-muted">Sea Salt &amp; Paper · 線上 2–4 人</p>
      </header>
      <section className="space-y-4 rounded-2xl bg-surface p-6 shadow-sm">
        <p className="text-ink">用遊戲大廳帳號登入後就能開房、加入朋友的房間或和 AI 對戰。</p>
        <button
          type="button"
          data-testid="lobby-login"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            goToLobbyLogin().catch(() => setBusy(false))
          }}
          className="min-h-11 w-full rounded-lg bg-accent px-4 py-3 font-semibold text-on-accent transition hover:brightness-110 active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? '前往大廳…' : '用大廳帳號登入'}
        </button>
      </section>
    </main>
  )
}
