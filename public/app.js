/* ================= STATE ================= */
let token = localStorage.getItem("smb_token") || null;
let currentUser = null;
let classesCache = [];
let studentsCache = [];
let html5QrCode = null;
let lastScanCode = null, lastScanAt = 0;
let scanFeedItems = [];

/* ================= ICONS & EMPTY STATES ================= */
const ICONS = {
  users: '<path d="M12 8a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path d="M5 19c0-3.8 3-6.5 7-6.5s7 2.7 7 6.5"/>',
  classes: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  camera: '<path d="M4 8V5a1 1 0 0 1 1-1h3M20 8V5a1 1 0 0 0-1-1h-3M4 16v3a1 1 0 0 0 1 1h3M20 16v3a1 1 0 0 1-1 1h-3M7 12h10"/>',
  card: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4M10 10v4M13 10v4M16 10v4"/>',
  chart: '<path d="M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-7"/>',
  search: '<circle cx="10" cy="10" r="6.5"/><path d="M19 19l-4.5-4.5"/>',
  accounts: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 8.5c1.8.3 3 1.7 3 3.5M17 14c1.8.4 3 1.7 3 3.5"/>',
  edit: '<path d="M14.2 3.8a1.7 1.7 0 0 1 2.4 2.4L6.5 16.3 3 17l.7-3.5 10.5-9.7Z"/>',
  trash: '<path d="M4 6h16M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6M6 6l1 13.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 6"/>'
};
function icon(name, size = 16) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ""}</svg>`;
}
function compressImageToBase64(file, maxDim = 800, quality = 0.86) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > h && w > maxDim) { h = Math.round(h * maxDim / w); w = maxDim; }
        else if (h >= w && h > maxDim) { w = Math.round(w * maxDim / h); h = maxDim; }
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Gagal membaca gambar."));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error("Gagal membaca file."));
    reader.readAsDataURL(file);
  });
}
function initials(nama) { return (nama || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase(); }
function esc(str) {
  if (str === null || str === undefined) return "";
  return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function emptyState(iconName, title, desc, actionHtml = "") {
  return `<div class="empty">
    <div class="empty-badge">${icon(iconName, 24)}</div>
    <h3>${title}</h3>
    <p>${desc}</p>
    ${actionHtml}
  </div>`;
}

/* ================= API HELPER ================= */
async function api(path, method = "GET", body) {
  const res = await fetch(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = {};
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) {
    const err = new Error(data.error || "Terjadi kesalahan.");
    err.data = data;
    throw err;
  }
  return data;
}

/* ================= AUTH ================= */
async function tryAutoLogin() {
  if (!token) return showLogin();
  try {
    const { user } = await api("/api/auth/me");
    currentUser = user;
    await enterApp();
  } catch (e) {
    localStorage.removeItem("smb_token"); token = null;
    showLogin();
  }
}
function showLogin() {
  document.getElementById("loginScreen").style.display = "flex";
  document.getElementById("app").classList.remove("active");
}
async function doLogin() {
  passwordBawaan = [...document.querySelectorAll("#loginScreen input[type=password]")].some(i => i.value === "admin123");
  const u = document.getElementById("loginUser").value.trim();
  const p = document.getElementById("loginPass").value;
  const errBox = document.getElementById("loginErr");
  errBox.style.display = "none";
  if (!u || !p) { errBox.textContent = "Isi username dan password."; errBox.style.display = "block"; return; }
  try {
    const data = await api("/api/auth/login", "POST", { username: u, password: p });
    token = data.token; localStorage.setItem("smb_token", token);
    currentUser = data.user;
    document.getElementById("loginUser").value = ""; document.getElementById("loginPass").value = "";
    await enterApp();
  } catch (e) {
    errBox.textContent = e.message; errBox.style.display = "block";
  }
}
function doLogout() {
  stopScanner();
  token = null; currentUser = null;
  localStorage.removeItem("smb_token");
  showLogin();
}
function openGantiPasswordModal() {
  openModal(`
    <h3>Ganti Password</h3>
    <div class="field"><label>Password lama</label><input id="fPassLama" type="password" placeholder="Password saat ini"></div>
    <div class="field"><label>Password baru</label><input id="fPassBaru" type="password" placeholder="Minimal 4 karakter"></div>
    <div class="field"><label>Ulangi password baru</label><input id="fPassBaru2" type="password" placeholder="Ketik ulang password baru"></div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button class="btn btn-primary" onclick="simpanGantiPassword()">Simpan</button>
    </div>`);
}
async function simpanGantiPassword() {
  const oldPassword = document.getElementById("fPassLama").value;
  const newPassword = document.getElementById("fPassBaru").value;
  const confirmPassword = document.getElementById("fPassBaru2").value;
  if (!oldPassword || !newPassword) { showToast("Isi semua field dulu.", "err"); return; }
  if (newPassword !== confirmPassword) { showToast("Password baru tidak sama dengan konfirmasi.", "err"); return; }
  try {
    await api("/api/auth/password", "PUT", { oldPassword, newPassword });
    closeModal();
    showToast("Password berhasil diganti.");
  } catch (e) { showToast(e.message, "err"); }
}
async function enterApp() {
  document.getElementById("loginScreen").style.display = "none";
  document.getElementById("app").classList.add("active");
  renderNav();
  document.getElementById("whoBox").innerHTML =
    `${esc(currentUser.nama || currentUser.username)} <span class="badge-role ${currentUser.role === "admin" ? "badge-admin" : "badge-pengurus"}">${currentUser.role}</span>`;
  document.getElementById("gantiPassBtn").style.display = currentUser.role === "admin" ? "block" : "none";
  goTo("ringkasan");
}

/* ================= NAV ================= */
const PAGES = [
  { key: "ringkasan", label: "Ringkasan", roles: ["pengurus", "admin"], icon: '<path d="M3 12h4v7H3zM10 7h4v12h-4zM17 3h4v16h-4z"/>' },
  { key: "scan", label: "Scan Absen", roles: ["pengurus"], icon: '<path d="M4 8V5a1 1 0 0 1 1-1h3M20 8V5a1 1 0 0 0-1-1h-3M4 16v3a1 1 0 0 0 1 1h3M20 16v3a1 1 0 0 1-1 1h-3M7 12h10"/>' },
  { key: "siswa", label: "Data Siswa", roles: ["pengurus"], icon: '<circle cx="12" cy="8" r="3.2"/><path d="M5 20c0-3.8 3-6.5 7-6.5s7 2.7 7 6.5"/>' },
  { key: "kelas", label: "Kelas", roles: ["pengurus", "admin"], icon: '<path d="M4 6h16M4 12h16M4 18h10"/>' },
  { key: "sesi", label: "Sesi Absen", roles: ["pengurus", "admin"], icon: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>' },
  { key: "kartu", label: "Kartu Absen", roles: ["pengurus"], icon: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4M10 10v4M13 10v4M16 10v4"/>' },
  { key: "rekap", label: "Rekap", roles: ["pengurus"], icon: '<path d="M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-7"/>' },
  { key: "wa", label: "WhatsApp", roles: ["pengurus"], icon: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/>' },
  { key: "akun", label: "Kelola Akun", roles: ["admin"], icon: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 8.5c1.8.3 3 1.7 3 3.5M17 14c1.8.4 3 1.7 3 3.5"/>' },
  { key: "pengurus-data", label: "Data Pengurus", roles: ["admin"], icon: '<circle cx="12" cy="8" r="3.2"/><path d="M5 20c0-3.8 3-6.5 7-6.5s7 2.7 7 6.5"/>' },
  { key: "pengurus-scan", label: "Scan Absen Pengurus", roles: ["admin"], icon: '<path d="M4 8V5a1 1 0 0 1 1-1h3M20 8V5a1 1 0 0 0-1-1h-3M4 16v3a1 1 0 0 0 1 1h3M20 16v3a1 1 0 0 1-1 1h-3M7 12h10"/>' },
  { key: "pengurus-kartu", label: "Kartu Absen Pengurus", roles: ["admin"], icon: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4M10 10v4M13 10v4M16 10v4"/>' },
  { key: "pengurus-rekap", label: "Rekap Pengurus", roles: ["admin"], icon: '<path d="M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-7"/>' },
  { key: "login-history", label: "Riwayat Login", roles: ["admin"], icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>' },
  { key: "pengaturan", label: "Pengaturan", roles: ["admin"], icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.04 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.04H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.04-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.56 1.04H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.04Z"/>' }
];
function renderNav() {
  const nav = document.getElementById("navBtns");
  const items = PAGES.filter(p => currentUser && p.roles.includes(currentUser.role));
  nav.innerHTML = items.map(p => `
    <button class="nav-btn" data-key="${p.key}" onclick="goTo('${p.key}')">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${p.icon}</svg>
      ${p.label}
    </button>`).join("");
}
function toggleMobileNav() {
  document.getElementById("sidebar").classList.toggle("mobile-open");
  document.getElementById("navOverlay").classList.toggle("active");
}
function closeMobileNav() {
  document.getElementById("sidebar").classList.remove("mobile-open");
  document.getElementById("navOverlay").classList.remove("active");
}
async function goTo(key) {
  const def = PAGES.find(p => p.key === key);
  if (!currentUser || !def || !def.roles.includes(currentUser.role)) return;
  if (key !== "scan") stopScanner();
  closeMobileNav();
  document.querySelectorAll(".page").forEach(el => el.classList.toggle("active", el.dataset.page === key));
  document.querySelectorAll(".nav-btn").forEach(el => el.classList.toggle("active", el.dataset.key === key));
  try {
    if (key === "ringkasan") await renderRingkasan();
    if (key === "siswa") await renderSiswa();
    if (key === "kelas") await renderKelas();
    if (key === "sesi") await renderSesi();
    if (key === "scan") await renderScan();
    if (key === "kartu") await renderKartu();
    if (key === "rekap") await renderRekap();
    if (key === "wa") await renderWa();
    if (key === "akun") await renderAkun();
    if (key === "pengurus-data") await renderPengurusData();
    if (key === "pengurus-scan") await renderPengurusScan();
    if (key === "pengurus-kartu") await renderPengurusKartu();
    if (key === "pengurus-rekap") await renderPengurusRekap();
    if (key === "login-history") await renderLoginHistory();
    if (key === "pengaturan") await renderPengaturan();
  } catch (e) { showToast(e.message, "err"); }
}

/* ================= HELPERS ================= */
function kelasName(id) { const k = classesCache.find(c => c.id === id); return k ? k.nama : "—"; }
function studentById(id) { return studentsCache.find(s => s.id === id); }
function fmtDate(iso) { const d = new Date(iso + "T00:00:00"); return d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); }
function fmtTime(iso) { if (!iso) return "—"; return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }); }
function fmtDateTime(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) + ", " + d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}
function fmtTgl(iso) { if (!iso) return "—"; return new Date(iso + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }); }
function hitungUmur(iso) {
  if (!iso) return null;
  const dob = new Date(iso + "T00:00:00"); const now = new Date();
  let umur = now.getFullYear() - dob.getFullYear();
  const belumUlangTahun = (now.getMonth() < dob.getMonth()) || (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate());
  if (belumUlangTahun) umur--;
  return umur;
}
function genderLabel(g) { return g === "L" ? "Laki-laki" : g === "P" ? "Perempuan" : "—"; }

let toastTimer;
function showToast(msg, kind) {
  document.querySelectorAll(".toast").forEach(t => t.remove());
  const t = document.createElement("div");
  t.className = "toast" + (kind === "err" ? " err" : kind === "warn" ? " warn" : "");
  t.textContent = (kind === "err" ? "⚠️ " : kind === "warn" ? "⏰ " : "✓ ") + msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2800);
}
function closeModal() { document.getElementById("modalBg").classList.remove("active"); }
function openModal(html) { document.getElementById("modalBody").innerHTML = html; document.getElementById("modalBg").classList.add("active"); }

async function refreshClasses() { classesCache = (await api("/api/classes")).classes; return classesCache; }
async function refreshStudents() { studentsCache = (await api("/api/students")).students; return studentsCache; }
async function fillKelasSelects() {
  await refreshClasses();
  const siswaClasses = classesCache.filter(c => c.tipe !== "pengurus");
  const opts = siswaClasses.map(c => `<option value="${c.id}">${esc(c.nama)}</option>`).join("");
  const a = document.getElementById("siswaKelasFilter"); if (a) a.innerHTML = `<option value="">Semua kelas</option>${opts}`;
  const b = document.getElementById("rekapKelasFilter"); if (b) b.innerHTML = `<option value="">Semua kelas</option>${opts}`;
}

/* ================= RINGKASAN ================= */
async function renderRingkasan() {
  if (currentUser.role === "admin") { await renderRingkasanAdmin(); await renderUlangTahun(); return; }
  await renderRingkasanPengurus();
  await renderHariIni();
}
function drawTrendChart(last6, counts) {
  const max = Math.max(1, ...counts);
  document.getElementById("trendChart").innerHTML = `
    <div style="display:flex;align-items:flex-end;gap:16px;height:140px;padding-top:10px;">
      ${last6.map((s, i) => {
        const cnt = counts[i]; const h = Math.max(6, Math.round((cnt / max) * 110));
        return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;">
          <div style="font-size:12px;font-weight:700;color:var(--maroon);">${cnt}</div>
          <div style="width:100%;max-width:38px;height:${h}px;background:linear-gradient(180deg,var(--gold),var(--maroon));border-radius:6px 6px 3px 3px;"></div>
          <div style="font-size:10.5px;color:var(--ink-soft);text-align:center;">${new Date(s.tanggal + "T00:00:00").toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit" })}</div>
        </div>`;
      }).join("")}
    </div>`;
}

/* ---- Ringkasan untuk Pengurus: fokus data siswa ---- */
async function renderRingkasanPengurus() {
  document.getElementById("adminExtra").innerHTML = "";
  await refreshStudents();
  const sessions = (await api("/api/sessions")).sessions.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const totalSesi = sessions.length;
  const sesiTerakhir = sessions[sessions.length - 1];
  let hadirTerakhir = 0;
  if (sesiTerakhir) {
    const att = (await api(`/api/sessions/${sesiTerakhir.id}/attendance`)).attendance;
    hadirTerakhir = att.filter(a => a.status === "hadir").length;
  }
  const act = sessions.find(s => s.status === "aktif");
  document.getElementById("statGrid").innerHTML = `
    <div class="stat-card"><div class="stat-icon">${icon("users")}</div><div class="num">${studentsCache.length}</div><div class="label">Siswa terdaftar</div></div>
    <div class="stat-card"><div class="stat-icon">${icon("calendar")}</div><div class="num">${totalSesi}</div><div class="label">Total sesi tercatat</div></div>
    <div class="stat-card"><div class="stat-icon">${icon("chart")}</div><div class="num">${sesiTerakhir ? hadirTerakhir : "–"}</div><div class="label">Hadir sesi terakhir</div></div>
    <div class="stat-card"><div class="stat-icon">${icon("camera")}</div><div class="num" style="color:${act ? 'var(--green)' : 'var(--clay)'}">${act ? "AKTIF" : "TUTUP"}</div><div class="label">Status sesi hari ini</div></div>
  `;
  const last6 = sessions.slice(-6);
  if (last6.length === 0) {
    document.getElementById("trendChart").innerHTML = emptyState("chart", "Belum ada tren", "Buka sesi pertama di tab Sesi Absen untuk mulai melihat grafik kehadiran.");
    return;
  }
  const counts = await Promise.all(last6.map(async s => (await api(`/api/sessions/${s.id}/attendance`)).attendance.filter(a => a.status === "hadir").length));
  drawTrendChart(last6, counts);
}

/* ---- Ringkasan untuk Admin: fokus data pengurus + aktivitas login ---- */
async function renderRingkasanAdmin() {
  document.getElementById("adminExtra").innerHTML = "";
  const [pengurusData, sessionsData] = await Promise.all([
    api("/api/pengurus").catch(() => ({ pengurus: [] })),
    api("/api/sessions")
  ]);
  const sessions = sessionsData.sessions.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const totalSesi = sessions.length;
  const sesiTerakhir = sessions[sessions.length - 1];
  let hadirTerakhir = 0;
  if (sesiTerakhir) {
    const att = (await api(`/api/sessions/${sesiTerakhir.id}/pengurus-attendance`)).attendance;
    hadirTerakhir = att.filter(a => a.status === "hadir").length;
  }
  const act = sessions.find(s => s.status === "aktif");
  document.getElementById("statGrid").innerHTML = `
    <div class="stat-card"><div class="stat-icon">${icon("accounts")}</div><div class="num">${pengurusData.pengurus.length}</div><div class="label">Pengurus terdaftar</div></div>
    <div class="stat-card"><div class="stat-icon">${icon("calendar")}</div><div class="num">${totalSesi}</div><div class="label">Total sesi tercatat</div></div>
    <div class="stat-card"><div class="stat-icon">${icon("chart")}</div><div class="num">${sesiTerakhir ? hadirTerakhir : "–"}</div><div class="label">Hadir pengurus sesi terakhir</div></div>
    <div class="stat-card"><div class="stat-icon">${icon("camera")}</div><div class="num" style="color:${act ? 'var(--green)' : 'var(--clay)'}">${act ? "AKTIF" : "TUTUP"}</div><div class="label">Status sesi hari ini</div></div>
  `;
  const last6 = sessions.slice(-6);
  if (last6.length === 0) {
    document.getElementById("trendChart").innerHTML = emptyState("chart", "Belum ada tren", "Tren kehadiran pengurus akan muncul setelah ada sesi & scan.");
  } else {
    const counts = await Promise.all(last6.map(async s => (await api(`/api/sessions/${s.id}/pengurus-attendance`)).attendance.filter(a => a.status === "hadir").length));
    drawTrendChart(last6, counts);
  }

  const historyData = await api("/api/login-history").catch(() => ({ history: [] }));
  const recentLogins = historyData.history.slice(0, 5);
  document.getElementById("adminExtra").innerHTML = `
    <div class="card" style="margin-top:22px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h3 style="font-size:15px;">Login terbaru</h3>
        <a style="font-size:12.5px;color:var(--maroon);cursor:pointer;font-weight:600;" onclick="goTo('login-history')">Lihat semua →</a>
      </div>
      ${recentLogins.length === 0 ? `<p style="font-size:13px;color:var(--ink-soft);">Belum ada riwayat login.</p>` :
        recentLogins.map(h => `
          <div class="scan-feed-item">
            <div class="scan-avatar">${initials(h.nama || h.username)}</div>
            <div><b>${esc(h.nama || h.username)}</b> <span class="badge-role ${h.role === 'admin' ? 'badge-admin' : 'badge-pengurus'}" style="margin-left:4px;">${h.role}</span><br>
            <span style="font-size:11.5px;color:var(--ink-soft);">${esc(h.device || '—')} · ${esc(h.lokasi || '—')}</span></div>
            <div class="time">${fmtDateTime(h.waktu)}</div>
          </div>`).join("")}
    </div>`;
}

/* ================= SISWA ================= */
async function renderSiswa() {
  await fillKelasSelects();
  await refreshStudents();
  const q = (document.getElementById("siswaSearch").value || "").toLowerCase();
  const kf = document.getElementById("siswaKelasFilter").value;
  const gf = document.getElementById("siswaGenderFilter").value;
  let list = studentsCache.filter(s => s.nama.toLowerCase().includes(q) && (!kf || s.kelas_id === kf) && (!gf || s.gender === gf));
  list = list.sort((a, b) => a.nama.localeCompare(b.nama));
  const container = document.getElementById("siswaTableWrap");
  if (studentsCache.length === 0) { container.innerHTML = emptyState("users", "Belum ada siswa", "Tambahkan siswa pertama untuk mulai membuat kartu QR."); return; }
  if (list.length === 0) { container.innerHTML = emptyState("search", "Tidak ditemukan", "Coba ubah pencarian atau filter."); return; }
  container.innerHTML = `<table>
    <thead><tr><th style="width:1%;"></th><th>Nama</th><th>Kelas</th><th>Gender</th><th>Tanggal Lahir</th><th>Alamat</th><th>Kode Unik</th><th>Ortu / Kontak</th><th style="width:1%;"></th></tr></thead>
    <tbody>${list.map(s => `
      <tr>
        <td style="width:1%;">${s.foto ? `<img class="table-avatar" src="${s.foto}" alt="">` : `<span class="table-avatar">${initials(s.nama)}</span>`}</td>
        <td>${esc(s.nama)}</td><td>${kelasName(s.kelas_id)}</td>
        <td>${s.gender ? `<span class="pill ${s.gender === 'L' ? 'pill-gold' : 'pill-amber'}">${genderLabel(s.gender)}</span>` : "—"}</td>
        <td>${fmtTgl(s.tanggal_lahir)}${s.tanggal_lahir ? ` <span style="color:var(--ink-soft);font-size:11.5px;">(${hitungUmur(s.tanggal_lahir)} th)</span>` : ""}</td>
        <td style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(s.alamat || '')}">${esc(s.alamat || "—")}</td>
        <td class="mono">${s.barcode_value}</td><td>${esc(s.ortu || "—")}</td>
        <td style="width:1%;text-align:right;white-space:nowrap;">
          <button class="icon-btn" title="Edit" onclick="openStudentModal('${s.id}')">${icon("edit",14)}</button>
          <button class="icon-btn" title="Hapus" onclick="hapusSiswa('${s.id}')">${icon("trash",14)}</button>
        </td>
      </tr>`).join("")}</tbody></table>`;
}
function openStudentModal(id) {
  const s = id ? studentById(id) : null;
  const siswaClasses = classesCache.filter(c => c.tipe !== "pengurus");
  if (siswaClasses.length === 0) { showToast("Buat kelas untuk siswa dulu sebelum menambah siswa.", "err"); goTo("kelas"); return; }
  pendingFoto = undefined;
  pendingFotoPosisi = (s && s.foto_posisi) || "center";
  pendingFotoZoom = (s && s.foto_zoom) || 100;
  const opts = siswaClasses.map(c => `<option value="${c.id}" ${s && s.kelas_id === c.id ? 'selected' : ''}>${esc(c.nama)}</option>`).join("");
  const previewHtml = s && s.foto ? `<img src="${s.foto}" alt="" style="${fotoStyle(pendingFotoPosisi, pendingFotoZoom)}">` : initials(s ? s.nama : "?");
  openModal(`
    <h3>${s ? "Edit Siswa" : "Tambah Siswa"}</h3>
    <div class="field" style="text-align:center;">
      <div class="table-avatar" id="fFotoPreview" style="width:72px;height:72px;font-size:22px;margin:0 auto 8px;">${previewHtml}</div>
      <label style="text-align:center;">Foto (opsional)</label>
      <input id="fFoto" type="file" accept="image/*" onchange="handleFotoSelect(event)">
      ${posisiPickerHtml("fFotoPreview", pendingFotoPosisi, "student")}
      ${zoomPickerHtml("fFotoPreview", pendingFotoZoom, "student")}
    </div>
    <div class="field"><label>Nama lengkap</label><input id="fNama" value="${esc(s ? s.nama : '')}" placeholder="Nama siswa"></div>
    <div class="field"><label>Kelas</label><select id="fKelas">${opts}</select></div>
    <div class="field-row">
      <div class="field"><label>Tanggal lahir</label><input id="fTglLahir" type="date" value="${s && s.tanggal_lahir ? s.tanggal_lahir : ''}"></div>
      <div class="field"><label>Gender</label>
        <select id="fGender">
          <option value="">Pilih</option>
          <option value="L" ${s && s.gender === 'L' ? 'selected' : ''}>Laki-laki</option>
          <option value="P" ${s && s.gender === 'P' ? 'selected' : ''}>Perempuan</option>
        </select>
      </div>
    </div>
    <div class="field"><label>No. WA anak (opsional)</label><input id="fNoHp" inputmode="tel" value="${esc(s ? s.no_hp || '' : '')}" placeholder="08xxxxxxxxxx"></div>
    <div class="field"><label>Kontak orang tua (opsional)</label><input id="fOrtu" value="${esc(s ? s.ortu || '' : '')}" placeholder="No. HP / nama"></div>
    <div class="field"><label>Alamat (opsional)</label><input id="fAlamat" value="${esc(s ? s.alamat || '' : '')}" placeholder="Alamat rumah"></div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button class="btn btn-primary" onclick="simpanSiswa('${s ? s.id : ''}')">Simpan</button>
    </div>`);
}
/* ---- Posisi & zoom crop foto — dipakai siswa & pengurus ---- */
function posisiCss(pos) { return pos === "top" ? "center top" : pos === "bottom" ? "center bottom" : "center center"; }
function fotoStyle(pos, zoom) { return `object-position:${posisiCss(pos)};transform:scale(${(zoom || 100) / 100});transform-origin:center;`; }
function posisiPickerHtml(previewId, current, ns) {
  const opts = [["top", "Atas"], ["center", "Tengah"], ["bottom", "Bawah"]];
  return `<div class="posisi-picker" id="posisiPicker_${ns}">
    ${opts.map(([v, l]) => `<button type="button" class="posisi-btn ${current === v ? 'active' : ''}" data-v="${v}" onclick="setFotoPosisi('${ns}','${previewId}','${v}')">${l}</button>`).join("")}
  </div>`;
}
function zoomPickerHtml(previewId, current, ns) {
  const opts = [[100, "Pas"], [120, "Sedang"], [145, "Dekat"]];
  return `<div class="posisi-picker" id="zoomPicker_${ns}" style="margin-top:4px;">
    ${opts.map(([v, l]) => `<button type="button" class="posisi-btn ${current === v ? 'active' : ''}" data-v="${v}" onclick="setFotoZoom('${ns}','${previewId}',${v})">${l}</button>`).join("")}
  </div>`;
}
function setFotoPosisi(ns, previewId, val) {
  if (ns === "student") pendingFotoPosisi = val; else pendingPengurusFotoPosisi = val;
  const picker = document.getElementById(`posisiPicker_${ns}`);
  if (picker) picker.querySelectorAll(".posisi-btn").forEach(b => b.classList.toggle("active", b.dataset.v === val));
  const img = document.querySelector(`#${previewId} img`);
  if (img) img.style.objectPosition = posisiCss(val);
}
function setFotoZoom(ns, previewId, val) {
  if (ns === "student") pendingFotoZoom = val; else pendingPengurusFotoZoom = val;
  const picker = document.getElementById(`zoomPicker_${ns}`);
  if (picker) picker.querySelectorAll(".posisi-btn").forEach(b => b.classList.toggle("active", Number(b.dataset.v) === val));
  const img = document.querySelector(`#${previewId} img`);
  if (img) img.style.transform = `scale(${val / 100})`;
}
let pendingFoto, pendingFotoPosisi = "center", pendingFotoZoom = 100;
async function handleFotoSelect(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    pendingFoto = await compressImageToBase64(file);
    document.getElementById("fFotoPreview").innerHTML = `<img src="${pendingFoto}" alt="" style="${fotoStyle(pendingFotoPosisi, pendingFotoZoom)}">`;
  } catch (err) { showToast("Gagal memproses foto.", "err"); }
}
async function simpanSiswa(id) {
  const nama = document.getElementById("fNama").value.trim();
  const kelasId = document.getElementById("fKelas").value;
  const ortu = document.getElementById("fOrtu").value.trim();
  const tanggalLahir = document.getElementById("fTglLahir").value || null;
  const gender = document.getElementById("fGender").value || null;
  const alamat = document.getElementById("fAlamat").value.trim();
  if (!nama) { showToast("Nama tidak boleh kosong.", "err"); return; }
  const payload = { noHp: document.getElementById("fNoHp").value.trim(), nama, kelasId, ortu, tanggalLahir, gender, alamat, fotoPosisi: pendingFotoPosisi, fotoZoom: pendingFotoZoom };
  if (pendingFoto !== undefined) payload.foto = pendingFoto;
  try {
    if (id) await api(`/api/students/${id}`, "PUT", payload);
    else await api("/api/students", "POST", payload);
    closeModal(); await renderSiswa();
    showToast("Data siswa disimpan.");
  } catch (e) { showToast(e.message, "err"); }
}
function downloadSiswaCSV() {
  fetch("/api/students/csv", { headers: { Authorization: "Bearer " + token } })
    .then(r => r.blob())
    .then(blob => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "data-siswa.csv"; a.click();
    })
    .catch(() => showToast("Gagal mengunduh data siswa.", "err"));
}
async function hapusSiswa(id) {
  if (!confirm("Hapus siswa ini? Riwayat absensinya juga akan terhapus.")) return;
  await api(`/api/students/${id}`, "DELETE");
  await renderSiswa();
  showToast("Siswa dihapus.");
}

