/* =========================================================
   PANEL ADMIN
   ========================================================= */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const G = Object.fromEntries(GANGGUAN.map((g) => [g.kode, g]));
const GEJALA_MAP = Object.fromEntries(GEJALA.map((g) => [g.kode, g]));
let rows = [];

if (DB.demo) $("#demoBanner").classList.remove("hidden");

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("show"), 2800);
}
const tglID = (s) => new Date(s).toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const usia = (b) => { const t = Math.floor(b / 12), m = b % 12; return (t ? t + " th " : "") + (m ? m + " bln" : t ? "" : "0 bln"); };

/* ---------- Keamanan sesi: logout otomatis saat tidak aktif ---------- */
const BATAS_DIAM_MS = 15 * 60 * 1000;    // keluar otomatis setelah 15 menit tanpa aktivitas
const PERINGATAN_MS = 60 * 1000;         // hitung mundur peringatan 60 detik sebelum keluar
const KUNCI_AKTIF = "sp_admin_aktif";    // waktu aktivitas terakhir (hilang saat tab ditutup)
const KUNCI_IDLE = "sp_admin_idle";      // penanda untuk menampilkan pesan di halaman login
let terakhirAktif = Date.now(), penjagaSesi = null, peringatanTampil = false;

const simpanSS = (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch {} };
const bacaSS = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };

function catatAktivitas() { if (!peringatanTampil) terakhirAktif = Date.now(); }
["pointerdown", "keydown", "wheel", "touchstart", "mousemove", "scroll"].forEach((ev) =>
  document.addEventListener(ev, catatAktivitas, { passive: true, capture: true }));

function sesiKedaluwarsa() {
  const t = Number(bacaSS(KUNCI_AKTIF) || 0);
  return t > 0 && Date.now() - t >= BATAS_DIAM_MS;
}
function mulaiPenjagaSesi() {
  terakhirAktif = Date.now(); peringatanTampil = false;
  simpanSS(KUNCI_AKTIF, String(terakhirAktif));
  clearInterval(penjagaSesi);
  penjagaSesi = setInterval(periksaSesi, 1000);
}
function hentikanPenjagaSesi() {
  clearInterval(penjagaSesi); penjagaSesi = null;
  sembunyikanPeringatan();
}
function periksaSesi() {
  const diam = Date.now() - terakhirAktif;
  if (diam >= BATAS_DIAM_MS) return logoutOtomatis();
  simpanSS(KUNCI_AKTIF, String(terakhirAktif));
  const sisa = BATAS_DIAM_MS - diam;
  if (sisa <= PERINGATAN_MS) tampilkanPeringatan(Math.ceil(sisa / 1000));
}
// Tab yang kembali aktif / dipulihkan dari cache: cek waktu nyata (timer di tab latar bisa tertunda)
document.addEventListener("visibilitychange", () => { if (penjagaSesi && !document.hidden) periksaSesi(); });
window.addEventListener("pageshow", (e) => { if (e.persisted && penjagaSesi) periksaSesi(); });

function tampilkanPeringatan(detik) {
  if (!peringatanTampil) { peringatanTampil = true; $("#idleModal").classList.remove("hidden"); $("#btnTetapMasuk").focus(); }
  $("#idleSisa").textContent = detik;
}
function sembunyikanPeringatan() { peringatanTampil = false; $("#idleModal").classList.add("hidden"); }
$("#btnTetapMasuk").addEventListener("click", () => {
  sembunyikanPeringatan();
  terakhirAktif = Date.now();
  simpanSS(KUNCI_AKTIF, String(terakhirAktif));
});
$("#btnKeluarSekarang").addEventListener("click", () => keluarManual());

async function keluarManual() {
  hentikanPenjagaSesi(); simpanSS(KUNCI_AKTIF, null); simpanSS(KUNCI_IDLE, null);
  await DB.logout();
  location.reload();
}
async function logoutOtomatis() {
  hentikanPenjagaSesi(); simpanSS(KUNCI_AKTIF, null); simpanSS(KUNCI_IDLE, "1");
  await DB.logout("local");
  location.reload();
}
function tampilkanInfoLogin() {
  const pesan = bacaSS(KUNCI_IDLE) ? "Sesi berakhir karena tidak ada aktivitas. Silakan masuk kembali." : "";
  simpanSS(KUNCI_IDLE, null);
  const el = $("#loginInfo");
  el.textContent = pesan;
  el.classList.toggle("hidden", !pesan);
}

