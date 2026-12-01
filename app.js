(function () {
  const data = window.PORTAL_DATA || { categories: [], apps: [] };
  const catalog = document.querySelector("#catalog");
  const chips = document.querySelector("#chips");
  const form = document.querySelector(".search");
  const input = document.querySelector("#q");
  const clearBtn = document.querySelector("#clear");
  const summary = document.querySelector("#summary");

  const state = { query: "", category: "all" };
  const params = new URLSearchParams(location.search);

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

  const PALETTE = ["#013438", "#0e6b5c", "#14324f", "#3d4f8a", "#6b3a4a", "#8a5a12"];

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

  function categoryName(id) {
    const found = categoryById.get(String(id || ""));
    return found ? found.name : "其他";
  }

  function matches(app) {
    if (state.category !== "all" && String(app.category) !== state.category) return false;
    const query = norm(state.query);
    if (!query) return true;
    return [app.name, app.description, categoryName(app.category)].some((value) =>
      norm(value).includes(query)
    );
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

  function renderCatalog() {
    const visible = apps.filter(matches);
    summary.textContent = visible.length + " 個 App";
    catalog.replaceChildren();

    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      const text = document.createElement("p");
      const query = state.query.trim();
      text.textContent = query ? "沒有符合「" + query + "」的 App" : "這個分類還沒有 App";
      empty.append(text);
      if (query || state.category !== "all") {
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "reset";
        reset.textContent = "清除篩選";
        reset.addEventListener("click", () => {
          state.query = "";
          state.category = "all";
          input.value = "";
          clearBtn.hidden = true;
          syncChips();
          renderCatalog();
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
      button.setAttribute("aria-pressed", button.dataset.category === state.category ? "true" : "false");
    }
  }

  function chipButton(id, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.dataset.category = id;
    button.textContent = label;
    button.setAttribute("aria-pressed", id === state.category ? "true" : "false");
    button.addEventListener("click", () => {
      state.category = id;
      syncChips();
      renderCatalog();
    });
    return button;
  }

  const requestedCategory = params.get("cat");
  if (requestedCategory && (requestedCategory === "all" || categoryById.has(requestedCategory))) {
    state.category = requestedCategory;
  }
  const requestedQuery = params.get("q");
  if (requestedQuery) {
    state.query = requestedQuery;
    input.value = requestedQuery;
    clearBtn.hidden = false;
  }

  chips.append(chipButton("all", "全部"));
  for (const category of categories) chips.append(chipButton(category.id, category.name));

  form.addEventListener("submit", (event) => event.preventDefault());
  input.addEventListener("input", () => {
    state.query = input.value;
    clearBtn.hidden = !input.value;
    renderCatalog();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && input.value) {
      input.value = "";
      state.query = "";
      clearBtn.hidden = true;
      renderCatalog();
    }
  });
  clearBtn.addEventListener("click", () => {
    input.value = "";
    state.query = "";
    clearBtn.hidden = true;
    renderCatalog();
    input.focus();
  });

  renderCatalog();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();
