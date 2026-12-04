/**
 * Main Application Logic (Security Dashboard SPA)
 * Multi-device Responsive (HP / Tablet / Laptop), Shift Management, Checklist, Profile & Change Password
 * Trans Banyumas Security Patrol System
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

function simpanShiftJam() {
  localStorage.setItem('tb_shiftJam', JSON.stringify(SHIFT_JAM));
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
  simpanShiftJam();
  updateShiftUI();
  showToast(`Jam Shift ${shift} disimpan: ${m} - ${sl}`, 'ok');
}

function showPage(p) {
  document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
  const target = document.getElementById('page-' + p);
  if (target) target.classList.add('active');

  // Update active styling across Mobile Bottom Nav, Tablet Nav & Laptop Sidebar Nav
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
  if (box) {
    box.className = `rounded-2xl p-4 text-white flex items-center gap-3 shadow-md ${WARNA_KORIDOR[koridorAktif] || 'bg-blue-700'}`;
  }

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
    wrap.className = `cekItem border-2 rounded-xl py-2.5 px-3 text-xs font-bold text-left cursor-pointer transition select-none ${isChecked ? 'on bg-blue-700 text-white border-blue-700' : 'bg-white border-slate-300 text-slate-800 hover:border-blue-400'}`;
    wrap.innerHTML = `<span>${isChecked ? '✅ ' : '⚪ '}${it}</span>`;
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
  if (!val) {
    showToast('Ketik item cek baru terlebih dahulu!', 'warn');
    return;
  }
  selectedItems.add(val);
  if (!ITEMS_DEFAULT[koridorAktif].includes(val)) {
    ITEMS_DEFAULT[koridorAktif].push(val);
  }
  inp.value = '';
  renderCekItems();
  showToast(`Item "${val}" ditambahkan & diceklis ✅`, 'ok');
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
  if (btnAman) {
    btnAman.className = `py-3 rounded-xl font-extrabold border-2 text-sm transition ${s === 'aman' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-300'}`;
  }
  if (btnTemuan) {
    btnTemuan.className = `py-3 rounded-xl font-extrabold border-2 text-sm transition ${s === 'temuan' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-300'}`;
  }
}

function setKondisi(k) {
  kondisi = k;
  window.kondisi = k;
  const kondBaik = document.getElementById('kondBaik');
  const kondRusak = document.getElementById('kondRusak');
  if (kondBaik) {
    kondBaik.className = `py-2.5 rounded-xl text-xs font-extrabold border-2 ${k === 'Baik' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-300'}`;
  }
  if (kondRusak) {
    kondRusak.className = `py-2.5 rounded-xl text-xs font-extrabold border-2 ${k === 'Rusak' ? 'bg-red-600 text-white border-red-600' : 'bg-white text-slate-700 border-slate-300'}`;
  }
}

function setPrioritas(p, btn) {
  prioritas = p;
  window.prioritas = p;
  document.querySelectorAll('.priBtn').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
}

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
      ? (temuan ? `⚠️ Ada ${temuan} temuan lapangan hari ini. Harap pantau segera.` : '🎉 Semua area terpantau aman terkendali.')
      : 'Belum ada pengecekan hari ini. Pilih koridor di bawah untuk mulai patroli.';
  } catch (err) {
    console.error('Gagal memuat stats:', err);
  }
}

function bukaProfilModal() {
  const user = API.getUser() || {};
  document.getElementById('profilNama').textContent = user.nama_lengkap || '-';
  document.getElementById('profilUsername').textContent = user.username || '-';
  document.getElementById('profilRole').textContent = user.role || 'security';
  document.getElementById('profilKoridor').textContent = user.koridor_default || '-';
  document.getElementById('modalProfil').classList.remove('hidden');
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
    showToast('Password berhasil diperbarui! ✅', 'ok');
    document.getElementById('pwLama').value = '';
    document.getElementById('pwBaru').value = '';
    document.getElementById('pwKonfirm').value = '';
    tutupModal('modalProfil');
  } catch (err) {
    showToast(err.message || 'Gagal mengganti password.', 'err');
  }
}

async function handleLogout() {
  const ya = await showConfirm('Keluar Sistem?', 'Apakah Anda yakin ingin keluar dari akun patroli ini?', '👋');
  if (ya) Auth.logout();
}

// Global bindings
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
window.bukaProfilModal = bukaProfilModal;
window.simpanGantiPassword = simpanGantiPassword;
window.handleLogout = handleLogout;

// Initialize on load (Stay on Home screen so guard sees stats, shift & responsive area cards cleanly!)
document.addEventListener('DOMContentLoaded', () => {
  const user = Auth.checkAuth(['security', 'admin', 'super_admin']);
  if (!user) return;

  const n = new Date();
  const ym = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
  const fBulan = document.getElementById('filterBulan');
  const fRekap = document.getElementById('filterBulanRekap');
  if (fBulan) fBulan.value = ym;
  if (fRekap) fRekap.value = ym;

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
  renderCekItems();
  showPage('home');
});
