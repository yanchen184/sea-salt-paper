# 遊戲王大廳帳號接入

海鹽與紙可以用遊戲王大廳（game.yanchen.app）的帳號登入。登入後 Firebase uid 固定為 `lobby-<大廳帳號 id>`，換瀏覽器也回到同一個身分。訪客玩法不變。

```
大廳 SDK ticket(aud=sea-salt-paper) → lobbyLogin（Cloud Function，驗 ES256 簽章）→ custom token → signInWithCustomToken → uid = lobby-<id>
```

## 流程

1. 首頁帳號區先問大廳 `session()`。
   - 大廳未登入：顯示「登入遊戲王大廳帳號」，連到大廳登入頁。
   - 大廳已登入：顯示「以大廳帳號「名稱」進入」。
   - 連不到大廳：顯示「目前連不到遊戲王大廳，仍可用訪客身分遊玩」。
2. 按「進入」後向大廳取票（aud 為 `sea-salt-paper`，5 分鐘有效），交給 `lobbyLogin`。
3. `lobbyLogin` 驗證票證的簽章、簽發者、aud 和期限，然後建立或沿用 `lobby-<id>` 帳號，回傳 custom token。
4. 前端用 token 登入。大廳名稱截到 12 字，自動填成暱稱。
5. 登出時先登出 Firebase，再登出大廳。`watchUser` 接著自動匿名登入，玩家回到訪客身分。大廳登出失敗只記在 console，不影響遊戲端已回到訪客。
6. 票證被拒時，首頁顯示伺服器給的原因，例如「票證不是給這款遊戲的」。玩家仍是原本的訪客，uid 不變。
7. 房間列表和對局玩家列表裡，大廳帳號標「大廳」徽章。

## 改了哪些檔案

| 檔案 | 內容 |
|---|---|
| `functions/lobbyAuth.js` | 驗證 ES256 JWT。公鑰取自 `${LOBBY_ORIGIN}/.well-known/jwks.json`，快取 10 分鐘 |
| `functions/lobbyLogin.js` | 用票證換 custom token；email 沒驗證就不寫進 Firebase 帳號 |
| `functions/index.js` | callable `lobbyLogin`；驗證失敗回 `unauthenticated` 和中文原因 |
| `functions/lobbyLogin.test.js` | 20 個 `node --test` 測試 |
| `src/app/lobbySdk.ts` | 動態載入 `${LOBBY_ORIGIN}/sdk/yc-game-auth.js` |
| `src/lib/lobby.ts` | 大廳 origin、`lobby-` 前綴、暱稱截斷、錯誤訊息 |
| `src/features/home/AccountPanel.tsx` | 首頁帳號區：登入、進入、登出、錯誤訊息 |
| `src/firebase/app.ts` | `signInWithLobbyTicket`、`signOutUser`、functions emulator |
| `src/features/lobby/PlayerList.tsx`、`src/features/game/PlayersPanel.tsx` | 「大廳」徽章 |
| `firebase.json` | 加上 functions 與 functions emulator（5001） |
| `tests/emu/lobby.test.ts` | Firestore 規則對 `lobby-` uid 的測試（LOBBY-RULES-1～4） |
| `tests/lobby/roundtrip.spec.ts`、`playwright.lobby.config.ts` | 本機大廳加 emulator 的完整實測 |

`firestore.rules` 沒有改。規則本來就只比對 `request.auth.uid`，`lobby-` uid 和匿名 uid 走同一套檢查。

## 設定

| 變數 | 位置 | 預設 | 用途 |
|---|---|---|---|
| `VITE_LOBBY_ORIGIN` | 前端 build | `https://game.yanchen.app` | 從哪裡載入 SDK、向誰取票 |
| `LOBBY_ORIGIN` | Functions 環境（本機寫在 `functions/.env.local`，不進 git） | `https://game.yanchen.app` | 從哪裡取 JWKS、核對簽發者 |

## 本機實測

1. 啟動大廳（在 game-lobby repo）。`--local-upstream` 讓大廳把 localhost 當成自己的網域，CORS 才會放行 localhost：

   ```
   npx wrangler dev --port 8797 --ip localhost --local-upstream localhost:8797 --persist-to <暫存資料夾>
   ```

2. 在本 repo 寫 `functions/.env.local`，內容為 `LOBBY_ORIGIN=http://localhost:8797`，然後啟動 emulator：

   ```
   npx firebase emulators:start --only auth,firestore,functions --project demo-sea-salt
   ```

3. 跑實測：

   ```
   npx playwright test --config playwright.lobby.config.ts
   ```

本機大廳登入完成後會留在大廳首頁，因為大廳的 `safeReturn` 只放行同網域和 `*.yanchen.app`。實測腳本會自己導回遊戲頁。

## 驗證結果（2026-12-07）

| 檢查 | 結果 |
|---|---|
| `npx tsc -b` | 通過 |
| `npx vitest run` | 13 個檔案、185 個測試通過 |
| `functions: npm test` | 20 個測試通過 |
| `vitest --config vitest.emu.config.ts`（emulator） | 3 個檔案、49 個測試通過，其中 4 個是 LOBBY-RULES |
| `npx playwright test`（原有 e2e） | 48 個測試通過 |
| `npx playwright test --config playwright.lobby.config.ts` | 1 個測試通過（24.1 秒）；截圖與數據見下 |

