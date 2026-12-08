/**
 * 已用過的大廳票證編號（jti），存在 Durable Object 的 SQLite。每張票證只能登入一次，紀錄留到票證過期。
 */
export interface SqlRunner {
  exec(query: string, ...bindings: (string | number)[]): { toArray(): unknown[] }
}

export class TicketLedger {
  constructor(
    private readonly sql: SqlRunner,
    private readonly nowSeconds: () => number = () => Math.floor(Date.now() / 1000)
  ) {
    sql.exec('CREATE TABLE IF NOT EXISTS used_tickets (jti TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)')
  }

  /** 記下票證編號；已用過時回傳 false。過期的紀錄順便刪掉。 */
  consume(jti: string, expiresAt: number): boolean {
    this.sql.exec('DELETE FROM used_tickets WHERE expires_at < ?', this.nowSeconds())
    if (this.sql.exec('SELECT 1 FROM used_tickets WHERE jti = ?', jti).toArray().length > 0) return false
    this.sql.exec('INSERT INTO used_tickets (jti, expires_at) VALUES (?, ?)', jti, expiresAt)
    return true
  }
}
