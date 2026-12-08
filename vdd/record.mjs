// 錄驗收片原始素材：兩位既有帳號從 game.yanchen.app 大廳進入正式站，同房打完一整場。
// 用法：LIVE_ACCOUNTS_FILE=<帳號檔> node vdd/record.mjs <輸出資料夾>
// 產出：host.webm、guest.webm、timeline.json（字幕與快轉區段，時間以房主影片起點為 0）
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const LOBBY = 'https://game.yanchen.app'
const GAME = 'https://salt.yanchen.app'
const VIEW = { width: 960, height: 1000 }
const PAIR_KINDS = ['crab', 'boat', 'fish']
const CLICK_TIMEOUT = 3000
const out = process.argv[2]
if (!out || !process.env.LIVE_ACCOUNTS_FILE) throw new Error('用法：LIVE_ACCOUNTS_FILE=<帳號檔> node vdd/record.mjs <輸出資料夾>')
mkdirSync(out, { recursive: true })
const accounts = Object.values(JSON.parse(readFileSync(process.env.LIVE_ACCOUNTS_FILE, 'utf8')))

const browser = await chromium.launch()

/** 在不錄影的 context 登入大廳，取得登入後的 storageState */
async function loginState(account) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await page.goto(`${LOBBY}/sdk/yc-game-auth.js`)
  const status = await page.evaluate(
    async (body) => (await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status,
    { email: account.email, password: account.password },
  )
  if (status !== 200) throw new Error(`大廳登入失敗：${status}`)
  const state = await ctx.storageState()
  await ctx.close()
  return state
}

/** 頁面上出現帳號名稱的文字與輸入框一律模糊；左上角標出這是誰的視角 */
function pageDecor({ names, label }) {
  const blurIfName = () => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (names.some((x) => n.textContent.includes(x)) && n.parentElement) n.parentElement.style.filter = 'blur(7px)'
    }
    for (const input of document.querySelectorAll('input')) input.style.filter = names.some((x) => input.value.includes(x)) ? 'blur(7px)' : ''
  }
  const addLabel = () => {
    if (document.getElementById('vdd-label')) return
    const el = document.createElement('div')
    el.id = 'vdd-label'
    el.textContent = label
    el.style.cssText = 'position:fixed;left:12px;top:12px;z-index:2147483647;pointer-events:none;padding:6px 14px;border-radius:999px;background:rgba(20,40,60,.86);color:#fff;font:600 18px "Microsoft JhengHei",sans-serif'
    document.body.appendChild(el)
  }
  document.addEventListener('DOMContentLoaded', () => {
    addLabel()
    blurIfName()
    setInterval(blurIfName, 80)
  })
}

const states = []
for (const a of accounts.slice(0, 2)) states.push(await loginState(a))
const names = accounts.map((a) => a.name).filter(Boolean)

async function openRecorded(state, label) {
  const ctx = await browser.newContext({ storageState: state, viewport: VIEW, recordVideo: { dir: out, size: VIEW } })
  await ctx.addInitScript(pageDecor, { names, label })
  ctx.setDefaultTimeout(8000)
  const page = await ctx.newPage()
  return { ctx, page, start: Date.now() }
}

const host = await openRecorded(states[0], '房主 視角')
const guest = await openRecorded(states[1], '客人 視角')
const t0 = host.start
const captions = []
const speedups = []
const now = () => Date.now() - t0
function caption(text) {
  const last = captions.at(-1)
  if (last && last.end === undefined) last.end = now()
  captions.push({ start: now(), text })
  console.log(`[${(now() / 1000).toFixed(1)}s] ${text}`)
}
const hp = host.page
const gp = guest.page
const pause = (ms) => hp.waitForTimeout(ms)

async function clickIfEnabled(page, testId) {
  const b = page.getByTestId(testId).first()
  if ((await b.count()) === 0 || !(await b.isEnabled())) return false
  await b.click({ timeout: CLICK_TIMEOUT })
  return true
}
async function handIds(page) {
  const cards = await page.getByTestId('hand-card').all()
  const ids = await Promise.all(cards.map(async (c) => (await c.getAttribute('data-card-id', { timeout: CLICK_TIMEOUT })) ?? ''))
  return ids.filter(Boolean)
}
async function setSelected(page, id, selected) {
  const card = page.locator(`[data-testid="hand-card"][data-card-id="${id}"]`).first()
  if ((await card.count()) === 0) return
  if ((await card.getAttribute('aria-pressed', { timeout: CLICK_TIMEOUT })) !== String(selected)) await card.click({ timeout: CLICK_TIMEOUT })
}

