## Purpose

描述 AI 座位的加入與移除、AI 如何依看得到的資訊決定動作，以及伺服器（Cloudflare Durable Object）如何替 AI 出手。內容是 Worker 改版後的現況。

## Requirements

### Requirement: AI 座位
系統 SHALL 支援單人對 1–3 個 AI，也 SHALL 讓房主在大廳增減 AI，合計 2–4 人才可開始。AI 座位 SHALL 不能被踢。

#### Scenario: 單人遊戲

- **WHEN** 玩家在首頁選擇單人遊戲與 AI 數量
- **THEN** 直接進入對局，AI 座位標示「AI」

#### Scenario: 最後一位真人離開

- **WHEN** 房間最後一位真人離開
- **THEN** 房間關閉

### Requirement: AI 決策
AI SHALL 只回傳合法動作，且同一狀態回傳同一動作。AI SHALL 只依該座位看得到的資訊決策。

#### Scenario: 改動隱藏資訊

- **WHEN** 改動對手手牌與牌庫順序
- **THEN** AI 的動作不變

#### Scenario: 取牌

- **WHEN** 棄牌堆頂牌能湊成對子、美人魚或已收集的種類
- **THEN** AI 優先拿該牌，否則抽牌庫並留下價值高的那張

#### Scenario: 打牌與宣告

- **WHEN** AI 手上有可打的 Duo，或卡牌分達 7 分
- **THEN** AI 打出所有 Duo，並在可宣告時宣告 STOP

#### Scenario: 對上隨機玩家

- **WHEN** AI 以 200 個 seed 對上隨機合法動作的對手
- **THEN** 勝率至少 70%

### Requirement: 伺服器代打
輪到 AI 時 SHALL 由伺服器在約 1 秒後替它出一步，連續推進到輪回真人；房主不需在線。局間與結束時 AI SHALL 不動作。

#### Scenario: 計時出錯

- **WHEN** 某個房間的 AI 計時執行出錯
- **THEN** 其他房間的計時照常執行

#### Scenario: 房主離線

- **WHEN** 有 AI 座位的房間中，房主斷線超過 10 秒
- **THEN** 座位順序下一位在線真人成為房主，AI 照常由伺服器出手

## Evidence and limits

「已驗」表示 2026-12-08 在本分支執行通過；條件編號對應 `docs/spec/01-flow.md`。

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| AI 座位 | A6-1 | `worker/room-service.test.ts` | `[A6-1] 單人局：1–3 個 AI 直接開打，其他數量拒絕` | 已驗 |
| AI 座位 | A6-1 | `tests/e2e/ai.spec.ts` | `[A6-1] 首頁選 AI 人數直接進入對局，不經過大廳` | 已驗 |
| AI 座位 | A6-2 | `worker/room-service.test.ts` | `[A6-2][S2-3][S6-5] AI：只有房主能加減，最多到 4 人` | 已驗 |
| AI 座位 | A6-2 | `tests/e2e/ai.spec.ts` | `[A6-2] 大廳中房主可加入、移除 AI，和 AI 一起開局` | 已驗 |
| AI 座位 | A6-3 | `worker/room-service.test.ts` | `[A6-3][S2-3] 踢人：只能踢離線的真人，AI 不能被踢；對局中被踢到剩 1 人時遊戲結束` | 已驗 |
| AI 座位 | A6-3 | `tests/e2e/ai.spec.ts` | `[A6-3] AI 座位標示 AI，不顯示離線，也沒有踢人按鈕` | 已驗 |
| AI 座位 | A6-4 | `worker/room-service.test.ts` | `[A6-4] 離開：最後一位真人離開刪房；房主離開由下一位真人接任；對局中不能離開` | 已驗 |
| AI 決策 | G11-1 | `src/engine/ai.test.ts` | `[G11-1] 4 個 AI 在 200 個 seed 各打完一整場，每一步都合法`、`[G11-1] 不是自己的回合、局間與遊戲結束時不動作` | 已驗 |
| AI 決策 | G11-2 | `src/engine/ai.test.ts` | `[G11-2] 同一個 state 回傳同一個動作` | 已驗 |
| AI 決策 | G11-3 | `src/engine/ai.test.ts` | `[G11-3] 改動對手手牌與牌庫順序，回傳的動作不變` | 已驗 |
| AI 決策 | G11-4 | `src/engine/ai.test.ts` | `[G11-4] 棄牌堆頂能湊對子、是美人魚或已收集的種類就拿，否則抽牌庫`、`[G11-4] 抽牌庫時留價值高的那張，另一張放到合法的棄牌堆` | 已驗 |
| AI 決策 | G11-5 | `src/engine/ai.test.ts` | `[G11-5] 能打的 Duo 都會打，打完才宣告或結束回合`、`[G11-5] shark+swimmer 偷手牌最多的對手；crab 選張數多的棄牌堆，翻開後挑價值最高的牌`、`[G11-5][G11-3] crab 選堆時看不到頂牌以下的牌：較小的堆藏著美人魚，選擇也不變` | 已驗 |
| AI 決策 | G11-6 | `src/engine/ai.test.ts` | `[G11-6] 卡牌分 ≥ 7 才宣告；不到 7 分結束回合`、`[G11-6] 自己卡牌分 ≥ 每位對手「場上卡牌分 + 手牌張數」時宣告 LAST CHANCE，否則宣告 STOP`、`[G11-6] 牌庫已空時只宣告 STOP：LAST CHANCE 會讓本局作廢` | 已驗 |
| AI 決策 | G11-7 | `src/engine/ai.test.ts` | `[G11-7] 對 200 個 seed，AI 對上隨機合法動作的對手勝率 ≥ 70%` | 已驗 |
| 伺服器代打 | S6-1 | `worker/hub.test.ts` | `[S6-1] AI 回合：輪到 AI 時排 1 秒計時，到期出一步`、`[S6-1] AI 計時連續推進到輪回真人為止` | 已驗 |
| 伺服器代打 | S6-1 | `worker/room-service.test.ts` | `[S6-1][S6-4] AI 回合：伺服器替 AI 一步步打，直到整場結束且每步合法` | 已驗 |
| 伺服器代打 | S6-1 | `tests/e2e/ai.spec.ts` | `[S6-1] 輪到 AI 時伺服器自動替它出手，回到真人的回合` | 已驗 |
| 伺服器代打 | S6-2 | `worker/hub.test.ts` | `[S6-2] 單一計時出錯不影響其他房間的計時` | 已驗 |
| 伺服器代打 | S6-3 | `worker/hub.test.ts` | `[S6-3] 斷線寬限：期間重連不標離線；逾時才標離線並轉移房主` | 已驗 |
| 伺服器代打 | S6-3 | `worker/room-service.test.ts` | `[S6-3] 離線：房主離線由下一位在線真人接任，不動 version；重連移出離線` | 已驗 |
| 伺服器代打 | S6-3 | `tests/e2e/ai.spec.ts` | `[S6-3] 房主離線逾時後下一位真人成為房主，AI 照常由伺服器出手` | 已驗 |
| 伺服器代打 | S6-4 | `worker/room-service.test.ts` | `[S6-1][S6-4] AI 回合：伺服器替 AI 一步步打，直到整場結束且每步合法` | 已驗 |
| AI 座位 | S6-5 | `worker/room-service.test.ts` | `[A6-2][S2-3][S6-5] AI：只有房主能加減，最多到 4 人` | 已驗 |
