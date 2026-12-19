/**
 * Laporan (Patrol Report) Form, GPS Maps & Direct WhatsApp Photo Sharing Module
 * Trans Banyumas Security Patrol
 */

let filterLaporan = 'semua';
let cariLaporan = '';
let filterRiwayat = '';
let cacheLaporan = [];
let cacheRiwayat = [];

// ============================================================
// ANTRIAN LAPORAN OFFLINE (IndexedDB)
// Laporan + foto disimpan di HP saat tidak ada koneksi, lalu dikirim otomatis saat online.
// ============================================================
const OFFLINE_DB_NAME = 'tb_offline_queue';
const OFFLINE_STORE = 'laporan';
const OFFLINE_ABSENSI_STORE = 'absensi';
let offlineSyncing = false;

function openOfflineDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('Penyimpanan offline tidak tersedia di browser ini.'));
    // Versi 2: tambah object store absensi (check-in / check-out offline) di samping laporan.
    const req = indexedDB.open(OFFLINE_DB_NAME, 2);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains(OFFLINE_STORE)) d.createObjectStore(OFFLINE_STORE, { keyPath: 'id', autoIncrement: true });
      if (!d.objectStoreNames.contains(OFFLINE_ABSENSI_STORE)) d.createObjectStore(OFFLINE_ABSENSI_STORE, { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka antrian offline.'));
  });
}

async function offlineQueueAdd(item) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readwrite');
    tx.objectStore(OFFLINE_STORE).add(item);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Gagal menyimpan ke antrian offline.')); };
  });
}

async function offlineQueueAll() {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readonly');
    const req = tx.objectStore(OFFLINE_STORE).getAll();
    req.onsuccess = () => { db.close(); resolve(req.result || []); };
    req.onerror = () => { db.close(); reject(req.error || new Error('Gagal membaca antrian offline.')); };
  });
}

async function offlineQueueDelete(id) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readwrite');
    tx.objectStore(OFFLINE_STORE).delete(id);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Gagal menghapus antrian offline.')); };
  });
}

async function offlineAbsensiAdd(item) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_ABSENSI_STORE, 'readwrite');
    tx.objectStore(OFFLINE_ABSENSI_STORE).add(item);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Gagal menyimpan absensi ke antrian offline.')); };
  });
}

async function offlineAbsensiAll() {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_ABSENSI_STORE, 'readonly');
    const req = tx.objectStore(OFFLINE_ABSENSI_STORE).getAll();
    req.onsuccess = () => { db.close(); resolve(req.result || []); };
    req.onerror = () => { db.close(); reject(req.error || new Error('Gagal membaca antrian absensi offline.')); };
  });
}

async function offlineAbsensiDelete(id) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(OFFLINE_ABSENSI_STORE, 'readwrite');
    tx.objectStore(OFFLINE_ABSENSI_STORE).delete(id);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Gagal menghapus antrian absensi offline.')); };
  });
}

async function simpanKeAntrian(payload, blobs) {
  const item = {
    payload: {
      ...payload,
      // Simpan waktu asli dalam format UTC SQLite agar tampil benar sebagai WIB.
      waktu_patroli: new Date().toISOString().slice(0, 19).replace('T', ' '),
    },
    fotos: (blobs || []).map(b => (b instanceof Blob ? b : new Blob([b], { type: 'image/jpeg' }))),
    koridor: payload.koridor,
    titik: payload.titik,
    created_at: Date.now(),
  };
  await offlineQueueAdd(item);
}

async function uploadFotoChunked(blobs, direct = false) {
  const paths = [];
  for (let i = 0; i < blobs.length; i += 5) {
    const fd = new FormData();
    blobs.slice(i, i + 5).forEach((b, idx) => {
      const safe = b instanceof Blob ? b : new Blob([b], { type: 'image/jpeg' });
      fd.append('photos', safe, `patroli_${Date.now()}_${i + idx}.jpg`);
    });
    const uploadRes = direct ? await API.upload.photosDirect(fd) : await API.upload.photos(fd);
    paths.push(...((uploadRes?.data || []).map(f => f.file_path || f.url).filter(Boolean)));
  }
  return paths;
}

async function renderOfflineQueueUI() {
  let lapCount = 0;
  let absCount = 0;
  try { lapCount = (await offlineQueueAll()).length; } catch { lapCount = 0; }
  try { absCount = (await offlineAbsensiAll()).length; } catch { absCount = 0; }
  const count = lapCount + absCount;
  const box = document.getElementById('offlineQueueBox');
  const countEl = document.getElementById('offlineQueueCount');
  const btn = document.getElementById('btnSyncOffline');
  if (countEl) countEl.textContent = count;
  if (box) box.classList.toggle('hidden', count === 0 && navigator.onLine !== false);
  if (btn) btn.disabled = offlineSyncing || count === 0;
  const parts = [];
  if (lapCount) parts.push(`${lapCount} laporan`);
  if (absCount) parts.push(`${absCount} absensi`);
  const statusEl = document.getElementById('offlineQueueStatus');
  if (statusEl) {
    statusEl.textContent = offlineSyncing
      ? 'Sedang mengirim data offline ke server...'
      : (navigator.onLine === false ? 'Koneksi terputus. Data baru akan masuk antrian offline.' : (count ? `${parts.join(' + ')} menunggu dikirim. Tekan Sinkronkan Sekarang.` : 'Koneksi terhubung.'));
  }
  const connBadge = document.getElementById('connectionBadge');
  if (connBadge) {
    connBadge.textContent = navigator.onLine === false ? 'OFFLINE' : 'ONLINE';
    connBadge.className = `text-[10px] font-extrabold px-2 py-0.5 rounded-full ${navigator.onLine === false ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`;
  }
}

