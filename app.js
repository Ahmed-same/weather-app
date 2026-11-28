// Weather Now — live weather from the free Open-Meteo API (no key needed).
"use strict";

const GEO = "https://geocoding-api.open-meteo.com/v1/search";
const WX  = "https://api.open-meteo.com/v1/forecast";

const searchForm = document.getElementById("searchForm");
const searchInput = document.getElementById("searchInput");
const chipsEl = document.getElementById("cityChips");
const statusLine = document.getElementById("statusLine");
const cards = { current: document.getElementById("currentCard"),
                hourly: document.getElementById("hourlyCard"),
                daily: document.getElementById("dailyCard") };

let unit = localStorage.getItem("wn-unit") || "c";
let saved = JSON.parse(localStorage.getItem("wn-cities") || "null") || [
  { name: "Cairo", country: "Egypt", lat: 30.0444, lon: 31.2357 },
  { name: "Alexandria", country: "Egypt", lat: 31.2001, lon: 29.9187 },
  { name: "Riyadh", country: "Saudi Arabia", lat: 24.7136, lon: 46.6753 },
  { name: "London", country: "United Kingdom", lat: 51.5072, lon: -0.1276 }
];
let current = null;   // { name, country, lat, lon }
let lastData = null;  // last API payload (for re-render on unit toggle)

/* WMO weather codes -> label + icon kind */
const WMO = [
  [[0],            "Clear sky",        "sun"],
  [[1],            "Mostly clear",     "sun"],
  [[2],            "Partly cloudy",    "suncloud"],
  [[3],            "Overcast",         "cloud"],
  [[45, 48],       "Foggy",            "cloud"],
  [[51, 53, 55],   "Drizzle",          "rain"],
  [[56, 57],       "Freezing drizzle", "rain"],
  [[61, 63, 65],   "Rain",             "rain"],
  [[66, 67],       "Freezing rain",    "rain"],
  [[71, 73, 75, 77], "Snow",           "snow"],
  [[80, 81, 82],   "Rain showers",     "rain"],
  [[85, 86],       "Snow showers",     "snow"],
  [[95],           "Thunderstorm",     "storm"],
  [[96, 99],       "Storm with hail",  "storm"],
];
function wmo(code) {
  for (const [codes, label, icon] of WMO) if (codes.includes(code)) return { label, icon };
  return { label: "Unknown", icon: "cloud" };
}

function iconHTML(kind, small, isDay) {
  const cls = small ? "wicon small" : "wicon";
  const orb = isDay ? '<div class="sun"></div>' : '<div class="moon"></div>';
  if (kind === "sun")      return `<div class="${cls}">${orb}</div>`;
  if (kind === "suncloud") return `<div class="${cls}">${orb}<div class="cloud c1"></div></div>`;
  if (kind === "cloud")    return `<div class="${cls}"><div class="cloud c1" style="left:14%"></div></div>`;
  if (kind === "rain")     return `<div class="${cls}"><div class="cloud c1"></div><div class="rain"><i></i><i></i><i></i></div></div>`;
  if (kind === "snow")     return `<div class="${cls}"><div class="cloud c1"></div><div class="flake"><i></i><i></i><i></i></div></div>`;
  if (kind === "storm")    return `<div class="${cls}"><div class="cloud c1"></div><div class="bolt"></div></div>`;
  return `<div class="${cls}"><div class="cloud c1"></div></div>`;
}

/* units */
const toTemp = c => unit === "c" ? Math.round(c) + "°" : Math.round(c * 9/5 + 32) + "°";
const toWind = k => unit === "c" ? Math.round(k) + " km/h" : Math.round(k * 0.621371) + " mph";

function setStatus(msg, isErr) {
  statusLine.textContent = msg || "";
  statusLine.classList.toggle("err", !!isErr);
}

/* ---------- API ---------- */
async function geocode(name) {
  const url = GEO + "?name=" + encodeURIComponent(name) + "&count=5&language=en&format=json";
  const r = await fetch(url);
  if (!r.ok) throw new Error("geocode failed");
  const d = await r.json();
  return d.results || [];
}
async function fetchWeather(lat, lon) {
  const p = new URLSearchParams({
    latitude: lat, longitude: lon,
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m",
    hourly: "temperature_2m,weather_code,precipitation_probability",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset",
    timezone: "auto", forecast_days: "7"
  });
  const r = await fetch(WX + "?" + p);
  if (!r.ok) throw new Error("forecast failed");
  return r.json();
}

/* ---------- render ---------- */
function skyKind(icon, isDay) {
  if (icon === "rain") return "rain";
  if (icon === "storm") return "storm";
  if (icon === "snow") return "snow";
  if (icon === "cloud" || icon === "suncloud") return "cloudy";
  return isDay ? "day-clear" : "night-clear";
}

