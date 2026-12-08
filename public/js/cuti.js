/**
 * Modul Pengajuan Cuti, Izin, Long Shift, Tukar Shift, Tukar Libur & Umumnya
 * Sesuai Formulir Resmi PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */

let selectedJenisCuti = 'Cuti';
let cacheCutiList = [];

function initCutiForm() {
  const user = API.getUser() || {};
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = addDaysIso(today, 1);
  const afterTomorrow = addDaysIso(today, 2);

  const setVal = (id, v) => { const el = document.getElementById(id); if (el && !el.value) el.value = v; };
  const forceVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };

  forceVal('cutiPemohonNama', user.nama_lengkap || user.username || '');
  forceVal('cutiPemohonNoId', user.no_id_karyawan || '');
  forceVal('cutiPemohonDivisi', user.divisi || 'SECURITY');

  setVal('cutiTglPengajuan', today);
  setVal('cutiTglMulai', tomorrow);
  setVal('cutiTglSelesai', tomorrow);
  setVal('cutiTglMasuk', afterTomorrow);

  pilihJenisCuti(selectedJenisCuti);
  updateDurasiCuti();
  renderDaftarCutiSaya();
}

function addDaysIso(isoDate, days) {
  try {
    const d = new Date(isoDate);
    if (isNaN(d.getTime())) return isoDate;
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  } catch { return isoDate; }
}

function pilihJenisCuti(jenis, btn = null) {
  selectedJenisCuti = jenis;
  document.querySelectorAll('.jenisCutiBtn').forEach(b => {
    const isMatch = b.dataset.jenis === jenis;
    b.classList.toggle('bg-[#0F294A]', isMatch);
    b.classList.toggle('text-white', isMatch);
    b.classList.toggle('border-[#0F294A]', isMatch);
    b.classList.toggle('bg-white', !isMatch);
    b.classList.toggle('text-slate-800', !isMatch);
    b.classList.toggle('border-slate-300', !isMatch);
  });

  const hintEl = document.getElementById('cutiPenggantiHint');
  if (hintEl) {
    if (jenis === 'Tukar Shift' || jenis === 'Tukar Libur') {
      hintEl.textContent = '(Disarankan mengisi rekan Security pengganti di bawah)';
      hintEl.className = 'text-[11px] font-bold text-amber-700';
    } else if (jenis === 'Umumnya') {
      hintEl.textContent = '(Kategori Umumnya untuk izin khusus/urusan dinas/mendadak di luar 5 kategori)';
      hintEl.className = 'text-[11px] font-bold text-blue-700';
    } else {
      hintEl.textContent = '(Isi jika ada rekan Security yang menggantikan tugas)';
      hintEl.className = 'text-[11px] text-slate-500';
    }
  }
}

function updateDurasiCuti(autoSetMasuk = false) {
  const mulaiEl = document.getElementById('cutiTglMulai');
  const selesaiEl = document.getElementById('cutiTglSelesai');
  const masukEl = document.getElementById('cutiTglMasuk');
  const badge = document.getElementById('cutiDurasiBadge');

  if (!mulaiEl || !selesaiEl) return;
  if (selesaiEl.value && mulaiEl.value && selesaiEl.value < mulaiEl.value) {
    selesaiEl.value = mulaiEl.value;
  }

  if (autoSetMasuk && masukEl && (selesaiEl.value || mulaiEl.value)) {
    masukEl.value = addDaysIso(selesaiEl.value || mulaiEl.value, 1);
  }

  if (mulaiEl.value && selesaiEl.value && badge) {
    const s = new Date(mulaiEl.value);
    const e = new Date(selesaiEl.value);
    const days = Math.max(1, Math.round((e - s) / 86400000) + 1);
    badge.textContent = `Durasi: ${days} Hari`;
  }
}

function isiContohAlasanCuti(teks) {
  const el = document.getElementById('cutiAlasan');
  if (el) el.value = teks;
}

function bukaContohFormulirCuti() {
  const modal = document.getElementById('modalContohCuti');
  if (modal) modal.classList.remove('hidden');
}