/* ================= KELAS ================= */
async function renderKelas() {
  await refreshClasses();
  await refreshStudents();
  if (currentUser.role === "admin") await refreshPengurus();
  const el = document.getElementById("kelasTableWrap");
  if (classesCache.length === 0) { el.innerHTML = emptyState("classes", "Belum ada kelas", "Tambahkan kelompok usia, misalnya Kelas 2 – 4."); return; }
  el.innerHTML = `<table><thead><tr><th>Nama Kelas</th><th>Untuk</th><th>Jumlah Anggota</th><th style="width:1%;"></th></tr></thead><tbody>
    ${classesCache.map(c => {
      let jumlah;
      if (c.tipe === "pengurus") {
        jumlah = currentUser.role === "admin" ? pengurusCache.filter(p => p.kelas_id === c.id).length : `<span style="color:var(--ink-soft);font-size:12px;">khusus admin</span>`;
      } else {
        jumlah = studentsCache.filter(s => s.kelas_id === c.id).length;
      }
      return `<tr><td>${esc(c.nama)}</td>
      <td><span class="pill ${c.tipe === 'pengurus' ? 'pill-gold' : 'pill-green'}">${c.tipe === 'pengurus' ? 'Pengurus' : 'Siswa'}</span></td>
      <td>${jumlah}</td>
      <td style="width:1%;text-align:right;white-space:nowrap;"><button class="icon-btn" onclick="openKelasModal('${c.id}')">${icon("edit",14)}</button>
      <button class="icon-btn" onclick="hapusKelas('${c.id}')">${icon("trash",14)}</button></td></tr>`;
    }).join("")}
  </tbody></table>`;
}
function openKelasModal(id) {
  const c = id ? classesCache.find(x => x.id === id) : null;
  openModal(`<h3>${c ? "Edit Kelas" : "Tambah Kelas"}</h3>
    <div class="field"><label>Nama kelas / tingkatan</label><input id="fKelasNama" value="${esc(c ? c.nama : '')}" placeholder="mis. Kelas 2 – 4"></div>
    <div class="field"><label>Kelas ini untuk</label>
      <select id="fKelasTipe">
        <option value="siswa" ${!c || c.tipe !== 'pengurus' ? 'selected' : ''}>Siswa (anak-anak)</option>
        <option value="pengurus" ${c && c.tipe === 'pengurus' ? 'selected' : ''}>Pengurus</option>
      </select>
    </div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Batal</button>
    <button class="btn btn-primary" onclick="simpanKelas('${c ? c.id : ''}')">Simpan</button></div>`);
}
async function simpanKelas(id) {
  const nama = document.getElementById("fKelasNama").value.trim();
  const tipe = document.getElementById("fKelasTipe").value;
  if (!nama) { showToast("Nama kelas tidak boleh kosong.", "err"); return; }
  try {
    if (id) await api(`/api/classes/${id}`, "PUT", { nama, tipe });
    else await api("/api/classes", "POST", { nama, tipe });
    closeModal(); await renderKelas(); await fillKelasSelects();
    showToast("Kelas disimpan.");
  } catch (e) { showToast(e.message, "err"); }
}
async function hapusKelas(id) {
  if (!confirm("Hapus kelas ini?")) return;
  try { await api(`/api/classes/${id}`, "DELETE"); await renderKelas(); await fillKelasSelects(); }
  catch (e) { showToast(e.message, "err"); }
}

