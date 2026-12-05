/* ------------------------------------------------------------------
   RIVER ARCHIVE SETTINGS

   DATA_URL: the recordings list. Download the spreadsheet's Recordings
   tab as CSV, name it "river archive recordings.csv" and put it in this
   folder (or paste a Google Sheets "Publish to web" CSV link here).

   AUDIO_BASE + the "Audio file name" column + AUDIO_EXT is where each
   recording is played from. With the MP3s in a folder called "audio"
   inside this folder, leave these as they are.
   ------------------------------------------------------------------ */
const RIVER = {
  DATA_URL: "river archive recordings.csv",
  AUDIO_BASE: "audio/",
  AUDIO_EXT: ".mp3"
};

(function () {
  const $ = (id) => document.getElementById(id);
  const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

  let recs = [];
  let query = "", matcher = null, mic = "", order = "title";
  let current = -1;
  const player = new Audio();
  player.preload = "metadata";

  // ---------- data ----------
  function parseCSV(text) {
    const rows = []; let row = []; let f = ""; let q = false;
    text = text.replace(/^﻿/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
      else f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim() !== ""));
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  const known = (s) => s && !/^unknown$/i.test(s.trim());

  function toRecs(rows) {
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = (re) => head.findIndex(h => re.test(h));
    const C = { title: col(/^title/), who: col(/recorded|author/), date: col(/^date/), time: col(/^time/), lat: col(/^lat/), lon: col(/^lon/),
                water: col(/water|river/), mic: col(/micro/), desc: col(/descr/), kw: col(/keyword/), file: col(/audio file/) };
    const get = (r, k) => (C[k] >= 0 ? (r[C[k]] || "") : "").trim();
    return rows.slice(1).map((r, i) => {
      const file = get(r, "file").replace(/\.(mp3|wav|m4a|aif+|flac|ogg)$/i, "");
      const date = get(r, "date").slice(0, 10);
      return {
        i, title: get(r, "title"), who: get(r, "who"), date, time: get(r, "time"),
        lat: get(r, "lat"), lon: get(r, "lon"), water: get(r, "water"), mic: get(r, "mic"), desc: get(r, "desc"), kw: get(r, "kw"),
        file, id: "",
        src: file ? RIVER.AUDIO_BASE + encodeURIComponent(file) + RIVER.AUDIO_EXT : "",
        state: file ? "unknown" : "missing", duration: null
      };
    }).filter(x => x.who || x.title || x.desc).map((x, k, all) => {
      // Link addresses come from the title (never the file name, which holds the recordist's name)
      const base = "rec-" + ((x.title || "untitled").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "untitled");
      let id = base, n = 2; while (all.slice(0, k).some(y => y.id === id)) id = base + "-" + n++;
      x.id = id; return x;
    });
  }

  function sortKey(t) { return (t || "").replace(/^(the|a|an)\s+/i, ""); }
  function letterOf(t) {
    if (!t) return "Untitled";
    const c = sortKey(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^[^A-Za-z0-9]+/, "").charAt(0).toUpperCase();
    return /[A-Z]/.test(c) ? c : "#";
  }
  function niceDate(iso, withYear = true) {
    const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso;
    return MONTHS[+m[2] - 1] + " " + (+m[3]) + (withYear ? ", " + m[1] : "");
  }
  function clock(s) { if (!isFinite(s)) return "–:––"; s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }

  // ---------- load ----------
  fetch(RIVER.DATA_URL, { cache: "no-store" })
    .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
    .then(t => { recs = toRecs(parseCSV(t)); setup(); })
    .catch(err => {
      $("list").innerHTML = '<div class="message"><h3>The recordings didn’t load.</h3><p>The page couldn’t read the list at <i>' + esc(RIVER.DATA_URL) + "</i>. Check that the file is in the river-archive folder with that exact name.</p></div>";
      console.error(err);
    });

  function setup() {
    buildSpots();
    const mics = [...new Set(recs.map(r => r.mic).filter(known))].sort(collator.compare);
    $("mics").innerHTML = ['<button type="button" data-mic="" aria-pressed="true">All</button>']
      .concat(mics.map(m => '<button type="button" data-mic="' + esc(m) + '" aria-pressed="false">' + esc(m) + "</button>")).join("");
    $("mics").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; mic = b.dataset.mic; render(); });
    $("q").addEventListener("input", e => { query = e.target.value.trim().toLowerCase(); render(); });
    // Each body of water in the spreadsheet becomes a choice in the menu
    const waters = [...new Set(recs.map(r => r.water).filter(known))].sort(collator.compare);
    waters.forEach(w => { const o = document.createElement("option"); o.value = "water:" + w; o.textContent = w; $("order").appendChild(o); });
    $("order").addEventListener("change", e => { order = e.target.value; render(); });

    const years = [...new Set(recs.map(r => r.date.slice(0, 4)).filter(Boolean))].sort();
    $("colophon-text").textContent = "River Archive, Radical Sonics. Field recordings of the Hoosic River Watershed" +
      (years.length ? ", " + (years.length > 1 ? years[0] + "–" + years[years.length - 1] : years[0]) : "") + ". Free to use under CC0.";

    render();
    renderMap();
    renderCredits();
    let resizeTimer = null;
    window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(renderMap, 150); });
    const h = location.hash.slice(1);
    if (h.startsWith("rec-")) { const el = document.getElementById(h); if (el) { el.classList.add("is-target"); el.scrollIntoView({ block: "center" }); } }
    if (/^spot-\d+$/.test(h)) goSpot(+h.slice(5), false);
  }

  // ---------- credits ----------
  // Everyone in the "Recorded by" column, grouped by semester (Fall: Sep–Dec, Spring: Jan–May, Summer: Jun–Aug)
  function semesterOf(iso) {
    const m = (iso || "").match(/^(\d{4})-(\d{2})/); if (!m) return null;
    const mo = +m[2], name = mo >= 9 ? "Fall" : mo <= 5 ? "Spring" : "Summer";
    return { label: name + " " + m[1], key: m[1] + "-" + (mo >= 9 ? 3 : mo <= 5 ? 1 : 2) };
  }
  const surname = n => n.trim().split(/\s+/).slice(1).join(" ") || n;
  function renderCredits() {
    const terms = new Map();
    recs.forEach(r => {
      const names = r.who.split(/\s*(?:,|&|\band\b)\s*/).map(n => n.trim()).filter(known);
      if (!names.length) return;
      const t = semesterOf(r.date) || { label: "Undated", key: "0" };
      if (!terms.has(t.key)) terms.set(t.key, { label: t.label, names: new Set() });
      names.forEach(n => terms.get(t.key).names.add(n));
    });
    if (!terms.size) return;
    $("credits-list").innerHTML = [...terms.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([, t]) =>
      '<div class="term"><h3>' + esc(t.label) + '</h3><ul>' +
      [...t.names].sort((a, b) => collator.compare(surname(a), surname(b)) || collator.compare(a, b)).map(n => "<li>" + esc(n) + "</li>").join("") +
      "</ul></div>").join("");
    $("credits").hidden = false;
  }

  // ---------- map ----------
  // RIVER_MAP (river-map.js) holds the drawn base map: rivers, roads and labels from OpenStreetMap.
  // Recordings are placed on it from their Latitude and Longitude. Recordings made within 40 metres
  // of each other share one numbered spot, and spots are numbered upstream to downstream.
  const MAP = window.RIVER_MAP || null;
  const RIVER_ORDER = ["Green River", "Hoosic River"]; // the Green River flows into the Hoosic
  let spots = [], offMap = [];
  function coord(s) {
    s = (s || "").trim(); if (!s) return NaN;
    if (/°/.test(s)) {
      const m = s.match(/(\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′]\s*)?(?:(\d+(?:\.\d+)?)\s*["″]\s*)?([NSEW])?/i);
      if (!m) return NaN;
      const v = +m[1] + (+m[2] || 0) / 60 + (+m[3] || 0) / 3600;
      return /[SW]/i.test(m[4] || "") ? -v : v;
    }
    return parseFloat(s);
  }
  function lonLat(r) {
    let lat = r.lat, lon = r.lon;
    // Both values typed into the Latitude cell, e.g. 42°43'31.0"N 73°12'12.3"W
    if (!lon && /°.*[NS].*°/i.test(lat)) { const i = lat.search(/[NS]/i) + 1; lon = lat.slice(i); lat = lat.slice(0, i); }
    return [coord(lon), coord(lat)];
  }
  const mPerUnit = () => 111132 / MAP.mlat;
  function project(lon, lat) { return [(lon - MAP.lon0) * MAP.mlon, (MAP.lat1 - lat) * MAP.mlat]; }
  function nearest(line, p) {
    let best = { d: Infinity, along: 0 }, run = 0;
    for (let k = 1; k < line.length; k++) {
      const [ax, ay] = line[k - 1], [bx, by] = line[k], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2));
      const d = Math.hypot(ax + t * dx - p[0], ay + t * dy - p[1]);
      if (d < best.d) best = { d, along: run + t * Math.sqrt(L2) };
      run += Math.sqrt(L2);
    }
    return best;
  }
  function buildSpots() {
    if (!MAP) return;
    const mpu = mPerUnit();
    recs.forEach(r => {
      r.spot = null;
      const [lon, lat] = lonLat(r);
      if (!isFinite(lon) || !isFinite(lat)) { offMap.push(r); return; }
      const p = project(lon, lat);
      if (p[0] < 0 || p[1] < 0 || p[0] > MAP.w || p[1] > MAP.h) { offMap.push(r); return; }
      let s = spots.find(s => Math.hypot(s.x - p[0], s.y - p[1]) * mpu <= 40);
      if (!s) { s = { x: p[0], y: p[1], recs: [] }; spots.push(s); }
      s.recs.push(r); r.spot = s;
    });
    spots.forEach(s => {
      s.river = ""; s.along = 0; let bestRiver = Infinity;
      Object.entries(MAP.rivers).forEach(([name, line]) => {
        const n = nearest(line, [s.x, s.y]);
        if (n.d * mpu < 200 && n.d < bestRiver) { bestRiver = n.d; s.river = name; s.along = n.along; }
      });
      s.road = ""; let bestRoad = Infinity;
      Object.entries(MAP.roads).forEach(([name, segs]) => segs.forEach(line => {
        const n = nearest(line, [s.x, s.y]);
        if (n.d * mpu < 150 && n.d < bestRoad) { bestRoad = n.d; s.road = name; }
      }));
      s.place = s.river ? s.river + (s.road ? ", near " + s.road : "") : (s.road ? "Near " + s.road : "Away from the rivers");
    });
    const rank = s => { const i = RIVER_ORDER.indexOf(s.river); return i < 0 ? RIVER_ORDER.length : i; };
    spots.sort((a, b) => rank(a) - rank(b) || (a.river ? a.along - b.along : a.y - b.y));
    spots.forEach((s, k) => { s.n = k + 1; });
    // Recordings with no "Body of water" in the spreadsheet take the river they were recorded beside
    recs.forEach(r => { if (!known(r.water) && r.spot && r.spot.river) r.water = r.spot.river; });
  }

  // Draws one map: the base drawing, labels, scale bar and numbered spots, framed on `view`
  function drawMap(svg, view, shown, box) {
    const [x0, y0, vw, vh] = view, x1 = x0 + vw, y1 = y0 + vh;
    svg.setAttribute("viewBox", view.map(v => v.toFixed(1)).join(" "));
    const px = vw / Math.max(160, svg.getBoundingClientRect().width || 500); // map units per screen pixel
    const f = v => (v * px).toFixed(2);
    // Labels: skip any too near the edge, inside the close-up box, or crowding a label already placed
    const placed = [];
    const labels = (MAP.labels || []).filter(([t, cls, x, y]) => {
      const half = t.length * (cls === "m-label" ? 4.6 : 3.4) * px, edge = 12 * px;
      if (x - half < x0 + edge || x + half > x1 - edge || y < y0 + 30 * px || y > y1 - 36 * px) return false;
      if (box && x > box[0] - 10 * px && x < box[0] + box[2] + 10 * px && y > box[1] - 20 * px && y < box[1] + box[3] + 20 * px) return false;
      if (placed.some(p => p.t === t && Math.hypot(p.x - x, p.y - y) < 260 * px)) return false;
      if (placed.some(p => Math.hypot(p.x - x, p.y - y) < 70 * px)) return false;
      placed.push({ t, x, y }); return true;
    }).map(([t, cls, x, y, ang, nx, ny]) => {
      const off = cls === "m-label" ? 14 : 0, lx = x + nx * off * px, ly = y + ny * off * px;
      return '<text class="' + cls + '" x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" dy="' + f(cls === "m-label" ? 6 : 4.5) + '" font-size="' + f(cls === "m-label" ? 16 : 12) + '" text-anchor="middle" transform="rotate(' + ang + " " + lx.toFixed(1) + " " + ly.toFixed(1) + ')">' + esc(t) + "</text>";
    }).join("");
    // Spread markers that would overlap, keeping a thin line back to the true spot
    const R = 12 * px, D = 2 * R + 3 * px, pos = shown.map(s => ({ x: s.x, y: s.y }));
    for (let it = 0; it < 300; it++) {
      for (let a = 0; a < pos.length; a++) for (let b = a + 1; b < pos.length; b++) {
        let dx = pos[b].x - pos[a].x, dy = pos[b].y - pos[a].y, d = Math.hypot(dx, dy);
        if (d >= D) continue;
        if (d < 1e-6) { dx = Math.cos(a + b); dy = Math.sin(a + b); d = 1; }
        const push = (D - d) / 2, ux = dx / d, uy = dy / d;
        pos[a].x -= ux * push; pos[a].y -= uy * push; pos[b].x += ux * push; pos[b].y += uy * push;
      }
      pos.forEach((p, k) => { p.x += (shown[k].x - p.x) * 0.02; p.y += (shown[k].y - p.y) * 0.02; });
    }
    const markers = shown.map((s, k) => {
      const p = pos[k], moved = Math.hypot(p.x - s.x, p.y - s.y) > R * 0.6;
      return '<g class="spot" data-spot="' + s.n + '">' +
        (moved ? '<line class="leader" x1="' + s.x.toFixed(1) + '" y1="' + s.y.toFixed(1) + '" x2="' + p.x.toFixed(1) + '" y2="' + p.y.toFixed(1) + '"/>' +
          '<circle class="true-pt" cx="' + s.x.toFixed(1) + '" cy="' + s.y.toFixed(1) + '" r="' + f(2.6) + '"/>' : "") +
        '<circle class="pin" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + R.toFixed(2) + '"/>' +
        '<text x="' + p.x.toFixed(1) + '" y="' + p.y.toFixed(1) + '" dy="' + f(4.6) + '" font-size="' + f(13) + '">' + s.n + "</text></g>";
    }).join("");
    const boxMark = box ? '<rect class="m-box" x="' + box[0].toFixed(1) + '" y="' + box[1].toFixed(1) + '" width="' + box[2].toFixed(1) + '" height="' + box[3].toFixed(1) + '"/>' +
      '<text class="m-boxlabel" x="' + (box[0] + box[2] / 2).toFixed(1) + '" y="' + box[1].toFixed(1) + '" dy="' + f(-6) + '" font-size="' + f(12) + '" text-anchor="middle">Close-up</text>' : "";
    // Scale bar and north arrow
    const metres = vw * mPerUnit() > 1400 ? 500 : vw * mPerUnit() > 600 ? 200 : 100;
    const bar = metres / mPerUnit(), bx = x0 + 14 * px, by = y1 - 16 * px;
    const furniture = '<g class="m-furniture">' +
      '<path class="bar" d="M' + bx.toFixed(1) + " " + by.toFixed(1) + " h" + bar.toFixed(1) + '"/>' +
      '<text x="' + (bx + bar + 6 * px).toFixed(1) + '" y="' + by.toFixed(1) + '" dy="' + f(4) + '" font-size="' + f(12) + '">' + metres + " m</text>" +
      '<path class="arrow" d="M' + (x1 - 16 * px).toFixed(1) + " " + (y0 + 10 * px).toFixed(1) + " l" + f(-5) + " " + f(10) + " h" + f(10) + 'z"/>' +
      '<text x="' + (x1 - 16 * px).toFixed(1) + '" y="' + (y0 + 34 * px).toFixed(1) + '" font-size="' + f(13) + '" text-anchor="middle">N</text></g>';
    svg.innerHTML = '<g class="base">' + MAP.svg + "</g>" + labels + boxMark + furniture + markers;
  }
  function frame(list, padM, minM, aspect) {
    const pad = padM / mPerUnit(), min = minM / mPerUnit();
    let x0 = Math.min(...list.map(s => s.x)) - pad, x1 = Math.max(...list.map(s => s.x)) + pad;
    let y0 = Math.min(...list.map(s => s.y)) - pad, y1 = Math.max(...list.map(s => s.y)) + pad;
    const grow = (a, b, want) => { const c = (a + b) / 2; return want > b - a ? [c - want / 2, c + want / 2] : [a, b]; };
    [x0, x1] = grow(x0, x1, Math.max(min, (y1 - y0) / aspect));
    [y0, y1] = grow(y0, y1, Math.max(min, (x1 - x0) * aspect * 0.6));
    return [x0, y0, x1 - x0, y1 - y0];
  }
  function renderMap() {
    const fig = $("map-figure");
    if (!MAP || !spots.length) { fig.hidden = true; return; }
    fig.hidden = false;
    // Find the busiest place: spots within 300 m of one another
    const mpu = mPerUnit(), groups = [];
    spots.forEach(s => {
      const hits = groups.filter(g => g.some(t => Math.hypot(t.x - s.x, t.y - s.y) * mpu < 300));
      const merged = [s].concat(...hits); hits.forEach(h => groups.splice(groups.indexOf(h), 1)); groups.push(merged);
    });
    const busiest = groups.sort((a, b) => b.length - a.length)[0];
    const all = frame(spots, 220, 1100, 1.2);
    const useDetail = busiest.length >= 3 && busiest.length < spots.length;
    const detailSvg = $("map-detail");
    if (useDetail) {
      const dv = frame(busiest, 70, 380, 1);
      $("map-detail-wrap").hidden = false;
      drawMap($("map-overview"), all, spots.filter(s => !busiest.includes(s)), dv);
      drawMap(detailSvg, dv, busiest, null);
    } else {
      $("map-detail-wrap").hidden = true; detailSvg.innerHTML = "";
      drawMap($("map-overview"), all, spots, null);
    }
    const rivers = [...new Set(spots.map(s => s.river).filter(Boolean))];
    $("map-text").textContent = spots.length + (spots.length === 1 ? " spot" : " spots") +
      (rivers.length ? " along the " + (rivers.length > 1 ? rivers.slice(0, -1).map(r => r.replace(/ River$/, "")).join(", ") + " and " + rivers[rivers.length - 1].replace(/ River$/, "") + " Rivers" : rivers[0]) : "") +
      " in Williamstown, Massachusetts, numbered from upstream to downstream. Choose one to list what was recorded there." +
      (offMap.length ? " " + offMap.length + (offMap.length === 1 ? " recording isn’t" : " recordings aren’t") + " on the map because the location is missing or falls outside it." : "");
    $("spot-key").innerHTML = spots.map(s => {
      const titles = s.recs.map(r => r.title).filter(Boolean).sort((a, b) => collator.compare(sortKey(a), sortKey(b)));
      const more = s.recs.length - Math.min(2, titles.length);
      const sample = titles.slice(0, 2).join(", ") + (more > 0 ? (titles.length ? " and " : "") + more + (titles.length ? " more" : (more === 1 ? " untitled recording" : " untitled recordings")) : "");
      return '<li><a href="#spot-' + s.n + '" data-spot="' + s.n + '">' + esc(s.place) + '</a><span class="count">' + esc(sample) + "</span></li>";
    }).join("");
    markPlaying();
  }
  function markPlaying() {
    const r = recs[current], n = r && r.spot && !player.paused ? r.spot.n : 0;
    document.querySelectorAll(".river-map .spot").forEach(g => g.classList.toggle("is-playing", +g.dataset.spot === n));
  }
  function goSpot(n, smooth = true) {
    const s = spots[n - 1]; if (!s) return;
    if (mic && !s.recs.some(r => r.mic === mic)) mic = "";
    if (query) { query = ""; $("q").value = ""; }
    order = "river"; $("order").value = "river";
    render();
    const h = $("spot-" + n); if (!h) return;
    h.scrollIntoView({ behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto", block: "start" });
    h.focus({ preventScroll: true });
    history.replaceState(null, "", "#spot-" + n);
  }
  document.addEventListener("click", e => {
    const a = e.target.closest('#spot-key a, .river-map svg .spot'); if (!a) return;
    e.preventDefault(); goSpot(+a.dataset.spot);
  });

  // ---------- list ----------
  function highlight(s) {
    if (!matcher) return esc(s);
    const m = matcher.exec(s); if (!m) return esc(s);
    const i = m.index + m[1].length;
    return esc(s.slice(0, i)) + "<mark>" + esc(s.slice(i, i + query.length)) + "</mark>" + esc(s.slice(i + query.length));
  }

  const WAVE = (() => { let d = "M0 12"; for (let x = 0; x < 1100; x += 40) d += " q20 " + (x % 80 ? 6 : -6) + " 40 0"; return d; })();

  function spokenTime(t) {
    if (!isFinite(t) || t < 0) return "";
    const m = Math.floor(t / 60), sec = Math.floor(t % 60);
    return (m ? m + (m === 1 ? " minute " : " minutes ") : "") + sec + (sec === 1 ? " second" : " seconds");
  }
  function spokenPos(r) {
    const d = r.duration || (current === r.i ? player.duration : 0);
    const t = current === r.i ? player.currentTime : 0;
    if (!d || !isFinite(d)) return "Not started";
    return spokenTime(t) + " of " + spokenTime(d);
  }
  function recHTML(r, showDate) {
    const title = r.title ? highlight(r.title) : '<span class="untitled">Untitled</span>';
    const metaBits = [known(r.water) && !order.startsWith("water:") && highlight(r.water), showDate && r.date && niceDate(r.date), known(r.time) && esc(r.time), known(r.mic) && highlight(r.mic)].filter(Boolean);
    const place = r.lat && r.lon
      ? '<a href="https://www.openstreetmap.org/?mlat=' + encodeURIComponent(r.lat) + "&mlon=" + encodeURIComponent(r.lon) + "#map=17/" + encodeURIComponent(r.lat) + "/" + encodeURIComponent(r.lon) + '" aria-label="Where it was recorded: map for ' + esc(r.title || "this untitled recording") + '">Where it was recorded</a>' : "";
    const nameForLabels = r.title || "Untitled recording";
    const unavailable = r.state === "missing" || r.state === "error";
    const download = !unavailable && r.src
      ? '<a href="' + esc(r.src) + '" download="' + esc(r.file + RIVER.AUDIO_EXT) + '" aria-label="Download ' + esc(nameForLabels) + ' (MP3)">Download</a>' : "";
    return '<li class="rec' + (current === r.i && !player.paused ? " playing" : "") + '" id="' + esc(r.id) + '" data-i="' + r.i + '">' +
      '<button type="button" class="play" data-i="' + r.i + '" aria-label="' + esc((current === r.i && !player.paused ? "Pause " : "Play ") + nameForLabels) + '"' + (unavailable ? ' aria-disabled="true" aria-describedby="note-' + r.i + '"' : "") + ">" +
        (current === r.i && !player.paused ? ICON_PAUSE : ICON_PLAY) + "</button>" +
      '<div class="rec-head"><h4>' + title + '</h4><span class="clock" id="clock-' + r.i + '">' + clockText(r) + "</span></div>" +
      '<p class="meta">' + metaBits.join(", ") + "</p>" +
      '<div class="wave"><svg viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden="true">' +
        '<defs><clipPath id="cp-' + r.i + '"><rect id="cr-' + r.i + '" x="0" y="0" width="' + (progressOf(r) * 1000) + '" height="24"/></clipPath></defs>' +
        '<path class="rest flow" d="' + WAVE + '"/><g clip-path="url(#cp-' + r.i + ')"><path class="done flow" d="' + WAVE + '"/></g></svg>' +
        '<input type="range" min="0" max="1000" step="1" value="' + Math.round(progressOf(r) * 1000) + '" data-i="' + r.i + '" aria-label="Position in ' + esc(nameForLabels) + '" aria-valuetext="' + esc(spokenPos(r)) + '"' + (unavailable ? " disabled" : "") + '><span class="focus-ring"></span></div>' +
      (r.desc ? '<p class="desc">' + highlight(r.desc) + "</p>" : "") +
      ((r.kw || place || download) ? '<p class="extra">' + (r.kw ? '<span class="kw">' + highlight(r.kw) + "</span>" : "") + place + download + "</p>" : "") +
      (unavailable ? '<p class="note" id="note-' + r.i + '">' + (r.state === "missing" ? "No audio file listed yet." : "Audio not uploaded yet.") + "</p>" : "") +
      "</li>";
  }
  const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9.5-5.5z" fill="currentColor"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" fill="currentColor"/></svg>';
  function progressOf(r) { return current === r.i && player.duration ? (player.currentTime / player.duration) : 0; }
  function clockText(r) {
    if (current === r.i && isFinite(player.duration)) return clock(player.currentTime) + " / " + clock(player.duration);
    return r.duration ? clock(r.duration) : "";
  }

  function render() {
    document.querySelectorAll("#mics button").forEach(b => b.setAttribute("aria-pressed", b.dataset.mic === mic ? "true" : "false"));
    matcher = query ? new RegExp("(^|[^\\p{L}\\p{N}])" + query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu") : null;
    let shown = recs.filter(r =>
      (!mic || r.mic === mic) &&
      (!order.startsWith("water:") || r.water === order.slice(6)) &&
      (!matcher || matcher.test([r.title, r.desc, r.kw, r.mic, r.water].join(" "))));

    const byDate = (a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.i - b.i;
    if (order === "date") shown.sort(byDate);
    if (order === "river") shown.sort((a, b) => (a.spot ? a.spot.n : 1e9) - (b.spot ? b.spot.n : 1e9) || (!a.title - !b.title) || collator.compare(sortKey(a.title), sortKey(b.title)));
    if (order === "title" || order.startsWith("water:")) shown.sort((a, b) => (!a.title - !b.title) || collator.compare(sortKey(a.title), sortKey(b.title)) || byDate(a, b));

    let html = "";
    if (order === "title" || order.startsWith("water:")) {
      const groups = [];
      shown.forEach(r => { const L = letterOf(r.title); const g = groups[groups.length - 1]; if (g && g.L === L) g.items.push(r); else groups.push({ L, items: [r] }); });
      html = groups.map(g =>
        '<section class="day">' +
        '<h3 class="day-label' + (g.L === "Untitled" ? " is-word" : "") + '"><span aria-hidden="true">' + g.L + '</span><span class="visually-hidden">' + (g.L === "Untitled" ? "Untitled recordings" : g.L === "#" ? "Titles starting with a number" : "Titles starting with " + g.L) + '</span></h3><ul class="recs">' +
        g.items.map(r => recHTML(r, true)).join("") + "</ul></section>").join("");
    } else if (order === "date") {
      const groups = [];
      shown.forEach(r => { const g = groups[groups.length - 1]; if (g && g.date === r.date) g.items.push(r); else groups.push({ date: r.date, items: [r] }); });
      html = groups.map(g => {
        const m = g.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const label = m ? MONTHS[+m[2] - 1].slice(0, 3) + " " + (+m[3]) + "<small>" + m[1] + "</small>" : "Undated";
        return '<section class="day"><h3 class="day-label"><span aria-hidden="true">' + label + '</span><span class="visually-hidden">' + esc(g.date ? "Recorded " + niceDate(g.date) : "Undated recordings") + '</span></h3><ul class="recs">' +
          g.items.map(r => recHTML(r, false)).join("") + "</ul></section>";
      }).join("");
    } else if (order === "river") {
      const groups = [];
      shown.forEach(r => { const g = groups[groups.length - 1]; if (g && g.spot === r.spot) g.items.push(r); else groups.push({ spot: r.spot, items: [r] }); });
      html = groups.map(g => {
        const s = g.spot;
        const head = s
          ? '<h3 class="day-label spot-label" id="spot-' + s.n + '" tabindex="-1"><span aria-hidden="true">' + s.n + "<small>" + esc(s.place) + '</small></span><span class="visually-hidden">Spot ' + s.n + ": " + esc(s.place) + "</span></h3>"
          : '<h3 class="day-label is-word">Not on the map</h3>';
        return '<section class="day">' + head + '<ul class="recs">' + g.items.map(r => recHTML(r, true)).join("") + "</ul></section>";
      }).join("");
    } else {
      html = '<ul class="recs">' + shown.map(r => recHTML(r, true)).join("") + "</ul>";
    }
    $("list").innerHTML = html;

    const n = shown.length;
    let msg = n + (n === 1 ? " recording" : " recordings");
    if (order.startsWith("water:")) msg += " from the " + esc(order.slice(6));
    if (order === "river") msg += ", upstream to downstream";
    if (query) msg += " mentioning “" + esc(query) + "”";
    if (mic) msg += ", made with " + (/^[aeiou]/i.test(mic) ? "an " : "a ") + esc(mic.toLowerCase());
    msg += ".";
    if (!n) msg = "Nothing matches. " + '<button type="button" id="clear">Show all recordings</button>';
    $("status").innerHTML = msg;
    const clr = $("clear"); if (clr) clr.addEventListener("click", () => { query = ""; $("q").value = ""; mic = ""; render(); });
    probe();
  }

  // ---------- find out which files exist, and how long they are ----------
  let io = null;
  function probe() {
    if (io) io.disconnect();
    io = new IntersectionObserver(items => items.forEach(it => {
      if (!it.isIntersecting) return;
      io.unobserve(it.target);
      const r = recs[+it.target.dataset.i];
      if (!r || r.state !== "unknown") return;
      r.state = "checking";
      const a = new Audio(); a.preload = "metadata";
      a.addEventListener("loadedmetadata", () => { r.state = "ok"; r.duration = a.duration; const c = $("clock-" + r.i); if (c && current !== r.i) c.textContent = clock(a.duration); a.src = ""; });
      a.addEventListener("error", () => { if (r.state === "checking") { r.state = "error"; refreshRow(r); } });
      a.src = r.src;
    }), { rootMargin: "400px 0px" });
    document.querySelectorAll(".rec").forEach(el => io.observe(el));
  }
  function refreshRow(r) {
    const el = document.getElementById(r.id); if (!el) return;
    const tmp = document.createElement("ul"); tmp.innerHTML = recHTML(r, order !== "date");
    const fresh = tmp.firstElementChild; if (el.classList.contains("is-target")) fresh.classList.add("is-target");
    const hadFocus = el.contains(document.activeElement) ? document.activeElement.className : null;
    el.replaceWith(fresh);
    if (hadFocus) { const f = fresh.querySelector("." + hadFocus.split(" ")[0]) || fresh.querySelector(".play"); if (f) f.focus(); }
  }

  // ---------- playing ----------
  let pendingSeek = null;
  function toggle(i) {
    const r = recs[i]; if (!r || r.state === "missing" || r.state === "error") return;
    if (current === i) { if (player.paused) { player.play().catch(() => {}); announce("Playing."); } else { player.pause(); announce("Paused."); } return; }
    const prev = recs[current];
    current = i; player.src = r.src; player.play().catch(() => {});
    if (prev) refreshRow(prev);
    refreshRow(r);
    announce("Playing " + (r.title || "untitled recording") + ".");
  }
  function updateCurrent() {
    const r = recs[current]; if (!r) return;
    const p = player.duration ? player.currentTime / player.duration : 0;
    const rect = $("cr-" + r.i); if (rect) rect.setAttribute("width", String(p * 1000));
    const el = document.getElementById(r.id);
    const input = el && el.querySelector('input[type="range"]');
    if (input && document.activeElement !== input) input.value = String(Math.round(p * 1000));
    if (input) input.setAttribute("aria-valuetext", spokenPos(r));
    const c = $("clock-" + r.i); if (c) c.textContent = clockText(r);
  }
  player.addEventListener("timeupdate", updateCurrent);
  player.addEventListener("loadedmetadata", () => {
    const r = recs[current]; if (r) { r.state = "ok"; r.duration = player.duration; }
    if (pendingSeek != null && player.duration) { player.currentTime = pendingSeek * player.duration; pendingSeek = null; }
    updateCurrent();
  });
  ["play", "pause"].forEach(ev => player.addEventListener(ev, () => { const r = recs[current]; if (r) refreshRow(r); markPlaying(); }));
  player.addEventListener("ended", () => { const r = recs[current]; player.currentTime = 0; if (r) { refreshRow(r); announce("Finished " + (r.title || "untitled recording") + "."); } });
  player.addEventListener("error", () => {
    const r = recs[current]; if (!r) return;
    r.state = "error"; current = -1; refreshRow(r);
    announce("The audio for " + (r.title || "this recording") + " hasn’t been uploaded yet.");
  });

  document.addEventListener("click", e => {
    const b = e.target.closest(".play"); if (!b) return;
    toggle(+b.dataset.i);
  });
  document.addEventListener("input", e => {
    const s = e.target.closest('.wave input'); if (!s) return;
    const i = +s.dataset.i, frac = +s.value / 1000;
    if (current !== i) { pendingSeek = frac; toggle(i); return; }
    if (player.duration) { player.currentTime = frac * player.duration; updateCurrent(); }
    else pendingSeek = frac;
  });
  // Arrow keys on a position slider jump 5 seconds, Page Up/Down 30 seconds
  document.addEventListener("keydown", e => {
    const s = e.target.closest && e.target.closest('.wave input'); if (!s || s.disabled) return;
    const steps = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 30, PageDown: -30 };
    if (!(e.key in steps) && e.key !== "Home" && e.key !== "End") return;
    const i = +s.dataset.i; if (current !== i || !player.duration) return; // first press on another recording starts it
    e.preventDefault();
    const d = player.duration;
    let t = e.key === "Home" ? 0 : e.key === "End" ? Math.max(0, d - 1) : player.currentTime + steps[e.key];
    t = Math.min(Math.max(0, t), d);
    player.currentTime = t; s.value = String(Math.round(t / d * 1000)); updateCurrent();
  });
  document.addEventListener("keydown", e => {
    if (e.key !== " " || current < 0) return;
    const t = e.target; if (t.matches("input, select, textarea, button, a")) return;
    e.preventDefault(); toggle(current);
  });

  function announce(msg) { const a = $("announcer"); a.textContent = ""; setTimeout(() => { a.textContent = msg; }, 60); }
})();