function terapkanContohKeForm() {
  const today = new Date().toISOString().slice(0, 10);
  const start = addDaysIso(today, 1);
  const end = addDaysIso(today, 2);
  const masuk = addDaysIso(today, 3);

  const user = API.getUser() || {};
  document.getElementById('cutiPemohonNama').value = user.nama_lengkap || '';
  document.getElementById('cutiPemohonNoId').value = user.no_id_karyawan || '';
  document.getElementById('cutiPemohonDivisi').value = user.divisi || 'SECURITY';

  pilihJenisCuti('Cuti');
  document.getElementById('cutiTglPengajuan').value = today;
  document.getElementById('cutiTglMulai').value = start;
  document.getElementById('cutiTglSelesai').value = end;
  document.getElementById('cutiTglMasuk').value = masuk;
  document.getElementById('cutiAlasan').value = 'Keperluan keluarga penting (acara keluarga di luar kota) dan sudah berkoordinasi serah terima jaga.';
  document.getElementById('cutiPenggantiNama').value = '';
  document.getElementById('cutiPenggantiNoId').value = '';
  document.getElementById('cutiPenggantiDivisi').value = 'SECURITY';
  document.getElementById('cutiPernyataan').checked = true;

  updateDurasiCuti(false);
  tutupModal('modalContohCuti');
  showToast('Contoh pengisian formulir telah diterapkan! Silakan sesuaikan tanggal/alasan Anda.', 'ok', 4000);
}

async function kirimPengajuanCuti(e) {
  if (e && e.preventDefault) e.preventDefault();

  const payload = {
    pemohon_nama: document.getElementById('cutiPemohonNama').value.trim(),
    pemohon_no_id: document.getElementById('cutiPemohonNoId').value.trim(),
    pemohon_divisi: document.getElementById('cutiPemohonDivisi').value.trim() || 'SECURITY',
    jenis_permohonan: selectedJenisCuti,
    tgl_pengajuan: document.getElementById('cutiTglPengajuan').value,
    tgl_mulai: document.getElementById('cutiTglMulai').value,
    tgl_selesai: document.getElementById('cutiTglSelesai').value || document.getElementById('cutiTglMulai').value,
    tgl_masuk: document.getElementById('cutiTglMasuk').value,
    alasan: document.getElementById('cutiAlasan').value.trim(),
    pengganti_nama: document.getElementById('cutiPenggantiNama').value.trim(),
    pengganti_no_id: document.getElementById('cutiPenggantiNoId').value.trim(),
    pengganti_divisi: document.getElementById('cutiPenggantiDivisi').value.trim() || 'SECURITY',
    kota_surat: window.APP_POLICY?.kota_surat || 'Purwokerto',
    pernyataan_setuju: document.getElementById('cutiPernyataan').checked,
  };

  if (!payload.pemohon_nama || !payload.pemohon_no_id || !payload.tgl_pengajuan || !payload.tgl_mulai || !payload.tgl_masuk || !payload.alasan) {
    showToast('Harap lengkapi semua kolom wajib pada formulir cuti/izin!', 'warn');
    return;
  }
  if (!payload.pernyataan_setuju) {
    showToast('Harap centang persetujuan surat pernyataan tanggung jawab!', 'warn');
    return;
  }

  const btn = document.getElementById('btnKirimCuti');
  showLoading(btn, 'Mengirim pengajuan...');
  try {
    const res = await API.cuti.create(payload);
    showToast('Formulir cuti/izin berhasil diajukan & masuk ke rekap!', 'ok', 4000);
    document.getElementById('cutiAlasan').value = '';
    document.getElementById('cutiPenggantiNama').value = '';
    document.getElementById('cutiPenggantiNoId').value = '';
    document.getElementById('cutiPernyataan').checked = false;
    await renderDaftarCutiSaya();
    if (res?.data?.id) previewSuratCutiResmi(res.data);
  } catch (err) {
    showToast(err.message || 'Gagal mengajukan formulir.', 'err');
  } finally {
    hideLoading(btn);
  }
}

