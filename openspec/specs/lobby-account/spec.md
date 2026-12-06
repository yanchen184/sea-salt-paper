## Purpose

描述用遊戲王大廳帳號登入海鹽與紙：取票、伺服器驗票換 custom token、`lobby-<id>` 身分、錯票處理與登出。訪客（匿名）玩法不變。設定與本機實測步驟見 `docs/lobby-sso.md`。

## Requirements

### Requirement: 大廳帳號登入
首頁 SHALL 依大廳 `session()` 顯示登入入口。玩家按「進入」後，前端 SHALL 向大廳取 aud 為 `sea-salt-paper` 的票證並交給 callable `lobbyLogin`，再以回傳的 custom token 登入。登入後 Firebase uid SHALL 為 `lobby-<大廳帳號 id>`，暱稱 SHALL 自動填成大廳名稱（截到 12 字）。

#### Scenario: 大廳已登入
- **WHEN** 玩家已登入大廳並在首頁按「以大廳帳號「名稱」進入」
- **THEN** 取得 uid `lobby-<id>`，暱稱為大廳名稱，可開房或加入房間

#### Scenario: 連不到大廳
- **WHEN** 大廳 SDK 載入失敗或 `session()` 失敗
- **THEN** 顯示「目前連不到遊戲王大廳，仍可用訪客身分遊玩」，訪客玩法不受影響

### Requirement: 伺服器驗票
`lobbyLogin` SHALL 以 `${LOBBY_ORIGIN}/.well-known/jwks.json` 的公鑰驗 ES256 簽章，並核對簽發者、aud、期限與帳號格式；任一項不符 SHALL 回 `unauthenticated` 與中文原因。票證的 email 只在 `email_verified` 為 true 時 SHALL 寫入 Firebase 帳號。既有帳號 SHALL 不重建、不改顯示名稱。

#### Scenario: 錯票
- **WHEN** 票證給別款遊戲、簽章被竄改、已過期或不是 JWT
- **THEN** 登入被拒，首頁顯示伺服器原因，玩家仍是原本的訪客 uid

#### Scenario: 未驗證的 email
- **WHEN** 票證帶 email 但 `email_verified` 不是 true
- **THEN** 建立的 `lobby-<id>` 帳號不含 email

### Requirement: 大廳身分的權限
Firestore 規則 SHALL 對 `lobby-<id>` uid 與匿名 uid 套用同一套成員檢查；大廳帳號 SHALL 不能冒用別的 uid 建立或加入房間，非成員 SHALL 不能改大廳帳號的進行中房間或寫它的 presence。

#### Scenario: 混合對局
- **WHEN** 兩個大廳帳號與一位訪客在同一房間對局
- **THEN** 三人都能照常行動，非成員讀寫該房間被拒

### Requirement: 登出
登出 SHALL 先登出 Firebase、再登出大廳，之後自動匿名登入回到訪客。重新登入大廳 SHALL 回到同一個 `lobby-<id>` uid。

#### Scenario: 登出後重新登入
- **WHEN** 大廳帳號登出後再用同一個大廳帳號登入
- **THEN** 登出後是訪客、大廳 session 為空；重新登入後 uid 與原本相同

## Evidence and limits

「已驗」表示 2026-12-07 在本分支執行通過。`tests/lobby/roundtrip.spec.ts` 需要本機大廳（wrangler dev）與 Firebase emulator，步驟見 `docs/lobby-sso.md`。

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 大廳帳號登入 | 取得 lobby- uid | `functions/lobbyLogin.test.js` | `有效票證、email 未驗證：建立不含 email 的 lobby-<id> 帳號並回傳自訂 token` | 已驗 |
| 大廳帳號登入 | 暱稱截斷、錯誤訊息 | `src/lib/lobby.test.ts` | `去頭尾空白並截到 12 字`、`lobbyLogin 拒絕時顯示伺服器原因`、`其他錯誤視為連不到大廳` | 已驗 |
| 大廳帳號登入 | 瀏覽器實測 | `tests/lobby/roundtrip.spec.ts` | `大廳帳號登入、三人完整對局、權限、錯票與登出` | 已驗 |
| 伺服器驗票 | 錯票 | `functions/lobbyLogin.test.js` | `票證給別款遊戲：拒絕`、`竄改 payload：簽章無效`、`過期票證：拒絕`、`簽發者不符：拒絕`、`不是 JWT：格式錯誤` | 已驗 |
| 伺服器驗票 | 錯票（瀏覽器） | `tests/lobby/roundtrip.spec.ts` | `大廳帳號登入、三人完整對局、權限、錯票與登出` | 已驗 |
| 伺服器驗票 | email | `functions/lobbyLogin.test.js` | `冒用他人 email 的大廳帳號：Firebase 帳號不帶該 email`、`已驗證的 email 已被密碼帳號使用：改建無 email 的大廳帳號` | 已驗 |
| 伺服器驗票 | 既有帳號 | `functions/lobbyLogin.test.js` | `既有帳號：不重建、不改顯示名稱` | 已驗 |
| 大廳身分的權限 | 規則 | `tests/emu/lobby.test.ts` | `[LOBBY-RULES-1] 可建立房間、讓訪客加入、開局並更新對局`、`[LOBBY-RULES-2] 另一個大廳帳號可加入訪客開的房間`、`[LOBBY-RULES-3] 不能冒用別的大廳帳號建立房間或加入`、`[LOBBY-RULES-4] 非成員不能改大廳帳號的進行中房間、不能寫它的 presence` | 已驗 |
| 大廳身分的權限 | 混合對局 | `tests/lobby/roundtrip.spec.ts` | `大廳帳號登入、三人完整對局、權限、錯票與登出` | 已驗 |
| 登出 | 重新登入同 uid | `tests/lobby/roundtrip.spec.ts` | `大廳帳號登入、三人完整對局、權限、錯票與登出` | 已驗 |
| 全部 | 正式環境 | — | 正式 Firebase 與正式大廳 | 未驗 |

- `lobbyLogin` 尚未部署；CI 只 build 前端，不部署 functions。正式部署缺口見 `docs/lobby-sso.md`。
- 訪客在房間裡改用大廳帳號登入後 uid 會變，原座位不會轉移。
- 過期票證只在 functions 單元測試驗過，沒有在瀏覽器等票證過期。