async function syncOfflineQueue(manual = false) {
  if (offlineSyncing) return;
  renderOfflineQueueUI();
  if (navigator.onLine === false) {
    if (manual) showToast('Masih offline. Sambungkan internet untuk mengirim antrian.', 'warn');
    return;
  }
  let items = [];
  try { items = await offlineQueueAll(); } catch { items = []; }
  if (!items.length) {
    if (typeof window.syncAbsensiQueue === 'function') await window.syncAbsensiQueue(manual);
    await renderOfflineQueueUI();
    return;
  }

  offlineSyncing = true;
  renderOfflineQueueUI();
  let ok = 0;
  let rejected = 0;
  for (const item of items) {
    try {
      const blobs = item.fotos || [];
      const paths = blobs.length ? await uploadFotoChunked(blobs, true) : [];
      await API.laporan.createDirect({ ...item.payload, fotos: paths });
      await offlineQueueDelete(item.id);
      ok++;
    } catch (err) {
      const status = err && err.status;
      if (status && [400, 404, 413, 422].includes(status)) {
        // Data ditolak server (bukan masalah koneksi): buang agar antrian tidak menggantung.
        await offlineQueueDelete(item.id);
        rejected++;
        showToast(`Laporan offline (${item.koridor || '-'}) ditolak server: ${err.message}`, 'err', 6000);
      } else {
        // Koneksi putus atau sesi berakhir: hentikan, coba lagi nanti.
        break;
      }
    }
  }
  offlineSyncing = false;
  if (typeof window.syncAbsensiQueue === 'function') await window.syncAbsensiQueue(false);
  await renderOfflineQueueUI();
  if (ok) {
    showToast(`${ok} laporan offline berhasil dikirim ke server.`, 'ok', 5000);
    if (typeof window.renderHome === 'function') window.renderHome();
    if (document.getElementById('riwayatTableBody') && typeof renderRiwayat === 'function') renderRiwayat();
  } else if (manual && !rejected) {
    showToast('Sinkronisasi belum berhasil. Periksa koneksi internet lalu coba lagi.', 'warn');
  }
}

function resetFormSetelahKirim() {
  const inTitik = document.getElementById('inTitik');
  const inCatatan = document.getElementById('inCatatan');
  window.resetFotoList();
  if (inTitik) inTitik.value = '';
  if (inCatatan) inCatatan.value = '';
  window.selectedItems = new Set(window.getDefaultCek());
  window.renderCekItems();
  window.setStatus('aman');
  window.setKondisi('Baik');
  if (window.setGPSData) window.setGPSData(null);
  else window.gpsData = null;
}

