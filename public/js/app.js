// ===== помощники =====
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (n == null ? "—" : Number(n).toLocaleString("ru-RU"));
const opts = (list, sel, label = (x) => x.name) =>
  list.map((x) => `<option value="${x.id}" ${String(x.id) === String(sel) ? "selected" : ""}>${esc(label(x))}</option>`).join("");
const sopts = (list, sel) => list.map((s) => `<option value="${esc(s)}" ${s === sel ? "selected" : ""}>${esc(s)}</option>`).join("");

const STATUSES = ["в эксплуатации", "на складе", "на ремонте", "неисправно", "списано"];
const REPAIR = ["новая", "принята", "в работе", "ожидает запчасти", "выполнена", "отклонена"];
const PRIORITY = ["низкий", "средний", "высокий"];
const ST_CLASS = { "в эксплуатации": "ok", "на складе": "info", "на ремонте": "warn", "неисправно": "bad", "списано": "off",
  "новая": "info", "принята": "info", "в работе": "warn", "ожидает запчасти": "warn", "выполнена": "ok", "отклонена": "off",
  "низкий": "off", "средний": "warn", "высокий": "bad" };
const COLORS = ["#2646d4", "#0b8a7a", "#b0682a", "#7b3fc4", "#d2452f", "#4d7a2a"];
const ROLE = { admin: "Администратор", technician: "Технический специалист", teacher: "Преподаватель", user: "Пользователь" };
const chip = (label) => `<span class="chip ${ST_CLASS[label] || "off"}">${esc(label)}</span>`;
const tag = (no, big) => `<span class="tag${big ? " lg" : ""}">${esc(no)}</span>`;
const icon = (id, cls = "thumb") => `<img class="${cls}" src="/img/cat-${id}.svg" alt="">`;
const seesMoney = () => ["admin", "technician", "teacher"].includes(user?.role);

let user = null;
let qp = new URLSearchParams();
let ref = { rooms: [], teachers: [], categories: [] };
const main = $("#main");
document.documentElement.dataset.theme = localStorage.getItem("theme") || "";
const refreshRef = async () => { [ref.rooms, ref.teachers, ref.categories] = await Promise.all([api("/rooms"), api("/teachers"), api("/categories")]); };
const teacherOpts = () => [{ v: "", t: "Не назначен" }, ...ref.teachers.map((t) => ({ v: t.id, t: t.name }))];

function toast(msg, bad) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = ""), 2800);
}

async function api(path, method = "GET", body) {
  const r = await fetch("/api" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  const authPath = path === "/login" || path === "/register";
  if (r.status === 401 && !authPath) { user = null; renderChrome(); openAuth("Войдите, чтобы продолжить"); throw new Error("401"); }
  if (!r.ok) { if (!authPath) toast(data?.error || "Ошибка", true); throw new Error(data?.error || "Ошибка"); }
  return data;
}

// Диалог с формой: возвращает введённые значения или null при отмене
function ask(title, fields, v = {}, okLabel = "Сохранить") {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    const input = (f) => f.options
      ? `<select name="${f.name}">${f.options.map((o) => `<option value="${esc(o.v)}" ${String(o.v) === String(v[f.name] ?? "") ? "selected" : ""}>${esc(o.t)}</option>`).join("")}</select>`
      : f.area
        ? `<textarea name="${f.name}" rows="3" ${f.req ? "required" : ""}>${esc(v[f.name])}</textarea>`
        : `<input name="${f.name}" type="${f.type || "text"}" ${f.type === "number" ? 'min="0" step="any"' : ""} value="${esc(v[f.name])}" ${f.req ? "required" : ""}>`;
    d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>
      ${fields.map((f) => `<label>${esc(f.label)}${input(f)}</label>`).join("")}
      <div class="actions"><button value="cancel" formnovalidate>Отмена</button><button class="primary" value="ok">${esc(okLabel)}</button></div></form>`;
    document.body.append(d);
    d.showModal();
    d.addEventListener("close", () => {
      const data = d.returnValue === "ok" ? Object.fromEntries(new FormData($("form", d))) : null;
      d.remove();
      resolve(data);
    });
  });
}

function info(title, html) {
  const d = document.createElement("dialog");
  d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${html}<div class="actions"><button class="primary">Закрыть</button></div></form>`;
  document.body.append(d);
  d.showModal();
  d.addEventListener("close", () => d.remove());
}

// ===== вход и регистрация =====
const requireAuth = (reason) => (user ? Promise.resolve(true) : openAuth(reason));

function openAuth(reason = "", tab = "login") {
  return new Promise((resolve) => {
    $("dialog.auth")?.remove();
    const d = document.createElement("dialog");
    d.className = "auth";
    d.innerHTML = `<button class="x" type="button" aria-label="Закрыть" data-close>✕</button>
      <h3 id="authTitle"></h3><p class="hint">${esc(reason)}</p>
      <div class="tabs" role="tablist"><button type="button" role="tab" data-tab="login">Вход</button><button type="button" role="tab" data-tab="register">Регистрация</button></div>
      <form id="authForm">
        <label data-reg>Ваше имя<input name="name" autocomplete="name"></label>
        <label>Логин или почта<input name="login" autocomplete="username" required></label>
        <label>Пароль<input name="password" type="password" required></label>
        <p class="error" role="alert"></p>
        <button class="primary" id="authSubmit"></button>
      </form>`;
    let mode = tab, ok = false;
    const set = (m) => {
      mode = m;
      d.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === m));
      d.querySelectorAll("[data-reg]").forEach((l) => { l.hidden = m !== "register"; $("input", l).required = m === "register"; });
      $("#authTitle", d).textContent = m === "login" ? "Вход на сайт" : "Создать аккаунт";
      $("#authSubmit", d).textContent = m === "login" ? "Войти" : "Зарегистрироваться";
      $("[name=password]", d).autocomplete = m === "login" ? "current-password" : "new-password";
      $(".error", d).textContent = "";
    };
    d.addEventListener("click", (e) => {
      if (e.target.dataset.tab) set(e.target.dataset.tab);
      if (e.target.dataset.close !== undefined) d.close();
    });
    $("#authForm", d).onsubmit = async (e) => {
      e.preventDefault();
      try {
        user = await api(mode === "login" ? "/login" : "/register", "POST", Object.fromEntries(new FormData(e.target)));
        ok = true;
        d.close();
        toast(mode === "login" ? `Здравствуйте, ${user.name}!` : "Аккаунт создан, вы вошли на сайт");
        await refreshRef();
        renderChrome();
        route();
      } catch (err) { $(".error", d).textContent = err.message; }
    };
    d.addEventListener("close", () => { d.remove(); resolve(ok); });
    document.body.append(d);
    set(tab);
    d.showModal();
  });
}

