/// <reference lib="dom" />
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Page, Route } from '@playwright/test'
import { EMULATOR_PROJECT_ID, FIRESTORE_EMULATOR } from '../../src/firebase/emulator'
import { placeGame, readRoom } from '../e2e/admin'
import { expect, test, createRoom, joinRoom, openHome } from '../e2e/helpers'

const LOBBY = process.env.LOBBY_ORIGIN ?? 'http://localhost:8797'
const OUT = 'docs/screenshots/lobby-sso'
const DOCS = `http://${FIRESTORE_EMULATOR.host}:${FIRESTORE_EMULATOR.port}/v1/projects/${EMULATOR_PROJECT_ID}/databases/(default)/documents`
const RUN = Date.now().toString(36)
const PASSWORD = 'salt-paper-2026'

interface LobbyAccount {
  name: string
  email: string
}

const account = (name: string, tag: string): LobbyAccount => ({ name, email: `${tag}-${RUN}@example.test` })

mkdirSync(OUT, { recursive: true })
const evidence: Record<string, unknown> = { run: RUN }

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true })
}

/** 在大廳登入頁註冊；大廳只會導回 https://*.yanchen.app，本機會停在大廳首頁 */
async function registerOnLobby(page: Page, user: LobbyAccount, shotName?: string): Promise<void> {
  await expect(page).toHaveURL(/\/login(\.html)?(\?|$)/)
  await page.locator('#tab-register').click()
  const form = page.locator('#form-register')
  await form.locator('input[name=name]').fill(user.name)
  await form.locator('input[name=email]').fill(user.email)
  await form.locator('input[name=password]').fill(PASSWORD)
  if (shotName) await shot(page, shotName)
  await form.locator('button[type=submit]').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
}

async function enterWithLobby(page: Page, user: LobbyAccount): Promise<void> {
  const enter = page.getByTestId('lobby-enter')
  await expect(enter).toHaveText(`以大廳帳號「${user.name}」進入`)
  await enter.click()
  await expect(page.getByTestId('account-name')).toHaveText(`「${user.name}」`)
}

/** 從頁面的 Firebase Auth 持久層讀目前帳號的 uid 與 ID token */
function currentAuth(page: Page): Promise<{ uid: string; idToken: string; isAnonymous: boolean } | null> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('firebaseLocalStorageDb')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const req = open.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll()
          req.onsuccess = () => {
            type StoredUser = { uid: string; isAnonymous: boolean; stsTokenManager?: { accessToken: string } }
            const user = (req.result as { value: StoredUser }[]).map((r) => r.value).find((v) => v?.stsTokenManager)
            resolve(user?.stsTokenManager ? { uid: user.uid, idToken: user.stsTokenManager.accessToken, isAnonymous: user.isAnonymous } : null)
          }
          req.onerror = () => reject(req.error)
        }
      }),
  )
}

async function uidOf(page: Page): Promise<string> {
  const auth = await currentAuth(page)
  if (!auth) throw new Error('頁面沒有 Firebase 登入資料')
  return auth.uid
}