async function kirimLaporan() {
  const inTitik = document.getElementById('inTitik');
  const inCatatan = document.getElementById('inCatatan');
  const titik = inTitik ? inTitik.value.trim() : '';
  const catatan = inCatatan ? inCatatan.value.trim() : '';

  const kurang = [];
  const blobs = window.getFotoBlobs ? window.getFotoBlobs() : [];
  const localUrls = window.getFotoUrls ? window.getFotoUrls().slice() : [];
  const fotoWajib = window.FOTO_MANDATORY !== false;

  if (fotoWajib && (!blobs || !blobs.length)) kurang.push('Foto bukti lapangan belum ada (minimal 1 foto)');
  if (!titik) kurang.push('Titik pengecekan masih kosong');
  if (!window.selectedItems || !window.selectedItems.size) kurang.push('Item pengecekan belum dipilih');
  if (!catatan) kurang.push('Catatan petugas masih kosong');

  const err = document.getElementById('errorBox');
  if (kurang.length) {
    if (err) {
      err.classList.remove('hidden');
      err.innerHTML = 'BELUM BISA DISIMPAN, LENGKAPI:<br>• ' + kurang.join('<br>• ');
      err.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (!titik && inTitik) inTitik.focus();
    showToast('Lengkapi data laporan terlebih dahulu!', 'warn');
    return;
  }

  let currentGps = window.getGPSData ? window.getGPSData() : window.gpsData;
  if (!currentGps) {
    const ya = await showConfirm('Kirim tanpa GPS?', 'Titik lokasi GPS belum diambil. Tetap simpan tanpa koordinat GPS?', 'warn');
    if (!ya) return;
    currentGps = { lat: 0, lng: 0, akurasi: 0, waktu: formatWaktu(new Date()), dilewati: true };
    if (window.setGPSData) window.setGPSData(currentGps);
    else window.gpsData = currentGps;
  }

  if (err) err.classList.add('hidden');

  const btnKirim = document.getElementById('btnKirim');
  showLoading(btnKirim, 'Menyimpan foto & lokasi...');

  const payloadBase = {
    koridor: window.koridorAktif,
    shift: window.shift,
    jam_shift: window.jamShiftText(window.shift),
    titik,
    items_cek: Array.from(window.selectedItems),
    status: window.statusLaporan,
    kondisi: window.kondisi,
    prioritas: window.prioritas,
    catatan,
    gps_lat: currentGps.dilewati ? null : currentGps.lat,
    gps_lng: currentGps.dilewati ? null : currentGps.lng,
    gps_akurasi: currentGps.dilewati ? null : Math.round(currentGps.akurasi || 0),
    gps_dilewati: currentGps.dilewati ? 1 : 0,
  };

  // Tanpa koneksi: simpan ke antrian offline (laporan + foto).
  const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false) || window.FORCE_OFFLINE === true;
  if (isOffline) {
    try {
      await simpanKeAntrian({ ...payloadBase, fotos: [] }, blobs);
      resetFormSetelahKirim();
      await renderOfflineQueueUI();
      showToast('Tidak ada koneksi. Laporan disimpan di antrian offline dan dikirim otomatis saat online.', 'warn', 6000);
      if (typeof window.bukaMenu === 'function') window.bukaMenu('home');
    } catch (e) {
      showToast('Gagal menyimpan antrian offline: ' + e.message, 'err', 5000);
    } finally {
      hideLoading(btnKirim);
    }
    return;
  }

  try {
    // Keep clean copies of local blobs/urls so WhatsApp Photo Share works immediately after save!
    const savedBlobs = blobs.slice();

    // 1. Upload photos to server in chunks of 5 (upload limit per request)
    let uploadedPaths = [];
    if (savedBlobs.length > 0) {
      try {
        uploadedPaths = await uploadFotoChunked(savedBlobs, true);
      } catch (uploadErr) {
        if (uploadErr && uploadErr.isNetworkError) throw uploadErr;
        // Token demo/offline atau server menolak upload: biarkan jalur biasa menangani.
        const formData = new FormData();
        savedBlobs.slice(0, 5).forEach((b, idx) => {
          formData.append('photos', b, `patroli_${Date.now()}_${idx}.jpg`);
        });
        const uploadRes = await API.upload.photos(formData);
        uploadedPaths = (uploadRes?.data || []).map(f => f.file_path || f.url).filter(Boolean);
      }
    }

    // 2. Submit report with GPS
    const payload = { ...payloadBase, fotos: uploadedPaths };

    const res = await API.laporan.createDirect(payload);
    const lap = res.data || payload;
    if (!lap.fotos || !lap.fotos.length) {
      lap.fotos = (uploadedPaths.length ? uploadedPaths : localUrls).map(p => ({ file_path: p }));
    }

    // Store ready-to-share photos on window.laporanTerakhir
    window.laporanTerakhir = lap;
    window.lastSavedBlobs = savedBlobs;
    window.lastSavedUrls = localUrls.length ? localUrls : lap.fotos.map(f => typeof f === 'string' ? f : f.file_path);

    // 3. Populate Save Success Overlay with GPS Maps & Photo Preview
    document.getElementById('suksesKoridor').textContent = lap.koridor;
    document.getElementById('suksesShift').textContent = `${lap.shift} (${lap.jam_shift || ''})`;
    document.getElementById('suksesTitik').textContent = lap.titik;
    document.getElementById('suksesFoto').textContent = `${(lap.fotos || []).length} foto`;
    document.getElementById('suksesStatus').textContent = lap.status === 'aman' ? 'AMAN' : 'TEMUAN';

    const hasValidGps = !lap.gps_dilewati && lap.gps_lat && Number(lap.gps_lat) !== 0;
    document.getElementById('suksesGPS').textContent = hasValidGps
      ? `${Number(lap.gps_lat).toFixed(6)}, ${Number(lap.gps_lng).toFixed(6)} (±${Math.round(lap.gps_akurasi || 0)}m)`
      : 'GPS DILEWATI';

    const mapsWrap = document.getElementById('suksesGpsMapsWrap');
    if (mapsWrap) {
      if (hasValidGps) {
        const mapsUrl = `https://www.google.com/maps?q=${lap.gps_lat},${lap.gps_lng}`;
        mapsWrap.innerHTML = `<a href="${mapsUrl}" target="_blank" class="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg font-bold text-xs">Buka Titik di Google Maps</a>`;
      } else {
        mapsWrap.innerHTML = '';
      }
    }

    const previewWrap = document.getElementById('suksesFotoPreview');
    if (previewWrap) {
      previewWrap.innerHTML = (window.lastSavedUrls || []).map((src, i) => `
        <img src="${API.resolveMediaUrl(src)}" onclick="bukaLightboxFoto(${i}, 'saved')" class="w-12 h-auto object-contain bg-slate-900 rounded-xl border border-slate-200 shadow-sm cursor-pointer shrink-0">
      `).join('');
    }

    // 4. Reset form cleanly & refresh home + integrated riwayat
    resetFormSetelahKirim();

    if (typeof window.renderHome === 'function') window.renderHome();
    if (document.getElementById('riwayatTableBody')) renderRiwayat();

    document.getElementById('overlaySukses').classList.remove('hidden');
    showToast('Laporan, foto & GPS berhasil disimpan', 'ok');
  } catch (e) {
    const isNet = e && (e.isNetworkError || e.message === 'Failed to fetch' || e.message === 'Load failed' || (navigator.onLine === false));
    if (isNet) {
      try {
        await simpanKeAntrian({ ...payloadBase, fotos: [] }, blobs);
        resetFormSetelahKirim();
        await renderOfflineQueueUI();
        showToast('Koneksi terputus. Laporan disimpan di antrian offline dan dikirim otomatis saat online.', 'warn', 6000);
        if (typeof window.bukaMenu === 'function') window.bukaMenu('home');
        return;
      } catch (qErr) {
        showToast('Gagal menyimpan antrian offline: ' + qErr.message, 'err', 5000);
        return;
      }
    }
    showToast('Gagal menyimpan laporan: ' + e.message, 'err', 5000);
  } finally {
    hideLoading(btnKirim);
  }
}

function teksLaporan(l) {
  const hasValidGps = !l.gps_dilewati && l.gps_lat && Number(l.gps_lat) !== 0;
  const gpsTxt = l.gps_dilewati
    ? '⏭️ GPS DILEWATI'
    : (hasValidGps
      ? `✅ ${Number(l.gps_lat).toFixed(6)}, ${Number(l.gps_lng).toFixed(6)} (Akurasi ±${Math.round(l.gps_akurasi || 0)}m)`
      : 'GPS tidak tercatat');

  const gpsLink = hasValidGps
    ? `https://www.google.com/maps?q=${l.gps_lat},${l.gps_lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.titik || '')}`;

  let items = l.items_cek;
  if (typeof items === 'string') {
    try { items = JSON.parse(items); } catch { /* keep string */ }
  }
  const itemsTxt = Array.isArray(items) ? items.join(', ') : (items || '-');
  const user = API.getUser();
  const nama = l.nama_lengkap || l.petugas_nama || (user ? user.nama_lengkap : 'Petugas');
  const waktu = (l.waktu_patroli || l.created_at)
    ? tanggalIndo(l.waktu_patroli || l.created_at) + ' • ' + formatWaktu(l.waktu_patroli || l.created_at)
    : '-';

  return `🛡️ *SECURITY - PT TRANS BANYUMAS*
*LAPORAN PATROLI & BUKTI LOKASI*
━━━━━━━━━━━━━━

👤 *Petugas:* ${nama}
🛡️ *Area:* ${l.koridor}
📍 *Titik Pengecekan:* ${l.titik}
🕐 *Shift:* ${l.shift} (${l.jam_shift || ''})
🕒 *Waktu:* ${waktu}

📍 *BUKTI LOKASI GPS:*
${gpsTxt}
🗺️ *Link Google Maps:*
${gpsLink}

🔍 *Item Cek:* ${itemsTxt}
✅ *Status:* ${l.status === 'aman' ? 'AMAN ✅' : 'TEMUAN ⚠️'}
🔧 *Kondisi:* ${l.kondisi || 'Baik'}
⚡ *Prioritas:* ${l.prioritas || 'Sedang'}
📝 *Catatan:* ${l.catatan || '-'}
📷 *Foto Bukti:* ${(l.fotos || []).length} foto terlampir
━━━━━━━━━━━━━━
_Dikirim dari Aplikasi Security Trans Banyumas_`;
}