// ===== страницы и маршруты =====
const MGR = ["admin"];
const PAGES = [
  { id: "", label: "Главная", run: pageHome },
  { id: "assets", label: "Имущество", run: pageAssets },
  { id: "rooms", label: "Кабинеты", run: pageRooms },
  { id: "teachers", label: "Преподаватели", run: pageTeachers },
  { id: "repairs", label: "Ремонт", run: pageRepairs },
  { id: "map", label: "Схема корпусов", group: "more", run: pageMap },
  { id: "about", label: "О системе", group: "more", run: pageAbout },
  { id: "faq", label: "Вопросы и ответы", group: "more", run: pageFaq },
  { id: "profile", label: "Профиль", roles: ["admin", "technician", "teacher", "user"], hide: true, run: pageProfile },
  { id: "reports", label: "Отчёты", roles: MGR, group: "manage", run: pageReports },
  { id: "inventory", label: "Инвентаризация", roles: MGR, group: "manage", run: pageInventory },
  { id: "writeoffs", label: "Списание", roles: MGR, group: "manage", run: pageWriteoffs },
  { id: "users", label: "Пользователи", roles: MGR, group: "manage", run: pageUsers },
  { id: "log", label: "Журнал действий", roles: MGR, group: "manage", run: pageLog },
];
const canSee = (p) => !p.roles || (user && p.roles.includes(user.role));

function renderChrome() {
  const vis = PAGES.filter((p) => !p.hide && canSee(p));
  const link = (p) => `<a href="#/${p.id}" data-id="${p.id}">${p.label}</a>`;
  const grp = (g, label) => {
    const l = vis.filter((p) => p.group === g);
    return l.length ? `<details class="menu"><summary>${label}</summary><div class="menu-pop">${l.map(link).join("")}</div></details>` : "";
  };
  $("#nav").innerHTML = vis.filter((p) => !p.group).map(link).join("") + grp("more", "Ещё") + grp("manage", "Управление");
  $("#authBox").innerHTML = user
    ? `<details class="menu right"><summary class="me"><span class="avatar-s">${esc(user.name.slice(0, 1))}</span><span class="me-name">${esc(user.name)}</span></summary>
        <div class="menu-pop"><p class="who"><b>${esc(user.name)}</b><small>${ROLE[user.role]}</small></p><a href="#/profile">Профиль и мои заявки</a><button data-act="logout">Выйти</button></div></details>`
    : `<button data-act="login">Войти</button><button class="primary" data-act="signup">Регистрация</button>`;
}

function route() {
  const [id, query = ""] = location.hash.replace(/^#\//, "").split("?");
  qp = new URLSearchParams(query);
  const page = PAGES.find((p) => p.id === id);
  if (!page) { location.hash = "#/"; return; }
  if (!canSee(page)) {
    if (!user) openAuth("Эта страница доступна после входа");
    location.hash = "#/";
    return;
  }
  document.body.classList.remove("nav-open");
  document.querySelectorAll("details.menu[open]").forEach((m) => (m.open = false));
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.id === page.id));
  document.querySelectorAll("#nav .menu").forEach((m) => m.classList.toggle("active", !!$(".active", m)));
  document.title = (page.id ? page.label + " · " : "") + "Учёт имущества колледжа";
  main.onclick = main.onchange = null;
  main.setAttribute("aria-busy", "true");
  window.scrollTo(0, 0);
  Promise.resolve(page.run()).catch(() => {}).finally(() => main.removeAttribute("aria-busy"));
}
window.addEventListener("hashchange", route);
const goHome = () => (location.hash === "#/" || !location.hash ? route() : (location.hash = "#/"));

document.addEventListener("click", async (e) => {
  document.querySelectorAll("details.menu[open]").forEach((m) => { if (!m.contains(e.target)) m.open = false; });
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (!act) return;
  if (act === "burger") document.body.classList.toggle("nav-open");
  if (act === "login") openAuth("", "login");
  if (act === "signup") openAuth("Регистрация нужна, чтобы сообщать о поломках", "register");
  if (act === "report") reportFault();
  if (act === "logout") { await api("/logout", "POST"); user = null; await refreshRef(); renderChrome(); toast("Вы вышли из аккаунта"); goHome(); }
  if (act === "theme") {
    const cur = document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
  }
  if (act === "pwd") {
    const v = await ask("Смена пароля", [
      { name: "old", label: "Старый пароль", type: "password", req: 1 },
      { name: "new", label: "Новый пароль", type: "password", req: 1 },
    ]);
    if (v) { await api("/password", "POST", v); toast("Пароль изменён"); }
  }
});

// ===== окно имущества и заявка о поломке =====
async function openAsset(a) {
  const hist = await api(`/assets/${a.id}/history`);
  const cat = ref.categories.find((c) => c.id == a.category_id)?.name || "";
  const d = document.createElement("dialog");
  d.className = "sheet";
  d.innerHTML = `<form method="dialog">
    <div class="sheet-head">${icon(a.category_id, "cat-ico")}<div><h3>${esc(a.name)}</h3><p>${tag(a.inventory_no, true)} ${chip(a.status)}</p></div></div>
    <dl class="meta"><div><dt>Категория</dt><dd>${esc(cat)}</dd></div>
      <div><dt>Кабинет</dt><dd><a href="#/assets?room=${a.room_id}">${esc(a.room)}</a></dd></div>
      <div><dt>Ответственный</dt><dd>${esc(a.teacher || "не назначен")}</dd></div>
      ${a.cost != null ? `<div><dt>Стоимость</dt><dd>${money(a.cost)} сом</dd></div>` : ""}</dl>
    <h4>История перемещений</h4>
    <ol class="timeline">${hist.map((h) => `<li><time>${esc(h.date)}</time>${esc(h.reason)}, кабинет ${esc(h.room)}</li>`).join("") || "<li>Записей пока нет</li>"}</ol>
    <div class="actions"><button value="x">Закрыть</button>${a.status !== "списано" ? '<button type="button" class="primary" id="rep">Сообщить о поломке</button>' : ""}</div></form>`;
  d.addEventListener("click", (e) => { if (e.target.closest("a")) d.close(); });
  document.body.append(d);
  d.showModal();
  $("#rep", d)?.addEventListener("click", () => { d.close(); reportFault(a); });
  d.addEventListener("close", () => d.remove());
}
const openAssetById = async (id) => openAsset(await api("/assets/" + id));