/** 輪到這頁時做一個動作，回傳動作種類；沒有可做的回傳 null */
async function act(page) {
  if ((await page.getByTestId('drawn-choice').count()) > 0) {
    const first = page.getByTestId('drawn-card').first()
    if ((await first.getAttribute('aria-pressed', { timeout: CLICK_TIMEOUT })) !== 'true') await first.click({ timeout: CLICK_TIMEOUT })
    const ready = page.locator('[data-testid^="discard-to-"]:enabled').first()
    await ready.waitFor({ timeout: CLICK_TIMEOUT })
    await ready.click({ timeout: CLICK_TIMEOUT })
    return 'keep'
  }
  if ((await page.getByTestId('crab-pick').count()) > 0) {
    await page.getByTestId('crab-card').first().click({ timeout: CLICK_TIMEOUT })
    return 'crab'
  }
  const ids = await handIds(page)
  for (const pile of [0, 1]) {
    const top = page.getByTestId(`discard-top-${pile}`)
    if ((await top.count()) === 0) continue
    const kind = ((await top.getAttribute('data-card-id', { timeout: CLICK_TIMEOUT })) ?? '').split('-')[0]
    if (PAIR_KINDS.includes(kind) && ids.some((id) => id.startsWith(`${kind}-`)) && (await clickIfEnabled(page, `action-take-${pile}`))) return 'take'
  }
  if (await clickIfEnabled(page, 'action-draw')) return 'draw'
  if ((await clickIfEnabled(page, 'action-take-0')) || (await clickIfEnabled(page, 'action-take-1'))) return 'take'
  if (await clickIfEnabled(page, 'declare-stop')) return 'stop'
  for (const kind of PAIR_KINDS) {
    const pair = ids.filter((id) => id.startsWith(`${kind}-`)).slice(0, 2)
    if (pair.length < 2) continue
    for (const id of pair) await setSelected(page, id, true)
    await page.waitForTimeout(150)
    if ((await clickIfEnabled(page, 'duo-crab-0')) || (await clickIfEnabled(page, 'duo-crab-1')) || (await clickIfEnabled(page, 'play-duo'))) return `duo-${kind}`
    for (const id of pair) await setSelected(page, id, false)
  }
  for (const id of ids) await setSelected(page, id, false)
  if (await clickIfEnabled(page, 'end-turn')) return 'end'
  if (await clickIfEnabled(page, 'declare-last-chance')) return 'stop'
  return null
}

async function attempt(fn) {
  try {
    return await fn()
  } catch (e) {
    if (e?.name === 'TimeoutError') return null
    throw e
  }
}

const ACTION_CAPTIONS = {
  draw: '從牌庫抽 2 張，留 1 張、另 1 張丟到任一棄牌堆',
  take: '直接拿棄牌堆頂的牌，湊成一對',
  'duo-crab': '打出兩隻螃蟹：翻看棄牌堆，拿走 1 張',
  'duo-boat': '打出兩艘船：馬上再多一個回合',
  'duo-fish': '打出兩條魚：從牌庫多抽 1 張',
  stop: '卡牌分達 7 分，宣告結束本局',
}
const shownActions = new Set()

async function highlight(page, locator) {
  await locator.scrollIntoViewIfNeeded()
  await locator.evaluate((el) => {
    el.style.outline = '4px solid #f5b942'
    el.style.outlineOffset = '4px'
  })
}

/** 兩邊輪流行動直到 stopWhen 成立；narrate 時每種動作第一次出現就上字幕 */
async function turnText(page) {
  const el = page.getByTestId('turn-text')
  return (await el.count()) > 0 ? ((await el.textContent({ timeout: CLICK_TIMEOUT }).catch(() => '')) ?? '') : ''
}
async function playUntil(stopWhen, { delay, narrate }) {
  const deadline = Date.now() + 12 * 60_000
  let lastAction = Date.now()
  while (!(await stopWhen())) {
    if (Date.now() > deadline) throw new Error('對局在時限內沒有結束')
    if (Date.now() - lastAction > 60_000) {
      await hp.screenshot({ path: join(out, 'stall-host.png') })
      await gp.screenshot({ path: join(out, 'stall-guest.png') })
      throw new Error(`卡住 60 秒：host「${await turnText(hp)}」guest「${await turnText(gp)}」`)
    }
    let done = null
    for (const page of [hp, gp]) {
      if (done) break
      if (/^輪到你/.test(await turnText(page))) done = await attempt(() => act(page))
      if (done) console.log(`[${(now() / 1000).toFixed(1)}s] ${page === hp ? 'host' : 'guest'} ${done}`)
    }
    if (done) lastAction = Date.now()
    if (done && narrate) {
      if (ACTION_CAPTIONS[done] && !shownActions.has(done)) {
        shownActions.add(done)
        caption(ACTION_CAPTIONS[done])
      }
    }
    await pause(done ? delay : 300)
  }
}

