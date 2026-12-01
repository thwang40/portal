/**
 * 入口的唯一資料檔。新增 App 或分類只改這裡，不用動 HTML。
 * 改完推上 main，GitHub Pages 會重新部署。說明見 README.md。
 *
 * categories：id、name、order（數字越小越上面）
 * apps：name、description、url、icon、category（對應 categories.id）
 * icon 可留空字串；載入失敗時卡片會改顯示名稱首字。
 */
window.PORTAL_DATA = {
  categories: [
    { id: "language", name: "語言學習", order: 1 },
    { id: "business", name: "商業學習", order: 2 },
    { id: "geo", name: "地理探索", order: 3 },
  ],
  apps: [
    {
      name: "撿角日語",
      description:
        "《文化初級日本語Ⅰ》第1～18課的聽力優先學習 App，有課文、單語、例句和 YouTube 逐句聽力練習，可離線使用。",
      url: "https://thwang40.github.io/nh-study/",
      icon: "https://thwang40.github.io/nh-study/icons/icon-192.png",
      category: "language",
    },
    {
      name: "印尼語聽力 App",
      description:
        "以聽力為主的印尼語練習 App：Preply-Ismail 課程句、YouTube 影片逐句練習、Tatoeba 例句與我的單字庫。",
      url: "https://phk9t9gpoo3jsppug8jmss50jpvik2457vdwokkjn33apghefld14f4ow1.pages.dev/",
      icon: "https://phk9t9gpoo3jsppug8jmss50jpvik2457vdwokkjn33apghefld14f4ow1.pages.dev/icons/icon-192.png",
      category: "language",
    },
    {
      name: "超級數字力 CEO班 練功房",
      description: "個人學習互動網站。課前把手續熟，課後把模型用回自己的公司。",
      url: "https://thwang40.github.io/sn-ceo/",
      icon: "https://thwang40.github.io/sn-ceo/icons/icon-192.png",
      category: "business",
    },
    {
      name: "World Globe Explorer",
      description:
        "用 3D 地球認識世界各國與城市，有 2D 地圖、街景、寫實 3D 視角、地點搜尋與路線規劃。",
      url: "https://thwang40.github.io/world-globe/",
      icon: "https://thwang40.github.io/world-globe/favicon.svg",
      category: "geo",
    },
  ],
};
