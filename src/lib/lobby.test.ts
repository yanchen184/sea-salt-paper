import { FirebaseError } from 'firebase/app'
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOBBY_ORIGIN, describeLobbyError, isLobbyUid, lobbyNickname, lobbyOrigin } from './lobby'

describe('lobbyOrigin', () => {
  it('未設定或空白時用正式大廳', () => {
    expect(lobbyOrigin(undefined)).toBe(DEFAULT_LOBBY_ORIGIN)
    expect(lobbyOrigin('  ')).toBe(DEFAULT_LOBBY_ORIGIN)
  })
  it('去掉結尾斜線', () => {
    expect(lobbyOrigin('http://localhost:8797/')).toBe('http://localhost:8797')
  })
})

describe('isLobbyUid', () => {
  it('只認 lobby- 前綴', () => {
    expect(isLobbyUid('lobby-abc')).toBe(true)
    expect(isLobbyUid('ai-1')).toBe(false)
    expect(isLobbyUid('xLobby-abc')).toBe(false)
  })
})

describe('lobbyNickname', () => {
  it('去頭尾空白並截到 12 字', () => {
    expect(lobbyNickname('  阿明  ')).toBe('阿明')
    expect(lobbyNickname('一二三四五六七八九十甲乙丙')).toBe('一二三四五六七八九十甲乙')
  })
  it('emoji 以字元計算，不會切壞', () => {
    expect([...lobbyNickname('🐟'.repeat(13))]).toHaveLength(12)
  })
  it('沒有名稱時回空字串', () => {
    expect(lobbyNickname(null)).toBe('')
    expect(lobbyNickname('   ')).toBe('')
  })
})

describe('describeLobbyError', () => {
  it('lobbyLogin 拒絕時顯示伺服器原因', () => {
    expect(describeLobbyError(new FirebaseError('functions/unauthenticated', '票證不是給這款遊戲的'))).toBe('票證不是給這款遊戲的')
  })
  it('去掉 SDK 附加的 HTTP 狀態碼', () => {
    expect(describeLobbyError(new FirebaseError('functions/unauthenticated', '票證簽章無效 [401]'))).toBe('票證簽章無效')
  })
  it('登入服務錯誤給通用訊息，不外洩內部訊息', () => {
    expect(describeLobbyError(new FirebaseError('functions/internal', 'stack trace'))).toBe('登入服務暫時無法使用，請稍後再試')
  })
  it('大廳 SDK 錯誤顯示大廳給的原因', () => {
    const error = Object.assign(new Error('請先登入。'), { status: 401 })
    expect(describeLobbyError(error)).toBe('請先登入。')
  })
  it('其他錯誤視為連不到大廳', () => {
    expect(describeLobbyError(new TypeError('Failed to fetch'))).toBe('無法連到遊戲王大廳，請稍後再試')
  })
})
