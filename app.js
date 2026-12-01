(function () {
  const ENC_URL = "./apps.enc.json";
  const REMEMBER_KEY = "thwang.portal.remember.v1";
  const SESSION_LOCK_KEY = "thwang.portal.locked";
  const IP_ENDPOINTS = [
    "https://api.ipify.org?format=json",
    "https://api64.ipify.org?format=json",
    "https://ipinfo.io/json",
  ];
  const IPV4 =
    /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
  const PALETTE = ["#013438", "#0e6b5c", "#14324f", "#3d4f8a", "#6b3a4a", "#8a5a12"];

  const gate = document.querySelector("#gate");
  const gateStatus = document.querySelector("#gate-status");
  const gateForm = document.querySelector("#unlock-form");
  const gateError = document.querySelector("#gate-error");
  const passwordInput = document.querySelector("#password");
  const rememberInput = document.querySelector("#remember");
  const unlockBtn = document.querySelector("#unlock-btn");
  const lockBtn = document.querySelector("#lock-btn");
  const suite = document.querySelector("#suite");
  const catalog = document.querySelector("#catalog");
  const chips = document.querySelector("#chips");
  const searchForm = document.querySelector(".search");
  const input = document.querySelector("#q");
  const clearBtn = document.querySelector("#clear");
  const summary = document.querySelector("#summary");

  let envelope = null;
  let portal = null;
  const view = { query: "", category: "all" };

  function bytesToB64(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function b64ToBytes(value) {
    const bin = atob(value);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function fingerprint(enc) {
    const text = enc && enc.data ? String(enc.data.ciphertext || "") : "";
    return text.slice(0, 40) + ":" + text.slice(-40) + ":" + text.length;
  }

  async function deriveWrapKey(secret, salt, iterations, hash) {
    const baseKey = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations, hash },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function importDataKey(raw) {
    return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, true, [
      "encrypt",
      "decrypt",
    ]);
  }

  async function unwrapDataKey(secret, wrap, kdf) {
    const salt = b64ToBytes(wrap.salt);
    const iv = b64ToBytes(wrap.iv);
    const wrapped = b64ToBytes(wrap.wrappedKey);
    const key = await deriveWrapKey(secret, salt, iterationsOf(kdf), hashOf(kdf));
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, wrapped);
    return importDataKey(raw);
  }

  function iterationsOf(kdf) {
    const iterations = Number(kdf && kdf.iterations);
    if (!Number.isFinite(iterations) || iterations < 200000) throw new Error("invalid kdf");
    return iterations;
  }

  function hashOf(kdf) {
    return (kdf && kdf.hash) || "SHA-256";
  }

  function kdfParams(enc) {
    return enc && enc.kdf ? enc.kdf : { iterations: 210000, hash: "SHA-256" };
  }

  async function decryptCatalog(dataKey, data) {
    const iv = b64ToBytes(data.iv);
    const ciphertext = b64ToBytes(data.ciphertext);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, dataKey, ciphertext);
    const parsed = JSON.parse(new TextDecoder().decode(plain));
    if (!parsed || !Array.isArray(parsed.categories) || !Array.isArray(parsed.apps)) {
      throw new Error("invalid catalog");
    }
    return parsed;
  }

  function readRemembered() {
    try {
      const raw = localStorage.getItem(REMEMBER_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      if (!saved || saved.fp !== fingerprint(envelope) || !saved.key) return null;
      return b64ToBytes(saved.key);
    } catch {
      return null;
    }
  }

  async function rememberDataKey(dataKey) {
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", dataKey));
    localStorage.setItem(
      REMEMBER_KEY,
      JSON.stringify({ fp: fingerprint(envelope), key: bytesToB64(raw) })
    );
  }

  function forgetRemembered() {
    try {
      localStorage.removeItem(REMEMBER_KEY);
    } catch {
      /* private mode */
    }
  }

  function sessionLocked() {
    try {
      return sessionStorage.getItem(SESSION_LOCK_KEY) === "1";
    } catch {
      return false;
    }
  }

  function setSessionLocked(locked) {
    try {
      if (locked) sessionStorage.setItem(SESSION_LOCK_KEY, "1");
      else sessionStorage.removeItem(SESSION_LOCK_KEY);
    } catch {
      /* private mode */
    }
  }

  function isIPv4(value) {
    return IPV4.test(String(value || "").trim());
  }

  async function fetchWithTimeout(url, ms) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
      return await fetch(url, { cache: "no-store", signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function getPublicIPv4() {
    for (const url of IP_ENDPOINTS) {
      try {
        const res = await fetchWithTimeout(url, 5000);
        if (!res.ok) continue;
        const data = await res.json();
        const ip = String((data && (data.ip || data.query)) || "").trim();
        if (isIPv4(ip)) return ip;
      } catch {
        /* try the next endpoint */
      }
    }
    return null;
  }

  function setBodyState(state) {
    document.body.classList.remove("is-booting", "is-locked", "is-unlocked");
    document.body.classList.add(state);
  }

  function showGate(status, showForm) {
    setBodyState("is-locked");
    gate.hidden = false;
    suite.hidden = true;
    lockBtn.hidden = true;
    gateStatus.textContent = status;
    gateForm.hidden = !showForm;
    if (showForm) passwordInput.focus();
  }

  function showError(message) {
    gateError.textContent = message;
    gateError.hidden = false;
    passwordInput.setAttribute("aria-invalid", "true");
  }

  function clearError() {
    gateError.hidden = true;
    passwordInput.removeAttribute("aria-invalid");
  }

  async function unlockWithKey(dataKey) {
    const data = await decryptCatalog(dataKey, envelope.data);
    portal = buildPortal(data);
    setSessionLocked(false);
    setBodyState("is-unlocked");
    gate.hidden = true;
    suite.hidden = false;
    lockBtn.hidden = false;
    portal.mount();
  }

  async function tryRemembered() {
    const raw = readRemembered();
    if (!raw) return false;
    try {
      await unlockWithKey(await importDataKey(raw));
      return true;
    } catch {
      forgetRemembered();
      return false;
    }
  }

  async function tryIpUnlock() {
    const ip = await getPublicIPv4();
    if (!ip) return false;
    try {
      const dataKey = await unwrapDataKey(ip, envelope.ip, kdfParams(envelope));
      await unlockWithKey(dataKey);
      return true;
    } catch {
      return false;
    }
  }

  async function onSubmit(event) {
    event.preventDefault();
    clearError();
    const secret = passwordInput.value;
    if (!secret) {
      showError("請輸入密碼");
      return;
    }
    unlockBtn.disabled = true;
    const previousStatus = gateStatus.textContent;
    gateStatus.textContent = "正在開啟…";
    try {
      const dataKey = await unwrapDataKey(secret, envelope.pw, kdfParams(envelope));
      if (rememberInput.checked) await rememberDataKey(dataKey);
      else forgetRemembered();
      passwordInput.value = "";
      await unlockWithKey(dataKey);
    } catch {
      showError("密碼不正確");
      passwordInput.select();
      gateStatus.textContent = previousStatus;
    } finally {
      unlockBtn.disabled = false;
    }
  }

  function lockNow() {
    portal = null;
    forgetRemembered();
    setSessionLocked(true);
    chips.replaceChildren();
    catalog.replaceChildren();
    summary.textContent = "";
    input.value = "";
    clearBtn.hidden = true;
    rememberInput.checked = false;
    passwordInput.value = "";
    view.query = "";
    view.category = "all";
    clearError();
    showGate("請輸入密碼後才能看到列表。若你在公司內網，會自動開啟。", true);
  }

  function usable(app) {
    return Boolean(app && String(app.name || "").trim() && String(app.url || "").trim());
  }

  function norm(value) {
    return String(value || "").trim().toLowerCase();
  }

  function initial(name) {
    const first = Array.from(String(name).trim())[0] || "•";
    return /[a-z]/i.test(first) ? first.toUpperCase() : first;
  }

  function colorFor(name) {
    let hash = 0;
    for (const char of String(name)) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    return PALETTE[hash % PALETTE.length];
  }

  function svgEl(name, attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  }

  function externalMark() {
    const svg = svgEl("svg", { viewBox: "0 0 24 24", class: "ext", "aria-hidden": "true" });
    for (const d of ["M7 17 17 7", "M10 7h7v7"]) {
      svg.append(
        svgEl("path", {
          d,
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "1.8",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        })
      );
    }
    return svg;
  }

  function buildPortal(data) {
    const categories = (Array.isArray(data.categories) ? data.categories : [])
      .filter((item) => item && item.id && item.name)
      .map((item) => ({
        id: String(item.id),
        name: String(item.name),
        order: Number(item.order) || 0,
      }))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "zh-Hant"));

    const categoryById = new Map(categories.map((item) => [item.id, item]));
    const apps = (Array.isArray(data.apps) ? data.apps : []).filter(usable);
    const params = new URLSearchParams(location.search);

    function categoryName(id) {
      const found = categoryById.get(String(id || ""));
      return found ? found.name : "其他";
    }

    function matches(app) {
      if (view.category !== "all" && String(app.category) !== view.category) return false;
      const query = norm(view.query);
      if (!query) return true;
      return [app.name, app.description, categoryName(app.category)].some((value) =>
        norm(value).includes(query)
      );
    }

    function makeCard(app) {
      const link = document.createElement("a");
      link.className = "card";
      link.href = String(app.url);
      link.target = "_blank";
      link.rel = "noopener noreferrer";

      const icon = document.createElement("span");
      icon.className = "icon";
      const letter = document.createElement("span");
      letter.className = "letter";
      letter.textContent = initial(app.name);
      letter.style.background = colorFor(app.name);
      letter.hidden = true;
      icon.append(letter);

      const iconUrl = String(app.icon || "").trim();
      if (iconUrl) {
        const img = document.createElement("img");
        img.alt = "";
        img.width = 56;
        img.height = 56;
        img.decoding = "async";
        img.addEventListener("error", () => {
          img.remove();
          letter.hidden = false;
        });
        img.src = iconUrl;
        icon.append(img);
      } else {
        letter.hidden = false;
      }

      const body = document.createElement("span");
      body.className = "body";
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = String(app.name);
      const desc = document.createElement("span");
      desc.className = "desc";
      desc.textContent = String(app.description || "");
      const opened = document.createElement("span");
      opened.className = "sr-only";
      opened.textContent = "（在新分頁開啟）";
      body.append(name, desc, opened);
      link.append(icon, body, externalMark());
      return link;
    }

    function render() {
      const visible = apps.filter(matches);
      summary.textContent = visible.length + " 個 App";
      catalog.replaceChildren();

      if (!visible.length) {
        const empty = document.createElement("div");
        empty.className = "empty";
        const text = document.createElement("p");
        const query = view.query.trim();
        text.textContent = query ? "沒有符合「" + query + "」的 App" : "這個分類還沒有 App";
        empty.append(text);
        if (query || view.category !== "all") {
          const reset = document.createElement("button");
          reset.type = "button";
          reset.className = "reset";
          reset.textContent = "清除篩選";
          reset.addEventListener("click", () => {
            view.query = "";
            view.category = "all";
            input.value = "";
            clearBtn.hidden = true;
            syncChips();
            render();
            input.focus();
          });
          empty.append(reset);
        }
        catalog.append(empty);
        return;
      }

      const groups = [];
      const seen = new Map();
      for (const category of categories) {
        const bucket = [];
        seen.set(category.id, bucket);
        groups.push({ name: category.name, apps: bucket });
      }
      const other = [];
      for (const app of visible) {
        const bucket = seen.get(String(app.category));
        if (bucket) bucket.push(app);
        else other.push(app);
      }
      if (other.length) groups.push({ name: "其他", apps: other });

      for (const group of groups) {
        if (!group.apps.length) continue;
        const section = document.createElement("section");
        section.className = "group";
        const head = document.createElement("div");
        head.className = "group-head";
        const title = document.createElement("h2");
        title.textContent = group.name;
        const count = document.createElement("span");
        count.className = "count";
        count.textContent = String(group.apps.length);
        head.append(title, count);
        const grid = document.createElement("div");
        grid.className = "grid";
        for (const app of group.apps) grid.append(makeCard(app));
        section.append(head, grid);
        catalog.append(section);
      }
    }

    function syncChips() {
      for (const button of chips.querySelectorAll(".chip")) {
        button.setAttribute("aria-pressed", button.dataset.category === view.category ? "true" : "false");
      }
    }

    function chipButton(id, label) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.dataset.category = id;
      button.textContent = label;
      button.setAttribute("aria-pressed", id === view.category ? "true" : "false");
      button.addEventListener("click", () => {
        view.category = id;
        syncChips();
        render();
      });
      return button;
    }

    function mount() {
      view.query = "";
      view.category = "all";
      const requestedCategory = params.get("cat");
      if (requestedCategory && (requestedCategory === "all" || categoryById.has(requestedCategory))) {
        view.category = requestedCategory;
      }
      const requestedQuery = params.get("q");
      if (requestedQuery) {
        view.query = requestedQuery;
        input.value = requestedQuery;
        clearBtn.hidden = false;
      } else {
        input.value = "";
        clearBtn.hidden = true;
      }

      chips.replaceChildren();
      chips.append(chipButton("all", "全部"));
      for (const category of categories) chips.append(chipButton(category.id, category.name));
      render();
    }

    return { mount, render };
  }

  searchForm.addEventListener("submit", (event) => event.preventDefault());
  input.addEventListener("input", () => {
    view.query = input.value;
    clearBtn.hidden = !input.value;
    if (portal) portal.render();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && input.value) {
      input.value = "";
      view.query = "";
      clearBtn.hidden = true;
      if (portal) portal.render();
    }
  });
  clearBtn.addEventListener("click", () => {
    input.value = "";
    view.query = "";
    clearBtn.hidden = true;
    if (portal) portal.render();
    input.focus();
  });

  gateForm.addEventListener("submit", onSubmit);
  passwordInput.addEventListener("input", () => {
    if (!gateError.hidden) clearError();
  });
  lockBtn.addEventListener("click", lockNow);

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  (async function boot() {
    try {
      const res = await fetch(ENC_URL, { cache: "no-store" });
      if (!res.ok) throw new Error("missing envelope");
      envelope = await res.json();
      if (!envelope || !envelope.data || !envelope.pw || !envelope.ip) {
        throw new Error("invalid envelope");
      }
    } catch {
      showGate("無法載入入口資料，請稍後再試。", false);
      return;
    }

    if (!sessionLocked() && (await tryRemembered())) return;

    gateStatus.textContent = "正在確認是否在公司內網…";
    if (!sessionLocked() && (await tryIpUnlock())) return;

    showGate("請輸入密碼後才能看到列表。若你在公司內網，會自動開啟。", true);
  })();
})();