/* ================= SESI ================= */
async function bukaSesiBaru() {
  try { await api("/api/sessions", "POST"); await renderSesi(); showToast("Sesi hari ini dibuka. Siap untuk scan."); }
  catch (e) { showToast(e.message, "err"); }
}
async function tutupSesi(id) { await api(`/api/sessions/${id}/tutup`, "PUT"); await renderSesi(); }
async function bukaKembali(id) { await api(`/api/sessions/${id}/buka`, "PUT"); await renderSesi(); }
async function hapusSesi(id) {
  if (!confirm("Hapus sesi ini beserta data absensinya?")) return;
  await api(`/api/sessions/${id}`, "DELETE"); await renderSesi();
}
async function simpanCutoff() {
  const val = document.getElementById("cutoffInput").value;
  if (!val) { showToast("Pilih jam terlebih dahulu.", "err"); return; }
  try { await api("/api/settings", "PUT", { cutoffTime: val }); showToast("Batas jam hadir disimpan: " + val); }
  catch (e) { showToast(e.message, "err"); }
}
async function renderSesi() {
  const settings = await api("/api/settings");
  document.getElementById("cutoffInput").value = settings.cutoffTime;
  const sessions = (await api("/api/sessions")).sessions;
  const el = document.getElementById("sesiTableWrap");
  if (sessions.length === 0) { el.innerHTML = emptyState("calendar", "Belum ada sesi", 'Klik "Buka Sesi Hari Ini" untuk mulai mencatat kehadiran minggu ini.'); return; }
  const counts = await Promise.all(sessions.map(async s => {
    const att = (await api(`/api/sessions/${s.id}/attendance`)).attendance;
    return { hadir: att.filter(a => a.status === "hadir").length, telat: att.filter(a => a.status === "terlambat").length };
  }));
  el.innerHTML = `<table><thead><tr><th>Tanggal</th><th>Status</th><th>Hadir</th><th>Terlambat</th><th style="width:1%;"></th></tr></thead><tbody>
    ${sessions.map((s, i) => `<tr>
        <td>${fmtDate(s.tanggal)}</td>
        <td>${s.status === "aktif" ? '<span class="pill pill-green">Aktif</span>' : '<span class="pill pill-clay">Ditutup</span>'}</td>
        <td>${counts[i].hadir} siswa</td><td>${counts[i].telat} siswa</td>
        <td style="width:1%;text-align:right;white-space:nowrap;">
          <button class="btn btn-sm btn-outline" onclick="showSesiDetail('${s.id}','${s.tanggal}')">Detail</button>
          ${s.status === "aktif" ? `<button class="btn btn-sm btn-outline" onclick="tutupSesi('${s.id}').then(renderSesi)">Tutup</button>`
            : `<button class="btn btn-sm btn-outline" onclick="bukaKembali('${s.id}').then(renderSesi)">Buka lagi</button>`}
          <button class="icon-btn" onclick="hapusSesi('${s.id}')">${icon("trash",14)}</button>
        </td>
      </tr>`).join("")}
  </tbody></table>`;
}
async function showSesiDetail(id, tanggal) {
  const records = (await api(`/api/sessions/${id}/attendance`)).attendance;
  openModal(`
    <h3>Detail — ${fmtDate(tanggal)}</h3>
    <div style="max-height:340px;overflow-y:auto;">
      ${records.length === 0 ? '<p style="color:var(--ink-soft);font-size:13px;">Belum ada yang scan di sesi ini.</p>' :
        `<table><thead><tr><th>Nama</th><th>Jam</th><th>Status</th></tr></thead><tbody>
        ${records.map(r => `<tr>
          <td>${r.siswa_nama}</td><td class="mono">${fmtTime(r.waktu)}</td>
          <td>${r.status === "hadir" ? '<span class="pill pill-green">Hadir</span>' : '<span class="pill pill-amber">Tidak Hadir</span>'}</td>
        </tr>`).join("")}</tbody></table>`}
    </div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Tutup</button></div>`);
}

