import { describe, expect, it } from 'vitest'
import { RoomError } from '../src/rooms/types'
import { parseAction, parseCode, parseMethod, parseNickname } from './protocol'

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof RoomError) return error.code
    throw error
  }
  return 'OK'
}

describe('協定參數驗證', () => {
  it('動作：合法形狀原樣通過，多餘欄位丟掉', () => {
    expect(parseAction({ type: 'DRAW_DECK', extra: 1 })).toEqual({ type: 'DRAW_DECK' })
    expect(parseAction({ type: 'PLAY_DUO', cardIds: ['crab-1', 'crab-2'], crab: { pile: 1 } })).toEqual({
      type: 'PLAY_DUO',
      cardIds: ['crab-1', 'crab-2'],
      crab: { pile: 1 },
    })
    expect(parseAction({ type: 'DECLARE', kind: 'lastChance' })).toEqual({ type: 'DECLARE', kind: 'lastChance' })
  })

  it('動作：缺欄位、型別錯、未知種類都回 BAD_REQUEST', () => {
    for (const bad of [null, [], 'DRAW_DECK', { type: 'HACK' }, { type: 'TAKE_DISCARD', pile: 2 }, { type: 'PLAY_DUO', cardIds: ['a'] }, { type: 'DECLARE', kind: 'win' }, { type: 'PICK_CRAB', cardId: 3 }]) {
      expect(codeOf(() => parseAction(bad))).toBe('BAD_REQUEST')
    }
  })

  it('暱稱：去空白後 1–12 字', () => {
    expect(parseNickname('  小蟹  ')).toBe('小蟹')
    expect(parseNickname('一二三四五六七八九十一二')).toBe('一二三四五六七八九十一二')
    for (const bad of ['', '   ', '一二三四五六七八九十一二三', 5]) expect(codeOf(() => parseNickname(bad))).toBe('BAD_REQUEST')
  })

  it('房號與方法名', () => {
    expect(parseCode('ABCD')).toBe('ABCD')
    expect(codeOf(() => parseCode('AB0D'))).toBe('ROOM_NOT_FOUND')
    expect(parseMethod('sendAction')).toBe('sendAction')
    expect(codeOf(() => parseMethod('toString'))).toBe('BAD_REQUEST')
  })
})