async function reportFault(asset) {
  if (!(await requireAuth("Чтобы сообщить о неисправности, войдите или зарегистрируйтесь"))) return;
  const fields = [];
  if (!asset) {
    const { rows } = await api("/assets?limit=1000&sort=name");
    fields.push({ name: "asset_id", label: "Что сломалось?", options: rows.filter((a) => a.status !== "списано").map((a) => ({ v: a.id, t: `${a.inventory_no} — ${a.name} (каб. ${a.room})` })) });
  }
  fields.push({ name: "description", label: "Опишите проблему", area: true, req: 1 }, { name: "priority", label: "Насколько срочно?", options: PRIORITY.map((p) => ({ v: p, t: p })) });
  const v = await ask(asset ? `Неисправность: ${asset.name}` : "Заявка на ремонт", fields, { priority: "средний" }, "Отправить заявку");
  if (!v) return;
  await api("/repairs", "POST", { ...v, asset_id: asset ? asset.id : v.asset_id });
  toast("Заявка отправлена");
  if (/^(#\/)?(repairs|profile)?$/.test(location.hash)) route();
}

// ===== главная =====
async function pageHome() {
  const d = await api("/dashboard");
  const sv = (s) => d.byStatus.find((x) => x.status === s)?.n || 0;
  const maxB = Math.max(1, ...d.byBuilding.map((b) => b.n));
  main.innerHTML = `
    <section class="hero">
      <div>
        <h1>Что где стоит в колледже</h1>
        <p class="lead">Найдите любое оборудование или мебель по названию или инвентарному номеру. Смотреть каталог можно без входа. Войти нужно, только чтобы сообщить о поломке.</p>
        <div class="finder"><label class="sr" for="finder">Поиск имущества</label>
          <input id="finder" type="search" placeholder="Проектор, ноутбук, INV-0012…" autocomplete="off"><ul id="found" hidden></ul></div>
      </div>
      <aside class="hero-side"><h2>Сейчас в ремонте</h2>
        ${d.openList.length ? `<ul>${d.openList.map((r) => `<li><button data-asset="${r.asset_id}">${tag(r.inventory_no)}<span>${esc(r.asset)}</span><small>каб. ${esc(r.room)} · ${esc(r.status)}</small></button></li>`).join("")}</ul><a href="#/repairs">Все заявки</a>`
          : "<p>Открытых заявок нет, всё работает.</p>"}
      </aside>
    </section>
    <dl class="facts">
      <div><dt>единиц имущества</dt><dd>${d.count}</dd></div>
      <div><dt>кабинетов</dt><dd>${d.rooms}</dd></div>
      <div><dt>в эксплуатации</dt><dd>${sv("в эксплуатации")}</dd></div>
      <div><dt>открытых заявок</dt><dd>${d.open}</dd></div>
      ${d.total != null ? `<div><dt>учётная стоимость, сом</dt><dd>${money(d.total)}</dd></div>` : ""}
    </dl>
    <div class="sec-h"><h2>Категории</h2><a href="#/assets">Весь каталог</a></div>
    <div class="cats">${d.byCategory.map((c) => `<a class="cat" href="#/assets?cat=${c.id}">${icon(c.id, "cat-ico")}<b>${esc(c.name)}</b><span>${c.n} ед.</span></a>`).join("")}</div>
    <div class="sec-h"><h2>Состояние имущества</h2></div>
    <div class="two">
      <section class="card"><div class="seg" role="img" aria-label="Распределение по статусам">${STATUSES.map((s) => `<span class="${ST_CLASS[s]}" style="flex:${sv(s)}" title="${s}: ${sv(s)}"></span>`).join("")}</div>
        <ul class="legend">${STATUSES.map((s) => `<li class="${ST_CLASS[s]}">${s}<b>${sv(s)}</b></li>`).join("")}</ul></section>
      <section class="card"><h3>По корпусам</h3><div class="bars">${d.byBuilding.map((b) => `<div><span>${esc(b.building || "—")}</span><i style="width:${(b.n / maxB) * 100}%"></i><b>${b.n}</b></div>`).join("")}</div></section>
    </div>
    <section class="cta"><div><h2>Заметили поломку?</h2><p>Создайте аккаунт или войдите и отправьте заявку. Техник увидит её сразу.</p></div>
      <button data-act="report">Сообщить о неисправности</button></section>`;

  const inp = $("#finder"), box = $("#found");
  let rows = [], t;
  inp.oninput = () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const v = inp.value.trim();
      if (!v) { box.hidden = true; return; }
      const res = await api("/assets?" + new URLSearchParams({ q: v, limit: 6 }));
      rows = res.rows;
      box.hidden = false;
      box.innerHTML = rows.map((a, i) => `<li><button data-i="${i}">${icon(a.category_id)}<span class="f-name">${esc(a.name)}<small>каб. ${esc(a.room)}${a.teacher ? " · " + esc(a.teacher) : ""}</small></span>${tag(a.inventory_no)}${chip(a.status)}</button></li>`).join("") +
        (rows.length ? (res.total > rows.length ? `<li><a href="#/assets?q=${encodeURIComponent(v)}">Показать все результаты: ${res.total}</a></li>` : "") : '<li class="none">Ничего не найдено. Попробуйте часть названия.</li>');
    }, 200);
  };
  inp.onkeydown = (e) => { if (e.key === "Enter" && inp.value.trim()) location.hash = "#/assets?q=" + encodeURIComponent(inp.value.trim()); if (e.key === "Escape") box.hidden = true; };
  main.onclick = (e) => {
    const b = e.target.closest("button[data-i]"), r = e.target.closest("button[data-asset]");
    if (b) openAsset(rows[b.dataset.i]);
    if (r) openAssetById(r.dataset.asset);
    if (!e.target.closest(".finder")) box.hidden = true;
  };
}

