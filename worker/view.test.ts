import { describe, expect, it } from 'vitest'
import { applyAction, createGame, type Card, type GameState } from '../src/engine'
import { setup } from '../src/engine/test-helpers'
import { isHiddenCard } from '../src/rooms/hidden'
import { gameViewFor } from './view'

const realIds = (cards: readonly Card[]) => cards.filter((c) => !isHiddenCard(c)).map((c) => c.id)

function drawFor(game: GameState): GameState {
  const actor = game.players[game.current]?.id ?? ''
  const result = applyAction(game, actor, { type: 'DRAW_DECK' })
  if (!result.ok) throw new Error(result.error.code)
  return result.state
}

describe('每位玩家看到的狀態', () => {
  it('[S2-4] 看不到對手手牌、牌庫與亂數狀態，張數保留', () => {
    const game = setup({ hands: [['crab-1', 'boat-1'], ['shark-1', 'swimmer-1', 'fish-1']] })
    const view = gameViewFor(game, 'a')
    expect(realIds(view.players[0]?.hand ?? [])).toEqual(['crab-1', 'boat-1'])
    expect(view.players[1]?.hand).toHaveLength(3)
    expect(realIds(view.players[1]?.hand ?? [])).toEqual([])
    expect(view.deck).toHaveLength(game.deck.length)
    expect(realIds(view.deck)).toEqual([])
    expect(view.rngState).toBe(0)
    const json = JSON.stringify(view)
    for (const id of ['shark-1', 'swimmer-1', 'fish-1']) expect(json).not.toContain(`"${id}"`)
  })

  it('[S2-4] 棄牌堆只看得到頂牌；自己打螃蟹翻堆時才看得到整堆', () => {
    const game = setup({ hands: [['crab-1', 'crab-2']], discards: [['shell-1', 'boat-1'], ['penguin-1']] })
    expect(realIds(gameViewFor(game, 'a').discards[0].cards)).toEqual(['boat-1'])
    const result = applyAction(game, 'a', { type: 'PLAY_DUO', cardIds: ['crab-1', 'crab-2'], crab: { pile: 0 } })
    if (!result.ok) throw new Error(result.error.code)
    expect(realIds(gameViewFor(result.state, 'a').discards[0].cards)).toEqual(['shell-1', 'boat-1'])
    expect(realIds(gameViewFor(result.state, 'b').discards[0].cards)).toEqual(['boat-1'])
  })

  it('[S2-4] 抽牌庫的 2 張只有抽牌者看得到，事件也一樣', () => {
    const drawn = drawFor(createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], 3))
    const actor = drawn.players[drawn.current]?.id ?? ''
    const other = actor === 'a' ? 'b' : 'a'
    expect(realIds(gameViewFor(drawn, actor).pendingDraw)).toHaveLength(2)
    const peek = gameViewFor(drawn, other)
    expect(realIds(peek.pendingDraw)).toEqual([])
    const event = peek.events.at(-1)
    expect(event?.type).toBe('drawDeck')
    if (event?.type === 'drawDeck') expect(realIds(event.cards)).toEqual([])
    for (const card of drawn.pendingDraw) expect(JSON.stringify(peek)).not.toContain(`"${card.id}"`)
  })

  it('[S2-4] 局間公開所有手牌供結算', () => {
    const game: GameState = { ...setup({ hands: [['crab-1'], ['shark-1']] }), status: 'roundEnd' }
    expect(realIds(gameViewFor(game, 'a').players[1]?.hand ?? [])).toEqual(['shark-1'])
  })
})
