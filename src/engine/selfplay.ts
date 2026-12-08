import { chooseAiAction } from './ai'
import { applyAction, createGame } from './game'
import { enumerateActions } from './moves'
import { randomInt } from './rng'
import type { Action, DeclareKind, DuoEffect, GameState, PlayerSeat } from './types'

export type BotKind = 'random' | 'greedy'

export interface MatchRecord {
  seed: number
  bots: BotKind[]
  winnerSeat: number
  winReason: GameState['winReason']
  rounds: number
  /** 每一局的回合數（END_TURN、STOP 宣告各算一回合） */
  turnsPerRound: number[]
  duoEffects: Record<DuoEffect, number>
  declares: Record<DeclareKind, number>
  voidRounds: number
  actionTypes: Record<string, number>
}

const STEP_LIMIT = 20000
const SEATS: PlayerSeat[] = ['p0', 'p1', 'p2', 'p3'].map((id, i) => ({ id, name: `P${i}` }))

function pickAction(bot: BotKind, s: GameState, actor: string, rng: number): [Action, number] {
  if (s.status === 'playing' && bot === 'greedy') {
    const action = chooseAiAction(s, actor)
    if (action) return [action, rng]
  }
  const options = enumerateActions(s, actor)
  const [i, next] = randomInt(rng, options.length)
  const action = options[i]
  if (!action) throw new Error(`沒有合法動作 ${s.status}/${s.phase}`)
  return [action, next]
}

/** 以座位 0..n-1 的 bot 打完一整場，回傳可統計的紀錄 */
export function playMatch(bots: BotKind[], seed: number): MatchRecord {
  let s = createGame(SEATS.slice(0, bots.length), seed)
  let rng = (seed * 2654435761) >>> 0
  const record: MatchRecord = {
    seed,
    bots,
    winnerSeat: -1,
    winReason: null,
    rounds: 0,
    turnsPerRound: [],
    duoEffects: { crab: 0, boat: 0, fish: 0, steal: 0 },
    declares: { stop: 0, lastChance: 0 },
    voidRounds: 0,
    actionTypes: {},
  }
  let turns = 0
  let steps = 0
  while (s.status !== 'gameOver') {
    const seat = s.status === 'roundEnd' ? 0 : s.current
    const actor = s.players[seat]?.id ?? ''
    const [action, next] = pickAction(bots[seat] ?? 'random', s, actor, rng)
    rng = next
    const result = applyAction(s, actor, action)
    if (!result.ok) throw new Error(`seed ${seed}：${action.type} 被拒 ${result.error.code}`)
    const before = s
    s = result.state
    record.actionTypes[action.type] = (record.actionTypes[action.type] ?? 0) + 1
    if (action.type === 'END_TURN' || action.type === 'DECLARE') turns++
    if (action.type === 'DECLARE') record.declares[action.kind]++
    const event = s.events.at(-1)
    if (action.type === 'PLAY_DUO' && event?.type === 'playDuo') record.duoEffects[event.effect]++
    if (s.round !== before.round || (s.status !== 'playing' && before.status === 'playing')) {
      if (before.status === 'playing') {
        record.turnsPerRound.push(turns)
        turns = 0
        if (s.roundResult?.reason === 'void') record.voidRounds++
      }
    }
    if (++steps > STEP_LIMIT) throw new Error(`seed ${seed} 沒有結束`)
  }
  record.rounds = s.round
  record.winReason = s.winReason
  record.winnerSeat = s.players.findIndex((p) => p.id === s.winnerId)
  return record
}

export interface Distribution {
  min: number
  p10: number
  median: number
  p90: number
  max: number
  mean: number
}

export function distribution(values: readonly number[]): Distribution {
  const sorted = [...values].sort((a, b) => a - b)
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
  const mean = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length)
  return {
    min: sorted[0] ?? 0,
    p10: at(0.1),
    median: at(0.5),
    p90: at(0.9),
    max: sorted.at(-1) ?? 0,
    mean: Math.round(mean * 100) / 100,
  }
}

