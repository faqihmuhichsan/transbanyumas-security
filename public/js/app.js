/**
 * Main Application Logic (Security Dashboard SPA)
 * Multi-device Responsive (HP / Tablet / Laptop), Rich Security Profile Page,
 * Shift Management, & Password Management
 * PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */

const ITEMS_DEFAULT = {
  'Koridor I': ['Start Poin Koridor', 'Pompa Air', 'Pos Jaga', 'Gerbang / Pintu', 'Parkiran', 'Lampu', 'Pagar / Tembok', 'CCTV', 'Kebersihan', 'Lainnya'],
  'Koridor II': ['Start Poin Koridor', 'Pompa Air', 'Pos Jaga', 'Gerbang / Pintu', 'Parkiran', 'Lampu', 'Pagar / Tembok', 'CCTV', 'Kebersihan', 'Lainnya'],
  'Koridor III A': ['Start Poin Koridor', 'Pompa Air', 'Pos Jaga', 'Gerbang / Pintu', 'Parkiran', 'Lampu', 'Pagar / Tembok', 'CCTV', 'Kebersihan', 'Lainnya'],
  'Koridor III B': ['Start Poin Koridor', 'Pompa Air', 'Pos Jaga', 'Gerbang / Pintu', 'Parkiran', 'Lampu', 'Pagar / Tembok', 'CCTV', 'Kebersihan', 'Lainnya'],
  'Koridor IV': ['Start Poin Koridor', 'Pompa Air', 'Pos Jaga', 'Gerbang / Pintu', 'Parkiran', 'Lampu', 'Pagar / Tembok', 'CCTV', 'Kebersihan', 'Lainnya'],
  'Kantor Pusat': ['Ruang Kantor / Office', 'Ruang Meeting', 'Pompa Air', 'Ruang Lainnya', 'Pos Jaga', 'Gerbang', 'Parkir', 'Listrik / Lampu', 'CCTV', 'Kebersihan', 'Lainnya'],
};

const WARNA_KORIDOR = {
  'Koridor I': 'bg-blue-700',
  'Koridor II': 'bg-teal-600',
  'Koridor III A': 'bg-red-600',
  'Koridor III B': 'bg-purple-700',
  'Koridor IV': 'bg-amber-500 text-slate-950',
  'Kantor Pusat': 'bg-[#0F294A]',
};

const APP_VERSION_LABEL = '4.2.0-prod';
let absensiHariIni = null;
let pwaInstallPrompt = null;

let shift = (new Date().getHours() >= 7 && new Date().getHours() < 19) ? 'Pagi' : 'Malam';
let koridorAktif = 'Koridor I';
let statusLaporan = 'aman';
let kondisi = 'Baik';
let prioritas = 'Sedang';
let selectedItems = new Set();

let SHIFT_JAM = {
  Pagi: { mulai: '07:00', selesai: '19:00' },
  Malam: { mulai: '19:00', selesai: '07:00' },
};

try {
  const s = JSON.parse(localStorage.getItem('tb_shiftJam') || 'null');
  if (s && s.Pagi && s.Malam) SHIFT_JAM = s;
} catch {}

function simpanShiftJam(manual = false) {
  localStorage.setItem('tb_shiftJam', JSON.stringify(SHIFT_JAM));
  if (manual) localStorage.setItem('tb_shiftJamCustom', '1');
}

function updateShiftButtonLabels() {
  const p = document.getElementById('btnShiftPagiJam');
  const m = document.getElementById('btnShiftMalamJam');
  if (p) p.textContent = `${SHIFT_JAM.Pagi.mulai} - ${SHIFT_JAM.Pagi.selesai}`;
  if (m) m.textContent = `${SHIFT_JAM.Malam.mulai} - ${SHIFT_JAM.Malam.selesai}`;
  const ps = document.getElementById('profShift');
  if (ps && ps.options.length >= 2) {
    ps.options[0].textContent = `Pagi (${SHIFT_JAM.Pagi.mulai} - ${SHIFT_JAM.Pagi.selesai})`;
    ps.options[1].textContent = `Malam (${SHIFT_JAM.Malam.mulai} - ${SHIFT_JAM.Malam.selesai})`;
  }
}

async function syncPublicPolicyConfig() {
  try {
    const res = await API.settings.getPublicPolicy();
    const cfg = res?.data;
    if (!cfg) return;
    window.APP_POLICY = cfg;
    window.MAX_PHOTOS_PER_REPORT = Number(cfg.max_photos_per_report) || 6;
    window.GPS_MANDATORY = cfg.gps_mandatory !== false;
    window.FOTO_MANDATORY = cfg.foto_mandatory !== false;

    const lblFoto = document.getElementById('lblFotoWajib');
    if (lblFoto) {
      lblFoto.textContent = window.FOTO_MANDATORY ? '* WAJIB' : '(OPSIONAL)';
      lblFoto.className = window.FOTO_MANDATORY ? 'text-red-600' : 'text-slate-500';
    }

    if (cfg.checklist_items) {
      if (Array.isArray(cfg.checklist_items.koridor) && cfg.checklist_items.koridor.length) {
        ['Koridor I', 'Koridor II', 'Koridor III A', 'Koridor III B', 'Koridor IV'].forEach(k => {
          ITEMS_DEFAULT[k] = cfg.checklist_items.koridor.slice();
        });
      }
      if (Array.isArray(cfg.checklist_items.kantor) && cfg.checklist_items.kantor.length) {
        ITEMS_DEFAULT['Kantor Pusat'] = cfg.checklist_items.kantor.slice();
      }
    }

    if (!localStorage.getItem('tb_shiftJamCustom')) {
      SHIFT_JAM = {
        Pagi: { mulai: cfg.shift_pagi_mulai || '07:00', selesai: cfg.shift_pagi_selesai || '19:00' },
        Malam: { mulai: cfg.shift_malam_mulai || '19:00', selesai: cfg.shift_malam_selesai || '07:00' },
      };
      simpanShiftJam(false);
    }
    updateShiftButtonLabels();
    updateShiftUI();
    renderCekItems();
  } catch {}
}

