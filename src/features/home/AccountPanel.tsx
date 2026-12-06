import { useEffect, useState } from 'react'
import { goToLobbyLogin, lobbyLogout, lobbySession, lobbyTicket, type LobbyUser } from '../../app/lobbySdk'
import { signInWithLobbyTicket, signOutUser } from '../../firebase/app'
import { describeLobbyError, isLobbyUid } from '../../lib/lobby'

type LobbyState = { status: 'checking' } | { status: 'unavailable' } | { status: 'ready'; user: LobbyUser | null }

interface AccountPanelProps {
  uid: string
  displayName: string | null
  /** 以大廳帳號登入成功後，用大廳名稱帶入暱稱 */
  onLobbyName: (name: string) => void
}

function useLobbySession(enabled: boolean): LobbyState {
  const [state, setState] = useState<LobbyState>({ status: 'checking' })
  useEffect(() => {
    if (!enabled) return
    let active = true
    lobbySession()
      .then((user) => active && setState({ status: 'ready', user }))
      .catch(() => active && setState({ status: 'unavailable' }))
    return () => {
      active = false
    }
  }, [enabled])
  return state
}

const buttonClass =
  'rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink transition hover:bg-accent/10 disabled:cursor-not-allowed disabled:text-ink-muted'

export function AccountPanel({ uid, displayName, onLobbyName }: AccountPanelProps) {
  const isLobby = isLobbyUid(uid)
  const lobby = useLobbySession(!isLobby)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function enterWithLobby() {
    setBusy(true)
    setError(null)
    try {
      const user = await signInWithLobbyTicket(await lobbyTicket())
      if (user.displayName) onLobbyName(user.displayName)
    } catch (e) {
      setError(`大廳帳號登入失敗：${describeLobbyError(e)}`)
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setBusy(true)
    setError(null)
    try {
      await signOutUser()
    } catch (e) {
      setError(`登出失敗：${describeLobbyError(e)}`)
      setBusy(false)
      return
    }
    try {
      await lobbyLogout()
    } catch (e) {
      // 遊戲已回到訪客身分；大廳 session 沒清掉只影響下次是否自動帶出大廳帳號
      console.warn('大廳登出失敗', e)
    }
    setBusy(false)
  }

  return (
    <section data-testid="account" className="space-y-3 rounded-2xl bg-surface p-5 shadow-sm">
      {isLobby ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-ink">
            大廳帳號<span data-testid="account-name" className="ml-1 font-semibold text-heading">「{displayName ?? '大廳玩家'}」</span>
          </p>
          <button type="button" data-testid="lobby-logout" onClick={() => void logout()} disabled={busy} className={buttonClass}>
            登出
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p data-testid="account-guest" className="text-sm text-ink">
            目前是訪客<span className="ml-1 text-xs text-ink-muted">（換瀏覽器或清除資料後無法回到原本的座位）</span>
          </p>
          <GuestLobbyAction lobby={lobby} busy={busy} onEnter={() => void enterWithLobby()} />
        </div>
      )}
      {error && (
        <p role="alert" data-testid="account-error" className="text-sm text-rose-600">
          {error}
        </p>
      )}
    </section>
  )
}

function GuestLobbyAction({ lobby, busy, onEnter }: { lobby: LobbyState; busy: boolean; onEnter: () => void }) {
  if (lobby.status === 'checking') return <p className="text-xs text-ink-muted">正在確認遊戲王大廳登入狀態…</p>
  if (lobby.status === 'unavailable') return <p className="text-xs text-ink-muted">目前連不到遊戲王大廳，仍可用訪客身分遊玩</p>
  if (!lobby.user) {
    return (
      <button type="button" data-testid="lobby-login" onClick={() => void goToLobbyLogin()} className={`w-full ${buttonClass}`}>
        登入遊戲王大廳帳號
      </button>
    )
  }
  return (
    <button type="button" data-testid="lobby-enter" onClick={onEnter} disabled={busy} className={`w-full ${buttonClass}`}>
      {busy ? '正在登入…' : `以大廳帳號「${lobby.user.name}」進入`}
    </button>
  )
}
