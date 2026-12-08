import type { Card } from '../engine'

const HIDDEN_PREFIX = 'hidden-'

/** 伺服器遮蔽後的佔位牌：只保留張數，種類與顏色不代表真實內容 */
export function hiddenCard(id: string): Card {
  return { id: `${HIDDEN_PREFIX}${id}`, kind: 'shell', color: 'lightGray' }
}

export function isHiddenCard(card: Card): boolean {
  return card.id.startsWith(HIDDEN_PREFIX)
}
