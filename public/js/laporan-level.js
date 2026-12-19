(function () {
  'use strict';

  const LEVELS = ['HRD', 'Operasional', 'Mekanik', 'Keuangan', 'IT', 'Security', 'Umum'];
  const LEVEL_LABEL = { IT: 'IT / Sistem' };

  const params = new URLSearchParams(window.location.search);
  let kategori = params.get('level') || params.get('kategori') || '';
  let page = 1;
  let totalPages = 1;
  let totalRows = 0;
  let items = [];
  let gpsData = null;
  let selectedBlobs = [];
  let searchTimer = null;
  let lightboxList = [];
  let lightboxIdx = 0;

  function labelFor(k) { return LEVEL_LABEL[k] || k; }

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

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function parseUtc(str) {
    if (!str) return null;
    const s = String(str);
    const iso = (s.includes('T') || s.endsWith('Z')) ? s : s.replace(' ', 'T') + 'Z';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function formatWib(str) {
    const d = parseUtc(str);
    if (!d) return '';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false,
        timeZone: 'Asia/Jakarta',
      }).format(d) + ' WIB';
    } catch { return d.toISOString(); }
  }

  function currentUser() { return API.getUser ? API.getUser() : null; }

  function canDelete(r) {
    const u = currentUser();
    if (!u) return false;
    if (u.role === 'super_admin') return true;
    return r.user_id && u.id && String(r.user_id) === String(u.id);
  }

  function resolveKategoriFromUser(u) {
    if (!u) return 'Umum';
    const raw = String(u.divisi || u.jabatan || '').toUpperCase();
    if (!raw) return 'Umum';
    if (raw.includes('IT') || raw.includes('ADMIN')) return 'IT';
    for (const lv of LEVELS) {
      if (raw.includes(lv.toUpperCase())) return lv;
    }
    return 'Umum';
  }

  function setKategori(k, { resetFormSelect = true } = {}) {
    kategori = k;
    const title = document.getElementById('page-title');
    const sub = document.getElementById('page-sub');
    if (title) title.textContent = 'Laporan ' + labelFor(k);
    if (sub) sub.textContent = 'Kategori: ' + labelFor(k) + ' • PT. Banyumas Raya Transportasi';
    if (resetFormSelect) {
      const sel = document.getElementById('in-kategori');
      if (sel && Array.from(sel.options).some(o => o.value === k)) sel.value = k;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('level', k);
    window.history.replaceState({}, '', url);
    renderTabs();
    page = 1;
    loadList();
  }
  window.setKategori = setKategori;

  function renderTabs() {
    const wrap = document.getElementById('level-tabs');
    if (!wrap) return;
    wrap.innerHTML = LEVELS.map(lv => {
      const active = lv === kategori;
      return `<button type="button" onclick="setKategori('${lv}')" class="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition ${active ? 'bg-primary text-white border-primary' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'}">${esc(labelFor(lv))}</button>`;
    }).join('');
  }

  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { page = 1; loadList(); }, 350);
  }
  window.onSearchInput = onSearchInput;

  function init() {
    const u = currentUser();
    if (!kategori) kategori = resolveKategoriFromUser(u);
    if (!LEVELS.includes(kategori)) kategori = 'Umum';
    setKategori(kategori);

    const sel = document.getElementById('in-kategori');
    if (sel) sel.addEventListener('change', () => {
      const val = LEVELS.includes(sel.value) ? sel.value : 'Umum';
      setKategori(val, { resetFormSelect: false });
    });

    const fotoInput = document.getElementById('in-foto');
    if (fotoInput) fotoInput.addEventListener('change', onFotoChange);

    document.addEventListener('keydown', (e) => {
      const lb = document.getElementById('lightbox');
      if (!lb || lb.classList.contains('hidden')) return;
      if (e.key === 'Escape') tutupLightbox();
      if (e.key === 'ArrowRight') nextFoto();
      if (e.key === 'ArrowLeft') prevFoto();
    });
  }

  function maxPhotos() {
    return Number(window.MAX_PHOTOS_PER_REPORT) || 6;
  }

  function onFotoChange() {
    const input = document.getElementById('in-foto');
    const info = document.getElementById('foto-info');
    const files = input ? Array.from(input.files || []) : [];
    const max = maxPhotos();
    if (files.length > max) {
      showToast(`Maksimal ${max} foto per laporan.`, 'warning');
      input.value = '';
      selectedBlobs = [];
      if (info) info.textContent = `Maksimal ${max} foto.`;
      return;
    }
    selectedBlobs = files;
    if (info) {
      info.textContent = files.length
        ? `${files.length} foto dipilih (maksimal ${max}).`
        : 'Belum ada foto dipilih.';
    }
  }

  async function compressImage(file) {
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.onerror = () => reject(new Error('Gagal membaca foto.'));
        fr.readAsDataURL(file);
      });
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('Gagal memuat foto.'));
        i.src = dataUrl;
      });
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
      c.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.8));
      return blob || file;
    } catch {
      return file;
    }
  }

  async function uploadAll(files) {
    const paths = [];
    for (let i = 0; i < files.length; i += 5) {
      const chunk = files.slice(i, i + 5);
      const formData = new FormData();
      for (let j = 0; j < chunk.length; j++) {
        const blob = await compressImage(chunk[j]);
        formData.append('photos', blob, `jajaran_${Date.now()}_${i + j}.jpg`);
      }
      const up = await API.upload.photos(formData);
      (up?.data || []).forEach(x => {
        const p = x.file_path || x.url;
        if (p) paths.push(p);
      });
    }
    return paths;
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
    const sel = document.getElementById('in-kategori');
    const kat = (sel && LEVELS.includes(sel.value)) ? sel.value : kategori;
    const judul = document.getElementById('in-judul').value.trim();
    const deskripsi = document.getElementById('in-deskripsi').value.trim();
    const status = document.getElementById('in-status').value;
    const prioritas = document.getElementById('in-prioritas').value;
    const btn = document.getElementById('btn-submit');
    const fileInput = document.getElementById('in-foto');
    const files = fileInput ? Array.from(fileInput.files || []) : [];

    const kurang = [];
    if (!judul) kurang.push('Judul laporan wajib diisi');
    if (!deskripsi) kurang.push('Deskripsi wajib diisi');
    if (files.length > maxPhotos()) kurang.push(`Jumlah foto maksimal ${maxPhotos()}`);
    if (kurang.length) {
      errBox.classList.remove('hidden');
      errBox.textContent = 'Lengkapi: ' + kurang.join(', ');
      return;
    }
    errBox.classList.add('hidden');

    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      let uploadedPaths = [];
      if (files.length) {
        btn.textContent = 'Mengunggah foto...';
        uploadedPaths = await uploadAll(files);
      }

      btn.textContent = 'Menyimpan...';
      const payload = {
        kategori: kat,
        judul,
        koridor: kat,
        shift: '-',
        titik: judul,
        status,
        kondisi: status === 'temuan' ? 'Perlu Tindak Lanjut' : 'Baik',
        prioritas,
        catatan: deskripsi,
        gps_lat: gpsData ? gpsData.lat : null,
        gps_lng: gpsData ? gpsData.lng : null,
        gps_akurasi: gpsData ? Math.round(gpsData.akurasi || 0) : null,
        gps_dilewati: gpsData ? 0 : 1,
        fotos: uploadedPaths,
      };

      await API.laporan.create(payload);
      showToast('Laporan berhasil disimpan.', 'success');
      document.getElementById('in-judul').value = '';
      document.getElementById('in-deskripsi').value = '';
      document.getElementById('in-status').value = 'aman';
      document.getElementById('in-prioritas').value = 'Sedang';
      if (fileInput) fileInput.value = '';
      selectedBlobs = [];
      const info = document.getElementById('foto-info');
      if (info) info.textContent = 'Belum ada foto dipilih.';
      gpsData = null;
      document.getElementById('gps-status').textContent = 'GPS belum diambil';

      if (kat !== kategori) setKategori(kat);
      else { page = 1; loadList(); }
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

  function photoUrls(r) {
    return (r.fotos || []).map(f => {
      const raw = typeof f === 'string' ? f : f.file_path;
      return API.resolveMediaUrl ? API.resolveMediaUrl(raw) : raw;
    }).filter(Boolean);
  }

  function renderCard(r) {
    const id = Number(r.id);
    const isTemuan = r.status === 'temuan';
    const photos = photoUrls(r);
    const prioritas = r.prioritas || 'Sedang';
    const prioColor = {
      Rendah: 'bg-slate-100 text-slate-600',
      Sedang: 'bg-blue-100 text-blue-700',
      Tinggi: 'bg-amber-100 text-amber-800',
      Kritis: 'bg-red-100 text-red-700',
    }[prioritas] || 'bg-slate-100 text-slate-600';
    const mapsUrl = (r.gps_lat && r.gps_lng) ? `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}` : '';
    const waktu = formatWib(r.waktu_patroli || r.created_at);

    return `
      <div class="border border-slate-200 rounded-xl p-4">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-primary/10 text-primary">${esc(labelFor(r.kategori || '-'))}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${prioColor}">Prioritas ${esc(prioritas)}</span>
            </div>
            <p class="font-extrabold text-slate-900 mt-1 break-words">${esc(r.judul || r.titik || '-')}</p>
            <p class="text-xs text-slate-500 mt-0.5">${esc(r.nama_lengkap || r.petugas_nama || '-')}${waktu ? ' • ' + esc(waktu) : ''}</p>
          </div>
          <div class="flex flex-col items-end gap-2 shrink-0">
            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${isTemuan ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}">${isTemuan ? 'Temuan' : 'Aman'}</span>
            ${canDelete(r) ? `<button onclick="hapusLaporan(${id})" class="text-[11px] font-bold text-red-600 hover:text-red-700">Hapus</button>` : ''}
          </div>
        </div>
        <p class="text-sm text-slate-700 mt-2 whitespace-pre-wrap break-words">${esc(r.catatan || '')}</p>
        ${mapsUrl ? `<a href="${mapsUrl}" target="_blank" rel="noopener" class="inline-block text-xs font-semibold text-primary hover:underline mt-2">Lihat lokasi GPS (${Number(r.gps_lat).toFixed(5)}, ${Number(r.gps_lng).toFixed(5)})</a>` : ''}
        ${photos.length ? `<div class="mt-3 flex flex-wrap gap-2">${photos.map((src, i) => `<img src="${esc(src)}" alt="Foto bukti" loading="lazy" onclick="bukaLightbox(${id}, ${i})" class="h-28 w-auto max-w-full object-contain bg-slate-900 rounded-lg border border-slate-200 cursor-pointer">`).join('')}</div>` : ''}
        ${r.tindak_lanjut_status && r.tindak_lanjut_status !== 'belum' ? `<p class="text-xs text-slate-500 mt-2">Tindak lanjut: <span class="font-bold">${esc(r.tindak_lanjut_status)}</span>${r.tindak_lanjut_catatan ? ' — ' + esc(r.tindak_lanjut_catatan) : ''}</p>` : ''}
      </div>
    `;
  }

  function renderList(append) {
    const box = document.getElementById('list-container');
    const summary = document.getElementById('list-summary');
    const moreWrap = document.getElementById('load-more-wrap');
    if (!box) return;
    if (!items.length) {
      box.innerHTML = '<p class="text-slate-400 text-sm text-center py-4">Belum ada laporan untuk kategori ini.</p>';
    } else {
      box.innerHTML = items.map(renderCard).join('');
    }
    if (summary) summary.textContent = totalRows ? `Menampilkan ${items.length} dari ${totalRows} laporan` : '';
    if (moreWrap) moreWrap.classList.toggle('hidden', !(page < totalPages));
  }

  async function fetchPage(p) {
    const cari = (document.getElementById('in-cari')?.value || '').trim();
    const status = document.getElementById('in-filter-status')?.value || '';
    const q = { kategori, page: p, limit: 20 };
    if (cari) q.search = cari;
    if (status) q.status = status;
    const res = await API.laporan.getAll(q);
    const data = res?.data || [];
    totalRows = res?.total != null ? res.total : data.length;
    totalPages = res?.totalPages || 1;
    page = res?.page || p;
    if (p === 1) items = data; else items = items.concat(data);
  }

  async function loadList() {
    const box = document.getElementById('list-container');
    if (!box) return;
    box.innerHTML = '<p class="text-slate-400 text-sm text-center py-4">Memuat...</p>';
    try {
      await fetchPage(1);
      renderList(false);
    } catch (e) {
      box.innerHTML = '<p class="text-red-600 text-sm text-center py-4">Gagal memuat laporan.</p>';
      showToast('Gagal memuat laporan.', 'error');
    }
  }
  window.loadList = loadList;

  async function loadMore() {
    const btn = document.getElementById('btn-load-more');
    if (btn) { btn.disabled = true; btn.textContent = 'Memuat...'; }
    try {
      await fetchPage(page + 1);
      renderList(true);
    } catch (e) {
      showToast('Gagal memuat laporan.', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Muat Lebih Banyak'; }
    }
  }
  window.loadMore = loadMore;

  async function hapusLaporan(id) {
    const ok = typeof window.showConfirm === 'function'
      ? await window.showConfirm('Hapus laporan ini?', 'Laporan yang dihapus tidak bisa dikembalikan.', 'warn')
      : window.confirm('Hapus laporan ini?');
    if (!ok) return;
    try {
      await API.laporan.delete(id);
      showToast('Laporan berhasil dihapus.', 'success');
      page = 1;
      loadList();
    } catch (e) {
      showToast(e?.message || 'Gagal menghapus laporan.', 'error');
    }
  }
  window.hapusLaporan = hapusLaporan;

  function bukaLightbox(id, idx) {
    const r = items.find(x => Number(x.id) === Number(id));
    if (!r) return;
    lightboxList = photoUrls(r);
    if (!lightboxList.length) return;
    lightboxIdx = Math.max(0, Math.min(idx || 0, lightboxList.length - 1));
    tampilFoto();
    document.getElementById('lightbox').classList.remove('hidden');
  }
  window.bukaLightbox = bukaLightbox;

  function tampilFoto() {
    if (!lightboxList.length) return;
    document.getElementById('lightboxImg').src = lightboxList[lightboxIdx];
    document.getElementById('lightboxCounter').textContent = `${lightboxIdx + 1} / ${lightboxList.length}`;
  }

  function nextFoto() {
    if (!lightboxList.length) return;
    lightboxIdx = (lightboxIdx + 1) % lightboxList.length;
    tampilFoto();
  }
  window.nextFoto = nextFoto;

  function prevFoto() {
    if (!lightboxList.length) return;
    lightboxIdx = (lightboxIdx - 1 + lightboxList.length) % lightboxList.length;
    tampilFoto();
  }
  window.prevFoto = prevFoto;

  function tutupLightbox() {
    document.getElementById('lightbox').classList.add('hidden');
  }
  window.tutupLightbox = tutupLightbox;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