function copyLaporan() {
  if (!window.laporanTerakhir) return;
  const txt = teksLaporan(window.laporanTerakhir);
  navigator.clipboard.writeText(txt).then(() => {
    showToast('Teks laporan & link Google Maps disalin ke clipboard', 'ok');
  }).catch(() => {
    showToast('Gagal menyalin teks.', 'err');
  });
}

function shareGPSSajaWA() {
  const l = window.laporanTerakhir;
  if (!l) return;
  const hasValidGps = !l.gps_dilewati && l.gps_lat && Number(l.gps_lat) !== 0;
  if (!hasValidGps) {
    showToast('Laporan ini tidak memiliki titik GPS.', 'warn');
    return;
  }
  const user = API.getUser();
  const nama = l.nama_lengkap || l.petugas_nama || (user ? user.nama_lengkap : 'Petugas');
  const mapsUrl = `https://www.google.com/maps?q=${l.gps_lat},${l.gps_lng}`;
  const msg = `📍 *CHECK-IN LOKASI SECURITY TRANS BANYUMAS*\n👤 Petugas: ${nama}\n🛡️ Area: ${l.koridor}\n📌 Titik: ${l.titik}\n🛰️ Koordinat: ${Number(l.gps_lat).toFixed(6)}, ${Number(l.gps_lng).toFixed(6)}\n🗺️ Buka Lokasi di Maps:\n${mapsUrl}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
}

async function copyFotoTerakhir() {
  const l = window.laporanTerakhir;
  const urls = (window.lastSavedUrls && window.lastSavedUrls.length)
    ? window.lastSavedUrls
    : ((l && l.fotos) ? l.fotos.map(f => API.resolveMediaUrl(typeof f === 'string' ? f : f.file_path)) : []);

  if (!urls.length) {
    showToast('Tidak ada foto pada laporan ini.', 'warn');
    return;
  }

  try {
    await window.copyImageSrcToClipboard(urls[0]);
    showToast('Foto bukti disalin! Buka WhatsApp Web dan tekan Ctrl+V (Paste)', 'ok', 4500);
  } catch {
    // Fallback download
    const a = document.createElement('a');
    a.href = urls[0];
    a.download = `bukti-patroli-${Date.now()}.jpg`;
    a.click();
    showToast('Foto diunduh otomatis agar dapat dilampirkan ke WA', 'info', 4000);
  }
}

async function shareLaporanWA() {
  const l = window.laporanTerakhir;
  if (!l) return;

  const txt = teksLaporan(l);
  try { await navigator.clipboard.writeText(txt); } catch { /* ignore */ }

  // Gather actual File objects for photo sharing
  const files = [];
  const blobs = window.lastSavedBlobs && window.lastSavedBlobs.length ? window.lastSavedBlobs : null;
  if (blobs) {
    blobs.forEach((b, i) => {
      files.push(new File([b], `bukti-patroli-${i + 1}.jpg`, { type: b.type || 'image/jpeg' }));
    });
  } else if (l.fotos && l.fotos.length) {
    for (let i = 0; i < l.fotos.length; i++) {
      const rawSrc = typeof l.fotos[i] === 'string' ? l.fotos[i] : l.fotos[i].file_path;
      const src = API.resolveMediaUrl ? API.resolveMediaUrl(rawSrc) : rawSrc;
      try {
        const res = await fetch(src);
        const blob = await res.blob();
        files.push(new File([blob], `bukti-patroli-${i + 1}.jpg`, { type: blob.type || 'image/jpeg' }));
      } catch { /* ignore fetch failure */ }
    }
  }

  // 1. Mobile / Modern Browsers: Share Photo Files + Text + GPS Maps directly via OS Share Sheet -> WhatsApp!
  if (files.length > 0 && navigator.canShare && navigator.canShare({ files })) {
    try {
      showToast('Membuka menu Share dengan foto bukti + teks GPS...', 'info', 3000);
      await navigator.share({
        title: `Laporan Patroli - ${l.koridor}`,
        text: txt,
        files,
      });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }

  // 2. Desktop / Laptop Fallback: Download all photo proofs + open WhatsApp Web with full text & GPS Maps link
  if (files.length > 0) {
    files.forEach((file) => {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    showToast(`Teks & Link GPS dibuka di WA + ${files.length} foto bukti diunduh ke folder Download untuk dilampirkan.`, 'info', 5000);
  } else {
    showToast('Membuka WhatsApp dengan laporan & link GPS...', 'ok');
  }

  window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
}

function tutupSuksesKeHome() {
  document.getElementById('overlaySukses').classList.add('hidden');
  window.showPage('home');
}

async function renderLaporan() {
  const box = document.getElementById('listLaporan');
  if (!box) return;

  box.innerHTML = '<div class="col-span-full text-center py-8 text-slate-500 font-semibold">Memuat laporan...</div>';

  try {
    const filterBulan = document.getElementById('filterBulan');
    const params = { limit: 100 };
    if (filterBulan && filterBulan.value) {
      const [th, bl] = filterBulan.value.split('-');
      params.tanggal_mulai = `${th}-${bl}-01`;
      params.tanggal_selesai = `${th}-${bl}-31`;
    }
    if (filterLaporan !== 'semua') params.koridor = filterLaporan;
    if (cariLaporan) params.search = cariLaporan;

    const res = await API.laporan.getAll(params);
    cacheLaporan = res.data || [];

    const total = cacheLaporan.length;
    const aman = cacheLaporan.filter(x => x.status === 'aman').length;
    const temuan = cacheLaporan.filter(x => x.status === 'temuan').length;

    document.getElementById('rekapTotal').textContent = total;
    document.getElementById('rekapAman').textContent = aman;
    document.getElementById('rekapTemuan').textContent = temuan;

    if (!cacheLaporan.length) {
      box.innerHTML = '<div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm font-medium">Belum ada laporan pada periode ini.</div>';
      return;
    }

    box.innerHTML = cacheLaporan.map(cardLaporan).join('');
  } catch (err) {
    box.innerHTML = `<div class="col-span-full bg-red-50 text-red-700 rounded-2xl p-4 text-center text-sm font-bold">Gagal memuat laporan: ${err.message}</div>`;
  }
}

function badgeGPS(x) {
  if (x.gps_dilewati) return '<span class="text-xs bg-amber-100 text-amber-900 px-2.5 py-1 rounded-full font-bold">GPS Dilewati</span>';
  if (!x.gps_lat || Number(x.gps_lat) === 0) return '<span class="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full font-bold">Tanpa GPS</span>';
  const mapsUrl = `https://www.google.com/maps?q=${x.gps_lat},${x.gps_lng}`;
  return `<a href="${mapsUrl}" target="_blank" onclick="event.stopPropagation()" class="text-xs bg-emerald-100 hover:bg-emerald-200 text-emerald-900 px-2.5 py-1 rounded-full font-bold transition">Maps: ${Number(x.gps_lat).toFixed(4)}, ${Number(x.gps_lng).toFixed(4)}</a>`;
}

