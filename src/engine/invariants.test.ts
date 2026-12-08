import { describe, expect, it } from 'vitest'
import { applyAction, createGame, getLegalActions } from './game'
import { enumerateActions } from './moves'
import { randomInt } from './rng'
import { SEATS } from './test-helpers'
import type { Action, GameState } from './types'

const SEEDS = 10
/** G12-2 每步要對每位玩家試所有動作，成本約為其他項的 50 倍 */
const EXHAUSTIVE_SEEDS = 4
const STEP_LIMIT = 20000

function actorOf(s: GameState): string {
  return s.status === 'roundEnd' ? (s.players[0]?.id ?? '') : (s.players[s.current]?.id ?? '')
}

/** 用固定亂數種子從 enumerateActions 挑動作，回傳完整動作序列與每步 state */
function playRandomGame(players: number, seed: number): { actions: [string, Action][]; states: GameState[] } {
  let s = createGame(SEATS.slice(0, players), seed)
  let rng = seed * 31337
  const actions: [string, Action][] = []
  const states: GameState[] = [s]
  while (s.status !== 'gameOver') {
    const actor = actorOf(s)
    const options = enumerateActions(s, actor)
    const [i, next] = randomInt(rng, options.length)
    rng = next
    const action = options[i] as Action
    const result = applyAction(s, actor, action)
    if (!result.ok) throw new Error(`seed ${seed}：${action.type} 被拒 ${result.error.code}`)
    s = result.state
    actions.push([actor, action])
    states.push(s)
    if (actions.length > STEP_LIMIT) throw new Error(`seed ${seed} 沒有結束`)
  }
  return { actions, states }
}

const SIMPLE_ACTIONS: Action[] = [
  { type: 'DRAW_DECK' },
  { type: 'TAKE_DISCARD', pile: 0 },
  { type: 'TAKE_DISCARD', pile: 1 },
  { type: 'DECLARE', kind: 'stop' },
  { type: 'DECLARE', kind: 'lastChance' },
  { type: 'END_TURN' },
  { type: 'NEXT_ROUND' },
]

function isListed(s: GameState, playerId: string, action: Action): boolean {
  const legal = getLegalActions(s, playerId)
  switch (action.type) {
    case 'DRAW_DECK':
      return legal.drawDeck
    case 'TAKE_DISCARD':
      return legal.takeDiscard.includes(action.pile)
    case 'DECLARE':
      return legal.declare
    case 'END_TURN':
      return legal.endTurn
    case 'NEXT_ROUND':
      return legal.nextRound
    default:
      throw new Error(`未涵蓋 ${action.type}`)
  }
}

describe('G12 引擎不變量', () => {
  it.each([2, 3, 4])('[G12-1] %i 人：同 seed＋同動作序列，每一步 state 完全相同（決定性）', (players) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { actions, states } = playRandomGame(players, seed)
      let s = createGame(SEATS.slice(0, players), seed)
      expect(s).toEqual(states[0])
      actions.forEach(([actor, action], i) => {
        const result = applyAction(s, actor, action)
        if (!result.ok) throw new Error('重播被拒')
        s = result.state
        expect(JSON.stringify(s)).toBe(JSON.stringify(states[i + 1]))
      })
    }
  }, 120_000)

  it.each([2, 3, 4])('[G12-2] %i 人：列出的合法動作必被接受；沒列出的必被拒（每位玩家每一步）', (players) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      if (seed > EXHAUSTIVE_SEEDS) break
      const { states } = playRandomGame(players, seed)
      for (const s of states) {
        for (const p of s.players) {
          for (const action of enumerateActions(s, p.id)) {
            expect(applyAction(s, p.id, action).ok, `${p.id} ${JSON.stringify(action)}`).toBe(true)
          }
          for (const action of SIMPLE_ACTIONS) {
            expect(applyAction(s, p.id, action).ok, `${p.id} ${action.type} @${s.status}/${s.phase}`).toBe(
              isListed(s, p.id, action),
            )
          }
        }
      }
    }
  }, 120_000)

  it.each([2, 3, 4])('[G12-3] %i 人：總分只增不減；被拒的動作不改變輸入 state', (players) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { states } = playRandomGame(players, seed)
      for (let i = 1; i < states.length; i++) {
        const before = states[i - 1] as GameState
        const after = states[i] as GameState
        before.players.forEach((p, k) => expect(after.players[k]?.score ?? 0).toBeGreaterThanOrEqual(p.score))
        const snapshot = JSON.stringify(before)
        applyAction(before, 'nobody', { type: 'END_TURN' })
        applyAction(before, before.players[(before.current + 1) % before.players.length]?.id ?? '', {
          type: 'DRAW_DECK',
        })
        expect(JSON.stringify(before)).toBe(snapshot)
      }
    }
  }, 120_000)

  it.each([2, 3, 4])('[G12-4] %i 人：非行動者的手牌只會因被偷或換局而改變；分數與數值都是有限整數', (players) => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { actions, states } = playRandomGame(players, seed)
      actions.forEach(([actor], i) => {
        const before = states[i] as GameState
        const after = states[i + 1] as GameState
        const roundChanged = after.round !== before.round || after.status !== before.status
        const lastEvent = after.events.at(-1)
        const stolenFrom =
          lastEvent && lastEvent.type === 'playDuo' && lastEvent.seq !== before.events.at(-1)?.seq
            ? lastEvent.stealFrom
            : null
        for (const p of before.players) {
          if (p.id === actor || roundChanged || p.id === stolenFrom) continue
          const next = after.players.find((q) => q.id === p.id)
          expect(next?.hand.map((c) => c.id)).toEqual(p.hand.map((c) => c.id))
        }
        for (const p of after.players) expect(Number.isInteger(p.score)).toBe(true)
      })
    }
  }, 120_000)
})
