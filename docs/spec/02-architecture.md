# 02 · 架構

## 技術棧

React 19 + TypeScript (strict) + Vite + Tailwind CSS v3。對局伺服器是 Cloudflare Worker + Durable Object（SQLite 儲存），登入走遊戲大廳（`game.yanchen.app`）的統一登入票證。
測試：Vitest（引擎、Worker、客戶端連線）、Playwright（E2E，起假大廳 `tests/lobby/fakeLobby.mjs` + `wrangler dev` 測試 Worker + Vite）。部署：`.github/workflows/deploy-salt.yml`，PR 與 push main 都跑測試，main 再 `wrangler deploy` 到 Worker `sea-salt-paper`（自訂網域 `salt.yanchen.app`，build 時 `BASE_PATH=/`），部署後確認首頁 commit meta 是這次的 SHA、`/api/ws` 回 426。開發時 Vite 把 `/api/ws` 轉給本機 Worker。路由用 hash（`#/room/ABCD`）。

## 分層

```
src/
  engine/        純函式規則引擎，不 import React／網路
    cards.ts       牌組定義（規則 §1）
    rng.ts         可序列化的 seeded RNG
    scoring.ts     卡牌分、顏色加分、本局計分
    game.ts        createGame / applyAction
    types.ts
  services/      客戶端：connection.ts（WebSocket）、lobby.ts（大廳登入）、rooms.ts（房間操作）
  rooms/         前後端共用：types.ts（Room）、aiSeats.ts、hidden.ts（遮蔽牌）
  features/
    home/ lobby/ game/   各畫面
  App.tsx
worker/          index.ts（入口）、game-room.ts（Durable Object）、hub.ts、room-service.ts、
                 protocol.ts、view.ts、lobby-ticket.ts、ticket-ledger.ts
```

規則只存在 `engine/`。UI 判斷「這顆按鈕能不能按」也呼叫引擎（`getLegalActions`），不在元件裡重寫規則；伺服器也用同一個引擎執行動作。

## 引擎介面

```ts
createGame(players: PlayerSeat[], seed: number): GameState
applyAction(state: GameState, playerId: string, action: Action): { ok: true; state: GameState } | { ok: false; error: ActionError }
getLegalActions(state: GameState, playerId: string): LegalActions
```

- 純函式，不改傳入的 state，回傳新物件。
- 所有隨機（洗牌、偷牌）都走 state 內的 RNG 狀態，同一個 seed + 同一串動作 = 同一個結果。
- `Action`：
  - `DRAW_DECK` → 進入 `chooseDrawn`，被抽的 2 張存在 `pendingDraw`
  - `KEEP_DRAWN { keepCardId, discardPile: 0 | 1 }`
  - `TAKE_DISCARD { pile: 0 | 1 }`
  - `PLAY_DUO { cardIds: [string, string], crab?: { pile: 0 | 1 }, steal?: { targetId: string } }`：crab 對指定非空棄牌堆後進入 `crabPick`，該堆存在 `crabPile`
  - `PICK_CRAB { cardId }`：`crabPick` 階段從 `crabPile` 挑 1 張，回到 `actions`
  - `DECLARE { kind: 'stop' | 'lastChance' }`
  - `END_TURN`
  - `NEXT_ROUND`（房主在計分畫面按，開下一局）
- 回合內 phase：`draw` → (`chooseDrawn`) → `actions` ⇄ (`crabPick`) → 回合結束；局的狀態：`playing` | `roundEnd` | `gameOver`。
- `removePlayer(state, playerId): ActionResult`：踢出玩家（規則 §8）。誰能踢（房主、對方離線）由 `worker/room-service.ts` 判斷，引擎不管。被移出的牌放在 `state.removed`，被踢者的紀錄放在 `state.kicked`。
- `state.events`：每個成功的動作附加一筆公開事件 `GameEvent`（`drawDeck`、`keepDrawn`、`takeDiscard`、`playDuo`、`pickCrab`、`declare`），`seq` 在同一場遊戲內遞增，只保留最近 `MAX_EVENTS = 20` 筆。給所有玩家播動畫用。
- `chooseAiAction(state, playerId): Action | null`（`engine/ai.ts`）：只讀該座位看得到的資訊，同一個 state 回傳同一個動作；不該它行動時回傳 `null`。

## 對局伺服器

### 入口（`worker/index.ts`）

- 只有 `/api/ws` 進 Worker（`wrangler.toml` 的 `run_worker_first = ["/api/*"]`），其餘是靜態檔，找不到時回 `index.html`。
- `/api/ws`：不是 WebSocket 升級回 426；`Origin` 不在 `ALLOWED_ORIGINS` 回 403；通過後交給唯一的 Durable Object `GameRoom`（`idFromName('global')`）。

### 資料模型（Durable Object SQLite）

```sql
rooms(code TEXT PRIMARY KEY, json TEXT)
timers(code, kind, uid, due, PRIMARY KEY (code, kind, uid))   -- kind: 'offline' | 'ai'
```

`rooms.json` 是整個房間：

```ts
{
  code: string
  hostId: string
  status: 'lobby' | 'playing' | 'finished'
  players: { uid: string; name: string }[]   // 陣列順序 = 座位
  kickedUids: string[]
  offline: string[]                          // 斷線超過寬限時間的真人
  game: GameState | null
  version: number                            // 每次房間或遊戲變動 +1
  updatedAt: number
}
```

- Durable Object 一次只處理一則訊息，動作依序執行，不需要 transaction。
- 房號 4 碼，沒被用過、已結束、或超過 24 小時沒更新（`ROOM_IDLE_MS`）的房號可以重用。
- `update` 回傳 `null` 時刪除房間與它的計時器（最後一位真人離開）。

