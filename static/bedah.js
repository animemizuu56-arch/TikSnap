/* Bedah Preset: read an Alight Motion XML on the device and explain its layers and effects. Nothing is uploaded. */
(() => {
"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const box = $("#bedahState"), file = $("#bedahFile");

const FX = {
  oscillate3: ["Oscillate", "Menggoyang layer bolak-balik. Kekuatan yang di-keyframe bikin hentakan yang membesar atau meredam."],
  exposure: ["Exposure / Gamma", "Mengatur terang gelap. Keyframe singkat dari tinggi ke 0 menghasilkan kilatan di pergantian klip."],
  tile: ["Tiles", "Mengulang gambar ke sekelilingnya. Dengan cermin aktif, tepi layar tidak bolong saat layer digoyang atau diperbesar."],
  motionblur4: ["Motion Blur", "Memberi buram sesuai arah gerak supaya transisi terasa halus dan cepat."],
  lumakey3: ["Luma Key", "Menembus bagian gambar berdasarkan tingkat terangnya. Kalau ambangnya di-keyframe, gambar muncul bertahap."],
  shake2: ["Shake", "Getaran seperti kamera diguncang."],
  swing2: ["Swing", "Mengayun layer ke dua sudut secara berulang."],
  randomdisplace: ["Random Displacement", "Mengacak bentuk gambar, cocok untuk distorsi sesaat di momen beat."],
  swirl4: ["Swirl", "Memelintir gambar berputar dari tengah."],
  spin: ["Spin", "Memutar layer terus-menerus dengan kecepatan tertentu (rpm)."],
  circularripple2: ["Circular Ripple", "Gelombang melingkar seperti riak air."],
  wavewarp2: ["Wave Warp", "Membengkokkan gambar mengikuti gelombang."],
  rgbsep: ["RGB Separation", "Memisahkan warna merah, hijau, biru sehingga muncul efek glitch di tepi."],
  colorbalance: ["Color Balance", "Menggeser warna di area gelap, tengah, dan terang."],
  satvib: ["Saturation / Vibrance", "Mengatur kepekatan warna. Nilai saturasi minus membuat warna pudar."],
  colorize: ["Colorize", "Memberi satu nuansa warna ke seluruh gambar."],
  vignette: ["Vignette", "Menggelapkan pinggir layar supaya mata fokus ke tengah."],
  sharpen: ["Sharpen", "Mempertajam detail."],
  gaussianblur: ["Gaussian Blur", "Buram halus. Di layer mode Screen biasanya jadi efek glow."],
  lensblur2: ["Lens Blur", "Buram seperti lensa kamera."],
  lift: ["Copy Background (perkiraan)", "Mengambil tampilan di bawah layer ini, jadi efek lain di layer yang sama ikut mengenai semuanya."],
  "repeat.scatter": ["Scatter", "Menyebar banyak salinan bentuk, biasanya untuk partikel."],
  fade: ["Fade", "Muncul dan hilang secara perlahan."]
};
const PROP = {
  mag: "Kekuatan", strength: "Kekuatan", freq: "Frekuensi", frequency: "Frekuensi", angle: "Sudut", direction: "Mode arah", type: "Jenis",
  phase: "Fase", radius: "Radius", feather: "Kelembutan tepi", scale: "Skala", mirror: "Cermin", tune: "Intensitas blur", exposure: "Exposure",
  gamma: "Gamma", offset: "Offset", saturation: "Saturasi", vib: "Vibrance", lowThreshold: "Ambang bawah", highThreshold: "Ambang atas",
  invert: "Dibalik", seed: "Seed acak", evolution: "Evolusi acak", scatter: "Sebaran", rpm: "Putaran per menit", inTime: "Lama muncul",
  outTime: "Lama hilang", count: "Jumlah", location: "Posisi", rotation: "Rotasi", opacity: "Transparansi", gain: "Volume"
};
const TAGS = { shape: "Layer", nullobj: "Null object", embedScene: "Grup", audio: "Audio", text: "Teks", video: "Video", image: "Gambar", camera: "Kamera" };
const BLEND = { screen: "Screen", multiply: "Multiply", overlay: "Overlay", add: "Add", lighten: "Lighten", darken: "Darken" };

const num = v => String(v ?? "").split(",").map(x => {
  const n = Number(x);
  return x.trim() !== "" && Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : x === "true" ? "ya" : x === "false" ? "tidak" : x;
}).join(", ").slice(0, 120);
const sec = ms => (ms / 1000).toFixed(2).replace(".", ",") + " dtk";
const kids = (el, tag) => [...el.children].filter(c => !tag || c.tagName === tag);
const fxId = e => (e.getAttribute("id") || "?").replace("com.alightcreative.effects.", "");
const fxName = id => FX[id]?.[0] || id;

function easing(e) {
  if (!e) return "";
  const [kind, ...n] = e.split(" ");
  if (kind === "elastic") return "membal";
  if (kind !== "cubicBezier") return kind;
  const [x1, y1, x2, y2] = n.map(Number);
  const slowStart = y1 < .1 && x1 > .15, slowEnd = y2 > .9 && x2 < .85;
  const word = slowStart && slowEnd ? "halus di awal dan akhir" : slowStart ? "pelan di awal" : slowEnd ? "pelan di akhir" : "kurva";
  return `${word} (${n.map(v => Math.round(v * 100) / 100).join(" ")})`;
}

/* a value is either fixed or a list of keyframes; t is a fraction of the layer's length */
function param(label, el, start, end) {
  const keys = kids(el, "kf");
  if (!keys.length) return el.hasAttribute("value") ? `<div class="bp"><span>${esc(label)}</span><b>${esc(num(el.getAttribute("value")))}</b></div>` : "";
  const rows = keys.map(k => ({ t: Number(k.getAttribute("t")) || 0, v: k.getAttribute("v"), e: k.getAttribute("e") })).sort((a, b) => a.t - b.t);
  return `<div class="bp kfs"><span>${esc(label)} <em>${rows.length} keyframe</em></span><ol>${rows.map(k =>
    `<li><time>${sec(start + k.t * (end - start))}</time><b>${esc(num(k.v))}</b>${k.e ? `<small>${esc(easing(k.e))}</small>` : ""}</li>`).join("")}</ol></div>`;
}

function collect(scene, depth, out) {
  for (const el of kids(scene)) {
    if (!TAGS[el.tagName] || out.length >= 400) continue;
    out.push({ el, depth });
    if (depth < 4) kids(el, "scene").forEach(s => collect(s, depth + 1, out));
  }
  return out;
}

function layerCard({ el, depth }, i) {
  const start = Number(el.getAttribute("startTime")) || 0, end = Number(el.getAttribute("endTime")) || 0;
  const effects = kids(el, "effect"), blend = el.getAttribute("blending");
  const moves = kids(el, "transform").flatMap(t => kids(t)).concat(kids(el, "gain"))
    .map(p => param(PROP[p.tagName] || p.tagName, p, start, end)).join("");
  const name = el.getAttribute("label") || `${TAGS[el.tagName]} ${i + 1}`;
  const meta = [`${sec(start)} sampai ${sec(end)}`, TAGS[el.tagName],
    blend && "mode " + (BLEND[blend] || blend), el.getAttribute("parent") && "ikut layer induk",
    depth && "di dalam grup (waktu dihitung dari awal grup)", effects.length && effects.length + " efek"].filter(Boolean).join(", ");
  const body = effects.map(e => {
    const id = fxId(e), off = e.getAttribute("hidden") === "true";
    return `<div class="bfx"><h4>${esc(fxName(id))}${off ? " <em>dimatikan</em>" : ""}</h4>${kids(e, "property").map(p => {
      const key = p.getAttribute("name");
      return param(PROP[key] ? `${PROP[key]} (${key})` : key, p, start, end);
    }).join("")}</div>`;
  }).join("") + (moves ? `<div class="bfx"><h4>Gerak layer</h4>${moves}</div>` : "");
  return `<details class="bcard glass${depth ? " in" : ""}"><summary><strong>${esc(name)}</strong><small>${esc(meta)}</small></summary>${body || '<p class="note">Tidak ada efek atau gerakan di layer ini.</p>'}</details>`;
}

function show(xml) {
  const doc = new DOMParser().parseFromString(xml, "application/xml"), scene = doc.documentElement;
  if (doc.querySelector("parsererror") || scene.tagName !== "scene") throw new Error("Ini bukan file XML preset Alight Motion, atau filenya rusak.");
  const layers = collect(scene, 0, []);
  const used = new Map();
  layers.forEach(({ el }) => kids(el, "effect").forEach(e => used.set(fxId(e), (used.get(fxId(e)) || 0) + 1)));
  const a = n => scene.getAttribute(n);
  const facts = [["Ukuran", `${a("width")} × ${a("height")}`], ["FPS", a("fps")], ["Durasi", sec(Number(a("totalTime")) || 0)],
    ["Layer", layers.length], ["Jenis efek", used.size], ["Keyframe", scene.getElementsByTagName("kf").length]];
  box.innerHTML = `<div class="bsum glass"><strong>${esc(a("title") || "Preset tanpa judul")}</strong><dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div>
    <h3>Efek yang dipakai</h3>${used.size ? [...used].sort((x, y) => y[1] - x[1]).map(([id, n]) =>
      `<details class="bcard glass"><summary><strong>${esc(fxName(id))}</strong><small>dipakai ${n} kali</small></summary><p>${esc(FX[id]?.[1] || "Belum ada penjelasan untuk efek ini.")}</p></details>`).join("") : '<p class="note">Preset ini tidak memakai efek.</p>'}
    <h3>Layer dan pengaturannya</h3>${layers.map(layerCard).join("")}
    <p class="note">Angka diambil langsung dari file, jadi tampilannya di Alight Motion bisa memakai satuan yang sedikit berbeda. Pakai untuk belajar, lalu buat versimu sendiri.</p>`;
}

$("#bedahPick").addEventListener("click", () => file.click());
file.addEventListener("change", async () => {
  const f = file.files[0];
  if (!f) return;
  try {
    if (f.size > 5 * 1024 * 1024) throw new Error("File terlalu besar. Maksimal 5 MB.");
    show(await f.text());
  } catch (err) {
    box.innerHTML = `<div class="state error" role="alert"><h3>Tidak bisa dibedah</h3><p>${esc(err.message)}</p></div>`;
  }
  file.value = "";
});
})();
