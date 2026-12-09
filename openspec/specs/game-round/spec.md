## Purpose

描述一局從牌組、取牌、打 Duo 到宣告結束的現況。依據為 `436833f`；規則來源是 `docs/spec/00-rules.md` §1–§3。

## Requirements

### Requirement: 固定牌組與開局
系統 SHALL 使用 58 張固定牌組，每張牌的種類與顏色固定、id 唯一。每局 SHALL 翻 2 張成為兩個棄牌堆，玩家起始手牌為 0 張。

#### Scenario: 第一局開局

- **WHEN** 以同一個 seed 開局兩次
- **THEN** 牌庫 56 張、兩棄牌堆各 1 張，兩次的起始玩家相同

#### Scenario: 下一局起始玩家

- **WHEN** 上一局有人宣告
- **THEN** 由宣告者的下一位開始；無人宣告時由上一局起始玩家的下一位開始

### Requirement: 回合先取牌
只有當前玩家 SHALL 能行動，且 SHALL 先取牌才能打 Duo 或宣告。

#### Scenario: 抽牌庫

- **WHEN** 當前玩家從牌庫抽 2 張並選定留下 1 張
- **THEN** 另 1 張放到指定棄牌堆頂；有空棄牌堆時只能放空的那堆

#### Scenario: 牌庫剩 1 張或 0 張

- **WHEN** 牌庫剩 1 張時抽牌庫
- **THEN** 該張直接入手；牌庫 0 張時抽牌庫被拒

#### Scenario: 拿棄牌堆

- **WHEN** 當前玩家拿有牌的棄牌堆
- **THEN** 頂牌入手；空棄牌堆被拒

### Requirement: Duo 組合與效果
系統 SHALL 只接受 crab+crab、boat+boat、fish+fish、shark+swimmer。一回合 SHALL 可打多對，效果無法執行時仍可打出。

#### Scenario: 不合法組合

- **WHEN** 玩家打出兩張鯊魚
- **THEN** 動作被拒

#### Scenario: 螃蟹

- **WHEN** 玩家打出 crab 對並指定非空棄牌堆
- **THEN** 進入只接受挑牌的階段，挑 1 張入手、其餘順序不變，動作紀錄不含挑了哪張

#### Scenario: 帆船

- **WHEN** 玩家一回合打出多對 boat
- **THEN** 只多 1 個回合；宣告後額外回合作廢

#### Scenario: 魚

- **WHEN** 玩家打出 fish 對
- **THEN** 牌庫頂 1 張入手；牌庫空時無效果

#### Scenario: 鯊魚與游泳者

- **WHEN** 玩家打出 shark+swimmer 並指定手牌非空的對手
- **THEN** 隨機偷 1 張，同 seed 可重現；LAST CHANCE 宣告者不可被指定

### Requirement: 宣告與回合結束
卡牌分 7 分以上 SHALL 才能宣告。宣告者的回合 SHALL 立刻結束。

#### Scenario: STOP

- **WHEN** 玩家宣告 STOP
- **THEN** 直接計分

#### Scenario: LAST CHANCE

- **WHEN** 玩家宣告 LAST CHANCE
- **THEN** 其他玩家依序各一回合後計分，期間帆船額外回合照常

#### Scenario: 牌庫耗盡

- **WHEN** 回合結束時牌庫為 0 張，包含 LAST CHANCE 期間
- **THEN** 本局作廢，所有人本局 0 分（`src/engine/game.ts:196`）

#### Scenario: 牌庫已空時宣告

- **WHEN** 牌庫為 0 張時宣告
- **THEN** 宣告 LAST CHANCE 本局立即作廢；宣告 STOP 照常計分

#### Scenario: 作廢原因可見

- **WHEN** 本局作廢
- **THEN** 結果面板說明作廢原因與本局不計分，有 LAST CHANCE 宣告者時點名宣告者（`src/features/game/roundTitle.ts`）

## Evidence and limits

