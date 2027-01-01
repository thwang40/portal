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
  const PALETTE = ["#0f766e", "#1d4ed8", "#b45309", "#be123c", "#6d28d9", "#0369a1"];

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
  const syncBar = document.querySelector("#sync-bar");
  const syncStatus = document.querySelector("#sync-status");
  const syncIn = document.querySelector("#sync-in");
  const syncOut = document.querySelector("#sync-out");
  const syncRefresh = document.querySelector("#sync-refresh");
  const overviewStats = document.querySelector("#overview-stats");
  const overviewRecent = document.querySelector("#overview-recent");
  const overviewSync = document.querySelector("#overview-sync");
  const overviewXp = document.querySelector("#overview-xp");
  const overviewBar = document.querySelector("#overview-bar");
  const overviewNext = document.querySelector("#overview-next");
  const detailPage = document.querySelector("#detail-page");
  const detailBody = document.querySelector("#detail-body");
  const detailBack = document.querySelector("#detail-back");

  let envelope = null;
  let portal = null;
  const view = { query: "", category: "all" };
  let refreshTimer = 0;
  let cloudStarted = false;
  let detailApp = null;
  let listScroll = 0;
  let ignorePop = false;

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
    syncBar.hidden = false;
    portal.mount();
    startCloud();
    refreshProgress();
    syncDetailFromLocation(false);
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
    overviewStats.textContent = "";
    overviewRecent.textContent = "";
    overviewSync.textContent = "";
    if (overviewXp) overviewXp.textContent = "";
    if (overviewNext) overviewNext.textContent = "";
    hideDetailPage(false);
    clearDetailHash();
    syncBar.hidden = true;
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
      const note = noteText(app);
      return [app.name, app.description, categoryName(app.category), note].some((value) =>
        norm(value).includes(query)
      );
    }

    function cloudState() {
      return window.PortalCloud ? window.PortalCloud.getState() : { signedIn: false };
    }

    function noteText(app) {
      if (!window.PortalProgress) return "";
      const notes = window.PortalProgress.readNotes();
      return String(notes[window.PortalProgress.noteId(app)] || "");
    }

    function stopCardNav(event) {
      event.preventDefault();
      event.stopPropagation();
    }

    function stopCardBubble(event) {
      event.stopPropagation();
    }

    function makeProgress(app) {
      const wrap = document.createElement("div");
      wrap.className = "progress";
      if (!window.PortalProgress) return wrap;
      const info = window.PortalProgress.progressFor(app, {
        signedIn: cloudState().signedIn,
      });
      if (!info.tracked) return wrap;

      if (info.needsSignIn) {
        const prompt = document.createElement("button");
        prompt.type = "button";
        prompt.className = "sync-prompt";
        prompt.textContent = "☁️ 登入同步存檔";
        prompt.addEventListener("click", (event) => {
          stopCardNav(event);
          if (window.PortalCloud) window.PortalCloud.signIn();
        });
        wrap.append(prompt);
      } else if (info.empty) {
        const empty = document.createElement("p");
        empty.className = "progress-empty";
        empty.textContent = info.emptyLabel === "尚未有紀錄" ? "尚未開始挑戰" : info.emptyLabel || "尚未開始挑戰";
        wrap.append(empty);
      } else {
        const meter = document.createElement("div");
        meter.className = "meter";
        const ratio = document.createElement("p");
        ratio.className = "meter-ratio";
        ratio.textContent = info.ratio + "  ·  " + info.percent + "%";
        const bar = document.createElement("div");
        bar.className = "meter-bar xp-bar";
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", String(info.total || 0));
        bar.setAttribute("aria-valuenow", String(info.done || 0));
        const fill = document.createElement("span");
        fill.style.width = info.percent + "%";
        bar.append(fill);
        meter.append(ratio, bar);
        wrap.append(meter);

        if (info.chips && info.chips.length) {
          const chipsRow = document.createElement("p");
          chipsRow.className = "lang-chips";
          chipsRow.textContent = info.chips.join(" · ");
          wrap.append(chipsRow);
        }

        const pos = document.createElement("p");
        pos.className = "progress-pos";
        const lead = String(info.position || "已有學習紀錄").split(" · ")[0];
        pos.textContent = (info.kind === "ms" ? "📍 " : "⚔️ ") + lead;
        wrap.append(pos);
      }

      const note = noteText(app);
      const noteRow = document.createElement("div");
      noteRow.className = "note-row";
      const noteTextEl = document.createElement("p");
      noteTextEl.className = "note-text";
      noteTextEl.textContent = note ? "📝 " + note : "📝 冒險筆記";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "note-edit";
      edit.textContent = note ? "改" : "寫";
      edit.addEventListener("click", (event) => {
        stopCardNav(event);
        openNoteEditor(app, wrap);
      });
      noteRow.append(noteTextEl, edit);
      wrap.append(noteRow);
      return wrap;
    }

    function openNoteEditor(app, wrap) {
      if (wrap.querySelector(".note-form")) return;
      const form = document.createElement("form");
      form.className = "note-form";
      const inputEl = document.createElement("textarea");
      inputEl.rows = 2;
      inputEl.maxLength = 200;
      inputEl.value = noteText(app);
      inputEl.placeholder = "例如：學到第 13 課、下次從器官註記繼續";
      const actions = document.createElement("div");
      actions.className = "note-actions";
      const save = document.createElement("button");
      save.type = "submit";
      save.className = "note-save";
      save.textContent = "儲存";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "note-cancel";
      cancel.textContent = "取消";
      actions.append(save, cancel);
      form.append(inputEl, actions);
      form.addEventListener("click", stopCardBubble);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        event.stopPropagation();
        window.PortalProgress.writeNote(window.PortalProgress.noteId(app), inputEl.value);
        render();
      });
      cancel.addEventListener("click", (event) => {
        stopCardNav(event);
        form.remove();
      });
      wrap.append(form);
      inputEl.focus();
    }

    function makeIcon(app) {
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
      return icon;
    }

    function makeOpenLink(app) {
      const link = document.createElement("a");
      link.className = "card-open";
      link.href = String(app.url);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", "開啟 " + app.name);
      link.append(externalMark());
      link.addEventListener("click", (event) => {
        event.stopPropagation();
      });
      return link;
    }

    function tracksProgress(app) {
      return Boolean(window.PortalProgress && window.PortalProgress.identifyApp(app));
    }

    function openAppUrl(app) {
      const url = String((app && app.url) || "").trim();
      if (url) location.assign(url);
    }

    function makeCard(app) {
      const tracked = tracksProgress(app);
      const card = document.createElement("article");
      card.className = "card";
      card.tabIndex = 0;
      card.dataset.kind = tracked ? window.PortalProgress.identifyApp(app) : "";
      card.dataset.cat = String(app.category || "");
      card.setAttribute("aria-label", tracked ? app.name + "，查看學習進度" : "開啟 " + app.name);

      const main = document.createElement("div");
      main.className = "card-link";

      const body = document.createElement("span");
      body.className = "body";
      const nameRow = document.createElement("span");
      nameRow.className = "name-row";
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = String(app.name);
      nameRow.append(name);
      if (tracked) {
        const rank = document.createElement("span");
        rank.className = "rank-pill";
        const info = window.PortalProgress.progressFor(app, { signedIn: cloudState().signedIn });
        rank.textContent = info && info.rank ? info.rank.label : "新手";
        nameRow.append(rank);
      }
      const desc = document.createElement("span");
      desc.className = "desc";
      desc.textContent = String(app.description || "");
      const hint = document.createElement("span");
      hint.className = "sr-only";
      hint.textContent = tracked ? "（查看學習進度）" : "（開啟）";
      body.append(nameRow, desc, hint);
      main.append(makeIcon(app), body);
      card.append(main, makeOpenLink(app), makeProgress(app));

      function activateCard() {
        if (tracked) openDetail(app, card);
        else openAppUrl(app);
      }

      card.addEventListener("click", (event) => {
        if (event.target.closest("a, button, textarea, input, form, label")) return;
        activateCard();
      });
      card.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        if (event.target !== card) return;
        event.preventDefault();
        activateCard();
      });
      return card;
    }

    function renderOverview() {
      if (!window.PortalProgress) return;
      const stats = window.PortalProgress.summarize(apps, { signedIn: cloudState().signedIn });
      const player = stats.player || { level: 1, title: "見習旅人", xp: stats.completed, into: 0, next: 25, percent: 0 };
      overviewStats.textContent = "LV. " + player.level + " · " + player.title;
      if (overviewXp) overviewXp.textContent = player.xp + " XP";
      if (overviewBar) {
        overviewBar.setAttribute("aria-valuemax", String(player.next));
        overviewBar.setAttribute("aria-valuenow", String(player.into));
        const fill = overviewBar.querySelector("span");
        if (fill) fill.style.width = player.percent + "%";
      }
      if (overviewNext) overviewNext.textContent = player.into + " / " + player.next;
      overviewRecent.textContent = stats.recentName
        ? "最近挑戰：" + stats.recentName
        : "最近挑戰：尚無紀錄";
      const cloud = cloudState();
      if (cloud.loading) overviewSync.textContent = "☁️ 同步存檔中…";
      else if (cloud.signedIn) overviewSync.textContent = "☁️ 雲端存檔已同步";
      else overviewSync.textContent = "☁️ 登入同步存檔";
    }

    function render() {
      const visible = apps.filter(matches);
      summary.textContent = visible.length + " 個 App";
      renderOverview();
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
        section.dataset.cat = String(group.apps[0] && group.apps[0].category || "");
        const head = document.createElement("div");
        head.className = "group-head";
        const title = document.createElement("h2");
        title.textContent = group.name;
        const count = document.createElement("span");
        count.className = "count";
        count.textContent = String(group.apps.length);
        head.append(title, count);
        section.dataset.cat = String(group.apps[0] && group.apps[0].category || "");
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

    function findApp(key) {
      return apps.find((app) => window.PortalProgress && window.PortalProgress.identifyApp(app) === key) || null;
    }

    return { mount, render, categoryName, findApp };
  }

  function cloudState() {
    return window.PortalCloud ? window.PortalCloud.getState() : { signedIn: false, loading: false };
  }

  function paintSyncBar() {
    const cloud = cloudState();
    if (cloud.loading) syncStatus.textContent = "正在同步…";
    else if (cloud.error) syncStatus.textContent = cloud.error;
    else if (cloud.signedIn) syncStatus.textContent = cloud.email || "雲端已登入";
    else syncStatus.textContent = "雲端未登入";
    syncIn.hidden = cloud.signedIn;
    syncOut.hidden = !cloud.signedIn;
    syncRefresh.hidden = !cloud.signedIn;
    syncRefresh.disabled = Boolean(cloud.loading);
  }

  function refreshProgress() {
    paintSyncBar();
    if (portal) portal.render();
    if (detailApp) renderDetail();
  }

  function detailKeyFromHash() {
    const hash = String(location.hash || "").replace(/^#/, "");
    const match = hash.match(/(?:^|&)detail=([a-z0-9-]+)/i);
    return match ? match[1] : "";
  }

  function hashWithDetail(key) {
    const params = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
    if (key) params.set("detail", key);
    else params.delete("detail");
    const text = params.toString();
    return text ? "#" + text : "";
  }

  function clearDetailHash() {
    if (!detailKeyFromHash()) return;
    ignorePop = true;
    history.replaceState(null, "", location.pathname + location.search);
    ignorePop = false;
  }

  function hideDetailPage(restoreScroll) {
    detailApp = null;
    if (detailPage) detailPage.hidden = true;
    if (suite && document.body.classList.contains("is-unlocked")) suite.hidden = false;
    document.body.classList.remove("is-detail");
    if (restoreScroll) {
      const y = listScroll;
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
  }

  function showDetailPage(app) {
    detailApp = app;
    if (suite) suite.hidden = true;
    if (detailPage) detailPage.hidden = false;
    document.body.classList.add("is-detail");
    renderDetail();
    window.scrollTo(0, 0);
  }

  function returnToList() {
    if (detailKeyFromHash()) {
      history.back();
      return;
    }
    hideDetailPage(true);
  }

  function syncDetailFromLocation(restoreScroll) {
    if (!portal || document.body.classList.contains("is-locked")) {
      hideDetailPage(false);
      return;
    }
    const key = detailKeyFromHash();
    if (!key) {
      hideDetailPage(restoreScroll);
      return;
    }
    const app = portal.findApp(key);
    if (!app) {
      hideDetailPage(restoreScroll);
      return;
    }
    showDetailPage(app);
  }

  function openAppButton(app) {
    const link = document.createElement("a");
    link.className = "detail-open";
    link.href = String(app.url);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "▶ 開始挑戰 ↗";
    return link;
  }

  function addMeter(parent, done, total, percent, label) {
    const meter = document.createElement("div");
    meter.className = "meter detail-meter";
    const bar = document.createElement("div");
    bar.className = "meter-bar xp-bar";
    bar.setAttribute("role", "progressbar");
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", String(total || 0));
    bar.setAttribute("aria-valuenow", String(done || 0));
    const fill = document.createElement("span");
    fill.style.width = (percent || 0) + "%";
    bar.append(fill);
    const ratio = document.createElement("p");
    ratio.className = "meter-ratio";
    ratio.textContent = (label ? label + " " : "") + done + " / " + total + "（" + (percent || 0) + "%）";
    meter.append(bar, ratio);
    parent.append(meter);
  }

  function addStats(parent, stats) {
    if (!stats || !stats.length) return;
    const grid = document.createElement("dl");
    grid.className = "detail-stats";
    for (const item of stats) {
      const wrap = document.createElement("div");
      const dt = document.createElement("dt");
      dt.textContent = item.label;
      const dd = document.createElement("dd");
      dd.textContent = item.value;
      wrap.append(dt, dd);
      grid.append(wrap);
    }
    parent.append(grid);
  }

  function addList(parent, list) {
    if (!list) return;
    const section = document.createElement("section");
    section.className = "detail-section";
    const title = document.createElement("h3");
    title.textContent = list.title;
    section.append(title);
    if (!list.items || !list.items.length) {
      const empty = document.createElement("p");
      empty.className = "detail-empty";
      empty.textContent = list.empty || "尚無紀錄";
      section.append(empty);
    } else {
      const ul = document.createElement("ul");
      ul.className = "detail-list";
      for (const item of list.items) {
        const li = document.createElement("li");
        const text = document.createElement("span");
        text.textContent = item.text;
        li.append(text);
        if (item.meta) {
          const meta = document.createElement("em");
          meta.textContent = item.meta;
          li.append(meta);
        }
        ul.append(li);
      }
      section.append(ul);
    }
    parent.append(section);
  }

  function addTags(parent, tags) {
    if (!tags) return;
    const section = document.createElement("section");
    section.className = "detail-section";
    const title = document.createElement("h3");
    title.textContent = tags.title;
    section.append(title);
    if (!tags.items || !tags.items.length) {
      const empty = document.createElement("p");
      empty.className = "detail-empty";
      empty.textContent = tags.empty || "尚無紀錄";
      section.append(empty);
      parent.append(section);
      return;
    }
    const wrap = document.createElement("div");
    wrap.className = "detail-tags";
    const preview = tags.preview || tags.items.length;
    const paint = (limit) => {
      wrap.replaceChildren();
      tags.items.slice(0, limit).forEach((item) => {
        const chip = document.createElement("span");
        chip.className = "detail-tag";
        chip.textContent = item;
        wrap.append(chip);
      });
    };
    paint(Math.min(preview, tags.items.length));
    section.append(wrap);
    if (tags.items.length > preview) {
      const more = document.createElement("button");
      more.type = "button";
      more.className = "detail-more";
      more.textContent = "展開全部 " + tags.items.length + " 個";
      more.addEventListener("click", () => {
        paint(tags.items.length);
        more.remove();
      });
      section.append(more);
    }
    parent.append(section);
  }

  function renderDetail() {
    if (!detailApp || !window.PortalProgress || !detailBody) return;
    const app = detailApp;
    const detail = window.PortalProgress.detailFor(app, {
      signedIn: cloudState().signedIn,
    });
    const info = detail.progress;
    detailBody.replaceChildren();

    const hero = document.createElement("section");
    hero.className = "detail-hero";
    const head = document.createElement("div");
    head.className = "detail-head";
    const icon = document.createElement("span");
    icon.className = "icon";
    const letter = document.createElement("span");
    letter.className = "letter";
    letter.textContent = initial(app.name);
    letter.style.background = colorFor(app.name);
    icon.append(letter);
    const iconUrl = String(app.icon || "").trim();
    if (iconUrl) {
      const img = document.createElement("img");
      img.alt = "";
      img.width = 56;
      img.height = 56;
      img.addEventListener("error", () => {
        img.remove();
        letter.hidden = false;
      });
      letter.hidden = true;
      img.src = iconUrl;
      icon.append(img);
    }
    const meta = document.createElement("div");
    meta.className = "detail-meta";
    const title = document.createElement("h2");
    title.id = "detail-title";
    title.textContent = String(app.name);
    const sub = document.createElement("p");
    sub.className = "detail-sub";
    const category = portal && portal.categoryName ? portal.categoryName(app.category) : "";
    const rankLabel = info.rank ? info.rank.label : "";
    sub.textContent = [category, rankLabel, detail.sourceLabel, detail.lastActivity ? "最近活動 " + detail.lastActivity : ""]
      .filter(Boolean)
      .join(" · ");
    meta.append(title, sub);
    head.append(icon, meta, openAppButton(app));
    hero.append(head);

    if (info.tracked && !info.needsSignIn) {
      addMeter(hero, info.done || 0, info.total || 0, info.percent || 0);
    } else if (info.empty) {
      const empty = document.createElement("p");
      empty.className = "detail-empty";
      empty.textContent = info.emptyLabel || "尚未開始";
      hero.append(empty);
    }
    detailBody.append(hero);

    if (detail.hint) {
      const hint = document.createElement("p");
      hint.className = "detail-hint";
      hint.textContent = detail.hint;
      detailBody.append(hint);
    }

    if (detail.needsSignIn || info.needsSignIn) {
      const sign = document.createElement("button");
      sign.type = "button";
      sign.className = "detail-signin";
      sign.textContent = detail.signInLabel || "☁️ 登入 Google 同步雲端存檔";
      sign.addEventListener("click", () => {
        if (window.PortalCloud) window.PortalCloud.signIn();
      });
      detailBody.append(sign);
    }

    if (detail.hud && detail.hud.length) {
      const strip = document.createElement("div");
      strip.className = "hud-pills";
      detail.hud.forEach((pill) => {
        const item = document.createElement("div");
        item.className = "hud-pill";
        item.innerHTML = "";
        const icon = document.createElement("span");
        icon.textContent = pill.icon || "✦";
        const text = document.createElement("span");
        text.textContent = pill.label + " " + pill.value;
        item.append(icon, text);
        strip.append(item);
      });
      detailBody.append(strip);
    }

    if (detail.meters) {
      const block = document.createElement("section");
      block.className = "detail-section";
      const heading = document.createElement("h3");
      heading.textContent = detail.progress.kind === "ha" ? "發現進度" : "語言精通";
      block.append(heading);
      const flags = { 日文: "🇯🇵", 印尼文: "🇮🇩", 英文: "🇬🇧" };
      detail.meters.forEach((meter) => {
        const rank = window.PortalProgress.rankFor(meter.percent);
        addMeter(block, meter.done, meter.total, meter.percent, (flags[meter.label] || "") + " " + meter.label + " · " + rank.label);
      });
      detailBody.append(block);
    }

    if (detail.stages && detail.stages.length) {
      const block = document.createElement("section");
      block.className = "detail-section";
      const heading = document.createElement("h3");
      heading.textContent = detail.progress.kind === "id" ? "Preply 關卡" : "關卡地圖";
      const grid = document.createElement("div");
      grid.className = "stage-grid";
      detail.stages.forEach((stage) => {
        const tile = document.createElement("div");
        tile.className = "stage-tile is-" + stage.state;
        const label = document.createElement("strong");
        label.textContent = stage.label + (stage.state === "cleared" ? " ★" : "");
        const metaLine = document.createElement("span");
        metaLine.textContent = stage.meta || ("對 " + stage.dialogue + " · 文 " + stage.grammar);
        const mini = document.createElement("i");
        mini.style.width = stage.percent + "%";
        tile.append(label, metaLine, mini);
        grid.append(tile);
      });
      block.append(heading, grid);
      detailBody.append(block);
    }

    addStats(detailBody, detail.stats);

    if (detail.modules) {
      const block = document.createElement("section");
      block.className = "detail-section";
      const heading = document.createElement("h3");
      heading.textContent = "技能關卡";
      block.append(heading);
      const modules = document.createElement("div");
      modules.className = "detail-modules";
      block.append(modules);
      detail.modules.forEach((mod) => {
        const row = document.createElement("div");
        row.className = "detail-module";
        const name = document.createElement("p");
        name.className = "detail-module-name";
        name.textContent = mod.name + (mod.percent >= 100 ? " · 已通關 ★" : " · " + mod.percent + "%");
        row.append(name);
        addMeter(row, mod.percent, 100, mod.percent);
        const extra = document.createElement("p");
        extra.className = "detail-module-meta";
        extra.textContent = mod.practice + " · " + mod.quiz;
        row.append(extra);
        modules.append(row);
      });
      detailBody.append(block);
    }

    addTags(detailBody, detail.tags);
    (detail.lists || []).forEach((list) => addList(detailBody, list));

    const noteSection = document.createElement("section");
    noteSection.className = "detail-section";
    const noteTitle = document.createElement("h3");
    noteTitle.textContent = "📝 冒險筆記 / 學到哪";
    const form = document.createElement("form");
    form.className = "note-form";
    const inputEl = document.createElement("textarea");
    inputEl.rows = 3;
    inputEl.maxLength = 200;
    inputEl.value = window.PortalProgress.readNotes()[window.PortalProgress.noteId(app)] || "";
    inputEl.placeholder = "例如：學到第 13 課、下次從器官註記繼續";
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "note-save";
    save.textContent = "儲存筆記";
    form.append(inputEl, save);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      window.PortalProgress.writeNote(window.PortalProgress.noteId(app), inputEl.value);
      if (portal) portal.render();
      renderDetail();
    });
    noteSection.append(noteTitle, form);
    detailBody.append(noteSection);

    const foot = document.createElement("div");
    foot.className = "detail-foot";
    foot.append(openAppButton(app));
    detailBody.append(foot);
  }

  function openDetail(app) {
    const key = window.PortalProgress ? window.PortalProgress.identifyApp(app) : "";
    if (!key) return;
    listScroll = window.scrollY;
    history.pushState({ portalDetail: key, listScroll }, "", location.pathname + location.search + hashWithDetail(key));
    showDetailPage(app);
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshProgress, 80);
  }

  function startCloud() {
    if (!window.PortalCloud) return;
    if (!cloudStarted) {
      cloudStarted = true;
      window.PortalCloud.onChange(() => {
        paintSyncBar();
        if (portal) portal.render();
        if (detailApp) renderDetail();
      });
    }
    window.PortalCloud.start().then(() => {
      paintSyncBar();
      if (portal) portal.render();
    });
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
  detailBack.addEventListener("click", returnToList);
  window.addEventListener("popstate", (event) => {
    if (ignorePop) return;
    if (event.state && typeof event.state.listScroll === "number") listScroll = event.state.listScroll;
    syncDetailFromLocation(true);
  });
  window.addEventListener("hashchange", () => {
    if (ignorePop) return;
    syncDetailFromLocation(true);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && detailApp) {
      event.preventDefault();
      returnToList();
    }
  });
  syncIn.addEventListener("click", () => {
    if (window.PortalCloud) window.PortalCloud.signIn();
  });
  syncOut.addEventListener("click", () => {
    if (window.PortalCloud) window.PortalCloud.signOut();
  });
  syncRefresh.addEventListener("click", () => {
    if (window.PortalCloud) window.PortalCloud.refresh();
    else refreshProgress();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      scheduleRefresh();
      if (window.PortalCloud && cloudState().signedIn) window.PortalCloud.refresh();
    }
  });
  window.addEventListener("focus", scheduleRefresh);
  window.addEventListener("storage", scheduleRefresh);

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
