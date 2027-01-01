(function () {
  const copy = window.RATES_COPY || {};
  const i18n = window.LearnI18n;
  const amountInput = document.querySelector("#loan-amount");
  const yearsInput = document.querySelector("#loan-years");
  const rateInput = document.querySelector("#loan-rate");
  const amountSlider = document.querySelector("#loan-amount-slider");
  const yearsSlider = document.querySelector("#loan-years-slider");
  const rateSlider = document.querySelector("#loan-rate-slider");
  const monthlyEl = document.querySelector("#result-monthly");
  const interestEl = document.querySelector("#result-interest");
  const compareEl = document.querySelector("#result-compare");

  function t(key, vars) {
    const value = i18n ? i18n.text(copy[key]) : String((copy[key] && copy[key]["zh-TW"]) || key);
    return i18n && vars ? i18n.fill(value, vars) : value;
  }

  function locale() {
    return i18n ? i18n.locale() : "zh-TW";
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function parseNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function formatTwd(value) {
    return new Intl.NumberFormat(locale(), {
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
    monthlyEl.textContent = t("labMonthly", { monthly: formatTwd(monthly) });
    interestEl.textContent = t("labInterest", {
      amount: formatTwd(amount),
      years: String(years),
      rate: rate.toFixed(1),
      interest: formatTwd(totalInterest),
    });

    if (rate < 5) {
      const higher = monthlyPayment(amount, rate + 1, years);
      compareEl.textContent = t("labCompare", {
        rate: (rate + 1).toFixed(1),
        extra: formatTwd(higher - monthly),
      });
    } else {
      compareEl.textContent = t("labCap");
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

  const quizzes = [
    { answer: "b", explain: "q1e" },
    { answer: "a", explain: "q2e" },
    { answer: "c", explain: "q3e" },
    { answer: "b", explain: "q4e" },
    { answer: "a", explain: "q5e" },
  ];

  function paintQuiz(item, quiz) {
    const picked = item.dataset.picked;
    if (!picked) return;
    const feedback = item.querySelector(".feedback");
    const explain = item.querySelector(".explain-box");
    const correct = picked === quiz.answer;
    item.querySelectorAll(".choice").forEach((other) => {
      other.setAttribute("aria-pressed", other.dataset.choice === picked ? "true" : "false");
      other.classList.remove("is-correct", "is-wrong");
      if (other.dataset.choice === quiz.answer) other.classList.add("is-correct");
      if (!correct && other.dataset.choice === picked) other.classList.add("is-wrong");
    });
    feedback.hidden = false;
    explain.hidden = false;
    feedback.classList.toggle("is-correct", correct);
    feedback.classList.toggle("is-wrong", !correct);
    feedback.textContent = t(correct ? "quizOk" : "quizBad");
    explain.textContent = t(quiz.explain);
  }

  document.querySelectorAll(".quiz-item").forEach((item, index) => {
    const quiz = quizzes[index];
    item.querySelectorAll(".choice").forEach((button) => {
      button.addEventListener("click", () => {
        item.dataset.picked = button.dataset.choice;
        paintQuiz(item, quiz);
      });
    });
  });

  const VOICE_KEY = "thwang.learn.voice";

  function currentVoice() {
    try {
      const saved = localStorage.getItem(VOICE_KEY);
      if (saved === "en" || saved === "zh-TW") return saved;
    } catch (error) {}
    return "en";
  }

  function syncTracks() {
    const video = document.querySelector("#lesson-video");
    if (!video || !i18n) return;
    const lang = i18n.lang;
    const prefix = currentVoice() === "zh-TW" ? "lesson-zh" : "lesson-en";
    Array.from(video.querySelectorAll("track")).forEach((track) => {
      const next = prefix + "." + track.srclang + ".vtt";
      if (!track.src.endsWith(next)) track.src = next;
    });
    Array.from(video.textTracks).forEach((track) => {
      track.mode = track.language === lang ? "showing" : "disabled";
    });
  }

  function applyVoice(voice, restart) {
    const video = document.querySelector("#lesson-video");
    if (!video) return;
    const file = voice === "zh-TW" ? "lesson-zh.mp4" : "lesson-en.mp4";
    const source = video.querySelector("source");
    document.querySelectorAll(".voice-switch button").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.voice === voice ? "true" : "false");
    });
    if (source && !source.getAttribute("src").endsWith(file)) {
      source.setAttribute("src", file);
      video.load();
    } else if (restart) {
      video.currentTime = 0;
    }
    syncTracks();
  }

  function refresh() {
    render();
    applyVoice(currentVoice(), false);
    document.querySelectorAll(".quiz-item").forEach((item, index) => paintQuiz(item, quizzes[index]));
  }

  document.querySelectorAll(".voice-switch button").forEach((button) => {
    button.addEventListener("click", () => {
      const voice = button.dataset.voice;
      try {
        localStorage.setItem(VOICE_KEY, voice);
      } catch (error) {}
      applyVoice(voice, true);
    });
  });

  refresh();
  if (i18n) i18n.mount(document.querySelector("#lang"), copy, refresh);
})();
