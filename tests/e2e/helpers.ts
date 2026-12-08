import { readFileSync } from 'node:fs'
import { expect, test as base, type Browser, type Page } from '@playwright/test'
import { LOBBY_ORIGIN as LOCAL_LOBBY } from './ports'

export { expect }

const LOBBY = process.env.LIVE_LOBBY_ORIGIN ?? LOCAL_LOBBY

/** 每個測試結束時關掉這個測試開的所有瀏覽器 context */
export const test = base.extend<{ closeContexts: void }>({
  closeContexts: [
    async ({ browser }, use) => {
      await use()
      await Promise.all(browser.contexts().map((context) => context.close()))
    },
    { auto: true },
  ],
})

let accounts = 0

/** 開一個新瀏覽器、登入測試大廳，再進遊戲首頁 */
export async function openHome(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await signInToLobby(page)
  await page.goto('./')
  await expect(page.getByTestId('nickname')).toBeVisible()
  return page
}

interface LobbyAccount {
  email: string
  password: string
}

/** LIVE_ACCOUNTS_FILE 指向 { a: {email,password}, b: {...} } 時，依序登入既有帳號而不註冊新帳號 */
function liveAccount(index: number): LobbyAccount | null {
  const file = process.env.LIVE_ACCOUNTS_FILE
  if (!file) return null
  const all = Object.values(JSON.parse(readFileSync(file, 'utf8')) as Record<string, LobbyAccount>)
  return all[(index - 1) % all.length]
}

/** 登入大廳：有 LIVE_ACCOUNTS_FILE 用既有帳號登入，否則在測試大廳註冊新帳號；之後這個 context 帶著大廳的登入 cookie */
export async function signInToLobby(page: Page): Promise<void> {
  await page.goto(`${LOBBY}/sdk/yc-game-auth.js`)
  const existing = liveAccount(++accounts)
  if (existing) {
    const status = await page.evaluate(
      async (body) => (await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status,
      { email: existing.email, password: existing.password },
    )
    expect(status, '大廳登入').toBe(200)
    return
  }
  const id = `${Date.now().toString(36)}-${accounts}`
  const status = await page.evaluate(
    async (body) => (await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status,
    { email: `e2e-${id}@example.test`, name: `玩家${accounts}`, password: 'e2e-password' },
  )
  expect(status).toBe(200)
}

export async function createRoom(page: Page, name: string): Promise<string> {
  await page.getByTestId('nickname').fill(name)
  await page.getByTestId('create-room').click()
  const code = page.getByTestId('lobby-code')
  await expect(code).toHaveText(/^[A-Z2-9]{4}$/)
  return (await code.textContent()) ?? ''
}

export async function joinRoom(page: Page, name: string, code: string): Promise<void> {
  await page.getByTestId('nickname').fill(name)
  await page.getByTestId('room-code').fill(code)
  await page.getByTestId('join-room').click()
}

export function playerNames(page: Page) {
  return page.getByTestId('player-name')
}
