"use strict";
const $ = id => document.getElementById(id);

const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
// Returns total and night (22:00-06:00) minutes, including shifts past midnight.
function minutes(e) {
  const start = toMin(e.startTime);
  const end = start + (toMin(e.endTime) - start + 1440) % 1440;
  const night = [[0, 360], [1320, 1800], [2760, 3240]]
    .reduce((sum, [a, b]) => sum + Math.max(0, Math.min(end, b) - Math.max(start, a)), 0);
  return { total: end - start, night };
}
function cents(e) {
  const m = minutes(e);
  return Math.round(((m.total - m.night) * (e.rate || 0) + m.night * (e.nightRate || 0)) * 100 / 60);
}
const toHours = min => Math.round(min / 0.6) / 100;
const hoursText = min => `${toHours(min).toLocaleString("sl-SI")} h`;
const moneyText = c => (c / 100).toLocaleString("sl-SI", { style: "currency", currency: "EUR" });
const dateText = iso => new Date(iso + "T00:00:00").toLocaleDateString("sl-SI",
  { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const columns = e => [["Datum", dateText(e.date), "date"], ["Začetek", e.startTime], ["Konec", e.endTime],
  ["Lokacija", e.location || "–"], ["Opis", e.description, "desc"], ["Ure", hoursText(minutes(e).total), "num"],
  ["Nočne", hoursText(minutes(e).night), "date"], ["Zaslužek", moneyText(cents(e)), "num"]];
function showTotals(list) {
  $("total").textContent = hoursText(list.reduce((s, e) => s + minutes(e).total, 0));
  $("night").textContent = hoursText(list.reduce((s, e) => s + minutes(e).night, 0));
  $("money").textContent = moneyText(list.reduce((s, e) => s + cents(e), 0));
}

function showMessage(text, isError) {
  $("message").textContent = text;
  $("message").classList.toggle("error", Boolean(isError));
  $("message").hidden = false;
}

async function load() {
  try {
    const response = await fetch("hours.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const entries = await response.json();
    const valid = Array.isArray(entries) && entries.every(e =>
      e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
      /^\d{2}:\d{2}$/.test(e.startTime) && /^\d{2}:\d{2}$/.test(e.endTime));
    if (!valid) throw new Error("Unexpected data format");
    if (!entries.length) return showMessage("Vnosov še ni.");

    entries.sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime));
    for (const e of entries) {
      const row = $("rows").insertRow();
      columns(e).forEach(([label, value, cls]) => {
        const cell = row.insertCell();
        cell.dataset.label = label;
        cell.textContent = value;
        if (cls) cell.className = cls;
      });
    }
    showTotals(entries);
    $("message").hidden = true;
    $("content").hidden = false;
  } catch (error) {
    console.error(error);
    showMessage("Delovnih ur ni bilo mogoče naložiti. Preverite, da je datoteka hours.json poleg te strani in veljavna, nato osvežite stran.", true);
  }
}

load();