function badgeTindakLanjut(x) {
  const st = x.tindak_lanjut_status || 'belum';
  if (st === 'selesai') return '<span class="text-[11px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">TL: Selesai</span>';
  if (st === 'proses') return '<span class="text-[11px] bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full font-bold">TL: Diproses</span>';
  return '<span class="text-[11px] bg-slate-100 text-slate-600 border border-slate-200 px-2 py-0.5 rounded-full font-bold">TL: Menunggu</span>';
}

function cardLaporan(x) {
  const kor = x.koridor;
  const warna = window.WARNA_KORIDOR[kor] || 'bg-blue-700';
  const tglRaw = x.waktu_patroli || x.created_at;
  const waktu = tglRaw ? tanggalIndo(tglRaw) + ' • ' + formatWaktu(tglRaw) : '-';
  const reporter = x.nama_lengkap || x.petugas_nama || x.username || 'Petugas';
  const fotos = x.fotos || [];

  const fotoThumb = fotos.slice(0, 4).map(f => {
    const raw = typeof f === 'string' ? f : f.file_path;
    const url = API.resolveMediaUrl ? API.resolveMediaUrl(raw) : raw;
    return `<img src="${url}" loading="lazy" class="w-14 h-auto object-contain bg-slate-900 rounded-xl border border-slate-200 shrink-0">`;
  }).join('');

  return `
    <div onclick="lihatDetail(${x.id})" class="bg-white rounded-2xl border border-slate-200 p-4 cursor-pointer hover:shadow-md hover:border-blue-300 transition shadow-sm flex flex-col justify-between">
      <div>
        <div class="flex justify-between items-start gap-2">
          <span class="text-white text-xs font-extrabold px-2.5 py-1 rounded-full ${warna}">${escapeHtml(kor)}</span>
          <span class="text-xs font-extrabold ${x.status === 'aman' ? 'text-emerald-800 bg-emerald-100' : 'text-red-800 bg-red-100'} px-2.5 py-1 rounded-full">
            ${x.status === 'aman' ? 'AMAN' : 'TEMUAN'}
          </span>
        </div>
        <p class="font-extrabold text-sm md:text-base text-slate-900 mt-2.5">${escapeHtml(x.titik)}</p>
        <p class="text-xs font-semibold text-slate-700 mt-1">${escapeHtml(reporter)} • Shift ${escapeHtml(x.shift)}</p>
        <p class="text-xs text-slate-500 mt-0.5">${waktu}</p>
        <p class="text-xs md:text-sm text-slate-700 mt-2 line-clamp-2 font-medium bg-slate-50 rounded-xl p-2.5">${escapeHtml(x.catatan || '-')}</p>
      </div>
      <div class="mt-3 pt-2.5 border-t border-slate-100 space-y-2">
        <div class="flex flex-wrap gap-1.5">${badgeGPS(x)} ${badgeTindakLanjut(x)}</div>
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar items-center">
          ${fotoThumb}
          <span class="text-xs bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1.5 rounded-xl font-bold shrink-0">${fotos.length} foto</span>
        </div>
      </div>
    </div>
  `;
}

