# KM 領域白板

網址：https://kamaje122.github.io/whiteboard/

```
貼網址 ─┐
拖檔案 ─┼─► 白板（領域可收合、樹狀圖、手寫）─► Google 登入 ─► 每台裝置同一份
手寫   ─┘                                  └► 檔案存進自己的 Google 雲端硬碟
```

| 資料夾 | 內容 |
|---|---|
| `index.html`、`app.js`、`sw.js` | 網站實際使用的檔案（由 build.sh 產生，不要直接改） |
| `source/src` | 白板程式 |
| `source/web` | 線上版專用：Google 登入、Firestore 同步、雲端硬碟上傳、離線與安裝 |
| `relay.txt` | 轉接站（Notion、Google 地圖）的程式，貼進自己的 Google Apps Script 用（由 `source/web/relay.txt` 產生） |
| `rules.txt` | 資料庫規則，分享畫面的「複製規則」會讀它（由 `source/web/firestore.rules` 產生） |
| `vendor` | Firebase SDK、PDF.js、掃條碼（ZXing）、圖片文字辨識（Tesseract，`vendor/ocr`，用到才下載） |

## 資料放哪裡（Firestore，`whiteboards/{自己的 uid}/` 底下）

| 路徑 | 內容 |
|---|---|
| `boards/{板}`、`boards/{板}/items/{物件}` | 白板和上面的東西 |
| `bin/{板}_{物件}` | 最近刪除，30 天後自動清掉 |
| `meta/recent` | 最近打開 |
| `meta/settings`、`meta/brand` | 設定（含每週備份）、記住的色碼 |
| `hist/…`、`histx/…` | 回到之前的版本：每塊白板每天一份（目錄、壓縮後的內容） |

分享出去的白板另外存一份在最外層的 `shares/{編號}`（內容在 `shares/{編號}/p/`）：有連結的人只能看，按「停止分享」就刪掉。

外觀（淺色、深色、字體大小、語言）和打到一半的字只存在那台裝置。還沒登入時放進來的檔案也先存在那台裝置，登入後自動補傳。

## 更新

1. 改 `source/` 裡的檔案
2. 把 `source/web/version.json` 的 `version` 加一號，`notes` 寫這次改了什麼
3. 執行 `whiteboard/source/build.sh`，提交後 GitHub Pages 會自動上線，使用者會看到「有新版本」

`vendor/firebase.min.js` 的做法：`npm i firebase esbuild`，再執行
`npx esbuild source/web/fb-entry.js --bundle --minify --format=iife --global-name=FB --target=es2020 --outfile=vendor/firebase.min.js`

## 需要的設定（Firebase 專案 KM-whiteboard）

網頁用哪一個專案，寫在 `source/web/firebase.json`（這些值本來就會公開，不是密碼）。

- Authentication → Sign-in method 啟用 Google
- Authentication → Settings → Authorized domains 要有 `kamaje122.github.io`
- Firestore Database 的 Rules 貼上 `source/web/firestore.rules`：白板只有本人能讀寫；`shares` 有連結的人能看。規則改了要自己到 Firebase 主控台貼上並按 Publish，推到 GitHub 不會自動生效
- Google Cloud 要啟用 Google Drive API

## Notion 自動更新（轉接站）

```
白板 ──(Google 登入證明)──► 自己的 Apps Script ──(Notion 金鑰)──► Notion
     ◄──── 欄位、內文 ─────                    ◄── 只讀，不能寫 ──
```

- 設定步驟在程式裡：☰ → 設定 → Notion 自動更新
- 金鑰只存在使用者自己的 Apps Script「指令碼屬性」，不在網頁、Firestore 或這個儲存庫
- 每次請求都會向 Google 核對登入證明，只有轉接站主人的帳號能用
- 只放行固定幾個讀取用的 Notion 網址，其他一律拒絕

## Google 地圖（地點卡）

```
地點卡 ──店名或連結──► 自己的 Apps Script ──(地圖金鑰)──► Google 官方的地圖 MCP
       ◄── 評分、營業時間、電話、存成清單的連結 ──
```

- 貼上 `maps.app.goo.gl` 或 `google.com/maps/place/…` 的連結就是地點卡，程式在 `source/src/14-maps.js`
- 要轉接站第 2 版；第 3 版（`RELAY = 3`）多了天氣。舊版會在 設定 → Google 地圖 提示怎麼換
- 網站上的 我的小島、智慧行程、智慧名片、智慧辦公 也用同一個轉接站（`../km-maps.js`）
- 金鑰用自己的 Maps Demo Key，存在 Apps Script 的 `MAPS_KEY`，只准用四個查詢功能
- 查到的內容只留在當下的畫面，不存進 Firestore、備份或分享；畫面會寫「資料來自 Google Maps」

## 會連到哪些外面的服務

| 服務 | 什麼時候 |
|---|---|
| Google（登入、Firestore、雲端硬碟） | 登入之後 |
| Microlink | 抓網頁的畫面和標題，第一次會先問；免費額度用完就停，隔天再抓 |
| 自己的 Apps Script | 設定了 Notion 自動更新或 Google 地圖才有 |
| Google 地圖（經過自己的 Apps Script） | 在地點卡按「評分、營業時間、電話」，或把地點存進 Google 地圖時 |

圖片文字辨識和掃條碼都在裝置上跑，圖片不會傳出去。

## 英文介面

程式裡的字一律寫中文，`source/src/13-en.js` 是中文對英文的對照表。`el()`、`toast()`、`dialog()` 會自動翻，
使用者自己寫的內容要用 `U()` 包起來或放在 `own()` 裡，才不會被翻掉。
加了新的中文字，就在對照表補一行；沒補的會直接顯示中文。

## 使用的開放原始碼

Firebase JS SDK（Apache-2.0）、PDF.js（Apache-2.0）、Tesseract.js 與 tessdata（Apache-2.0）、ZXing for JS（Apache-2.0／MIT）、Lucide 圖示（ISC）、字型 Noto Sans TC、Barlow、霞鶩文楷 TC（SIL OFL，由 Google Fonts 載入）