/* ---------- Auth ---------- */
async function init() {
  const user = await DB.sesi();
  if (user && sesiKedaluwarsa()) return logoutOtomatis();
  if (user) bukaDashboard(user);
  else {
    hentikanPenjagaSesi();
    $("#viewLogin").classList.remove("hidden"); $("#viewDash").classList.add("hidden"); $("#btnLogout").classList.add("hidden");
    tampilkanInfoLogin();
  }
}

$("#formLogin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#btnLogin"), err = $("#loginErr");
  btn.disabled = true; btn.textContent = "Memeriksa…";
  const r = await DB.login($("#email").value.trim(), $("#password").value);
  btn.disabled = false; btn.textContent = "Masuk";
  if (!r.ok) { err.textContent = r.error; err.classList.remove("hidden"); return; }
  err.classList.add("hidden");
  simpanSS(KUNCI_AKTIF, null);
  init();
});

$("#btnLogout").addEventListener("click", keluarManual);

async function bukaDashboard(user) {
  $("#viewLogin").classList.add("hidden");
  $("#viewDash").classList.remove("hidden");
  $("#btnLogout").classList.remove("hidden");
  $("#adminEmail").textContent = "Masuk sebagai " + (user.email || "admin");
  mulaiPenjagaSesi();
  $("#fDiag").innerHTML = `<option value="">Semua diagnosa</option>` + GANGGUAN.map((g) => `<option value="${g.kode}">${g.nama}</option>`).join("") + `<option value="-">Belum dapat dihitung</option>`;
  await muat();
}

async function muat() {
  $("#tbody").innerHTML = `<tr><td colspan="8" style="text-align:center;padding:30px;color:var(--ink-3)">Memuat…</td></tr>`;
  const r = await DB.ambilRiwayat();
  if (!r.ok) toast("Gagal memuat: " + r.error);
  rows = r.rows || [];
  if (r.ok && rows.length === 0 && !DB.demo) {
    // Bisa juga karena akun belum terdaftar di tabel admins
    $("#empty").innerHTML = `<div>🗂️</div>Belum ada riwayat konsultasi.<br><small>Jika seharusnya ada data, pastikan akun ini sudah didaftarkan di tabel <code>admins</code> (lihat panduan).</small>`;
  }
  renderStats();
  renderTabel();
}
$("#btnRefresh").addEventListener("click", muat);

/* ---------- Statistik ---------- */
function barHTML(list, total) {
  if (!total) return `<p style="color:var(--ink-3);margin:0">Belum ada data.</p>`;
  return list.map((x) => `
    <div class="bar-row">
      <div class="name">${esc(x.label)}</div>
      <div class="bar-track"><div class="bar-fill" style="--c:${x.warna};width:${(x.n / total) * 100}%"></div></div>
      <div class="val">${x.n}</div>
    </div>`).join("");
}

