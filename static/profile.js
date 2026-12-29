(() => {
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const KEY = "tiksnap.profile";
const SUB = ["settings", "dashboard", "history", "favorites"];
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
/* camera icon for the photo button (app.js only knows its own icons) */
$(".cam").innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z"/></svg>';
const ICON = {
  home: "M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14",
  favorites: "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.500 2.8C19.500 15.400 12 20 12 20z",
  settings: "M12 4.500a3.750 3.750 0 1 0 0 7.500 3.750 3.750 0 0 0 0-7.500zM5 20c.8-3.700 3.600-5.500 7-5.500s6.200 1.800 7 5.500",
  soon: "M12 4l1.8 6.2L20 12l-6.2 1.800L12 20l-1.8-6.200L4 12l6.2-1.800z"
};

function load() {
  const p = { name: "", avatar: "" };
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    if (typeof s.name === "string") p.name = s.name.slice(0, 24);
    if (/^data:image\/jpeg;base64,/.test(s.avatar)) p.avatar = s.avatar;
  } catch { /* storage blocked */ }
  return p;
}
let profile = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(profile)); return true; } catch { return false; } };
const shown = () => profile.name.trim() || "Tamu";

function paintAvatar(el) {
  if (profile.avatar) {
    const img = new Image();
    img.src = profile.avatar;
    img.alt = "";
    el.replaceChildren(img);
  } else el.textContent = [...shown()][0].toUpperCase();
}

function render() {
  $$("[data-avatar]").forEach(paintAvatar);
  $$("[data-name]").forEach(e => (e.textContent = shown()));
  $("#greet").textContent = profile.name.trim() ? `Hai, ${profile.name.trim()}` : "TikTok & Instagram, tanpa login.";
  $("#photoClear").hidden = !profile.avatar;
  $("#photoHint").hidden = !!profile.avatar;
}

function counts() {
  const read = k => { try { const v = JSON.parse(localStorage.getItem("tiksnap." + k)); return Array.isArray(v) ? v : []; } catch { return []; } };
  const history = read("history");
  $("#nDown").textContent = history.filter(e => e.status === "ok").length;
  $("#nHist").textContent = history.length;
  $("#nFav").textContent = read("favorites").length;
}

/* dock: Download, Favorit, Segera, Profil */
const TABS = [["home", "Download"], ["favorites", "Favorit"], ["soon", "Preset"], ["settings", "Profil"]];
for (const nav of [$(".desk-nav"), $(".mobile-nav")]) {
  $$(".nav-item", nav).forEach(a => a.remove());
  nav.insertAdjacentHTML("beforeend", TABS.map(([route, label]) =>
    `<a class="nav-item" href="#/${route === "home" ? "" : route}" data-route="${route}" draggable="false" aria-label="${label}">${svg(ICON[route])}<span>${label}</span></a>`).join(""));
}

/* stop the 3D cards while they are off screen */
new IntersectionObserver(([e]) => e.target.classList.toggle("paused", !e.isIntersecting)).observe($("#stage"));

function onRoute() {
  const name = location.hash.replace(/^#\/?/, "");
  const tab = name === "favorites" || name === "soon" ? name : SUB.includes(name) ? "settings" : "home";
  $$("[data-route]").forEach(a => a.dataset.route === tab ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  if (name === "settings") { counts(); document.title = "Profil — TikSnap.io"; }
  if (name === "soon") document.title = "Preset Alight Motion — TikSnap.io";
  dispatchEvent(new Event("resize")); // app.js re-positions the sliding indicator
}

const input = $("#pname");
input.value = profile.name;
input.addEventListener("input", () => {
  profile.name = input.value;
  save();
  render();
  dispatchEvent(new Event("resize"));
});
$("#photoClear").addEventListener("click", () => { profile.avatar = ""; save(); render(); });
$("#photo").addEventListener("change", e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const url = URL.createObjectURL(file), img = new Image();
  const fail = () => { $("#photoError").textContent = "Foto tidak bisa dibaca. Pilih file JPG atau PNG."; };
  img.onload = () => {
    const c = document.createElement("canvas"), side = Math.min(img.width, img.height);
    c.width = c.height = 192;
    c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192);
    URL.revokeObjectURL(url);
    profile.avatar = c.toDataURL("image/jpeg", 0.82);
    $("#photoError").textContent = save() ? "" : "Penyimpanan browser penuh, foto hanya tampil sementara.";
    render();
  };
  img.onerror = () => { URL.revokeObjectURL(url); fail(); };
  img.src = url;
});

addEventListener("hashchange", onRoute);
render();
onRoute();
})();
