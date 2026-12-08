/// <reference lib="dom" />
import { mkdirSync } from 'node:fs'
import type { Browser, Page } from '@playwright/test'
import { placeGame } from '../e2e/admin'
import { expect, test, createRoom, joinRoom, signInToLobby } from '../e2e/helpers'

/** 依 docs/pixel-match/targets/desktop-1440-*.png 佈置同樣的局面，截 1440x900 視窗畫面 */
const OUT = 'docs/pixel-match/local'
const VIEWPORT = { width: 1440, height: 900 }

async function open(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: VIEWPORT })
  const page = await context.newPage()
  await signInToLobby(page)
  await page.goto('./')
  await expect(page.getByTestId('nickname')).toBeVisible()
  return page
}

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/desktop-1440-${name}.png` })
}

test('pixel-match 桌機三畫面', async ({ browser }) => {
  test.setTimeout(180_000)
  mkdirSync(OUT, { recursive: true })

  const host = await open(browser)
  await host.getByTestId('nickname').fill('小鹽')
  await shot(host, 'home')

  const code = await createRoom(host, '小鹽')
  for (const name of ['阿紙', '海風']) await joinRoom(await open(browser), name, code)
  await expect(host.getByTestId('player-name')).toHaveCount(3)
  await host.getByTestId('start-game').click()
  await expect(host.getByTestId('game-status')).toHaveText('遊戲進行中')

  await placeGame(code, {
    phase: 'draw',
    current: 0,
    targetScore: 40,
    scores: [9, 12, 7],
    hands: [
      ['fish-3', 'shell-1', 'octopus-1', 'penguin-1', 'mermaid-1'],
      ['shell-2', 'shell-3', 'shell-4', 'octopus-2'],
      ['octopus-3', 'octopus-4', 'penguin-2', 'penguin-3', 'mermaid-2'],
    ],
    fields: [['crab-5', 'crab-6'], ['fish-1', 'fish-2'], []],
    discards: [['crab-7', 'crab-8', 'crab-1'], ['fish-4', 'fish-5']],
  })
  await expect(host.getByTestId('action-draw')).toBeEnabled()
  await shot(host, 'game')

  await placeGame(code, {
    phase: 'actions',
    current: 0,
    round: 4,
    targetScore: 40,
    scores: [36, 26, 15],
    hands: [
      ['shell-1', 'shell-2', 'shell-3', 'shell-4', 'shell-5', 'mermaid-1'],
      ['fish-1', 'fish-2', 'octopus-3', 'penguin-3'],
      ['shark-1', 'swimmer-1', 'crab-7'],
    ],
  })
  await expect(host.getByTestId('declare-stop')).toBeEnabled()
  await host.getByTestId('declare-stop').click()
  await expect(host.getByTestId('game-over')).toBeVisible()
  await shot(host, 'result')
})