function jamShiftText(s) {
  const j = SHIFT_JAM[s] || SHIFT_JAM.Pagi;
  return `${j.mulai} - ${j.selesai}`;
}

function getDefaultCek() {
  if (koridorAktif === 'Kantor Pusat') return ['Ruang Kantor / Office', 'Ruang Meeting', 'Pompa Air'];
  return ['Start Poin Koridor', 'Pompa Air'];
}

function updateShiftUI() {
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('topShift', shift);
  setTxt('topShiftJam', jamShiftText(shift));
  setTxt('homeShiftInfo', `Shift ${shift} • ${jamShiftText(shift)}`);
  setTxt('sideShiftInfo', `Shift ${shift} • ${jamShiftText(shift)}`);
  setTxt('infoShift', shift);
  setTxt('infoJamShift', jamShiftText(shift));
  setTxt('editShiftNama', shift.toUpperCase());

  const sm = document.getElementById('shiftMulai');
  const ss = document.getElementById('shiftSelesai');
  if (sm) sm.value = SHIFT_JAM[shift].mulai;
  if (ss) ss.value = SHIFT_JAM[shift].selesai;

  document.querySelectorAll('.shiftBtn').forEach(btn => {
    const isMatch = (shift === 'Pagi' && btn.textContent.includes('PAGI')) || (shift === 'Malam' && btn.textContent.includes('MALAM'));
    btn.classList.toggle('on', isMatch);
  });
}

function pilihShift(s, btn) {
  shift = s;
  window.shift = s;
  document.querySelectorAll('.shiftBtn').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  updateShiftUI();
}

function simpanShiftEdit() {
  const m = document.getElementById('shiftMulai').value || '07:00';
  const sl = document.getElementById('shiftSelesai').value || '19:00';
  SHIFT_JAM[shift] = { mulai: m, selesai: sl };
  simpanShiftJam(true);
  updateShiftButtonLabels();
  updateShiftUI();
  showToast(`Jam Shift ${shift} disimpan: ${m} - ${sl}`, 'ok');
}

// Pages worth restoring after a refresh. "form" (Patroli) is excluded on purpose:
// it needs a corridor chosen first, so a reload always starts from Home there.
const PAGE_HASH_ROUTES = ['home', 'laporan', 'riwayat', 'rekap', 'profil'];

