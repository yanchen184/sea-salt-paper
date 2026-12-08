/**
 * 票證編號只能用一次（worker/ticket-ledger.ts），以 node:sqlite 執行同一組 SQL。
 */
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { TicketLedger, type SqlRunner } from './ticket-ledger'

/** Vite 5 不認得 node:sqlite 這個內建模組，改由 Node 直接載入。 */
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')
type DatabaseSync = DatabaseSyncType

function sqliteRunner(db: DatabaseSync): SqlRunner {
  return {
    exec(query, ...bindings) {
      const statement = db.prepare(query)
      if (/^\s*SELECT/i.test(query)) {
        const rows = statement.all(...bindings)
        return { toArray: () => rows }
      }
      statement.run(...bindings)
      return { toArray: () => [] }
    },
  }
}

const rows = (db: DatabaseSync) => db.prepare('SELECT jti, expires_at FROM used_tickets ORDER BY jti').all()

describe('TicketLedger', () => {
  it('[S2-2] 同一張票證第一次接受、第二次拒絕', () => {
    const ledger = new TicketLedger(sqliteRunner(new DatabaseSync(':memory:')), () => 1_000)
    expect(ledger.consume('jti-1', 2_000)).toBe(true)
    expect(ledger.consume('jti-1', 2_000)).toBe(false)
    expect(ledger.consume('jti-2', 2_000)).toBe(true)
  })

  it('紀錄留到票證過期，過期的才清掉', () => {
    const db = new DatabaseSync(':memory:')
    let clock = 1_000
    const ledger = new TicketLedger(sqliteRunner(db), () => clock)
    ledger.consume('old', 1_100)
    ledger.consume('new', 5_000)
    clock = 1_200
    expect(ledger.consume('newest', 6_000)).toBe(true)
    expect(rows(db)).toEqual([
      { jti: 'new', expires_at: 5_000 },
      { jti: 'newest', expires_at: 6_000 },
    ])
    expect(ledger.consume('new', 5_000)).toBe(false)
  })

  it('建表可重複執行，重建後仍記得用過的編號', () => {
    const db = new DatabaseSync(':memory:')
    new TicketLedger(sqliteRunner(db), () => 1_000).consume('jti-1', 2_000)
    expect(new TicketLedger(sqliteRunner(db), () => 1_000).consume('jti-1', 2_000)).toBe(false)
  })
})