// ===== имущество =====
const assetFields = (withRoom) => [
  { name: "inventory_no", label: "Инв. номер", req: 1 },
  { name: "name", label: "Название", req: 1 },
  { name: "category_id", label: "Категория", options: ref.categories.map((c) => ({ v: c.id, t: c.name })) },
  ...(withRoom ? [{ name: "room_id", label: "Кабинет", options: ref.rooms.map((r) => ({ v: r.id, t: `${r.number} — ${r.name}` })) }] : []),
  { name: "cost", label: "Стоимость, сом", type: "number", req: 1 },
];

async function pageAssets() {
  const admin = user?.role === "admin", showCost = seesMoney();
  const s = { q: qp.get("q") || "", cat: qp.get("cat") || "", room: qp.get("room") || "", st: qp.get("st") || "", sort: "", dir: "asc", page: 1 };
  main.innerHTML = `<h1>Имущество</h1><p class="sub">Каталог всего оборудования и мебели. Нажмите на название, чтобы увидеть подробности.</p>
    <div class="toolbar">
      <input id="q" type="search" placeholder="Название или номер" aria-label="Поиск" value="${esc(s.q)}">
      <select id="cat" aria-label="Категория"><option value="">Все категории</option>${opts(ref.categories, s.cat)}</select>
      <select id="room" aria-label="Кабинет"><option value="">Все кабинеты</option>${opts(ref.rooms, s.room, (r) => `${r.number} · ${r.name}`)}</select>
      <select id="st" aria-label="Статус"><option value="">Любой статус</option>${sopts(STATUSES, s.st)}</select>
      ${admin ? '<button class="primary" id="add">+ Добавить</button>' : ""}
    </div><div id="list"></div>`;
  let rows = [];
  const load = async () => {
    const qs = new URLSearchParams({ q: s.q, status: s.st, categoryId: s.cat, roomId: s.room, sort: s.sort, dir: s.dir, page: s.page, limit: 12 });
    const res = await api("/assets?" + qs);
    rows = res.rows;
    const pages = Math.max(1, Math.ceil(res.total / 12));
    const th = (key, label, cls = "") => `<th class="${cls}" aria-sort="${s.sort === key ? (s.dir === "asc" ? "ascending" : "descending") : "none"}"><button class="sort" data-sort="${key}">${label}<i>${s.sort === key ? (s.dir === "asc" ? "↑" : "↓") : ""}</i></button></th>`;
    $("#list").innerHTML = rows.length ? `<div class="scroll"><table>
      <thead><tr>${th("name", "Название")}${th("inventory_no", "Номер")}${th("room", "Кабинет")}<th>Ответственный</th>${showCost ? th("cost", "Стоимость, сом", "num") : ""}${th("status", "Статус")}<th><span class="sr">Действия</span></th></tr></thead>
      <tbody>${rows.map((a) => `<tr>
        <td><button class="link name" data-open="${a.id}">${icon(a.category_id)}<span>${esc(a.name)}</span></button></td>
        <td>${tag(a.inventory_no)}</td>
        <td>${admin ? `<select data-move="${a.id}" aria-label="Кабинет">${opts(ref.rooms, a.room_id, (r) => r.number)}</select>` : esc(a.room)}</td>
        <td>${esc(a.teacher || "—")}</td>
        ${showCost ? `<td class="num">${money(a.cost)}</td>` : ""}
        <td>${admin ? `<select data-status="${a.id}" aria-label="Статус">${sopts(STATUSES, a.status)}</select>` : chip(a.status)}</td>
        <td><div class="actions">${admin ? `<button data-edit="${a.id}">Изменить</button><button data-label="${a.id}">Этикетка</button><button class="danger" data-del="${a.id}">Удалить</button>` : `<button data-report="${a.id}">Сообщить о поломке</button>`}</div></td></tr>`).join("")}</tbody></table></div>`
      : '<div class="empty"><p>Ничего не найдено. Измените запрос или сбросьте фильтры.</p><button id="reset">Сбросить фильтры</button></div>';
    $("#list").insertAdjacentHTML("beforeend", `<div class="pager"><button id="prev" ${s.page === 1 ? "disabled" : ""}>Назад</button><span>Страница ${s.page} из ${pages} · всего ${res.total}</span><button id="next" ${s.page >= pages ? "disabled" : ""}>Вперёд</button></div>`);
  };
  let timer;
  $("#q").oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => { s.q = e.target.value; s.page = 1; load(); }, 250); };
  $("#cat").onchange = (e) => { s.cat = e.target.value; s.page = 1; load(); };
  $("#room").onchange = (e) => { s.room = e.target.value; s.page = 1; load(); };
  $("#st").onchange = (e) => { s.st = e.target.value; s.page = 1; load(); };
  if (admin) $("#add").onclick = async () => {
    const v = await ask("Добавить имущество", assetFields(true));
    if (v) { await api("/assets", "POST", v); toast("Добавлено"); load(); }
  };
  const list = $("#list");
  list.onchange = async (e) => {
    const t = e.target;
    if (t.dataset.move) { await api(`/assets/${t.dataset.move}/move`, "PATCH", { room_id: t.value }); toast("Перемещено"); load(); }
    if (t.dataset.status) {
      let reason;
      if (t.value === "списано") {
        const v = await ask("Списание имущества", [{ name: "reason", label: "Причина списания", req: 1 }]);
        if (!v) return load();
        reason = v.reason;
      }
      await api(`/assets/${t.dataset.status}/status`, "PATCH", { status: t.value, reason });
      toast("Статус обновлён"); load();
    }
  };
  list.onclick = async (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    const row = (id) => rows.find((x) => x.id == id);
    if (t.dataset.sort) { s.dir = s.sort === t.dataset.sort && s.dir === "asc" ? "desc" : "asc"; s.sort = t.dataset.sort; load(); }
    if (t.id === "prev") { s.page--; load(); }
    if (t.id === "next") { s.page++; load(); }
    if (t.id === "reset") { Object.assign(s, { q: "", cat: "", room: "", st: "", page: 1 }); $("#q").value = $("#cat").value = $("#room").value = $("#st").value = ""; load(); }
    if (t.dataset.open) openAsset(row(t.dataset.open));
    if (t.dataset.report) reportFault(row(t.dataset.report));
    if (t.dataset.label) printLabel(row(t.dataset.label));
    if (t.dataset.edit) {
      const a = row(t.dataset.edit);
      const v = await ask("Изменить имущество", assetFields(false), a);
      if (v) { await api(`/assets/${a.id}`, "PUT", v); toast("Сохранено"); load(); }
    }
    if (t.dataset.del && confirm("Удалить имущество вместе с историей и заявками?")) {
      await api(`/assets/${t.dataset.del}`, "DELETE"); toast("Удалено"); load();
    }
  };
  load();
}