「已驗」表示 2026-12-09 在本分支（基於 `17d911a`）執行通過；條件編號對應 `docs/spec/01-flow.md`。

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 固定牌組與開局 | G0-1 | `src/engine/cards.test.ts` | `[G0-1] 共 58 張，各種類張數符合規則 §1` | 已驗 |
| 固定牌組與開局 | G0-2 | `src/engine/cards.test.ts` | `[G0-2] 各色總數符合規則 §1`、`[G0-2] 逐張顏色抽查：crab、penguin、sailor` | 已驗 |
| 固定牌組與開局 | G0-3 | `src/engine/cards.test.ts` | `[G0-3] 每張 id 唯一` | 已驗 |
| 固定牌組與開局 | G1-1 | `src/engine/game.test.ts` | `[G1-1] 牌庫 56 張、兩棄牌堆各 1 張、所有人手牌 0` | 已驗 |
| 固定牌組與開局 | G1-2 | `src/engine/game.test.ts` | `[G1-2] 第一局起始玩家由 seed 決定且可重現`、`[G1-2] state 可 JSON 序列化且不含 undefined` | 已驗 |
| 固定牌組與開局 | G1-3 | `src/engine/game.test.ts` | `[G1-3] 下一局起始玩家 = 上局宣告者下一位`、`[G1-3] 上局無人宣告 → 上局起始玩家下一位` | 已驗 |
| 回合先取牌 | G2-1 | `src/engine/game.test.ts` | `[G2-1] 只有當前玩家能送出動作` | 已驗 |
| 回合先取牌 | G2-2 | `src/engine/game.test.ts` | `[G2-2] 未取牌前不能打 Duo、宣告或結束回合`、`[G2-2] 傳入的 state 不被修改` | 已驗 |
| 回合先取牌 | G2-3 | `src/engine/game.test.ts` | `[G2-3] 牌庫已空時不再開始新回合：帆船額外回合前本局就作廢` | 已驗 |
| 回合先取牌 | G3a-1 | `src/engine/game.test.ts` | `[G3a-1] 拿牌庫頂 2 張，留 1 張入手、1 張放到指定棄牌堆頂`、`[G3a-1] 留下的牌必須是抽到的其中一張` | 已驗 |
| 回合先取牌 | G3a-2 | `src/engine/game.test.ts` | `[G3a-2] 有空棄牌堆時只能放空的那堆` | 已驗 |
| 回合先取牌 | G3a-3 | `src/engine/game.test.ts` | `[G3a-3] 牌庫剩 1 張時直接入手` | 已驗 |
| 回合先取牌 | G3a-4 | `src/engine/game.test.ts` | `[G3a-4] 牌庫 0 張時不可選` | 已驗 |
| 回合先取牌 | G3b-1 | `src/engine/game.test.ts` | `[G3b-1] 拿指定棄牌堆頂牌入手` | 已驗 |
| 回合先取牌 | G3b-2 | `src/engine/game.test.ts` | `[G3b-2] 空棄牌堆不可選` | 已驗 |
| Duo 組合與效果 | G4-1 | `src/engine/game.test.ts` | `[G4-1] 只接受 crab/crab、boat/boat、fish/fish、shark/swimmer` | 已驗 |
| Duo 組合與效果 | G4-2 | `src/engine/game.test.ts` | `[G4-2] 打出的牌從手牌移到自己場上` | 已驗 |
| Duo 組合與效果 | G4-3 | `src/engine/game.test.ts` | `[G4-3] 一回合可打多對` | 已驗 |
| Duo 組合與效果 | G4-4 | `src/engine/game.test.ts` | `[G4-4] 效果無法執行時仍可打出` | 已驗 |
| Duo 組合與效果 | G4a-1 | `src/engine/game.test.ts` | `[G4a-1] 指定非空棄牌堆挑任意 1 張入手，其餘順序不變` | 已驗 |
| Duo 組合與效果 | G4a-2 | `src/engine/game.test.ts` | `[G4a-2] 被挑的牌不出現在動作紀錄` | 已驗 |
| Duo 組合與效果 | G4a-3 | `src/engine/game.test.ts` | `[G4a-3] 打出時只指定棄牌堆，之後才挑牌`、`[G4a-3] 挑牌階段只接受 PICK_CRAB`、`[G4a-3] 挑到第 4 張美人魚立即獲勝` | 已驗 |
| Duo 組合與效果 | G4b-1 | `src/engine/game.test.ts` | `[G4b-1] 本回合結束後同一玩家再一回合` | 已驗 |
| Duo 組合與效果 | G4b-2 | `src/engine/game.test.ts` | `[G4b-2] 一回合打多對 boat 只多 1 回合` | 已驗 |
| Duo 組合與效果 | G4b-3 | `src/engine/game.test.ts` | `[G4b-3] 宣告 STOP/LAST CHANCE 時額外回合作廢` | 已驗 |
| Duo 組合與效果 | G4c-1 | `src/engine/game.test.ts` | `[G4c-1] 牌庫頂 1 張入手` | 已驗 |
| Duo 組合與效果 | G4c-2 | `src/engine/game.test.ts` | `[G4c-2] 牌庫空時無效果` | 已驗 |
| Duo 組合與效果 | G4d-1 | `src/engine/game.test.ts` | `[G4d-1] 指定手牌非空的對手隨機偷 1 張，同 state 可重現` | 已驗 |
| Duo 組合與效果 | G4d-2 | `src/engine/game.test.ts` | `[G4d-2] LAST CHANCE 宣告者不可被指定` | 已驗 |
| 宣告與回合結束 | G5-1 | `src/engine/game.test.ts` | `[G5-1] 卡牌分 < 7 不可宣告`、`[G5-1] 卡牌分含場上的 duo` | 已驗 |
| 宣告與回合結束 | G5-2 | `src/engine/game.test.ts` | `[G5-2] STOP 直接進計分` | 已驗 |
| 宣告與回合結束 | G5-3 | `src/engine/game.test.ts` | `[G5-3] LAST CHANCE 後其他玩家各一回合，再進計分`、`[G5-3] LAST CHANCE 期間不能再宣告` | 已驗 |
| 宣告與回合結束 | G6-1 | `src/engine/game.test.ts` | `[G6-1] 牌庫空且無人宣告 → 本局作廢 0 分`、`[G6-1] LAST CHANCE 期間回合結束時牌庫已空 → 本局立即作廢、不計分`、`[G6-1] 宣告 LAST CHANCE 時牌庫已空 → 本局立即作廢`、`[G6-1] 牌庫已空時宣告 STOP 照常計分` | 已驗 |
| 宣告與回合結束 | G6-1 | `src/features/game/roundTitle.test.ts` | `[G6-1] 無人宣告、牌庫抽完：說明本局作廢、不計分`、`[G6-1] LAST CHANCE 後牌庫抽完：點名宣告者，說明本局作廢、不計分` | 已驗 |
| 宣告與回合結束 | G6-1 | `src/features/game/actionHints.test.ts` | `[G6-1] 牌庫已空時，回合提示說明結束回合或 LAST CHANCE 會讓本局作廢` | 已驗 |
| 宣告與回合結束 | G6-2 | `src/engine/game.test.ts` | `[G6-2] LAST CHANCE 中帆船額外回合照常` | 已驗 |
| 宣告與回合結束 | G6-3 | `src/engine/game.test.ts` | `[G6-3] 輪替順序正確` | 已驗 |

- 作廢局的下一局起始玩家依規則 §2 為「上一局起始玩家的下一位」，尊上 2026-12-09 決定維持。
- LAST CHANCE 期間牌庫耗盡時本局作廢、不計分（§3.4 第 2 項），照官方英文規則書的 Special case「If the deck is empty at the end of a player's turn, the round ends immediately without scoring.」。
