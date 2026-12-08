import { useState, type FormEvent } from 'react'
import { describeError, navigate } from '../../app/hooks'
import { ErrorBanner } from '../../app/ErrorBanner'
import type { Account } from '../../services/connection'
import { rooms } from '../../services/rooms'
import { isValidNickname, loadNickname, NICKNAME_MAX, normalizeNickname, saveNickname } from '../../lib/nickname'
import { isRoomCode, normalizeRoomCode, ROOM_CODE_LENGTH } from '../../lib/roomCode'

const SOLO_AI_COUNTS = [1, 2, 3] as const

interface HomePageProps {
  account: Account
  initialCode?: string
  /** 建立或加入成功、即將進入房間時呼叫 */
  onEnter: (name: string) => void
  onLogout: () => void
}

export function HomePage({ account, initialCode = '', onEnter, onLogout }: HomePageProps) {
  const [nickname, setNickname] = useState(() => loadNickname() || [...normalizeNickname(account.name)].slice(0, NICKNAME_MAX).join('').trim())
  const [code, setCode] = useState(initialCode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const name = normalizeNickname(nickname)
  const nameOk = isValidNickname(name)
  const roomCode = normalizeRoomCode(code)

  function changeNickname(value: string) {
    setNickname(value)
    const normalized = normalizeNickname(value)
    if (isValidNickname(normalized)) saveNickname(normalized)
  }

  async function run(task: () => Promise<string>) {
    setBusy(true)
    setError(null)
    try {
      const roomCode = await task()
      onEnter(name)
      navigate({ name: 'room', code: roomCode })
    } catch (e) {
      setError(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  function create() {
    void run(() => rooms.createRoom(name))
  }

  function playSolo(aiCount: number) {
    void run(() => rooms.createSoloGame(name, aiCount))
  }

  function join(event: FormEvent) {
    event.preventDefault()
    if (!isRoomCode(roomCode)) {
      setError(`房號是 ${ROOM_CODE_LENGTH} 碼英數字`)
      return
    }
    void run(async () => {
      await rooms.joinRoom(roomCode, name)
      return roomCode
    })
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-10">
      <header className="text-center">
        <h1 className="text-4xl font-bold text-heading">海鹽與紙</h1>
        <p className="mt-2 text-sm text-ink-muted">Sea Salt &amp; Paper · 線上 2–4 人</p>
        <p className="mt-3 flex items-center justify-center gap-2 text-sm text-ink-muted">
          <span data-testid="account-name">{account.name}</span>
          <button type="button" data-testid="logout" onClick={onLogout} className="min-h-11 rounded-lg px-3 text-accent underline-offset-2 hover:underline">
            登出
          </button>
        </p>
      </header>

      <section className="space-y-2 rounded-2xl bg-surface p-5 shadow-sm">
        <label htmlFor="nickname" className="block text-sm font-medium text-ink">
          暱稱（1–{NICKNAME_MAX} 字）
        </label>
        <input
          id="nickname"
          data-testid="nickname"
          value={nickname}
          onChange={(e) => changeNickname(e.target.value)}
          maxLength={NICKNAME_MAX * 2}
          autoComplete="nickname"
          className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          placeholder="輸入你的暱稱"
        />
        {!nameOk && nickname.length > 0 && <p className="text-xs text-rose-600">暱稱需為 1–{NICKNAME_MAX} 字</p>}
      </section>

      <section className="space-y-4 rounded-2xl bg-surface p-5 shadow-sm">
        <button
          type="button"
          data-testid="create-room"
          onClick={create}
          disabled={!nameOk || busy}
          className="w-full rounded-lg bg-accent px-4 py-3 font-semibold text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-muted"
        >
          建立房間
        </button>
        <div className="flex items-center gap-3 text-xs text-ink-muted">
          <span className="h-px flex-1 bg-line" />或<span className="h-px flex-1 bg-line" />
        </div>
        <form onSubmit={join} className="flex gap-2">
          <input
            data-testid="room-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={ROOM_CODE_LENGTH}
            aria-label="房號"
            placeholder="房號"
            className="min-h-11 w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-center font-mono text-lg uppercase tracking-widest focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
          <button
            type="submit"
            data-testid="join-room"
            disabled={!nameOk || busy || code.trim().length === 0}
            className="min-h-11 rounded-lg bg-emerald-600 px-5 py-2 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-muted"
          >
            加入
          </button>
        </form>
      </section>

      <section data-testid="solo" className="space-y-3 rounded-2xl bg-surface p-5 shadow-sm">
        <h2 className="font-semibold text-heading">單人遊戲：和 AI 對戰</h2>
        <div className="grid grid-cols-3 gap-2">
          {SOLO_AI_COUNTS.map((n) => (
            <button
              key={n}
              type="button"
              data-testid={`solo-${n}`}
              onClick={() => playSolo(n)}
              disabled={!nameOk || busy}
              className="min-h-11 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink transition hover:bg-accent/10 disabled:cursor-not-allowed disabled:text-ink-muted"
            >
              {n} 個 AI
            </button>
          ))}
        </div>
      </section>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
    </main>
  )
}
