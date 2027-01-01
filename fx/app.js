(function () {
  const BASELINE = 31;
  const amountInput = document.querySelector("#usd-amount");
  const rateInput = document.querySelector("#fx-rate");
  const slider = document.querySelector("#fx-slider");
  const resultTwd = document.querySelector("#result-twd");
  const resultStatus = document.querySelector("#result-status");
  const resultWhy = document.querySelector("#result-why");

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function parsePositive(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  function formatTwd(value) {
    return new Intl.NumberFormat("zh-TW", {
      maximumFractionDigits: 0,
    }).format(Math.round(value));
  }

  function formatRate(value) {
    return new Intl.NumberFormat("zh-TW", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    }).format(value);
  }

  function syncFromSlider() {
    rateInput.value = String(slider.value);
    render();
  }

  function syncFromRate() {
    const rate = parsePositive(rateInput.value, Number(slider.value));
    slider.value = String(clamp(rate, Number(slider.min), Number(slider.max)));
    render();
  }

  function render() {
    const amount = parsePositive(amountInput.value, 1000);
    const rate = parsePositive(rateInput.value, BASELINE);
    const twd = amount * rate;
    resultTwd.textContent =
      formatTwd(amount) + " 美元可換 " + formatTwd(twd) + " 元新台幣";

    const delta = rate - BASELINE;
    resultStatus.classList.remove("is-down", "is-up", "is-same");
    if (Math.abs(delta) < 0.05) {
      resultStatus.classList.add("is-same");
      resultStatus.textContent = "跟舉例基準差不多：1 美元 = " + formatRate(BASELINE) + " 元";
      resultWhy.textContent =
        "這是教學用的比較基準，不是今天的銀行牌告。把滑桿往右拉，數字變大，代表新台幣走貶。";
    } else if (delta > 0) {
      resultStatus.classList.add("is-down");
      resultStatus.textContent = "相對基準 " + formatRate(BASELINE) + "：新台幣走貶（貶值）";
      resultWhy.textContent =
        "現在 1 美元要換 " +
        formatRate(rate) +
        " 元，比基準更多。數字變大，代表新台幣變薄、變便宜。";
    } else {
      resultStatus.classList.add("is-up");
      resultStatus.textContent = "相對基準 " + formatRate(BASELINE) + "：新台幣走強（升值）";
      resultWhy.textContent =
        "現在 1 美元只要換 " +
        formatRate(rate) +
        " 元，比基準更少。數字變小，代表新台幣變厚、變貴。";
    }
  }

  amountInput.addEventListener("input", render);
  rateInput.addEventListener("input", syncFromRate);
  slider.addEventListener("input", syncFromSlider);
  render();

  const quizzes = [
    {
      answer: "b",
      explain:
        "從 30 變成 32，代表換 1 美元要花更多新台幣。美元變貴、新台幣變便宜，所以是貶值，不是升值。",
    },
    {
      answer: "a",
      explain:
        "出口廠商把收到的美元換成新台幣。新台幣貶值時，同樣 1 美元可以換到比較多新台幣，帳上收入通常會增加。",
    },
    {
      answer: "c",
      explain:
        "出國要先把新台幣換成外幣。新台幣升值時，匯率數字變小，換同樣的美元比較便宜。存美元的人若換回新台幣，則會換到比較少。",
    },
    {
      answer: "a",
      explain:
        "10 萬美元乘以 30 是 300 萬台幣，乘以 32 是 320 萬台幣。匯率數字變大代表新台幣貶值，出口商把美元換回台幣時，通常會換到比較多。",
    },
    {
      answer: "b",
      explain:
        "外資買台股前，通常要先把美元換成新台幣。市場上買新台幣的人變多，新台幣比較容易升值。所以外資買超時，台股與台幣常常一起走強。",
    },
  ];

  document.querySelectorAll(".quiz-item").forEach((item, index) => {
    const quiz = quizzes[index];
    const feedback = item.querySelector(".feedback");
    const explain = item.querySelector(".explain-box");
    item.querySelectorAll(".choice").forEach((button) => {
      button.addEventListener("click", () => {
        const picked = button.dataset.choice;
        item.querySelectorAll(".choice").forEach((other) => {
          other.setAttribute("aria-pressed", other === button ? "true" : "false");
          other.classList.remove("is-correct", "is-wrong");
          if (other.dataset.choice === quiz.answer) other.classList.add("is-correct");
        });
        const correct = picked === quiz.answer;
        if (!correct) button.classList.add("is-wrong");
        feedback.hidden = false;
        explain.hidden = false;
        feedback.classList.toggle("is-correct", correct);
        feedback.classList.toggle("is-wrong", !correct);
        feedback.textContent = correct ? "答對了。" : "再看一次：這題答錯了。";
        explain.textContent = quiz.explain;
      });
    });
  });
})();
