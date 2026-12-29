/* Loaded in <head> so saved preferences apply before first paint. */
(function () {
  "use strict";
  var KEY = "tiksnap.prefs";
  var DEFAULTS = { v: 2, theme: "light", accent: "#7c5cff", bg: "grid", motion: "full", labels: "show", blur: 22, alpha: 7, shine: 55, radius: 24 };
  var RANGE = { blur: [0, 40], alpha: [2, 22], shine: [0, 100], radius: [8, 36] };
  var VALID = { theme: ["dark", "light", "system"], labels: ["show", "hide"], bg: ["aurora", "grid", "solid"], motion: ["full", "reduced"] };
  var media = window.matchMedia("(prefers-color-scheme: light)");
  var prefs = load();

  function load() {
    var p = Object.assign({}, DEFAULTS);
    try {
      var saved = JSON.parse(localStorage.getItem(KEY)) || {};
      if (saved.v !== 2) { delete saved.theme; delete saved.bg; } /* older saves get the new white grid look once */
      Object.keys(VALID).forEach(function (k) { if (VALID[k].indexOf(saved[k]) >= 0) p[k] = saved[k]; });
      Object.keys(RANGE).forEach(function (k) { var n = saved[k]; if (typeof n === "number" && n >= RANGE[k][0] && n <= RANGE[k][1]) p[k] = n; });
      if (/^#[0-9a-f]{6}$/i.test(saved.accent)) p.accent = saved.accent.toLowerCase();
    } catch (e) { /* storage blocked: use defaults */ }
    return p;
  }
  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }); }
  function luminance(hex) {
    var c = rgb(hex).map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function partner(hex) {
    var c = rgb(hex).map(function (v) { return v / 255; }), max = Math.max.apply(null, c), min = Math.min.apply(null, c), d = max - min, h = 0, l = (max + min) / 2;
    if (d) h = max === c[0] ? ((c[1] - c[2]) / d) % 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
    var s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    return "hsl(" + Math.round((h * 60 + 48 + 360) % 360) + " " + Math.round(s * 100) + "% " + Math.round(Math.min(72, Math.max(45, l * 100))) + "%)";
  }
  function apply() {
    var el = document.documentElement;
    var theme = prefs.theme === "system" ? (media.matches ? "light" : "dark") : prefs.theme;
    el.dataset.theme = theme;
    el.dataset.labels = prefs.labels;
    el.style.setProperty("--blur", prefs.blur + "px");
    el.style.setProperty("--glass-a", theme === "light" ? String(Math.max(0.3, 0.9 - prefs.alpha * 0.028)) : String(prefs.alpha / 100));
    el.style.setProperty("--shine", String(prefs.shine / 100));
    el.style.setProperty("--r", prefs.radius + "px");
    el.dataset.bg = prefs.bg;
    el.dataset.motion = prefs.motion;
    el.style.setProperty("--accent", prefs.accent);
    el.style.setProperty("--accent-2", partner(prefs.accent));
    el.style.setProperty("--on-accent", luminance(prefs.accent) > 0.3 ? "#05070f" : "#ffffff");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === "light" ? "#ffffff" : "#050816";
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } }
  media.addEventListener("change", apply);
  apply();
  window.Theme = {
    defaults: DEFAULTS,
    get: function () { return Object.assign({}, prefs); },
    set: function (k, v) { prefs[k] = v; save(); apply(); },
    reset: function () { prefs = Object.assign({}, DEFAULTS); save(); apply(); }
  };
})();
