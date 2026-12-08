import type { Card, GameEvent, GameState } from '../src/engine'
import { hiddenCard } from '../src/rooms/hidden'
import type { Room } from '../src/rooms/types'

function mask(cards: readonly Card[], prefix: string): Card[] {
  return cards.map((_, i) => hiddenCard(`${prefix}-${i}`))
}

function maskEvent(event: GameEvent, viewerId: string): GameEvent {
  if (event.type !== 'drawDeck' || event.playerId === viewerId) return event
  return { ...event, cards: mask(event.cards, `ev${event.seq}`) }
}

/** viewerId 這個座位看得到的遊戲狀態：別人的手牌、牌庫、棄牌堆頂以下與移出的牌都換成佔位牌 */
export function gameViewFor(game: GameState, viewerId: string): GameState {
  const revealHands = game.status !== 'playing'
  const viewerIsCurrent = game.players[game.current]?.id === viewerId
  const openPile = viewerIsCurrent && game.phase === 'crabPick' ? game.crabPile : null

  return {
    ...game,
    rngState: 0,
    deck: mask(game.deck, 'deck'),
    removed: mask(game.removed, 'removed'),
    pendingDraw: viewerIsCurrent ? game.pendingDraw : mask(game.pendingDraw, 'pending'),
    players: game.players.map((p) => (revealHands || p.id === viewerId ? p : { ...p, hand: mask(p.hand, `hand-${p.id}`) })),
    discards: [0, 1].map((pile) => {
      const cards = game.discards[pile as 0 | 1].cards
      if (pile === openPile) return { cards }
      return { cards: [...mask(cards.slice(0, -1), `pile${pile}`), ...cards.slice(-1)] }
    }) as GameState['discards'],
    events: game.events.map((e) => maskEvent(e, viewerId)),
  }
}

export function roomViewFor(room: Room, viewerId: string): Room {
  return room.game ? { ...room, game: gameViewFor(room.game, viewerId) } : room
}
