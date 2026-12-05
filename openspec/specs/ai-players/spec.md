## Purpose

描述 AI 座位的加入與移除、AI 如何依看得到的資訊決定動作，以及房主瀏覽器如何代打與在離線時交接。內容是 `436833f` 的現況。

## Requirements

### Requirement: AI 座位
系統 SHALL 支援單人對 1–3 個 AI，也 SHALL 讓房主在大廳增減 AI，合計 2–4 人才可開始。AI 座位 SHALL 不能被踢，真人不能使用 AI uid。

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

### Requirement: 房主瀏覽器代打
輪到 AI 時 SHALL 只由房主的瀏覽器送出動作，走同一個 transaction。局間與結束時 AI SHALL 不動作。

#### Scenario: 版本已改變

- **WHEN** 送出 AI 動作時 `version` 已變
- **THEN** 不寫入，重新讀取狀態

#### Scenario: 房主離線

- **WHEN** 有 AI 座位的房間中，房主離線超過 45 秒
- **THEN** 座位順序下一位在線真人成為房主並接手代打

## Evidence and limits

「已驗」表示 2026-12-06 在本分支（基於 `436833f`）執行通過；條件編號對應 `docs/spec/01-flow.md`。

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| AI 座位 | A6-1 | `tests/emu/rooms.test.ts` | `[A6-1] 單人遊戲：建立房間後直接和 AI 開局，不經過大廳` | 已驗 |
| AI 座位 | A6-1 | `tests/emu/rules.test.ts` | `[A6-1] 單人遊戲：可以直接建立自己加 1–3 個 AI、已開局的房間` | 已驗 |
| AI 座位 | A6-1 | `tests/e2e/ai.spec.ts` | `[A6-1] 首頁選 AI 人數直接進入對局，不經過大廳` | 已驗 |
| AI 座位 | A6-2 | `src/firebase/aiSeats.test.ts` | `[A6-2] AI 依序使用沒被占用的名字，最多 3 個` | 已驗 |
| AI 座位 | A6-2 | `tests/emu/rooms.test.ts` | `[A6-2] 大廳中只有房主能加入、移除 AI，合計最多 4 人，可以和 AI 開局` | 已驗 |
| AI 座位 | A6-2 | `tests/e2e/ai.spec.ts` | `[A6-2] 大廳中房主可加入、移除 AI，和 AI 一起開局` | 已驗 |
| AI 座位 | A6-3 | `tests/emu/rooms.test.ts` | `[A6-3] AI 座位不能被踢` | 已驗 |
| AI 座位 | A6-3 | `tests/emu/rules.test.ts` | `[A6-3] AI 座位不能被踢` | 已驗 |
| AI 座位 | A6-3 | `tests/e2e/ai.spec.ts` | `[A6-3] AI 座位標示 AI，不顯示離線，也沒有踢人按鈕` | 已驗 |
| AI 座位 | A6-4 | `tests/emu/rooms.test.ts` | `[A6-4] 最後一位真人離開時房間關閉；還有其他真人時照舊不能中途離開`、`[A6-4] 大廳房主離開時，房主交給下一位真人而不是 AI` | 已驗 |
| AI 座位 | A6-4 | `tests/emu/rules.test.ts` | `[A6-4] 只剩 AI 時最後一位真人可以刪除房間；還有其他真人時不行` | 已驗 |
| AI 座位 | S6-5 | `tests/emu/rules.test.ts` | `[S6-5] 房主能在大廳加入、移除 AI 座位，也能同時開局`、`[S6-5] 非房主不能加入 AI，對局中也不能加入 AI`、`[S6-5] 真人不能用 AI 的 uid 加入或建立房間`、`[S6-5] AI uid 只能是 ai-1～ai-3，座位名單必須和 uid 名單一致`、`[S6-5] 房主增減 AI 時不能重排、改名或替換真人座位`、`[S6-5] 房主可以移除任一個 AI 座位，其餘座位不變`、`[S6-5] 成員不能改寫別人的座位資料` | 已驗 |
| AI 決策 | G11-1 | `src/engine/ai.test.ts` | `[G11-1] 4 個 AI 在 200 個 seed 各打完一整場，每一步都合法`、`[G11-1] 不是自己的回合、局間與遊戲結束時不動作` | 已驗 |
| AI 決策 | G11-2 | `src/engine/ai.test.ts` | `[G11-2] 同一個 state 回傳同一個動作` | 已驗 |
| AI 決策 | G11-3 | `src/engine/ai.test.ts` | `[G11-3] 改動對手手牌與牌庫順序，回傳的動作不變` | 已驗 |
| AI 決策 | G11-4 | `src/engine/ai.test.ts` | `[G11-4] 棄牌堆頂能湊對子、是美人魚或已收集的種類就拿，否則抽牌庫`、`[G11-4] 抽牌庫時留價值高的那張，另一張放到合法的棄牌堆` | 已驗 |
| AI 決策 | G11-5 | `src/engine/ai.test.ts` | `[G11-5] 能打的 Duo 都會打，打完才宣告或結束回合`、`[G11-5] shark+swimmer 偷手牌最多的對手；crab 選張數多的棄牌堆，翻開後挑價值最高的牌`、`[G11-5][G11-3] crab 選堆時看不到頂牌以下的牌：較小的堆藏著美人魚，選擇也不變` | 已驗 |
| AI 決策 | G11-6 | `src/engine/ai.test.ts` | `[G11-6] 卡牌分 ≥ 7 時宣告 STOP，不到 7 分結束回合` | 已驗 |
| AI 決策 | G11-7 | `src/engine/ai.test.ts` | `[G11-7] 對 200 個 seed，AI 對上隨機合法動作的對手勝率 ≥ 70%` | 已驗 |
| 房主瀏覽器代打 | S6-1 | `src/firebase/aiSeats.test.ts` | `[S6-1] 輪到 AI 時只有房主的瀏覽器負責出手` | 已驗 |
| 房主瀏覽器代打 | S6-1 | `tests/emu/rooms.test.ts` | `[S6-1] 房主替 AI 出手走同一個 transaction，非房主被拒；單人對 AI 能打完整場` | 已驗 |
| 房主瀏覽器代打 | S6-1 | `tests/e2e/ai.spec.ts` | `[S6-1] 輪到 AI 時房主的瀏覽器自動替它出手，回到真人的回合` | 已驗 |
| 房主瀏覽器代打 | S6-2 | `tests/emu/rooms.test.ts` | `[S6-2] version 已變或不是 AI 的回合時不寫入` | 已驗 |
| 房主瀏覽器代打 | S6-3 | `src/firebase/aiSeats.test.ts` | `[S6-3] 房主換人後由新房主接手`、`[S6-3] 房主離線時，座位順序下一位在線真人負責接手房主` | 已驗 |
| 房主瀏覽器代打 | S6-3 | `tests/emu/rooms.test.ts` | `[S6-3] 房主離線超過 45 秒時，下一位在線真人接手房主並替 AI 出手；房主在線、非第一順位、沒有 AI 時被拒` | 已驗 |
| 房主瀏覽器代打 | S6-3 | `tests/emu/rules.test.ts` | `房主在線時沒有人能接管`、`房主離線後，只有從房主座位往後第一位在線真人能把房主改成自己`、`前面的真人離線時輪到下一位；呼叫者自己離線時被拒`、`座位順序繞回開頭`、`沒有 AI 的房間不能接管` | 已驗 |
| 房主瀏覽器代打 | S6-3 | `tests/e2e/ai.spec.ts` | `[S6-3] 房主關掉頁面並離線超過 45 秒後，下一位真人成為房主並接手替 AI 出手` | 已驗 |
| 房主瀏覽器代打 | S6-4 | `src/firebase/aiSeats.test.ts` | `[S6-4] 局間計分與遊戲結束時 AI 不動作` | 已驗 |
