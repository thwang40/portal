/* 入口學習進度：只讀各 App 的 localStorage／雲端快照，絕不回寫。 */
(function (root) {
  "use strict";

  const NOTES_KEY = "thwang.portal.notes.v1";
  const LANGS = [
    { id: "ja", chip: "日" },
    { id: "id", chip: "印" },
    { id: "en", chip: "英" },
  ];
  const CEO_MODULES = [
    { id: "statements", name: "財報" },
    { id: "treasure", name: "尋寶" },
    { id: "growth", name: "成長" },
    { id: "books", name: "作帳" },
    { id: "gravity", name: "地心引力" },
    { id: "diagnosis", name: "公司診斷" },
  ];
  const DENOM = {
    nh: 202,
    nhDlg: 82,
    nhGram: 120,
    lang: 523,
    globe: 196,
    haSys: 11,
    haOrg: 57,
    ms: 136,
    idVocab: 2018,
    ceo: 6,
  };

  let cloudSnap = null;

  function readRaw(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function readJson(key) {
    const raw = readRaw(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function isObj(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }

  function tsOf(value) {
    if (value == null) return 0;
    if (typeof value === "number" && Number.isFinite(value)) {
      return value < 1e12 ? value * 1000 : value;
    }
    if (typeof value === "string") {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) return parsed;
      const n = Number(value);
      return Number.isFinite(n) ? tsOf(n) : 0;
    }
    if (isObj(value)) {
      return Math.max(
        tsOf(value.u),
        tsOf(value.t),
        tsOf(value.updatedAt),
        tsOf(value.at),
        tsOf(value.updated)
      );
    }
    return 0;
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function formatTime(ts) {
    const n = tsOf(ts);
    if (!n) return "";
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Taipei",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(new Date(n));
      const g = (type) => (parts.find((p) => p.type === type) || {}).value || "";
      if (g("year") && g("hour")) {
        return g("year") + "-" + g("month") + "-" + g("day") + " " + pad(+g("hour") % 24) + ":" + g("minute");
      }
    } catch {
      /* fall through */
    }
    const d = new Date(n);
    return (
      d.getFullYear() +
      "-" +
      pad(d.getMonth() + 1) +
      "-" +
      pad(d.getDate()) +
      " " +
      pad(d.getHours()) +
      ":" +
      pad(d.getMinutes())
    );
  }

  function formatDate(ts) {
    const text = formatTime(ts);
    return text ? text.slice(0, 10) : "";
  }

  function liveFlag(value) {
    if (!value) return false;
    if (value === true) return true;
    if (isObj(value) && value.deleted) return false;
    return true;
  }

  function liveKeys(map) {
    if (!isObj(map)) return [];
    return Object.keys(map).filter((key) => liveFlag(map[key]));
  }

  function itemStore(raw) {
    if (!raw) return { items: {}, tomb: {} };
    if (isObj(raw.items) || isObj(raw.tomb)) {
      return { items: isObj(raw.items) ? raw.items : {}, tomb: isObj(raw.tomb) ? raw.tomb : {} };
    }
    if (!isObj(raw)) return { items: {}, tomb: {} };
    const items = {};
    const tomb = {};
    for (const [key, value] of Object.entries(raw)) {
      if (!value) continue;
      if (isObj(value) && value.deleted) tomb[key] = tsOf(value);
      else items[key] = value === true ? { t: 0, u: 0 } : value;
    }
    return { items, tomb };
  }

  function liveItems(raw) {
    const store = itemStore(raw);
    const items = {};
    for (const [key, value] of Object.entries(store.items)) {
      if (!value) continue;
      if (store.tomb[key] && tsOf(store.tomb[key]) >= tsOf(value)) continue;
      items[key] = value;
    }
    return items;
  }

  function mergeItemStores(localRaw, cloudRaw) {
    const local = itemStore(localRaw);
    const cloud = itemStore(cloudRaw);
    const keys = new Set([
      ...Object.keys(local.items),
      ...Object.keys(local.tomb),
      ...Object.keys(cloud.items),
      ...Object.keys(cloud.tomb),
    ]);
    const items = {};
    for (const key of keys) {
      const localLive = local.items[key] && !(local.tomb[key] && tsOf(local.tomb[key]) >= tsOf(local.items[key]));
      const cloudLive = cloud.items[key] && !(cloud.tomb[key] && tsOf(cloud.tomb[key]) >= tsOf(cloud.items[key]));
      const localTs = Math.max(tsOf(local.items[key]), tsOf(local.tomb[key]));
      const cloudTs = Math.max(tsOf(cloud.items[key]), tsOf(cloud.tomb[key]));
      if (cloudTs > localTs) {
        if (cloudLive) items[key] = cloud.items[key];
      } else if (localTs > cloudTs) {
        if (localLive) items[key] = local.items[key];
      } else if (localLive || cloudLive) {
        items[key] = richer(local.items[key], cloud.items[key]);
      }
    }
    return items;
  }

  function richer(a, b) {
    if (!a) return b;
    if (!b) return a;
    const aKeys = isObj(a) ? Object.keys(a).length : 0;
    const bKeys = isObj(b) ? Object.keys(b).length : 0;
    return bKeys > aKeys ? b : a;
  }

  function unionDone(localMap, cloudMap) {
    const out = {};
    for (const key of liveKeys(localMap)) out[key] = true;
    for (const key of liveKeys(cloudMap)) out[key] = true;
    return out;
  }

  function newerMot(localMot, cloudMot) {
    const local = isObj(localMot) ? localMot : {};
    const cloud = isObj(cloudMot) ? cloudMot : {};
    const localPos = local.pos || {};
    const cloudPos = cloud.pos || {};
    const localTs = tsOf(localPos.u || localPos.updatedAt);
    const cloudTs = tsOf(cloudPos.updatedAt || cloudPos.u);
    const pos =
      cloudTs > localTs
        ? { g: cloudPos.g, u: cloudTs }
        : { g: localPos.g || cloudPos.g, u: Math.max(localTs, cloudTs) };
    const days = Object.assign({}, local.days || {});
    const cloudDays = cloud.days || {};
    for (const [day, value] of Object.entries(cloudDays)) {
      if (!days[day]) days[day] = tsOf(value) || value;
    }
    return { pos, days };
  }

  function pct(done, total) {
    if (!total) return 0;
    return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
  }

  function rankFor(percent) {
    const n = Math.max(0, Math.min(100, Number(percent) || 0));
    if (n >= 100) return { id: "max", label: "★ 滿級", level: 6 };
    if (n >= 75) return { id: "master", label: "大師", level: 5 };
    if (n >= 50) return { id: "skilled", label: "熟練", level: 4 };
    if (n >= 25) return { id: "adventurer", label: "冒險者", level: 3 };
    if (n >= 10) return { id: "apprentice", label: "見習", level: 2 };
    return { id: "novice", label: "新手", level: 1 };
  }

  function playerFromXp(xp) {
    const total = Math.max(0, Number(xp) || 0);
    const step = 25;
    const level = Math.max(1, Math.floor(total / step) + 1);
    const into = total % step;
    const titles = ["見習旅人", "知識冒險者", "關卡獵人", "博學勇者", "傳說學者"];
    const title = titles[Math.min(titles.length - 1, Math.floor((level - 1) / 3))];
    return {
      level,
      title,
      xp: total,
      into,
      next: step,
      percent: Math.round((into / step) * 100),
    };
  }

  function ratioText(done, total) {
    return done + " / " + total;
  }

  function emptyProgress(kind, extra) {
    return Object.assign(
      {
        kind,
        tracked: true,
        empty: true,
        emptyLabel: "尚未開始",
        done: 0,
        total: 0,
        percent: 0,
        ratio: "",
        detail: "",
        position: "尚未有紀錄",
        chips: [],
        recentAt: 0,
        needsSignIn: false,
        source: "local",
        rank: rankFor(0),
      },
      extra || {}
    );
  }

  function identifyApp(app) {
    const name = String((app && app.name) || "");
    if (name.indexOf("撿角日語") >= 0) return "nh";
    if (name.indexOf("印尼語") >= 0) return "id";
    if (name.indexOf("語言情境") >= 0) return "lang";
    if (name.indexOf("超級數字力") >= 0 || name.indexOf("CEO") >= 0) return "ceo";
    if (name.indexOf("World Globe") >= 0) return "globe";
    if (name.indexOf("人體") >= 0) return "ha";
    if (name.indexOf("機械") >= 0) return "ms";
    return "";
  }

  function noteId(app) {
    return identifyApp(app) || String((app && app.name) || "").trim();
  }

  function readNotes() {
    const data = readJson(NOTES_KEY);
    return isObj(data) ? data : {};
  }

  function writeNote(id, text) {
    const notes = readNotes();
    const value = String(text || "").trim();
    if (value) notes[id] = value;
    else delete notes[id];
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
    } catch {
      /* private mode */
    }
    return notes;
  }

  function latestEntry(items) {
    let bestKey = "";
    let best = null;
    let bestTs = 0;
    for (const [key, value] of Object.entries(items || {})) {
      const ts = tsOf(value);
      if (ts >= bestTs) {
        bestTs = ts;
        bestKey = key;
        best = value;
      }
    }
    return best ? { key: bestKey, value: best, ts: bestTs } : null;
  }

  function classifyNh(id) {
    if (/^g\d/.test(id)) return "grammar";
    if (/^t\d/.test(id)) return "vocab";
    return "dialogue";
  }

  function formatTeacherPos(code) {
    const text = String(code || "").trim();
    const match = text.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (!match) return text ? "老師進度 " + text : "";
    return "老師進度 第" + Number(match[1]) + "課 文型" + Number(match[2]);
  }

  function readNhLocal() {
    return {
      listen: readJson("bunkaListen.v2") || {},
      mot: readJson("nhStudy.mot") || {},
      marks: readJson("nhStudy.marks") || {},
    };
  }

  function progressNh(cloud) {
    const local = readNhLocal();
    const cloudDoc = cloud && cloud.nh ? cloud.nh : null;
    const done = unionDone(local.listen.done, cloudDoc && cloudDoc.done);
    const ids = Object.keys(done);
    let dialogues = 0;
    let grammar = 0;
    for (const id of ids) {
      const kind = classifyNh(id);
      if (kind === "dialogue") dialogues += 1;
      else if (kind === "grammar") grammar += 1;
    }
    const completed = dialogues + grammar;
    const mot = newerMot(local.mot, cloudDoc && cloudDoc.mot);
    const marks = mergeItemStores(local.marks, cloudDoc && cloudDoc.marks);
    const latestMark = latestEntry(marks);
    const review = Object.assign({}, local.listen.review || {});
    if (cloudDoc && isObj(cloudDoc.review)) {
      for (const [key, value] of Object.entries(cloudDoc.review)) {
        if (!liveFlag(value)) continue;
        if (!review[key] || tsOf(value) > tsOf(review[key])) review[key] = value;
      }
    }
    const latestReview = latestEntry(review);
    const days = Object.keys(mot.days || {}).length;
    const recentAt = Math.max(
      tsOf(mot.pos),
      latestMark ? latestMark.ts : 0,
      latestReview ? latestReview.ts : 0,
      ...Object.values(mot.days || {}).map(tsOf)
    );
    const started = completed > 0 || Boolean(mot.pos && mot.pos.g) || days > 0 || Boolean(latestMark);
    if (!started) return emptyProgress("nh", { total: DENOM.nh, ratio: ratioText(0, DENOM.nh) });

    const bits = [];
    const teacher = formatTeacherPos(mot.pos && mot.pos.g);
    if (teacher) bits.push(teacher);
    if (days) bits.push("學習 " + days + " 天");
    if (latestMark) bits.push("最新註記 " + formatTime(latestMark.ts));
    else if (latestReview) bits.push("最近複習 " + formatTime(latestReview.ts));

    return {
      kind: "nh",
      tracked: true,
      empty: false,
      emptyLabel: "",
      done: completed,
      total: DENOM.nh,
      percent: pct(completed, DENOM.nh),
      ratio: ratioText(completed, DENOM.nh),
      detail: "對話 " + dialogues + "/" + DENOM.nhDlg + " · 文型 " + grammar + "/" + DENOM.nhGram,
      position: bits.join(" · ") || "已有學習紀錄",
      chips: [],
      recentAt,
      needsSignIn: false,
      source: cloudDoc ? "merged" : "local",
      rank: rankFor(pct(completed, DENOM.nh)),
    };
  }

  function asList(value) {
    if (!value) return [];
    if (Array.isArray(value)) return value.filter(Boolean);
    if (isObj(value.items)) return Object.values(value.items).filter(Boolean);
    if (isObj(value)) return Object.values(value).filter((item) => item && !(isObj(item) && item.deleted));
    return [];
  }

  function parseIdScope(scope) {
    const text = String(scope || "");
    if (text.indexOf("pl:") === 0) {
      const lesson = Number(String(text.slice(3)).replace(/[^\d]/g, "")) || 0;
      return { kind: "pl", label: lesson ? "Preply 第 " + lesson + " 課" : "Preply" };
    }
    if (text.indexOf("yt:") === 0) return { kind: "yt", label: "YouTube" };
    if (text.indexOf("tb:") === 0) return { kind: "tb", label: "Tatoeba" };
    return { kind: "other", label: text || "課程" };
  }

  function latestIndonesianMark(marks) {
    if (!isObj(marks)) return null;
    let best = null;
    for (const [scope, pack] of Object.entries(marks)) {
      const items = isObj(pack) && isObj(pack.items) ? pack.items : isObj(pack) ? pack : {};
      const scopeTs = tsOf(pack);
      for (const [id, item] of Object.entries(items)) {
        if (!item || (isObj(item) && (item.deleted || item.on === 0 || item.on === false))) continue;
        const ts = Math.max(tsOf(item), scopeTs);
        if (!best || ts >= best.ts) {
          best = {
            scope,
            id,
            n: isObj(item) ? item.n || item.id || id : id,
            ts,
          };
        }
      }
      if (!best && scopeTs) best = { scope, id: "", n: "", ts: scopeTs };
    }
    return best;
  }

  function progressId(cloud, signedIn) {
    if (!signedIn) {
      return emptyProgress("id", {
        emptyLabel: "尚未有紀錄",
        position: "登入雲端同步以顯示進度",
        needsSignIn: true,
        total: DENOM.idVocab,
      });
    }
    const doc = cloud && cloud.id ? cloud.id : null;
    if (!doc) {
      return emptyProgress("id", {
        emptyLabel: "尚未有紀錄",
        total: DENOM.idVocab,
        ratio: "單字 0 / " + DENOM.idVocab,
      });
    }
    const words = asList(doc.words);
    const hard = asList(doc.hard);
    const latest = latestIndonesianMark(doc.marks);
    let markCount = 0;
    if (isObj(doc.marks)) {
      for (const pack of Object.values(doc.marks)) {
        const items = isObj(pack) && isObj(pack.items) ? pack.items : isObj(pack) ? pack : {};
        markCount += Object.keys(items).filter((key) => {
          const item = items[key];
          return item && !(isObj(item) && (item.deleted || item.on === 0 || item.on === false));
        }).length;
      }
    }
    const wordCount = words.length;
    const started = wordCount > 0 || hard.length > 0 || markCount > 0;
    if (!started) {
      return emptyProgress("id", {
        emptyLabel: "尚未有紀錄",
        total: DENOM.idVocab,
        ratio: ratioText(0, DENOM.idVocab),
      });
    }
    let position = "已有雲端紀錄";
    if (latest) {
      const scope = parseIdScope(latest.scope);
      position = scope.label + (latest.n ? " · 第 " + latest.n + " 句" : "");
      if (latest.ts) position += " · " + formatTime(latest.ts);
    }
    return {
      kind: "id",
      tracked: true,
      empty: false,
      emptyLabel: "",
      done: wordCount,
      total: DENOM.idVocab,
      percent: pct(wordCount, DENOM.idVocab),
      ratio: "已收錄單字 " + wordCount + " / " + DENOM.idVocab,
      detail: "單字 " + wordCount + " · 待加強 " + hard.length + " · 註記 " + markCount,
      position,
      chips: [],
      recentAt: latest ? latest.ts : 0,
      needsSignIn: false,
      source: "cloud",
      rank: rankFor(pct(wordCount, DENOM.idVocab)),
    };
  }

  function langCounts(learnedItems) {
    const counts = { ja: 0, id: 0, en: 0 };
    for (const [key, value] of Object.entries(learnedItems || {})) {
      const lang = (value && value.lang) || String(key).split(":")[0];
      if (counts[lang] != null) counts[lang] += 1;
    }
    return counts;
  }

  function progressLang(cloud) {
    const localStudy = readJson("langscene.study") || {};
    const localMarks = readJson("langscene.marks") || {};
    const prefs = readJson("langscene.v2") || {};
    const cloudDoc = cloud && cloud.lang ? cloud.lang : null;
    const learned = mergeItemStores(localStudy.learned, cloudDoc && cloudDoc.learned);
    const marks = mergeItemStores(localMarks, cloudDoc && cloudDoc.marks);
    const counts = langCounts(learned);
    const active = prefs.lang === "id" || prefs.lang === "en" || prefs.lang === "ja" ? prefs.lang : "";
    const bestLang = LANGS.reduce((winner, lang) => (counts[lang.id] > counts[winner] ? lang.id : winner), "ja");
    const mainLang = active || bestLang;
    const done = counts[mainLang] || 0;
    const latestLearned = latestEntry(learned);
    const latestMark = latestEntry(marks);
    const recentAt = Math.max(latestLearned ? latestLearned.ts : 0, latestMark ? latestMark.ts : 0);
    const started = counts.ja + counts.id + counts.en > 0 || Boolean(latestMark) || num(prefs.best) > 0;
    const chips = LANGS.map((lang) => lang.chip + " " + counts[lang.id] + "/" + DENOM.lang);
    if (!started) {
      return emptyProgress("lang", {
        total: DENOM.lang,
        ratio: ratioText(0, DENOM.lang),
        chips,
      });
    }
    const bits = [];
    if (latestLearned) {
      const item = latestLearned.value || {};
      bits.push("最近學會 " + (item.id || latestLearned.key));
      if (latestLearned.ts) bits.push(formatTime(latestLearned.ts));
    } else if (latestMark) {
      bits.push("最新註記 " + formatTime(latestMark.ts));
    }
    if (num(prefs.best) > 0) bits.push("測驗最佳 " + num(prefs.best));
    return {
      kind: "lang",
      tracked: true,
      empty: false,
      emptyLabel: "",
      done,
      total: DENOM.lang,
      percent: pct(done, DENOM.lang),
      ratio: ratioText(done, DENOM.lang),
      detail: chips.join(" · "),
      position: bits.join(" · ") || "已有學習紀錄",
      chips,
      recentAt,
      needsSignIn: false,
      source: cloudDoc ? "merged" : "local",
      rank: rankFor(pct(done, DENOM.lang)),
    };
  }

  function ceoPracticeScore(id, practice) {
    if (!practice) return 0;
    if (id === "diagnosis") return practice.done ? 100 : 0;
    if (id === "statements") {
      const assembly = num(practice.assemblyCorrect) / (num(practice.assemblyTotal) || 16);
      const scenario = num(practice.scenarioDone) / (num(practice.scenarioTotal) || 6);
      return 40 * (0.5 * assembly + 0.5 * scenario);
    }
    if (practice.answered && practice.total) return 40 * (num(practice.answered) / num(practice.total));
    if (practice.done) return 40;
    if (practice.orderOk || practice.scenes) return 20;
    return 0;
  }

  function ceoModulePct(id, mod) {
    const practice = (mod && mod.practice) || {};
    if (id === "diagnosis") return practice.done ? 100 : 0;
    const quiz = mod && mod.quiz;
    const quizPart = quiz && quiz.total ? (60 * num(quiz.score)) / num(quiz.total) : 0;
    return Math.round(Math.max(0, Math.min(100, ceoPracticeScore(id, practice) + quizPart)));
  }

  function progressCeo() {
    const data = readJson("snceo-progress-v1");
    if (!data || !isObj(data.modules)) {
      return emptyProgress("ceo", { total: DENOM.ceo, ratio: ratioText(0, DENOM.ceo) });
    }
    let completed = 0;
    let sum = 0;
    let recent = null;
    for (const mod of CEO_MODULES) {
      const row = data.modules[mod.id] || {};
      const percent = ceoModulePct(mod.id, row);
      sum += percent;
      if (percent >= 100) completed += 1;
      const at = Math.max(tsOf(row.quiz), tsOf(row.practice), tsOf(row));
      if (at && (!recent || at >= recent.at)) recent = { name: mod.name, at, percent };
    }
    const wrongs = Array.isArray(data.wrongs) ? data.wrongs.filter((row) => row && !row.reviewed).length : 0;
    const started = sum > 0 || wrongs > 0;
    if (!started) return emptyProgress("ceo", { total: DENOM.ceo, ratio: ratioText(0, DENOM.ceo) });
    const avg = Math.round(sum / DENOM.ceo);
    const bits = [];
    if (recent) bits.push("最近練習 " + recent.name + (recent.at ? " · " + formatTime(recent.at) : ""));
    bits.push("平均完成度 " + avg + "%");
    if (wrongs) bits.push("錯題未複習 " + wrongs);
    return {
      kind: "ceo",
      tracked: true,
      empty: false,
      emptyLabel: "",
      done: completed,
      total: DENOM.ceo,
      percent: pct(completed, DENOM.ceo),
      ratio: "已完成模組 " + completed + " / " + DENOM.ceo,
      detail: "平均完成度 " + avg + "%",
      position: bits.join(" · "),
      chips: [],
      recentAt: recent ? recent.at : 0,
      needsSignIn: false,
      source: "local",
      rank: rankFor(pct(completed, DENOM.ceo)),
    };
  }

  function progressGlobe() {
    const progress = readJson("wge-learn-progress") || {};
    const quiz = readJson("wge-learn-quiz") || {};
    const learned = Array.isArray(progress.learned) ? progress.learned.filter(Boolean) : [];
    const done = learned.length;
    const recentAt = tsOf(progress.updated);
    const started = done > 0 || num(quiz.best) > 0 || num(quiz.score) > 0;
    if (!started) return emptyProgress("globe", { total: DENOM.globe, ratio: ratioText(0, DENOM.globe) });
    const bits = [];
    if (progress.updated) bits.push("最後更新 " + (formatDate(progress.updated) || progress.updated));
    if (num(quiz.best) > 0) bits.push("測驗最佳連勝 " + num(quiz.best));
    else if (num(quiz.streak) > 0) bits.push("連續答對 " + num(quiz.streak));
    return {
      kind: "globe",
      tracked: true,
      empty: false,
      emptyLabel: "",
      done,
      total: DENOM.globe,
      percent: pct(done, DENOM.globe),
      ratio: "已學國家 " + done + " / " + DENOM.globe,
      detail: "",
      position: bits.join(" · ") || "已有學習紀錄",
      chips: [],
      recentAt,
      needsSignIn: false,
      source: "local",
      rank: rankFor(pct(done, DENOM.globe)),
    };
  }

  function organId(key) {
    if (String(key).indexOf("org:") !== 0) return "";
    return String(key).slice(4).split("@")[0];
  }

  function systemId(key) {
    if (String(key).indexOf("sys:") !== 0) return "";
    return String(key).slice(4).split("@")[0];
  }

  function describeHaMark(key) {
    const text = String(key || "");
    if (text.indexOf("org:") === 0) return "器官 " + organId(text);
    if (text.indexOf("sys:") === 0) return "系統 " + systemId(text);
    if (text.indexOf("sim:") === 0) return "模擬 " + text.slice(4);
    if (text.indexOf("voc:") === 0) return "單字註記";
    return text;
  }

  function progressHa(cloud) {
    const local = readJson("ha3d.marks") || {};
    const cloudDoc = cloud && cloud.ha ? cloud.ha : null;
    const items = mergeItemStores(local, cloudDoc && (cloudDoc.marks || cloudDoc));
    const organs = new Set();
    const systems = new Set();
    for (const key of Object.keys(items)) {
      const organ = organId(key);
      const system = systemId(key);
      if (organ) organs.add(organ);
      if (system) systems.add(system);
    }
    const latest = latestEntry(items);
    const started = organs.size + systems.size > 0 || Boolean(latest);
    if (!started) {
      return emptyProgress("ha", {
        emptyLabel: "尚未有紀錄",
        total: DENOM.haOrg,
        ratio: "已註記 0 / " + DENOM.haOrg,
      });
    }
    return {
      kind: "ha",
      tracked: true,
      empty: false,
      emptyLabel: "",
      done: organs.size,
      total: DENOM.haOrg,
      percent: pct(organs.size, DENOM.haOrg),
      ratio: "已註記器官 " + organs.size + " / " + DENOM.haOrg,
      detail: "系統 " + systems.size + " / " + DENOM.haSys,
      position: latest
        ? "最新註記 " + describeHaMark(latest.key) + (latest.ts ? " · " + formatTime(latest.ts) : "")
        : "已有註記",
      chips: [],
      recentAt: latest ? latest.ts : 0,
      needsSignIn: false,
      source: cloudDoc ? "merged" : "local",
      rank: rankFor(pct(organs.size, DENOM.haOrg)),
    };
  }

  function progressMs(cloud) {
    const local = readJson("ms3d.bookmarks") || {};
    const completed = readJson("ms3d.completed") || {};
    const lastMech = String(readRaw("ms3d.mech") || "").trim();
    const cloudDoc = cloud && cloud.ms ? cloud.ms : null;
    const cloudStore = cloudDoc && (cloudDoc.bookmarks || cloudDoc.marks || cloudDoc);
    const items = mergeItemStores(local, cloudStore);
    const done = new Set();
    for (const key of Object.keys(items)) {
      if (key.indexOf("done:") === 0) done.add(key.slice(5));
    }
    if (isObj(completed)) {
      for (const id of Object.keys(completed)) {
        if (completed[id]) done.add(id);
      }
    }
    const latestDone = latestEntry(
      Object.fromEntries(Object.entries(items).filter(([key]) => key.indexOf("done:") === 0))
    );
    const latestAny = latestEntry(items);
    const started = done.size > 0 || Boolean(lastMech) || Boolean(latestAny);
    if (!started) {
      return emptyProgress("ms", {
        emptyLabel: "尚未有紀錄",
        total: DENOM.ms,
        ratio: ratioText(0, DENOM.ms),
      });
    }
    const bits = [];
    if (lastMech) bits.push("最後瀏覽 " + lastMech);
    if (latestDone) bits.push("最近看懂 " + latestDone.key.slice(5) + (latestDone.ts ? " · " + formatTime(latestDone.ts) : ""));
    else if (latestAny) bits.push("最新註記 " + formatTime(latestAny.ts));
    return {
      kind: "ms",
      tracked: true,
      empty: false,
      emptyLabel: "",
      done: done.size,
      total: DENOM.ms,
      percent: pct(done.size, DENOM.ms),
      ratio: "已看懂 " + done.size + " / " + DENOM.ms,
      detail: "",
      position: bits.join(" · ") || "已有學習紀錄",
      chips: [],
      recentAt: Math.max(latestDone ? latestDone.ts : 0, latestAny ? latestAny.ts : 0),
      needsSignIn: false,
      source: cloudDoc ? "merged" : "local",
      rank: rankFor(pct(done.size, DENOM.ms)),
    };
  }

  function sourceLabel(progress) {
    if (!progress) return "本機紀錄";
    if (progress.needsSignIn) return "需登入雲端";
    if (progress.source === "cloud") return "雲端同步";
    if (progress.source === "merged") return "本機＋雲端";
    return "本機紀錄";
  }

  function quizScore(value) {
    if (value == null || value === false) return null;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (isObj(value) && !value.deleted && value.score != null) return num(value.score);
    return null;
  }

  function mergeQuiz(localMap, cloudMap) {
    const out = {};
    for (const [key, value] of Object.entries(localMap || {})) {
      const score = quizScore(value);
      if (score != null) out[key] = score;
    }
    for (const [key, value] of Object.entries(cloudMap || {})) {
      const score = quizScore(value);
      if (score == null) continue;
      out[key] = out[key] == null ? score : Math.max(out[key], score);
    }
    return out;
  }

  function nhLessonKey(id) {
    const text = String(id || "");
    const grammar = text.match(/^g(\d+)/);
    if (grammar) return grammar[1];
    const dialogue = text.match(/^(\d+)/);
    if (dialogue) return dialogue[1];
    return "0";
  }

  function nhLessonLabel(key) {
    if (key === "0") return "入門";
    return "第" + Number(key) + "課";
  }

  function recentList(items, describe, limit) {
    return Object.entries(items || {})
      .map(([key, value]) => ({
        key,
        text: describe(key, value),
        ts: tsOf(value),
      }))
      .sort((a, b) => b.ts - a.ts)
      .slice(0, limit || 8);
  }

  function detailNh(cloud) {
    const local = readNhLocal();
    const cloudDoc = cloud && cloud.nh ? cloud.nh : null;
    const done = unionDone(local.listen.done, cloudDoc && cloudDoc.done);
    const quiz = mergeQuiz(local.listen.quiz, cloudDoc && cloudDoc.quiz);
    const quizScores = Object.values(quiz);
    const mot = newerMot(local.mot, cloudDoc && cloudDoc.mot);
    const marks = mergeItemStores(local.marks, cloudDoc && cloudDoc.marks);
    const review = Object.assign({}, local.listen.review || {});
    if (cloudDoc && isObj(cloudDoc.review)) {
      for (const [key, value] of Object.entries(cloudDoc.review)) {
        if (liveFlag(value) && (!review[key] || tsOf(value) > tsOf(review[key]))) review[key] = value;
      }
    }
    const unf = Object.assign({}, local.listen.unf || {});
    if (cloudDoc && isObj(cloudDoc.unf)) {
      for (const [key, value] of Object.entries(cloudDoc.unf)) {
        if (liveFlag(value) && unf[key] == null) unf[key] = value;
      }
    }
    const lessons = {};
    for (let i = 0; i <= 18; i++) lessons[String(i)] = { dialogue: 0, grammar: 0 };
    let dialogues = 0;
    let grammar = 0;
    for (const id of Object.keys(done)) {
      const kind = classifyNh(id);
      if (kind === "vocab") continue;
      const lesson = nhLessonKey(id);
      const lessonNum = Number(lesson);
      if (!Number.isFinite(lessonNum) || lessonNum < 0 || lessonNum > 18) continue;
      if (kind === "grammar") {
        grammar += 1;
        lessons[lesson].grammar += 1;
      } else {
        dialogues += 1;
        lessons[lesson].dialogue += 1;
      }
    }
    const days = Object.keys(mot.days || {}).sort();
    const stages = Object.keys(lessons)
      .sort((a, b) => Number(a) - Number(b))
      .map((key) => {
        const row = lessons[key];
        const count = row.dialogue + row.grammar;
        const cleared = row.dialogue > 0 && row.grammar > 0;
        const percent = count ? Math.min(100, Math.round((count / 6) * 100)) : 0;
        return {
          key,
          label: key === "0" ? "入門" : "第" + Number(key) + "課",
          short: key === "0" ? "入門" : "L" + key,
          dialogue: row.dialogue,
          grammar: row.grammar,
          percent: cleared ? 100 : percent,
          state: count === 0 ? "locked" : cleared ? "cleared" : "active",
        };
      });
    return {
      hud: [
        { icon: "🎯", label: "老師進度", value: formatTeacherPos(mot.pos && mot.pos.g) || "尚未設定" },
        { icon: "🔥", label: "累計", value: days.length + " 天" },
        { icon: "🏆", label: "測驗最佳", value: quizScores.length ? Math.max.apply(null, quizScores) + "%" : "尚無" },
        { icon: "⚡", label: "待複習", value: Object.keys(review).filter((key) => liveFlag(review[key])).length + " 句" },
      ],
      stats: [
        { label: "對話完成", value: dialogues + " / " + DENOM.nhDlg },
        { label: "文型完成", value: grammar + " / " + DENOM.nhGram },
        {
          label: "測驗平均",
          value: quizScores.length
            ? Math.round(quizScores.reduce((sum, n) => sum + n, 0) / quizScores.length) + "%"
            : "尚無",
        },
        { label: "最近學習", value: days.length ? days[days.length - 1] : "尚無" },
      ],
      stages,
      lists: [
        {
          title: "最近時間註記",
          items: recentList(marks, (key, value) => (value && value.l ? key + " · " + value.l : key), 8).map((row) => ({
            text: row.text,
            meta: row.ts ? formatTime(row.ts) : "",
          })),
          empty: "尚無時間註記",
        },
      ],
    };
  }

  function indonesianScopeRows(marks) {
    if (!isObj(marks)) return [];
    const rows = [];
    for (const [scope, pack] of Object.entries(marks)) {
      const items = isObj(pack) && isObj(pack.items) ? pack.items : isObj(pack) ? pack : {};
      let best = null;
      for (const [id, item] of Object.entries(items)) {
        if (!item || (isObj(item) && (item.deleted || item.on === 0 || item.on === false))) continue;
        const ts = Math.max(tsOf(item), tsOf(pack));
        if (!best || ts >= best.ts) {
          best = { n: isObj(item) ? item.n || item.id || id : id, ts };
        }
      }
      if (!best && tsOf(pack)) best = { n: "", ts: tsOf(pack) };
      if (!best) continue;
      const parsed = parseIdScope(scope);
      rows.push({
        text: parsed.label + (best.n ? " · 第 " + best.n + " 句" : ""),
        meta: best.ts ? formatTime(best.ts) : "",
        ts: best.ts,
        kind: parsed.kind,
      });
    }
    return rows.sort((a, b) => b.ts - a.ts);
  }

  function detailId(cloud, signedIn) {
    if (!signedIn) {
      return {
        needsSignIn: true,
        stats: [],
        lists: [],
        signInLabel: "☁️ 登入 Google 同步雲端存檔",
      };
    }
    const doc = cloud && cloud.id ? cloud.id : {};
    const words = asList(doc.words);
    const hard = asList(doc.hard);
    const scopes = indonesianScopeRows(doc.marks);
    const recentWords = words
      .slice()
      .sort((a, b) => tsOf(b) - tsOf(a))
      .slice(0, 8)
      .map((item) => ({
        text: isObj(item) ? item.word || item.id || item.n || "單字" : String(item),
        meta: tsOf(item) ? formatTime(item) : "",
      }));
    const recentHard = hard.slice(0, 8).map((item) => ({
      text: isObj(item) ? item.id || item.n || item.scope || "待加強句子" : String(item),
      meta: tsOf(item) ? formatTime(item) : "",
    }));
    const preply = [];
    for (let i = 1; i <= 16; i++) {
      const key = "pl:lesson" + String(i).padStart(3, "0");
      const pack = isObj(doc.marks) ? doc.marks[key] : null;
      const items = pack && isObj(pack.items) ? pack.items : isObj(pack) ? pack : {};
      let latest = 0;
      let sentence = "";
      for (const item of Object.values(items || {})) {
        if (!item || (isObj(item) && (item.deleted || item.on === 0 || item.on === false))) continue;
        const n = isObj(item) ? item.n || item.id : item;
        if (!sentence) sentence = n;
        latest = Math.max(latest, tsOf(item), tsOf(pack));
      }
      preply.push({
        key,
        label: "L" + String(i).padStart(3, "0"),
        short: "L" + String(i).padStart(3, "0"),
        dialogue: sentence ? 1 : 0,
        grammar: 0,
        percent: sentence ? 100 : 0,
        state: sentence ? "cleared" : "locked",
        meta: sentence ? "第 " + sentence + " 句" : "尚未留下註記",
      });
    }
    return {
      hud: [
        { icon: "📘", label: "單字", value: words.length + " / " + DENOM.idVocab },
        { icon: "⚡", label: "待加強", value: String(hard.length) },
        { icon: "📍", label: "學到這裡", value: scopes.length ? scopes[0].text : "尚無註記" },
      ],
      stats: [
        { label: "已收錄單字", value: words.length + " / " + DENOM.idVocab },
        { label: "待加強句子", value: String(hard.length) },
      ],
      stages: preply,
      lists: [
        { title: "各範圍最新進度", items: scopes, empty: "尚無課程註記" },
        { title: "最近單字", items: recentWords, empty: "尚無已收錄單字" },
        { title: "最近待加強", items: recentHard, empty: "尚無待加強句子" },
      ],
    };
  }

  function detailLang(cloud) {
    const localStudy = readJson("langscene.study") || {};
    const localMarks = readJson("langscene.marks") || {};
    const prefs = readJson("langscene.v2") || {};
    const cloudDoc = cloud && cloud.lang ? cloud.lang : null;
    const learned = mergeItemStores(localStudy.learned, cloudDoc && cloudDoc.learned);
    const review = mergeItemStores(localStudy.review, cloudDoc && cloudDoc.review);
    const marks = mergeItemStores(localMarks, cloudDoc && cloudDoc.marks);
    const counts = langCounts(learned);
    const langName = { ja: "日文", id: "印尼文", en: "英文" };
    return {
      hud: [
        { icon: "🏆", label: "測驗最佳", value: num(prefs.best) ? String(num(prefs.best)) : "尚無" },
        { icon: "🔁", label: "複習", value: String(Object.keys(review).length) },
        { icon: "📍", label: "註記", value: String(Object.keys(marks).length) },
      ],
      meters: LANGS.map((lang) => ({
        label: langName[lang.id],
        done: counts[lang.id],
        total: DENOM.lang,
        percent: pct(counts[lang.id], DENOM.lang),
      })),
      stats: [
        { label: "測驗最佳", value: num(prefs.best) ? String(num(prefs.best)) : "尚無" },
        { label: "複習項目", value: String(Object.keys(review).length) },
        { label: "時間註記", value: String(Object.keys(marks).length) },
      ],
      lists: [
        {
          title: "最近已學習",
          items: recentList(learned, (key, value) => {
            const lang = (value && value.lang) || String(key).split(":")[0];
            return (langName[lang] || lang) + " · " + ((value && value.id) || key);
          }, 8).map((row) => ({ text: row.text, meta: row.ts ? formatTime(row.ts) : "" })),
          empty: "尚無已學習物品",
        },
      ],
    };
  }

  function ceoPracticeText(id, mod) {
    const practice = (mod && mod.practice) || {};
    if (id === "statements") {
      return (
        "組裝 " +
        num(practice.assemblyCorrect) +
        "/" +
        (num(practice.assemblyTotal) || 16) +
        " · 情境 " +
        num(practice.scenarioDone) +
        "/" +
        (num(practice.scenarioTotal) || 6)
      );
    }
    if (id === "diagnosis") return practice.done ? "診斷已填寫" : "診斷尚未完成";
    if (practice.done) return "練習已走完";
    if (practice.answered) return "練習 " + practice.answered + "/" + practice.total;
    return "練習未開始";
  }

  function detailCeo() {
    const data = readJson("snceo-progress-v1") || { modules: {}, wrongs: [] };
    const wrongs = Array.isArray(data.wrongs) ? data.wrongs.filter((row) => row && !row.reviewed) : [];
    return {
      hud: [
        { icon: "⚡", label: "未複習錯題", value: String(wrongs.length) },
        { icon: "🏆", label: "已通關", value: String(CEO_MODULES.filter((mod) => ceoModulePct(mod.id, (data.modules && data.modules[mod.id]) || {}) >= 100).length) + " / 6" },
      ],
      stats: [{ label: "未複習錯題", value: String(wrongs.length) }],
      modules: CEO_MODULES.map((mod) => {
        const row = (data.modules && data.modules[mod.id]) || {};
        const quiz = row.quiz;
        return {
          name: mod.name,
          percent: ceoModulePct(mod.id, row),
          practice: ceoPracticeText(mod.id, row),
          quiz: quiz && quiz.total ? "測驗 " + num(quiz.score) + "/" + num(quiz.total) : "測驗未交卷",
        };
      }),
    };
  }

  function detailGlobe() {
    const progress = readJson("wge-learn-progress") || {};
    const quiz = readJson("wge-learn-quiz") || {};
    const learned = Array.isArray(progress.learned) ? progress.learned.filter(Boolean).map(String) : [];
    const missed = Array.isArray(quiz.missed) ? quiz.missed : [];
    const correct = Array.isArray(quiz.correctIds) ? quiz.correctIds : [];
    return {
      hud: [
        { icon: "🌍", label: "征服", value: learned.length + " / " + DENOM.globe + " 國" },
        { icon: "🏆", label: "最高分", value: String(num(quiz.score)) },
        { icon: "🔥", label: "連勝", value: String(num(quiz.streak)) },
        { icon: "⭐", label: "最佳連勝", value: String(num(quiz.best)) },
      ],
      stats: [
        { label: "答對國家", value: String(correct.length) },
        { label: "錯題", value: String(missed.length) },
        { label: "最後更新", value: progress.updated ? formatTime(progress.updated) || String(progress.updated) : "尚無" },
      ],
      tags: {
        title: "已征服國家",
        items: learned,
        preview: 24,
        empty: "尚無已學國家",
      },
    };
  }

  function detailHa(cloud) {
    const local = readJson("ha3d.marks") || {};
    const cloudDoc = cloud && cloud.ha ? cloud.ha : null;
    const items = mergeItemStores(local, cloudDoc && (cloudDoc.marks || cloudDoc));
    const organs = new Set();
    const systems = new Set();
    let vocab = 0;
    let sim = 0;
    for (const key of Object.keys(items)) {
      if (organId(key)) organs.add(organId(key));
      else if (systemId(key)) systems.add(systemId(key));
      else if (String(key).indexOf("voc:") === 0) vocab += 1;
      else if (String(key).indexOf("sim:") === 0) sim += 1;
    }
    return {
      hint: "目前以時間註記統計，不是正式完成度。",
      hud: [
        { icon: "🧬", label: "系統", value: systems.size + " / " + DENOM.haSys },
        { icon: "🫀", label: "器官", value: organs.size + " / " + DENOM.haOrg },
        { icon: "📘", label: "單字", value: String(vocab) },
        { icon: "⚡", label: "模擬", value: String(sim) },
      ],
      meters: [
        { label: "系統發現", done: systems.size, total: DENOM.haSys, percent: pct(systems.size, DENOM.haSys) },
        { label: "器官發現", done: organs.size, total: DENOM.haOrg, percent: pct(organs.size, DENOM.haOrg) },
      ],
      stats: [
        { label: "單字註記", value: String(vocab) },
        { label: "健康模擬", value: String(sim) },
      ],
      lists: [
        {
          title: "最近時間註記",
          items: recentList(items, (key) => describeHaMark(key), 8).map((row) => ({
            text: row.text,
            meta: row.ts ? formatTime(row.ts) : "",
          })),
          empty: "尚無時間註記",
        },
      ],
    };
  }

  function detailMs(cloud) {
    const local = readJson("ms3d.bookmarks") || {};
    const completed = readJson("ms3d.completed") || {};
    const lastMech = String(readRaw("ms3d.mech") || "").trim();
    const cloudDoc = cloud && cloud.ms ? cloud.ms : null;
    const items = mergeItemStores(local, cloudDoc && (cloudDoc.bookmarks || cloudDoc.marks || cloudDoc));
    const doneItems = {};
    for (const [key, value] of Object.entries(items)) {
      if (key.indexOf("done:") === 0) doneItems[key] = value;
    }
    if (isObj(completed)) {
      for (const [id, ts] of Object.entries(completed)) {
        if (ts && !doneItems["done:" + id]) doneItems["done:" + id] = { t: tsOf(ts), u: tsOf(ts) };
      }
    }
    const marks = Object.fromEntries(Object.entries(items).filter(([key]) => key.indexOf("done:") !== 0));
    return {
      hud: [
        { icon: "🛠️", label: "工作台", value: lastMech || "尚無" },
        { icon: "📘", label: "已看懂", value: String(Object.keys(doneItems).length) },
      ],
      stats: [{ label: "最後瀏覽", value: lastMech || "尚無" }],
      lists: [
        {
          title: "最近已看懂",
          items: recentList(doneItems, (key) => key.slice(5), 8).map((row) => ({
            text: row.text,
            meta: row.ts ? formatTime(row.ts) : "",
          })),
          empty: "尚無已看懂項目",
        },
        {
          title: "最近註記",
          items: recentList(marks, (key, value) => (value && value.mech ? value.mech + (value.part ? " · " + value.part : "") : key), 8).map(
            (row) => ({ text: row.text, meta: row.ts ? formatTime(row.ts) : "" })
          ),
          empty: "尚無時間註記",
        },
      ],
    };
  }

  function detailFor(app, options) {
    const progress = progressFor(app, options);
    const kind = progress.kind || identifyApp(app);
    const signedIn = Boolean(options && options.signedIn);
    const cloud = (options && options.cloud) || cloudSnap;
    let extra = { stats: [], lists: [] };
    if (kind === "nh") extra = detailNh(cloud);
    else if (kind === "id") extra = detailId(cloud, signedIn);
    else if (kind === "lang") extra = detailLang(cloud);
    else if (kind === "ceo") extra = detailCeo();
    else if (kind === "globe") extra = detailGlobe();
    else if (kind === "ha") extra = detailHa(cloud);
    else if (kind === "ms") extra = detailMs(cloud);
    return Object.assign({}, extra, {
      progress,
      sourceLabel: sourceLabel(progress),
      lastActivity: progress.recentAt ? formatTime(progress.recentAt) : "",
    });
  }

  function setCloudSnapshot(snap) {
    cloudSnap = snap || null;
  }

  function progressFor(app, options) {
    const kind = identifyApp(app);
    const signedIn = Boolean(options && options.signedIn);
    const cloud = (options && options.cloud) || cloudSnap;
    if (kind === "nh") return progressNh(cloud);
    if (kind === "id") return progressId(cloud, signedIn);
    if (kind === "lang") return progressLang(cloud);
    if (kind === "ceo") return progressCeo();
    if (kind === "globe") return progressGlobe();
    if (kind === "ha") return progressHa(cloud);
    if (kind === "ms") return progressMs(cloud);
    return emptyProgress("", { tracked: false, emptyLabel: "", position: "" });
  }

  function summarize(apps, options) {
    const rows = (apps || []).map((app) => ({ app, progress: progressFor(app, options) })).filter((row) => row.progress.tracked);
    let completed = 0;
    let recent = null;
    for (const row of rows) {
      if (!row.progress.empty) completed += num(row.progress.done);
      if (row.progress.recentAt && (!recent || row.progress.recentAt >= recent.at)) {
        recent = { name: row.app.name, at: row.progress.recentAt };
      }
    }
    const player = playerFromXp(completed);
    return {
      completed,
      recentName: recent ? recent.name : "",
      recentAt: recent ? recent.at : 0,
      tracked: rows.length,
      player,
    };
  }

  root.PortalProgress = {
    NOTES_KEY,
    identifyApp,
    noteId,
    readNotes,
    writeNote,
    progressFor,
    detailFor,
    summarize,
    setCloudSnapshot,
    formatTime,
    rankFor,
    playerFromXp,
  };
})(typeof window !== "undefined" ? window : globalThis);