function renderCurrent() {
  const c = lastData.current;
  const w = wmo(c.weather_code);
  const isDay = c.is_day === 1;
  document.body.dataset.sky = skyKind(w.icon, isDay);
  document.getElementById("cityName").textContent = current.name;
  document.getElementById("countryName").textContent = current.country || "";
  document.getElementById("condText").textContent = w.label +
    " · feels like " + toTemp(c.apparent_temperature);
  document.getElementById("curTemp").textContent = toTemp(c.temperature_2m);
  document.getElementById("curIcon").innerHTML = iconHTML(w.icon, false, isDay);
  const d = lastData.daily;
  const items = [
    ["Humidity", c.relative_humidity_2m + "%"],
    ["Wind", toWind(c.wind_speed_10m) + " " + windArrow(c.wind_direction_10m)],
    ["Precipitation", c.precipitation + " mm"],
    ["High / Low", toTemp(d.temperature_2m_max[0]) + " / " + toTemp(d.temperature_2m_min[0])],
    ["Sunrise", fmtTime(d.sunrise[0])],
    ["Sunset", fmtTime(d.sunset[0])],
  ];
  document.getElementById("details").innerHTML = items.map(([k, v]) =>
    `<div class="detail"><span>${k}</span><strong>${v}</strong></div>`).join("");
}
function windArrow(deg) {
  const dirs = ["N","NE","E","SE","S","SW","W","NW"];
  return dirs[Math.round(deg / 45) % 8];
}
function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function renderHourly() {
  const now = new Date(lastData.current.time);
  const h = lastData.hourly;
  let start = h.time.findIndex(t => new Date(t) >= now);
  if (start < 0) start = 0;
  let html = "";
  for (let i = start; i < Math.min(start + 24, h.time.length); i++) {
    const w = wmo(h.weather_code[i]);
    const hr = new Date(h.time[i]);
    const isDay = hr.getHours() >= 6 && hr.getHours() < 18;
    const pp = h.precipitation_probability[i];
    html += `<div class="hour">
      <p class="h">${i === start ? "Now" : hr.toLocaleTimeString("en-US", { hour: "numeric" })}</p>
      ${iconHTML(w.icon, true, isDay)}
      <p class="t">${toTemp(h.temperature_2m[i])}</p>
      <p class="p">${pp ? pp + "%" : ""}</p>
    </div>`;
  }
  document.getElementById("hourStrip").innerHTML = html;
}

function renderDaily() {
  const d = lastData.daily;
  const weekMin = Math.min(...d.temperature_2m_min);
  const weekMax = Math.max(...d.temperature_2m_max);
  document.getElementById("dayList").innerHTML = d.time.map((t, i) => {
    const w = wmo(d.weather_code[i]);
    const day = i === 0 ? "Today" : new Date(t + "T12:00").toLocaleDateString("en-US", { weekday: "short" });
    const lo = d.temperature_2m_min[i], hi = d.temperature_2m_max[i];
    const left = ((lo - weekMin) / (weekMax - weekMin || 1)) * 100;
    const width = ((hi - lo) / (weekMax - weekMin || 1)) * 100;
    const pp = d.precipitation_probability_max[i];
    return `<div class="day">
      <span class="d">${day}</span>
      ${iconHTML(w.icon, true, true)}
      <div class="range">
        <span>${toTemp(lo)}</span>
        <div class="bar"><i style="left:${left}%;width:${Math.max(width, 6)}%"></i></div>
        ${pp ? `<span class="pp">${pp}% rain</span>` : ""}
      </div>
      <span class="mm">${toTemp(hi)} <span>/ ${toTemp(lo)}</span></span>
    </div>`;
  }).join("");
}

function renderChips() {
  chipsEl.innerHTML = saved.map((c, i) => {
    const on = current && current.name === c.name && current.lat === c.lat;
    return `<button type="button" class="${on ? "on" : ""}" data-city="${i}">
      ${c.name}<span class="x" data-del="${i}" title="Remove">×</span>
    </button>`;
  }).join("");
}

function renderAll() {
  renderCurrent(); renderHourly(); renderDaily(); renderChips();
  Object.values(cards).forEach(el => el.hidden = false);
}

/* ---------- actions ---------- */
async function showCity(city) {
  current = city;
  setStatus("Loading " + city.name + "…");
  renderChips();
  try {
    lastData = await fetchWeather(city.lat, city.lon);
    renderAll();
    setStatus("");
  } catch (e) {
    setStatus("Could not load the weather right now. Check your connection and try again.", true);
  }
}

async function onSearch(e) {
  e.preventDefault();
  const q = searchInput.value.trim();
  if (!q) return;
  setStatus("Searching for “" + q + "”…");
  try {
    const results = await geocode(q);
    if (!results.length) { setStatus("No city found for “" + q + "”. Try another spelling.", true); return; }
    const r = results[0];
    const city = { name: r.name, country: r.country || "", lat: r.latitude, lon: r.longitude };
    if (!saved.some(c => c.name === city.name && c.country === city.country)) {
      saved.unshift(city);
      saved = saved.slice(0, 8);
      localStorage.setItem("wn-cities", JSON.stringify(saved));
    }
    await showCity(city);
    searchInput.value = "";
  } catch (e) {
    setStatus("Search failed. Check your connection and try again.", true);
  }
}

searchForm.addEventListener("submit", onSearch);
chipsEl.addEventListener("click", e => {
  const del = e.target.closest("[data-del]");
  if (del) {
    e.stopPropagation();
    saved.splice(+del.dataset.del, 1);
    localStorage.setItem("wn-cities", JSON.stringify(saved));
    renderChips();
    return;
  }
  const b = e.target.closest("[data-city]");
  if (b) showCity(saved[+b.dataset.city]);
});
function setUnit(u) {
  unit = u;
  localStorage.setItem("wn-unit", u);
  document.getElementById("btnC").classList.toggle("active", u === "c");
  document.getElementById("btnF").classList.toggle("active", u === "f");
  if (lastData) renderAll();
}
document.getElementById("btnC").addEventListener("click", () => setUnit("c"));
document.getElementById("btnF").addEventListener("click", () => setUnit("f"));

/* ---------- init ---------- */
setUnit(unit);
renderChips();
showCity(saved[0]);
