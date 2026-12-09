import type { GameState, RoundResult } from '../../engine'

const VOID_SUFFIX = '本局作廢、不計分，所有人本局 0 分'

/** 攤牌區的一句話：這局怎麼結束、怎麼計分 */
export function roundTitle(game: GameState, result: RoundResult): string {
  const declarer = game.players.find((p) => p.id === result.declarerId)?.name ?? '已離開的玩家'
  if (result.reason === 'void') {
    return result.declarerId ? `${declarer} 宣告 LAST CHANCE 後牌庫抽完，${VOID_SUFFIX}` : `牌庫抽完且無人宣告，${VOID_SUFFIX}`
  }
  if (result.reason === 'stop') return `${declarer} 宣告 STOP，每人得自己的卡牌分`
  return result.declarerWon
    ? `${declarer} 宣告 LAST CHANCE 成功：得卡牌分 + 顏色加分，其他人只得顏色加分`
    : `${declarer} 宣告 LAST CHANCE 失敗：只得顏色加分，其他人得卡牌分`
}
