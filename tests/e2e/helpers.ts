import { expect, test as base, type Browser, type Page } from '@playwright/test'

export { expect }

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

import { LOBBY_ORIGIN as LOBBY } from './ports'
let accounts = 0

/** 開一個新瀏覽器、登入測試大廳，再進遊戲首頁 */
export async function openHome(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await signInToLobby(page)
  await page.goto('./')
  await expect(page.getByTestId('nickname')).toBeVisible()
  return page
}

/** 在測試大廳註冊一個新帳號，這個瀏覽器 context 之後就帶著大廳的登入 cookie */
export async function signInToLobby(page: Page): Promise<void> {
  await page.goto(`${LOBBY}/sdk/yc-game-auth.js`)
  const id = `${Date.now().toString(36)}-${++accounts}`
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
