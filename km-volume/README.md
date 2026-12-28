# KM 音量統一

偵測影音原本的大小聲，自動把整支手機的媒體音量拉到同一個基準。免 root。

📲 **[下載最新版 KM-Volume.apk](https://github.com/kamaJe122/kamaje122.github.io/releases/download/km-volume-latest/KM-Volume.apk)**（Android 12 以上），之後在 App 內更新。

```
各 App 的聲音            系統混音（session 0）                    喇叭／耳機
┌────────┐
│小聲影片 ├─┐   ┌────────┐   ┌───────┐   ┌──────┐   ┌──────┐
├────────┤ ├──▶│量原始響度├──▶│自動增益├──▶│壓縮器├──▶│限幅器├──▶ 一樣大聲
│大聲廣告 ├─┘   │  LUFS  │   │ ± dB  │   └──────┘   │防爆音│
└────────┘     └────────┘   └───────┘              └──────┘
```

| 功能 | 說明 |
|---|---|
| 響度偵測 | `Visualizer` 的 RMS 加上 FFT 算出的 K 權重，近似 LUFS；每 0.1 秒一次 |
| 自動增益 | 快壓慢抬；停頓時不放大底噪（最多等 15 秒），安靜 3 秒後歸零重新開始 |
| 三種風格 | 自然（開頭對齊，之後保留上下 6 dB 的強弱）／標準／夜間 |
| 校正 | 測試音量出量測點是在音量鍵、增益之前或之後，每種輸出裝置各存一份；沒校正時首頁會提醒 |
| 聲音類型開關 | 媒體、鬧鐘、通話、通知各自開關；關掉的類型一播放就整個放手，播完恢復。不需要額外權限 |
| 其他 | 快速設定磁磚、開機自動啟動、程式內更新（核對 SHA-256） |

## 限制

- 全域（session 0）音效在 Android 屬於不建議使用（deprecated）的做法，系統更新可能影響它。
- 不經過系統混音的聲音調不到：投放、硬體直通、部分低延遲遊戲。
- 不要和其他等化器 App 同時開。
- `RECORD_AUDIO` 是 `Visualizer` 的系統規定，App 不開麥克風、不錄音。

## 開發

```bash
./gradlew testDebugUnitTest lintDebug assembleRelease
```

24 種職業的聲音模擬平常略過，要跑：`KM_JOBS=<輸出資料夾> ./gradlew testDebugUnitTest --tests '*Jobs*'`

合併進 `main` 後，`.github/workflows/km-volume.yml` 會建置並更新 `km-volume-latest` Release，App 讀其中的 `latest.json`。
版本號是該 workflow 的執行序號。

`app/km-sideload.keystore` 是公開的側載用簽章，只用來讓新版能覆蓋安裝，不能用於上架。

做法參考：[colsonj/dialogue-mode](https://github.com/colsonj/dialogue-mode)、[lukumaki/android-tv-volume-leveler](https://github.com/lukumaki/android-tv-volume-leveler)（皆為 MIT）。
