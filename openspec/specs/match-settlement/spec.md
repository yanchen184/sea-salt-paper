## Purpose

描述本局計分、局間與整場結束的現況。依據為 `436833f`；規則來源是 `docs/spec/00-rules.md` §4–§7。

## Requirements

### Requirement: 卡牌分
系統 SHALL 以手上加場上的牌計算 duo、collector、multiplier 與 mermaid 分數，手上未打出的對子也計分。美人魚計分 SHALL 不含 white。

#### Scenario: 手上的對子

- **WHEN** 玩家手上有一對未打出的 crab
- **THEN** 該對計 1 分

### Requirement: STOP 與 LAST CHANCE 計分
系統 SHALL 依宣告種類計分；顏色加分 SHALL 包含 white，只在 LAST CHANCE 使用。

#### Scenario: STOP

- **WHEN** 玩家宣告 STOP
- **THEN** 每人得自己的卡牌分

#### Scenario: LAST CHANCE 宣告者贏或平手

- **WHEN** 宣告者的卡牌分大於或等於每位對手
- **THEN** 宣告者得卡牌分加顏色加分，其他人只得顏色加分

#### Scenario: LAST CHANCE 宣告者輸

- **WHEN** 有任一對手的卡牌分高於宣告者
- **THEN** 宣告者只得顏色加分，其他人得各自的卡牌分

### Requirement: 局間累計與整場結束
系統 SHALL 累加總分，達目標分（2／3／4 人為 40／35／30）時結束，最高分勝。

#### Scenario: 未達目標分

- **WHEN** 本局計分後無人達目標分
- **THEN** 所有牌回收重洗，開下一局

#### Scenario: 總分平手

- **WHEN** 達標後最高分平手
- **THEN** 最後一局中較晚進行回合的玩家獲勝

#### Scenario: 四張美人魚

- **WHEN** 任何時刻有玩家持有 4 張美人魚
- **THEN** 該玩家立即贏得整場

## Evidence and limits

「已驗」表示 2026-12-06 在本分支（基於 `436833f`）執行通過；條件編號對應 `docs/spec/01-flow.md`。

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 卡牌分 | G7-1 | `src/engine/scoring.test.ts` | `[G7-1] collector：shell × 1 = 0 分`、`[G7-1] collector：shell × 2 = 2 分`、`[G7-1] collector：shell × 3 = 4 分`、`[G7-1] collector：shell × 4 = 6 分`、`[G7-1] collector：shell × 5 = 8 分`、`[G7-1] collector：shell × 6 = 10 分`、`[G7-1] collector：octopus × 1 = 0 分`、`[G7-1] collector：octopus × 2 = 3 分`、`[G7-1] collector：octopus × 3 = 6 分`、`[G7-1] collector：octopus × 4 = 9 分`、`[G7-1] collector：octopus × 5 = 12 分`、`[G7-1] collector：penguin × 1 = 1 分`、`[G7-1] collector：penguin × 2 = 3 分`、`[G7-1] collector：penguin × 3 = 5 分`、`[G7-1] collector：sailor × 1 = 0 分`、`[G7-1] collector：sailor × 2 = 5 分`、`[G7-1] lighthouse：3 boat + lighthouse`、`[G7-1] shoal：3 shell + shoal + 2 fish`、`[G7-1] penguinColony：2 penguin + colony`、`[G7-1] captain：1 sailor + captain 與 2 sailor + captain`、`[G7-1] multiplier 沒有對應牌時 0 分`、`[G7-1] 手上未打出的 duo 成對計分，落單 0 分`、`[G7-1] shark 與 swimmer 交叉成對`、`[G7-1] 1 張 mermaid 取最多的顏色`、`[G7-1] 2 張 mermaid 取最多與次多的不同顏色`、`[G7-1] 3 張 mermaid：同色數相同時各算一色`、`[G7-1] 同一色不可被兩張 mermaid 重複計算`、`[G7-1] 4 張 mermaid 計分時不計 white` | 已驗 |
| STOP 與 LAST CHANCE 計分 | G7-2 | `src/engine/scoring.test.ts` | `[G7-2] STOP 每人得卡牌分` | 已驗 |
| STOP 與 LAST CHANCE 計分 | G7-3 | `src/engine/scoring.test.ts` | `[G7-3] LAST CHANCE 宣告者平手也算贏：宣告者卡牌分 + 顏色，其他人只得顏色` | 已驗 |
| STOP 與 LAST CHANCE 計分 | G7-4 | `src/engine/scoring.test.ts` | `[G7-4] LAST CHANCE 宣告者輸：宣告者只得顏色，其他人得卡牌分` | 已驗 |
| STOP 與 LAST CHANCE 計分 | G7-5 | `src/engine/scoring.test.ts` | `[G7-5] 顏色加分包含 white`、`[G7-5] 取最多的同色張數` | 已驗 |
| 局間累計與整場結束 | G8-1 | `src/engine/game.test.ts` | `[G8-1] 總分累加` | 已驗 |
| 局間累計與整場結束 | G8-2 | `src/engine/game.test.ts` | `[G8-2] 未達標時開新局，所有牌回收重洗` | 已驗 |
| 局間累計與整場結束 | G9-1 | `src/engine/game.test.ts` | `[G9-1] 目標分 2/3/4 人 = 40/35/30`、`[G9-1] 達目標分結束，最高分勝`、`[G9-1] 達標者不一定最高分` | 已驗 |
| 局間累計與整場結束 | G9-2 | `src/engine/game.test.ts` | `[G9-2] 平手時本局座位順序較後者勝` | 已驗 |
| 局間累計與整場結束 | G9-3 | `src/engine/game.test.ts` | `[G9-3] 持有 4 張美人魚立即獲勝`、`[G9-3] 偷到第 4 張美人魚也立即獲勝` | 已驗 |
