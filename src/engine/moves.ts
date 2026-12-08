import { getLegalActions } from './game'
import type { Action, GameState } from './types'

/** 列出 playerId 此刻所有合法動作（螃蟹堆、偷牌對象各自展開）。 */
export function enumerateActions(state: GameState, playerId: string): Action[] {
  const legal = getLegalActions(state, playerId)
  const actions: Action[] = []
  if (legal.nextRound) actions.push({ type: 'NEXT_ROUND' })
  if (legal.drawDeck) actions.push({ type: 'DRAW_DECK' })
  for (const pile of legal.takeDiscard) actions.push({ type: 'TAKE_DISCARD', pile })
  if (legal.keepDrawn) {
    for (const keepCardId of legal.keepDrawn.cardIds)
      for (const discardPile of legal.keepDrawn.piles) actions.push({ type: 'KEEP_DRAWN', keepCardId, discardPile })
  }
  for (const cardId of legal.crabPick ?? []) actions.push({ type: 'PICK_CRAB', cardId })
  const hand = state.players[state.current]?.hand ?? []
  for (const cardIds of legal.duos) {
    const kinds = cardIds.map((id) => hand.find((c) => c.id === id)?.kind)
    if (kinds[0] === 'crab' && kinds[1] === 'crab' && legal.crabPiles.length > 0) {
      for (const pile of legal.crabPiles) actions.push({ type: 'PLAY_DUO', cardIds, crab: { pile } })
    } else if (kinds.includes('shark') && legal.stealTargets.length > 0) {
      for (const targetId of legal.stealTargets) actions.push({ type: 'PLAY_DUO', cardIds, steal: { targetId } })
    } else {
      actions.push({ type: 'PLAY_DUO', cardIds })
    }
  }
  if (legal.declare) {
    actions.push({ type: 'DECLARE', kind: 'stop' })
    actions.push({ type: 'DECLARE', kind: 'lastChance' })
  }
  if (legal.endTurn) actions.push({ type: 'END_TURN' })
  return actions
}