function showPage(p) {
  document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
  const target = document.getElementById('page-' + p);
  if (target) target.classList.add('active');

  if (PAGE_HASH_ROUTES.includes(p) && window.location.hash.replace(/^#/, '') !== p) {
    history.replaceState(null, '', '#' + p);
  }

  document.querySelectorAll('.navBtn').forEach(b => {
    const on = b.dataset.nav === p;
    const inSidebar = !!b.closest('aside');
    const inTablet = !!b.closest('header');

    if (inSidebar) {
      b.classList.toggle('bg-blue-600', on);
      b.classList.toggle('text-white', on);
      b.classList.toggle('text-slate-200', !on);
    } else if (inTablet) {
      b.classList.toggle('bg-white', on);
      b.classList.toggle('text-blue-700', on);
      b.classList.toggle('shadow-sm', on);
      b.classList.toggle('text-slate-600', !on);
    } else {
      b.classList.toggle('text-blue-700', on);
      b.classList.toggle('bg-blue-50', on);
      b.classList.toggle('text-slate-600', !on);
    }
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (p === 'home') renderHome();
  if (p === 'form') renderForm();
  if (p === 'laporan') renderLaporan();
  if (p === 'riwayat') renderRiwayat();
  if (p === 'rekap') renderRekap();
  if (p === 'profil') renderProfilPage();
}

function bukaMenu(p) {
  showPage(p);
}

function pilihKoridor(k) {
  koridorAktif = k;
  window.koridorAktif = k;
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('koridorLockText', koridorAktif);
  setTxt('infoKoridor', koridorAktif);
  setTxt('topKoridor', koridorAktif);
  setTxt('sideKoridor', koridorAktif);

  const box = document.getElementById('koridorLockBox');
  if (box) box.className = `rounded-2xl p-4 text-white flex items-center gap-3 shadow-md ${WARNA_KORIDOR[koridorAktif] || 'bg-blue-700'}`;

  selectedItems = new Set(getDefaultCek());
  window.selectedItems = selectedItems;
  if (window.setGPSData) window.setGPSData(null);
  else window.gpsData = null;

  renderCekItems();
  showPage('form');
}

function renderForm() {
  const user = API.getUser();
  const infoPetugas = document.getElementById('infoPetugas');
  const infoKoridor = document.getElementById('infoKoridor');
  const infoWaktu = document.getElementById('infoWaktu');

  if (infoPetugas) infoPetugas.textContent = user ? (user.nama_lengkap || user.username) : '-';
  if (infoKoridor) infoKoridor.textContent = koridorAktif;
  if (infoWaktu) infoWaktu.textContent = `${tanggalIndo()} • ${formatWaktu()}`;

  updateShiftUI();
  renderCekItems();
  if (window.updateGPSBox) window.updateGPSBox();
}

function renderCekItems() {
  const box = document.getElementById('listCekItem');
  if (!box) return;
  const list = ITEMS_DEFAULT[koridorAktif] || ITEMS_DEFAULT['Koridor I'];
  box.innerHTML = '';

  list.forEach(it => {
    const wrap = document.createElement('div');
    const isChecked = selectedItems.has(it);
    wrap.className = `cekItem border-2 rounded-xl py-2.5 px-3 text-xs font-bold text-left cursor-pointer transition select-none flex items-center gap-2 ${isChecked ? 'on bg-blue-700 text-white border-blue-700' : 'bg-white border-slate-300 text-slate-800 hover:border-blue-400'}`;
    wrap.innerHTML = `<span class="w-4 h-4 rounded flex items-center justify-center text-[10px] font-extrabold border shrink-0 ${isChecked ? 'bg-white text-blue-700 border-white' : 'bg-slate-50 text-slate-400 border-slate-300'}">${isChecked ? '✓' : '+'}</span><span class="truncate">${escapeHtml(it)}</span>`;
    wrap.onclick = () => {
      if (selectedItems.has(it)) selectedItems.delete(it);
      else selectedItems.add(it);
      renderCekItems();
    };
    box.appendChild(wrap);
  });
}

function tambahItemManual() {
  const inp = document.getElementById('inItemBaru');
  const val = inp ? inp.value.trim() : '';
  if (!val) { showToast('Ketik item cek baru terlebih dahulu!', 'warn'); return; }
  selectedItems.add(val);
  if (!ITEMS_DEFAULT[koridorAktif].includes(val)) ITEMS_DEFAULT[koridorAktif].push(val);
  inp.value = '';
  renderCekItems();
  showToast(`Item "${val}" ditambahkan & diceklis`, 'ok');
}

function isiTitik(v) {
  const inTitik = document.getElementById('inTitik');
  if (inTitik) inTitik.value = v;
}

function isiCatatan(v) {
  const inCat = document.getElementById('inCatatan');
  if (inCat) inCat.value = v;
}

function setStatus(s) {
  statusLaporan = s;
  window.statusLaporan = s;
  const btnAman = document.getElementById('btnAman');
  const btnTemuan = document.getElementById('btnTemuan');
  if (btnAman) btnAman.className = `py-3 rounded-xl font-extrabold border-2 text-sm transition ${s === 'aman' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-300'}`;
  if (btnTemuan) btnTemuan.className = `py-3 rounded-xl font-extrabold border-2 text-sm transition ${s === 'temuan' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-300'}`;
}

function setKondisi(k) {
  kondisi = k;
  window.kondisi = k;
  const kondBaik = document.getElementById('kondBaik');
  const kondRusak = document.getElementById('kondRusak');
  if (kondBaik) kondBaik.className = `py-2.5 rounded-xl text-xs font-extrabold border-2 ${k === 'Baik' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-300'}`;
  if (kondRusak) kondRusak.className = `py-2.5 rounded-xl text-xs font-extrabold border-2 ${k === 'Rusak' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-300'}`;
}

function setPrioritas(p, btn) {
  prioritas = p;
  window.prioritas = p;
  document.querySelectorAll('.priBtn').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
}

// ============================================================
// ABSENSI SHIFT (CHECK-IN / CHECK-OUT GPS)
// ============================================================
function ambilLokasiGPS(timeout = 8000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    const ok = (pos) => resolve({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      akurasi: Math.round(pos.coords.accuracy || 0),
    });
    navigator.geolocation.getCurrentPosition(
      ok,
      () => navigator.geolocation.getCurrentPosition(ok, () => resolve(null), { enableHighAccuracy: false, timeout: 7000, maximumAge: 120000 }),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 }
    );
  });
}