// ===== кабинеты =====
const roomFields = () => [
  { name: "number", label: "Номер", req: 1 },
  { name: "name", label: "Название", req: 1 },
  { name: "building", label: "Корпус", options: [{ v: "Корпус А", t: "Корпус А" }, { v: "Корпус Б", t: "Корпус Б" }] },
  { name: "floor", label: "Этаж", type: "number" },
  { name: "teacher_id", label: "Ответственный", options: teacherOpts() },
];

async function pageRooms() {
  await refreshRef();
  const admin = user?.role === "admin", by = {};
  ref.rooms.forEach((r) => (by[r.building || "Без корпуса"] ||= []).push(r));
  main.innerHTML = `<h1>Кабинеты</h1><p class="sub">Выберите кабинет, чтобы увидеть всё, что в нём находится.</p>
    ${admin ? '<div class="toolbar"><button class="primary" id="add">+ Добавить кабинет</button></div>' : ""}
    ${Object.entries(by).map(([b, list]) => `<section class="building"><h2>${esc(b)}</h2><div class="grid">${list.map((r) => `<article class="card">
      <div class="room-no">${esc(r.number)}</div><h3>${esc(r.name)}</h3><p class="hint">этаж ${r.floor}</p>
      <p>Ответственный: <b>${esc(r.teacher || "не назначен")}</b></p>
      <p><b>${r.assets}</b> ед.${r.total != null ? ` · ${money(r.total)} сом` : ""}</p>
      <div class="actions"><a class="btn" href="#/assets?room=${r.id}">Показать имущество</a>${admin ? `<button data-edit="${r.id}">Изменить</button><button class="danger" data-del="${r.id}">Удалить</button>` : ""}</div></article>`).join("")}</div></section>`).join("")}`;
  if (admin) $("#add").onclick = async () => {
    const v = await ask("Добавить кабинет", roomFields(), { building: "Корпус А", floor: 1 });
    if (v) { await api("/rooms", "POST", v); toast("Добавлено"); pageRooms(); }
  };
  main.onclick = async (e) => {
    const id = e.target.dataset.edit || e.target.dataset.del;
    if (!id) return;
    if (e.target.dataset.edit) {
      const v = await ask("Изменить кабинет", roomFields(), ref.rooms.find((r) => r.id == id));
      if (v) { await api(`/rooms/${id}`, "PUT", v); toast("Сохранено"); pageRooms(); }
    } else if (confirm("Удалить кабинет?")) { await api(`/rooms/${id}`, "DELETE"); toast("Удалено"); pageRooms(); }
  };
}

// ===== преподаватели =====
const teacherFields = [
  { name: "name", label: "ФИО", req: 1 },
  { name: "subject", label: "Предмет" },
  { name: "phone", label: "Телефон" },
];

async function pageTeachers() {
  await refreshRef();
  const admin = user?.role === "admin", teachers = ref.teachers;
  main.innerHTML = `<h1>Преподаватели и ответственные</h1><p class="sub">Кто отвечает за кабинеты и оборудование. Телефоны видны после входа.</p>
    ${admin ? '<div class="toolbar"><button class="primary" id="add">+ Добавить</button></div>' : ""}
    <div class="grid">${teachers.map((t) => `<article class="card">
      <div class="avatar" style="background:${COLORS[t.id % 6]}">${esc(t.name.slice(0, 1))}</div>
      <h3>${esc(t.name)}</h3><p class="hint">${esc(t.subject)}${t.phone ? " · " + esc(t.phone) : ""}</p>
      ${t.phone ? "" : '<p class="hint"><button class="link" data-act="login" style="color:var(--brand)">Войдите</button>, чтобы увидеть телефон</p>'}
      <p>Кабинеты: ${esc(t.rooms || "—")}</p>
      <p><b>${t.assets}</b> ед.${t.total != null ? ` на сумму ${money(t.total)} сом` : ""}</p>
      ${admin ? `<div class="actions"><button data-edit="${t.id}">Изменить</button><button class="danger" data-del="${t.id}">Удалить</button></div>` : ""}</article>`).join("")}</div>`;
  if (admin) $("#add").onclick = async () => {
    const v = await ask("Добавить преподавателя", teacherFields);
    if (v) { await api("/teachers", "POST", v); toast("Добавлено"); pageTeachers(); }
  };
  main.onclick = async (e) => {
    const id = e.target.dataset.edit || e.target.dataset.del;
    if (!id) return;
    if (e.target.dataset.edit) {
      const v = await ask("Изменить преподавателя", teacherFields, teachers.find((t) => t.id == id));
      if (v) { await api(`/teachers/${id}`, "PUT", v); toast("Сохранено"); pageTeachers(); }
    } else if (confirm("Удалить преподавателя? Его кабинеты останутся без ответственного.")) {
      await api(`/teachers/${id}`, "DELETE"); toast("Удалено"); pageTeachers();
    }
  };
}

