import { useState, type FormEvent } from 'react'
import { describeError, navigate } from '../../app/hooks'
import { ErrorBanner } from '../../app/ErrorBanner'
import type { Account } from '../../services/connection'
import { rooms } from '../../services/rooms'
import type { Card } from '../../engine'
import { CardView } from '../game/CardView'
import { isValidNickname, loadNickname, NICKNAME_MAX, normalizeNickname, saveNickname } from '../../lib/nickname'
import { isRoomCode, normalizeRoomCode, ROOM_CODE_LENGTH } from '../../lib/roomCode'

const SOLO_AI_COUNTS = [1, 2, 3] as const

const SHOWCASE: Card[] = [
  { id: 'showcase-fish', kind: 'fish', color: 'darkBlue' },
  { id: 'showcase-boat', kind: 'boat', color: 'lightBlue' },
  { id: 'showcase-crab', kind: 'crab', color: 'yellow' },
  { id: 'showcase-shell', kind: 'shell', color: 'pink' },
  { id: 'showcase-mermaid', kind: 'mermaid', color: 'white' },
]
const SHOWCASE_TILT = ['-rotate-[10deg] translate-y-3', '-rotate-[5deg]', '', 'rotate-[5deg]', 'rotate-[10deg] translate-y-3'] as const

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
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-4 py-10 desk:grid desk:max-w-[75.75rem] desk:grid-cols-[minmax(0,585fr)_minmax(0,604fr)] desk:content-center desk:gap-x-[22px] desk:gap-y-[16px] desk:px-0">
      <header className="text-center desk:col-start-1 desk:row-span-3 desk:row-start-1 desk:flex desk:flex-col desk:items-center desk:justify-center desk:gap-8 desk:rounded-3xl desk:bg-surface desk:px-11 desk:py-10 desk:shadow-sm">
        <div>
          <h1 className="text-4xl font-bold text-heading desk:text-[96px] desk:leading-none desk:tracking-wide">海鹽與紙</h1>
          <p className="mt-2 text-sm text-ink-muted desk:mt-7 desk:flex desk:items-center desk:gap-4 desk:whitespace-nowrap desk:text-[28px] desk:text-ink">
            <span aria-hidden className="hidden h-px w-11 shrink-0 bg-ink desk:block" />
            Sea Salt &amp; Paper · 線上 2–4 人
            <span aria-hidden className="hidden h-px w-11 shrink-0 bg-ink desk:block" />
          </p>
        </div>
        <ShowcaseFan />
        <p className="mt-3 flex items-center justify-center gap-2 text-sm text-ink-muted desk:mt-0 desk:w-full desk:justify-between desk:gap-8 desk:text-[26px]">
          <span data-testid="account-name" className="desk:flex desk:min-h-[76px] desk:flex-1 desk:items-center desk:gap-4 desk:rounded-2xl desk:bg-line/60 desk:px-6 desk:text-left">
            <svg aria-hidden viewBox="0 0 24 24" className="hidden h-9 w-9 shrink-0 fill-none stroke-current stroke-[1.6] desk:block">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
            </svg>
            {account.name}
          </span>
          <span aria-hidden className="hidden h-10 w-px bg-ink-muted desk:block" />
          <button type="button" data-testid="logout" onClick={onLogout} className="min-h-11 rounded-lg px-3 text-accent underline-offset-2 hover:underline desk:text-[30px] desk:font-semibold desk:underline">
            登出
          </button>
        </p>
      </header>

      <section className="space-y-2 rounded-2xl bg-surface p-5 shadow-sm desk:col-start-2 desk:flex desk:flex-col desk:justify-center desk:min-h-[170px] desk:space-y-4 desk:rounded-3xl desk:px-8">
        <label htmlFor="nickname" className="block text-sm font-medium text-ink desk:text-[26px] desk:font-semibold">
          暱稱（1–{NICKNAME_MAX} 字）
        </label>
        <input
          id="nickname"
          data-testid="nickname"
          value={nickname}
          onChange={(e) => changeNickname(e.target.value)}
          maxLength={NICKNAME_MAX * 2}
          autoComplete="nickname"
          className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base desk:min-h-[62px] desk:rounded-xl desk:px-6 desk:text-[26px] focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          placeholder="輸入你的暱稱"
        />
        {!nameOk && nickname.length > 0 && <p className="text-xs text-rose-600">暱稱需為 1–{NICKNAME_MAX} 字</p>}
      </section>

      <section className="space-y-4 rounded-2xl bg-surface p-5 shadow-sm desk:col-start-2 desk:flex desk:flex-col desk:justify-center desk:min-h-[264px] desk:space-y-5 desk:rounded-3xl desk:px-8">
        <button
          type="button"
          data-testid="create-room"
          onClick={create}
          disabled={!nameOk || busy}
          className="w-full rounded-lg bg-accent px-4 py-3 font-semibold text-on-accent transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-muted desk:min-h-[72px] desk:rounded-xl desk:text-[34px] desk:tracking-widest"
        >
          建立房間
        </button>
        <div className="flex items-center gap-3 text-xs text-ink-muted desk:gap-8 desk:text-[28px] desk:font-semibold">
          <span className="h-px flex-1 bg-line" />或<span className="h-px flex-1 bg-line" />
        </div>
        <form onSubmit={join} className="flex gap-2 desk:gap-4">
          <input
            data-testid="room-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={ROOM_CODE_LENGTH}
            aria-label="房號"
            placeholder="房號"
            className="min-h-11 w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-center font-mono text-lg uppercase tracking-widest focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30 desk:min-h-[64px] desk:rounded-xl desk:text-[28px]"
          />
          <button
            type="submit"
            data-testid="join-room"
            disabled={!nameOk || busy || code.trim().length === 0}
            className="min-h-11 rounded-lg bg-emerald-600 px-5 py-2 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-line disabled:text-ink-muted desk:w-[163px] desk:rounded-xl desk:text-[30px] desk:tracking-widest"
          >
            加入
          </button>
        </form>
      </section>

      <section data-testid="solo" className="space-y-3 rounded-2xl bg-surface p-5 shadow-sm desk:col-start-2 desk:flex desk:flex-col desk:justify-center desk:min-h-[196px] desk:space-y-6 desk:rounded-3xl desk:px-6">
        <h2 className="font-semibold text-heading desk:px-2 desk:text-[36px] desk:font-bold">單人遊戲：和 AI 對戰</h2>
        <div className="grid grid-cols-3 gap-2 desk:gap-3">
          {SOLO_AI_COUNTS.map((n) => (
            <button
              key={n}
              type="button"
              data-testid={`solo-${n}`}
              onClick={() => playSolo(n)}
              disabled={!nameOk || busy}
              className="min-h-11 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink transition hover:bg-accent/10 disabled:cursor-not-allowed disabled:text-ink-muted desk:min-h-[68px] desk:rounded-xl desk:border-2 desk:border-accent desk:text-[30px] desk:font-bold desk:text-heading"
            >
              {n} 個 AI
            </button>
          ))}
        </div>
      </section>

      <div className="desk:col-span-2 desk:empty:hidden">
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
      </div>
    </main>
  )
}

/** 桌機首頁左欄的展示牌扇（純裝飾） */
function ShowcaseFan() {
  return (
    <div aria-hidden className="hidden items-end justify-center desk:flex">
      {SHOWCASE.map((card, i) => (
        <div key={card.id} className={`${i > 0 ? '-ml-2' : ''} ${SHOWCASE_TILT[i]} drop-shadow-md`}>
          <CardView card={card} size="hand" />
        </div>
      ))}
    </div>
  )
}
