import { beforeAll, describe, expect, it } from 'vitest'
import { runSelfPlay, type SelfPlayMetrics } from './selfplay'

/** 每種組合各打 GAMES 場；完整版 400 場由 scripts/self-play.ts 產出 docs/metrics/self-play.json */
const GAMES = 200

describe('G13 遊戲性指標（無頭自對打）', () => {
  let m: SelfPlayMetrics
  beforeAll(() => {
    m = runSelfPlay(GAMES)
  }, 300_000)

  it('[G13-1] 強 bot（AI）對弱 bot（隨機合法動作）勝率 ≥ 0.7', () => {
    expect(m.strongVsWeakWinRate).toBeGreaterThanOrEqual(0.7)
  })

  it('[G13-2] 同強度 AI：2 人座位 0 勝率在 0.5±0.07；3 人各座位在 1/3±0.08；4 人各座位在 0.25±0.07', () => {
    expect(Math.abs(m.seat0WinRate2p - 0.5)).toBeLessThanOrEqual(0.07)
    for (const rate of m.seatWinRates3p) expect(Math.abs(rate - 1 / 3)).toBeLessThanOrEqual(0.08)
    for (const rate of m.seatWinRates4p) expect(Math.abs(rate - 0.25)).toBeLessThanOrEqual(0.07)
  })

  it('[G13-3] 每場局數中位數 4–9；每局回合數中位數 2 人 10–20、3 人 14–28、4 人 18–34；作廢局 ≤ 5%', () => {
    for (const key of ['2p', '3p', '4p'] as const) {
      expect(m.roundsPerGame[key].median).toBeGreaterThanOrEqual(4)
      expect(m.roundsPerGame[key].median).toBeLessThanOrEqual(9)
    }
    const turns = { '2p': [10, 20], '3p': [14, 28], '4p': [18, 34] } as const
    for (const [key, [low, high]] of Object.entries(turns) as [keyof typeof turns, readonly [number, number]][]) {
      expect(m.turnsPerRound[key].median).toBeGreaterThanOrEqual(low)
      expect(m.turnsPerRound[key].median).toBeLessThanOrEqual(high)
    }
    expect(m.voidRoundRate).toBeLessThanOrEqual(0.05)
  })

  it('[G13-4] 決策多樣性：四種 Duo 效果的正規化熵 ≥ 0.9；STOP 與 LAST CHANCE 都會出現（各 ≥ 1%）', () => {
    expect(m.duoEffectEntropy).toBeGreaterThanOrEqual(0.9)
    const total = (m.declares.stop ?? 0) + (m.declares.lastChance ?? 0)
    expect((m.declares.stop ?? 0) / total).toBeGreaterThanOrEqual(0.01)
    expect((m.declares.lastChance ?? 0) / total).toBeGreaterThanOrEqual(0.01)
  })
})