/* ================= SCAN (kamera) — siswa & pengurus ================= */
async function renderScan() {
  const sessions = (await api("/api/sessions")).sessions;
  const act = sessions.find(s => s.status === "aktif");
  const wrap = document.getElementById("scanWrap");
  if (!act) {
    wrap.innerHTML = `<div style="max-width:420px;">${emptyState("calendar", "Belum ada sesi aktif", "Buka sesi hari ini dulu sebelum mulai scan.",
      `<button class="btn btn-primary" onclick="bukaSesiBaru().then(()=>goTo('scan'))">Buka Sesi Hari Ini</button>`)}</div>`;
    return;
  }
  wrap.innerHTML = `
    <div class="scan-grid">
      <div>
        <div class="scan-seal"><div class="d">${fmtDate(act.tanggal)}<br><span style="color:var(--gold);font-size:11px;font-weight:700;">SESI AKTIF</span></div></div>
        <div id="qrReader"></div>
        <div class="manual-toggle"><a onclick="toggleManual('scanInput')">Kamera tidak berfungsi? Input kode manual</a></div>
        <div class="manual-toggle"><a onclick="openManualMarkModal('siswa')">Lupa bawa kartu? Cari &amp; tandai hadir manual</a></div>
        <div class="manual-box" id="manualBox">
          <input id="scanInput" class="mono" placeholder="Ketik kode siswa lalu Enter" autocomplete="off">
        </div>
      </div>
      <div>
        <h3 style="font-size:14px;margin-bottom:10px;">Riwayat scan hari ini</h3>
        <div id="scanFeed"></div>
      </div>
    </div>`;
  drawFeed("scanFeed", scanFeedItems);
  startScanner(processScan);
  const manualInput = document.getElementById("scanInput");
  manualInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); processScan(manualInput.value.trim()); manualInput.value = ""; } });
}
function toggleManual(inputId) {
  const box = document.getElementById("manualBox");
  box.classList.toggle("active");
  if (box.classList.contains("active")) document.getElementById(inputId).focus();
}
async function startScanner(onDecode) {
  stopScanner();
  const region = document.getElementById("qrReader");
  region.innerHTML = "";
  try {
    html5QrCode = new Html5Qrcode("qrReader");
    await html5QrCode.start(
      { facingMode: "environment" },
      {
        fps: 12,
        qrbox: (viewfinderWidth, viewfinderHeight) => {
          const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
          const size = Math.floor(minEdge * 0.7);
          return { width: size, height: size };
        },
        aspectRatio: 1
      },
      (decodedText) => onScanSuccess(decodedText, onDecode),
      () => {} // gagal scan per-frame itu normal (belum ada QR di depan kamera), diamkan saja
    );
  } catch (e) {
    showCameraFallback();
  }
}
function showCameraFallback() {
  const region = document.getElementById("qrReader");
  if (region) region.innerHTML = emptyState("camera", "Kamera tidak tersedia", "Kamera tidak bisa diakses di perangkat/browser ini. Gunakan input kode manual di bawah.");
  const manualBox = document.getElementById("manualBox");
  if (manualBox) manualBox.classList.add("active");
}
function stopScanner() {
  if (html5QrCode) {
    const instance = html5QrCode;
    html5QrCode = null;
    try { instance.stop().then(() => instance.clear()).catch(() => {}); } catch (e) {}
  }
}
function onScanSuccess(decodedText, onDecode) {
  const now = Date.now();
  if (decodedText === lastScanCode && (now - lastScanAt) < 3000) return;
  lastScanCode = decodedText; lastScanAt = now;
  onDecode(decodedText.trim());
}
async function processScan(code) {
  if (!code) return;
  return processScanPayload({ code });
}
async function processScanById(studentId) {
  return processScanPayload({ studentId });
}
async function processScanPayload(payload) {
  try {
    const data = await api("/api/attendance/scan", "POST", payload);
    const s = data.student;
    if (data.status === "hadir") {
      pushFeed(scanFeedItems, "scanFeed", "ok", `${esc(s.nama)} — ${kelasName(s.kelas_id)}`);
      showScanResult({ type: "ok", nama: s.nama, foto: s.foto, meta: kelasName(s.kelas_id), message: "Absen berhasil — tepat waktu!", waktu: data.waktu });
    } else {
      pushFeed(scanFeedItems, "scanFeed", "late", `${esc(s.nama)} — lewat jam ${data.cutoffTime}, dianggap tidak hadir`);
      showScanResult({ type: "late", nama: s.nama, foto: s.foto, meta: kelasName(s.kelas_id), message: `Kamu terlambat (lewat jam ${data.cutoffTime}) — dianggap tidak hadir.`, waktu: data.waktu });
    }
  } catch (e) {
    if (e.data && e.data.kind === "duplicate") {
      const s = e.data.student;
      pushFeed(scanFeedItems, "scanFeed", "dup", `${esc(s.nama)} sudah tercatat`);
      showScanResult({ type: "dup", nama: s.nama, foto: s.foto, meta: kelasName(s.kelas_id), message: `Kamu sudah terdata di absen hari ini (${e.data.status === "hadir" ? "hadir" : "terlambat"}).`, waktu: e.data.waktu });
    } else {
      pushFeed(scanFeedItems, "scanFeed", "error", e.message);
      showScanResult({ type: "err", nama: "Kode tidak dikenali", meta: "", message: e.message });
    }
  }
  if (document.getElementById("manualMarkList")) await renderManualMarkList();
}
let scanResultTimer;
const SRC_BADGE_ICONS = {
  ok: '<path d="M20 6L9 17l-5-5"/>',
  late: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  dup: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
  err: '<path d="M18 6L6 18M6 6l12 12"/>'
};
function showScanResult({ type, nama, meta, foto, message, waktu }) {
  clearTimeout(scanResultTimer);
  const overlay = document.getElementById("scanResultOverlay");
  const photoWrap = document.getElementById("srcPhotoWrap");
  const photoEl = document.getElementById("srcPhoto");
  const badgeEl = document.getElementById("srcBadge");
  const card = document.getElementById("scanResultCard");

  photoWrap.className = "src-photo-wrap " + type;
  photoEl.innerHTML = foto ? `<img src="${foto}" alt="">` : initials(nama);
  badgeEl.className = "src-badge " + type;
  badgeEl.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:18px;height:18px;">${SRC_BADGE_ICONS[type]}</svg>`;
  document.getElementById("srcName").textContent = nama || "—";
  document.getElementById("srcMeta").textContent = meta || "";
  const bannerEl = document.getElementById("srcBanner");
  bannerEl.className = "src-banner " + type;
  bannerEl.textContent = message || "";
  document.getElementById("srcTime").textContent = waktu ? "Jam " + fmtTime(waktu) : "";

  card.classList.remove("src-shake");
  void card.offsetWidth; // reset animasi kalau kartu sebelumnya masih tampil
  if (type === "err") card.classList.add("src-shake");

  overlay.classList.add("active");
  scanResultTimer = setTimeout(hideScanResult, 3800);
}
function hideScanResult() {
  clearTimeout(scanResultTimer);
  const overlay = document.getElementById("scanResultOverlay");
  if (overlay) overlay.classList.remove("active");
}
function pushFeed(arr, elId, type, text) {
  arr.unshift({ type, text, time: fmtTime(new Date().toISOString()) });
  drawFeed(elId, arr);
}
function drawFeed(elId, arr) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = arr.slice(0, 10).map(it => `
    <div class="scan-feed-item">
      <div class="scan-avatar ${it.type === 'dup' || it.type === 'error' ? 'dup' : it.type === 'late' ? 'late' : ''}">${it.type === 'ok' ? '✓' : it.type === 'late' ? '!' : '✕'}</div>
      <div>${it.text}</div><div class="time">${it.time}</div>
    </div>`).join("") || `<p style="color:var(--ink-soft);font-size:13px;">Riwayat scan hari ini akan muncul di sini.</p>`;
}