async function lihatDetail(id) {
  try {
    const res = await API.laporan.getById(id);
    const x = res.data;
    window.laporanTerakhir = x;
    window.lastSavedBlobs = null;
    window.lastSavedUrls = (x.fotos || []).map(f => typeof f === 'string' ? f : f.file_path);

    const kor = x.koridor;
    const warna = window.WARNA_KORIDOR[kor] || 'bg-blue-700';
    const tglRaw = x.waktu_patroli || x.created_at;
    const waktu = tglRaw ? tanggalIndo(tglRaw) + ' • ' + formatWaktu(tglRaw) : '-';
    const reporter = x.nama_lengkap || x.petugas_nama || x.username || 'Petugas';

    const hasValidGps = !x.gps_dilewati && x.gps_lat && Number(x.gps_lat) !== 0;
    const gpsHtml = x.gps_dilewati
      ? '<div class="bg-amber-50 border border-amber-300 rounded-xl p-3 mt-1.5 text-xs font-bold text-amber-900">GPS DILEWATI OLEH PETUGAS</div>'
      : (hasValidGps
        ? `<div class="bg-emerald-50 border border-emerald-300 rounded-xl p-3 mt-1.5 text-xs">
            <p class="font-extrabold text-emerald-900">BUKTI LOKASI TERSIMPAN</p>
            <p class="text-slate-700 font-semibold mt-1">Koordinat: ${Number(x.gps_lat).toFixed(6)}, ${Number(x.gps_lng).toFixed(6)} (Akurasi ±${Math.round(x.gps_akurasi || 0)}m)</p>
            <div class="flex flex-wrap gap-2 mt-2">
              <button onclick="bukaMapsGPS(${x.gps_lat}, ${x.gps_lng})" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg font-bold text-xs">Buka di Google Maps</button>
              <button onclick="shareGPSSajaWA()" class="bg-white border border-emerald-300 text-emerald-900 px-3 py-1.5 rounded-lg font-bold text-xs">Share Pin GPS ke WA</button>
            </div>
           </div>`
        : '<p class="text-xs text-slate-500 mt-1">GPS tidak tercatat.</p>');

    let items = [];
    try { items = Array.isArray(x.items_cek) ? x.items_cek : JSON.parse(x.items_cek || '[]'); } catch { items = []; }
    const itemsHtml = items.map(i => `<span class="bg-blue-50 text-blue-800 border border-blue-200 px-2.5 py-1 rounded-full text-xs font-bold">${escapeHtml(i)}</span>`).join('');

    const fotosHtml = (x.fotos || []).map((f, idx) => {
      const raw = typeof f === 'string' ? f : f.file_path;
      const url = API.resolveMediaUrl ? API.resolveMediaUrl(raw) : raw;
      return `<img onclick="bukaLightboxFoto(${idx}, 'detail')" src="${url}" loading="lazy" class="w-full h-auto object-contain bg-slate-900 rounded-xl border border-slate-200 cursor-pointer hover:opacity-90 shadow-sm">`;
    }).join('');

    const tlStatus = x.tindak_lanjut_status || 'belum';
    const tlLabel = tlStatus === 'selesai' ? 'SELESAI' : tlStatus === 'proses' ? 'SEDANG DIPROSES' : 'BELUM DITINDAKLANJUTI';
    const tlColor = tlStatus === 'selesai' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : tlStatus === 'proses' ? 'bg-blue-50 border-blue-200 text-blue-900' : 'bg-amber-50 border-amber-200 text-amber-900';
    const tlHtml = x.status === 'temuan'
      ? `<div class="${tlColor} border rounded-xl p-3 mt-3 text-xs"><p class="font-extrabold">STATUS TINDAK LANJUT: ${tlLabel}</p>${x.tindak_lanjut_catatan ? `<p class="text-slate-700 mt-1">${escapeHtml(x.tindak_lanjut_catatan)}</p>` : '<p class="text-slate-600 mt-1">Belum ada catatan tindak lanjut dari pengawas.</p>'}${x.tindak_lanjut_oleh ? `<p class="text-[11px] text-slate-500 mt-1">Oleh: ${escapeHtml(x.tindak_lanjut_oleh)}</p>` : ''}${x.tindak_lanjut_at ? `<p class="text-[11px] text-slate-500">${escapeHtml(tanggalIndo(x.tindak_lanjut_at))} • ${escapeHtml(formatWaktu(x.tindak_lanjut_at))}</p>` : ''}</div>`
      : '';

    document.getElementById('isiDetail').innerHTML = `
      <div class="flex justify-between items-start gap-2">
        <span class="text-white text-xs font-extrabold px-3 py-1.5 rounded-full ${warna}">${escapeHtml(kor)}</span>
        <span class="text-xs font-extrabold ${x.status === 'aman' ? 'text-emerald-800 bg-emerald-100' : 'text-red-800 bg-red-100'} px-3 py-1.5 rounded-full">
          ${x.status === 'aman' ? 'AMAN' : 'TEMUAN'}
        </span>
      </div>
      <h3 class="font-extrabold text-lg text-slate-900 mt-3">${escapeHtml(x.titik)}</h3>
      <p class="text-xs font-semibold text-slate-700 mt-1">${escapeHtml(reporter)} • Shift ${escapeHtml(x.shift)} (${escapeHtml(x.jam_shift || '')})<br>${waktu}</p>
      
      <p class="text-xs font-extrabold text-slate-700 mt-4 uppercase">Bukti Lokasi GPS:</p>
      ${gpsHtml}

      <div class="grid grid-cols-2 gap-2.5 mt-3">
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center">
          <p class="text-[11px] font-bold text-slate-500">KONDISI</p>
          <p class="font-extrabold text-sm text-slate-900">${escapeHtml(x.kondisi || 'Baik')}</p>
        </div>
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center">
          <p class="text-[11px] font-bold text-slate-500">PRIORITAS</p>
          <p class="font-extrabold text-sm text-slate-900">${escapeHtml(x.prioritas || 'Sedang')}</p>
        </div>
      </div>

      <p class="text-xs font-extrabold text-slate-700 mt-3 uppercase">Item Cek:</p>
      <div class="flex flex-wrap gap-1.5 mt-1.5">${itemsHtml || '<span class="text-xs text-slate-400">-</span>'}</div>

      <p class="text-xs font-extrabold text-slate-700 mt-3 uppercase">Catatan:</p>
      <p class="text-sm bg-slate-50 border border-slate-200 rounded-xl p-3 mt-1 font-medium text-slate-800">${escapeHtml(x.catatan || '-')}</p>
      ${tlHtml}

      <p class="text-xs font-extrabold text-slate-700 mt-3 uppercase">Foto Bukti (${(x.fotos || []).length} foto) - Tap untuk perbesar:</p>
      <div class="grid grid-cols-2 gap-2 mt-1.5">${fotosHtml || '<p class="text-xs text-slate-400">Tidak ada foto.</p>'}</div>

      <button onclick="shareLaporanWA()" class="w-full bg-[#25D366] hover:bg-emerald-500 text-slate-950 py-3.5 rounded-xl font-extrabold text-sm mt-4 shadow">Share Foto + Laporan + GPS ke WA</button>
      <div class="grid grid-cols-2 gap-2 mt-2">
        <button onclick="copyFotoTerakhir()" class="bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 py-2.5 rounded-xl font-bold text-xs">Copy Foto Bukti</button>
        <button onclick="copyLaporan()" class="bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 py-2.5 rounded-xl font-bold text-xs">Copy Teks &amp; GPS</button>
      </div>
    `;

    document.getElementById('modalDetail').classList.remove('hidden');
  } catch (err) {
    showToast('Gagal memuat detail laporan: ' + err.message, 'err');
  }
}

