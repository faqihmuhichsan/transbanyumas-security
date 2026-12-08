/**
 * Rekap Bulanan Profesional (Patroli + Pengajuan Cuti/Izin)
 * PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */

let filterRekap = 'semua';
let cacheRekapData = [];
let cacheRekapCutiData = [];

async function renderRekap() {
  const box = document.getElementById('listRekap');
  const cutiBox = document.getElementById('rekapCutiTableBody');
  const filterBulanRekap = document.getElementById('filterBulanRekap');
  const ym = filterBulanRekap ? filterBulanRekap.value : new Date().toISOString().slice(0, 7);
  const [tahun, bulan] = ym.split('-');

  if (box) box.innerHTML = '<div class="col-span-full text-center py-8 text-slate-500 font-semibold">Memuat rekap patroli bulanan...</div>';

  try {
    const params = { limit: 200 };
    if (tahun && bulan) {
      params.tanggal_mulai = `${tahun}-${bulan}-01`;
      params.tanggal_selesai = `${tahun}-${bulan}-31`;
    }
    if (filterRekap !== 'semua') params.koridor = filterRekap;

    const [lapRes, cutiRes] = await Promise.all([
      API.laporan.getAll(params),
      API.cuti.getRekapBulanan({ bulan: ym }),
    ]);

    cacheRekapData = lapRes?.data || [];
    const cutiRekap = cutiRes?.data || {};
    cacheRekapCutiData = cutiRekap.items || [];

    // Print header date
    const prEl = document.getElementById('rekapPeriodeLabel');
    if (prEl && tahun && bulan) {
      prEl.textContent = new Date(`${tahun}-${bulan}-01`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    }

    // Patrol summary KPIs
    const total = cacheRekapData.length;
    const aman = cacheRekapData.filter(x => x.status === 'aman').length;
    const temuan = cacheRekapData.filter(x => x.status === 'temuan').length;

    document.getElementById('rekapBulanTotal').textContent = total;
    document.getElementById('rekapBulanAman').textContent = aman;
    document.getElementById('rekapBulanTemuan').textContent = temuan;

    // Cuti KPIs
    const elCutiTot = document.getElementById('rekapBulanCutiTotal');
    const elCutiOk = document.getElementById('rekapBulanCutiDisetujui');
    const elCutiWait = document.getElementById('rekapBulanCutiMenunggu');
    if (elCutiTot) elCutiTot.textContent = cutiRekap.total ?? cacheRekapCutiData.length;
    if (elCutiOk) elCutiOk.textContent = cutiRekap.disetujui ?? 0;
    if (elCutiWait) elCutiWait.textContent = cutiRekap.menunggu ?? 0;

    // Render Professional Cuti Table inside Rekap
    if (cutiBox) {
      if (!cacheRekapCutiData.length) {
        cutiBox.innerHTML = '<tr><td colspan="7" class="px-4 py-6 text-center text-slate-400 text-xs">Tidak ada pengajuan cuti / izin pada bulan ini.</td></tr>';
      } else {
        cutiBox.innerHTML = cacheRekapCutiData.map((c, idx) => {
          const stBadge = c.status === 'disetujui'
            ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">Disetujui</span>'
            : c.status === 'ditolak'
              ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800">Ditolak</span>'
              : '<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">Menunggu</span>';
          return `
            <tr class="border-t border-slate-100 hover:bg-slate-50">
              <td class="px-3 py-2.5 text-xs text-slate-500">${idx + 1}</td>
              <td class="px-3 py-2.5">
                <p class="text-xs font-extrabold text-slate-900">${c.pemohon_nama}</p>
                <p class="text-[11px] text-slate-500">ID: ${c.pemohon_no_id}</p>
              </td>
              <td class="px-3 py-2.5"><span class="bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-full text-[11px] font-bold">${c.jenis_permohonan}</span></td>
              <td class="px-3 py-2.5 text-xs font-semibold text-slate-700 whitespace-nowrap">${c.tgl_mulai} (${c.jumlah_hari || 1} hr)</td>
              <td class="px-3 py-2.5 text-xs font-bold text-blue-700 whitespace-nowrap">${c.tgl_masuk}</td>
              <td class="px-3 py-2.5 text-xs text-slate-700 max-w-[200px] truncate">${c.alasan}</td>
              <td class="px-3 py-2.5">${stBadge}</td>
            </tr>
          `;
        }).join('');
      }
    }

    // Render Patrol Cards
    if (box) {
      if (!cacheRekapData.length) {
        box.innerHTML = '<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm font-medium">Belum ada laporan patroli pada periode filter ini.</div>';
      } else {
        box.innerHTML = cacheRekapData.map(cardLaporan).join('');
      }
    }

    renderRekapPrint();
  } catch (err) {
    if (box) box.innerHTML = `<div class="col-span-full bg-red-50 text-red-700 rounded-2xl p-4 text-center text-sm font-bold">Gagal memuat rekap: ${err.message}</div>`;
  }
}

function setFilterRekap(f, btn) {
  filterRekap = f;
  document.querySelectorAll('#page-rekap .chip').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  renderRekap();
}

function setBulanIniRekap() {
  const n = new Date();
  const ym = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
  const el = document.getElementById('filterBulanRekap');
  if (el) el.value = ym;
  renderRekap();
}

function bukaShareRekap() {
  const el = document.getElementById('modalShare');
  if (el) el.classList.remove('hidden');
}

async function shareRekapWA(shiftTarget) {
  const filterBulan = document.getElementById('filterBulanRekap') || document.getElementById('filterBulan');
  const blnText = filterBulan ? filterBulan.value : new Date().toISOString().slice(0, 7);

  let source = cacheRekapData.length ? cacheRekapData : (window.getCacheLaporan ? window.getCacheLaporan() : []);
  if (!source.length) {
    try {
      const res = await API.laporan.getAll({ limit: 200 });
      source = res.data || [];
    } catch { source = []; }
  }
  const dataShift = source.filter(x => x.shift === shiftTarget);
  const total = dataShift.length;
  const aman = dataShift.filter(x => x.status === 'aman').length;
  const temuan = dataShift.filter(x => x.status === 'temuan').length;

  const perKor = {};
  dataShift.forEach(x => { perKor[x.koridor] = (perKor[x.koridor] || 0) + 1; });

  let detailKoridor = '';
  Object.keys(perKor).forEach(k => { detailKoridor += `\n• ${k}: ${perKor[k]} laporan`; });

  let temuanTxt = '';
  dataShift.filter(x => x.status === 'temuan').slice(0, 5).forEach(x => {
    const maps = (x.gps_lat && !x.gps_dilewati) ? ` (🗺️ https://www.google.com/maps?q=${x.gps_lat},${x.gps_lng})` : '';
    temuanTxt += `\n• [${x.koridor}] ${x.titik}: ${x.catatan}${maps}`;
  });

  let cutiTxt = '';
  if (cacheRekapCutiData.length) {
    cutiTxt = `\n\n🗓️ *Rekap Cuti / Izin Bulan ${blnText}:* ${cacheRekapCutiData.length} pengajuan`;
    cacheRekapCutiData.slice(0, 5).forEach(c => {
      cutiTxt += `\n• ${c.pemohon_nama} (${c.jenis_permohonan} • ${c.tgl_mulai}, Masuk: ${c.tgl_masuk}) [${c.status.toUpperCase()}]`;
    });
  }

  const jamShift = window.jamShiftText ? window.jamShiftText(shiftTarget) : (shiftTarget === 'Pagi' ? '07:00 - 19:00' : '19:00 - 07:00');

  const txt = `🛡️ *PT. BANYUMAS RAYA TRANSPORTASI*
*REKAP RESMI PATROLI & ABSENSI SECURITY*
━━━━━━━━━━━━━━

📅 *Periode:* ${blnText}
🕐 *Shift:* ${shiftTarget} (${jamShift})

📊 *Patroli:* Total ${total}  |  ✅ Aman: ${aman}  |  ⚠️ Temuan: ${temuan}
${detailKoridor ? `\n📌 *Rincian per Area:*${detailKoridor}` : ''}
${temuanTxt ? `\n⚠️ *Daftar Temuan:*${temuanTxt}` : ''}${cutiTxt}

━━━━━━━━━━━━━━
_Pool Terpadu Jl. Sultan Agung No. 11 Purwokerto_`;

  tutupModal('modalShare');
  window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
}

/* =====================================================================
 * DOKUMEN RESMI CETAK — LAPORAN REKAPITULASI BULANAN
 * Format mengikuti kop surat & tata letak formulir resmi perusahaan.
 * ===================================================================== */
function rekapEsc(v) {
  return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function rekapTanggal(iso) {
  if (!iso) return '-';
  const d = new Date(String(iso).replace(' ', 'T'));
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

function rekapJam(iso) {
  if (!iso) return '';
  const d = new Date(String(iso).replace(' ', 'T'));
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
}

function renderRekapPrint() {
  const area = document.getElementById('rekapPrintArea');
  if (!area) return;

  const esc = window.escapeHtml || rekapEsc;
  const ymEl = document.getElementById('filterBulanRekap');
  const ym = (ymEl && ymEl.value) ? ymEl.value : new Date().toISOString().slice(0, 7);
  const [tahun, bulan] = ym.split('-');
  const periode = new Date(`${ym}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const dicetak = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const user = (window.API && API.getUser) ? (API.getUser() || {}) : {};
  const policy = window.APP_POLICY || {};
  const namaPembuat = user.nama_lengkap || user.username || 'Petugas Security';
  const noIdPembuat = user.no_id || '-';
  const areaTugas = filterRekap === 'semua' ? 'Seluruh Area / Koridor' : filterRekap;

  const patroli = [...cacheRekapData].sort((a, b) => {
    const da = new Date(String(a.waktu_patroli || a.created_at || '').replace(' ', 'T')).getTime() || 0;
    const db = new Date(String(b.waktu_patroli || b.created_at || '').replace(' ', 'T')).getTime() || 0;
    return da - db;
  });
  const cuti = cacheRekapCutiData || [];

  const total = patroli.length;
  const jmlAman = patroli.filter(x => x.status === 'aman').length;
  const jmlTemuan = patroli.filter(x => x.status === 'temuan').length;
  const cutiDisetujui = cuti.filter(c => c.status === 'disetujui').length;
  const cutiMenunggu = cuti.filter(c => !['disetujui', 'ditolak'].includes(c.status)).length;
  const pct = n => total ? `${Math.round((n / total) * 100)}%` : '0%';

  const statusCuti = s => s === 'disetujui' ? 'DISETUJUI' : s === 'ditolak' ? 'DITOLAK' : 'MENUNGGU';
  const statusPatroli = s => s === 'aman' ? 'AMAN' : 'TEMUAN';
  const statusTL = s => s === 'selesai' ? 'Selesai' : s === 'proses' ? 'Diproses' : 'Menunggu';

  const cutiRows = cuti.length ? cuti.map((c, i) => {
    const periodeCuti = (c.tgl_selesai && c.tgl_selesai !== c.tgl_mulai)
      ? `${rekapTanggal(c.tgl_mulai)} s/d ${rekapTanggal(c.tgl_selesai)}`
      : rekapTanggal(c.tgl_mulai);
    return `
      <tr>
        <td class="c">${i + 1}</td>
        <td>${esc(c.pemohon_nama || '-')}</td>
        <td class="c">${esc(c.pemohon_no_id || '-')}</td>
        <td>${esc(c.jenis_permohonan || '-')}</td>
        <td>${periodeCuti}</td>
        <td class="c">${esc(c.jumlah_hari || 1)}</td>
        <td>${rekapTanggal(c.tgl_masuk)}</td>
        <td>${esc(c.alasan || '-')}</td>
        <td class="c">${statusCuti(c.status)}</td>
      </tr>`;
  }).join('') : '<tr><td colspan="9" class="doc-empty">Tidak ada pengajuan cuti / izin pada periode ini.</td></tr>';

  const patroliRows = patroli.length ? patroli.map((x, i) => {
    const waktu = `${rekapTanggal(x.waktu_patroli || x.created_at)}${rekapJam(x.waktu_patroli || x.created_at) ? ' ' + rekapJam(x.waktu_patroli || x.created_at) : ''}`;
    const petugas = x.nama_lengkap || x.petugas_nama || x.username || 'Petugas';
    return `
      <tr>
        <td class="c">${i + 1}</td>
        <td>${waktu}</td>
        <td>${esc(petugas)}</td>
        <td>${esc(x.koridor || '-')}</td>
        <td>${esc(x.titik || '-')}</td>
        <td class="c">${esc(x.shift || '-')}</td>
        <td class="c">${statusPatroli(x.status)}</td>
        <td>${esc(x.catatan || '-')}</td>
        <td class="c">${statusTL(x.tindak_lanjut_status)}</td>
      </tr>`;
  }).join('') : '<tr><td colspan="9" class="doc-empty">Tidak ada laporan patroli pada periode ini.</td></tr>';

  const perKoridor = {};
  patroli.forEach(x => {
    const k = x.koridor || 'Lainnya';
    perKoridor[k] = perKoridor[k] || { total: 0, aman: 0, temuan: 0 };
    perKoridor[k].total += 1;
    if (x.status === 'aman') perKoridor[k].aman += 1;
    if (x.status === 'temuan') perKoridor[k].temuan += 1;
  });
  const koridorKeys = Object.keys(perKoridor).sort();
  const koridorRows = koridorKeys.length ? koridorKeys.map((k, i) => {
    const d = perKoridor[k];
    return `
      <tr>
        <td class="c">${i + 1}</td>
        <td>${esc(k)}</td>
        <td class="c">${d.total}</td>
        <td class="c">${d.aman}</td>
        <td class="c">${d.temuan}</td>
        <td class="c">${d.total ? Math.round((d.aman / d.total) * 100) : 0}%</td>
      </tr>`;
  }).join('') : '<tr><td colspan="6" class="doc-empty">Belum ada data patroli untuk direkap.</td></tr>';

  area.innerHTML = `
    <div class="doc-kop">
      <img src="assets/img/logo-transbanyumas.png" alt="Logo PT. Banyumas Raya Transportasi">
      <div class="doc-kop-text">
        <p class="doc-pt">PT. Banyumas Raya Transportasi</p>
        <p class="doc-pt-sub">"Trans Banyumas"</p>
        <p class="doc-addr">${esc(policy.pool_address || 'POOL TERPADU : JALAN SULTAN AGUNG NO. 11 KEL. KARANGKLESEM, PURWOKERTO')}</p>
        <p class="doc-addr">Telp. ${esc(policy.pool_phone || '081353297288')} &bull; Email : ${esc(policy.hr_email || 'hrbanyumasraya@gmail.com')}</p>
      </div>
    </div>
    <div class="doc-rule"></div>

    <div class="doc-title">
      <h1>Laporan Rekapitulasi Patroli Security<br>dan Pengajuan Cuti / Izin</h1>
      <p>PERIODE ${esc(periode.toUpperCase())}</p>
    </div>

    <table class="doc-meta">
      <tr>
        <td class="lbl">No. Dokumen</td><td class="sep">:</td><td>RKP/SEC/${esc(tahun)}/${esc(bulan)}</td>
        <td class="gap"></td>
        <td class="lbl">Tanggal Cetak</td><td class="sep">:</td><td>${esc(dicetak)}</td>
      </tr>
      <tr>
        <td class="lbl">Unit Kerja</td><td class="sep">:</td><td>Security</td>
        <td class="gap"></td>
        <td class="lbl">Area Pengawasan</td><td class="sep">:</td><td>${esc(areaTugas)}</td>
      </tr>
      <tr>
        <td class="lbl">Disusun Oleh</td><td class="sep">:</td><td>${esc(namaPembuat)}</td>
        <td class="gap"></td>
        <td class="lbl">No. ID Petugas</td><td class="sep">:</td><td>${esc(noIdPembuat)}</td>
      </tr>
    </table>

    <p class="doc-section">I. Ringkasan Eksekutif</p>
    <table class="doc-table">
      <thead>
        <tr>
          <th>Total Laporan Patroli</th>
          <th>Kondisi Aman</th>
          <th>Temuan</th>
          <th>Pengajuan Cuti / Izin</th>
          <th>Disetujui</th>
          <th>Menunggu</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="c"><b>${total}</b></td>
          <td class="c"><b>${jmlAman}</b> (${pct(jmlAman)})</td>
          <td class="c"><b>${jmlTemuan}</b> (${pct(jmlTemuan)})</td>
          <td class="c"><b>${cuti.length}</b></td>
          <td class="c"><b>${cutiDisetujui}</b></td>
          <td class="c"><b>${cutiMenunggu}</b></td>
        </tr>
      </tbody>
    </table>
    <p class="doc-note">Persentase kondisi dihitung terhadap total laporan patroli pada periode yang sama.</p>

    <p class="doc-section">II. Rekapitulasi Pengajuan Cuti, Izin &amp; Tukar Shift</p>
    <table class="doc-table">
      <colgroup>
        <col style="width:4%"><col style="width:16%"><col style="width:9%"><col style="width:11%">
        <col style="width:15%"><col style="width:5%"><col style="width:9%"><col style="width:22%"><col style="width:9%">
      </colgroup>
      <thead>
        <tr>
          <th>No</th><th>Nama Petugas</th><th>No. ID</th><th>Jenis</th>
          <th>Tgl Cuti / Izin</th><th>Hari</th><th>Tgl Masuk</th><th>Alasan</th><th>Status</th>
        </tr>
      </thead>
      <tbody>${cutiRows}</tbody>
    </table>

    <p class="doc-section">III. Rekapitulasi Laporan Patroli Lapangan</p>
    <table class="doc-table">
      <colgroup>
        <col style="width:4%"><col style="width:11%"><col style="width:14%"><col style="width:10%">
        <col style="width:16%"><col style="width:7%"><col style="width:8%"><col style="width:21%"><col style="width:9%">
      </colgroup>
      <thead>
        <tr>
          <th>No</th><th>Tanggal / Waktu</th><th>Nama Petugas</th><th>Koridor</th>
          <th>Titik Patroli</th><th>Shift</th><th>Status</th><th>Catatan / Temuan</th><th>Tindak Lanjut</th>
        </tr>
      </thead>
      <tbody>${patroliRows}</tbody>
    </table>

    <p class="doc-section">IV. Rekapitulasi Patroli per Area / Koridor</p>
    <table class="doc-table">
      <colgroup><col style="width:6%"><col style="width:34%"><col style="width:15%"><col style="width:15%"><col style="width:15%"><col style="width:15%"></colgroup>
      <thead>
        <tr><th>No</th><th>Area / Koridor</th><th>Total Patroli</th><th>Aman</th><th>Temuan</th><th>% Aman</th></tr>
      </thead>
      <tbody>${koridorRows}</tbody>
    </table>

    <p class="doc-sign-date">Purwokerto, ${esc(dicetak)}</p>
    <table class="doc-sign">
      <tr>
        <td>
          <p>Dibuat oleh,</p>
          <p>Petugas Security</p>
          <div class="space"></div>
          <p class="name">${esc(namaPembuat)}</p>
        </td>
        <td>
          <p>Diperiksa oleh,</p>
          <p>Kepala Unit Security</p>
          <div class="space"></div>
          <p>(...........................................)</p>
        </td>
        <td>
          <p>Disetujui oleh,</p>
          <p>HRD / Kepala Operasional</p>
          <div class="space"></div>
          <p>(...........................................)</p>
        </td>
      </tr>
    </table>

    <div class="doc-footer">
      <span>Dokumen ini dihasilkan otomatis oleh Sistem Patroli Security &mdash; PT. Banyumas Raya Transportasi.</span>
      <span>${esc(periode)}</span>
    </div>
  `;
}

window.renderRekapPrint = renderRekapPrint;
window.renderRekap = renderRekap;
window.setFilterRekap = setFilterRekap;
window.setBulanIniRekap = setBulanIniRekap;
window.bukaShareRekap = bukaShareRekap;
window.shareRekapWA = shareRekapWA;
