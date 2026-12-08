/**
 * 大廳票證驗證（worker/lobby-ticket.ts）：用測試產生的 ES256 金鑰簽票，驗 JWKS、aud、時效、帳號與 jti 格式。
 */
import { describe, expect, it, vi } from 'vitest'
import {
  createLobbyVerifier,
  jwksFetcher,
  lobbyPlayerName,
  TicketError,
  verifyTicket,
  type LobbyJwk,
} from './lobby-ticket'

const ISSUER = 'http://lobby.test'
const KID = 'test-key'
const GAME = 'sea-salt-paper'

const b64url = (input: string | Uint8Array) => Buffer.from(input).toString('base64url')
const now = () => Math.floor(Date.now() / 1000)

interface Keys {
  privateKey: CryptoKey
  jwks: LobbyJwk[]
}

async function makeKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  return { privateKey: pair.privateKey, jwks: [{ ...jwk, kid: KID }] }
}

async function sign(privateKey: CryptoKey, payload: object, header: object = { alg: 'ES256', typ: 'JWT', kid: KID }): Promise<string> {
  const head = b64url(JSON.stringify(header))
  const body = b64url(JSON.stringify(payload))
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(`${head}.${body}`))
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`
}

const basePayload = (overrides: Record<string, unknown> = {}) => ({
  iss: ISSUER,
  sub: 'user-123',
  aud: GAME,
  name: '王小明',
  jti: 'ticket-1',
  iat: now(),
  exp: now() + 300,
  ...overrides,
})

const verifyWith = (keys: Keys, ticket: unknown) =>
  verifyTicket(ticket, { issuer: ISSUER, audience: GAME, keys: async () => keys.jwks })

async function rejects(payloadOrTicket: object | string, message: string, tamper = false): Promise<void> {
  const keys = await makeKeys()
  let ticket = typeof payloadOrTicket === 'string' ? payloadOrTicket : await sign(keys.privateKey, payloadOrTicket)
  if (tamper) {
    const [head, , sig] = ticket.split('.')
    ticket = `${head}.${b64url(JSON.stringify(basePayload({ sub: 'someone-else' })))}.${sig}`
  }
  const error = await verifyWith(keys, ticket).catch(e => e)
  expect(error).toBeInstanceOf(TicketError)
  expect(error.message).toBe(message)
}

describe('verifyTicket', () => {
  it('有效票證：回傳帳號、暱稱、jti 與到期時間（含 30 秒時鐘誤差）', async () => {
    const keys = await makeKeys()
    const payload = basePayload()
    expect(await verifyWith(keys, await sign(keys.privateKey, payload))).toEqual({
      id: 'user-123',
      name: '王小明',
      ticket: { id: 'ticket-1', expiresAt: payload.exp + 30 },
    })
  })

  it('aud 陣列含本遊戲：接受', async () => {
    const keys = await makeKeys()
    expect((await verifyWith(keys, await sign(keys.privateKey, basePayload({ aud: ['memory', GAME] })))).id).toBe('user-123')
  })

  it('[S2-2] 票證給別款遊戲：拒絕', () => rejects(basePayload({ aud: 'love-letter' }), '票證不是給這款遊戲的'))
  it('[S2-2] 竄改 payload：簽章無效', () => rejects(basePayload(), '票證簽章無效', true))
  it('[S2-2] 過期票證：拒絕', () => rejects(basePayload({ iat: now() - 900, exp: now() - 600 }), '票證已過期'))
  it('缺 exp：視為過期', () => rejects(basePayload({ exp: undefined }), '票證已過期'))
  it('簽發時間在未來：拒絕', () => rejects(basePayload({ iat: now() + 600 }), '票證時間無效'))
  it('簽發者不符：拒絕', () => rejects(basePayload({ iss: 'https://evil.test' }), '票證簽發者不符'))
  it('帳號 id 含非法字元：拒絕', () => rejects(basePayload({ sub: '../admin' }), '票證帳號格式不符'))
  it('缺帳號：拒絕', () => rejects(basePayload({ sub: '' }), '票證帳號格式不符'))
  it('缺 jti：拒絕', () => rejects(basePayload({ jti: undefined }), '票證缺少編號'))
  it('jti 含非法字元：拒絕', () => rejects(basePayload({ jti: 'a/b' }), '票證缺少編號'))
  it('不是 JWT：格式錯誤', () => rejects('not-a-ticket', '票證格式錯誤'))
  it('header 不是 JSON：格式錯誤', () => rejects('bm90LWpzb24.e30.c2ln', '票證格式錯誤'))
  it('不是字串或超過 4096 字：格式錯誤', async () => {
    const keys = await makeKeys()
    await expect(verifyWith(keys, undefined)).rejects.toThrow('票證格式錯誤')
    await expect(verifyWith(keys, `${'a'.repeat(4096)}.b.c`)).rejects.toThrow('票證格式錯誤')
  })

  it('演算法不是 ES256：拒絕', async () => {
    const keys = await makeKeys()
    await expect(verifyWith(keys, await sign(keys.privateKey, basePayload(), { alg: 'none', kid: KID }))).rejects.toThrow('票證演算法不符')
  })

  it('找不到公鑰 kid：拒絕', async () => {
    const keys = await makeKeys()
    await expect(verifyWith(keys, await sign(keys.privateKey, basePayload(), { alg: 'ES256', kid: 'other' }))).rejects.toThrow('找不到對應的大廳公鑰')
  })

  it('用另一把私鑰簽：簽章無效', async () => {
    const [keys, other] = await Promise.all([makeKeys(), makeKeys()])
    await expect(verifyWith(keys, await sign(other.privateKey, basePayload()))).rejects.toThrow('票證簽章無效')
  })

  it('大廳換鑰匙：快取裡沒有票證的 kid 時重取一次公鑰', async () => {
    const [oldKeys, newKeys] = await Promise.all([makeKeys(), makeKeys()])
    const rotated = newKeys.jwks.map(k => ({ ...k, kid: 'new-key' }))
    const requests: boolean[] = []
    const keys = async (refresh = false) => {
      requests.push(refresh)
      return refresh ? rotated : oldKeys.jwks
    }
    const ticket = await sign(newKeys.privateKey, basePayload(), { alg: 'ES256', typ: 'JWT', kid: 'new-key' })
    expect((await verifyTicket(ticket, { issuer: ISSUER, audience: GAME, keys })).id).toBe('user-123')
    expect(requests).toEqual([false, true])
  })
})

describe('jwksFetcher', () => {
  const response = (ok: boolean, status: number, body: unknown) => ({ ok, status, json: async () => body })

  it('連線失敗', async () => {
    const error = await jwksFetcher(ISSUER, async () => { throw new Error('ECONNREFUSED') })().catch(e => e)
    expect(error).toBeInstanceOf(TicketError)
    expect(error.message).toBe('無法取得大廳公鑰（連線失敗）')
  })

  it('HTTP 錯誤、格式錯誤與 10 分鐘快取', async () => {
    await expect(jwksFetcher(ISSUER, async () => response(false, 503, null))()).rejects.toThrow('無法取得大廳公鑰（HTTP 503）')
    await expect(jwksFetcher(ISSUER, async () => response(true, 200, {}))()).rejects.toThrow('無法取得大廳公鑰（格式錯誤）')
    let calls = 0
    const good = jwksFetcher(ISSUER, async () => {
      calls += 1
      return response(true, 200, { keys: [{ kid: KID }] })
    })
    await good()
    await good()
    expect(calls).toBe(1)
    await good(true)
    expect(calls).toBe(1)
  })

  it('refresh 在快取超過 1 分鐘後重取', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const keys = jwksFetcher(ISSUER, async () => {
        calls += 1
        return response(true, 200, { keys: [{ kid: `k${calls}` }] })
      })
      await keys()
      vi.advanceTimersByTime(61_000)
      expect((await keys()).map(k => k.kid)).toEqual(['k1'])
      expect((await keys(true)).map(k => k.kid)).toEqual(['k2'])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('createLobbyVerifier', () => {
  it('以 origin 當簽發者並去掉結尾斜線；缺名稱時用預設值', async () => {
    const keys = await makeKeys()
    const verifier = createLobbyVerifier(`${ISSUER}/`, GAME, async url => {
      expect(url).toBe(`${ISSUER}/.well-known/jwks.json`)
      return { ok: true, status: 200, json: async () => ({ keys: keys.jwks }) }
    })
    expect(verifier.issuer).toBe(ISSUER)
    expect((await verifier.verify(await sign(keys.privateKey, basePayload()))).name).toBe('王小明')
    expect((await verifier.verify(await sign(keys.privateKey, basePayload({ name: '  ' })))).name).toBe('大廳玩家')
  })

  it('預設 audience 是 sea-salt-paper', async () => {
    const keys = await makeKeys()
    const verifier = createLobbyVerifier(ISSUER, undefined, async () => ({ ok: true, status: 200, json: async () => ({ keys: keys.jwks }) }))
    await expect(verifier.verify(await sign(keys.privateKey, basePayload({ aud: 'auto-chess' })))).rejects.toThrow('票證不是給這款遊戲的')
    expect((await verifier.verify(await sign(keys.privateKey, basePayload()))).id).toBe('user-123')
  })
})

describe('lobbyPlayerName', () => {
  it('依字元截斷，大廳暱稱超過 12 字截成 12 字', () => {
    expect(lobbyPlayerName('王小明')).toBe('王小明')
    expect(lobbyPlayerName('😀😀😀', 2)).toBe('😀😀')
    expect(lobbyPlayerName('一二三四五六七八九十'.repeat(3))).toBe('一二三四五六七八九十一二')
  })
})
