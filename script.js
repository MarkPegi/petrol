/* =====================================================================
   Delovne ure – work-hours tracker
   Vanilla JS + Supabase (PostgreSQL + Auth). No modules, no build step.
   ===================================================================== */

const SUPABASE_URL = "https://esbjnhoydvryatraxotq.supabase.co";
const SUPABASE_KEY = "sb_publishable_V848YDHtis4HT8f7poDaDw_xdMy0jHh";
const ADMIN_EMAIL = "mark.glavinaklampfer@gmail.com";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

/* ---------- Constants ---------- */
const NET_FACTOR = 1 - 0.1395;
const PUBLIC_COLS = "id, date, start_time, end_time, location, description, hours, night_hours, done";
const PALETTE = ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#00acc1", "#1e88e5", "#8e24aa", "#d81b60", "#6d4c41", "#546e7a"];
function hashColor(name) {
  let h = 0;
  const s = String(name);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(h) % PALETTE.length];
}
const WEEKDAYS = ["pon", "tor", "sre", "čet", "pet", "sob", "ned"];
const WEEKDAYS_FULL = ["Ponedeljek", "Torek", "Sreda", "Četrtek", "Petek", "Sobota", "Nedelja"];
const LS_PAY = "workHoursPay";

/* ---------- State ---------- */
const state = {
  isAdmin: false,
  entries: [],
  locations: [],
  mode: "month",            // "month" | "week"
  cursor: new Date(),       // any date inside the displayed period
  filter: "",               // location filter ("" = all)
  selectedDay: null,        // "YYYY-MM-DD" | null
  sortUpcoming: "asc",
  sortDone: "desc",
  openDetails: new Set(),   // entry ids whose comment row is expanded
  editingEntryId: null,
  editingLocation: null,    // original name of the location being edited
  pay: "gross",
  today: ""
};

/* ---------- Tiny helpers ---------- */
const $ = (id) => document.getElementById(id);

// Create a DOM element; children are strings or Nodes (never parsed as HTML).
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    n.append(kid);
  }
  return n;
}

function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* ignore */ } }