function formatKoordinat(lat, lng, akurasi) {
  if (lat === null || lat === undefined || !Number(lat)) return 'Tanpa GPS';
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)} (±${Math.round(akurasi || 0)}m)`;
}

function renderAbsensiUI() {
  const info = document.getElementById('absensiInfo');
  const detail = document.getElementById('absensiDetail');
  const badge = document.getElementById('absensiStatusBadge');
  const btnIn = document.getElementById('btnCheckIn');
  const btnOut = document.getElementById('btnCheckOut');
  if (!info || !badge) return;
  const rec = absensiHariIni;

  if (!rec) {
    badge.textContent = 'BELUM CHECK-IN';
    badge.className = 'text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600';
    info.textContent = 'Silakan check-in sebelum memulai patroli.';
    if (detail) detail.textContent = '';
    if (btnIn) btnIn.classList.remove('hidden');
    if (btnOut) btnOut.classList.add('hidden');
    return;
  }

  const tertunda = rec._pendingIn || rec._pendingOut ? ' • Menunggu sinkron' : '';

  if (!rec.check_out_at) {
    badge.textContent = 'SEDANG BERTUGAS';
    badge.className = 'text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800';
    info.textContent = `Check-in ${formatWaktu(rec.check_in_at)} • Shift ${rec.shift || '-'}`;
    if (detail) detail.textContent = `Lokasi check-in: ${formatKoordinat(rec.check_in_lat, rec.check_in_lng, rec.check_in_akurasi)}${tertunda}`;
    if (btnIn) btnIn.classList.add('hidden');
    if (btnOut) btnOut.classList.remove('hidden');
    return;
  }

  badge.textContent = 'SELESAI';
  badge.className = 'text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800';
  info.textContent = `Check-in ${formatWaktu(rec.check_in_at)} → Check-out ${formatWaktu(rec.check_out_at)}${tertunda}`;
  if (detail) {
    detail.textContent = `Shift ${rec.shift || '-'} • Check-in: ${formatKoordinat(rec.check_in_lat, rec.check_in_lng, rec.check_in_akurasi)} • Check-out: ${formatKoordinat(rec.check_out_lat, rec.check_out_lng, rec.check_out_akurasi)}`;
  }
  if (btnIn) btnIn.classList.add('hidden');
  if (btnOut) btnOut.classList.add('hidden');
}

// ============================================================
// ANTRIAN ABSENSI OFFLINE (IndexedDB store 'absensi')
// Locator GPS tetap dibaca saat offline, lalu check-in / check-out disimpan di HP
// dan dikirim otomatis saat koneksi kembali.
// ============================================================
const ABSENSI_CACHE_KEY = 'tb_absensi_cache_v1';
let absensiSyncing = false;

function tanggalWibSekarang() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function bacaCacheAbsensi() {
  try {
    const c = JSON.parse(localStorage.getItem(ABSENSI_CACHE_KEY) || 'null');
    if (c && c.tanggal === tanggalWibSekarang() && c.data) return c.data;
  } catch {}
  return null;
}

function simpanCacheAbsensi(rec) {
  try {
    if (rec && rec.id) {
      localStorage.setItem(ABSENSI_CACHE_KEY, JSON.stringify({ tanggal: rec.tanggal || tanggalWibSekarang(), data: rec }));
    } else if (!rec) {
      localStorage.removeItem(ABSENSI_CACHE_KEY);
    }
  } catch {}
}

async function antrianAbsensiSaya() {
  if (typeof offlineAbsensiAll !== 'function') return [];
  try {
    const items = await offlineAbsensiAll();
    const uid = API.getUser()?.id;
    return (items || []).filter(i => !uid || i.user_id === uid).sort((a, b) => a.id - b.id);
  } catch { return []; }
}

function gabungAbsensiLokal(serverRec, items) {
  const today = tanggalWibSekarang();
  let rec = serverRec ? { ...serverRec } : null;
  const masuk = items.find(i => i.aksi === 'check-in' && i.tanggal === today);
  if (masuk) {
    rec = {
      id: rec?.id || null,
      tanggal: today,
      shift: masuk.payload?.shift,
      koridor: masuk.payload?.koridor,
      check_in_at: masuk.waktu,
      check_in_lat: masuk.payload?.gps_lat,
      check_in_lng: masuk.payload?.gps_lng,
      check_in_akurasi: masuk.payload?.gps_akurasi,
      check_out_at: null,
      _pendingIn: true,
    };
  }
  const keluar = items.find(i => i.aksi === 'check-out' && i.tanggal === today);
  if (keluar && rec && !rec.check_out_at) {
    rec = {
      ...rec,
      check_out_at: keluar.waktu,
      check_out_lat: keluar.payload?.gps_lat,
      check_out_lng: keluar.payload?.gps_lng,
      check_out_akurasi: keluar.payload?.gps_akurasi,
      _pendingOut: true,
    };
  }
  return rec;
}

async function simpanAntrianAbsensi(item) {
  const user = API.getUser();
  const full = { ...item, user_id: user?.id || null, dibuat: Date.now() };
  await offlineAbsensiAdd(full);
  return full;
}

async function renderAbsensiHariIni() {
  let serverRec = null;
  try {
    const res = await API.absensi.getToday();
    serverRec = res?.data || null;
    simpanCacheAbsensi(serverRec);
  } catch {
    // Offline: pakai salinan absensi terakhir hari ini yang tersimpan di HP.
    serverRec = bacaCacheAbsensi();
  }
  const items = await antrianAbsensiSaya();
  absensiHariIni = gabungAbsensiLokal(serverRec, items);
  renderAbsensiUI();
}

async function ambilGpsAbsensi(aksi) {
  showToast('Mengambil titik lokasi GPS...', 'info', 2500);
  let loc = await ambilLokasiGPS();
  if (loc) return loc;
  const lanjut = await showConfirm(
    `${aksi} tanpa GPS?`,
    'Lokasi GPS tidak tersedia atau izin ditolak. Absensi tetap bisa disimpan tanpa koordinat GPS. Lanjutkan?',
    'warn'
  );
  return lanjut ? { lat: null, lng: null, akurasi: null } : null;
}

async function absensiCheckIn(btn) {
  const ya = await showConfirm('Check-in Shift Sekarang?', `Simpan kehadiran Shift ${shift} di ${koridorAktif} dengan bukti lokasi GPS?`, 'ok');
  if (!ya) return;
  showLoading(btn, 'Mengambil GPS...');
  try {
    const loc = await ambilGpsAbsensi('Check-in');
    if (!loc) return;
    const payload = {
      shift,
      koridor: koridorAktif,
      gps_lat: loc.lat,
      gps_lng: loc.lng,
      gps_akurasi: loc.akurasi,
    };
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const simpanOffline = async () => {
      const tanggal = tanggalWibSekarang();
      const items = await antrianAbsensiSaya();
      if (items.some(i => i.aksi === 'check-in' && i.tanggal === tanggal)) {
        showToast('Check-in hari ini sudah tersimpan di antrian offline.', 'info');
        return;
      }
      await simpanAntrianAbsensi({ aksi: 'check-in', tanggal, waktu: new Date().toISOString(), payload });
      await renderAbsensiHariIni();
      if (typeof renderOfflineQueueUI === 'function') renderOfflineQueueUI();
      showToast('Tidak ada koneksi. Check-in beserta lokasi GPS tersimpan di HP dan dikirim otomatis saat online.', 'warn', 6000);
    };
    if (offline) { await simpanOffline(); return; }
    try {
      const res = await API.absensi.checkInDirect(payload);
      absensiHariIni = res?.data || null;
      simpanCacheAbsensi(absensiHariIni);
      renderAbsensiUI();
      showToast('Check-in berhasil disimpan.', 'ok');
    } catch (err) {
      if (err && err.isNetworkError) { await simpanOffline(); return; }
      throw err;
    }
  } catch (err) {
    showToast(err.message || 'Gagal check-in.', 'err', 5000);
    await renderAbsensiHariIni();
  } finally {
    hideLoading(btn);
  }
}

async function absensiCheckOut(btn) {
  if (!absensiHariIni || !absensiHariIni.check_in_at) { showToast('Data check-in hari ini belum ditemukan.', 'warn'); return; }
  if (absensiHariIni.check_out_at) { showToast('Absensi hari ini sudah check-out.', 'info'); return; }
  const ya = await showConfirm('Check-out Shift Sekarang?', 'Simpan waktu selesai shift beserta bukti lokasi GPS?', 'ok');
  if (!ya) return;
  showLoading(btn, 'Mengambil GPS...');
  try {
    const loc = await ambilGpsAbsensi('Check-out');
    if (!loc) return;
    const payload = { gps_lat: loc.lat, gps_lng: loc.lng, gps_akurasi: loc.akurasi };
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const simpanOffline = async () => {
      const tanggal = tanggalWibSekarang();
      const items = await antrianAbsensiSaya();
      if (items.some(i => i.aksi === 'check-out' && i.tanggal === tanggal)) {
        showToast('Check-out hari ini sudah tersimpan di antrian offline.', 'info');
        return;
      }
      const pin = items.filter(i => i.aksi === 'check-in' && i.tanggal === tanggal).pop();
      await simpanAntrianAbsensi({
        aksi: 'check-out',
        tanggal,
        waktu: new Date().toISOString(),
        payload,
        server_id: absensiHariIni._pendingIn ? null : (absensiHariIni.id || null),
        ref_id: pin ? pin.id : null,
      });
      await renderAbsensiHariIni();
      if (typeof renderOfflineQueueUI === 'function') renderOfflineQueueUI();
      showToast('Tidak ada koneksi. Check-out beserta lokasi GPS tersimpan di HP dan dikirim otomatis saat online.', 'warn', 6000);
    };
    if (offline) { await simpanOffline(); return; }
    try {
      if (!absensiHariIni.id) {
        // Check-in masih di antrian offline: simpan berurutan, lalu coba kirim sekarang.
        await simpanOffline();
        await syncAbsensiQueue(false);
        return;
      }
      const res = await API.absensi.checkOutDirect(absensiHariIni.id, payload);
      absensiHariIni = res?.data || absensiHariIni;
      simpanCacheAbsensi(absensiHariIni);
      renderAbsensiUI();
      showToast('Check-out berhasil disimpan.', 'ok');
    } catch (err) {
      if (err && err.isNetworkError) { await simpanOffline(); return; }
      throw err;
    }
  } catch (err) {
    showToast(err.message || 'Gagal check-out.', 'err', 5000);
    await renderAbsensiHariIni();
  } finally {
    hideLoading(btn);
  }
}

async function syncAbsensiQueue(manual = false) {
  if (absensiSyncing) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    if (manual) showToast('Masih offline. Absensi menunggu koneksi internet.', 'warn');
    return;
  }
  let items = [];
  try { items = await antrianAbsensiSaya(); } catch { return; }
  if (!items.length) { await renderAbsensiHariIni(); return; }

  absensiSyncing = true;
  let ok = 0;
  let rejected = 0;
  const mapId = {};
  try {
    for (const item of items) {
      try {
        if (item.aksi === 'check-in') {
          const res = await API.absensi.checkInDirect({ ...item.payload, waktu_check_in: item.waktu });
          if (res?.data?.id) mapId[item.id] = res.data.id;
          await offlineAbsensiDelete(item.id);
          ok++;
        } else if (item.aksi === 'check-out') {
          let sid = item.server_id || (item.ref_id ? mapId[item.ref_id] : null) || null;
          if (!sid) {
            const t = await API.absensi.getToday(item.tanggal);
            sid = t?.data?.id || null;
          }
          if (!sid) {
            const notFound = new Error('Data check-in belum ada di server.');
            notFound.status = 404;
            throw notFound;
          }
          await API.absensi.checkOutDirect(sid, { ...item.payload, waktu_check_out: item.waktu });
          await offlineAbsensiDelete(item.id);
          ok++;
        } else {
          await offlineAbsensiDelete(item.id);
        }
      } catch (err) {
        if (err && err.isNetworkError) break;
        const status = err && err.status;
        if (status && [400, 404, 422].includes(status)) {
          // Ditolak server (misal sudah tercatat): buang agar antrian tidak menggantung.
          await offlineAbsensiDelete(item.id);
          rejected++;
          showToast(`Absensi offline ditolak server: ${err.message}`, 'err', 6000);
        } else {
          break;
        }
      }
    }
  } finally {
    absensiSyncing = false;
  }
  await renderAbsensiHariIni();
  if (typeof renderOfflineQueueUI === 'function') renderOfflineQueueUI();
  if (ok) showToast(`${ok} absensi offline berhasil dikirim ke server.`, 'ok', 5000);
  else if (manual && !rejected) showToast('Sinkronisasi absensi belum berhasil. Periksa koneksi internet lalu coba lagi.', 'warn');
}

// ============================================================
// INSTALL PWA (Tambah ke Layar Utama)
// ============================================================
function installPwa() {
  if (!pwaInstallPrompt) {
    showToast('Buka menu browser lalu pilih "Install aplikasi" atau "Tambahkan ke layar utama".', 'info', 5000);
    return;
  }
  pwaInstallPrompt.prompt();
  pwaInstallPrompt.userChoice.finally(() => {
    pwaInstallPrompt = null;
    const btn = document.getElementById('btnInstallPwa');
    if (btn) btn.classList.add('hidden');
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  pwaInstallPrompt = e;
  const btn = document.getElementById('btnInstallPwa');
  if (btn) btn.classList.remove('hidden');
});
window.addEventListener('appinstalled', () => {
  const btn = document.getElementById('btnInstallPwa');
  if (btn) btn.classList.add('hidden');
  showToast('Aplikasi Security Patrol berhasil dipasang di perangkat.', 'ok');
});

async function renderHome() {
  const user = API.getUser();
  if (user) {
    const nama = user.nama_lengkap || user.nama || user.username || 'Petugas';
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('namaPetugas', nama);
    setTxt('sideNamaPetugas', nama);
    setTxt('sideAvatar', nama.charAt(0).toUpperCase());
  }

  document.getElementById('tanggalHome').textContent = tanggalIndo();
  updateShiftUI();
  const verEls = ['dashboardVersion', 'appVersionLabel'];
  verEls.forEach(id => { const el = document.getElementById(id); if (el) el.textContent = APP_VERSION_LABEL; });
  renderAbsensiHariIni();
  if (typeof window.renderOfflineQueueUI === 'function') window.renderOfflineQueueUI();

  try {
    const res = await API.laporan.getStatsToday();
    const stats = res.data || {};
    const total = stats.total_hari_ini ?? stats.total ?? 0;
    const aman = stats.aman ?? 0;
    const temuan = stats.temuan ?? 0;

    document.getElementById('statHariIni').textContent = total;
    document.getElementById('statAman').textContent = aman;
    document.getElementById('statTemuan').textContent = temuan;

    document.getElementById('progressText').textContent = `${total} laporan patroli masuk hari ini`;
    document.getElementById('progressSub').textContent = total
      ? (temuan ? `Terdapat ${temuan} temuan lapangan hari ini. Segera lakukan koordinasi dan tindak lanjut.` : 'Seluruh koridor terpantau aman dan kondusif.')
      : 'Belum ada laporan hari ini. Pilih koridor di bawah untuk memulai patroli.';
  } catch (err) {
    console.error('Gagal memuat stats:', err);
  }
}

// ============================================================
// DEDICATED SECURITY PROFILE PAGE (#page-profil)
// ============================================================
async function renderProfilPage() {
  let user = API.getUser() || {};
  try {
    const meRes = await API.auth.me();
    // The token is the source of truth: always replace any stale cached identity.
    if (meRes?.data) {
      user = meRes.data;
      API.setUser(user);
    }
  } catch {}

  const nama = user.nama_lengkap || user.username || 'Petugas';
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };

  // Keep sidebar & home identity synchronized with active user
  setTxt('sideNamaPetugas', nama);
  setTxt('sideAvatar', nama.charAt(0).toUpperCase());
  setTxt('namaPetugas', nama);

  // KTA Digital Display
  setTxt('ktaNama', nama);
  setTxt('ktaNoId', user.no_id_karyawan || `2156${String(user.id || 1).padStart(4, '0')}`);
  setTxt('ktaDivisi', user.divisi || 'SECURITY');
  setTxt('ktaJabatan', user.jabatan || user.role_label || 'Petugas Security');
  setTxt('ktaKoridor', user.koridor_default || 'Koridor I');
  setTxt('ktaShift', `Shift ${user.shift_default || 'Pagi'}`);
  setTxt('ktaNoHp', user.no_hp || '-');
  setTxt('ktaUsername', `@${user.username || '-'}`);

  const avatarEl = document.getElementById('ktaAvatarImg');
  const avatarText = document.getElementById('ktaAvatarInitial');
  if (user.foto_profil && avatarEl && avatarText) {
    avatarEl.src = user.foto_profil;
    avatarEl.classList.remove('hidden');
    avatarText.classList.add('hidden');
  } else if (avatarEl && avatarText) {
    avatarEl.classList.add('hidden');
    avatarText.classList.remove('hidden');
    avatarText.textContent = nama.charAt(0).toUpperCase();
  }

  // Ensure Jabatan select never renders empty for custom roles
  const jabatanVal = user.jabatan || user.role_label || 'Petugas Security';
  const selJabatan = document.getElementById('profJabatan');
  if (selJabatan) {
    const exists = Array.from(selJabatan.options).some(o => o.value === jabatanVal);
    if (!exists && jabatanVal) {
      const opt = document.createElement('option');
      opt.value = jabatanVal;
      opt.textContent = jabatanVal;
      selJabatan.appendChild(opt);
    }
    selJabatan.value = jabatanVal;
  }

  // Ensure Koridor select includes user's assigned koridor
  const korBase = (user.koridor_default || 'Koridor I').split(' (')[0];
  const selKoridor = document.getElementById('profKoridor');
  if (selKoridor) {
    const korExists = Array.from(selKoridor.options).some(o => o.value === korBase);
    if (!korExists && korBase) {
      const opt = document.createElement('option');
      opt.value = korBase;
      opt.textContent = korBase;
      selKoridor.appendChild(opt);
    }
    selKoridor.value = korBase;
  }

  // Fill remaining Edit Profile Form
  setVal('profNama', nama);
  setVal('profNoId', user.no_id_karyawan || `2156${String(user.id || 1).padStart(4, '0')}`);
  setVal('profDivisi', user.divisi || 'SECURITY');
  setVal('profNoHp', user.no_hp || '');
  setVal('profShift', user.shift_default || 'Pagi');
  setVal('profAlamat', user.alamat || '');

  // Load Personal Monthly Stats & Pool Contact Info
  const ym = new Date().toISOString().slice(0, 7);
  try {
    const [lapRes, polRes] = await Promise.all([
      API.laporan.getAll({ user_id: user.id, limit: 200 }),
      API.settings.getPublicPolicy(),
    ]);
    const myReports = (lapRes?.data || []).filter(r => (r.waktu_patroli || r.created_at || '').startsWith(ym));
    setTxt('profStatPatroli', myReports.length);
    setTxt('profStatAman', myReports.filter(r => r.status === 'aman').length);
    setTxt('profStatTemuan', myReports.filter(r => r.status === 'temuan').length);

    const cfg = polRes?.data;
    if (cfg) {
      setTxt('poolPhoneText', cfg.pool_phone || '081353297288');
      setTxt('poolEmailText', cfg.hr_email || 'hrbanyumasraya@gmail.com');
      setTxt('poolAddressText', cfg.pool_address || 'Jl. Sultan Agung No. 11 Karangklesem, Purwokerto');
      const waLink = document.getElementById('poolWaLink');
      if (waLink && cfg.pool_phone) {
        const clean = cfg.pool_phone.replace(/^0/, '62').replace(/\D/g, '');
        waLink.href = `https://wa.me/${clean}`;
      }
    }
  } catch {}
}