/* ---- Scan Absen Pengurus ---- */
let pengurusFeedItems = [];
async function renderPengurusScan() {
  const sessions = (await api("/api/sessions")).sessions;
  const act = sessions.find(s => s.status === "aktif");
  const wrap = document.getElementById("pengurusScanWrap");
  if (!act) {
    wrap.innerHTML = `<div style="max-width:420px;">${emptyState("calendar", "Belum ada sesi aktif", "Minta pengurus membuka sesi hari ini dulu di tab Sesi Absen sebelum mulai scan.")}</div>`;
    return;
  }
  wrap.innerHTML = `
    <div class="scan-grid">
      <div>
        <div class="scan-seal"><div class="d">${fmtDate(act.tanggal)}<br><span style="color:var(--gold);font-size:11px;font-weight:700;">SESI AKTIF</span></div></div>
        <div id="qrReader"></div>
        <div class="manual-toggle"><a onclick="toggleManual('pengurusScanInput')">Kamera tidak berfungsi? Input kode manual</a></div>
        <div class="manual-toggle"><a onclick="openManualMarkModal('pengurus')">Lupa bawa kartu? Cari &amp; tandai hadir manual</a></div>
        <div class="manual-box" id="manualBox">
          <input id="pengurusScanInput" class="mono" placeholder="Ketik kode pengurus lalu Enter" autocomplete="off">
        </div>
      </div>
      <div>
        <h3 style="font-size:14px;margin-bottom:10px;">Riwayat scan hari ini</h3>
        <div id="pengurusScanFeed"></div>
      </div>
    </div>`;
  drawFeed("pengurusScanFeed", pengurusFeedItems);
  startScanner(processPengurusScan);
  const manualInput = document.getElementById("pengurusScanInput");
  manualInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); processPengurusScan(manualInput.value.trim()); manualInput.value = ""; } });
}
async function processPengurusScan(code) {
  if (!code) return;
  return processPengurusScanPayload({ code });
}
async function processPengurusScanById(pengurusId) {
  return processPengurusScanPayload({ pengurusId });
}
async function processPengurusScanPayload(payload) {
  try {
    const data = await api("/api/pengurus-attendance/scan", "POST", payload);
    const p = data.pengurus;
    if (data.status === "hadir") {
      pushFeed(pengurusFeedItems, "pengurusScanFeed", "ok", `${esc(p.nama)}`);
      showScanResult({ type: "ok", nama: p.nama, meta: "Pengurus", message: "Absen berhasil — tepat waktu!", waktu: data.waktu });
    } else {
      pushFeed(pengurusFeedItems, "pengurusScanFeed", "late", `${esc(p.nama)} — lewat jam ${data.cutoffTime}, dianggap tidak hadir`);
      showScanResult({ type: "late", nama: p.nama, meta: "Pengurus", message: `Kamu terlambat (lewat jam ${data.cutoffTime}) — dianggap tidak hadir.`, waktu: data.waktu });
    }
  } catch (e) {
    if (e.data && e.data.kind === "duplicate") {
      const p = e.data.pengurus;
      pushFeed(pengurusFeedItems, "pengurusScanFeed", "dup", `${esc(p.nama)} sudah tercatat`);
      showScanResult({ type: "dup", nama: p.nama, meta: "Pengurus", message: `Kamu sudah terdata di absen hari ini (${e.data.status === "hadir" ? "hadir" : "terlambat"}).`, waktu: e.data.waktu });
    } else {
      pushFeed(pengurusFeedItems, "pengurusScanFeed", "error", e.message);
      showScanResult({ type: "err", nama: "Kode tidak dikenali", meta: "", message: e.message });
    }
  }
  if (document.getElementById("manualMarkList")) await renderManualMarkList();
}

/* ================= KARTU (QR) ================= */
async function renderKartu() {
  await refreshStudents(); await refreshClasses();
  const grid = document.getElementById("cardGrid");
  if (studentsCache.length === 0) { grid.innerHTML = emptyState("card", "Belum ada siswa", "Tambahkan siswa dulu di tab Data Siswa."); return; }
  const list = [...studentsCache].sort((a, b) => a.nama.localeCompare(b.nama));
  grid.innerHTML = list.map(s => `
    <div class="id-card role-siswa">
      <div class="id-card-band"><img class="mini-logo" src="/assets/logo.png" alt=""><span class="id-card-role">Siswa</span></div>
      ${s.foto ? `<span class="foto-thumb"><img src="${s.foto}" alt="" style="${fotoStyle(s.foto_posisi, s.foto_zoom)}"></span>` : `<span class="foto-thumb">${initials(s.nama)}</span>`}
      <div class="body-pad">
        <div class="nama">${esc(s.nama)}</div>
        <div class="subtitle">Kartu Tanda Siswa</div>
        <div class="qrbox" id="qr-${s.id}"></div>
        <div class="kode-txt mono">${s.barcode_value}</div>
        <div class="id-card-footer">SMB Naga Putta</div>
      </div>
    </div>`).join("");
  list.forEach(s => {
    try { new QRCode(document.getElementById(`qr-${s.id}`), { text: s.barcode_value, width: 120, height: 120, correctLevel: QRCode.CorrectLevel.M }); } catch (e) {}
  });
}

/* ================= REKAP ================= */
async function renderRekap() {
  await fillKelasSelects();
  const kf = document.getElementById("rekapKelasFilter").value;
  const sortBy = document.getElementById("rekapSortFilter").value;
  const data = await api("/api/rekap" + (kf ? `?kelasId=${kf}` : ""));
  drawRekap("siswa", data, sortBy);
}

const ST = { hadir: ["✓", "Hadir"], terlambat: ["T", "Terlambat"], kosong: ["–", "Tidak tercatat"] };
let rekapData = null, rekapType = "siswa", rekapN = window.innerWidth <= 600 ? 4 : 8;

function drawRekap(type, data, sortBy = "pct_desc") {
  rekapData = data; rekapType = type;
  const el = document.getElementById(type === "siswa" ? "rekapTableWrap" : "pengurusRekapTableWrap");
  el.className = "";
  const all = data.sessions, shown = rekapN ? all.slice(-rekapN) : all, last = all[all.length - 1];
  const list = [...data.rekap].sort((a, b) => (sortBy === "nama_asc" ? 0 : sortBy === "pct_asc" ? a.persentase - b.persentase : b.persentase - a.persentase) || a.nama.localeCompare(b.nama));
  const avg = list.length ? Math.round(list.reduce((n, p) => n + p.persentase, 0) / list.length) : 0;
  const lastCount = last ? list.filter(p => p.absen[last.id] === "hadir").length : 0;
  const jarang = all.length >= 3 ? list.filter(p => all.slice(-3).every(s => !p.absen[s.id])) : [];
  const short = t => new Date(t + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  const stat = (v, l) => `<div class="card rk-stat"><b>${v}</b><span>${l}</span></div>`;
  el.innerHTML = `
    <div class="rk-stats">
      ${stat(all.length, "sesi tercatat")}${stat(avg + "%", "rata-rata kehadiran")}
      ${stat(last ? `${lastCount}/${list.length}` : "—", last ? "hadir " + short(last.tanggal) : "belum ada sesi")}
      ${stat(jarang.length, "kosong 3 sesi terakhir")}
    </div>
    ${jarang.length ? `<p class="rk-note"><b>Perlu disapa:</b> ${jarang.map(p => esc(p.nama)).join(", ")}</p>` : ""}
    ${shown.length ? `<div class="card rk-trend">${shown.map(s => { const n = list.filter(p => p.absen[s.id] === "hadir").length; return `<div><b>${n}</b><i style="height:${list.length ? Math.round(n / list.length * 70) : 0}px"></i><span>${short(s.tanggal)}</span></div>`; }).join("")}</div>` : ""}
    <div class="rk-tools">
      <button class="btn btn-sm btn-primary" onclick="kirimRekapWa()">Kirim rekap via WA</button>
      <button class="btn btn-sm btn-outline" onclick="kirimRekapWa(true)">Salin ringkasan</button>
      <input placeholder="Cari nama..." oninput="cariRekap(this.value)">
      <select onchange="rekapN=+this.value;drawRekap(rekapType,rekapData,'${sortBy}')">
        ${[[4, "4 sesi terakhir"], [8, "8 sesi terakhir"], [0, "Semua sesi"]].map(([v, l]) => `<option value="${v}" ${v === rekapN ? "selected" : ""}>${l}</option>`).join("")}
      </select>
      <button class="btn btn-sm btn-outline" onclick="openSesiSusulan()">+ Sesi tanggal lalu</button>
    </div>
    ${!list.length || !all.length ? `<div class="card">${emptyState("chart", "Belum ada data", "Tambahkan orang dan sesi dulu.")}</div>` : `
    <p class="rk-note">Klik kotak untuk mengisi, mengubah, atau menghapus absen. ✓ hadir, T terlambat, – tidak tercatat.</p>
    <div class="card table-wrap"><table class="rk-table"><thead><tr><th>Nama</th><th>Kehadiran</th>${shown.map(s => `<th>${short(s.tanggal)}</th>`).join("")}</tr></thead><tbody>
    ${list.map(p => `<tr data-n="${esc(p.nama.toLowerCase())}">
      <td><button class="rk-name" onclick="profilRekap('${p.id}')">${esc(p.nama)}</button>${type === "siswa" ? `<small>${esc(kelasName(p.kelas_id))}</small>` : ""}</td>
      <td><b>${p.persentase}%</b><div class="rk-bar"><i class="${p.persentase >= 80 ? "ok" : p.persentase >= 50 ? "mid" : "low"}" style="width:${p.persentase}%"></i></div><small>${p.hadir} hadir, ${p.terlambat} terlambat</small></td>
      ${shown.map(s => { const k = p.absen[s.id] || "kosong"; return `<td data-d="${short(s.tanggal)}"><button class="rk-cell ${k}" title="${ST[k][1]}" aria-label="${esc(p.nama)}, ${short(s.tanggal)}: ${ST[k][1]}" onclick="pilihAbsen('${p.id}','${s.id}')">${ST[k][0]}</button></td>`; }).join("")}
    </tr>`).join("")}</tbody></table></div>`}`;
  const wrap = el.querySelector(".table-wrap");
  if (wrap) wrap.scrollLeft = wrap.scrollWidth;
}
function cariRekap(q) {
  document.querySelectorAll(".rk-table tbody tr").forEach(tr => tr.style.display = tr.dataset.n.includes(q.toLowerCase()) ? "" : "none");
}
function refreshRekap() { return rekapType === "siswa" ? renderRekap() : renderPengurusRekap(); }

function pilihAbsen(pid, sid) {
  const p = rekapData.rekap.find(x => x.id === pid), s = rekapData.sessions.find(x => x.id === sid);
  openModal(`<h3>${esc(p.nama)}</h3><p>${fmtDate(s.tanggal)}<br>Sekarang: <b>${ST[p.absen[sid] || "kosong"][1]}</b></p>
    <div class="modal-actions" style="flex-wrap:wrap;">
      <button class="btn btn-primary" onclick="setAbsen('${sid}','${pid}','hadir')">Hadir</button>
      <button class="btn btn-outline" onclick="setAbsen('${sid}','${pid}','terlambat')">Terlambat</button>
      ${p.absen[sid] ? `<button class="btn btn-danger" onclick="setAbsen('${sid}','${pid}',null)">Hapus absen</button>` : ""}
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
    </div>`);
}
function urlAbsen(type, sid, pid) { return `/api/sessions/${sid}/${type === "siswa" ? "" : "pengurus-"}attendance/${pid}`; }
async function setAbsen(sid, pid, status) {
  try {
    await api(urlAbsen(rekapType, sid, pid), "PUT", { status });
    closeModal(); await refreshRekap();
    showToast(status ? "Absen disimpan." : "Absen dihapus.");
  } catch (e) { showToast(e.message, "err"); }
}
async function batalAbsen(sid, pid) {
  if (!confirm("Hapus absen orang ini?")) return;
  try {
    await api(urlAbsen(manualMarkType, sid, pid), "PUT", { status: null });
    await renderManualMarkList(); showToast("Absen dihapus.");
  } catch (e) { showToast(e.message, "err"); }
}
function openSesiSusulan() {
  openModal(`<h3>Sesi tanggal lalu</h3><p>Untuk minggu yang lupa dibuka sesinya.</p>
    <div class="field"><input type="date" id="susulanTgl" max="${new Date().toLocaleDateString("en-CA")}"></div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Batal</button><button class="btn btn-primary" onclick="simpanSesiSusulan()">Buat sesi</button></div>`);
}
async function simpanSesiSusulan() {
  const tanggal = document.getElementById("susulanTgl").value;
  if (!tanggal) return showToast("Pilih tanggalnya dulu.", "err");
  try {
    await api("/api/sessions", "POST", { tanggal });
    rekapN = 0; closeModal(); await refreshRekap(); showToast("Sesi dibuat. Klik kotaknya untuk isi absen.");
  } catch (e) { showToast(e.message, "err"); }
}

function downloadRekapCSV() {
  const kf = document.getElementById("rekapKelasFilter").value;
  const url = "/api/rekap/csv" + (kf ? `?kelasId=${kf}` : "");
  fetch(url, { headers: { Authorization: "Bearer " + token } })
    .then(r => r.blob())
    .then(blob => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "rekap-absensi.csv"; a.click();
    })
    .catch(() => showToast("Gagal mengunduh rekap.", "err"));
}