// ===== ремонт =====
const repairTable = (list, staff, withAuthor) => `<div class="scroll"><table>
  <thead><tr><th>Дата</th><th>Имущество</th><th>Кабинет</th><th>Проблема</th><th>Срочность</th><th>Статус</th>${withAuthor ? "<th>Автор</th>" : ""}</tr></thead>
  <tbody>${list.map((r) => `<tr><td>${esc(r.date)}</td>
    <td><button class="link name" data-asset="${r.asset_id}">${tag(r.inventory_no)}<span>${esc(r.asset)}</span></button></td>
    <td>${esc(r.room)}</td><td>${esc(r.description)}</td><td>${chip(r.priority)}</td>
    <td>${staff ? `<select data-id="${r.id}" aria-label="Статус заявки">${sopts(REPAIR, r.status)}</select>` : chip(r.status)}</td>
    ${withAuthor ? `<td>${esc(r.created_by || "—")}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;

async function pageRepairs() {
  const staff = ["admin", "technician"].includes(user?.role);
  let mine = false, all = [], fst = "";
  main.innerHTML = `<h1>Ремонт</h1><p class="sub">Очередь заявок открыта для всех. Имена авторов видят только сотрудники. Отправить заявку может любой вошедший пользователь.</p>
    <div class="toolbar"><button class="primary" data-act="report">+ Сообщить о неисправности</button>
      ${user ? '<div class="seg-btn"><button data-m="0" aria-pressed="true">Все заявки</button><button data-m="1" aria-pressed="false">Мои заявки</button></div>' : ""}
      <select id="fst" aria-label="Статус"><option value="">Любой статус</option>${sopts(REPAIR)}</select></div><div id="list"></div>`;
  const draw = () => {
    const list = all.filter((r) => !fst || r.status === fst);
    $("#list").innerHTML = list.length ? repairTable(list, staff, staff) : '<div class="empty">Заявок нет.</div>';
  };
  const load = async () => { all = await api("/repairs" + (mine ? "?mine=1" : "")); draw(); };
  $("#fst").onchange = (e) => { fst = e.target.value; draw(); };
  main.onclick = (e) => {
    const m = e.target.closest("[data-m]"), a = e.target.closest("[data-asset]");
    if (m) { mine = m.dataset.m === "1"; document.querySelectorAll("[data-m]").forEach((b) => b.setAttribute("aria-pressed", b === m)); load(); }
    if (a) openAssetById(a.dataset.asset);
  };
  main.onchange = async (e) => {
    if (!e.target.dataset.id) return;
    await api(`/repairs/${e.target.dataset.id}/status`, "PATCH", { status: e.target.value });
    toast("Статус обновлён"); load();
  };
  load();
}

// ===== схема корпусов, о системе, вопросы =====
async function pageMap() {
  await refreshRef();
  const by = {};
  ref.rooms.forEach((r) => ((by[r.building || "Без корпуса"] ||= {})[r.floor] ||= []).push(r));
  main.innerHTML = `<h1>Схема корпусов</h1><p class="sub">Все кабинеты по корпусам и этажам. Нажмите на кабинет, чтобы увидеть его имущество.</p>` +
    Object.entries(by).map(([b, floors]) => `<section class="building"><h2>${esc(b)}</h2>${Object.keys(floors).sort((x, y) => y - x).map((f) => `<div class="floor"><div class="floor-no">этаж ${esc(f)}</div>
      <div class="floor-rooms">${floors[f].map((r) => `<a class="room-chip" href="#/assets?room=${r.id}"><b>${esc(r.number)}</b><span>${esc(r.name)}</span><small>${r.assets} ед.</small></a>`).join("")}</div></div>`).join("")}</section>`).join("");
}

function pageAbout() {
  main.innerHTML = `<h1>О системе</h1><p class="sub">Единый каталог имущества колледжа: что где стоит, кто отвечает и что сейчас в ремонте.</p>
    <div class="sec-h"><h2>Как это работает</h2></div>
    <ol class="steps">
      <li><h3>Найдите</h3><p>Введите название или инвентарный номер на главной странице или откройте каталог и отфильтруйте его по категории и кабинету.</p></li>
      <li><h3>Узнайте</h3><p>В карточке вещи видны кабинет, ответственный, статус и история перемещений.</p></li>
      <li><h3>Сообщите</h3><p>Если что-то сломалось, зарегистрируйтесь и отправьте заявку. Техник увидит её и сообщит о ходе ремонта.</p></li>
    </ol>
    <div class="sec-h"><h2>Кто что может</h2></div>
    <div class="scroll"><table><thead><tr><th>Роль</th><th>Возможности</th></tr></thead><tbody>
      <tr><td>Гость</td><td>Смотреть каталог, кабинеты и очередь ремонта.</td></tr>
      <tr><td>Пользователь</td><td>Всё, что гость, и отправка заявок о поломках.</td></tr>
      <tr><td>Преподаватель</td><td>Видит телефоны и стоимость имущества.</td></tr>
      <tr><td>Технический специалист</td><td>Принимает заявки и меняет их статусы.</td></tr>
      <tr><td>Администратор</td><td>Управляет имуществом, кабинетами, пользователями, инвентаризацией и списанием.</td></tr>
    </tbody></table></div>
    <section class="cta"><div><h2>Заметили поломку?</h2><p>Создайте аккаунт или войдите и отправьте заявку. Техник увидит её сразу.</p></div>
      <button data-act="report">Сообщить о неисправности</button></section>`;
}

function pageFaq() {
  const items = [
    ["Нужно ли входить, чтобы посмотреть каталог?", "Нет. Каталог, кабинеты и очередь ремонта открыты всем. Вход нужен только для действий, например чтобы отправить заявку."],
    ["Как зарегистрироваться?", "Нажмите «Регистрация» вверху страницы, введите имя, логин (подойдёт и электронная почта) и любой пароль."],
    ["Как сообщить о неисправности?", "Откройте вещь в каталоге и нажмите «Сообщить о поломке» либо воспользуйтесь кнопкой на главной странице. Опишите проблему и выберите срочность."],
    ["Что происходит после отправки заявки?", "Техник или администратор принимает заявку и меняет её статус. Вы видите его в разделе «Мои заявки» в профиле."],
    ["Почему я не вижу стоимость и телефоны?", "Стоимость видят только сотрудники, а телефоны преподавателей показываются после входа."],
    ["Как найти вещь, если не знаю номер?", "Введите часть названия в поиске на главной странице или в каталоге, например «проектор»."],
  ];
  main.innerHTML = `<h1>Вопросы и ответы</h1><div class="faq">${items.map(([q, r], i) => `<details ${i === 0 ? "open" : ""}><summary>${q}</summary><p>${r}</p></details>`).join("")}</div>`;
}

// ===== профиль =====
async function pageProfile() {
  const list = await api("/repairs?mine=1");
  main.innerHTML = `<h1>Профиль</h1>
    <section class="card" style="max-width:520px"><h3>${esc(user.name)}</h3><p class="hint">${ROLE[user.role]}</p>
      <div class="actions"><button data-act="pwd">Сменить пароль</button><button data-act="logout">Выйти</button></div></section>
    <div class="sec-h"><h2>Мои заявки</h2></div>
    ${list.length ? repairTable(list, false, false) : '<div class="empty"><p>Вы ещё не отправляли заявок.</p><button class="primary" data-act="report">Сообщить о неисправности</button></div>'}`;
  main.onclick = (e) => { const a = e.target.closest("[data-asset]"); if (a) openAssetById(a.dataset.asset); };
}

// ===== отчёты =====
async function pageReports() {
  main.innerHTML = `<h2>Отчёты</h2><div class="toolbar">
    <select id="room"><option value="">Все кабинеты</option>${opts(ref.rooms, "", (r) => r.number)}</select>
    <select id="st"><option value="">Все статусы</option>${sopts(STATUSES)}</select>
    <button class="primary" id="csv">Скачать для Excel</button><button id="print">Печать</button></div><div id="list"></div>`;
  let rows = [];
  async function load() {
    const qs = new URLSearchParams({ roomId: $("#room").value, status: $("#st").value, limit: 10000 });
    rows = (await api("/assets?" + qs)).rows;
    $("#list").innerHTML = `<div class="scroll"><table><thead><tr><th>Инв. номер</th><th>Название</th><th>Кабинет</th><th>Ответственный</th><th>Статус</th><th>Стоимость</th></tr></thead>
      <tbody>${rows.map((a) => `<tr><td>${esc(a.inventory_no)}</td><td>${esc(a.name)}</td><td>${esc(a.room)}</td><td>${esc(a.teacher || "—")}</td><td>${esc(a.status)}</td><td>${money(a.cost)}</td></tr>`).join("")}</tbody></table></div>
      <p>Всего: ${rows.length} ед., на сумму ${money(rows.reduce((s, a) => s + a.cost, 0))} сом</p>`;
  }
  $("#room").onchange = $("#st").onchange = load;
  $("#print").onclick = () => window.print();
  $("#csv").onclick = () => {
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = rows.map((a) => [a.inventory_no, a.name, a.room, a.teacher, a.status, a.cost].map(cell).join(";"));
    const text = "\uFEFF" + ["Инв. номер;Название;Кабинет;Ответственный;Статус;Стоимость", ...lines].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    link.download = "report.csv";
    link.click();
  };
  load();
}

// ===== журнал действий =====
async function pageLog() {
  const log = await api("/log");
  main.innerHTML = `<h2>Журнал действий</h2><div class="scroll"><table><thead><tr><th>Время</th><th>Пользователь</th><th>Действие</th><th>Подробности</th></tr></thead>
    <tbody>${log.map((l) => `<tr><td>${esc(l.created_at)}</td><td>${esc(l.user_name)}</td><td>${esc(l.action)}</td><td>${esc(l.details)}</td></tr>`).join("")}</tbody></table></div>
    ${log.length ? "" : '<p class="hint">Записей пока нет.</p>'}`;
}

// ===== печать =====
function printPage(title, body, delay = 300) {
  const w = window.open("", "_blank");
  if (!w) return toast("Разрешите всплывающие окна для печати", true);
  w.document.write(`<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>body{font-family:"Segoe UI",sans-serif;padding:24px;color:#000}table{border-collapse:collapse;width:100%}th,td{border:1px solid #000;padding:6px;text-align:left}.sign{margin-top:48px;display:flex;justify-content:space-between}</style></head><body>${body}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), delay);
}

function printLabel(a) {
  // QR-код рисуется библиотекой с cdnjs (нужен интернет); без неё напечатается только текст
  const code = JSON.stringify(a.inventory_no).replace(/</g, "\\u003c");
  printPage("Этикетка " + a.inventory_no, `<div style="border:2px solid #000;padding:12px;width:300px;text-align:center">
    <div id="qr" style="display:flex;justify-content:center"></div>
    <h2 style="margin:8px 0 0">${esc(a.inventory_no)}</h2><div>${esc(a.name)}</div><small>Кабинет ${esc(a.room)}</small></div>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"><\/script>
    <script>try { new QRCode(document.getElementById("qr"), { text: ${code}, width: 120, height: 120 }); } catch (e) {}<\/script>`, 1500);
}

// ===== инвентаризация =====
const RESULTS = ["не проверено", "найдено", "не найдено", "повреждено"];

async function pageInventory() {
  const checks = await api("/inventory");
  main.innerHTML = `<h2>Инвентаризация</h2><div class="toolbar"><button class="primary" id="add">+ Начать инвентаризацию</button></div>
    <div class="scroll"><table><thead><tr><th>№</th><th>Кабинет</th><th>Начата</th><th>Проверено</th><th>Не найдено</th><th>Повреждено</th><th>Статус</th><th></th></tr></thead>
    <tbody>${checks.map((c) => `<tr><td>${c.id}</td><td>${esc(c.room)}</td><td>${esc(c.started_at)}</td><td>${c.found + c.missing + c.damaged} из ${c.total}</td>
      <td>${c.missing}</td><td>${c.damaged}</td><td>${esc(c.status)}</td><td><button data-open="${c.id}">Открыть</button></td></tr>`).join("")}</tbody></table></div>
    ${checks.length ? "" : '<p class="hint">Инвентаризаций пока нет.</p>'}`;
  $("#add").onclick = async () => {
    const v = await ask("Выберите кабинет для проверки", [{ name: "room_id", label: "Кабинет", options: ref.rooms.map((r) => ({ v: r.id, t: `${r.number} — ${r.name}` })) }]);
    if (v) openCheck((await api("/inventory", "POST", v)).id);
  };
  main.querySelector("tbody").onclick = (e) => e.target.dataset.open && openCheck(e.target.dataset.open);
}

async function openCheck(id) {
  const c = await api("/inventory/" + id);
  const open = c.status === "открыта";
  const done = c.items.filter((i) => i.result !== "не проверено").length;
  main.innerHTML = `<h2>Инвентаризация № ${c.id}, кабинет ${esc(c.room)}</h2>
    <p class="hint">${esc(c.status)} · проверено ${done} из ${c.items.length}</p>
    <div class="toolbar"><button id="back">← К списку</button><button id="print">Печать акта</button>${open ? '<button class="primary" id="close">Закрыть инвентаризацию</button>' : ""}</div>
    <div class="scroll"><table><thead><tr><th>Имущество</th><th>Инв. номер</th><th>Результат</th></tr></thead>
    <tbody>${c.items.map((i) => `<tr><td class="name"><img class="thumb" src="/img/cat-${i.category_id}.svg" alt="">${esc(i.name)}</td><td>${esc(i.inventory_no)}</td>
      <td>${open ? `<select data-item="${i.id}">${sopts(RESULTS, i.result)}</select>` : esc(i.result)}</td></tr>`).join("")}</tbody></table></div>`;
  $("#back").onclick = pageInventory;
  $("#print").onclick = () => printPage("Акт инвентаризации № " + c.id, `<h2>Акт инвентаризации № ${c.id}</h2><p>Кабинет ${esc(c.room)}. Начата: ${esc(c.started_at)}. Статус: ${esc(c.status)}.</p>
    <table><tr><th>Инв. номер</th><th>Название</th><th>Результат</th></tr>${c.items.map((i) => `<tr><td>${esc(i.inventory_no)}</td><td>${esc(i.name)}</td><td>${esc(i.result)}</td></tr>`).join("")}</table>
    <div class="sign"><span>Проверил: ____________</span><span>Ответственный: ____________</span></div>`);
  if (open) {
    main.querySelector("tbody").onchange = async (e) => { await api(`/inventory/items/${e.target.dataset.item}`, "PATCH", { result: e.target.value }); openCheck(id); };
    $("#close").onclick = async () => {
      if (done < c.items.length && !confirm("Не все позиции проверены. Всё равно закрыть?")) return;
      await api(`/inventory/${id}/close`, "POST"); toast("Инвентаризация закрыта"); openCheck(id);
    };
  }
}

// ===== списание =====
async function pageWriteoffs() {
  const list = await api("/writeoffs");
  main.innerHTML = `<h2>Списание</h2><p class="hint">Чтобы списать имущество, выберите статус «списано» на странице «Имущество».</p>
    <div class="scroll"><table><thead><tr><th>Дата</th><th>Имущество</th><th>Инв. номер</th><th>Стоимость</th><th>Причина</th><th>Кто списал</th><th></th></tr></thead>
    <tbody>${list.map((w) => `<tr><td>${esc(w.date)}</td><td>${esc(w.asset)}</td><td>${esc(w.inventory_no)}</td><td>${money(w.cost)}</td><td>${esc(w.reason)}</td><td>${esc(w.created_by)}</td>
      <td><button data-act="${w.id}">Акт</button></td></tr>`).join("")}</tbody></table></div>
    ${list.length ? "" : '<p class="hint">Списанного имущества пока нет.</p>'}`;
  main.querySelector("tbody").onclick = (e) => {
    const w = list.find((x) => x.id == e.target.dataset.act);
    if (w) printPage("Акт списания " + w.id, `<h2>Акт списания № ${w.id}</h2><p>Дата: ${esc(w.date)}</p>
      <table><tr><th>Инв. номер</th><th>Название</th><th>Стоимость, сом</th><th>Причина</th></tr>
      <tr><td>${esc(w.inventory_no)}</td><td>${esc(w.asset)}</td><td>${money(w.cost)}</td><td>${esc(w.reason)}</td></tr></table>
      <div class="sign"><span>Комиссия: ____________</span><span>Руководитель: ____________</span></div>`);
  };
}

// ===== пользователи =====
async function pageUsers() {
  const users = await api("/users");
  const fields = (isNew) => [
    { name: "name", label: "Имя", req: 1 },
    ...(isNew ? [{ name: "login", label: "Логин", req: 1 }] : []),
    { name: "password", label: isNew ? "Пароль" : "Новый пароль (пусто — не менять)", type: "password", req: isNew },
    { name: "role", label: "Роль", options: Object.entries(ROLE).map(([v, t]) => ({ v, t })) },
    { name: "teacher_id", label: "Профиль преподавателя (для роли «Преподаватель»)", options: teacherOpts() },
  ];
  main.innerHTML = `<h2>Пользователи</h2><div class="toolbar"><button class="primary" id="add">+ Добавить пользователя</button></div>
    <div class="scroll"><table><thead><tr><th>Имя</th><th>Логин</th><th>Роль</th><th>Профиль преподавателя</th><th></th></tr></thead>
    <tbody>${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.login)}</td><td>${ROLE[u.role]}</td><td>${esc(u.teacher || "—")}</td>
      <td><div class="actions"><button data-edit="${u.id}">Изменить</button><button class="danger" data-del="${u.id}">Удалить</button></div></td></tr>`).join("")}</tbody></table></div>`;
  $("#add").onclick = async () => {
    const v = await ask("Новый пользователь", fields(true), { role: "teacher" });
    if (v) { await api("/users", "POST", v); toast("Пользователь добавлен"); pageUsers(); }
  };
  main.querySelector("tbody").onclick = async (e) => {
    const id = e.target.dataset.edit || e.target.dataset.del;
    if (!id) return;
    if (e.target.dataset.edit) {
      const v = await ask("Изменить пользователя", fields(false), users.find((u) => u.id == id));
      if (v) { await api(`/users/${id}`, "PUT", v); toast("Сохранено"); pageUsers(); }
    } else if (confirm("Удалить пользователя?")) { await api(`/users/${id}`, "DELETE"); toast("Удалено"); pageUsers(); }
  };
}

// ===== старт =====
(async () => {
  try { user = await api("/me"); } catch { user = null; }
  try { await refreshRef(); } catch {}
  renderChrome();
  route();
})();
