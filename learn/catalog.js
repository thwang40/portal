/**
 * 知識學習子入口的唯一資料檔。
 * 新增分類或文章只改這裡，不用動 HTML。
 *
 * categories：id、name、order（數字越小越上面）
 * articles：name、description、url、icon、category（對應 categories.id）
 * icon 可留空字串；載入失敗時卡片會改顯示名稱首字。
 */
window.LEARN_DATA = {
  categories: [
    { id: "econ", name: "經濟", nameKey: "catEcon", order: 1 },
  ],
  articles: [
    {
      name: "匯率入門",
      nameKey: "fxName",
      description: "什麼是匯率、新台幣走貶與走強，以及對旅遊、進出口與外資的影響。",
      descKey: "fxDesc",
      url: "../fx/",
      icon: "../fx/favicon.svg",
      category: "econ",
    },
    {
      name: "利率入門",
      nameKey: "ratesName",
      description: "什麼是利率、央行升降息，以及對房貸、定存、企業借款與匯率的影響。",
      descKey: "ratesDesc",
      url: "../rates/",
      icon: "../rates/favicon.svg",
      category: "econ",
    },
  ],
};