function uploadFotoProfil(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = async () => {
      const size = 240;
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      c.getContext('2d').drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      const dataUrl = c.toDataURL('image/jpeg', 0.78);
      try {
        await API.auth.updateProfile({ foto_profil: dataUrl });
        showToast('Foto profil ID Card berhasil diperbarui!', 'ok');
        renderProfilPage();
      } catch (err) {
        showToast(err.message || 'Gagal menyimpan foto profil.', 'err');
      }
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
  e.target.value = '';
}

async function simpanProfilPetugas(e) {
  e.preventDefault();
  const payload = {
    nama_lengkap: document.getElementById('profNama').value.trim(),
    no_id_karyawan: document.getElementById('profNoId').value.trim(),
    divisi: document.getElementById('profDivisi').value.trim() || 'SECURITY',
    jabatan: document.getElementById('profJabatan').value.trim() || 'Petugas Security',
    no_hp: document.getElementById('profNoHp').value.trim(),
    koridor_default: document.getElementById('profKoridor').value,
    shift_default: document.getElementById('profShift').value,
    alamat: document.getElementById('profAlamat').value.trim(),
  };
  if (!payload.nama_lengkap || !payload.no_id_karyawan) {
    showToast('Nama lengkap & No. ID Karyawan wajib diisi!', 'warn');
    return;
  }

  try {
    const res = await API.auth.updateProfile(payload);
    if (res?.data) API.setUser(res.data);
    showToast('Biodata profil berhasil disimpan!', 'ok');
    renderProfilPage();
    renderHome();
  } catch (err) {
    showToast(err.message || 'Gagal menyimpan biodata.', 'err');
  }
}

async function simpanGantiPassword(e) {
  e.preventDefault();
  const lama = document.getElementById('pwLama').value;
  const baru = document.getElementById('pwBaru').value;
  const konf = document.getElementById('pwKonfirm').value;

  if (baru !== konf) {
    showToast('Konfirmasi password baru tidak cocok!', 'warn');
    return;
  }
  try {
    await API.auth.changePassword(lama, baru);
    showToast('Password berhasil diperbarui!', 'ok');
    ['pwLama', 'pwBaru', 'pwKonfirm'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
      resetPasswordField(id);
    });
    const cached = API.getUser();
    if (cached) {
      cached.must_change_password = false;
      API.setUser(cached);
    }
  } catch (err) {
    showToast(err.message || 'Gagal mengganti password.', 'err');
  }
}

