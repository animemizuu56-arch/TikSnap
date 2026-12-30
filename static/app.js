(() => {
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- icons ---------- */
const P = {
  music: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  bolt: "M13 2 4 14h7l-1 8 10-13h-7z", home: "M3 11 12 4l9 7M5 10v10h14V10", chart: "M5 20V10M12 20V4M19 20v-7",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2", star: "m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-5 4-7 8-7s7 2 8 7", sliders: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6", link: "M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.5",
  paste: "M9 4h6v3H9zM9 5H6v16h12V5h-3", down: "M12 3v12m0 0-5-5m5 5 5-5M4 21h16", x: "M6 6l12 12M18 6 6 18", trash: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14",
  file: "M6 3h8l4 4v14H6zM14 3v5h4", shield: "M12 3 5 6v6c0 4.500 3 7.500 7 9 4-1.500 7-4.500 7-9V6zM9 12l2 2 4-4", layers: "m12 3 9 5-9 5-9-5zM3 13l9 5 9-5",
  lock: "M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3", alert: "M12 4 2.500 20h19zM12 10v4M12 17v.1", check: "m5 12 5 5 9-10",
  tiktok: "M14 3v12a4.500 4.500 0 1 1-4.500-4.500M14 3c.5 3 2.500 5 5.500 5.300", instagram: "M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM17.500 6.500v.1"
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="${P[n]}"/><path d="${P[n]}"/></svg>`;
const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true"><rect class="l-bg" x="4" y="4" width="40" height="40" rx="14"/><circle class="l-ring" cx="24" cy="24" r="15"/><path class="l-arrow" d="M24 13v17m0 0-7-7m7 7 7-7M16 35h16"/><circle class="l-dot" cx="36" cy="12" r="3.5"/></svg>`;
$$("[data-logo]").forEach(e => (e.innerHTML = LOGO));
const paint = (root = document) => $$("[data-icon]", root).forEach(e => { if (!e.firstChild) e.innerHTML = icon(e.dataset.icon); });
const setIcon = (el, n) => { el.dataset.icon = n; el.innerHTML = icon(n); };

/* ---------- helpers ---------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k) { try { const v = JSON.parse(localStorage.getItem("tiksnap." + k)); return Array.isArray(v) ? v : []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem("tiksnap." + k, JSON.stringify(v)); } catch { toast("Penyimpanan browser penuh atau diblokir.", "alert"); } }
};
const bytes = n => !n ? "—" : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1) + " MB";
const when = t => new Date(t).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
const res = o => o.width && o.height ? `${o.width}×${o.height}` : "Tidak diketahui";
const platName = p => p === "tiktok" ? "TikTok" : "Instagram";
const WM = {
  clean_source: ["ok", "Stream bersih (sumber)"],
  watermarked: ["warn", "Versi watermark"],
  unknown: ["", "Watermark tidak diketahui"]
};
function toast(text, ic = "check") {
  const t = document.createElement("div");
  t.className = "toast glass";
  t.innerHTML = icon(ic) + `<span>${esc(text)}</span>`;
  $("#toasts").replaceChildren(t);
  setTimeout(() => t.remove(), 3800);
}
async function api(path, body) {
  let r;
  try {
    r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(75000) } : { signal: AbortSignal.timeout(20000) });
  } catch (e) {
    throw new Error(e.name === "TimeoutError" ? "Waktu permintaan habis. Coba lagi." : "Koneksi ke server gagal. Periksa internet Anda.");
  }
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) throw new Error(data?.error?.message || "Server bermasalah. Coba lagi.");
  return data;
}
const errorBox = msg => `<div class="state error" role="alert"><span data-icon="alert"></span><h3>Belum berhasil</h3><p>${esc(msg)}</p></div>`;
const empty = (ic, title, text) => `<div class="state"><span data-icon="${ic}"></span><h3>${title}</h3><p>${text}</p><a class="btn primary" href="#/">Tempel tautan</a></div>`;
function ask(text) {
  const d = $("#confirm");
  $("#confirmText").textContent = text;
  d.returnValue = "no";
  d.showModal();
  return new Promise(ok => d.addEventListener("close", () => ok(d.returnValue === "yes"), { once: true }));
}

/* ---------- navigation ---------- */
const NAV = [["", "home", "Beranda"], ["dashboard", "chart", "Statistik"], ["history", "clock", "Riwayat"], ["favorites", "star", "Favorit"], ["settings", "sliders", "Atur"]];
for (const nav of [$(".desk-nav"), $(".mobile-nav")]) {
  nav.innerHTML = `<i class="nav-ind"></i>` + NAV.map(([h, i, l]) => `<a class="nav-item" href="#/${h}" data-route="${h || "home"}" aria-label="${l}" draggable="false"><b class="bubble">${icon(i)}</b><span>${l}</span></a>`).join("");
}
/* slide a finger across the bottom bar: the liquid blob follows, release to open */
(() => {
  const nav = $(".mobile-nav"), ind = $(".nav-ind", nav);
  let start = null, dragging = false;
  const nearest = x => $$(".nav-item", nav).reduce((best, a) => {
    const r = a.getBoundingClientRect(), d = Math.abs(x - r.left - r.width / 2);
    return !best || d < best.d ? { a, d } : best;
  }, null).a;
  nav.addEventListener("pointerdown", e => { start = e.clientX; dragging = false; });
  nav.addEventListener("pointermove", e => {
    if (start === null) return;
    if (!dragging && Math.abs(e.clientX - start) < 10) return;
    dragging = true;
    nav.setPointerCapture(e.pointerId);
    nav.classList.add("drag");
    const box = nav.getBoundingClientRect(), w = ind.offsetWidth;
    ind.style.left = Math.max(6, Math.min(box.width - w - 6, e.clientX - box.left - w / 2)) + "px";
  });
  const end = e => {
    if (dragging && e.type === "pointerup") location.hash = nearest(e.clientX).getAttribute("href");
    start = null;
    nav.classList.remove("drag");
    if (dragging) setTimeout(moveIndicator, 30);
  };
  nav.addEventListener("pointerup", end);
  nav.addEventListener("pointercancel", end);
})();
function moveIndicator() {
  for (const nav of $$(".desk-nav,.mobile-nav")) {
    const a = $("[aria-current=page]", nav), ind = $(".nav-ind", nav);
    ind.style.width = a ? a.offsetWidth + "px" : "0";
    if (a) ind.style.left = a.offsetLeft + "px";
  }
}
function route() {
  let name = location.hash.replace(/^#\/?/, "") || "home";
  if (!$(`[data-page="${name}"]`)) name = "home";
  $$(".page").forEach(p => (p.hidden = p.dataset.page !== name));
  $$("video").forEach(v => v.pause());
  $$("[data-route]").forEach(a => a.dataset.route === name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  ({ dashboard: renderDashboard, history: renderHistory, favorites: renderFavorites, result: renderResult, settings: () => { syncSettings(); resetLens(); } }[name] || (() => {}))();
  document.title = name === "home" ? "TikSnap.io — Downloader TikTok & Instagram Premium" : `${({ result: "Hasil", dashboard: "Statistik", history: "Riwayat", favorites: "Favorit", settings: "Pengaturan" })[name]} — TikSnap.io`;
  window.scrollTo(0, 0);
  moveIndicator();
}
addEventListener("hashchange", route);
addEventListener("resize", moveIndicator);
document.fonts?.ready.then(moveIndicator);

/* ---------- appearance ---------- */
const ACCENTS = [["Electric Blue", "#3b82ff"], ["Purple", "#a855f7"], ["Violet", "#7c5cff"], ["Cyan", "#22d3ee"], ["Emerald", "#10b981"], ["Rose Pink", "#f43f8e"], ["Orange", "#f97316"], ["Red", "#ef4444"]];
$("#swatches").innerHTML = ACCENTS.map(([n, c]) => `<button type="button" data-color="${c}" aria-label="${n}"><i style="background:${c}"></i>${n}</button>`).join("");
const PRESETS = { subtle: { blur: 10, alpha: 4, shine: 25 }, balanced: { blur: 22, alpha: 7, shine: 55 }, strong: { blur: 34, alpha: 14, shine: 90 } };
function syncSettings() {
  const p = Theme.get();
  $$(".seg[data-setting]").forEach(s => $$("button", s).forEach(b => b.setAttribute("aria-pressed", b.value === p[s.dataset.setting])));
  $$("#presets button").forEach(b => b.setAttribute("aria-pressed", Object.entries(PRESETS[b.value]).every(([k, v]) => p[k] === v)));
  $$("[data-range]").forEach(r => {
    const k = r.dataset.range;
    r.value = p[k];
    r.style.setProperty("--fill", (p[k] - r.min) / (r.max - r.min) * 100 + "%");
    r.parentElement.querySelector("output").textContent = p[k];
  });
  $$("#swatches button").forEach(b => b.setAttribute("aria-pressed", b.dataset.color === p.accent));
  $("#picker").value = p.accent;
  $("#hex").value = p.accent;
  $("#hex").removeAttribute("aria-invalid");
}
$$(".seg[data-setting]").forEach(s => s.addEventListener("click", e => {
  const b = e.target.closest("button");
  if (b) { Theme.set(s.dataset.setting, b.value); syncSettings(); moveIndicator(); }
}));
$("#presets").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (b) { Object.entries(PRESETS[b.value]).forEach(([k, v]) => Theme.set(k, v)); syncSettings(); }
});
$$("[data-range]").forEach(r => r.addEventListener("input", () => { Theme.set(r.dataset.range, +r.value); syncSettings(); }));
$("#swatches").addEventListener("click", e => {
  const b = e.target.closest("button");
  if (b) { Theme.set("accent", b.dataset.color); syncSettings(); }
});
$("#picker").addEventListener("input", e => { Theme.set("accent", e.target.value); syncSettings(); });
$("#hex").addEventListener("input", e => {
  const v = "#" + e.target.value.trim().replace(/^#/, "");
  const ok = /^#[0-9a-f]{6}$/i.test(v);
  e.target.setAttribute("aria-invalid", !ok);
  if (ok) { Theme.set("accent", v.toLowerCase()); $("#picker").value = v; $$("#swatches button").forEach(b => b.setAttribute("aria-pressed", b.dataset.color === v.toLowerCase())); }
});
$("#reset").addEventListener("click", () => { Theme.reset(); syncSettings(); moveIndicator(); toast("Kembali ke bawaan."); });

/* draggable glass lens */
const lens = $("#lens");
let lensPos = { x: 0, y: 0 }, grab = null;
function placeLens(x, y) {
  const b = $("#playground"), mx = (b.clientWidth - lens.offsetWidth) / 2, my = (b.clientHeight - lens.offsetHeight) / 2;
  lensPos = { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  lens.style.translate = `${lensPos.x}px ${lensPos.y}px`;
}
function resetLens() { lensPos = { x: 0, y: 0 }; lens.style.translate = "0 0"; }
lens.addEventListener("pointerdown", e => { grab = { x: e.clientX - lensPos.x, y: e.clientY - lensPos.y }; lens.setPointerCapture(e.pointerId); });
lens.addEventListener("pointermove", e => grab && placeLens(e.clientX - grab.x, e.clientY - grab.y));
lens.addEventListener("pointerup", () => (grab = null));
lens.addEventListener("pointercancel", () => (grab = null));
lens.addEventListener("keydown", e => {
  const d = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
  if (d) { e.preventDefault(); placeLens(lensPos.x + d[0], lensPos.y + d[1]); }
});

/* light follows the finger across every glass surface */
for (const type of ["pointermove", "pointerdown"]) document.addEventListener(type, e => {
  const g = e.target.closest?.(".glass");
  if (!g) return;
  const r = g.getBoundingClientRect();
  g.style.setProperty("--mx", e.clientX - r.left + "px");
  g.style.setProperty("--my", e.clientY - r.top + "px");
}, { passive: true });

$("#adminBtn").addEventListener("click", () => $("#admin").showModal());
document.addEventListener("click", e => {
  if (e.target.closest("[data-close]") || e.target === $("#admin")) $("#admin").close();
});

/* ---------- resolve ---------- */
let media = null, current = 0, busy = false;
function detect(value) {
  let host = "";
  try { host = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value).hostname.toLowerCase(); } catch { /* not a URL yet */ }
  return /(^|\.)tiktok\.com$/.test(host) ? "tiktok" : /(^|\.)instagram\.com$/.test(host) ? "instagram" : null;
}
$("#url").addEventListener("input", onInput);
$("#clearUrl").addEventListener("click", () => {
  $("#url").value = "";
  onInput();
  $("#url").focus();
});
async function onInput() {
  const v = $("#url").value.trim(), p = v && detect(v);
  setIcon($("#detect"), p || "link");
  $("#detectText").textContent = p ? `${platName(p)} terdeteksi` : v ? "Tautan belum dikenali" : "";
  $("#clearUrl").hidden = !v;
}
$("#paste").addEventListener("click", async () => {
  try {
    const text = await navigator.clipboard.readText();
    const found = text.match(/https?:\/\/\S+/);
    $("#url").value = found ? found[0] : text.trim();
    onInput();
  } catch {
    toast("Browser tidak mengizinkan akses clipboard. Tempel manual.", "alert");
  }
  $("#url").focus();
});
async function resolveUrl(url) {
  if (busy) return;
  const box = $("#homeState");
  if (!detect(url)) { box.innerHTML = errorBox("Tempel tautan lengkap dari TikTok atau Instagram."); paint(box); return; }
  busy = true;
  $("#go").disabled = true;
  box.innerHTML = `<p class="note">Membaca media dari server…</p><div class="bar busy progress"><i></i></div><div class="skeleton"></div>`;
  try {
    media = await api("/api/resolve", { url });
    current = 0;
    box.innerHTML = "";
    if (location.hash === "#/result") renderResult(); else location.hash = "#/result";
    toast("Media ditemukan.");
  } catch (e) {
    box.innerHTML = errorBox(e.message);
    paint(box);
  } finally {
    busy = false;
    $("#go").disabled = false;
  }
}
$("#urlForm").addEventListener("submit", e => { e.preventDefault(); resolveUrl($("#url").value.trim()); });
function reopen(url) {
  $("#url").value = url;
  onInput();
  location.hash = "#/";
  setTimeout(() => resolveUrl(url), 30);
}

/* ---------- thumbnails kept locally (source links expire) ---------- */
function snapshot(src) {
  return new Promise(done => {
    if (!src) return done("");
    const img = new Image();
    const timer = setTimeout(() => done(""), 6000);
    img.onload = () => {
      clearTimeout(timer);
      const c = document.createElement("canvas"), k = 128 / Math.max(img.width, img.height);
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      done(c.toDataURL("image/jpeg", 0.7));
    };
    img.onerror = () => { clearTimeout(timer); done(""); };
    img.src = src;
  });
}
const thumb = (e, ic) => e.thumb?.startsWith("data:image/") ? `<img class="th" src="${esc(e.thumb)}" alt="">` : `<span class="th">${icon(ic)}</span>`;

/* ---------- result ---------- */
const favKey = () => media.url;
function renderResult() {
  const box = $("#result");
  if (!media) { box.innerHTML = empty("link", "Belum ada media", "Proses sebuah tautan untuk melihat hasilnya."); paint(box); return; }
  const item = media.items[current], many = media.items.length > 1;
  const isFav = store.get("favorites").some(f => f.url === favKey());
  const visual = item.type === "video"
    ? `<video controls playsinline preload="metadata" src="${item.preview}" ${item.thumb ? `poster="${item.thumb}"` : ""}></video>`
    : `<img src="${item.preview}" alt="Pratinjau media ${current + 1}">`;
  const cleanNote = media.platform !== "tiktok" || item.type !== "video" ? "" :
    media.has_clean ? "Status watermark berasal dari sumber." :
    "Versi bersih tidak tersedia.";
  // a photo post with music becomes one video; without music it stays photos
  const mix = item.type === "photo" && !!item.sound, showZip = many && !mix;
  box.innerHTML = `<div class="result">
    <div class="viewer">${visual}</div>
    <div class="info">
      <div class="row"><span class="pill">${platName(media.platform)}</span>${many ? `<span class="pill">${media.items.length} media</span>` : ""}</div>
      <h1>${esc(media.title || "Media tanpa judul")}</h1>
      <p class="author">${media.author ? "@" + esc(media.author) : ""}</p>
      <fieldset class="quality"><legend>Pilih kualitas</legend>${item.options.map((o, i) => `<label class="q"><input type="radio" name="quality" value="${o.id}" ${i ? "" : "checked"}><span><strong>${o.width && o.height ? Math.min(o.width, o.height) + "p" : "Asli"}</strong><small>${res(o) === "Tidak diketahui" ? "" : res(o) + " · "}${o.ext.toUpperCase()}${o.codec ? " · " + o.codec : ""}${o.size ? " · " + (o.size_exact ? "" : "±") + bytes(o.size) : ""}</small>${media.platform === "tiktok" && item.type === "video" ? `<em class="${WM[o.watermark][0]}">${{ clean_source: "Bersih", watermarked: "Watermark", unknown: "Tidak diketahui" }[o.watermark]}</em>` : ""}${i ? "" : '<u>Terbaik</u>'}</span></label>`).join("")}</fieldset>
      <div class="actions">
        ${mix ? `<button class="btn primary" id="mix">${icon("music")}Download video (foto + sound)</button>` : ""}
        <button class="btn ${mix ? "sound" : "primary"}" id="dl">${icon("down")}Download ${item.type === "video" ? "video" : mix ? "foto saja" : "foto"}</button>
        ${item.sound && !mix ? `<button class="btn sound" id="snd">${icon("music")}Download sound</button>` : ""}
        ${showZip ? `<button class="btn zip" id="zip">${icon("layers")}Semua (ZIP)</button>` : ""}
      </div>
      <div id="jobState" aria-live="polite"></div>
      <p class="note">${item.type === "photo" && !item.sound ? "Musik tidak tersedia dari sumber, jadi hanya foto." : cleanNote}</p>
      <button class="btn favrow" id="fav" aria-pressed="${isFav}">${icon("star")}<span>${isFav ? "Tersimpan di favorit" : "Tambah ke favorit"}</span></button>
      ${many ? `<div class="gallery">${media.items.map((it, i) => `<div class="tile ${i === current ? "on" : ""}"><button data-show="${i}" aria-label="Lihat media ${i + 1}">${it.thumb ? `<img loading="lazy" src="${it.thumb}" alt="">` : icon("file")}</button><em>${i + 1}${it.type === "video" ? " · video" : ""}</em><button class="icon-btn" data-get="${i}" aria-label="Unduh media ${i + 1}">${icon("down")}</button></div>`).join("")}</div>` : ""}
    </div></div>`;
  const picked = () => $("input[name=quality]:checked", box).value;
  $("#dl").onclick = () => startJob({ item: current, option: picked() });
  if (mix) $("#mix").onclick = () => startJob({ item: current, mix: true });
  if (item.sound && !mix) $("#snd").onclick = () => startJob({ item: current, sound: true });
  if (showZip) $("#zip").onclick = () => startJob({ zip: true });
  $("#fav").onclick = toggleFav;
  $$("[data-show]", box).forEach(b => (b.onclick = () => { if (!jobRunning) { current = +b.dataset.show; renderResult(); } }));
  $$("[data-get]", box).forEach(b => (b.onclick = () => startJob({ item: +b.dataset.get })));
  const v = $("video,.viewer img", box);
  v.onerror = () => { $(".viewer", box).innerHTML = `<div class="state">${icon("alert")}<p>Pratinjau tidak tersedia. Unduhan tetap bisa dicoba.</p></div>`; };
}
async function toggleFav() {
  const source = media, btn = $("#fav");
  let favs = store.get("favorites");
  if (favs.some(f => f.url === source.url)) {
    favs = favs.filter(f => f.url !== source.url);
    btn.setAttribute("aria-pressed", "false");
    $("span", btn).textContent = "Tambah ke favorit";
    store.set("favorites", favs);
    return toast("Dihapus dari favorit.");
  }
  btn.disabled = true;
  const small = await snapshot(source.items[0].thumb);
  favs = store.get("favorites").filter(f => f.url !== source.url);
  favs.unshift({ url: source.url, platform: source.platform, title: source.title, author: source.author, count: source.items.length, thumb: small, at: Date.now() });
  store.set("favorites", favs.slice(0, 100));
  btn.disabled = false;
  btn.setAttribute("aria-pressed", "true");
  $("span", btn).textContent = "Tersimpan di favorit";
  toast("Ditambahkan ke favorit.");
}

/* ---------- download jobs ---------- */
let jobRunning = false;
const lock = v => { jobRunning = v; $$("#dl,#mix,#snd,#zip,[data-get]").forEach(b => (b.disabled = v)); };
async function startJob(opts) {
  if (jobRunning) return;
  const source = media, box = $("#jobState");
  const item = source.items[opts.item ?? 0];
  lock(true);
  box.innerHTML = `<div class="progress"><div class="bar busy"><i></i></div><span>${opts.mix ? "Membuat video…" : "Menyiapkan…"}</span></div>`;
  const entry = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), url: source.url, platform: source.platform, title: source.title, at: Date.now() };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 290000);
    let r;
    try {
      const option = item.options.find(o => o.id === opts.option) || item.options[0];
      const tokens = source.items.map(i => i.options[0].token);
      const post = (body, path) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal });
      const photos = source.items.filter(i => i.type === "photo").map(i => i.options[0].token);
      r = opts.mix ? await post({ tokens: [...photos, item.sound] }, "/api/slideshow") : opts.zip
        ? await fetch("/api/zip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tokens }), signal: controller.signal })
        : await fetch("/api/download?t=" + encodeURIComponent(opts.sound ? item.sound : option.token), { signal: controller.signal });
    } catch {
      clearTimeout(timer);
      throw new Error("Koneksi gagal atau waktu habis. Coba lagi.");
    }
    if (!r.ok) {
      clearTimeout(timer);
      const data = await r.json().catch(() => null);
      throw new Error(data?.error?.message || "Server gagal memproses file.");
    }
    const total = +r.headers.get("content-length") || 0;
    const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") || "")?.[1] || "TikSnap.io_media";
    const reader = r.body.getReader(), chunks = [];
    let done = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        chunks.push(part.value);
        done += part.value.length;
        const bar = $(".bar", box);
        bar.classList.toggle("busy", !total);
        $("i", bar).style.width = total ? Math.min(100, done / total * 100) + "%" : "";
        $("span", box).textContent = total ? Math.min(100, Math.round(done / total * 100)) + "%" : bytes(done);
      }
    } catch {
      throw new Error("Unduhan terputus. Coba lagi.");
    } finally {
      clearTimeout(timer);
    }
    if (total && done < total) throw new Error("Unduhan tidak lengkap. Coba lagi.");
    const href = URL.createObjectURL(new Blob(chunks, { type: r.headers.get("content-type") || "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    const job = { filename: name, size: done };
    box.innerHTML = `<p class="note">Siap: <b>${esc(name)}</b> (${bytes(done)}).</p>`;
    toast("File dikirim ke unduhan.");
    Object.assign(entry, { status: "ok", name: job.filename, format: job.filename.split(".").pop().toUpperCase(), size: job.size, thumb: await snapshot(item.thumb) });
  } catch (e) {
    // Keep the real server error visible. A generic "still in progress" message
    // hid actionable causes such as login-required, rate limits, or expired media URLs.
    box.innerHTML = errorBox(e.message || "Unduhan gagal. Coba proses ulang tautannya.");
    paint(box);
    Object.assign(entry, { status: "fail", name: "Unduhan gagal", format: opts.mix ? "MP4" : opts.zip ? "ZIP" : opts.sound ? "SOUND" : item.options[0].ext.toUpperCase(), thumb: "" });
  } finally {
    lock(false);
  }
  store.set("history", [entry, ...store.get("history")].slice(0, 200));
}

/* ---------- history, favorites, dashboard ---------- */
const entryHTML = (e, removable) => `<li class="entry">${thumb(e, e.platform === "tiktok" ? "tiktok" : "instagram")}
  <div><strong>${esc(e.name)}</strong><small>${platName(e.platform)} · ${esc(e.format)} · ${when(e.at)}</small><small>${e.status === "ok" ? "Berhasil · " + bytes(e.size) : "Gagal"}</small></div>
  <div class="row"><button class="btn" data-open="${esc(e.url)}">Buka lagi</button>${removable ? `<button class="icon-btn" data-del="${esc(e.id)}" aria-label="Hapus">${icon("trash")}</button>` : ""}</div></li>`;
function renderHistory() {
  const list = store.get("history"), box = $("#history");
  $("#clearHistory").disabled = !list.length;
  box.innerHTML = list.length ? `<ul class="list">${list.map(e => entryHTML(e, true)).join("")}</ul>` : empty("clock", "Riwayat masih kosong", "Unduhan Anda akan muncul di sini.");
  paint(box);
}
function renderFavorites() {
  const list = store.get("favorites"), box = $("#favorites");
  box.innerHTML = list.length ? `<ul class="list">${list.map(f => `<li class="entry">${thumb(f, "star")}
    <div><strong>${esc(f.title || "Media tanpa judul")}</strong><small>${platName(f.platform)}${f.author ? " · @" + esc(f.author) : ""} · ${+f.count || 1} media</small><small>Disimpan ${when(f.at)}</small></div>
    <div class="row"><button class="btn" data-open="${esc(f.url)}">Buka lagi</button><button class="icon-btn" data-unfav="${esc(f.url)}" aria-label="Hapus favorit">${icon("trash")}</button></div></li>`).join("")}</ul>`
    : empty("star", "Belum ada favorit", "Tekan ikon bintang di halaman hasil.");
  paint(box);
}
function renderDashboard() {
  const history = store.get("history"), ok = history.filter(e => e.status === "ok"), box = $("#dashboard");
  const tt = ok.filter(e => e.platform === "tiktok").length, ig = ok.length - tt;
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
  const counts = days.map(d => ok.filter(e => new Date(e.at).toDateString() === d.toDateString()).length);
  const max = Math.max(1, ...counts);
  box.innerHTML = `<div class="dash">
    <div class="stat hero-stat"><small>${icon("down")}Total unduhan</small><b>${ok.length}</b><div class="split"><i style="width:${ok.length ? tt / ok.length * 100 : 0}%"></i><i style="width:${ok.length ? ig / ok.length * 100 : 0}%"></i></div></div>
    <div class="stat"><small>${icon("tiktok")}TikTok</small><b>${tt}</b></div>
    <div class="stat"><small>${icon("instagram")}Instagram</small><b>${ig}</b></div>
    <div class="stat"><small>${icon("star")}Favorit</small><b>${store.get("favorites").length}</b></div>
    <div class="stat"><small>${icon("alert")}Gagal</small><b>${history.length - ok.length}</b></div>
    <div class="stat full"><small>Unduhan 7 hari terakhir</small><div class="week">${days.map((d, i) => `<div><span>${counts[i]}</span><i style="height:${counts[i] / max * 80}%"></i>${d.toLocaleDateString("id-ID", { weekday: "short" })}</div>`).join("")}</div></div>
  </div>
  <h2 class="sub">Terbaru</h2>
  ${history.length ? `<ul class="list">${history.slice(0, 5).map(e => entryHTML(e, false)).join("")}</ul>` : empty("chart", "Belum ada aktivitas", "Angka akan terisi setelah unduhan pertama.")}`;
  paint(box);
}
document.addEventListener("click", e => {
  const open = e.target.closest("[data-open]"), del = e.target.closest("[data-del]"), unfav = e.target.closest("[data-unfav]");
  if (open) reopen(open.dataset.open);
  if (del) { store.set("history", store.get("history").filter(x => x.id !== del.dataset.del)); renderHistory(); }
  if (unfav) { store.set("favorites", store.get("favorites").filter(x => x.url !== unfav.dataset.unfav)); renderFavorites(); toast("Dihapus dari favorit."); }
});
$("#clearHistory").addEventListener("click", async () => {
  if (await ask("Hapus seluruh riwayat di browser ini?")) { store.set("history", []); renderHistory(); toast("Riwayat dihapus."); }
});

paint();
route();
})();
