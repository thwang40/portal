(function () {
  const BASELINE = 31;
  const copy = window.FX_COPY || {};
  const i18n = window.LearnI18n;
  const amountInput = document.querySelector("#usd-amount");
  const rateInput = document.querySelector("#fx-rate");
  const slider = document.querySelector("#fx-slider");
  const resultTwd = document.querySelector("#result-twd");
  const resultStatus = document.querySelector("#result-status");
  const resultWhy = document.querySelector("#result-why");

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

  function parsePositive(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  function formatTwd(value) {
    return new Intl.NumberFormat(locale(), {
      maximumFractionDigits: 0,
    }).format(Math.round(value));
  }

  function formatRate(value) {
    return new Intl.NumberFormat(locale(), {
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
    resultTwd.textContent = t("labResult", { amount: formatTwd(amount), twd: formatTwd(twd) });

    const delta = rate - BASELINE;
    resultStatus.classList.remove("is-down", "is-up", "is-same");
    if (Math.abs(delta) < 0.05) {
      resultStatus.classList.add("is-same");
      resultStatus.textContent = t("labSame", { base: formatRate(BASELINE) });
      resultWhy.textContent = t("labSameWhy");
    } else if (delta > 0) {
      resultStatus.classList.add("is-down");
      resultStatus.textContent = t("labWeak", { base: formatRate(BASELINE) });
      resultWhy.textContent = t("labWeakWhy", { rate: formatRate(rate) });
    } else {
      resultStatus.classList.add("is-up");
      resultStatus.textContent = t("labStrong", { base: formatRate(BASELINE) });
      resultWhy.textContent = t("labStrongWhy", { rate: formatRate(rate) });
    }
  }

  amountInput.addEventListener("input", render);
  rateInput.addEventListener("input", syncFromRate);
  slider.addEventListener("input", syncFromSlider);

  const quizzes = [
    { answer: "b", explain: "q1e" },
    { answer: "a", explain: "q2e" },
    { answer: "c", explain: "q3e" },
    { answer: "a", explain: "q4e" },
    { answer: "b", explain: "q5e" },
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
