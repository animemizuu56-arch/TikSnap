/* Preset Alight Motion: links from a TikTok video's public comments, or pasted directly */
(() => {
"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LINK = /(?<![\w.@/-])(?:https?:\/\/)?(?:www\.)?((?:alight\.link|alightcreative\.com|drive\.google\.com|mediafire\.com|mega\.nz)\/[\w\-.~\/?#=&%+!]+)/gi;
const input = $("#presetUrl"), box = $("#presetState"), go = $("#presetGo");

function action(url) {
  const u = new URL(url);
  if (/alight/.test(u.hostname)) return ["Buka di Alight Motion", url];
  if (u.hostname === "drive.google.com") {
    const id = /\/file\/d\/([\w-]+)/.exec(u.pathname)?.[1];
    return id ? ["Download preset", "https://drive.google.com/uc?export=download&id=" + id] : ["Buka Google Drive", url];
  }
  return [u.hostname.includes("mega") ? "Buka MEGA" : "Buka MediaFire", url];
}
function message(title, text) {
  box.innerHTML = `<div class="state"><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;
}
function show(links, info) {
  if (!links.length) return message("Belum ketemu link preset", info + " Coba salin linknya dari komentar lalu tempel di sini.");
  box.innerHTML = `<p class="note">${esc(info)}</p><ul class="list">${links.map(l => {
    const [label, href] = action(l.url);
    return `<li class="preset-item glass"><strong>${esc(l.url.replace("https://", ""))}</strong>${l.comment ? `<small>${l.by_creator ? "Dari pembuat video: " : ""}${esc(l.comment)}</small>` : ""}<div class="row"><a class="btn primary" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a><button type="button" class="btn" data-copy="${esc(l.url)}">Salin link</button></div></li>`;
  }).join("")}</ul>`;
}

$("#presetForm").addEventListener("submit", async e => {
  e.preventDefault();
  const value = input.value.trim();
  const direct = [...new Set([...value.matchAll(LINK)].map(m => "https://" + m[1].replace(/[.,!?#&]+$/, "")))];
  if (direct.length) return show(direct.map(url => ({ url })), `${direct.length} link preset siap dibuka.`);
  const video = value.match(/(?:https?:\/\/)?(?:[\w-]+\.)?tiktok\.com\/\S+/i)?.[0];
  if (!video) return message("Tautan belum dikenali", "Tempel link video TikTok atau link preset (Alight, Google Drive, MediaFire, MEGA).");
  go.disabled = true;
  box.innerHTML = `<p class="note">Membaca komentar publik…</p><div class="bar busy progress"><i></i></div>`;
  try {
    const r = await fetch("/api/preset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: video }), signal: AbortSignal.timeout(60000) });
    const data = await r.json().catch(() => null);
    if (!r.ok || !data) throw new Error(data?.error?.message || "Server bermasalah. Coba lagi.");
    show(data.links, `${data.scanned} komentar diperiksa, ${data.links.length} link preset ditemukan.`);
  } catch (err) {
    message("Belum berhasil", err.name === "TimeoutError" ? "Waktu permintaan habis. Coba lagi." : err.message);
  } finally {
    go.disabled = false;
  }
});
$("#presetPaste").addEventListener("click", async () => {
  try { input.value = (await navigator.clipboard.readText()).trim(); } catch { /* blocked: paste by hand */ }
  input.focus();
});
box.addEventListener("click", async e => {
  const btn = e.target.closest("[data-copy]");
  if (!btn) return;
  try { await navigator.clipboard.writeText(btn.dataset.copy); btn.textContent = "Tersalin"; } catch { btn.textContent = "Salin manual"; }
});
})();
