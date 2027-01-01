(function () {
  const data = window.LEARN_DATA || { categories: [], articles: [] };
  const copy = window.LEARN_COPY || {};
  const i18n = window.LearnI18n;
  const catalog = document.querySelector("#catalog");
  const chips = document.querySelector("#chips");
  const searchForm = document.querySelector(".search");
  const input = document.querySelector("#q");
  const clearBtn = document.querySelector("#clear");
  const summary = document.querySelector("#summary");
  const PALETTE = ["#0f766e", "#1d4ed8", "#b45309", "#be123c", "#6d28d9", "#0369a1"];
  const view = { query: "", category: "all" };

  function t(key, vars) {
    const value = i18n ? i18n.text(copy[key]) : String(copy[key] || key);
    return i18n && vars ? i18n.fill(value, vars) : value;
  }

  function localized(item, key, fallback) {
    if (item && item[key] && copy[item[key]]) return t(item[key]);
    return String((item && item[fallback]) || "");
  }

  const categories = (Array.isArray(data.categories) ? data.categories : [])
    .filter((item) => item && item.id && (item.name || item.nameKey))
    .map((item) => ({
      id: String(item.id),
      name: String(item.name || ""),
      nameKey: item.nameKey ? String(item.nameKey) : "",
      order: Number(item.order) || 0,
    }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "zh-Hant"));

  const categoryById = new Map(categories.map((item) => [item.id, item]));
  const articles = (Array.isArray(data.articles) ? data.articles : []).filter(
    (item) => item && String(item.name || item.nameKey || "").trim() && String(item.url || "").trim()
  );

  function norm(value) {
    return String(value || "").trim().toLowerCase();
  }

  function articleName(article) {
    return localized(article, "nameKey", "name");
  }

  function articleDesc(article) {
    return localized(article, "descKey", "description");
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
    return found ? localized(found, "nameKey", "name") : t("other");
  }

  function matches(article) {
    if (view.category !== "all" && String(article.category) !== view.category) return false;
    const query = norm(view.query);
    if (!query) return true;
    return [articleName(article), articleDesc(article), categoryName(article.category), article.name, article.description].some(
      (value) => norm(value).includes(query)
    );
  }

  function makeIcon(article) {
    const icon = document.createElement("span");
    icon.className = "icon";
    const letter = document.createElement("span");
    letter.className = "letter";
    letter.textContent = initial(articleName(article));
    letter.style.background = colorFor(articleName(article));
    letter.hidden = true;
    icon.append(letter);

    const iconUrl = String(article.icon || "").trim();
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

  function makeCard(article) {
    const card = document.createElement("a");
    card.className = "card learn-card";
    card.href = String(article.url);
    card.dataset.cat = String(article.category || "");
    card.setAttribute("aria-label", t("openArticle", { name: articleName(article).replace(/<[^>]+>/g, "") }));

    const main = document.createElement("div");
    main.className = "card-link";
    const body = document.createElement("span");
    body.className = "body";
    const name = document.createElement("span");
    name.className = "name";
    name.innerHTML = articleName(article);
    const desc = document.createElement("span");
    desc.className = "desc";
    desc.textContent = articleDesc(article);
    body.append(name, desc);
    main.append(makeIcon(article), body);
    card.append(main);
    return card;
  }

  function render() {
    const visible = articles.filter(matches);
    summary.textContent = t("articlesCount", { n: visible.length });
    catalog.replaceChildren();

    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      const text = document.createElement("p");
      const query = view.query.trim();
      text.textContent = query ? t("emptyQuery", { q: query }) : t("emptyCat");
      empty.append(text);
      if (query || view.category !== "all") {
        const reset = document.createElement("button");
        reset.type = "button";
        reset.className = "reset";
        reset.textContent = t("reset");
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
      groups.push({ name: categoryName(category.id), apps: bucket });
    }
    const other = [];
    for (const article of visible) {
      const bucket = seen.get(String(article.category));
      if (bucket) bucket.push(article);
      else other.push(article);
    }
    if (other.length) groups.push({ name: t("other"), apps: other });

    for (const group of groups) {
      if (!group.apps.length) continue;
      const section = document.createElement("section");
      section.className = "group";
      section.dataset.cat = String((group.apps[0] && group.apps[0].category) || "");
      const head = document.createElement("div");
      head.className = "group-head";
      const title = document.createElement("h2");
      title.innerHTML = group.name;
      const count = document.createElement("span");
      count.className = "count";
      count.textContent = String(group.apps.length);
      head.append(title, count);
      const grid = document.createElement("div");
      grid.className = "grid";
      for (const article of group.apps) grid.append(makeCard(article));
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
    button.innerHTML = label;
    button.setAttribute("aria-pressed", id === view.category ? "true" : "false");
    button.addEventListener("click", () => {
      view.category = id;
      syncChips();
      render();
    });
    return button;
  }

  function renderChips() {
    chips.replaceChildren();
    chips.append(chipButton("all", t("chipAll")));
    for (const category of categories) chips.append(chipButton(category.id, categoryName(category.id)));
  }

  const params = new URLSearchParams(location.search);
  const requestedCategory = params.get("cat");
  if (requestedCategory && (requestedCategory === "all" || categoryById.has(requestedCategory))) {
    view.category = requestedCategory;
  }
  const requestedQuery = params.get("q");
  if (requestedQuery) {
    view.query = requestedQuery;
    input.value = requestedQuery;
    clearBtn.hidden = false;
  }

  function refresh() {
    renderChips();
    render();
  }

  refresh();

  searchForm.addEventListener("submit", (event) => event.preventDefault());
  input.addEventListener("input", () => {
    view.query = input.value;
    clearBtn.hidden = !input.value;
    render();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && input.value) {
      input.value = "";
      view.query = "";
      clearBtn.hidden = true;
      render();
    }
  });
  clearBtn.addEventListener("click", () => {
    input.value = "";
    view.query = "";
    clearBtn.hidden = true;
    render();
    input.focus();
  });

  if (i18n) i18n.mount(document.querySelector("#lang"), copy, refresh);
})();
