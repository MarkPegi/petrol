"use strict";
const $ = id => document.getElementById(id);
const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const duration = e => (toMin(e.endTime) - toMin(e.startTime) + 1440) % 1440;
const hoursText = min => `${(Math.round(min / 0.6) / 100).toLocaleString("sl-SI")} h`;
const dateText = iso => new Date(iso + "T00:00:00").toLocaleDateString("sl-SI",
  { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const isDone = e => typeof e.done === "boolean" ? e.done
  : new Date(`${e.date}T${e.startTime}`).getTime() + duration(e) * 60000 <= Date.now();

// One row per day and location.
function fill(body, list, cls) {
  const days = new Map();
  for (const e of list) {
    const key = JSON.stringify([e.date, e.location || "–"]);
    days.set(key, (days.get(key) || 0) + duration(e));
  }
  for (const [key, min] of days) {
    const [date, location] = JSON.parse(key);
    const row = $(body).insertRow();
    row.className = cls;
    [["Datum", dateText(date)], ["Lokacija", location], ["Ure", hoursText(min)]].forEach(([label, value]) => {
      const cell = row.insertCell();
      cell.dataset.label = label;
      cell.textContent = value;
    });
  }
  if (!list.length) $(body).insertRow().insertCell().textContent = "Ni vnosov.";
  return hoursText(list.reduce((sum, e) => sum + duration(e), 0));
}

async function load() {
  try {
    const response = await fetch("hours.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const all = (await response.json()).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
    $("upcomingTotal").textContent = fill("upcoming", all.filter(e => !isDone(e)), "planned");
    $("total").textContent = fill("rows", all.filter(isDone).reverse(), "done");
    $("message").hidden = true;
    $("content").hidden = false;
  } catch (error) {
    console.error(error);
    $("message").textContent = "Ur ni bilo mogoče naložiti.";
    $("message").classList.add("error");
  }
}
load();
