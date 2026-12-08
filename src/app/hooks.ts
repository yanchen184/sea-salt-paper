import { useEffect, useState } from 'react'
import { RoomError } from '../rooms/types'
import type { Account } from '../services/connection'
import { describeLobbyError, lobbySession } from '../services/lobby'
import { rooms } from '../services/rooms'
import { isRoomCode, normalizeRoomCode } from '../lib/roomCode'

export type Route = { name: 'home' } | { name: 'room'; code: string }

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return ''
  }
}

function parseHash(hash: string): Route {
  const match = hash.match(/^#\/room\/([^/]+)$/)
  const code = match?.[1] ? normalizeRoomCode(decodeSegment(match[1])) : ''
  return isRoomCode(code) ? { name: 'room', code } : { name: 'home' }
}

export function navigate(route: Route): void {
  window.location.hash = route.name === 'room' ? `#/room/${route.code}` : '#/'
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash))
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

export type SessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'ready'; account: Account }
  | { status: 'error'; message: string }

/** 讀大廳登入狀態；已登入就用大廳票證連上對局伺服器 */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>({ status: 'loading' })
  useEffect(() => {
    let cancelled = false
    const settle = (next: SessionState) => !cancelled && setState(next)
    async function load() {
      let user
      try {
        user = await lobbySession()
      } catch (error) {
        return settle({ status: 'error', message: describeLobbyError(error) })
      }
      if (!user) return settle({ status: 'anonymous' })
      try {
        settle({ status: 'ready', account: await rooms.connect() })
      } catch (error) {
        settle({ status: 'error', message: describeError(error) })
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])
  return state
}

export function describeError(error: unknown): string {
  if (error instanceof RoomError) return error.message
  if (error instanceof Error && error.message) return error.message
  return '發生錯誤，請再試一次'
}
