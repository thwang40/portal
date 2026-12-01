# 綜漢的入口

個人入口網站，把常用 App 收成一頁。正式網址：<https://thwang40.github.io/portal/>

介面是繁體中文。純靜態 HTML / CSS / JS，沒有建置步驟。推上 `main` 後，GitHub Actions 會部署到 GitHub Pages。

## 新增一個 App

只改 [`apps.js`](apps.js) 的 `apps` 陣列，加一筆：

```js
{
  name: "App 名稱",
  description: "一行說明",
  url: "https://example.com/",
  icon: "https://example.com/icons/icon-192.png",
  category: "language",
},
```

| 欄位 | 說明 |
| --- | --- |
| `name` | 卡片標題 |
| `description` | 一行說明 |
| `url` | 點卡片後在新分頁打開的網址 |
| `icon` | 圖示網址。可留 `""`。載入失敗會改顯示名稱首字 |
| `category` | 對應某個分類的 `id` |

同一分類裡的順序，就是它們在 `apps` 陣列裡的順序。想調整先後，把整筆搬到想要的位置。

若 `category` 打錯、對不到任何分類，卡片會出現在最後的「其他」。

## 新增或調整分類

分類也在 [`apps.js`](apps.js) 的 `categories`：

```js
{ id: "language", name: "語言學習", order: 1 },
```

| 欄位 | 說明 |
| --- | --- |
| `id` | 英文識別，App 的 `category` 填這個 |
| `name` | 畫面上的分類名稱 |
| `order` | 數字越小越上面 |

新分類就再加一列，給一個沒被用過的 `id`，然後讓 App 的 `category` 指向它。畫面上方的篩選標籤會跟著出現，不用改 HTML。

## 本機預覽

```bash
python3 -m http.server 4173
```

打開 <http://127.0.0.1:4173/>。請用這個網址，不要直接用檔案總管打開 `index.html`。

搜尋框會依名稱、說明、分類即時過濾。網址加上 `?q=日語` 或 `?cat=language` 可以直接帶入關鍵字或分類。

## 部署

`.github/workflows/pages.yml` 在推上 `main` 時執行。它會呼叫 `actions/configure-pages`，並帶 `enablement: true`，試著把 GitHub Pages 打開，再把網站部署出去。網站設了 `noindex`，不會希望被搜尋引擎收錄。

GitHub 不允許 Actions 內建的 `GITHUB_TOKEN` 第一次建立 Pages 站台（需要倉庫管理員權限）。若 Actions 失敗並寫著 `Ensure GitHub Pages has been enabled`，只要做一次：

1. 打開 <https://github.com/thwang40/portal/settings/pages>
2. Build and deployment 的 Source 選 **GitHub Actions**，儲存
3. 到 Actions 把「Deploy GitHub Pages」重跑，或再推一次 `main`

之後每次推上 `main` 都會自動更新 <https://thwang40.github.io/portal/>。