async function rest(method: string, path: string, idToken: string, body?: unknown) {
  const res = await fetch(`${DOCS}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, error: res.ok ? null : ((JSON.parse(text) as { error?: { status?: string } }).error?.status ?? text.slice(0, 120)) }
}

function seat(page: Page, name: string) {
  return page.getByTestId('player').filter({ has: page.getByTestId('player-name').getByText(name, { exact: true }) })
}

test('大廳帳號登入、三人完整對局、權限、錯票與登出', async ({ browser }) => {
  const ming = account('大廳阿明', 'ming')
  const hua = account('大廳小花', 'hua')
  const mallory = account('大廳試錯', 'mallory')

  // 1. 訪客一打開就能玩，並看到登入大廳的入口
  const guest = await openHome(browser)
  await expect(guest.getByTestId('account-guest')).toBeVisible()
  await expect(guest.getByTestId('lobby-login')).toHaveText('登入遊戲王大廳帳號')
  await shot(guest, '01-guest-home')
  const guestUid = await uidOf(guest)

  // 2. 阿明從遊戲按「登入遊戲王大廳帳號」→ 大廳註冊 → 回遊戲以大廳帳號進入
  const a = await openHome(browser)
  const aGuestUid = await uidOf(a)
  await a.getByTestId('lobby-login').click()
  await registerOnLobby(a, ming, '02-lobby-register')
  await a.goto('./')
  await expect(a.getByTestId('lobby-enter')).toBeVisible()
  await shot(a, '03-lobby-enter-button')
  await enterWithLobby(a, ming)
  await expect(a.getByTestId('nickname')).toHaveValue(ming.name)
  await shot(a, '04-lobby-signed-in')
  const aUid = await uidOf(a)
  expect(aUid).toMatch(/^lobby-/)
  expect(aUid).not.toBe(aGuestUid)

  // 3. 小花也用大廳帳號
  const b = await openHome(browser)
  await b.goto(`${LOBBY}/login.html`)
  await registerOnLobby(b, hua)
  await b.goto(new URL('./', test.info().project.use.baseURL).href)
  await enterWithLobby(b, hua)
  const bUid = await uidOf(b)
  expect(bUid).toMatch(/^lobby-/)

  // 4. 阿明開房，小花與訪客加入；等待室標出大廳帳號
  const code = await createRoom(a, ming.name)
  await joinRoom(b, hua.name, code)
  await expect(b.getByTestId('lobby-code')).toHaveText(code)
  await joinRoom(guest, '訪客小海', code)
  await expect(guest.getByTestId('lobby-code')).toHaveText(code)
  await expect(guest.getByTestId('player')).toHaveCount(3)
  await expect(seat(guest, ming.name).getByTestId('lobby-badge')).toBeVisible()
  await expect(seat(guest, hua.name).getByTestId('lobby-badge')).toBeVisible()
  await expect(seat(guest, '訪客小海').getByTestId('lobby-badge')).toHaveCount(0)
  await shot(guest, '05-waiting-room-badges')
  const waiting = await readRoom(code)
  expect(waiting.playerUids).toEqual([aUid, bUid, guestUid])
  expect(waiting.hostId).toBe(aUid)

  // 5. 開局後三人各走一回合（排好牌面，動作全從畫面操作）
  await a.getByTestId('start-game').click()
  for (const page of [a, b, guest]) await expect(page.getByTestId('game-status')).toHaveText('遊戲進行中')
  await placeGame(code, { phase: 'draw', current: 0, hands: [['crab-2'], [], []], discards: [['crab-1'], []] })
  await expect(a.getByTestId('action-take-0')).toBeEnabled()
  await shot(a, '06-game-start-lobby-host')

  await a.getByTestId('action-take-0').click()
  await a.locator('[data-testid="hand-card"][data-card-id="crab-1"]').click()
  await a.locator('[data-testid="hand-card"][data-card-id="crab-2"]').click()
  await a.getByTestId('play-duo').click()
  await expect(seat(guest, ming.name).getByTestId('player-field').locator('[data-card-id]')).toHaveCount(2)
  await a.getByTestId('end-turn').click()

  await expect(b.getByTestId('turn-text')).toHaveText(/^輪到你/)
  await b.getByTestId('action-draw').click()
  await b.getByTestId('drawn-card').first().click()
  await b.getByTestId('discard-to-0').click()
  await expect(b.getByTestId('hand-count')).toHaveText('1')
  await b.getByTestId('end-turn').click()

  await expect(guest.getByTestId('turn-text')).toHaveText(/^輪到你/)
  await guest.getByTestId('action-draw').click()
  await guest.getByTestId('drawn-card').first().click()
  await guest.getByTestId('discard-to-1').click()
  await expect(guest.getByTestId('hand-count')).toHaveText('1')
  await shot(guest, '07-guest-turn')
  await guest.getByTestId('end-turn').click()
  await expect(a.getByTestId('turn-text')).toHaveText(/^輪到你/)
  await shot(b, '08-lobby-player-view')
  const afterTurns = await readRoom(code)
  evidence.afterTurns = { round: afterTurns.game?.round, version: afterTurns.version, fields: afterTurns.game?.players.map((p) => [p.id, p.field.length, p.hand.length]) }

  // 6. 終局：阿明總分 33，手上 5 張貝殼（8 分）宣告 STOP，達 35 分結束
  await placeGame(code, {
    phase: 'actions',
    current: 0,
    scores: [33, 12, 10],
    hands: [['shell-1', 'shell-2', 'shell-3', 'shell-4', 'shell-5'], ['crab-1'], ['fish-1']],
  })
  await a.getByTestId('declare-stop').click()
  for (const page of [a, b, guest]) {
    await expect(page.getByTestId('game-status')).toHaveText('遊戲已結束')
    await expect(page.getByTestId('winner')).toHaveText(`${ming.name} 獲勝`)
  }
  await shot(guest, '09-game-over-guest')
  await shot(a, '10-game-over-lobby-host')
  const finished = await readRoom(code)
  evidence.finished = { code, status: finished.status, gameStatus: finished.game?.status, scores: finished.game?.players.map((p) => [p.id, p.name, p.score]) }

  // 7. 伺服器權限：另開一桌只有兩位訪客，小花（大廳帳號、非成員）直接打 Firestore 被拒
  const d = await openHome(browser)
  const e = await openHome(browser)
  const privateCode = await createRoom(d, '訪客甲')
  await joinRoom(e, '訪客乙', privateCode)
  await expect(e.getByTestId('lobby-code')).toHaveText(privateCode)
  await d.getByTestId('start-game').click()
  await expect(e.getByTestId('game-status')).toHaveText('遊戲進行中')
  const bAuth = await currentAuth(b)
  const aAuth = await currentAuth(a)
  if (!bAuth || !aAuth) throw new Error('讀不到大廳玩家的 ID token')
  const fakeHostRoom = {
    fields: {
      code: { stringValue: 'FAKE' },
      hostId: { stringValue: aUid },
      status: { stringValue: 'lobby' },
      players: { arrayValue: { values: [{ mapValue: { fields: { uid: { stringValue: aUid }, name: { stringValue: ming.name } } } }] } },
      playerUids: { arrayValue: { values: [{ stringValue: aUid }] } },
      kickedUids: { arrayValue: {} },
      game: { nullValue: null },
      version: { integerValue: '0' },
      updatedAt: { nullValue: null },
    },
  }
  const permissions = {
    nonMemberRead: await rest('GET', `rooms/${privateCode}`, bAuth.idToken),
    nonMemberUpdate: await rest('PATCH', `rooms/${privateCode}?updateMask.fieldPaths=version`, bAuth.idToken, { fields: { version: { integerValue: '99' } } }),
    impersonateHost: await rest('PATCH', 'rooms/FAKE', bAuth.idToken, fakeHostRoom),
    writeOthersPresence: await rest('PATCH', `rooms/${code}/presence/${bUid}`, aAuth.idToken, { fields: { lastSeen: { timestampValue: new Date().toISOString() } } }),
    memberReadOwnRoom: await rest('GET', `rooms/${code}`, bAuth.idToken),
  }
  evidence.permissions = permissions
  expect(permissions.nonMemberRead.status).toBe(403)
  expect(permissions.nonMemberUpdate.status).toBe(403)
  expect(permissions.impersonateHost.status).toBe(403)
  expect(permissions.writeOthersPresence.status).toBe(403)
  expect(permissions.memberReadOwnRoom.status).toBe(200)
  expect((await readRoom(privateCode)).version).not.toBe(99)
  evidence.privateRoom = privateCode

  // 8. 錯誤票證：已登入大廳、但交給遊戲的票證被換掉
  const w = await openHome(browser)
  const wGuestUid = await uidOf(w)
  await w.goto(`${LOBBY}/login.html`)
  await registerOnLobby(w, mallory)
  await w.goto(new URL('./', test.info().project.use.baseURL).href)
  await expect(w.getByTestId('lobby-enter')).toBeVisible()

  const ticketFor = async (aud: string): Promise<string> => {
    const res = await w.context().request.get(`${LOBBY}/api/ticket?aud=${aud}`)
    expect(res.ok()).toBe(true)
    return ((await res.json()) as { ticket: string }).ticket
  }
  const forgeSub = (ticket: string, sub: string): string => {
    const [header, payload, signature] = ticket.split('.') as [string, string, string]
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>
    return [header, Buffer.from(JSON.stringify({ ...claims, sub })).toString('base64url'), signature].join('.')
  }
  const wrongTickets: { name: string; ticket: () => Promise<string>; message: string }[] = [
    { name: '11-wrong-ticket-other-game', ticket: () => ticketFor('chess'), message: '票證不是給這款遊戲的' },
    { name: '12-wrong-ticket-forged-account', ticket: async () => forgeSub(await ticketFor('sea-salt-paper'), aUid.replace(/^lobby-/, '')), message: '票證簽章無效' },
    { name: '13-wrong-ticket-garbage', ticket: async () => 'not-a-ticket', message: '票證格式錯誤' },
  ]
  const ticketResults: Record<string, string> = {}
  for (const wrong of wrongTickets) {
    const ticket = await wrong.ticket()
    await w.route(`${LOBBY}/api/ticket?aud=sea-salt-paper`, (route: Route) =>
      route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': new URL(w.url()).origin, 'access-control-allow-credentials': 'true' }, body: JSON.stringify({ ticket }) }),
    )
    await w.getByTestId('lobby-enter').click()
    await expect(w.getByTestId('account-error')).toHaveText(`大廳帳號登入失敗：${wrong.message}`)
    await expect(w.getByTestId('account-guest')).toBeVisible()
    await shot(w, wrong.name)
    ticketResults[wrong.name] = (await w.getByTestId('account-error').textContent()) ?? ''
    expect(await uidOf(w)).toBe(wGuestUid)
    await w.unroute(`${LOBBY}/api/ticket?aud=sea-salt-paper`)
  }
  evidence.wrongTickets = ticketResults

  // 換回真的票證就能進入，證明前面失敗不是環境問題
  await enterWithLobby(w, mallory)
  expect(await uidOf(w)).toMatch(/^lobby-/)

  // 9. 登出：回到訪客，大廳 session 也清掉；再登入拿回同一個大廳帳號
  await a.goto('./')
  await expect(a.getByTestId('account-name')).toHaveText(`「${ming.name}」`)
  await a.getByTestId('lobby-logout').click()
  await expect(a.getByTestId('account-guest')).toBeVisible()
  await expect(a.getByTestId('lobby-login')).toBeVisible()
  const afterLogout = await currentAuth(a)
  expect(afterLogout?.isAnonymous).toBe(true)
  expect(afterLogout?.uid).not.toBe(aUid)
  await shot(a, '14-logged-out-guest')
  const session = await a.context().request.get(`${LOBBY}/api/session`)
  evidence.sessionAfterLogout = await session.json()

  await a.getByTestId('lobby-login').click()
  await expect(a).toHaveURL(/\/login(\.html)?(\?|$)/)
  await a.locator('#form-login input[name=email]').fill(ming.email)
  await a.locator('#form-login input[name=password]').fill(PASSWORD)
  await a.locator('#form-login button[type=submit]').click()
  await a.waitForURL((url) => !url.pathname.startsWith('/login'))
  await a.goto(new URL('./', test.info().project.use.baseURL).href)
  await enterWithLobby(a, ming)
  expect(await uidOf(a)).toBe(aUid)
  await shot(a, '15-relogin-same-account')

  // 10. 登出後的訪客仍可照常開房
  const solo = await openHome(browser)
  await createRoom(solo, '登出後訪客')
  await expect(solo.getByTestId('lobby-code')).toHaveText(/^[A-Z2-9]{4}$/)

  Object.assign(evidence, { uids: { ming: aUid, hua: bUid, guest: guestUid, mallory: await uidOf(w) }, accounts: { ming, hua, mallory }, code })
  writeFileSync(`${OUT}/roundtrip.json`, `${JSON.stringify(evidence, null, 2)}\n`)
})