async function bukaKebijakanPrivasiProfil() {
  try {
    const res = await API.settings.getPublicPolicy();
    const cfg = res?.data || {};
    document.getElementById('profPrivacyTitle').textContent = cfg.privacy_policy_title || 'Kebijakan Privasi Trans Banyumas';
    document.getElementById('profPrivacyText').textContent = cfg.privacy_policy_text || '';
    document.getElementById('modalPrivacyProfil').classList.remove('hidden');
  } catch {
    showToast('Gagal memuat kebijakan privasi.', 'err');
  }
}

async function handleLogout() {
  const ya = await showConfirm('Keluar Sistem?', 'Apakah Anda yakin ingin keluar dari akun patroli ini?', 'logout');
  if (ya) Auth.logout();
}

window.ITEMS_DEFAULT = ITEMS_DEFAULT;
window.WARNA_KORIDOR = WARNA_KORIDOR;
window.shift = shift;
window.koridorAktif = koridorAktif;
window.statusLaporan = statusLaporan;
window.kondisi = kondisi;
window.prioritas = prioritas;
window.selectedItems = selectedItems;
window.jamShiftText = jamShiftText;
window.getDefaultCek = getDefaultCek;
window.pilihShift = pilihShift;
window.simpanShiftEdit = simpanShiftEdit;
window.showPage = showPage;
window.bukaMenu = bukaMenu;
window.pilihKoridor = pilihKoridor;
window.renderCekItems = renderCekItems;
window.tambahItemManual = tambahItemManual;
window.isiTitik = isiTitik;
window.isiCatatan = isiCatatan;
window.setStatus = setStatus;
window.setKondisi = setKondisi;
window.setPrioritas = setPrioritas;
window.renderHome = renderHome;
window.renderProfilPage = renderProfilPage;
window.uploadFotoProfil = uploadFotoProfil;
window.simpanProfilPetugas = simpanProfilPetugas;
window.simpanGantiPassword = simpanGantiPassword;
window.bukaKebijakanPrivasiProfil = bukaKebijakanPrivasiProfil;
window.handleLogout = handleLogout;
window.absensiCheckIn = absensiCheckIn;
window.absensiCheckOut = absensiCheckOut;
window.renderAbsensiHariIni = renderAbsensiHariIni;
window.syncAbsensiQueue = syncAbsensiQueue;

