(function () {
  const data = window.LEARN_DATA || { categories: [], articles: [] };
  const catalog = document.querySelector("#catalog");
  const chips = document.querySelector("#chips");
  const searchForm = document.querySelector(".search");
  const input = document.querySelector("#q");
  const clearBtn = document.querySelector("#clear");
  const summary = document.querySelector("#summary");
  const PALETTE = ["#0f766e", "#1d4ed8", "#b45309", "#be123c", "#6d28d9", "#0369a1"];
  const view = { query: "", category: "all" };

  const categories = (Array.isArray(data.categories) ? data.categories : [])
    .filter((item) => item && item.id && item.name)
    .map((item) => ({
      id: String(item.id),
      name: String(item.name),
      order: Number(item.order) || 0,
    }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "zh-Hant"));

  const categoryById = new Map(categories.map((item) => [item.id, item]));
  const articles = (Array.isArray(data.articles) ? data.articles : []).filter(
    (item) => item && String(item.name || "").trim() && String(item.url || "").trim()
  );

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

  function matches(article) {
    if (view.category !== "all" && String(article.category) !== view.category) return false;
    const query = norm(view.query);
    if (!query) return true;
    return [article.name, article.description, categoryName(article.category)].some((value) =>
      norm(value).includes(query)
    );
  }

  function makeIcon(article) {
    const icon = document.createElement("span");
    icon.className = "icon";
    const letter = document.createElement("span");
    letter.className = "letter";
    letter.textContent = initial(article.name);
    letter.style.background = colorFor(article.name);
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
    card.setAttribute("aria-label", "開啟 " + article.name);

    const main = document.createElement("div");
    main.className = "card-link";
    const body = document.createElement("span");
    body.className = "body";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = String(article.name);
    const desc = document.createElement("span");
    desc.className = "desc";
    desc.textContent = String(article.description || "");
    body.append(name, desc);
    main.append(makeIcon(article), body);
    card.append(main);
    return card;
  }

  function render() {
    const visible = articles.filter(matches);
    summary.textContent = visible.length + " 篇文章";
    catalog.replaceChildren();

    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      const text = document.createElement("p");
      const query = view.query.trim();
      text.textContent = query ? "沒有符合「" + query + "」的文章" : "這個分類還沒有文章";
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
    for (const article of visible) {
      const bucket = seen.get(String(article.category));
      if (bucket) bucket.push(article);
      else other.push(article);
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
    button.textContent = label;
    button.setAttribute("aria-pressed", id === view.category ? "true" : "false");
    button.addEventListener("click", () => {
      view.category = id;
      syncChips();
      render();
    });
    return button;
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

  chips.replaceChildren();
  chips.append(chipButton("all", "全部"));
  for (const category of categories) chips.append(chipButton(category.id, category.name));
  render();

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
})();