/* ================= AKUN (admin) ================= */
async function renderAkun() {
  const { users } = await api("/api/users");
  const el = document.getElementById("akunTableWrap");
  el.innerHTML = `<table><thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th style="width:1%;"></th></tr></thead><tbody>
    ${users.map(u => `<tr>
      <td>${esc(u.nama || "—")}</td><td class="mono">${esc(u.username)}</td>
      <td><span class="badge-role ${u.role === 'admin' ? 'badge-admin' : 'badge-pengurus'}">${u.role}</span></td>
      <td style="width:1%;text-align:right;white-space:nowrap;">
        <button class="icon-btn" title="Edit" onclick='openAkunModal(${JSON.stringify(u.id)})'>${icon("edit",14)}</button>
        <button class="icon-btn" title="Hapus" onclick="hapusAkun('${u.id}')">${icon("trash",14)}</button>
      </td></tr>`).join("")}
  </tbody></table>`;
}
async function openAkunModal(id) {
  let u = null;
  if (id) { const { users } = await api("/api/users"); u = users.find(x => x.id === id); }
  openModal(`
    <h3>${u ? "Edit Akun" : "Tambah Akun"}</h3>
    <div class="field"><label>Nama</label><input id="fAkunNama" value="${esc(u ? u.nama || '' : '')}" placeholder="Nama pengurus"></div>
    <div class="field"><label>Username</label><input id="fAkunUser" value="${esc(u ? u.username : '')}" placeholder="username"></div>
    <div class="field"><label>Password ${u ? '(kosongkan jika tidak diubah)' : ''}</label><input id="fAkunPass" type="text" placeholder="password"></div>
    <div class="field"><label>Peran</label>
      <select id="fAkunRole">
        <option value="pengurus" ${u && u.role === 'pengurus' ? 'selected' : ''}>Pengurus (kelola siswa, scan, rekap)</option>
        <option value="admin" ${u && u.role === 'admin' ? 'selected' : ''}>Admin (hanya kelola akun)</option>
      </select>
    </div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Batal</button>
    <button class="btn btn-primary" onclick="simpanAkun('${u ? u.id : ''}')">Simpan</button></div>`);
}
async function simpanAkun(id) {
  const nama = document.getElementById("fAkunNama").value.trim();
  const username = document.getElementById("fAkunUser").value.trim();
  const password = document.getElementById("fAkunPass").value;
  const role = document.getElementById("fAkunRole").value;
  if (!username) { showToast("Username tidak boleh kosong.", "err"); return; }
  try {
    if (id) await api(`/api/users/${id}`, "PUT", { nama, username, password: password || undefined, role });
    else {
      if (!password) { showToast("Password wajib diisi untuk akun baru.", "err"); return; }
      await api("/api/users", "POST", { nama, username, password, role });
    }
    closeModal(); await renderAkun();
    showToast("Akun disimpan.");
  } catch (e) { showToast(e.message, "err"); }
}
async function hapusAkun(id) {
  if (!confirm("Hapus akun ini?")) return;
  try { await api(`/api/users/${id}`, "DELETE"); await renderAkun(); }
  catch (e) { showToast(e.message, "err"); }
}

/* ================= DATA PENGURUS (admin) ================= */
let pengurusCache = [];
async function refreshPengurus() { pengurusCache = (await api("/api/pengurus")).pengurus; return pengurusCache; }
async function renderPengurusData() {
  await refreshClasses();
  await refreshPengurus();
  const el = document.getElementById("pengurusDataTableWrap");
  if (pengurusCache.length === 0) { el.innerHTML = emptyState("users", "Belum ada pengurus", "Tambahkan pengurus pertama untuk mulai membuat kartu QR absen."); return; }
  const list = [...pengurusCache].sort((a, b) => a.nama.localeCompare(b.nama));
  el.innerHTML = `<table>
    <thead><tr><th style="width:1%;"></th><th>Nama</th><th>TTL</th><th>Kelas</th><th>Alamat</th><th>No HP</th><th>Kode Unik</th><th style="width:1%;"></th></tr></thead>
    <tbody>${list.map(p => `
      <tr>
        <td style="width:1%;">${p.foto ? `<img class="table-avatar" src="${p.foto}" alt="">` : `<span class="table-avatar">${initials(p.nama)}</span>`}</td>
        <td>${esc(p.nama)}</td>
        <td>${esc(p.tempat_lahir || "—")}${p.tanggal_lahir ? ", " + fmtTgl(p.tanggal_lahir) : ""}</td>
        <td>${kelasName(p.kelas_id)}</td>
        <td style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(p.alamat || '')}">${esc(p.alamat || "—")}</td>
        <td>${esc(p.no_hp || "—")}</td>
        <td class="mono">${p.barcode_value}</td>
        <td style="width:1%;text-align:right;white-space:nowrap;">
          <button class="icon-btn" title="Edit" onclick="openPengurusModal('${p.id}')">${icon("edit",14)}</button>
          <button class="icon-btn" title="Hapus" onclick="hapusPengurus('${p.id}')">${icon("trash",14)}</button>
        </td>
      </tr>`).join("")}</tbody></table>`;
}
/* ================= CUTOUT FOTO (hapus background pakai MediaPipe, jalan di browser) ================= */
let _segmenter, _segmenterReady;
function getSegmenter() {
  if (_segmenterReady) return _segmenterReady;
  _segmenterReady = new Promise((resolve) => {
    try {
      if (typeof SelfieSegmentation === "undefined") { resolve(null); return; }
      _segmenter = new SelfieSegmentation({
        locateFile: (f) => `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/${f}`
      });
      _segmenter.setOptions({ modelSelection: 0 });
      resolve(_segmenter);
    } catch (e) { resolve(null); }
  });
  return _segmenterReady;
}
/* Mengembalikan PNG base64 (background transparan) atau null kalau gagal/tidak didukung browser — pemanggil harus selalu punya fallback ke foto asli */
function cutoutSubject(imgDataUrl) {
  return new Promise(async (resolve) => {
    const seg = await getSegmenter();
    if (!seg) { resolve(null); return; }
    const img = new Image();
    img.onload = () => {
      const timeout = setTimeout(() => resolve(null), 12000);
      try {
        seg.onResults((results) => {
          clearTimeout(timeout);
          try {
            const w = img.naturalWidth, h = img.naturalHeight;
            const outCanvas = document.createElement("canvas");
            outCanvas.width = w; outCanvas.height = h;
            const outCtx = outCanvas.getContext("2d");
            outCtx.drawImage(img, 0, 0, w, h);
            const imageData = outCtx.getImageData(0, 0, w, h);

            const maskCanvas = document.createElement("canvas");
            maskCanvas.width = w; maskCanvas.height = h;
            const maskCtx = maskCanvas.getContext("2d");
            maskCtx.filter = "blur(2px)";
            maskCtx.drawImage(results.segmentationMask, 0, 0, w, h);
            const maskData = maskCtx.getImageData(0, 0, w, h);

            for (let i = 0; i < imageData.data.length; i += 4) {
              const raw = maskData.data[i];
              imageData.data[i + 3] = Math.max(0, Math.min(255, (raw - 40) * 1.6));
            }
            outCtx.putImageData(imageData, 0, 0);
            resolve(outCanvas.toDataURL("image/png"));
          } catch (e) { resolve(null); }
        });
        seg.send({ image: img });
      } catch (e) { clearTimeout(timeout); resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = imgDataUrl;
  });
}

function openPengurusModal(id) {
  const p = id ? pengurusCache.find(x => x.id === id) : null;
  const pengurusClasses = classesCache.filter(c => c.tipe === "pengurus");
  const opts = pengurusClasses.map(c => `<option value="${c.id}" ${p && p.kelas_id === c.id ? 'selected' : ''}>${esc(c.nama)}</option>`).join("");
  pendingPengurusFoto = undefined;
  pendingPengurusFotoPosisi = (p && p.foto_posisi) || "center";
  pendingPengurusFotoZoom = (p && p.foto_zoom) || 100;
  const previewHtml = p && p.foto ? `<img src="${p.foto}" alt="" style="${fotoStyle(pendingPengurusFotoPosisi, pendingPengurusFotoZoom)}">` : initials(p ? p.nama : "?");
  openModal(`
    <h3>${p ? "Edit Pengurus" : "Tambah Pengurus"}</h3>
    <div class="field" style="text-align:center;">
      <div class="table-avatar" id="fPFotoPreview" style="width:72px;height:72px;font-size:22px;margin:0 auto 8px;">${previewHtml}</div>
      <label style="text-align:center;">Foto (opsional)</label>
      <input id="fPFoto" type="file" accept="image/*" onchange="handlePengurusFotoSelect(event)">
      ${posisiPickerHtml("fPFotoPreview", pendingPengurusFotoPosisi, "pengurus")}
      ${zoomPickerHtml("fPFotoPreview", pendingPengurusFotoZoom, "pengurus")}
    </div>
    <div class="field"><label>Nama lengkap</label><input id="fPNama" value="${esc(p ? p.nama : '')}" placeholder="Nama pengurus"></div>
    <div class="field-row">
      <div class="field"><label>Tempat lahir</label><input id="fPTempatLahir" value="${esc(p ? p.tempat_lahir || '' : '')}" placeholder="mis. Jakarta"></div>
      <div class="field"><label>Tanggal lahir</label><input id="fPTglLahir" type="date" value="${p && p.tanggal_lahir ? p.tanggal_lahir : ''}"></div>
    </div>
    <div class="field"><label>Kelas yang diampu (opsional)</label><select id="fPKelas"><option value="">Tidak ada</option>${opts}</select></div>
    <div class="field"><label>Alamat</label><input id="fPAlamat" value="${esc(p ? p.alamat || '' : '')}" placeholder="Alamat rumah"></div>
    <div class="field"><label>No HP</label><input id="fPNoHp" value="${esc(p ? p.no_hp || '' : '')}" placeholder="08xxxxxxxxxx"></div>
    <div class="modal-actions">
      <button class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button class="btn btn-primary" onclick="simpanPengurus('${p ? p.id : ''}')">Simpan</button>
    </div>`);
}
let pendingPengurusFoto, pendingPengurusFotoPosisi = "center", pendingPengurusFotoZoom = 100;
async function handlePengurusFotoSelect(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    pendingPengurusFoto = await compressImageToBase64(file);
    document.getElementById("fPFotoPreview").innerHTML = `<img src="${pendingPengurusFoto}" alt="" style="${fotoStyle(pendingPengurusFotoPosisi, pendingPengurusFotoZoom)}">`;
  } catch (err) { showToast("Gagal memproses foto.", "err"); }
}
async function simpanPengurus(id) {
  const nama = document.getElementById("fPNama").value.trim();
  const tempatLahir = document.getElementById("fPTempatLahir").value.trim();
  const tanggalLahir = document.getElementById("fPTglLahir").value || null;
  const kelasId = document.getElementById("fPKelas").value || null;
  const alamat = document.getElementById("fPAlamat").value.trim();
  const noHp = document.getElementById("fPNoHp").value.trim();
  if (!nama) { showToast("Nama tidak boleh kosong.", "err"); return; }
  const payload = { nama, tempatLahir, tanggalLahir, kelasId, alamat, noHp, fotoPosisi: pendingPengurusFotoPosisi, fotoZoom: pendingPengurusFotoZoom };
  if (pendingPengurusFoto !== undefined) payload.foto = pendingPengurusFoto;
  try {
    if (id) await api(`/api/pengurus/${id}`, "PUT", payload);
    else await api("/api/pengurus", "POST", payload);
    closeModal(); await renderPengurusData();
    showToast("Data pengurus disimpan.");
  } catch (e) { showToast(e.message, "err"); }
}
async function hapusPengurus(id) {
  if (!confirm("Hapus pengurus ini? Riwayat absensinya juga akan terhapus.")) return;
  await api(`/api/pengurus/${id}`, "DELETE");
  await renderPengurusData();
  showToast("Pengurus dihapus.");
}
function downloadPengurusCSV() {
  fetch("/api/pengurus/csv", { headers: { Authorization: "Bearer " + token } })
    .then(r => r.blob())
    .then(blob => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "data-pengurus.csv"; a.click(); })
    .catch(() => showToast("Gagal mengunduh data pengurus.", "err"));
}

