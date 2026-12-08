import { describe, expect, it, vi } from 'vitest'
import { GameConnection } from './connection'

class FakeSocket extends EventTarget {
  readyState = 0
  sent: Record<string, unknown>[] = []
  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>)
  }
  close() {
    this.readyState = 3
    this.dispatchEvent(new Event('close'))
  }
  open() {
    this.readyState = WebSocket.OPEN
    this.dispatchEvent(new Event('open'))
  }
  receive(message: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }))
  }
}

function setup(ticket: () => Promise<string>) {
  const sockets: FakeSocket[] = []
  const connection = new GameConnection({
    url: 'ws://test/api/ws',
    ticket,
    createSocket: () => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket as unknown as WebSocket
    },
  })
  return { connection, sockets }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('對局連線', () => {
  it('連線後送票證，收到 welcome 才回帳號', async () => {
    const { connection, sockets } = setup(async () => 't1')
    const account = connection.connect()
    await flush()
    sockets[0]!.open()
    expect(sockets[0]!.sent).toEqual([{ type: 'hello', ticket: 't1' }])
    sockets[0]!.receive({ type: 'welcome', uid: 'u1', name: '大廳名' })
    await expect(account).resolves.toEqual({ uid: 'u1', name: '大廳名' })
  })

  it('訂閱第一次連線失敗：回報錯誤、不留空訂閱，之後重新訂閱同一房號會送出 watch', async () => {
    vi.useFakeTimers()
    try {
      let fail = true
      const { connection, sockets } = setup(async () => {
        if (fail) throw new Error('沒有票證')
        return 't2'
      })
      const onError = vi.fn()
      connection.watch('ABCD', () => {}, onError)
      await vi.runAllTimersAsync()
      expect(onError).toHaveBeenCalledWith(new Error('沒有票證'))
      expect(sockets).toHaveLength(0)

      fail = false
      const onRoom = vi.fn()
      connection.watch('ABCD', onRoom, () => {})
      await vi.advanceTimersByTimeAsync(0)
      sockets[0]!.open()
      sockets[0]!.receive({ type: 'welcome', uid: 'u1', name: 'A' })
      await vi.advanceTimersByTimeAsync(0)
      expect(sockets[0]!.sent.filter((m) => m.type === 'watch')).toEqual([{ type: 'watch', code: 'ABCD' }])

      sockets[0]!.receive({ type: 'room', code: 'ABCD', room: null })
      expect(onRoom).toHaveBeenCalledWith(null)
    } finally {
      vi.useRealTimers()
    }
  })

  it('斷線時進行中的呼叫以 CONNECTION 失敗', async () => {
    const { connection, sockets } = setup(async () => 't')
    const ready = connection.connect()
    await flush()
    sockets[0]!.open()
    sockets[0]!.receive({ type: 'welcome', uid: 'u1', name: 'A' })
    await ready
    const call = connection.call('createRoom', { name: 'A' })
    await flush()
    sockets[0]!.close()
    await expect(call).rejects.toMatchObject({ code: 'CONNECTION' })
  })
})