async function renderRiwayat() {
  const user = API.getUser();
  if (!user) return;

  const box = document.getElementById('listRiwayat');
  const tbody = document.getElementById('riwayatTableBody');
  const countEl = document.getElementById('riwayatCount');
  const fBulan = document.getElementById('riwayatFilterBulan');
  const fKor = document.getElementById('riwayatFilterKoridor');
  const fStat = document.getElementById('riwayatFilterStatus');

  if (box) box.innerHTML = '<div class="col-span-full text-center py-8 text-slate-500 font-semibold">Memuat riwayat...</div>';
  if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="px-4 py-8 text-center text-xs text-slate-400 font-medium">Memuat riwayat patroli...</td></tr>';
  if (countEl) countEl.textContent = 'Memuat...';

  try {
    // Always scope to the logged-in account so personal history never shows another officer.
    const params = { user_id: user.id, search: filterRiwayat, limit: 200 };
    if (fBulan && fBulan.value) {
      const [th, bl] = fBulan.value.split('-');
      params.tanggal_mulai = `${th}-${bl}-01`;
      params.tanggal_selesai = `${th}-${bl}-31`;
    }
    if (fKor && fKor.value) params.koridor = fKor.value;
    if (fStat && fStat.value) params.status = fStat.value;

    const res = await API.laporan.getAll(params);
    const list = res.data || [];
    cacheRiwayat = list;

    const amanCnt = list.filter(r => r.status === 'aman').length;
    const temuanCnt = list.filter(r => r.status === 'temuan').length;
    const gpsCnt = list.filter(r => !r.gps_dilewati && r.gps_lat && Number(r.gps_lat) !== 0).length;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    if (countEl) countEl.textContent = `${list.length} laporan`;
    setTxt('riwStatTotal', list.length);
    setTxt('riwStatAman', amanCnt);
    setTxt('riwStatTemuan', temuanCnt);
    setTxt('riwStatGps', gpsCnt);

    if (!list.length) {
      if (box) {
        box.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500 text-sm font-medium">Belum ada riwayat laporan untuk ${escapeHtml(user.nama_lengkap || user.username)} sesuai filter ini.</div>`;
      }
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="7" class="px-4 py-10 text-center text-slate-400 text-xs font-medium">Belum ada riwayat laporan untuk ${escapeHtml(user.nama_lengkap || user.username)} sesuai filter ini.</td></tr>`;
      }
      return;
    }

    if (box) box.innerHTML = list.map(cardLaporan).join('');
    if (tbody) {
      tbody.innerHTML = list.map(r => {
        const tglRaw = r.waktu_patroli || r.created_at;
        const tglText = tglRaw ? tanggalIndo(tglRaw) : '-';
        const jamText = tglRaw ? formatWaktu(tglRaw) : '-';
        const fotos = r.fotos || [];
        const firstUrl = fotos.length ? API.resolveMediaUrl(typeof fotos[0] === 'string' ? fotos[0] : fotos[0].file_path) : '';
        const hasGps = !r.gps_dilewati && r.gps_lat && Number(r.gps_lat) !== 0;
        const mapsUrl = hasGps ? `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}` : '';
        const tlStatus = r.tindak_lanjut_status || 'belum';
        const tlLabel = tlStatus === 'selesai' ? 'Selesai' : tlStatus === 'proses' ? 'Diproses' : 'Menunggu';
        const tlClass = tlStatus === 'selesai' ? 'bg-emerald-100 text-emerald-800' : tlStatus === 'proses' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600';

        return `
          <tr class="hover:bg-slate-50 transition">
            <td class="px-4 py-3 text-xs align-top">
              <p class="font-bold text-slate-900 whitespace-nowrap">${tglText}</p>
              <p class="text-[11px] text-slate-500">${jamText} • Shift ${escapeHtml(r.shift)}</p>
            </td>
            <td class="px-4 py-3 text-xs align-top">
              <span class="inline-block px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 font-extrabold text-[10px]">${escapeHtml(r.koridor)}</span>
              <p class="font-extrabold text-slate-900 mt-1">${escapeHtml(r.titik)}</p>
              <p class="text-[11px] text-slate-500 line-clamp-1 max-w-[220px]">${escapeHtml(r.catatan || '-')}</p>
            </td>
            <td class="px-4 py-3 text-xs align-top whitespace-nowrap">
              <span class="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${r.status === 'aman' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}">${r.status === 'aman' ? 'AMAN' : 'TEMUAN'}</span>
              <p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.kondisi || 'Baik')} • ${escapeHtml(r.prioritas || 'Sedang')}</p>
            </td>
            <td class="px-4 py-3 text-xs align-top whitespace-nowrap">
              ${hasGps
                ? `<a href="${mapsUrl}" target="_blank" class="inline-block px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[11px]">Maps (${Number(r.gps_lat).toFixed(4)}, ${Number(r.gps_lng).toFixed(4)})</a>`
                : `<span class="inline-block px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[11px] font-bold">${r.gps_dilewati ? 'Dilewati' : 'Tanpa GPS'}</span>`
              }
            </td>
            <td class="px-4 py-3 text-xs align-top whitespace-nowrap">
              <div class="flex items-center gap-2">
                ${firstUrl ? `<img src="${firstUrl}" class="w-9 h-auto rounded-lg object-contain bg-slate-900 border border-slate-200">` : ''}
                <span class="text-[11px] font-bold text-slate-700">${fotos.length} foto</span>
              </div>
            </td>
            <td class="px-4 py-3 text-xs align-top">
              <span class="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${tlClass}">${tlLabel}</span>
              ${r.tindak_lanjut_catatan ? `<p class="text-[11px] text-slate-500 mt-1 line-clamp-1 max-w-[160px]">${escapeHtml(r.tindak_lanjut_catatan)}</p>` : ''}
            </td>
            <td class="px-4 py-3 text-xs align-top text-right whitespace-nowrap">
              <div class="inline-flex gap-1.5">
                <button onclick="lihatDetail(${r.id})" class="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-[11px]">Detail</button>
                <button onclick="shareRiwayatWA(${r.id})" class="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px]">WA</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }
  } catch (err) {
    if (box) box.innerHTML = `<div class="bg-red-50 text-red-700 rounded-2xl p-4 text-center text-sm font-bold">Gagal memuat riwayat: ${err.message}</div>`;
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" class="px-4 py-6 text-center text-xs text-red-600 font-bold">Gagal memuat riwayat: ${err.message}</td></tr>`;
  }
}