function renderStats() {
  const total = rows.length;
  const now = new Date();
  const bulanIni = rows.filter((r) => { const d = new Date(r.created_at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); }).length;
  const hitung = {};
  rows.forEach((r) => (hitung[r.diagnosa_kode] = (hitung[r.diagnosa_kode] || 0) + 1));
  const top = Object.entries(hitung).filter(([k]) => k !== "-").sort((a, b) => b[1] - a[1])[0];
  const rata = total ? rows.reduce((a, r) => a + Number(r.usia_bulan || 0), 0) / total : 0;

  $("#sTotal").textContent = total;
  $("#sBulan").textContent = bulanIni;
  $("#sTop").textContent = top ? G[top[0]].nama : "-";
  $("#sUsia").textContent = total ? usia(Math.round(rata)) : "-";

  $("#distBars").innerHTML = barHTML(GANGGUAN.map((g) => ({ label: g.singkat, warna: g.warna, n: hitung[g.kode] || 0 })), total);
  const L = rows.filter((r) => r.jenis_kelamin === "Laki-laki").length;
  $("#jkBars").innerHTML = barHTML([{ label: "Laki-laki", warna: "#3b82f6", n: L }, { label: "Perempuan", warna: "#ec4899", n: total - L }], total);
  const kel = [[12, 23, "1 tahun"], [24, 35, "2 tahun"], [36, 47, "3 tahun"], [48, 59, "4 tahun"], [60, 71, "5 tahun"]];
  $("#usiaBars").innerHTML = barHTML(kel.map(([a, b, l], i) => ({ label: l, warna: ["#7c5cff", "#21b6a8", "#f5b301", "#ff7a59", "#ec4899"][i], n: rows.filter((r) => r.usia_bulan >= a && r.usia_bulan <= b).length })), total);
}

/* ---------- Tabel ---------- */
function terfilter() {
  const q = $("#q").value.trim().toLowerCase();
  const d = $("#fDiag").value;
  return rows.filter((r) =>
    (!q || (r.nama_anak || "").toLowerCase().includes(q) || (r.nama_ortu || "").toLowerCase().includes(q)) &&
    (!d || r.diagnosa_kode === d));
}

function badge(kode, nama) {
  const g = G[kode];
  return `<span class="badge" style="--c:${g ? g.warna : "#8d89ad"}">${esc(g ? g.singkat : nama)}</span>`;
}

function renderTabel() {
  const list = terfilter();
  $("#empty").classList.toggle("hidden", list.length > 0);
  $("#tbody").innerHTML = list.map((r) => `
    <tr>
      <td data-l="Tanggal">${tglID(r.created_at)}</td>
      <td data-l="Nama anak"><b>${esc(r.nama_anak)}</b></td>
      <td data-l="JK">${r.jenis_kelamin === "Laki-laki" ? "L" : "P"}</td>
      <td data-l="Usia">${usia(r.usia_bulan)}</td>
      <td data-l="Orang tua">${esc(r.nama_ortu || "-")}</td>
      <td data-l="Hasil">${badge(r.diagnosa_kode, r.diagnosa_nama)}</td>
      <td data-l="Belief" class="num">${Number(r.persentase).toFixed(2).replace(".", ",")}%</td>
      <td class="act" style="text-align:right">
        <button class="btn btn-ghost btn-sm" data-detail="${r.id}">Detail</button>
        <button class="btn btn-danger btn-sm" data-hapus="${r.id}" aria-label="Hapus">🗑</button>
      </td>
    </tr>`).join("");
}
$("#q").addEventListener("input", renderTabel);
$("#fDiag").addEventListener("change", renderTabel);

$("#tbody").addEventListener("click", async (e) => {
  const d = e.target.closest("[data-detail]");
  const h = e.target.closest("[data-hapus]");
  if (d) bukaDetail(rows.find((r) => String(r.id) === d.dataset.detail));
  if (h) {
    const r = rows.find((x) => String(x.id) === h.dataset.hapus);
    if (!confirm(`Hapus riwayat konsultasi "${r.nama_anak}"? Tindakan ini tidak bisa dibatalkan.`)) return;
    const res = await DB.hapus(r.id);
    if (!res.ok) return toast("Gagal menghapus: " + res.error);
    rows = rows.filter((x) => x.id !== r.id);
    renderStats(); renderTabel(); toast("Riwayat dihapus");
  }
});

