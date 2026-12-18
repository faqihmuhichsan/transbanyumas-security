(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const level = params.get('level') || params.get('kategori') || 'Umum';
  const kategori = level;

  let gpsData = null;

  function showToast(msg, type) {
    const c = document.getElementById('toastWrap');
    if (!c) return;
    const colors = { success: 'bg-emerald-600', error: 'bg-red-600', warning: 'bg-amber-600', info: 'bg-blue-600' };
    const t = document.createElement('div');
    t.className = `${colors[type] || colors.info} text-white px-4 py-3 rounded-xl shadow-lg text-sm font-semibold`;
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function init() {
    const title = document.getElementById('page-title');
    const sub = document.getElementById('page-sub');
    if (title) title.textContent = 'Laporan ' + level;
    if (sub) sub.textContent = 'Kategori: ' + level + ' • PT. Banyumas Raya Transportasi';
    const k = document.getElementById('in-kategori');
    if (k) {
      const exists = Array.from(k.options).some(o => o.value === level);
      if (exists) k.value = level;
    }
    loadList();
  }

  async function ambilGPS() {
    const status = document.getElementById('gps-status');
    if (!navigator.geolocation) { showToast('GPS tidak didukung browser ini.', 'warning'); return; }
    status.textContent = 'Mengambil GPS...';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        gpsData = { lat: pos.coords.latitude, lng: pos.coords.longitude, akurasi: pos.coords.accuracy };
        status.textContent = `GPS: ${gpsData.lat.toFixed(6)}, ${gpsData.lng.toFixed(6)} (±${Math.round(gpsData.akurasi)}m)`;
        showToast('GPS berhasil diambil.', 'success');
      },
      (err) => {
        status.textContent = 'GPS gagal: ' + (err.message || 'tidak tersedia');
        showToast('Gagal mengambil GPS.', 'error');
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }
  window.ambilGPS = ambilGPS;

  async function submitLaporan() {
    const errBox = document.getElementById('form-error');
    const judul = document.getElementById('in-judul').value.trim();
    const deskripsi = document.getElementById('in-deskripsi').value.trim();
    const status = document.getElementById('in-status').value;
    const prioritas = document.getElementById('in-prioritas').value;
    const btn = document.getElementById('btn-submit');

    const kurang = [];
    if (!judul) kurang.push('Judul laporan wajib diisi');
    if (!deskripsi) kurang.push('Deskripsi wajib diisi');
    if (kurang.length) {
      errBox.classList.remove('hidden');
      errBox.innerHTML = 'LENGKAPI: ' + kurang.join(', ');
      return;
    }
    errBox.classList.add('hidden');

    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      const fileInput = document.getElementById('in-foto');
      const files = fileInput ? Array.from(fileInput.files || []) : [];
      let uploadedPaths = [];
      if (files.length) {
        const formData = new FormData();
        files.forEach((f, idx) => formData.append('photos', f, f.name || `foto_${idx}.jpg`));
        const up = await API.upload.photos(formData);
        uploadedPaths = (up?.data || []).map(x => x.file_path || x.url).filter(Boolean);
      }

      const payload = {
        kategori,
        judul,
        koridor: kategori,
        shift: '-',
        titik: judul,
        catatan: deskripsi,
        status,
        prioritas,
        gps_lat: gpsData ? gpsData.lat : null,
        gps_lng: gpsData ? gpsData.lng : null,
        gps_akurasi: gpsData ? Math.round(gpsData.akurasi || 0) : null,
        fotos: uploadedPaths,
      };

      await API.laporan.create(payload);
      showToast('Laporan berhasil disimpan.', 'success');
      document.getElementById('in-judul').value = '';
      document.getElementById('in-deskripsi').value = '';
      if (fileInput) fileInput.value = '';
      gpsData = null;
      document.getElementById('gps-status').textContent = 'GPS belum diambil';
      loadList();
    } catch (e) {
      errBox.classList.remove('hidden');
      errBox.textContent = e?.message || 'Gagal menyimpan laporan.';
      showToast('Gagal menyimpan laporan.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Laporan';
    }
  }
  window.submitLaporan = submitLaporan;

  async function loadList() {
    const box = document.getElementById('list-container');
    if (!box) return;
    box.innerHTML = '<p class="text-slate-400 text-sm text-center py-4">Memuat...</p>';
    try {
      const res = await API.laporan.getAll({ kategori, limit: 50 });
      const data = res?.data || [];
      if (!data.length) {
        box.innerHTML = '<p class="text-slate-400 text-sm text-center py-4">Belum ada laporan.</p>';
        return;
      }
      box.innerHTML = data.map((r) => `
        <div class="border border-slate-200 rounded-xl p-4">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="font-extrabold text-slate-900 truncate">${esc(r.judul || r.kategori || '-')}</p>
              <p class="text-xs text-slate-500 mt-0.5">${esc(r.nama_lengkap || r.petugas_nama || '-')} • ${esc(r.waktu_patroli || r.created_at || '')}</p>
            </div>
            <span class="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold ${r.status === 'temuan' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}">${r.status === 'temuan' ? 'Temuan' : 'Aman'}</span>
          </div>
          <p class="text-sm text-slate-700 mt-2 whitespace-pre-wrap">${esc(r.catatan || '')}</p>
          ${r.gps_lat ? `<p class="text-xs text-slate-500 mt-2">GPS: ${r.gps_lat}, ${r.gps_lng}</p>` : ''}
          ${r.fotos && r.fotos.length ? `<div class="mt-2 flex flex-wrap gap-2">${r.fotos.map(f => `<img src="${API.resolveMediaUrl(typeof f === 'string' ? f : f.file_path)}" class="h-16 w-16 object-cover rounded-lg border border-slate-200">`).join('')}</div>` : ''}
        </div>
      `).join('');
    } catch (e) {
      box.innerHTML = '<p class="text-red-600 text-sm text-center py-4">Gagal memuat laporan.</p>';
      showToast('Gagal memuat laporan.', 'error');
    }
  }
  window.loadList = loadList;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