try {
  // 1. 大廳
  caption('兩位玩家用既有帳號登入 game.yanchen.app 大廳（帳號名稱已模糊）')
  await Promise.all([hp.goto(`${LOBBY}/`), gp.goto(`${LOBBY}/`)])
  await pause(3500)
  caption('在大廳點「海鹽與紙」的開始遊戲')
  for (const p of [hp, gp]) {
    const link = p.locator(`a[href^="${GAME}"]`).first()
    await link.evaluate((el) => el.removeAttribute('target'))
    await highlight(p, link)
  }
  await pause(1800)
  await Promise.all([hp.locator(`a[href^="${GAME}"]`).first().click(), gp.locator(`a[href^="${GAME}"]`).first().click()])
  for (const p of [hp, gp]) await p.getByTestId('nickname').waitFor()
  caption('進入正式站 salt.yanchen.app，大廳登入狀態直接帶過來')
  await pause(2500)

  // 2. 建房與加入
  caption('房主輸入暱稱並建立房間')
  await hp.getByTestId('nickname').fill('')
  await hp.getByTestId('nickname').pressSequentially('玩家甲', { delay: 150 })
  await hp.getByTestId('create-room').click()
  const codeEl = hp.getByTestId('lobby-code')
  await codeEl.waitFor()
  const code = (await codeEl.textContent())?.trim() ?? ''
  await highlight(hp, codeEl)
  caption(`拿到房號 ${code}，告訴朋友`)
  await pause(2200)
  caption('客人輸入暱稱與房號，加入同一間房')
  await gp.getByTestId('nickname').fill('')
  await gp.getByTestId('nickname').pressSequentially('玩家乙', { delay: 150 })
  await gp.getByTestId('room-code').pressSequentially(code, { delay: 180 })
  await gp.getByTestId('join-room').click()
  await gp.getByTestId('lobby-code').waitFor()
  await pause(2000)
  caption('雙方都在房間裡，房主按開始')
  await highlight(hp, hp.getByTestId('start-game'))
  await pause(1500)
  await hp.getByTestId('start-game').click()
  for (const p of [hp, gp]) await p.getByTestId('game-status').filter({ hasText: '遊戲進行中' }).waitFor()
  caption('開局：輪到誰，誰的畫面就亮起可按的動作')
  await pause(2500)

  // 3. 第一局正常速度
  await playUntil(async () => (await hp.getByTestId('next-round').count()) > 0 || (await hp.getByTestId('game-over').count()) > 0, { delay: 900, narrate: true })
  caption('第一局結算：兩邊看到同一份分數')
  await pause(6000)

  // 4. 之後各局快轉
  const fastStart = now()
  caption('第 2 局起快轉，一路打到有人達目標分')
  await playUntil(async () => {
    if ((await hp.getByTestId('game-over').count()) > 0) return true
    await attempt(() => clickIfEnabled(hp, 'next-round'))
    return false
  }, { delay: 250, narrate: false })
  speedups.push({ start: fastStart, end: now() })
  const winner = ((await hp.getByTestId('winner').textContent()) ?? '').trim()
  for (const p of [hp, gp]) await highlight(p, p.getByTestId('winner'))
  caption(`遊戲結束：${winner}，雙方看到同一位贏家`)
  await pause(6000)
  captions.at(-1).end = now()
} finally {
  await host.ctx.close()
  await guest.ctx.close()
  await host.page.video().saveAs(join(out, 'host.webm'))
  await guest.page.video().saveAs(join(out, 'guest.webm'))
  writeFileSync(join(out, 'timeline.json'), JSON.stringify({ guestOffset: guest.start - host.start, captions, speedups }, null, 2))
  await browser.close()
}
console.log('done', out)