### 協定（`worker/protocol.ts`）

- 連線後先送 `hello { ticket }`，伺服器驗證大廳票證後回 `welcome { uid, name }`。
- `call { id, method, args }` → `result { id, ok: true, value }` 或 `result { id, ok: false, error: { code, message } }`。method：`createRoom`、`createSoloGame`、`joinRoom`、`leaveRoom`、`addAi`、`removeAi`、`startGame`、`sendAction`、`kickPlayer`、`restartGame`。
- `watch { code }` / `unwatch { code }`：訂閱房間，每次變動推 `room { code, room }`，房間刪除時 `room` 為 `null`。一條連線最多訂閱 4 間。
- 單則訊息上限 64KB；參數在 `protocol.ts` 驗證型別，暱稱去頭尾空白後 1–12 字。

### 動作

- `room-service.ts` 是純函式：檢查身分（成員、房主）、狀態、`version`，再呼叫引擎。`sendAction` 帶 `expectedVersion`，不同回 `STALE_VERSION`；`NEXT_ROUND` 只有房主能送。
- 踢人：`kickPlayer` 確認呼叫者是房主、對方是真人且已離線，再呼叫 `removePlayer` 並把對方從 `players` 移除、加進 `kickedUids`。
- 再玩一場：`restartGame` 由房主在 `status: 'finished'` 時呼叫，用目前的 `players` 重新 `createGame`。

### 在線狀態

- 真人的所有連線都斷開時排一個 `offline` 計時器，10 秒（`OFFLINE_GRACE_MS`）後標記離線；期間重連就取消。
- 離線的是房主時，從房主座位往後第一位在線真人接手；沒有在線真人就維持原房主。
- 在線狀態變動不動 `version`，不會讓其他人送出中的動作失效。

### AI 座位

- AI 是 `players` 裡 uid 以 `ai-` 開頭的座位（`ai-1`～`ai-3`，`rooms/aiSeats.ts`），沒有帳號，也沒有在線狀態。
- `createSoloGame` 直接建立已開局的房間；大廳中房主用 `addAi`／`removeAi` 增減。
- 每次寫入後輪到 AI 時排一個 `ai` 計時器，1 秒（`AI_TURN_DELAY_MS`）後由 Durable Object 的 alarm 執行 `chooseAiAction` → `applyAction`。房主不用在線，AI 照常出牌。

### 資訊遮蔽（`worker/view.ts`）

伺服器推給每位玩家的房間經過 `roomViewFor(room, viewerId)`，以遮蔽牌（`rooms/hidden.ts`）取代看不到的牌：

- 牌庫、`removed`；`pendingDraw` 只給目前玩家。
- 對局中其他玩家的手牌。
- 棄牌堆只露頂牌；自己在 `crabPick` 時露出該堆全部。
- 別人的 `drawDeck` 事件的牌。
- `rngState` 清成 0，客戶端無法推算之後的牌。

### 登入（`worker/lobby-ticket.ts`、`src/services/lobby.ts`）

- 客戶端載入大廳 SDK（`game.yanchen.app/sdk/yc-game-auth.js`），未登入時轉到大廳登入頁並帶回目前網址；登入後向大廳取 `sea-salt-paper` 的票證。
- 伺服器用大廳 JWKS（快取 10 分鐘，最快 60 秒重抓一次）驗證票證簽章、`aud = 'sea-salt-paper'`、效期；`ticket-ledger.ts` 記住用過的 `jti`，同一張票不能用兩次。

### 客戶端連線（`src/services/connection.ts`）

- 與頁面同源的 `/api/ws`。斷線時進行中的呼叫回 `CONNECTION` 錯誤；仍有訂閱的房間時依 1、2、4… 秒、最多 10 秒重連，重連後重新 `hello`、重新 `watch`。

## 動作動畫

`features/game/anim/`：

- `queue.ts`：收到新快照時，把 `seq` 大於已播的事件排進佇列，最後接一筆新狀態。播動畫時畫面停在動作前的 state，全部播完才換成新 state。重整或重連時以快照最新的 `seq` 為起點，不重播。每個動作只產生 1 個事件，一份快照帶 2 個以上新事件代表斷線補收，不播動畫，直接排一筆新狀態。
- `plan.ts`：`planAnimation(event, before, viewerId, after)` 把事件轉成幾段：飛行（起點、終點、正面或牌背）、攤牌（螃蟹效果把該棄牌堆的牌正面攤開）或橫幅。`after` 是目前收到的最新狀態：伺服器只在打螃蟹的人挑牌時對他揭露整堆，所以他攤牌用 `after` 的牌，其他人看到頂牌以外是牌背。牌區以 `data-anim-zone` 標記：`deck`、`pile-0`、`pile-1`、`seat-<uid>`、`field-<uid>`、`hand`、`drawn`（自己抽牌庫後的二選一區）。
- `AnimationLayer.tsx`：以 portal 疊在畫面上，用 Web Animations API 依序播放。
- 設定（`lib/motion.ts`）：存在 localStorage `sea-salt-paper:animations`，沒設定時依 `prefers-reduced-motion`。關閉時直接顯示新狀態。

## 公開流程圖

`npm run build` 最後執行 `scripts/flow-board/export.ts`，把 Flow Board 的看板資料嵌進 `board.html`，輸出 `dist/flow/index.html`，部署後在站台根路徑下的 `flow/`。頁面唯讀、不連任何 API，標示建置時的 commit（`VITE_COMMIT_SHA` → `GITHUB_SHA` → `git rev-parse HEAD`）。
