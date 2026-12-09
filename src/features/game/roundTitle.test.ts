import { describe, expect, it } from 'vitest'
import { act, setup } from '../../engine/test-helpers'
import { roundTitle } from './roundTitle'

const SEVEN_A = ['shell-1', 'shell-2', 'shell-3', 'shell-4', 'crab-1', 'crab-2']
const SEVEN_B = ['octopus-1', 'octopus-2', 'octopus-3', 'penguin-1']

describe('本局結束說明', () => {
  it('[G6-1] 無人宣告、牌庫抽完：說明本局作廢、不計分', () => {
    const s = act(setup({ deck: [] }), 'a', { type: 'END_TURN' })
    expect(roundTitle(s, s.roundResult!)).toBe('牌庫抽完且無人宣告，本局作廢、不計分，所有人本局 0 分')
  })

  it('[G6-1] LAST CHANCE 後牌庫抽完：點名宣告者，說明本局作廢、不計分', () => {
    let s = setup({ hands: [SEVEN_A, SEVEN_B], deck: ['shell-5'] })
    s = act(s, 'a', { type: 'DECLARE', kind: 'lastChance' })
    s = act(act(s, 'b', { type: 'DRAW_DECK' }), 'b', { type: 'END_TURN' })
    expect(roundTitle(s, s.roundResult!)).toBe('Amy 宣告 LAST CHANCE 後牌庫抽完，本局作廢、不計分，所有人本局 0 分')
  })
})