const pad = (n) => String(n).padStart(2, "0");
const round2 = (x) => Math.round(x * 100) / 100;
const round4 = (x) => Math.round(x * 10000) / 10000;
function num(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function errMsg(err) { return err && err.message ? err.message : String(err); }

/* ---------- Dates ---------- */
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function parseYmd(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function shortTime(t) { return String(t).replace(/^0(?=\d)/, ""); }
function toMin(t) { const [h, m] = t.split(":").map(Number); return h * 60 + m; }
function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function sundayOf(d) {
  const m = mondayOf(d);
  return new Date(m.getFullYear(), m.getMonth(), m.getDate() + 6);
}
function daysFromToday(s) {
  const [y, m, d] = s.split("-").map(Number);
  const n = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 86400000);
}
function fmtDate(s) {
  return parseYmd(s).toLocaleDateString("sl-SI", { weekday: "long", day: "numeric", month: "numeric", year: "numeric" });
}
function fmtDateLong(s) {
  return parseYmd(s).toLocaleDateString("sl-SI", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
// "včeraj" / "danes" / "jutri" / "čez N dni" (empty for older past dates)
function relDay(s) {
  const n = daysFromToday(s);
  if (n < -1) return "";
  if (n === -1) return "včeraj";
  if (n === 0) return "danes";
  if (n === 1) return "jutri";
  const word = n % 100 === 1 ? "dan" : n % 100 === 2 ? "dneva" : "dni";
  return `čez ${n} ${word}`;
}

/* ---------- Input parsing ---------- */
// "1812" | "18.12." | "18.12.2026" | "2026-12-18" -> "YYYY-MM-DD" (or null)
function parseDateInput(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  let y, m, d, mt;
  if ((mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    y = +mt[1]; m = +mt[2]; d = +mt[3];
  } else if ((mt = s.match(/^(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s*(\d{4})?$/))) {
    d = +mt[1]; m = +mt[2]; y = mt[3] ? +mt[3] : new Date().getFullYear();
  } else if ((mt = s.match(/^(\d{2})(\d{2})(\d{4})?$/))) {
    d = +mt[1]; m = +mt[2]; y = mt[3] ? +mt[3] : new Date().getFullYear();
  } else {
    return null;
  }
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
function formatDateInput(iso) { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y}`; }

// "830" | "0830" | "8:30" | "8" -> "HH:MM" (or null)
function parseTimeInput(raw) {
  const s = String(raw || "").trim();
  let hh, mm, mt;
  if ((mt = s.match(/^(\d{1,2})[:.](\d{2})$/))) { hh = +mt[1]; mm = +mt[2]; }
  else if (/^\d{1,2}$/.test(s)) { hh = +s; mm = 0; }
  else if (/^\d{3,4}$/.test(s)) { const p = s.padStart(4, "0"); hh = +p.slice(0, 2); mm = +p.slice(2); }
  else return null;
  if (hh > 23 || mm > 59) return null;
  return `${pad(hh)}:${pad(mm)}`;
}
// "" -> null | valid hex -> "#rrggbb" | invalid -> undefined
function parseHexColor(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const h = s.startsWith("#") ? s.slice(1) : s;
  if (/^[0-9a-fA-F]{6}$/.test(h)) return "#" + h.toLowerCase();
  if (/^[0-9a-fA-F]{3}$/.test(h)) return "#" + h.split("").map((c) => c + c).join("").toLowerCase();
  return undefined;
}
// "12,5" | "12.5" | "" -> number | null (empty) | undefined (invalid)
function parseRate(raw) {
  const s = String(raw || "").trim().replace(",", ".");
  if (s === "") return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  return Number(s);
}

/* ---------- Calculations ---------- */
function calcDuration(start, end) {
  const s = toMin(start), e = toMin(end);
  const total = (e - s + 1440) % 1440;
  const endAbs = s + total;
  let night = 0;
  // Night windows on an unrolled 2-day timeline: 00-06, 22-30, 46-54
  for (const [a, b] of [[0, 360], [1320, 1800], [2760, 3240]]) {
    night += Math.max(0, Math.min(endAbs, b) - Math.max(s, a));
  }
  return { minutes: total, nightMinutes: night, hours: round2(total / 60), nightHours: round2(night / 60) };
}

// Gross earnings; null if a needed rate is unknown
function earnings(e) {
  const nightH = e.night_hours || 0;
  const dayH = round2((e.hours || 0) - nightH);
  let sum = 0;
  if (dayH > 0) { if (e.rate == null) return null; sum += dayH * e.rate; }
  if (nightH > 0) { if (e.night_rate == null) return null; sum += nightH * e.night_rate; }
  return sum;
}
function sumEarn(list) {
  let sum = 0, unknown = false;
  for (const e of list) {
    const v = earnings(e);
    if (v == null) unknown = true; else sum += v;
  }
  return { sum, unknown };
}

/* ---------- Formatting ---------- */
function fmtNum(x) { return round2(x).toLocaleString("sl-SI", { maximumFractionDigits: 2 }); }
function fmtHours(x) { return fmtNum(x) + " h"; }
function fmtMoney(gross) {
  if (gross == null) return "?";
  const v = state.pay === "net" ? gross * NET_FACTOR : gross;
  return v.toLocaleString("sl-SI", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}
function fmtSum(s) { return fmtMoney(s.sum) + (s.unknown ? " +" : ""); }
function fmtRate(gross) {
  if (gross == null) return "?";
  const v = state.pay === "net" ? gross * NET_FACTOR : gross;
  return v.toLocaleString("sl-SI", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €/h" + (state.pay === "net" ? " neto" : "");
}
function netTag() { return state.pay === "net" ? " (neto)" : ""; }

function locColor(name) {
  const loc = state.locations.find(l => l.name === name);
  if (loc && loc.color) return loc.color;
  return hashColor(name);
}
function dot(name) { return el("span", { class: "dot", style: `background:${locColor(name)}` }); }

/* ---------- Toast & confirm ---------- */
function toast(msg, isError) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast" + (isError ? " error" : "");
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, isError ? 6000 : 3000);
}

function confirmBox({ title = "Potrditev", message = "", yes = "Da", no = "Ne", info = false } = {}) {
  return new Promise((resolve) => {
    const box = $("confirmBox");
    $("confirmTitle").textContent = title;
    $("confirmMsg").textContent = message;
    $("confirmYes").textContent = yes;
    $("confirmNo").textContent = no;
    $("confirmNo").hidden = info;
    box.returnValue = "";
    box.addEventListener("close", () => resolve(box.returnValue === "yes"), { once: true });
    box.showModal();
  });
}

/* ---------- Data normalisation ---------- */
function normEntry(r) {
  if (!r || !/^\d{4}-\d{2}-\d{2}/.test(String(r.date)) ||
      !/^\d{2}:\d{2}/.test(String(r.start_time)) || !/^\d{2}:\d{2}/.test(String(r.end_time))) return null;
  const e = {
    id: r.id,
    date: String(r.date).slice(0, 10),
    start_time: String(r.start_time).slice(0, 5),
    end_time: String(r.end_time).slice(0, 5),
    location: r.location || "",
    description: r.description || "",
    rate: num(r.rate),
    night_rate: num(r.night_rate),
    hours: num(r.hours) || 0,
    night_hours: num(r.night_hours) || 0,
    done: !!r.done
  };
  const mins = (toMin(e.end_time) - toMin(e.start_time) + 1440) % 1440;
  const [y, m, d] = e.date.split("-").map(Number);
  const [sh, sm] = e.start_time.split(":").map(Number);
  e._start = new Date(y, m - 1, d, sh, sm);
  e._end = new Date(y, m - 1, d, sh, sm + mins);
  return e;
}
function normLoc(r) {
  return { name: r.name, rate: num(r.rate), night_rate: num(r.night_rate), net: !!r.net, color: r.color || null };
}
const byName = (a, b) => a.name.localeCompare(b.name, "sl");

// done | unchecked (past, not confirmed) | current | upcoming
function assignStatuses() {
  const now = new Date();
  for (const e of state.entries) {
    if (e.done) e._st = "done";
    else if (e._end <= now) e._st = "unchecked";
    else if (e._start <= now) e._st = "current";
    else e._st = "upcoming";
  }
}

function filtered() {
  return state.filter ? state.entries.filter((e) => e.location === state.filter) : state.entries;
}

/* ---------- Supabase helpers ---------- */
async function fetchAll(table, cols, orderCols) {
  const out = [];
  const size = 1000;
  for (let from = 0; ; from += size) {
    let q = db.from(table).select(cols);
    for (const c of orderCols) q = q.order(c);
    const { data, error } = await q.range(from, from + size - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < size) break;
  }
  return out;
}
async function dbWrite(query, needRows) {
  const { data, error } = await query;
  if (error) throw error;
  if (needRows && (!data || !data.length)) {
    throw new Error("Sprememba ni bila shranjena (ni dovoljenja ali zapis ne obstaja).");
  }
  return data;
}

function setMsg(text, isError) {
  const m = $("dataMsg");
  m.textContent = text || "";
  m.className = "data-msg" + (isError ? " error" : "");
  m.hidden = !text;
}

async function loadData() {
  setMsg("Nalagam …");
  try {
    if (state.isAdmin) {
      const [er, lr] = await Promise.all([
        fetchAll("entries", "*", ["date", "start_time", "id"]),
        fetchAll("locations", "*", ["name"])
      ]);
      state.entries = er.map(normEntry).filter(Boolean);
      state.locations = lr.map(normLoc).sort(byName);
    } else {
      const er = await fetchAll("entries", PUBLIC_COLS, ["date", "start_time", "id"]);
      state.entries = er.map(normEntry).filter(Boolean);
      let locs = [];
      try {
        locs = await fetchAll("locations", "name, color", ["name"]);
      } catch (e) { locs = []; }
      if (locs.length === 0) {
        const names = [...new Set(state.entries.map((e) => e.location).filter(Boolean))];
        state.locations = names.map((name) => ({ name, rate: null, night_rate: null, net: false, color: null })).sort(byName);
      } else {
        state.locations = locs.map((r) => ({ name: r.name, rate: null, night_rate: null, net: false, color: r.color || null })).sort(byName);
      }
    }
    setMsg("");
  } catch (err) {
    setMsg("Napaka pri nalaganju: " + errMsg(err), true);
  }
  renderAll();
}

/* ---------- Auth ---------- */
function isAdminUser(user) {
  return !!user && !!user.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}
function applyAdminUI() {
  document.body.classList.toggle("is-admin", state.isAdmin);
  document.querySelectorAll(".admin-only").forEach((n) => { n.hidden = !state.isAdmin; });
  document.querySelectorAll(".guest-only").forEach((n) => { n.hidden = state.isAdmin; });
  const netBtn = $("netToggleBtn");
  if (netBtn) {
    netBtn.textContent = state.pay === "net" ? "Prikaži bruto" : "Prikaži neto";
    netBtn.classList.toggle("on", state.pay === "net");
  }
}

/* ---------- Rendering: top level ---------- */
function renderAll() {
  assignStatuses();
  state.today = ymd(new Date());
  applyAdminUI();
  renderFilter();
  renderBanner();
  renderCalendar();
  renderSummary();
  renderDetail();
  renderTable("upcoming");
  renderTable("done");
  updateStatus();
  if (state.isAdmin) {
    renderEntryLocationOptions();
    renderLocationCards();
  }
}
function renderCalendarArea() {
  renderCalendar();
  renderSummary();
  renderDetail();
}

function renderFilter() {
  const sel = $("locFilter");
  const names = [...new Set(state.entries.map((e) => e.location).filter(Boolean))].sort((a, b) => a.localeCompare(b, "sl"));
  if (state.filter && !names.includes(state.filter)) state.filter = "";
  sel.replaceChildren(el("option", { value: "" }, "Vse lokacije"), ...names.map((n) => el("option", { value: n }, n)));
  sel.value = state.filter;
}

function renderBanner() {
  const banner = $("uncheckedBanner");
  const n = state.isAdmin ? state.entries.filter((e) => e._st === "unchecked").length : 0;
  banner.hidden = n === 0;
  if (n) $("bannerText").textContent = `Nepotrjenih terminov: ${n}. Potrdi, da so bile ure res opravljene.`;
}

function updateStatus() {
  const now = new Date();
  const box = $("statusLine");
  let text = "";
  let working = false;
  const cur = state.entries
    .filter((e) => e._start <= now && now < e._end)
    .sort((a, b) => a._end - b._end)[0];
  if (cur) {
    text = `Trenutno na delu: ${cur.location} (do ${cur.end_time})`;
    working = true;
  } else {
    const next = state.entries.filter((e) => e._start > now).sort((a, b) => a._start - b._start)[0];
    if (next) text = `Naslednja izmena: ${relDay(next.date)} ob ${next.start_time} (${next.location})`;
  }
  box.textContent = text;
  box.title = text;
  box.className = "status-line" + (working ? " working" : "");
  box.hidden = !text;
  $("siteHeader").classList.toggle("is-working", working);
}

/* ---------- Rendering: calendar ---------- */
function periodRange() {
  const c = state.cursor;
  if (state.mode === "month") {
    return { first: new Date(c.getFullYear(), c.getMonth(), 1), last: new Date(c.getFullYear(), c.getMonth() + 1, 0) };
  }
  return { first: mondayOf(c), last: sundayOf(c) };
}

function renderCalendar() {
  const { first, last } = periodRange();
  const week = state.mode === "week";
  $("calTitle").textContent = week
    ? `${first.getDate()}. ${first.getMonth() + 1}. – ${last.getDate()}. ${last.getMonth() + 1}. ${last.getFullYear()}`
    : capitalize(first.toLocaleDateString("sl-SI", { month: "long", year: "numeric" }));
  $("modeWeek").classList.toggle("active", week);
  $("modeMonth").classList.toggle("active", !week);
  $("calHead").className = "cal-head" + (week ? " week" : "");
  $("calHead").replaceChildren(...(week ? WEEKDAYS_FULL : WEEKDAYS).map((w) => el("div", null, w)));

  const grid = $("calGrid");
  grid.className = "cal-grid" + (week ? " week" : "");
  const byDate = new Map();
  for (const e of filtered()) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }
  const cells = [];
  const end = sundayOf(last);
  let d = mondayOf(first);
  while (d <= end) {
    const inRange = d >= first && d <= last;
    cells.push(inRange ? dayCell(d, byDate.get(ymd(d)) || []) : el("div", { class: "cell empty" }));
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  grid.replaceChildren(...cells);
}

function dayCell(d, items) {
  const key = ymd(d);
  items = items.slice().sort((a, b) => a.start_time.localeCompare(b.start_time));
  const sts = items.map((e) => e._st);
  let cls = "cell";
  if (sts.includes("unchecked")) cls += " unchecked";
  else if (sts.some((s) => s === "upcoming" || s === "current")) cls += " planned";
  else if (items.length) cls += " done";
  if (key === state.today) cls += " today";
  if (key === state.selectedDay) cls += " selected";

  const week = state.mode === "week";
  const total = items.reduce((s, e) => s + e.hours, 0);
  // Month view: one dot per entry. Week view: no standalone dots (each entry line has its own dot + time).
  const dots = week ? [] : items.slice(0, 8).map((e) => dot(e.location));
  if (!week && items.length > 8) dots.push(el("span", { class: "more" }, "+" + (items.length - 8)));
  const lines = week && items.length
    ? el("div", { class: "cell-lines" },
        items.map((e) => el("div", { class: "cell-line" },
          dot(e.location),
          el("span", { class: "t" }, `${shortTime(e.start_time)}–${shortTime(e.end_time)}`))))
    : null;
  const wd = week ? el("span", { class: "wd" }, WEEKDAYS_FULL[(d.getDay() + 6) % 7]) : null;

  return el("button", {
      type: "button", class: cls, "data-date": key,
      "aria-label": `${fmtDateLong(key)}: ${items.length} vnosov`,
      onclick: () => selectDay(key)
    },
    el("span", { class: "num" }, String(d.getDate())),
    wd,
    week ? null : el("span", { class: "dots" }, dots),
    lines,
    items.length ? el("span", { class: "cell-hours" }, fmtHours(total)) : null
  );
}

function selectDay(key) {
  state.selectedDay = state.selectedDay === key ? null : key;
  renderCalendar();
  renderDetail();
  if (state.selectedDay) $("detailPanel").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function renderDetail() {
  const box = $("detailPanel");
  if (!state.selectedDay) { box.hidden = true; return; }
  const items = filtered()
    .filter((e) => e.date === state.selectedDay)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));
  box.hidden = false;
  const kids = [
    el("div", { class: "detail-head" },
      el("h3", null, capitalize(fmtDateLong(state.selectedDay))),
      el("button", { type: "button", class: "btn sm", onclick: () => { state.selectedDay = null; renderCalendar(); renderDetail(); } }, "Zapri"))
  ];
  if (!items.length) {
    kids.push(el("p", { class: "muted" }, "Ni izmen."));
  } else {
    for (const e of items) {
      kids.push(el("div", { class: "detail-item" },
        el("div", { class: "detail-time" }, `${e.start_time}–${e.end_time}`),
        el("div", { class: "detail-loc" }, dot(e.location), e.location,
          e._st === "unchecked" ? el("span", { class: "unchecked-tag" }, "[nepotrjeno]")
            : e._st === "current" ? el("span", { class: "live-tag" }, "[poteka]") : null),
        e.description ? el("div", { class: "detail-comment" }, e.description) : null,
        el("div", { class: "detail-hours" }, fmtHours(e.hours))));
    }
  }
  box.replaceChildren(...kids);
}

function statEl(label, value, extra, onclick) {
  return el(onclick ? "button" : "div",
    { class: "stat" + (extra ? " " + extra : ""), type: onclick ? "button" : null, onclick },
    el("span", { class: "stat-label" }, label),
    el("span", { class: "stat-value" }, value));
}

function renderSummary() {
  const { first, last } = periodRange();
  const a = ymd(first), b = ymd(last);
  const list = filtered().filter((e) => e.date >= a && e.date <= b);
  const hours = list.reduce((s, e) => s + e.hours, 0);
  const night = list.reduce((s, e) => s + e.night_hours, 0);
  const stats = [
    statEl("Skupaj", fmtHours(hours)),
    statEl("Nočne", fmtHours(night)),
    statEl("Izmene", String(list.length))
  ];
  if (state.isAdmin) {
    const grp = (sts) => list.filter((e) => sts.includes(e._st));
    const unchecked = grp(["unchecked"]);
    stats.push(statEl("Opravljeno" + netTag(), fmtSum(sumEarn(grp(["done"])))));
    if (unchecked.length) {
      stats.push(statEl(`Nepotrjeno${netTag()} (${unchecked.length})`, fmtSum(sumEarn(unchecked)), "warn",
        () => {
          $("sectionDone").open = true;
          $("sectionDone").scrollIntoView({ behavior: "smooth" });
        }));
    }
    stats.push(statEl("Pričakovano" + netTag(), fmtSum(sumEarn(grp(["upcoming", "current"])))));
    stats.push(statEl("Skupaj zaslužek" + netTag(), fmtSum(sumEarn(list)), "total"));
  }
  $("summary").replaceChildren(...stats);
}

/* ---------- Rendering: tables ---------- */
function columns() {
  const cols = [
    {
      label: "Datum",
      render: (e) => {
        const rel = relDay(e.date);
        let sub = null;
        if (e._st === "unchecked") {
          sub = el("span", { class: "sub" }, rel ? rel + " " : null, el("span", { class: "unchecked-tag" }, "[nepotrjeno]"));
        } else if (e._st === "current") {
          sub = el("span", { class: "sub" }, rel ? rel + " " : null, el("span", { class: "live-tag" }, "[poteka]"));
        } else if (rel) {
          sub = el("span", { class: "sub" }, rel);
        }
        return [el("span", null, fmtDate(e.date)), sub];
      }
    },
    { label: "Začetek", cls: "c-num", render: (e) => e.start_time },
    { label: "Konec", cls: "c-num", render: (e) => e.end_time },
    { label: "Lokacija", render: (e) => el("span", { class: "loc" }, dot(e.location), e.location) },
    { label: "Komentar", cls: "desc", render: (e) => (e.description ? "●" : "") },
    { label: "Ure", cls: "c-num", render: (e) => fmtNum(e.hours) }
  ];
  if (state.isAdmin) {
    cols.push({ label: "Nočne", cls: "c-num", render: (e) => fmtNum(e.night_hours) });
    cols.push({ label: "Zaslužek" + netTag(), cls: "c-num", render: (e) => fmtMoney(earnings(e)) });
    cols.push({ label: "Možnosti", cls: "c-actions", render: (e) => actionButtons(e) });
  }
  return cols;
}

function actionButtons(e) {
  const wrap = el("div", { class: "actions" });
  if (e._st === "unchecked") {
    wrap.append(el("button", { type: "button", class: "btn sm confirm", onclick: () => toggleDone(e) }, "Potrdi"));
  }
  wrap.append(el("button", { type: "button", class: "btn sm", onclick: () => editEntry(e) }, "Uredi"));
  wrap.append(el("button", { type: "button", class: "btn sm danger", onclick: () => deleteEntry(e) }, "Izbriši"));
  return wrap;
}

function detailRow(e, colCount) {
  return el("tr", { class: "detail" }, el("td", { colspan: colCount }, e.description));
}
function toggleDetail(tr, e, colCount) {
  const next = tr.nextElementSibling;
  if (next && next.classList.contains("detail")) {
    next.remove();
    state.openDetails.delete(e.id);
  } else {
    tr.after(detailRow(e, colCount));
    state.openDetails.add(e.id);
  }
}

function renderTable(kind) {
  const up = kind === "upcoming";
  const table = $(up ? "tblUpcoming" : "tblDone");
  const dir = up ? state.sortUpcoming : state.sortDone;
  const list = filtered()
    .filter((e) => (up ? e._st === "upcoming" || e._st === "current" : e._st === "done" || e._st === "unchecked"))
    .sort((a, b) => {
      const c = (a.date + a.start_time).localeCompare(b.date + b.start_time);
      return dir === "asc" ? c : -c;
    });
  $(up ? "countUpcoming" : "countDone").textContent = String(list.length);
  $(up ? "sortUpcoming" : "sortDone").replaceChildren(
    "Datum",
    el("span", { class: "sort-arrow", "aria-hidden": "true" }, dir === "asc" ? "↑" : "↓")
  );

  const cols = columns();
  table.tHead.replaceChildren(el("tr", null, cols.map((c) => el("th", { class: c.cls }, c.label))));

  const rows = [];
  if (!list.length) {
    rows.push(el("tr", { class: "empty-row" }, el("td", { colspan: cols.length }, "Ni izmen.")));
  }
  for (const e of list) {
    const cls = e._st === "done" ? "done" : e._st === "unchecked" ? "unchecked" : "planned";
    const tr = el("tr", { class: cls + (e.description ? " has-detail" : ""), "data-id": e.id },
      cols.map((c) => el("td", { class: c.cls, "data-label": c.label }, c.render(e))));
    if (e.description) {
      tr.addEventListener("click", (ev) => {
        if (ev.target.closest("button")) return;
        toggleDetail(tr, e, cols.length);
      });
    }
    rows.push(tr);
    if (e.description && state.openDetails.has(e.id)) rows.push(detailRow(e, cols.length));
  }
  table.tBodies[0].replaceChildren(...rows);
}

/* ---------- Entry form ---------- */
function renderEntryLocationOptions() {
  const sel = $("fLocation");
  const cur = sel.value;
  const names = state.locations.map((l) => l.name);
  const orig = state.editingEntryId && state.entries.find((e) => e.id === state.editingEntryId);
  if (orig && !names.includes(orig.location)) names.push(orig.location);
  sel.replaceChildren(
    el("option", { value: "" }, names.length ? "Izberi lokacijo …" : "Najprej dodaj lokacijo"),
    ...names.map((n) => el("option", { value: n }, n)));
  sel.value = names.includes(cur) ? cur : "";
}

function showFormError(id, text) {
  const box = $(id);
  box.textContent = text || "";
  box.hidden = !text;
}

function updatePreview() {
  const s = parseTimeInput($("fStart").value);
  const e = parseTimeInput($("fEnd").value);
  const box = $("durationPreview");
  if (!s || !e) { box.textContent = ""; return; }
  if (s === e) { box.textContent = "Začetek in konec sta enaka."; return; }
  const d = calcDuration(s, e);
  box.textContent = `Trajanje: ${fmtHours(d.hours)}` +
    (d.nightHours > 0 ? ` · nočne: ${fmtHours(d.nightHours)}` : "") +
    (toMin(e) < toMin(s) ? " · čez polnoč" : "");
}

function resetEntryForm() {
  state.editingEntryId = null;
  $("entryFormTitle").textContent = "Dodaj izmeno";
  $("fDate").value = "";
  $("fStart").value = "";
  $("fEnd").value = "";
  $("fComment").value = "";
  $("durationPreview").textContent = "";
  showFormError("entryError", "");
  renderEntryLocationOptions();
}

function editEntry(e) {
  state.editingEntryId = e.id;
  $("entryFormTitle").textContent = "Urejanje izmene";
  $("fDate").value = formatDateInput(e.date);
  $("fStart").value = e.start_time;
  $("fEnd").value = e.end_time;
  $("fComment").value = e.description;
  renderEntryLocationOptions();
  $("fLocation").value = e.location;
  showFormError("entryError", "");
  updatePreview();
  $("entryCard").open = true;
  $("entryCard").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function submitEntry(ev) {
  ev.preventDefault();
  if (!state.isAdmin) return;
  const date = parseDateInput($("fDate").value);
  const start = parseTimeInput($("fStart").value);
  const end = parseTimeInput($("fEnd").value);
  const location = $("fLocation").value;
  const description = $("fComment").value.trim();
  if (!date) return showFormError("entryError", "Neveljaven datum (npr. 1812, 18.12. ali 18.12.2026).");
  if (!start) return showFormError("entryError", "Neveljaven začetek (npr. 830).");
  if (!end) return showFormError("entryError", "Neveljaven konec (npr. 1630).");
  if (start === end) return showFormError("entryError", "Začetek in konec sta enaka.");
  if (!location) return showFormError("entryError", "Izberi lokacijo.");
  showFormError("entryError", "");

  const dur = calcDuration(start, end);
  const orig = state.editingEntryId ? state.entries.find((e) => e.id === state.editingEntryId) : null;
  let rate, night_rate;
  if (orig && orig.location === location) {
    rate = orig.rate; night_rate = orig.night_rate;
  } else {
    const loc = state.locations.find((l) => l.name === location);
    rate = loc ? loc.rate : null;
    night_rate = loc ? loc.night_rate : null;
  }
  const payload = {
    date, start_time: start, end_time: end, location, description,
    rate, night_rate, hours: dur.hours, night_hours: dur.nightHours
  };

  const ok = await confirmBox({
    title: orig ? "Posodobi izmeno" : "Dodaj izmeno",
    message: `${orig ? "Posodobim" : "Dodam"} izmeno?\n${fmtDate(date)}, ${start}–${end}\n${location} · ${fmtHours(dur.hours)}`
  });
  if (!ok) return;

  $("entrySave").disabled = true;
  try {
    if (orig) await dbWrite(db.from("entries").update(payload).eq("id", orig.id).select("id"), true);
    else await dbWrite(db.from("entries").insert({ ...payload, done: false }).select("id"), true);
    const keepLoc = location;
    resetEntryForm();
    $("fLocation").value = keepLoc;
    toast("Izmena shranjena.");
    await loadData();
  } catch (err) {
    showFormError("entryError", "Napaka pri shranjevanju: " + errMsg(err));
  } finally {
    $("entrySave").disabled = false;
  }
}

async function toggleDone(e) {
  if (!state.isAdmin) return;
  const msg = e._st === "unchecked"
    ? "Potrdim, da je bil termin opravljen v vpisanih urah?\n(Če so bile ure drugačne, najprej uredi izmeno.)"
    : e.done ? "Označim termin kot neopravljen?" : "Označim termin kot opravljen?";
  const ok = await confirmBox({ title: "Potrditev", message: msg });
  if (!ok) return;
  try {
    await dbWrite(db.from("entries").update({ done: !e.done }).eq("id", e.id).select("id"), true);
    await loadData();
  } catch (err) {
    toast("Napaka: " + errMsg(err), true);
  }
}

async function deleteEntry(e) {
  if (!state.isAdmin) return;
  const ok = await confirmBox({
    title: "Izbriši izmeno",
    message: `Izbrišem izmeno?\n${fmtDate(e.date)}, ${e.start_time}–${e.end_time}\n${e.location}`
  });
  if (!ok) return;
  try {
    await dbWrite(db.from("entries").delete().eq("id", e.id).select("id"), true);
    if (state.editingEntryId === e.id) resetEntryForm();
    state.openDetails.delete(e.id);
    toast("Izmena izbrisana.");
    await loadData();
  } catch (err) {
    toast("Napaka: " + errMsg(err), true);
  }
}

/* ---------- Location form ---------- */
function renderLocationCards() {
  const box = $("locList");
  if (!state.locations.length) {
    box.replaceChildren(el("p", { class: "muted" }, "Ni lokacij."));
    return;
  }
  box.replaceChildren(...state.locations.map((l) => {
    const used = state.entries.filter((e) => e.location === l.name).length;
    return el("div", { class: "loc-card" },
      el("div", { class: "loc-name" }, dot(l.name), l.name),
      el("div", { class: "loc-rates" }, `Dnevna: ${fmtRate(l.rate)}`, el("br"), `Nočna: ${fmtRate(l.night_rate)}`),
      el("div", { class: "muted sm" }, `Izmen: ${used}`),
      el("div", { class: "actions" },
        el("button", { type: "button", class: "btn sm", onclick: () => editLocation(l) }, "Uredi"),
        el("button", { type: "button", class: "btn sm danger", onclick: () => deleteLocation(l) }, "Izbriši")));
  }));
}

function updateLocHint() {
  const type = $("locType").value;
  const r1 = parseRate($("locRate").value);
  const r2 = parseRate($("locNight").value);
  const box = $("locHint");
  if (state.editingLocation && type === "bruto") {
    box.textContent = "Prikazane so shranjene bruto cene.";
    return;
  }
  if (type === "neto" && (r1 || r2)) {
    const g = (v) => (v ? (round4(v / NET_FACTOR)).toLocaleString("sl-SI", { maximumFractionDigits: 4 }) + " €/h" : "—");
    box.textContent = `Shranjeno bruto: dan ${g(r1)}, noč ${g(r2)}`;
  } else {
    box.textContent = "";
  }
}

function updateLocColorPreview() {
  const c = parseHexColor($("locColor").value);
  $("locColorPreview").style.backgroundColor = c || "transparent";
}

function resetLocForm() {
  state.editingLocation = null;
  $("locFormTitle").textContent = "Nova lokacija";
  $("locName").value = "";
  $("locType").value = "bruto";
  $("locRate").value = "";
  $("locNight").value = "";
  $("locColor").value = "";
  updateLocColorPreview();
  $("locHint").textContent = "";
  showFormError("locError", "");
}

function editLocation(l) {
  state.editingLocation = l.name;
  $("locFormTitle").textContent = "Urejanje lokacije";
  $("locName").value = l.name;
  $("locType").value = "bruto"; // stored values are always gross
  $("locRate").value = l.rate == null ? "" : String(l.rate).replace(".", ",");
  $("locNight").value = l.night_rate == null ? "" : String(l.night_rate).replace(".", ",");
  $("locColor").value = l.color || "";
  updateLocColorPreview();
  showFormError("locError", "");
  updateLocHint();
  $("locCard").open = true;
  $("locCard").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function submitLocation(ev) {
  ev.preventDefault();
  if (!state.isAdmin) return;
  const name = $("locName").value.trim();
  const type = $("locType").value;
  const r1 = parseRate($("locRate").value);
  const r2 = parseRate($("locNight").value);
  const color = parseHexColor($("locColor").value);
  if (!name) return showFormError("locError", "Vpiši ime lokacije.");
  if (r1 === undefined || r2 === undefined) return showFormError("locError", "Neveljavna cena (npr. 12,50).");
  if (color === undefined) return showFormError("locError", "Neveljavna hex barva (npr. #1b3b6f).");
  const toGross = (v) => (v == null ? null : round4(type === "neto" ? v / NET_FACTOR : v));
  const rate = toGross(r1);
  const night = toGross(r2);
  const net = type === "neto";
  showFormError("locError", "");

  const old = state.editingLocation ? state.locations.find((l) => l.name === state.editingLocation) : null;
  if (!old && state.locations.some((l) => l.name === name)) {
    return showFormError("locError", "Lokacija s tem imenom že obstaja.");
  }

  // New location
  if (!old) {
    const ok = await confirmBox({
      title: "Dodaj lokacijo",
      message: `Dodam lokacijo »${name}«?\nDan: ${fmtRate(rate)}\nNoč: ${fmtRate(night)}`
    });
    if (!ok) return;
    try {
      await dbWrite(db.from("locations").insert({ name, rate, night_rate: night, net, color }).select("name"), true);
      resetLocForm();
      toast("Lokacija dodana.");
      await loadData();
    } catch (err) {
      showFormError("locError", "Napaka: " + errMsg(err));
    }
    return;
  }

  // Existing location
  const nameChanged = name !== old.name;
  if (nameChanged && state.locations.some((l) => l.name === name)) {
    return showFormError("locError", "Lokacija s tem imenom že obstaja.");
  }
  const monthKey = ymd(new Date()).slice(0, 7);
  const mine = state.entries.filter((e) => e.location === old.name);
  // Rate sync: not-done (incl. unchecked) and same-month entries get the new rates;
  // older done entries only get missing (null) rates filled in.
  const rateUpdates = [];
  for (const e of mine) {
    const full = !e.done || e.date.slice(0, 7) === monthKey;
    const nr = full ? rate : (e.rate == null ? rate : e.rate);
    const nn = full ? night : (e.night_rate == null ? night : e.night_rate);
    if (nr !== e.rate || nn !== e.night_rate) rateUpdates.push({ e, rate: nr, night_rate: nn });
  }
  const lines = [`Shranim lokacijo »${name}«?`];
  if (nameChanged) lines.push(`Preimenovanje: ${mine.length} vnosov`);
  lines.push(`Posodobitev cen: ${rateUpdates.length} vnosov`);
  lines.push("Starejši opravljeni vnosi ostanejo nespremenjeni.");
  const ok = await confirmBox({ title: "Uredi lokacijo", message: lines.join("\n") });
  if (!ok) return;

  try {
    await dbWrite(db.from("locations").update({ name, rate, night_rate: night, net, color }).eq("name", old.name).select("name"), true);
    if (nameChanged && mine.length) {
      await dbWrite(db.from("entries").update({ location: name }).eq("location", old.name).select("id"), true);
    }
    // Group updates with identical values into single requests
    const groups = new Map();
    for (const u of rateUpdates) {
      const key = JSON.stringify([u.rate, u.night_rate]);
      if (!groups.has(key)) groups.set(key, { rate: u.rate, night_rate: u.night_rate, ids: [] });
      groups.get(key).ids.push(u.e.id);
    }
    for (const g of groups.values()) {
      for (let i = 0; i < g.ids.length; i += 50) {
        await dbWrite(db.from("entries").update({ rate: g.rate, night_rate: g.night_rate }).in("id", g.ids.slice(i, i + 50)).select("id"), true);
      }
    }
    resetLocForm();
    toast("Lokacija shranjena.");
  } catch (err) {
    showFormError("locError", "Napaka (podatki so morda delno posodobljeni): " + errMsg(err));
  }
  await loadData();
}

async function deleteLocation(l) {
  if (!state.isAdmin) return;
  const used = state.entries.filter((e) => e.location === l.name).length;
  if (used > 0) {
    await confirmBox({
      title: "Brisanje ni mogoče",
      message: `Lokacijo »${l.name}« uporablja ${used} vnosov. Najprej jih premakni ali izbriši.`,
      yes: "V redu", info: true
    });
    return;
  }
  const ok = await confirmBox({ title: "Izbriši lokacijo", message: `Izbrišem lokacijo »${l.name}«?` });
  if (!ok) return;
  try {
    await dbWrite(db.from("locations").delete().eq("name", l.name).select("name"), true);
    if (state.editingLocation === l.name) resetLocForm();
    toast("Lokacija izbrisana.");
    await loadData();
  } catch (err) {
    toast("Napaka: " + errMsg(err), true);
  }
}

/* ---------- Backup / restore ---------- */
function downloadText(filename, text) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function backup() {
  if (!state.isAdmin) return;
  try {
    const [entries, locations] = await Promise.all([
      fetchAll("entries", "*", ["date", "start_time", "id"]),
      fetchAll("locations", "*", ["name"])
    ]);
    const payload = { app: "work-hours", version: 1, exported_at: new Date().toISOString(), entries, locations };
    downloadText("hours-backup.json", JSON.stringify(payload, null, 2));
    toast(`Kopija shranjena (${entries.length} vnosov, ${locations.length} lokacij).`);
  } catch (err) {
    toast("Napaka pri izvozu: " + errMsg(err), true);
  }
}

function cleanEntryRow(r) {
  if (!r || typeof r.id !== "string" || typeof r.date !== "string" || typeof r.start_time !== "string" ||
      typeof r.end_time !== "string" || !r.location) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !/^\d{2}:\d{2}/.test(r.start_time) || !/^\d{2}:\d{2}/.test(r.end_time)) return null;
  const o = {
    id: r.id, date: r.date,
    start_time: r.start_time.slice(0, 5), end_time: r.end_time.slice(0, 5),
    location: String(r.location), description: r.description || "",
    rate: num(r.rate), night_rate: num(r.night_rate),
    hours: num(r.hours) || 0, night_hours: num(r.night_hours) || 0,
    done: !!r.done
  };
  if (r.created_at) o.created_at = r.created_at;
  return o;
}
function cleanLocRow(r) {
  if (!r || typeof r.name !== "string" || !r.name.trim()) return null;
  const o = { name: r.name, rate: num(r.rate), night_rate: num(r.night_rate), net: !!r.net };
  if (r.color) o.color = parseHexColor(r.color) || null;
  if (r.created_at) o.created_at = r.created_at;
  return o;
}

async function restoreFromFile(file) {
  if (!state.isAdmin || !file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (e) {
    toast("Datoteka ni veljaven JSON.", true);
    return;
  }
  const rawEntries = Array.isArray(data && data.entries) ? data.entries : [];
  const rawLocs = Array.isArray(data && data.locations) ? data.locations : [];
  const entries = rawEntries.map(cleanEntryRow);
  const locs = rawLocs.map(cleanLocRow);
  const bad = entries.filter((x) => !x).length + locs.filter((x) => !x).length;
  if (bad > 0) {
    toast(`Obnova prekinjena: ${bad} zapisov je neveljavnih.`, true);
    return;
  }
  if (!entries.length && !locs.length) {
    toast("Kopija je prazna.", true);
    return;
  }
  const ok = await confirmBox({
    title: "Obnovi iz kopije",
    message: `Obnovim iz kopije?\nLokacij: ${locs.length}\nVnosov: ${entries.length}\nZapisi z istim imenom/id bodo prepisani. Nič se ne izbriše.`
  });
  if (!ok) return;
  try {
    if (locs.length) await dbWrite(db.from("locations").upsert(locs, { onConflict: "name" }));
    for (let i = 0; i < entries.length; i += 200) {
      await dbWrite(db.from("entries").upsert(entries.slice(i, i + 200), { onConflict: "id" }));
    }
    toast("Obnova končana.");
    await loadData();
  } catch (err) {
    toast("Napaka pri obnovi: " + errMsg(err), true);
  }
}

/* ---------- Event wiring ---------- */
function shiftPeriod(dir) {
  const c = state.cursor;
  if (state.mode === "month") state.cursor = new Date(c.getFullYear(), c.getMonth() + dir, 1);
  else state.cursor = new Date(c.getFullYear(), c.getMonth(), c.getDate() + 7 * dir);
  state.selectedDay = null;
  renderCalendarArea();
}
function setMode(mode) {
  if (state.mode === mode) return;
  const now = new Date();
  if (mode === "week") {
    const c = state.cursor;
    state.cursor = (c.getFullYear() === now.getFullYear() && c.getMonth() === now.getMonth()) ? now : new Date(c.getFullYear(), c.getMonth(), 1);
  } else {
    // Use Thursday of the shown week to decide the month
    const mon = mondayOf(state.cursor);
    state.cursor = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 3);
  }
  state.mode = mode;
  state.selectedDay = null;
  renderCalendarArea();
}

function bindEvents() {
  $("calPrev").addEventListener("click", () => shiftPeriod(-1));
  $("calNext").addEventListener("click", () => shiftPeriod(1));
  $("modeWeek").addEventListener("click", () => setMode("week"));
  $("modeMonth").addEventListener("click", () => setMode("month"));
  $("locFilter").addEventListener("change", (e) => { state.filter = e.target.value; renderAll(); });
  $("btnRefresh").addEventListener("click", async () => {
    const b = $("btnRefresh");
    b.disabled = true;
    await loadData();
    b.disabled = false;
  });
  $("sortUpcoming").addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    state.sortUpcoming = state.sortUpcoming === "asc" ? "desc" : "asc";
    renderTable("upcoming");
  });
  $("sortDone").addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    state.sortDone = state.sortDone === "asc" ? "desc" : "asc";
    renderTable("done");
  });
  $("bannerBtn").addEventListener("click", () => {
    $("sectionDone").open = true;
    $("sectionDone").scrollIntoView({ behavior: "smooth" });
  });

  // Pay
  $("netToggleBtn").addEventListener("click", () => {
    state.pay = state.pay === "net" ? "gross" : "net";
    lsSet(LS_PAY, state.pay);
    renderAll();
  });

  // Auth
  $("btnLogin").addEventListener("click", () => {
    if (!$("loginEmail").value) $("loginEmail").value = ADMIN_EMAIL;
    showFormError("loginError", "");
    $("loginBox").showModal();
    $("loginPassword").focus();
  });
  $("loginCancel").addEventListener("click", () => $("loginBox").close());
  $("loginForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;
    showFormError("loginError", "");
    $("loginSubmit").disabled = true;
    try {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error) {
        showFormError("loginError", "Prijava ni uspela. Preveri e-naslov in geslo.");
        return;
      }
      if (!isAdminUser(data.user)) {
        await db.auth.signOut();
        showFormError("loginError", "Ta račun nima dostopa.");
        return;
      }
      $("loginPassword").value = "";
      $("loginBox").close();
      state.isAdmin = true;
      await loadData();
    } catch (err) {
      showFormError("loginError", "Napaka: " + errMsg(err));
    } finally {
      $("loginSubmit").disabled = false;
    }
  });
  $("btnLogout").addEventListener("click", async () => {
    try { await db.auth.signOut(); } catch (e) { /* ignore */ }
    location.reload();
  });

  // Backup / restore
  $("btnBackup").addEventListener("click", backup);
  $("btnRestore").addEventListener("click", () => $("restoreFile").click());
  $("restoreFile").addEventListener("change", async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    await restoreFromFile(f);
  });

  // Entry form
  $("entryForm").addEventListener("submit", submitEntry);
  $("entryCancel").addEventListener("click", resetEntryForm);
  $("fStart").addEventListener("input", updatePreview);
  $("fEnd").addEventListener("input", updatePreview);
  $("fDate").addEventListener("blur", (e) => {
    const p = parseDateInput(e.target.value);
    if (p) e.target.value = formatDateInput(p);
  });
  for (const id of ["fStart", "fEnd"]) {
    $(id).addEventListener("blur", (e) => {
      const p = parseTimeInput(e.target.value);
      if (p) e.target.value = p;
      updatePreview();
    });
  }

  // Location form
  $("locForm").addEventListener("submit", submitLocation);
  $("locCancel").addEventListener("click", resetLocForm);
  $("locColor").addEventListener("input", updateLocColorPreview);
  $("locColor").addEventListener("blur", (e) => {
    const c = parseHexColor(e.target.value);
    if (c) e.target.value = c;
    updateLocColorPreview();
  });
  for (const id of ["locType", "locRate", "locNight"]) $(id).addEventListener("input", updateLocHint);

  // Header shadow on scroll
  window.addEventListener("scroll", () => {
    $("siteHeader").classList.toggle("scrolled", window.scrollY > 4);
  }, { passive: true });
}

/* ---------- Periodic refresh of time-based status ---------- */
function tick() {
  const before = state.entries.map((e) => e._st).join("") + state.today;
  assignStatuses();
  const after = state.entries.map((e) => e._st).join("") + ymd(new Date());
  if (before !== after) renderAll();
  else updateStatus();
}

/* ---------- No text selection by multi-click (except in inputs) ---------- */
document.addEventListener("mousedown", (e) => {
  if (e.detail > 1 && !e.target.closest("input,textarea,select")) e.preventDefault();
});

/* ---------- Init ---------- */
async function init() {
  state.pay = lsGet(LS_PAY) === "net" ? "net" : "gross";
  bindEvents();
  applyAdminUI();

  try {
    const { data } = await db.auth.getSession();
    const session = data && data.session;
    state.isAdmin = !!session && isAdminUser(session.user);
  } catch (err) {
    state.isAdmin = false;
  }
  await loadData();
  setInterval(tick, 30000);
}

init();