/** 正規化 Shannon 熵：0 = 只用一種，1 = 完全平均 */
export function normalizedEntropy(counts: Record<string, number>): number {
  const values = Object.values(counts)
  const total = values.reduce((a, b) => a + b, 0)
  if (total === 0 || values.length < 2) return 0
  const h = values.reduce((acc, v) => (v === 0 ? acc : acc - (v / total) * Math.log2(v / total)), 0)
  return Math.round((h / Math.log2(values.length)) * 1000) / 1000
}

function sumRecords(records: readonly Record<string, number>[]): Record<string, number> {
  const total: Record<string, number> = {}
  for (const r of records) for (const [k, v] of Object.entries(r)) total[k] = (total[k] ?? 0) + v
  return total
}

export interface SelfPlayMetrics {
  games: number
  /** greedy 對 random（兩人，座位互換各半） */
  strongVsWeakWinRate: number
  /** greedy 對 greedy（兩人），座位 0 的勝率 */
  seat0WinRate2p: number
  /** 3、4 人全 greedy 時，各座位勝率 */
  seatWinRates3p: number[]
  seatWinRates4p: number[]
  roundsPerGame: Record<'2p' | '3p' | '4p', Distribution>
  turnsPerRound: Record<'2p' | '3p' | '4p', Distribution>
  voidRoundRate: number
  duoEffects: Record<string, number>
  duoEffectEntropy: number
  declares: Record<string, number>
  winReasons: Record<string, number>
}

function seatWinRates(records: readonly MatchRecord[], seats: number): number[] {
  return Array.from({ length: seats }, (_, i) => {
    const wins = records.filter((r) => r.winnerSeat === i).length
    return Math.round((wins / records.length) * 1000) / 1000
  })
}

export function runSelfPlay(games: number): SelfPlayMetrics {
  const seeds = Array.from({ length: games }, (_, i) => i + 1)
  const strongWeak = seeds.map((seed) => {
    const strongSeat = seed % 2
    const bots: BotKind[] = strongSeat === 0 ? ['greedy', 'random'] : ['random', 'greedy']
    return { record: playMatch(bots, seed), strongSeat }
  })
  const g2 = seeds.map((seed) => playMatch(['greedy', 'greedy'], seed))
  const g3 = seeds.map((seed) => playMatch(['greedy', 'greedy', 'greedy'], seed))
  const g4 = seeds.map((seed) => playMatch(['greedy', 'greedy', 'greedy', 'greedy'], seed))
  const greedyGames = [...g2, ...g3, ...g4]
  const allTurns = (rs: readonly MatchRecord[]): number[] => rs.flatMap((r) => r.turnsPerRound)
  const totalRounds = greedyGames.reduce((a, r) => a + r.turnsPerRound.length, 0)
  const duoEffects = sumRecords(greedyGames.map((r) => r.duoEffects))
  return {
    games,
    strongVsWeakWinRate:
      Math.round((strongWeak.filter((m) => m.record.winnerSeat === m.strongSeat).length / games) * 1000) / 1000,
    seat0WinRate2p: seatWinRates(g2, 2)[0] ?? 0,
    seatWinRates3p: seatWinRates(g3, 3),
    seatWinRates4p: seatWinRates(g4, 4),
    roundsPerGame: {
      '2p': distribution(g2.map((r) => r.rounds)),
      '3p': distribution(g3.map((r) => r.rounds)),
      '4p': distribution(g4.map((r) => r.rounds)),
    },
    turnsPerRound: { '2p': distribution(allTurns(g2)), '3p': distribution(allTurns(g3)), '4p': distribution(allTurns(g4)) },
    voidRoundRate: Math.round((greedyGames.reduce((a, r) => a + r.voidRounds, 0) / Math.max(1, totalRounds)) * 1000) / 1000,
    duoEffects,
    duoEffectEntropy: normalizedEntropy(duoEffects),
    declares: sumRecords(greedyGames.map((r) => r.declares)),
    winReasons: sumRecords(greedyGames.map((r) => ({ [r.winReason ?? 'none']: 1 }))),
  }
}
