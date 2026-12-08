/** 房間操作：每個方法對應伺服器的一個協定方法，身分由連線時的大廳票證決定。 */
import type { Action } from '../engine'
import type { Room } from '../rooms/types'
import { GameConnection, gameSocketUrl, type Account, type ConnectionStatus } from './connection'
import { lobbyTicket } from './lobby'

export class RoomClient {
  constructor(private readonly connection: GameConnection) {}

  connect(): Promise<Account> {
    return this.connection.connect()
  }

  close(): void {
    this.connection.close()
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    return this.connection.onStatus(listener)
  }

  createRoom(name: string): Promise<string> {
    return this.connection.call('createRoom', { name })
  }

  /** 建立房間並直接和 aiCount 個 AI 開局 */
  createSoloGame(name: string, aiCount: number): Promise<string> {
    return this.connection.call('createSoloGame', { name, aiCount })
  }

  async joinRoom(code: string, name: string): Promise<void> {
    await this.connection.call('joinRoom', { code, name })
  }

  async leaveRoom(code: string): Promise<void> {
    await this.connection.call('leaveRoom', { code })
  }

  async addAi(code: string): Promise<void> {
    await this.connection.call('addAi', { code })
  }

  async removeAi(code: string, aiUid: string): Promise<void> {
    await this.connection.call('removeAi', { code, aiUid })
  }

  async startGame(code: string): Promise<void> {
    await this.connection.call('startGame', { code })
  }

  async sendAction(code: string, action: Action, expectedVersion: number): Promise<void> {
    await this.connection.call('sendAction', { code, action, expectedVersion })
  }

  async kickPlayer(code: string, target: string): Promise<void> {
    await this.connection.call('kickPlayer', { code, target })
  }

  async restartGame(code: string): Promise<void> {
    await this.connection.call('restartGame', { code })
  }

  subscribeRoom(code: string, onRoom: (room: Room | null) => void, onError: (error: Error) => void): () => void {
    return this.connection.watch(code, onRoom, onError)
  }
}

export const rooms = new RoomClient(new GameConnection({ url: gameSocketUrl(), ticket: lobbyTicket }))
