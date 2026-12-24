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
| `relay.txt` | Notion 轉接站的程式，貼進自己的 Google Apps Script 用（由 `source/web/relay.txt` 產生） |
| `vendor` | Firebase SDK、PDF.js |

## 資料放哪裡（Firestore，`whiteboards/{自己的 uid}/` 底下）

| 路徑 | 內容 |
|---|---|
| `boards/{板}`、`boards/{板}/items/{物件}` | 白板和上面的東西 |
| `bin/{板}_{物件}` | 最近刪除，30 天後自動清掉 |
| `meta/recent` | 最近打開 |

外觀（淺色、深色、字體大小）和打到一半的字只存在那台裝置。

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
- Firestore Database 的 Rules 貼上 `source/web/firestore.rules`，只允許本人讀寫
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

## 使用的開放原始碼

Firebase JS SDK（Apache-2.0）、PDF.js（Apache-2.0）、Lucide 圖示（ISC）、字型 Noto Sans TC、Barlow、霞鶩文楷 TC（SIL OFL，由 Google Fonts 載入）
