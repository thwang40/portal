(function () {
  const KEY = "thwang.learn.lang";
  const LANGS = [
    { code: "zh-TW", label: "繁體中文", htmlLang: "zh-Hant-TW" },
    { code: "en", label: "English", htmlLang: "en" },
    { code: "id", label: "Bahasa Indonesia", htmlLang: "id" },
    { code: "ja", label: "日本語", htmlLang: "ja" },
  ];

  function read() {
    try {
      const saved = localStorage.getItem(KEY);
      if (LANGS.some((item) => item.code === saved)) return saved;
    } catch (error) {
      /* private mode */
    }
    return "zh-TW";
  }

  let lang = read();

  function meta(code) {
    return LANGS.find((item) => item.code === code) || LANGS[0];
  }

  function text(value) {
    if (value && typeof value === "object") return value[lang] || value["zh-TW"] || "";
    return String(value || "");
  }

  function fill(template, vars) {
    return String(template || "").replace(/\{(\w+)\}/g, (_, key) =>
      vars && vars[key] != null ? String(vars[key]) : ""
    );
  }

  function locale() {
    return { "zh-TW": "zh-TW", en: "en-US", id: "id-ID", ja: "ja-JP" }[lang] || "zh-TW";
  }

  function apply(dict) {
    document.documentElement.lang = meta(lang).htmlLang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = text(dict[el.dataset.i18n]);
    });
    document.querySelectorAll("[data-i18n-html]").forEach((el) => {
      el.innerHTML = text(dict[el.dataset.i18nHtml]);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.setAttribute("placeholder", text(dict[el.dataset.i18nPlaceholder]));
    });
    document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      el.setAttribute("aria-label", text(dict[el.dataset.i18nAria]));
    });
    if (dict.docTitle) document.title = text(dict.docTitle);
  }

  function mount(select, dict, onChange) {
    if (!select) return;
    select.replaceChildren();
    LANGS.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.code;
      option.textContent = item.label;
      select.append(option);
    });
    select.value = lang;
    select.addEventListener("change", () => {
      lang = select.value;
      try {
        localStorage.setItem(KEY, lang);
      } catch (error) {
        /* private mode */
      }
      apply(dict);
      if (onChange) onChange(lang);
    });
    apply(dict);
  }

  window.LearnI18n = {
    KEY,
    LANGS,
    get lang() {
      return lang;
    },
    text,
    fill,
    locale,
    apply,
    mount,
  };
})();