/* ---- Kartu QR Pengurus ---- */
async function renderPengurusKartu() {
  await refreshPengurus();
  const grid = document.getElementById("pengurusCardGrid");
  if (pengurusCache.length === 0) { grid.innerHTML = emptyState("card", "Belum ada pengurus", "Tambahkan pengurus dulu di tab Data Pengurus."); return; }
  const list = [...pengurusCache].sort((a, b) => a.nama.localeCompare(b.nama));
  grid.innerHTML = list.map(p => `
    <div class="id-card role-pengurus pp-card">
      <div class="pp-photo">
        ${p.foto ? `<img src="${p.foto}" alt="" style="${fotoStyle(p.foto_posisi, p.foto_zoom)}">` : `<div class="pp-photo-fallback">${initials(p.nama)}</div>`}
      </div>
      <div class="pp-overlay"></div>
      <div class="pp-watermark" aria-hidden="true">${"PENGURUS<br>".repeat(2)}</div>
      <div class="pp-holo" aria-hidden="true"></div>
      <div class="pp-top">
        <img class="pp-logo" src="/assets/logo.png" alt="">
        <div class="pp-org">SMB Naga Putta<br><span>Sistem Absensi</span></div>
      </div>
      <div class="pp-tag">Pengurus</div>
      <div class="pp-bottom">
        <div class="pp-name">${esc(p.nama)}</div>
        <div class="pp-name-rule"></div>
        <div class="pp-role">Kartu Tanda Pengurus</div>
        <div class="pp-qr-row">
          <div class="pp-qr-frame"><div class="pp-qr" id="pqr-${p.id}"></div></div>
          <div class="pp-kode mono">${p.barcode_value}</div>
        </div>
      </div>
    </div>`).join("");
  list.forEach(p => {
    try { new QRCode(document.getElementById(`pqr-${p.id}`), { text: p.barcode_value, width: 90, height: 90, correctLevel: QRCode.CorrectLevel.M }); } catch (e) {}
  });
}

/* ---- Rekap Pengurus ---- */
async function renderPengurusRekap() {
  drawRekap("pengurus", await api("/api/pengurus-rekap"));
}
function downloadPengurusRekapCSV() {
  fetch("/api/pengurus-rekap/csv", { headers: { Authorization: "Bearer " + token } })
    .then(r => r.blob())
    .then(blob => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "rekap-pengurus.csv"; a.click(); })
    .catch(() => showToast("Gagal mengunduh rekap pengurus.", "err"));
}

/* ================= RIWAYAT LOGIN (admin) ================= */
async function renderLoginHistory() {
  const { history } = await api("/api/login-history");
  const el = document.getElementById("loginHistoryTableWrap");
  if (history.length === 0) { el.innerHTML = emptyState("calendar", "Belum ada riwayat", "Riwayat login akan muncul setiap kali ada akun yang masuk."); return; }
  el.innerHTML = `<table><thead><tr><th>Nama</th><th>Peran</th><th>Waktu</th><th>Perangkat</th><th>Perkiraan Lokasi</th></tr></thead><tbody>
    ${history.map(h => `<tr>
        <td>${esc(h.nama || h.username)}</td>
        <td><span class="badge-role ${h.role === 'admin' ? 'badge-admin' : 'badge-pengurus'}">${h.role}</span></td>
        <td>${fmtDateTime(h.waktu)}</td>
        <td>${esc(h.device || "—")}</td>
        <td>${esc(h.lokasi || "—")}</td>
      </tr>`).join("")}
  </tbody></table>`;
}
async function hapusRiwayatLogin() {
  if (!confirm("Hapus semua riwayat login? Tindakan ini tidak bisa dibatalkan.")) return;
  await api("/api/login-history", "DELETE");
  await renderLoginHistory();
  showToast("Riwayat login dihapus.");
}

/* ================= PENGATURAN (admin) ================= */
let pendingLogo;
async function renderPengaturan() {
  pendingLogo = undefined;
  const { namaSekolah, logo } = await api("/api/branding");
  document.getElementById("fNamaSekolah").value = namaSekolah;
  const preview = document.getElementById("settingsLogoPreview");
  preview.innerHTML = logo ? `<img src="${logo}" alt="" style="width:100%;height:100%;object-fit:cover;">` : `<img src="/assets/logo.png" alt="" style="width:100%;height:100%;object-fit:cover;">`;
}
async function handleSettingsLogoSelect(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    pendingLogo = await compressImageToBase64(file, 240, 0.8);
    document.getElementById("settingsLogoPreview").innerHTML = `<img src="${pendingLogo}" alt="" style="width:100%;height:100%;object-fit:cover;">`;
  } catch (err) { showToast("Gagal memproses logo.", "err"); }
}
async function simpanBranding() {
  const namaSekolah = document.getElementById("fNamaSekolah").value.trim();
  if (!namaSekolah) { showToast("Nama sekolah tidak boleh kosong.", "err"); return; }
  const payload = { namaSekolah };
  if (pendingLogo !== undefined) payload.logo = pendingLogo;
  try {
    await api("/api/branding", "PUT", payload);
    await applyBranding();
    showToast("Identitas aplikasi disimpan.");
  } catch (e) { showToast(e.message, "err"); }
}
function downloadBackupLengkap() {
  fetch("/api/backup", { headers: { Authorization: "Bearer " + token } })
    .then(r => r.blob())
    .then(blob => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "backup-smb-naga-putta.json"; a.click();
    })
    .catch(() => showToast("Gagal mengunduh backup.", "err"));
}

/* ================= ABSEN MANUAL (cari nama, tandai hadir tanpa kode) ================= */
let manualMarkType = null;
function openManualMarkModal(type) {
  manualMarkType = type;
  const title = type === "siswa" ? "Absen Manual — Siswa" : "Absen Manual — Pengurus";
  openModal(`
    <h3>${title}</h3>
    <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:12px;">Buat yang lupa bawa kartu — cari namanya lalu klik "Tandai Hadir".</p>
    <div class="field"><input id="manualMarkSearch" placeholder="Cari nama..." oninput="renderManualMarkList()" autocomplete="off"></div>
    ${type === "siswa" ? `<div class="field"><select id="manualKelas" onchange="renderManualMarkList()"><option value="">Semua kelas</option>${classesCache.map(c => `<option value="${c.id}">${esc(c.nama)}</option>`).join("")}</select></div>` : ""}
    <p id="manualCount" class="rk-note"></p>
    <div id="manualMarkList" style="max-height:360px;overflow-y:auto;"></div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Tutup</button></div>
  `);
  renderManualMarkList();
  setTimeout(() => { const el = document.getElementById("manualMarkSearch"); if (el) el.focus(); }, 60);
}
async function renderManualMarkList() {
  const container = document.getElementById("manualMarkList");
  if (!container) return;
  const q = (document.getElementById("manualMarkSearch")?.value || "").toLowerCase();
  const sessions = (await api("/api/sessions")).sessions;
  const act = sessions.find(s => s.status === "aktif");
  if (!act) { container.innerHTML = `<p style="font-size:13px;color:var(--ink-soft);padding:16px 0;text-align:center;">Belum ada sesi aktif hari ini.</p>`; return; }

  if (manualMarkType === "siswa") {
    await refreshStudents();
    const att = (await api(`/api/sessions/${act.id}/attendance`)).attendance;
    const markedIds = new Set(att.map(a => a.student_id));
    const kelas = document.getElementById("manualKelas")?.value || "";
    const diKelas = studentsCache.filter(s => !kelas || s.kelas_id === kelas);
    const masuk = new Map(att.map(a => [a.student_id, a.status]));
    const hitung = st => diKelas.filter(s => masuk.get(s.id) === st).length;
    document.getElementById("manualCount").textContent = `${hitung("hadir")} dari ${diKelas.length} hadir, ${hitung("terlambat")} terlambat`;
    const list = diKelas.filter(s => s.nama.toLowerCase().includes(q)).sort((a, b) => a.nama.localeCompare(b.nama));
    container.innerHTML = list.length === 0
      ? `<p style="font-size:13px;color:var(--ink-soft);padding:16px 0;text-align:center;">Tidak ditemukan.</p>`
      : list.map(s => {
        const already = markedIds.has(s.id);
        return `<div class="scan-feed-item">
          <div class="scan-avatar">${s.foto ? `<img src="${s.foto}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">` : initials(s.nama)}</div>
          <div><b>${esc(s.nama)}</b><br><span style="font-size:11.5px;color:var(--ink-soft);">${esc(kelasName(s.kelas_id))}</span></div>
          ${already ? `<span class="pill pill-green" style="margin-left:auto;">Sudah</span><button class="btn btn-sm btn-danger" onclick="batalAbsen('${act.id}','${s.id}')">Batalkan</button>` : `<button class="btn btn-sm btn-primary" style="margin-left:auto;" onclick="processScanById('${s.id}')">Tandai Hadir</button>`}
        </div>`;
      }).join("");
  } else {
    await refreshPengurus();
    const att = (await api(`/api/sessions/${act.id}/pengurus-attendance`)).attendance;
    const markedIds = new Set(att.map(a => a.pengurus_id));
    const list = pengurusCache.filter(p => p.nama.toLowerCase().includes(q)).sort((a, b) => a.nama.localeCompare(b.nama));
    container.innerHTML = list.length === 0
      ? `<p style="font-size:13px;color:var(--ink-soft);padding:16px 0;text-align:center;">Tidak ditemukan.</p>`
      : list.map(p => {
        const already = markedIds.has(p.id);
        return `<div class="scan-feed-item">
          <div class="scan-avatar">${initials(p.nama)}</div>
          <div><b>${esc(p.nama)}</b></div>
          ${already ? `<span class="pill pill-green" style="margin-left:auto;">Sudah</span><button class="btn btn-sm btn-danger" onclick="batalAbsen('${act.id}','${p.id}')">Batalkan</button>` : `<button class="btn btn-sm btn-primary" style="margin-left:auto;" onclick="processPengurusScanById('${p.id}')">Tandai Hadir</button>`}
        </div>`;
      }).join("");
  }
}