async function shareRiwayatWA(id) {
  const item = cacheRiwayat.find(x => x.id === id);
  if (item) {
    window.laporanTerakhir = item;
    window.lastSavedBlobs = null;
    window.lastSavedUrls = (item.fotos || []).map(f => typeof f === 'string' ? f : f.file_path);
    await shareLaporanWA();
  } else {
    await lihatDetail(id);
  }
}

function resetFilterRiwayat() {
  const fBulan = document.getElementById('riwayatFilterBulan');
  const fKor = document.getElementById('riwayatFilterKoridor');
  const fStat = document.getElementById('riwayatFilterStatus');
  const fSearch = document.getElementById('riwayatSearchInput');
  if (fBulan) fBulan.value = '';
  if (fKor) fKor.value = '';
  if (fStat) fStat.value = '';
  if (fSearch) fSearch.value = '';
  filterRiwayat = '';
  renderRiwayat();
}

function exportRiwayatCSV() {
  if (!cacheRiwayat.length) {
    showToast('Tidak ada data riwayat untuk di-export.', 'warn');
    return;
  }
  const BOM = '\uFEFF';
  const headers = ['ID', 'Waktu', 'Koridor', 'Shift', 'Titik', 'Status', 'Kondisi', 'Tindak Lanjut', 'Foto', 'Google Maps', 'Catatan'];
  const rows = cacheRiwayat.map(r => {
    const mapsUrl = (r.gps_lat && !r.gps_dilewati) ? `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}` : '-';
    return [
      r.id,
      r.waktu_patroli || r.created_at || '-',
      r.koridor,
      r.shift,
      r.titik,
      r.status,
      r.kondisi || 'Baik',
      r.tindak_lanjut_status || 'belum',
      (r.fotos || []).length + ' foto',
      mapsUrl,
      (r.catatan || '-').replace(/"/g, '""'),
    ].map(c => `"${c}"`).join(',');
  });
  const blob = new Blob([BOM + headers.join(',') + '\n' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `riwayat-patroli-saya-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('CSV riwayat berhasil didownload', 'ok');
}

function setFilterLaporan(f, btn) {
  filterLaporan = f;
  document.querySelectorAll('#page-laporan .chip').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  renderLaporan();
}

function filterLaporanText(val) {
  cariLaporan = val.trim();
  renderLaporan();
}

function filterRiwayatText(val) {
  filterRiwayat = val.trim();
  renderRiwayat();
}

function exportCSV() {
  if (!cacheLaporan.length) {
    showToast('Tidak ada data untuk di-export.', 'warn');
    return;
  }
  const BOM = '\uFEFF';
  const headers = ['ID', 'Waktu', 'Petugas', 'Koridor', 'Shift', 'Titik', 'Status', 'Foto', 'Google Maps', 'Catatan'];
  const rows = cacheLaporan.map(r => {
    const mapsUrl = (r.gps_lat && !r.gps_dilewati) ? `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}` : '-';
    return [
      r.id,
      r.waktu_patroli || r.created_at || '-',
      r.nama_lengkap || r.petugas_nama || '-',
      r.koridor,
      r.shift,
      r.titik,
      r.status,
      (r.fotos || []).length + ' foto',
      mapsUrl,
      (r.catatan || '-').replace(/"/g, '""'),
    ].map(c => `"${c}"`).join(',');
  });
  const blob = new Blob([BOM + headers.join(',') + '\n' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `patroli-transbanyumas-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('CSV berhasil didownload', 'ok');
}

window.kirimLaporan = kirimLaporan;
window.copyLaporan = copyLaporan;
window.shareLaporanWA = shareLaporanWA;
window.shareGPSSajaWA = shareGPSSajaWA;
window.copyFotoTerakhir = copyFotoTerakhir;
window.tutupSuksesKeHome = tutupSuksesKeHome;
window.renderLaporan = renderLaporan;
window.renderRiwayat = renderRiwayat;
window.lihatDetail = lihatDetail;
window.setFilterLaporan = setFilterLaporan;
window.filterLaporanText = filterLaporanText;
window.filterRiwayatText = filterRiwayatText;
window.exportCSV = exportCSV;
window.exportRiwayatCSV = exportRiwayatCSV;
window.resetFilterRiwayat = resetFilterRiwayat;
window.shareRiwayatWA = shareRiwayatWA;
window.getCacheLaporan = () => cacheLaporan;
window.cardLaporan = cardLaporan;
window.syncOfflineQueue = syncOfflineQueue;
window.renderOfflineQueueUI = renderOfflineQueueUI;
window.offlineAbsensiAdd = offlineAbsensiAdd;
window.offlineAbsensiAll = offlineAbsensiAll;
window.offlineAbsensiDelete = offlineAbsensiDelete;

window.addEventListener('online', () => {
  renderOfflineQueueUI();
  syncOfflineQueue(false);
});
window.addEventListener('offline', () => { renderOfflineQueueUI(); });
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    renderOfflineQueueUI();
    if (navigator.onLine) syncOfflineQueue(false);
  }, 1200);
});
