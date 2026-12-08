import { errors, type Page } from '@playwright/test'
import { expect, test, openHome } from '../e2e/helpers'

/** LIVE_SHOTS_DIR 有設才跑：在正式站截三畫面，桌機 1440×900 與手機 390×844 各一張，帳號名稱遮蔽 */
const OUT = process.env.LIVE_SHOTS_DIR
const VIEWPORTS = [
  { prefix: 'desktop-1440', size: { width: 1440, height: 900 } },
  { prefix: 'phone-390', size: { width: 390, height: 844 } },
] as const

async function shot(page: Page, name: string): Promise<void> {
  for (const { prefix, size } of VIEWPORTS) {
    await page.setViewportSize(size)
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${OUT}/${prefix}-${name}.png`, mask: [page.getByTestId('account-name')], maskColor: '#9a9a9a' })
  }
  await page.setViewportSize(VIEWPORTS[0].size)
}

async function clickIfEnabled(page: Page, testId: string): Promise<boolean> {
  const button = page.getByTestId(testId).first()
  if ((await button.count()) === 0 || !(await button.isEnabled())) return false
  await button.click()
  return true
}

async function act(page: Page): Promise<boolean> {
  if ((await page.getByTestId('drawn-choice').count()) > 0) {
    await page.getByTestId('drawn-card').first().click()
    return (await clickIfEnabled(page, 'discard-to-0')) || (await clickIfEnabled(page, 'discard-to-1'))
  }
  if ((await page.getByTestId('crab-pick').count()) > 0) {
    await page.getByTestId('crab-card').first().click()
    return true
  }
  if (await clickIfEnabled(page, 'action-draw')) return true
  if ((await clickIfEnabled(page, 'action-take-0')) || (await clickIfEnabled(page, 'action-take-1'))) return true
  if (await clickIfEnabled(page, 'declare-stop')) return true
  return clickIfEnabled(page, 'end-turn')
}

test('pixel-match 正式站桌機與手機三畫面', async ({ browser }) => {
  test.skip(!OUT, '未設 LIVE_SHOTS_DIR')
  test.setTimeout(20 * 60_000)

  const page = await openHome(browser)
  await page.setViewportSize(VIEWPORTS[0].size)
  await page.getByTestId('nickname').fill('小鹽')
  await shot(page, 'home')

  await page.getByTestId('solo-2').click()
  await expect(page.getByTestId('game-status')).toHaveText('遊戲進行中')
  await expect(page.getByTestId('turn-text')).toHaveText(/^輪到你/, { timeout: 60_000 })
  await expect(page.getByTestId('action-draw')).toBeEnabled()
  await shot(page, 'game')

  await page.getByTestId('anim-toggle').locator('input').uncheck()
  const deadline = Date.now() + 18 * 60_000
  while ((await page.getByTestId('game-over').count()) === 0) {
    expect(Date.now(), '對局在時限內沒有結束').toBeLessThan(deadline)
    let acted = false
    try {
      acted = await clickIfEnabled(page, 'next-round')
      if (!acted && /^輪到你/.test((await page.getByTestId('turn-text').textContent()) ?? '')) acted = await act(page)
    } catch (e) {
      if (!(e instanceof errors.TimeoutError)) throw e
    }
    await page.waitForTimeout(acted ? 150 : 400)
  }
  await page.getByTestId('anim-toggle').locator('input').check()
  await shot(page, 'result')
})