/* ================= INIT ================= */
async function applyBranding() {
  try {
    const { namaSekolah, logo } = await api("/api/branding");
    document.title = "Absensi — " + namaSekolah;
    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    const setImg = (id, val) => { const el = document.getElementById(id); if (el && val) el.src = val; };
    setText("brandLoginTitle", "Absensi " + namaSekolah);
    setText("brandMobileName", namaSekolah);
    setText("brandSidebarName", namaSekolah);
    setImg("brandLoginLogo", logo);
    setImg("brandMobileLogo", logo);
    setImg("brandSidebarLogo", logo);
  } catch (e) { /* biarkan default kalau gagal ambil branding */ }
}
applyBranding();
document.getElementById("loginPass").addEventListener("keydown", e => { if (e.key === "Enter") doLogin(); });
document.getElementById("loginUser").addEventListener("keydown", e => { if (e.key === "Enter") doLogin(); });
tryAutoLogin();
/* ================= WHATSAPP & EXTRA REKAP ================= */
function bukaWa(no, teks) { window.open(`https://wa.me/${no || ""}?text=${encodeURIComponent(teks)}`, "_blank"); }
function kirimRekapWa(salin) {
  const s = rekapData.sessions[rekapData.sessions.length - 1];
  if (!s) return showToast("Belum ada sesi.", "err");
  const hadir = rekapData.rekap.filter(p => p.absen[s.id] === "hadir").map(p => p.nama);
  const teks = (`*Rekap ${rekapType === "siswa" ? "SMB Naga Putta" : "Pengurus"}*\n${fmtDate(s.tanggal)}\nHadir ${hadir.length}/${rekapData.rekap.length}\n\n${hadir.map((n, i) => `${i + 1}. ${n}`).join("\n")}`);
  if (!salin) return bukaWa("", teks);
  navigator.clipboard.writeText(teks).then(() => showToast("Ringkasan disalin."), () => showToast("Gagal menyalin.", "err"));
}
function profilRekap(id) {
  const p = rekapData.rekap.find(x => x.id === id), ss = [...rekapData.sessions].reverse();
  let streak = 0;
  for (const s of ss) { if (p.absen[s.id] !== "hadir") break; streak++; }
  const last = ss.find(s => p.absen[s.id]);
  openModal(`<h3>${esc(p.nama)}</h3><p>${p.persentase}% kehadiran<br>${p.hadir} hadir, ${p.terlambat} terlambat<br>Hadir beruntun: <b>${streak} sesi</b><br>Terakhir datang: <b>${last ? fmtDate(last.tanggal) : "belum pernah"}</b></p>
    <div class="rk-riwayat">${ss.map(s => `<div><span>${fmtDate(s.tanggal)}</span><b>${ST[p.absen[s.id] || "kosong"][1]}</b></div>`).join("")}</div>
    <div class="modal-actions"><button class="btn btn-outline" onclick="closeModal()">Tutup</button></div>`);
}

let waData = [], waJarang = new Set(), waFilter = "semua", waCari = "";
async function renderWa() {
  await refreshStudents();
  const r = await api("/api/rekap"), tiga = r.sessions.slice(-3);
  waData = [...studentsCache].sort((a, b) => a.nama.localeCompare(b.nama));
  waJarang = new Set(tiga.length === 3 ? r.rekap.filter(p => tiga.every(s => !p.absen[s.id])).map(p => p.id) : []);
  drawWa();
}
const WA_F = { semua: ["Semua", () => true], masuk: ["Sudah di grup", s => s.grup_wa], belum: ["Belum di grup", s => !s.grup_wa], kosong: ["Tanpa nomor", s => !s.no_hp], sapa: ["Perlu disapa", s => waJarang.has(s.id)] };
function drawWa() {
  document.getElementById("waWrap").innerHTML = `
    <div class="rk-tools">${Object.entries(WA_F).map(([k, [l, f]]) => `<button class="btn btn-sm ${k === waFilter ? "btn-primary" : "btn-outline"}" onclick="waFilter='${k}';drawWa()">${l} (${waData.filter(f).length})</button>`).join("")}</div>
    <div class="rk-tools"><input placeholder="Cari nama..." value="${esc(waCari)}" oninput="waCari=this.value;drawWaList()"></div>
    <div class="card" id="waList"></div>
    <div class="card wa-box"><b>Link undangan grup</b>
      <input id="waLink" placeholder="https://chat.whatsapp.com/..." onchange="try{localStorage.setItem('waLink',this.value)}catch(e){}">
      <b>Cocokkan anggota grup</b><p class="rk-note">Tempel daftar nomor anggota grup, nanti yang cocok otomatis ditandai sudah masuk.</p>
      <textarea id="waPaste" rows="3" placeholder="+62 812-3456-7890, +62 857-..."></textarea>
      <button class="btn btn-sm btn-primary" onclick="cocokkanWa()">Cocokkan</button></div>`;
  try { document.getElementById("waLink").value = localStorage.getItem("waLink") || ""; } catch (e) {}
  drawWaList();
}
function drawWaList() {
  const list = waData.filter(WA_F[waFilter][1]).filter(s => s.nama.toLowerCase().includes(waCari.toLowerCase()));
  document.getElementById("waList").innerHTML = list.map(s => `<div class="wa-row">
      <b>${esc(s.nama)}</b>
      <input inputmode="tel" placeholder="08..." value="${esc(s.no_hp || "")}" onchange="simpanWa('${s.id}',this.value,null)">
      <label><input type="checkbox" ${s.grup_wa ? "checked" : ""} onchange="simpanWa('${s.id}',null,this.checked)"> di grup</label>
      <button class="btn btn-sm btn-outline" ${s.no_hp ? "" : "disabled"} onclick="chatWa('${s.id}')">Chat WA</button>
    </div>`).join("") || `<p class="rk-note">Tidak ada data.</p>`;
}
async function simpanWa(id, noHp, grup, diam) {
  const s = waData.find(x => x.id === id);
  try {
    await api(`/api/students/${id}/wa`, "PUT", { noHp: noHp ?? s.no_hp, grup: grup ?? !!s.grup_wa });
    if (!diam) { await renderWa(); showToast("Tersimpan."); }
  } catch (e) { showToast(e.message, "err"); }
}
function chatWa(id) {
  const s = waData.find(x => x.id === id), link = document.getElementById("waLink").value;
  const teks = waJarang.has(id) ? `Halo ${s.nama}, udah beberapa minggu nggak ketemu di SMB Naga Putta. Minggu ini datang ya!`
    : !s.grup_wa && link ? `Halo ${s.nama}, yuk gabung grup SMB Naga Putta: ${link}` : `Halo ${s.nama}, `;
  bukaWa(s.no_hp, teks);
}
async function cocokkanWa() {
  const norm = t => t.replace(/\D/g, "").replace(/^0/, "62");
  const nomor = new Set((document.getElementById("waPaste").value.match(/\+?\d[\d\s-]{8,}\d/g) || []).map(norm));
  const cocok = waData.filter(s => s.no_hp && nomor.has(s.no_hp));
  for (const s of cocok) await simpanWa(s.id, null, true, true);
  await renderWa(); showToast(`${cocok.length} nomor cocok dari ${nomor.size}.`);
}

async function renderHariIni() {
  let box = document.getElementById("hariIni");
  if (!box) { box = document.createElement("div"); box.id = "hariIni"; document.getElementById("statGrid").before(box); }
  const r = await api("/api/rekap"), aktif = r.sessions.find(s => s.status === "aktif"), tiga = r.sessions.slice(-3);
  const hadir = aktif ? r.rekap.filter(p => p.absen[aktif.id] === "hadir").length : 0;
  const sapa = tiga.length === 3 ? r.rekap.filter(p => tiga.every(s => !p.absen[s.id])) : [];
  box.innerHTML = `<div class="card hero">
      <div><span>${aktif ? "Sesi hari ini sedang dibuka" : "Belum ada sesi aktif"}</span><b>${aktif ? `${hadir} dari ${r.rekap.length} hadir` : "Buka sesi dulu, yuk"}</b></div>
      <button class="btn hero-btn" onclick="goTo('${aktif ? "scan" : "sesi"}')">${aktif ? "Scan absen" : "Buka sesi"}</button>
    </div>
    ${sapa.length ? `<div class="card hero-sapa"><b>Perlu disapa (kosong 3 sesi)</b><p>${sapa.map(p => esc(p.nama)).join(", ")}</p><button class="btn btn-sm btn-outline" onclick="waFilter='sapa';goTo('wa')">Sapa lewat WA</button></div>` : ""}`;
}

/* ================= ULANG TAHUN PENGURUS (ADMIN) ================= */
var passwordBawaan;
function hariLagi(tgl) {
  const n = new Date(), hariIni = new Date(n.getFullYear(), n.getMonth(), n.getDate()), [, m, d] = tgl.split("-").map(Number);
  let u = new Date(n.getFullYear(), m - 1, d);
  if (u < hariIni) u = new Date(n.getFullYear() + 1, m - 1, d);
  return Math.round((u - hariIni) / 86400000);
}
async function renderUlangTahun() {
  let box = document.getElementById("ultah");
  if (!box) { box = document.createElement("div"); box.id = "ultah"; document.getElementById("statGrid").before(box); }
  await refreshPengurus();
  const list = pengurusCache.filter(p => p.tanggal_lahir).map(p => ({ ...p, sisa: hariLagi(p.tanggal_lahir) })).filter(p => p.sisa <= 7).sort((a, b) => a.sisa - b.sisa);
  const bisaNotif = "Notification" in window && Notification.permission === "default";
  box.innerHTML = `${passwordBawaan ? `<div class="card hero-sapa"><b>Password masih bawaan (admin123). Ganti sekarang ya.</b></div>` : ""}
    <div class="card hero-sapa"><b>Ulang tahun pengurus (7 hari ke depan)</b>
    ${list.map(p => `<div class="wa-row"><b>${esc(p.nama)}</b><span>${p.sisa ? p.sisa + " hari lagi" : "Hari ini!"}</span>
      <button class="btn btn-sm btn-outline" onclick="ucapUltah('${p.id}',false)">Ucapin</button>
      <button class="btn btn-sm btn-primary" onclick="ucapUltah('${p.id}',true)">Umumkan ke grup</button></div>`).join("") || "<p>Belum ada.</p>"}
    ${bisaNotif ? `<button class="btn btn-sm btn-outline" onclick="Notification.requestPermission().then(renderUlangTahun)">Aktifkan notifikasi</button>` : ""}</div>`;
  notifUltah(list.filter(p => !p.sisa));
}
function ucapUltah(id, keGrup) {
  const p = pengurusCache.find(x => x.id === id), hari = hariLagi(p.tanggal_lahir);
  const no = String(p.no_hp || "").replace(/\D/g, "").replace(/^0/, "62");
  const tgl = new Date(p.tanggal_lahir + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "long" });
  bukaWa(keGrup ? "" : no, keGrup ? `Pengumuman: ${hari ? "tanggal " + tgl : "hari ini"} ${p.nama} ulang tahun. Yuk kirim doa dan ucapan!` : `Selamat ulang tahun, ${p.nama}! Semoga sehat dan berbahagia selalu.`);
}
async function notifUltah(list) {
  if (!list.length || !("Notification" in window) || Notification.permission !== "granted" || !navigator.serviceWorker) return;
  const kunci = "notifUltah-" + new Date().toDateString();
  try {
    if (localStorage.getItem(kunci)) return;
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    await reg.showNotification("Ulang tahun pengurus hari ini", { body: list.map(p => p.nama).join(", "), icon: "/assets/logo.png" });
    localStorage.setItem(kunci, "1");
  } catch (e) {}
}
