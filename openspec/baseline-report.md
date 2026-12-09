# 海鹽與紙 OpenSpec 基線報告

程式基準 `436833f`，驗證日期 2026-12-04。規格在 `openspec/specs/`，共六份；每份末尾有需求對測試的對照表。

## 來源與部署版本

| 對象 | 結果 |
|---|---|
| 目前原始碼 | `yanchen184/sea-salt-paper`，`main` 為 `436833f` |
| `https://yanchen184.github.io/sea-salt-paper/` | 200，頁面標示 commit `436833f` |
| `https://salt.yanchen.app/` | 200，頁面標示 commit `436833f` |
| 正式環境的 `firestore.rules` | **未確認**，GitHub Actions 不部署規則 |
| `https://yanchen184.github.io/board-game-sea-salt-paper/` | 404，沒有線上版本可比 |

## 與 board-game-sea-salt-paper 的差異

比較對象是 `yanchen184/board-game-sea-salt-paper` 的 `d8e0e06`（2025-12-30）。兩個 repo 沒有共同 commit。只讀程式碼，沒有執行舊版測試。

| 項目 | 舊版 | 目前版本 |
|---|---|---|
| 技術 | JavaScript、React 18、Realtime Database | TypeScript、React 19、Firestore |
| 卡牌顏色 | 美人魚以外，每次建立牌庫時隨機分配 | 每張固定（G0-2） |
| LAST CHANCE 宣告者落敗 | 得 0 分 | 得顏色加分（G7-4） |
| 美人魚計分 | 計入白色 | 不計白色（G7-1） |
| Duo 判定 | 另外接受鯊魚＋鯊魚、游泳者＋游泳者 | 只接受鯊魚＋游泳者（G4-1） |
| 觀戰模式 | 有 | 無 |

兩版相同：58 張牌與各種類張數、目標分 40／35／30、7 分可宣告、4 張美人魚獲勝、有空棄牌堆時必須放到空的那堆。

## 驗證結果

| 項目 | 結果 |
|---|---|
| OpenSpec 2.3.0 嚴格驗證 | ✅ 6 份通過 |
| 型別檢查、建置 | ✅ 通過；建置警告有 chunk 超過 500 kB |
| 單元測試 | ✅ 174/174 |
| Firestore emulator 測試 | ✅ 45/45 |
| Flow Board 測試 | ✅ 6/6 |
| 本機 E2E | ✅ 48/48 |
| 線上測試 S4-1～S4-3 | ❌ 未執行，會寫入正式 Firestore |

118 個驗收條件都有對應需求，其中 115 個有通過的測試。以上為 2026-12-06 加入 G10-7 後重跑的結果。

本次未附資料庫截圖，原因：測試只寫入本機 emulator，測試結束時 emulator 已關閉，資料沒有保留。

## 教訓與來源

| 可重用原則 | 本專案的證據 |
|---|---|
| 驗 AI 不偷看：改掉隱藏資料，動作應不變 | `src/engine/ai.test.ts` 的 G11-3；詐賭巫師的 `tests/bot.test.ts` 用同一做法 |
| 版面要用最滿的合法牌面測 | S10 的 E2E 用手牌 12 張、場上 6 張；詐賭巫師 `ecfc63c` 有同一教訓 |
| 用純引擎隨機打完很多場，檢查每一步合法與牌數守恆 | `3c1ec28` 的整場模擬；詐賭巫師也用多輪探測找到規則缺口 |
| 前端版本一致不代表後端規則一致，兩者要分開核對 | workflow 沒有部署 `firestore.rules` 的步驟 |
| 線上機器人要容許畫面在判斷後改變，逾時就重新讀取 | `306bbd2`、`1e0153b`、`b6172ab` |
| E2E 每支測試後關閉所有 browser context | `tests/e2e/helpers.ts` |
| 測試名稱帶條件編號，才能機械核對需求與測試 | 本次的對照表由測試結果的 JSON 產生 |
| 外層指令回傳 0 不代表測試有跑，要看測試數 | 本次第一次跑 emulator 測試時，一支測試都沒跑仍回傳 0 |
| 嚴格驗證前先確認有規格可驗 | 本次規格尚未產生時，`validate --all --strict` 也回傳 0 |

標明詐賭巫師的三條有兩款遊戲的證據，其餘只來自本專案。

## 未驗與待決

1. 正式環境的 `firestore.rules` 版本。
2. S4-1～S4-3 線上對局。
3. 實體手機與真人多人試玩。
4. 已修正：牌庫已空且無人宣告時踢出當前玩家，本局立刻作廢（規則 §8、條件 G10-6）。依據：規則 §3.4 第 2 項與原始規則「牌庫在玩家回合結束時為空，本局立即結束、不計分」（[RulesPal](https://www.rulespal.com/sea-salt-n-paper/rulebook) 的 Special case）；踢出視同被踢者回合結束。
5. `board-game-sea-salt-paper` 的 GitHub 首頁連結仍指向 404 的網址，本次沒有修改。
6. 已修正：回合中途踢出本局起始玩家、之後本局作廢時，下一局原本由被踢者的下一位再往後一位開始，作廢後才踢則由下一位開始。現在兩者都由被踢者的下一位開始（規則 §8、條件 G10-7）。平手判定的座位順序不變。
7. 尊上 2026-12-09 決定維持現狀：作廢局的下一局起始玩家。規則 §2 定為「上一局起始玩家的下一位」。[官方英文規則書](https://nastol.io/storage/games/files/sea_salt_paper/885833/SSAP_rulebook_EN-3.pdf)寫「The player to the left of the one who ended the previous round starts.」，沒有說作廢局由誰「結束」；[RulesPal FAQ](https://rulespal.com/sea-salt-n-paper/faq)對這句的解讀只提到 STOP 與 LAST CHANCE。若把牌庫耗盡那位玩家視為結束者，下一局應由他的左手邊開始；尊上決定不採用，§2 不變。
8. 已修正（尊上 2026-12-09 決定照官方規則書）：LAST CHANCE 期間牌庫耗盡，本局立即作廢、不計分（規則 §3.4 第 2 項、條件 G6-1）；刪除 §3.1「無牌可取」，宣告 LAST CHANCE 時牌庫已空也立即作廢，AI 在牌庫已空時只宣告 STOP（G11-6），結果面板與回合提示說明作廢原因。原本規則 §3.4 只在本局無人宣告時作廢，§3.1 的「無牌可取」（`c627bb1`）讓 LAST CHANCE 輪完照常計分。[官方英文規則書](https://nastol.io/storage/games/files/sea_salt_paper/885833/SSAP_rulebook_EN-3.pdf)的 Special case 寫「If the deck is empty at the end of a player's turn, the round ends immediately without scoring.」，沒有排除已宣告的情況。[RulesPal FAQ](https://rulespal.com/sea-salt-n-paper/faq)把這題標為 official，寫明包含 LAST CHANCE 後的最後回合，並說 2024 年出版社代表在 BGG 討論串 3357036 確認過。BGG 本次回 403，原帖沒有讀到。
