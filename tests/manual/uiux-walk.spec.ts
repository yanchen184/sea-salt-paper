/// <reference lib="dom" />
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Browser, Page } from '@playwright/test'
import { placeGame } from '../e2e/admin'
import { expect, test, createRoom, joinRoom, signInToLobby } from '../e2e/helpers'

interface Viewport {
  name: string
  width: number
  height: number
  mobile: boolean
}

const VIEWPORTS: Viewport[] = [
  { name: 'desktop-1440', width: 1440, height: 900, mobile: false },
  { name: 'phone-390', width: 390, height: 844, mobile: true },
]

interface SmallTarget {
  shot: string
  testId: string
  text: string
  width: number
  height: number
}

async function open(browser: Browser, vp: Viewport): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile })
  const page = await context.newPage()
  await signInToLobby(page)
  await page.goto('./')
  await expect(page.getByTestId('nickname')).toBeVisible()
  return page
}

/** 可點元素中寬或高小於 44px 的清單 */
async function smallTargets(page: Page, shot: string): Promise<SmallTarget[]> {
  const found = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input, select, [role="button"]'))
      .filter((el) => el.offsetParent !== null && !(el as HTMLButtonElement).disabled)
      // 包在 label 裡的勾選框與單選鈕，可點區是整個 label
      .map((el) => (el instanceof HTMLInputElement && /^(checkbox|radio)$/.test(el.type) ? (el.closest('label') ?? el) : el))
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      // 小於 44px，或超出視窗而捲不到（被裁切）
      .filter(({ box }) => {
        const doc = document.scrollingElement ?? document.documentElement
        const reachableBottom = Math.max(innerHeight, doc.scrollHeight)
        return box.width > 0 && (box.width < 44 || box.height < 44 || box.bottom + scrollY > reachableBottom + 1 || box.right > innerWidth + 1)
      })
      .map(({ el, box }) => ({
        testId: el.dataset.testid ?? (el.closest('[data-testid]') as HTMLElement | null)?.dataset.testid ?? '',
        text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 20),
        width: Math.round(box.width),
        height: Math.round(box.height),
      })),
  )
  return found.map((t) => ({ shot, ...t }))
}

for (const vp of VIEWPORTS) {
  test(`UIUX 走一整局：${vp.name}`, async ({ browser }) => {
    test.setTimeout(180_000)
    const out = `docs/uiux/${vp.name}`
    mkdirSync(`${out}/viewport`, { recursive: true })
    const small: SmallTarget[] = []
    const shot = async (page: Page, name: string): Promise<void> => {
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${out}/${name}.png`, fullPage: true })
      await page.screenshot({ path: `${out}/viewport/${name}.png` })
      small.push(...(await smallTargets(page, name)))
    }

    const host = await open(browser, vp)
    await shot(host, '01-home')
    await host.getByTestId('nickname').fill('小鹽')
    await host.getByTestId('room-code').fill('ZZZZ')
    await host.getByTestId('join-room').click()
    await expect(host.getByRole('alert')).toBeVisible()
    await shot(host, '02-join-error')

    const code = await createRoom(host, '小鹽')
    const guest = await open(browser, vp)
    await joinRoom(guest, '阿紙', code)
    await expect(host.getByTestId('player-name')).toHaveCount(2)
    await shot(host, '03-lobby-host')
    await shot(guest, '04-lobby-guest')

    await host.getByTestId('start-game').click()
    for (const page of [host, guest]) await expect(page.getByTestId('game-status')).toHaveText('遊戲進行中')
    await placeGame(code, {
      phase: 'draw',
      current: 0,
      hands: [['fish-1', 'shell-1', 'octopus-1'], ['crab-3', 'boat-2']],
      discards: [['crab-1'], ['shark-2']],
      deck: ['mermaid-1', 'fish-2', 'crab-2', 'boat-1', 'shell-2', 'shell-3', 'swimmer-1', 'shark-1'],
    })
    await expect(host.getByTestId('action-draw')).toBeEnabled()
    await shot(host, '05-my-turn')
    await shot(guest, '06-waiting')
    await host.getByTestId('action-draw').click()
    await expect(host.getByTestId('drawn-choice')).toBeVisible()
    await shot(host, '07-drawn-choice')
    await host.locator('[data-testid="drawn-card"][data-card-id="fish-2"]').click()
    await host.getByTestId('discard-to-0').click()
    await host.locator('[data-testid="hand-card"][data-card-id="fish-1"]').click()
    await host.locator('[data-testid="hand-card"][data-card-id="fish-2"]').click()
    await shot(host, '08-select-pair')
    await host.getByTestId('play-duo').click()
    await expect(host.getByTestId('hand-count')).toHaveText('3')

    // 牌最多的情況：手牌 10 張、雙方場上各有多組對子、抽牌後待選
    await placeGame(code, {
      phase: 'draw',
      current: 0,
      hands: [['fish-3', 'fish-4', 'fish-5', 'fish-6', 'shell-1', 'shell-2', 'shell-3', 'shell-4', 'octopus-1', 'penguin-1'], ['crab-5']],
      fields: [['crab-1', 'crab-2', 'boat-1', 'boat-2', 'fish-1', 'fish-2'], ['crab-3', 'crab-4', 'shark-1', 'swimmer-1']],
      discards: [['crab-6'], ['shark-2']],
      deck: ['mermaid-1', 'fish-7', 'crab-7', 'boat-3', 'shell-5'],
    })
    await expect(host.getByTestId('action-draw')).toBeEnabled()
    await host.getByTestId('action-draw').click()
    await expect(host.getByTestId('drawn-choice')).toBeVisible()
    await shot(host, '08b-crowded-drawn-choice')

    await placeGame(code, {
      phase: 'actions',
      current: 0,
      hands: [['shell-1', 'shell-2', 'shell-3', 'shell-4', 'shell-5'], ['crab-1', 'fish-1', 'mermaid-1']],
    })
    await expect(host.getByTestId('declare-stop')).toBeEnabled()
    await shot(host, '09-can-declare')
    await host.getByTestId('declare-stop').click()
    await expect(host.getByTestId('round-result')).toBeVisible()
    await shot(host, '10-round-result-host')
    await shot(guest, '11-round-result-guest')
    await host.getByTestId('next-round').click()
    await expect(host.getByTestId('round-result')).toHaveCount(0)

    const finishGame = async (): Promise<void> => {
      await placeGame(code, { phase: 'actions', current: 0, scores: [36, 21], hands: [['shell-1', 'shell-2', 'shell-3', 'shell-4', 'shell-5'], ['crab-1']] })
      await expect(host.getByTestId('declare-stop')).toBeEnabled()
      await host.getByTestId('declare-stop').click()
      await expect(host.getByTestId('game-over')).toBeVisible()
    }
    await finishGame()
    await shot(host, '12-game-over-host')
    await shot(guest, '13-game-over-guest')

    await host.getByTestId('play-again').click()
    for (const page of [host, guest]) await expect(page.getByTestId('game-status')).toHaveText('遊戲進行中')
    await shot(host, '14-play-again')

    await finishGame()
    await host.getByTestId('leave-room').click()
    await expect(host.getByTestId('nickname')).toBeVisible()
    await shot(host, '15-back-home')

    writeFileSync(`${out}/small-targets.json`, `${JSON.stringify(small, null, 2)}\n`)
  })
}
