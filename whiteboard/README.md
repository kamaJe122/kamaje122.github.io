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
| `vendor` | Firebase SDK、PDF.js |

## 更新

1. 改 `source/` 裡的檔案
2. 把 `source/web/version.json` 的 `version` 加一號，`notes` 寫這次改了什麼
3. 執行 `whiteboard/source/build.sh`，提交後 GitHub Pages 會自動上線，使用者會看到「有新版本」

`vendor/firebase.min.js` 的做法：`npm i firebase esbuild`，再執行
`npx esbuild source/web/fb-entry.js --bundle --minify --format=iife --global-name=FB --target=es2020 --outfile=vendor/firebase.min.js`

## 需要的設定（Firebase 專案 km-line-card）

- Authentication → Settings → Authorized domains 要有 `kamaje122.github.io`
- Google Cloud 要啟用 Google Drive API
- Firestore 規則要有 `whiteboards/{uid}`，只允許本人讀寫（規則放在 KM-line-card 專案的 `firestore.rules`）

## 使用的開放原始碼

Firebase JS SDK（Apache-2.0）、PDF.js（Apache-2.0）、Lucide 圖示（ISC）、字型 Noto Sans TC、Barlow、霞鶩文楷 TC（SIL OFL，由 Google Fonts 載入）
