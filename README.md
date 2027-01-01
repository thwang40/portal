# 綜漢的入口

個人入口網站，把常用 App 收成一頁。正式網址：<https://thwang40.github.io/portal/>

介面是繁體中文。純靜態 HTML / CSS / JS。App 的名稱、網址與說明會加密後才放上公開網站；訪客先看到密碼畫面，輸入正確密碼後才看得到列表。若連線來自加密時設定的公司對外 IP，會自動開啟，不必輸入密碼。也可以勾選「在這台裝置記住」，或隨時按「鎖定」把列表收起來。

網站設了 `noindex`，可加到手機主畫面當 App 使用。推上 `main` 後，GitHub Actions 會部署到 GitHub Pages。

另有公開的「知識學習」子入口：<https://thwang40.github.io/portal/learn/>。目前收錄「匯率入門」<https://thwang40.github.io/portal/fx/> 與「利率入門」<https://thwang40.github.io/portal/rates/>。新增分類或文章時，改 `learn/catalog.js` 即可。內容是靜態說明，數字皆為舉例，不串即時匯率或利率。

## 新增或修改 App

明文目錄不放在這個公開倉庫裡，預設在倉庫外面：

`/workspace/portal-private/apps.source.json`

（可用環境變數 `PORTAL_APPS_SOURCE` 改成別的路徑。）

檔案格式：

```json
{
  "categories": [
    { "id": "language", "name": "語言學習", "order": 1 }
  ],
  "apps": [
    {
      "name": "App 名稱",
      "description": "一行說明",
      "url": "https://example.com/",
      "icon": "https://example.com/icons/icon-192.png",
      "category": "language"
    }
  ]
}
```

| 欄位 | 說明 |
| --- | --- |
| `name` | 卡片標題 |
| `description` | 一行說明 |
| `url` | 點卡片後在新分頁打開的網址 |
| `icon` | 圖示網址。可留 `""`。載入失敗會改顯示名稱首字 |
| `category` | 對應某個分類的 `id` |

同一分類裡的順序，就是它們在 `apps` 陣列裡的順序。若 `category` 對不到任何分類，卡片會出現在最後的「其他」。

分類欄位：

| 欄位 | 說明 |
| --- | --- |
| `id` | 英文識別，App 的 `category` 填這個 |
| `name` | 畫面上的分類名稱 |
| `order` | 數字越小越上面 |

改完後，在已設定 `PORTAL_PASSWORD` 的環境執行：

```bash
node scripts/encrypt.mjs
```

必要時也可設定 `PORTAL_COMPANY_IP`（公司對外 IPv4）或 `PORTAL_OUT`（輸出路徑）。腳本會寫出 `apps.enc.json`。把這個加密檔提交並推上 `main`，網站才會更新。請不要把明文目錄、密碼或 `apps.js` 提交到倉庫。

加密使用 AES-GCM；資料金鑰會分別用密碼（PBKDF2-SHA256）和公司 IP 各包一份。需要 Node.js 18 以上。

## 本機預覽

```bash
python3 -m http.server 4173
```

打開 <http://127.0.0.1:4173/>。請用這個網址，不要直接用檔案總管打開 `index.html`。本機通常不是公司 IP，所以會先看到密碼畫面。

解鎖後，搜尋框會依名稱、說明、分類即時過濾。網址加上 `?q=關鍵字` 或 `?cat=分類id` 可以直接帶入關鍵字或分類。

解鎖後，入口會只讀取各學習 App 留在這台裝置上的進度，並以遊戲大廳的 XP 進度條、等級與關卡地圖顯示。點卡片會進入該 App 的完整進度頁，右上角 ↗ 則直接開啟 App。進度頁可用「← 返回大廳」或瀏覽器上一頁回到列表。可選用 Google 登入讀取雲端進度；入口不會寫回任何 App 的本機或雲端資料。每張卡片與詳細頁也可以留下只存在入口的冒險筆記。

## 部署

`.github/workflows/pages.yml` 在推上 `main` 時執行。它只上傳網站需要的檔案（含 `apps.enc.json`），不會上傳 `scripts/` 或明文資料。網站設了 `noindex`，不會希望被搜尋引擎收錄。

GitHub 不允許 Actions 內建的 `GITHUB_TOKEN` 第一次建立 Pages 站台（需要倉庫管理員權限）。若 Actions 失敗並寫著 `Ensure GitHub Pages has been enabled`，只要做一次：

1. 打開 <https://github.com/thwang40/portal/settings/pages>
2. Build and deployment 的 Source 選 **GitHub Actions**，儲存
3. 到 Actions 把「Deploy GitHub Pages」重跑，或再推一次 `main`

之後每次推上 `main` 都會自動更新 <https://thwang40.github.io/portal/>。