### 完整實測做了什麼

截圖在 `docs/screenshots/lobby-sso/`，數據在 `roundtrip.json`。

1. **登入**：大廳阿明、大廳小花各自在本機大廳註冊，回遊戲按「進入」，取得 `lobby-<id>` uid（截圖 01–04）。
2. **多人對局**：阿明開房，小花和一位訪客依序加入，等待室顯示「大廳」徽章（05）。三人在 UI 上各走一手：阿明打出螃蟹對，小花和訪客各抽牌後棄牌（06–08）。接著阿明宣告 STOP 結束這局，三個頁面都顯示「大廳阿明 獲勝」（09–10）。
   - 為了不靠運氣，牌局狀態用 `placeGame` 預先擺好兩次：開局一次，結束前一次（把阿明設成 33 分、手上 5 張貝殼）。所有出牌、抽牌、宣告都是真的在畫面上點擊。
3. **伺服器身分與權限**：用真實 ID token 打 Firestore REST，結果如下：

   | 操作 | 回應 |
   |---|---|
   | 非成員讀私人房間 | 403 |
   | 非成員改私人房間 | 403 |
   | 冒用他人當房主開房 | 403 |
   | 寫別人的 presence | 403 |
   | 成員讀自己的房間 | 200 |

4. **錯票**：用 `page.route` 替換大廳回傳的票，三種錯票都被拒，頁面仍是原本的訪客 uid（11–13）。
   - 別款遊戲的票 → 「票證不是給這款遊戲的」
   - 竄改帳號的票 → 「票證簽章無效」
   - 亂碼 → 「票證格式錯誤」

   換回真票後登入成功。
5. **登出**：登出後頁面回到訪客，大廳 session 為 `{"user":null}`（14）。用 email 和密碼重新登入大廳，回到同一個 `lobby-` uid（15）。登出的訪客仍可開房。

### 資料庫截圖

| 截圖 | 內容 |
|---|---|
| `d01-db-lobby-users.png` | 大廳 AccountStore SQLite `users`：本次註冊的三個帳號 |
| `d02-db-auth-users.png` | Auth emulator：三個 `lobby-<大廳 id>` 帳號（custom token、沒有 email）和一個匿名訪客 |
| `d03-db-firestore-rooms.png` | 房間 7JA6：status=finished、game.status=gameOver、分數 41/12/10、房主是 `lobby-` uid。房間 X55Z：權限測試後仍是兩位訪客的進行中對局，沒有被改動 |

### 沒有驗到的

- **過期票證**：只在 functions 單元測試裡驗（「過期票證：拒絕」），沒有在瀏覽器等 5 分鐘。
- **正式環境**：沒有部署，也沒有連正式 Firebase 或正式大廳。

## 測試時發現的既有問題（未修）

- **同時加入會失敗**：兩個人在同一瞬間加入同一個房間，其中一人會看到「這個房間的遊戲已經開始」。
  - 原因：`joinRoom`（`src/firebase/rooms.ts`）在交易衝突時收到 permission-denied，被對應成 ROOM_STARTED。
  - 這和大廳帳號無關，訪客之間一樣會發生。
  - 實測改成依序加入，避開這個問題。
  - 建議另開工作：交易重試，或只在房間 status 真的不是 waiting 時才回 ROOM_STARTED。

## 正式部署缺口

以下都還沒做。本 PR 不部署，也不改正式資料。

1. **Firebase 方案**：Cloud Functions 需要 Blaze（隨用隨付）方案。目前的專案方案沒有確認。
2. **CI 沒部署 functions**：兩個 deploy workflow（GitHub Pages、`salt.yanchen.app` 的 Cloudflare Pages）只 build 前端。
   - 需要加 `firebase deploy --only functions`，或第一次手動部署。
   - 需要部署用的 service account secret。
3. **`createCustomToken` 的權限**：執行 functions 的 service account 需要 `Service Account Token Creator` 角色。
4. **`LOBBY_ORIGIN`**：正式環境用預設 `https://game.yanchen.app` 即可。若大廳換網址，要在 functions 設定這個變數。
5. **部署順序**：前端與 functions 都用預設區域 us-central1。前端若比 functions 先上線，按「進入」會失敗並顯示錯誤；訪客玩法不受影響。這個情況的錯誤文字沒有實測。建議先部署 functions，再部署前端。
6. **訪客座位不會轉移**：訪客在房間裡改用大廳帳號登入後 uid 會變，原本的座位留在舊 uid 上。目前只能先離開房間再重進。
7. **對局狀態仍由前端寫入**：Firestore 規則只檢查是不是成員，不檢查出牌是否合法。大廳身分只確認「誰」，不防止成員竄改分數。若大廳日後要記錄戰績（`plays`），分數要改由伺服器計算或驗證。
8. **大廳端文件（game-lobby repo，本 PR 不改）**：
   - `docs/integration-status.md` 把海鹽與紙從「未接入」改為「已接入（待部署 functions）」。
   - 部署後補上戰績回報（`plays`）的接法。
9. **本機大廳**：localhost 測試要加 `--local-upstream`，否則 CORS 會擋。大廳登入後不會自動回到 localhost 遊戲頁（`safeReturn` 限制）。這兩點只影響本機，正式網域不受影響。