window.addEventListener('online', () => { syncAbsensiQueue(false); });
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => { if (navigator.onLine) syncAbsensiQueue(false); }, 1500);
});
window.installPwa = installPwa;
window.APP_VERSION_LABEL = APP_VERSION_LABEL;

document.addEventListener('DOMContentLoaded', async () => {
  let user = Auth.checkAuth();
  if (!user) return;

  // Roles configured for the admin panel must never land on the field dashboard,
  // unless they open it explicitly to submit a patrol report (?patrol=1).
  const patrolMode = new URLSearchParams(window.location.search).get('patrol') === '1';
  if (Auth.isAdminPanelUser(user) && !patrolMode) {
    window.location.href = Auth.getRedirectUrl('admin.html');
    return;
  }
  if (Auth.isAdminPanelUser(user) && patrolMode) {
    const btn = document.getElementById('btn-panel-admin');
    if (btn) btn.classList.remove('hidden');
  }

  // Trust the token-bound profile, never a stale cached identity from another login.
  try {
    const me = await API.auth.me();
    if (me?.data) { user = me.data; API.setUser(user); }
  } catch { }

  const n = new Date();
  const ym = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
  const fBulan = document.getElementById('filterBulan');
  const fRekap = document.getElementById('filterBulanRekap');
  const fRiwayat = document.getElementById('riwayatFilterBulan');
  if (fBulan) fBulan.value = ym;
  if (fRekap) fRekap.value = ym;
  if (fRiwayat) fRiwayat.value = ym;

  if (user.koridor_default) {
    koridorAktif = user.koridor_default.split(' (')[0];
    window.koridorAktif = koridorAktif;
  }

  const korText = document.getElementById('koridorLockText');
  const infoKor = document.getElementById('infoKoridor');
  const topKor = document.getElementById('topKoridor');
  const sideKor = document.getElementById('sideKoridor');
  if (korText) korText.textContent = koridorAktif;
  if (infoKor) infoKor.textContent = koridorAktif;
  if (topKor) topKor.textContent = koridorAktif;
  if (sideKor) sideKor.textContent = koridorAktif;

  selectedItems = new Set(getDefaultCek());
  window.selectedItems = selectedItems;
  await syncPublicPolicyConfig();
  renderCekItems();
  const hashPage = window.location.hash.replace(/^#/, '');
  showPage(PAGE_HASH_ROUTES.includes(hashPage) ? hashPage : 'home');

  if (user.must_change_password) {
    showToast('Sandi Anda masih sandi sementara dari admin. Silakan ganti sekarang di menu Profil.', 'warn', 8000);
    showPage('profil');
    setTimeout(() => document.getElementById('pwLama')?.focus(), 400);
  }
});
