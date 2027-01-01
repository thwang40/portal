(function () {
  const amountInput = document.querySelector("#loan-amount");
  const yearsInput = document.querySelector("#loan-years");
  const rateInput = document.querySelector("#loan-rate");
  const amountSlider = document.querySelector("#loan-amount-slider");
  const yearsSlider = document.querySelector("#loan-years-slider");
  const rateSlider = document.querySelector("#loan-rate-slider");
  const monthlyEl = document.querySelector("#result-monthly");
  const interestEl = document.querySelector("#result-interest");
  const compareEl = document.querySelector("#result-compare");

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function parseNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function formatTwd(value) {
    return new Intl.NumberFormat("zh-TW", {
      maximumFractionDigits: 0,
    }).format(Math.round(value));
  }

  function monthlyPayment(principal, annualPct, years) {
    const months = Math.max(1, Math.round(years * 12));
    const monthlyRate = annualPct / 100 / 12;
    if (monthlyRate === 0) return principal / months;
    const factor = (1 + monthlyRate) ** months;
    return (principal * monthlyRate * factor) / (factor - 1);
  }

  function syncPair(input, slider, min, max) {
    const value = clamp(parseNumber(input.value, Number(slider.value)), min, max);
    input.value = String(value);
    slider.value = String(value);
    return value;
  }

  function render() {
    const amount = syncPair(amountInput, amountSlider, 1000000, 20000000);
    const years = syncPair(yearsInput, yearsSlider, 10, 30);
    const rate = syncPair(rateInput, rateSlider, 1, 5);
    const monthly = monthlyPayment(amount, rate, years);
    const totalInterest = monthly * years * 12 - amount;
    monthlyEl.textContent = "每月約還 " + formatTwd(monthly) + " 元";
    interestEl.textContent =
      "貸 " +
      formatTwd(amount) +
      " 元、" +
      years +
      " 年、利率 " +
      rate.toFixed(1) +
      "%，總利息約 " +
      formatTwd(totalInterest) +
      " 元";

    if (rate < 5) {
      const higher = monthlyPayment(amount, rate + 1, years);
      compareEl.textContent =
        "若利率升到 " +
        (rate + 1).toFixed(1) +
        "%，每月大約多還 " +
        formatTwd(higher - monthly) +
        " 元。這是本息平均攤還的教學試算，不是銀行實際核貸條件。";
    } else {
      compareEl.textContent =
        "利率已到本頁滑桿上限 5%。把利率往左拉，就能看到月付變少。這是教學試算，不是銀行實際核貸條件。";
    }
  }

  function bind(input, slider) {
    input.addEventListener("input", render);
    slider.addEventListener("input", () => {
      input.value = slider.value;
      render();
    });
  }

  bind(amountInput, amountSlider);
  bind(yearsInput, yearsSlider);
  bind(rateInput, rateSlider);
  render();

  const quizzes = [
    {
      answer: "b",
      explain:
        "利率可以想成借錢的租金。跟房子出租要付房租一樣，跟銀行借錢也要付利息。",
    },
    {
      answer: "a",
      explain:
        "物價漲太快時，央行常升息，讓借錢變貴、花錢和投資比較保守，用來幫通膨降溫。降息則是景氣偏弱時，用來鼓勵消費與投資。",
    },
    {
      answer: "c",
      explain:
        "房貸利率上升，同樣的貸款金額與年限，每月要還的錢通常會變多。定存利息則通常會跟著變多。",
    },
    {
      answer: "b",
      explain:
        "市場利率上升時，舊債券原本的固定利息顯得比較不吸引人，價格通常會下跌。所以債券價格與利率常常反向。",
    },
    {
      answer: "a",
      explain:
        "名目利率是銀行牌告或合約上看到的利率。實質利率大致是名目利率減掉通膨，比較能看出購買力有沒有增加。",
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