async function renderDaftarCutiSaya() {
  const box = document.getElementById('listCutiSaya');
  if (!box) return;
  box.innerHTML = '<p class="text-xs text-slate-500 text-center py-4">Memuat riwayat pengajuan...</p>';

  try {
    const res = await API.cuti.getAll({ limit: 100 });
    cacheCutiList = res?.data || [];
    if (!cacheCutiList.length) {
      box.innerHTML = '<div class="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">Belum ada pengajuan cuti/izin yang tersimpan.</div>';
      return;
    }

    box.innerHTML = cacheCutiList.map(c => {
      const stClass = c.status === 'disetujui'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : c.status === 'ditolak'
          ? 'bg-red-100 text-red-800 border-red-200'
          : 'bg-amber-100 text-amber-800 border-amber-200';
      const stLabel = c.status === 'disetujui' ? 'Disetujui' : c.status === 'ditolak' ? 'Ditolak' : 'Menunggu';

      return `
        <div class="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
          <div class="flex items-start justify-between gap-2">
            <div>
              <span class="inline-block bg-[#0F294A] text-white text-[11px] font-extrabold px-2.5 py-0.5 rounded-full">${escapeHtml(c.jenis_permohonan)}</span>
              <span class="text-[11px] text-slate-500 font-semibold ml-1.5">Diajukan: ${formatTglPendek(c.tgl_pengajuan)}</span>
            </div>
            <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${stClass}">${stLabel}</span>
          </div>

          <div class="grid grid-cols-2 gap-2 bg-slate-50 rounded-xl p-2.5 text-xs">
            <div>
              <p class="text-[10px] font-bold text-slate-500 uppercase">Tanggal Izin / Cuti</p>
              <p class="font-extrabold text-slate-900">${formatTglPendek(c.tgl_mulai)}${c.tgl_selesai && c.tgl_selesai !== c.tgl_mulai ? ' – ' + formatTglPendek(c.tgl_selesai) : ''} (${c.jumlah_hari || 1} hr)</p>
            </div>
            <div>
              <p class="text-[10px] font-bold text-slate-500 uppercase">Tanggal Masuk Kembali</p>
              <p class="font-extrabold text-blue-700">${formatTglPendek(c.tgl_masuk)}</p>
            </div>
          </div>

          <p class="text-xs text-slate-700 font-medium"><b>Alasan:</b> ${escapeHtml(c.alasan)}</p>
          ${c.pengganti_nama ? `<p class="text-xs text-slate-600"><b>Pengganti:</b> ${escapeHtml(c.pengganti_nama)} (${escapeHtml(c.pengganti_no_id || '-')})</p>` : ''}
          ${c.catatan_approver ? `<p class="text-xs bg-blue-50 text-blue-900 p-2 rounded-lg font-semibold">Catatan Atasan: ${escapeHtml(c.catatan_approver)}</p>` : ''}

          <div class="flex flex-wrap gap-2 pt-1">
            <button onclick='previewSuratCutiResmiById(${c.id})' class="flex-1 bg-slate-900 hover:bg-slate-800 text-white py-2 px-3 rounded-xl text-xs font-bold">Surat Resmi / PDF</button>
            <button onclick='shareCutiWA(${c.id})' class="flex-1 bg-[#25D366] hover:bg-emerald-500 text-slate-950 py-2 px-3 rounded-xl text-xs font-extrabold">Share ke WA</button>
            ${c.status === 'menunggu' ? `<button onclick='batalkanCuti(${c.id})' class="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 py-2 px-3 rounded-xl text-xs font-bold">Hapus</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    box.innerHTML = `<p class="text-xs text-red-600 font-bold text-center py-4">${err.message}</p>`;
  }
}

async function batalkanCuti(id) {
  const ya = await showConfirm('Batalkan Pengajuan?', 'Pengajuan cuti/izin yang masih menunggu ini akan dihapus.', 'delete');
  if (!ya) return;
  try {
    await API.cuti.delete(id);
    showToast('Pengajuan berhasil dibatalkan.', 'ok');
    renderDaftarCutiSaya();
  } catch (err) {
    showToast(err.message, 'err');
  }
}

function previewSuratCutiResmiById(id) {
  const item = cacheCutiList.find(x => x.id === id);
  if (item) previewSuratCutiResmi(item);
}

function formatTglPendek(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch { return iso; }
}

function formatTglLengkap(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch { return iso; }
}

/**
 * Generates Official Printable Form HTML matching PT. Banyumas Raya Transportasi paper layout!
 */
function buildSuratCutiHtml(c) {
  const check = (j) => c.jenis_permohonan === j ? '☑' : '☐';
  const periodStr = c.tgl_selesai && c.tgl_selesai !== c.tgl_mulai
    ? `${formatTglLengkap(c.tgl_mulai)} s/d ${formatTglLengkap(c.tgl_selesai)}`
    : formatTglLengkap(c.tgl_mulai);

  return `
    <div class="bg-white text-slate-900 p-6 sm:p-8 border-2 border-slate-800 rounded-xl shadow-inner font-serif text-sm leading-relaxed" id="printableSuratCuti">
      <!-- Kop Surat Resmi -->
      <div class="flex items-center gap-4 border-b-4 border-double border-slate-900 pb-3 mb-4">
        <img src="assets/img/logo-transbanyumas.png" alt="Logo" class="w-14 h-14 object-contain shrink-0">
        <div class="flex-1 text-center">
          <h2 class="text-base sm:text-lg font-extrabold tracking-wide uppercase">PT. BANYUMAS RAYA TRANSPORTASI</h2>
          <p class="text-xs sm:text-sm font-bold italic">"Trans Banyumas"</p>
          <p class="text-[10px] sm:text-[11px] font-sans">${escapeHtml(window.APP_POLICY?.pool_address || 'POOL TERPADU : JALAN SULTAN AGUNG NO. 11 KEL. KARANGKLESEM, PURWOKERTO')}</p>
          <p class="text-[10px] sm:text-[11px] font-sans">Telp. : ${escapeHtml(window.APP_POLICY?.pool_phone || '081353297288')} • Email : ${escapeHtml(window.APP_POLICY?.hr_email || 'hrbanyumasraya@gmail.com')}</p>
        </div>
      </div>

      <div class="text-center mb-4">
        <h3 class="font-extrabold text-sm sm:text-base uppercase underline">FORMULIR PERMOHONAN IZIN</h3>
        <p class="font-bold text-xs sm:text-sm uppercase">TUKAR LIBUR / TUKAR SHIFT / CUTI / UMUMNYA</p>
      </div>

      <table class="w-full text-xs sm:text-sm mb-3">
        <tr><td class="w-36 py-0.5 font-semibold">Nama</td><td class="w-4">:</td><td class="border-b border-dotted border-slate-500 font-bold">${c.pemohon_nama}</td></tr>
        <tr><td class="py-0.5 font-semibold">No. ID</td><td>:</td><td class="border-b border-dotted border-slate-500 font-bold">${c.pemohon_no_id}</td></tr>
        <tr><td class="py-0.5 font-semibold">Divisi</td><td>:</td><td class="border-b border-dotted border-slate-500 font-bold">${c.pemohon_divisi || 'SECURITY'}</td></tr>
      </table>

      <p class="mb-2 text-xs sm:text-sm font-semibold">Dengan ini mengajukan permohonan izin:</p>
      <div class="grid grid-cols-3 gap-2 text-xs sm:text-sm font-bold mb-3 px-2 py-2 bg-slate-50 border border-slate-300 rounded">
        <span>${check('Izin')} Izin</span>
        <span>${check('Long Shift')} Long Shift</span>
        <span>${check('Cuti')} Cuti</span>
        <span>${check('Tukar Shift')} Tukar Shift</span>
        <span>${check('Tukar Libur')} Tukar Libur</span>
        <span>${check('Umumnya')} Umumnya</span>
      </div>

      <table class="w-full text-xs sm:text-sm mb-4">
        <tr><td class="w-40 py-1 font-semibold">Tgl Pengajuan</td><td class="w-4">:</td><td class="border-b border-dotted border-slate-500">${formatTglLengkap(c.tgl_pengajuan)}</td></tr>
        <tr><td class="py-1 font-semibold">Hari / Tgl Cuti/Izin</td><td>:</td><td class="border-b border-dotted border-slate-500 font-bold">${periodStr} (${c.jumlah_hari || 1} Hari)</td></tr>
        <tr><td class="py-1 font-semibold">Tgl Masuk Kembali</td><td>:</td><td class="border-b border-dotted border-slate-500 font-bold text-blue-900">${formatTglLengkap(c.tgl_masuk)}</td></tr>
        <tr><td class="py-1 font-semibold align-top">Alasan</td><td class="align-top">:</td><td class="border-b border-dotted border-slate-500">${c.alasan}</td></tr>
      </table>

      <p class="font-bold text-xs sm:text-sm mb-1">Pengganti,</p>
      <table class="w-full text-xs sm:text-sm mb-4">
        <tr><td class="w-40 py-0.5 font-semibold">Nama</td><td class="w-4">:</td><td class="border-b border-dotted border-slate-500">${c.pengganti_nama || '-'}</td></tr>
        <tr><td class="py-0.5 font-semibold">No. ID</td><td>:</td><td class="border-b border-dotted border-slate-500">${c.pengganti_no_id || '-'}</td></tr>
        <tr><td class="py-0.5 font-semibold">Divisi</td><td>:</td><td class="border-b border-dotted border-slate-500">${c.pengganti_nama ? (c.pengganti_divisi || 'SECURITY') : '-'}</td></tr>
      </table>

      <p class="text-xs italic bg-slate-50 p-2.5 border border-slate-300 rounded mb-4">
        "Surat ini dibuat dan diajukan sesuai dengan alasan yang saya ajukan apabila saya terbukti bersalah atas pengajuan izin ini, saya siap bertanggung jawab dengan menerima sanksi dari perusahaan."
      </p>

      <p class="text-right text-xs sm:text-sm mb-4 font-semibold">${c.kota_surat || 'Purwokerto'}, ${formatTglLengkap(c.tgl_pengajuan)}</p>

      <div class="grid grid-cols-4 gap-2 text-center text-[11px] sm:text-xs pt-2">
        <div>
          <p class="font-bold">Pemohon</p>
          <div class="h-12 flex items-center justify-center text-[10px] text-emerald-700 font-sans font-bold">[Diajukan Digital]</div>
          <p class="font-bold underline">(${c.pemohon_nama})</p>
        </div>
        <div>
          <p class="font-bold">Pengganti</p>
          <div class="h-12"></div>
          <p class="font-bold underline">(${c.pengganti_nama || '................'})</p>
        </div>
        <div>
          <p class="font-bold">Mengetahui</p>
          <div class="h-12 flex items-center justify-center text-[10px] font-sans font-bold ${c.status === 'disetujui' ? 'text-emerald-700' : 'text-slate-400'}">
            ${c.status === 'disetujui' ? 'DISETUJUI' : c.status === 'ditolak' ? 'DITOLAK' : 'Menunggu'}
          </div>
          <p class="font-bold">(Kepala Operasional)</p>
        </div>
        <div>
          <p class="font-bold">Menyetujui</p>
          <div class="h-12 flex items-center justify-center text-[10px] font-sans font-bold text-slate-600">
            ${c.disetujui_oleh ? c.disetujui_oleh.split(' (')[0] : ''}
          </div>
          <p class="font-bold">(HRD)</p>
        </div>
      </div>
    </div>
  `;
}

function previewSuratCutiResmi(c) {
  const modal = document.getElementById('modalSuratCuti');
  const body = document.getElementById('isiSuratCutiResmi');
  if (!modal || !body) return;
  window._activeCutiId = c.id;
  body.innerHTML = buildSuratCutiHtml(c);
  modal.classList.remove('hidden');
}

function shareCutiWA(id) {
  const c = cacheCutiList.find(x => x.id === id);
  if (!c) return;
  const periodStr = c.tgl_selesai && c.tgl_selesai !== c.tgl_mulai
    ? `${formatTglLengkap(c.tgl_mulai)} s/d ${formatTglLengkap(c.tgl_selesai)}`
    : formatTglLengkap(c.tgl_mulai);

  const txt = `📄 *FORMULIR PERMOHONAN ${c.jenis_permohonan.toUpperCase()}*
🏢 *PT. BANYUMAS RAYA TRANSPORTASI (Trans Banyumas)*
━━━━━━━━━━━━━━
👤 *Nama:* ${c.pemohon_nama}
🪪 *No. ID:* ${c.pemohon_no_id}
🛡️ *Divisi:* ${c.pemohon_divisi || 'SECURITY'}

📋 *Jenis:* ${c.jenis_permohonan}
📅 *Tgl Pengajuan:* ${formatTglLengkap(c.tgl_pengajuan)}
🗓️ *Hari/Tgl:* ${periodStr} (${c.jumlah_hari || 1} Hari)
🔙 *Tgl Masuk Kembali:* ${formatTglLengkap(c.tgl_masuk)}
📝 *Alasan:* ${c.alasan}
${c.pengganti_nama ? `\n🔄 *Pengganti:* ${c.pengganti_nama} (No. ID: ${c.pengganti_no_id || '-'})` : ''}

📌 *Status Persetujuan:* ${c.status.toUpperCase()}
━━━━━━━━━━━━━━
_Surat ini dibuat secara resmi melalui Sistem Patroli Security Trans Banyumas_`;

  window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
}

window.initCutiForm = initCutiForm;
window.pilihJenisCuti = pilihJenisCuti;
window.updateDurasiCuti = updateDurasiCuti;
window.isiContohAlasanCuti = isiContohAlasanCuti;
window.bukaContohFormulirCuti = bukaContohFormulirCuti;
window.terapkanContohKeForm = terapkanContohKeForm;
window.kirimPengajuanCuti = kirimPengajuanCuti;
window.renderDaftarCutiSaya = renderDaftarCutiSaya;
window.batalkanCuti = batalkanCuti;
window.previewSuratCutiResmi = previewSuratCutiResmi;
window.previewSuratCutiResmiById = previewSuratCutiResmiById;
window.shareCutiWA = shareCutiWA;
window.buildSuratCutiHtml = buildSuratCutiHtml;
