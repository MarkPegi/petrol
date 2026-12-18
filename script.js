"use strict";
const $ = id => document.getElementById(id);
const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const duration = e => (toMin(e.endTime) - toMin(e.startTime) + 1440) % 1440;
const hoursText = min => `${(Math.round(min / 0.6) / 100).toLocaleString("sl-SI")} h`;
const dateText = iso => new Date(iso + "T00:00:00").toLocaleDateString("sl-SI",
  { weekday: "short", day: "numeric", month: "numeric", year: "numeric" });
function daysLeft(iso) {
  const days = Math.round((new Date(iso + "T00:00:00") - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (days < 0) return "";
  if (days === 0) return "\ndanes";
  const word = days % 100 === 1 ? "dan" : days % 100 === 2 ? "dneva" : "dni";
  return `\nše ${days} ${word}`;
}
const isDone = e => typeof e.done === "boolean" ? e.done
  : new Date(`${e.date}T${e.startTime}`).getTime() + duration(e) * 60000 <= Date.now();

function fill(body, list, cls) {
  for (const e of list) {
    const row = $(body).insertRow();
    row.className = cls;
    [["Datum", dateText(e.date) + (cls === "planned" ? daysLeft(e.date) : ""), "date"],
     ["Začetek", e.startTime], ["Konec", e.endTime],
     ["Lokacija", e.location || "–"], ["Opis", e.description, "desc"],
     ["Ure", hoursText(duration(e)), "num"]]
      .forEach(([label, value, type]) => {
        const cell = row.insertCell();
        cell.dataset.label = label;
        cell.textContent = type === "desc" ? (value ? "●" : "") : value;
        if (type) cell.className = type;
      });
    if (e.description) addDescription(row, e.description);
  }
  if (!list.length) $(body).insertRow().insertCell().textContent = "Ni vnosov.";
  return hoursText(list.reduce((sum, e) => sum + duration(e), 0));
}

function addDescription(row, text) {
  row.classList.add("has-desc");
  row.tabIndex = 0;
  const toggle = () => {
    const next = row.nextElementSibling;
    if (next && next.classList.contains("detail")) return next.remove();
    const detail = document.createElement("tr");
    detail.className = "detail";
    const cell = detail.insertCell();
    cell.colSpan = row.cells.length;
    cell.textContent = text;
    row.after(detail);
  };
  row.addEventListener("click", toggle);
  row.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.target === row) toggle();
  });
}

function show(data) {
  const all = data.slice().sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  $("upcoming").replaceChildren();
  $("rows").replaceChildren();
  $("upcomingTotal").textContent = fill("upcoming", all.filter(e => !isDone(e)), "planned");
  $("total").textContent = fill("rows", all.filter(isDone).reverse(), "done");
  $("message").hidden = true;
  $("content").hidden = false;
}

function fail(text) {
  $("message").textContent = text;
  $("message").classList.add("error");
  $("message").hidden = false;
}

async function load() {
  try {
    const response = await fetch("hours.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    show(await response.json());
  } catch (error) {
    console.error(error);
    fail("Ur ni bilo mogoče naložiti.");
  }
}

document.addEventListener("mousedown", event => {
  if (event.detail > 1 && !event.target.closest("input, textarea, select, [contenteditable]")) {
    event.preventDefault();
  }
});

load();