/* ---------- Detail ---------- */
function bukaDetail(r) {
  if (!r) return;
  const hasil = r.hasil || {};
  const urut = GANGGUAN.map((g) => ({ ...g, v: Number(hasil[g.kode] || 0) })).sort((a, b) => b.v - a.v);
  const label = (v) => (PILIHAN_CF.find((p) => p.nilai === Number(v)) || {}).label || v;
  const dipilih = Object.entries(r.jawaban || {}).filter(([, v]) => Number(v) > 0)
    .sort((a, b) => Number(a[0].slice(1)) - Number(b[0].slice(1)));

  $("#modalBox").innerHTML = `
    <div class="modal-head">
      <div>
        <div class="eyebrow">Detail Konsultasi</div>
        <h2>${esc(r.nama_anak)}</h2>
        <div class="child-meta" style="margin-top:6px">
          <span>${r.jenis_kelamin === "Laki-laki" ? "👦" : "👧"} ${esc(r.jenis_kelamin)}</span>
          <span>🎂 ${usia(r.usia_bulan)} (lahir ${new Date(r.tanggal_lahir + "T00:00:00").toLocaleDateString("id-ID")})</span>
          <span>👤 ${esc(r.nama_ortu || "-")}</span>
          <span>📅 ${tglID(r.created_at)}</span>
        </div>
      </div>
      <button class="x" id="closeModal" aria-label="Tutup">✕</button>
    </div>
    <div class="card" style="margin-bottom:16px">
      <h3>Hasil: ${badge(r.diagnosa_kode, r.diagnosa_nama)} ${esc(r.diagnosa_nama)} · ${Number(r.persentase).toFixed(2).replace(".", ",")}%</h3>
      <div class="bars">${urut.map((g) => `
        <div class="bar-row"><div class="name">${g.singkat}</div>
        <div class="bar-track"><div class="bar-fill" style="--c:${g.warna};width:${g.v * 100}%"></div></div>
        <div class="val">${(g.v * 100).toFixed(2).replace(".", ",")}%</div></div>`).join("")}</div>
    </div>
    <div class="card">
      <h3>Gejala yang dipilih (${dipilih.length})</h3>
      ${dipilih.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>Kode</th><th>Gejala</th><th>Jawaban</th></tr></thead><tbody>
        ${dipilih.map(([k, v]) => `<tr><td>${k}</td><td style="white-space:normal">${esc(GEJALA_MAP[k]?.teks || "")}</td><td>${label(v)}</td></tr>`).join("")}
      </tbody></table></div>` : `<p style="color:var(--ink-3);margin:0">Tidak ada gejala yang dipilih.</p>`}
    </div>`;
  $("#modal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
}
function tutupModal() { $("#modal").classList.add("hidden"); document.body.style.overflow = ""; }
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal" || e.target.closest("#closeModal")) tutupModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") tutupModal(); });

/* ---------- Ekspor Excel (.xlsx) ---------- */
const WARNA_JAWABAN = { 0.4: "D5F0EC", 0.6: "FFF1C2", 0.8: "FFD9CC", 1: "F8C9CB" };
const pucat = (hex, a = 0.78) => {
  const h = String(hex).replace("#", "");
  return [0, 2, 4].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - a) + 255 * a).toString(16).padStart(2, "0")).join("").toUpperCase();
};
const tglLokal = (s) => { const [y, m, d] = String(s || "").split("-").map(Number); return y ? new Date(y, m - 1, d) : null; };

$("#btnExport").addEventListener("click", () => {
  const list = terfilter();
  if (!list.length) return toast("Tidak ada data untuk diekspor");

  const H = { bold: true, color: "FFFFFF", fill: "6D5DFC", h: "center", v: "center", wrap: true, border: true };
  const dasar = (i, extra = {}) => ({ border: true, v: "center", ...(i % 2 ? { fill: "F8F7FF" } : {}), ...extra });
  const jumlahGejala = (r) => Object.values(r.jawaban || {}).filter((v) => Number(v) > 0).length;
  const label = (v) => (PILIHAN_CF.find((p) => p.nilai === Number(v)) || PILIHAN_CF[0]).label;

  // Sheet 1 — ringkasan riwayat
  const kepala1 = ["No", "Tanggal & Waktu", "Nama Anak", "Jenis Kelamin", "Tanggal Lahir", "Usia", "Usia (bulan)", "Nama Orang Tua",
    "Jumlah Gejala", "Diagnosa Utama", "Belief Utama", ...GANGGUAN.map((g) => g.singkat)];
  const baris1 = [kepala1.map((t) => ({ v: t, s: H }))];
  list.forEach((r, i) => {
    const ada = !!G[r.diagnosa_kode];     // false = "belum dapat dihitung" (gejala < 3 / K=1)
    baris1.push([
      { v: i + 1, s: dasar(i, { h: "center" }) },
      { v: new Date(r.created_at), s: dasar(i, { numFmt: "dd/mm/yyyy hh:mm", h: "center" }) },
      { v: r.nama_anak, s: dasar(i, { wrap: true }) },
      { v: r.jenis_kelamin, s: dasar(i, { h: "center" }) },
      { v: tglLokal(r.tanggal_lahir), s: dasar(i, { numFmt: "dd/mm/yyyy", h: "center" }) },
      { v: usia(r.usia_bulan).trim(), s: dasar(i, { h: "center" }) },
      { v: Number(r.usia_bulan), s: dasar(i, { h: "center" }) },
      { v: r.nama_ortu || "-", s: dasar(i, { wrap: true }) },
      { v: jumlahGejala(r), s: dasar(i, { h: "center" }) },
      ada ? { v: r.diagnosa_nama, s: { border: true, v: "center", bold: true, fill: pucat(G[r.diagnosa_kode].warna) } }
          : { v: r.diagnosa_nama, s: dasar(i, { color: "8D89AD", italic: true }) },
      { v: ada ? Number(r.persentase) / 100 : null, s: dasar(i, { numFmt: "0.00%", h: "center", bold: true }) },
      ...GANGGUAN.map((g) => ({ v: ada ? Number((r.hasil || {})[g.kode] || 0) : null, s: dasar(i, { numFmt: "0.00%", h: "center" }) })),
    ]);
  });

  // Sheet 2 — jawaban tiap gejala (kata keyakinan, berwarna)
  const baris2 = [["No", "Nama Anak", "Tanggal", ...GEJALA.map((g) => g.kode)].map((t) => ({ v: t, s: H }))];
  list.forEach((r, i) => {
    baris2.push([
      { v: i + 1, s: dasar(i, { h: "center" }) },
      { v: r.nama_anak, s: dasar(i, { wrap: true }) },
      { v: new Date(r.created_at), s: dasar(i, { numFmt: "dd/mm/yyyy", h: "center" }) },
      ...GEJALA.map((g) => {
        const v = Number((r.jawaban || {})[g.kode] || 0);
        return { v: label(v), s: v > 0
          ? { border: true, h: "center", v: "center", fill: WARNA_JAWABAN[v], bold: v === 1 }
          : { border: true, h: "center", v: "center", color: "B4B1CC" } };
      }),
    ]);
  });

  // Sheet 3 — daftar gejala (arti kode E1–E47)
  const baris3 = [["Kode", "Gejala"].map((t) => ({ v: t, s: H }))].concat(GEJALA.map((g, i) => [
    { v: g.kode, s: dasar(i, { h: "center", bold: true, color: "6D5DFC" }) },
    { v: g.teks, s: dasar(i, { wrap: true }) },
  ]));
  const tinggi3 = { 0: 24 };
  GEJALA.forEach((g, i) => { if (g.teks.length > 95) tinggi3[i + 1] = 30; });

  const blob = buatXlsx([
    { nama: "Riwayat Konsultasi", baris: baris1, tinggi: { 0: 30 }, bekukan: { kolom: 3, baris: 1 }, filter: true,
      lebar: [5, 18, 28, 14, 13, 11, 9, 26, 10, 38, 11, ...GANGGUAN.map((g) => (g.singkat.length > 6 ? 13 : 9))] },
    { nama: "Jawaban Gejala", baris: baris2, tinggi: { 0: 24 }, bekukan: { kolom: 2, baris: 1 }, filter: true, muatLebar: false,
      lebar: [5, 24, 12, ...GEJALA.map(() => 13.5)] },
    { nama: "Daftar Gejala", baris: baris3, tinggi: tinggi3, bekukan: { baris: 1 }, lebar: [8, 96] },
  ]);

  const d = new Date();
  const tgl = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `riwayat-konsultasi-${tgl}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast(`Excel diunduh (${list.length} data)`);
});

init();
