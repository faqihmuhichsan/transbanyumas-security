/**
 * GPS & Geolocation Module
 * Uses window.gpsData consistently across all modules + dual-accuracy fallback + Google Maps share helpers
 * Trans Banyumas Security Patrol
 */

window.gpsData = null;
let gpsMencoba = false;

function getGPSData() {
  return window.gpsData;
}

function setGPSData(data) {
  window.gpsData = data;
  updateGPSBox();
}

function getMapsUrl(lat, lng) {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

function updateGPSBox() {
  const box = document.getElementById('gpsBox');
  const status = document.getElementById('gpsStatus');
  const detail = document.getElementById('gpsDetail');
  const liveActions = document.getElementById('gpsLiveActions');
  if (!box || !status || !detail) return;

  const data = window.gpsData;

  if (!data) {
    status.textContent = '⚪ Belum dicek. Tekan tombol biru di bawah.';
    status.className = 'font-extrabold text-slate-900';
    detail.textContent = 'GPS: - • Akurasi: - • Waktu: -';
    box.className = 'bg-slate-50 border border-slate-300 rounded-xl p-3.5 mt-2.5 text-xs';
    if (liveActions) {
      liveActions.innerHTML = '';
      liveActions.classList.add('hidden');
    }
    return;
  }

  if (data.dilewati) {
    status.textContent = '⏭️ GPS DILEWATI - Tetap bisa kirim laporan';
    status.className = 'font-extrabold text-amber-900';
    detail.textContent = 'GPS dilewati manual oleh petugas.';
    box.className = 'bg-amber-50 border border-amber-300 rounded-xl p-3.5 mt-2.5 text-xs';
    if (liveActions) {
      liveActions.innerHTML = '';
      liveActions.classList.add('hidden');
    }
    return;
  }

  const latStr = Number(data.lat).toFixed(6);
  const lngStr = Number(data.lng).toFixed(6);
  const mapsUrl = getMapsUrl(data.lat, data.lng);

  status.textContent = `✅ BUKTI LOKASI TERSIMPAN (${latStr}, ${lngStr})`;
  status.className = 'font-extrabold text-emerald-900';
  box.className = 'bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 mt-2.5 text-xs';
  detail.textContent = `Akurasi: ±${Math.round(data.akurasi)} meter • Diambil pukul ${data.waktu}`;

  if (liveActions) {
    liveActions.classList.remove('hidden');
    liveActions.innerHTML = `
      <a href="${mapsUrl}" target="_blank" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1">🗺️ Cek di Maps</a>
      <button type="button" onclick="copyCurrentGPSLink()" class="bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 px-3 py-1.5 rounded-lg font-bold">📋 Copy Link GPS</button>
    `;
  }
}

function copyCurrentGPSLink() {
  const data = window.gpsData;
  if (!data || data.dilewati || !data.lat) {
    showToast('Belum ada koordinat GPS tersimpan.', 'warn');
    return;
  }
  const url = getMapsUrl(data.lat, data.lng);
  navigator.clipboard.writeText(url).then(() => {
    showToast('Link Google Maps berhasil dicopy! 📍', 'ok');
  }).catch(() => {
    showToast('Gagal copy link Maps.', 'err');
  });
}

function cekGPS() {
  if (!navigator.geolocation) {
    showToast('Perangkat ini tidak mendukung fitur GPS browser.', 'err');
    return;
  }

  if (gpsMencoba) return;
  gpsMencoba = true;

  const btn = document.getElementById('btnGPS');
  const status = document.getElementById('gpsStatus');
  if (btn) {
    btn.textContent = '⏳ Mengambil koordinat GPS...';
    btn.disabled = true;
  }
  if (status) status.textContent = '⏳ Sedang mengunci titik lokasi GPS...';

  navigator.geolocation.getCurrentPosition(
    suksesGPS,
    () => {
      // Fallback to low-accuracy (Wi-Fi/Cell triangulation — helpful indoors & on laptops)
      navigator.geolocation.getCurrentPosition(
        suksesGPS,
        gagalGPS,
        { enableHighAccuracy: false, timeout: 7000, maximumAge: 120000 }
      );
    },
    { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 }
  );
}

function suksesGPS(pos) {
  gpsMencoba = false;
  const lat = pos.coords.latitude;
  const lng = pos.coords.longitude;
  const ak = pos.coords.accuracy;

  setGPSData({
    lat,
    lng,
    akurasi: ak,
    waktu: formatWaktu(new Date()),
    dilewati: false,
  });

  const btn = document.getElementById('btnGPS');
  if (btn) {
    btn.textContent = '📍 PERBARUI TITIK LOKASI GPS';
    btn.disabled = false;
  }
  showToast(`Titik GPS terkunci ✅ (${lat.toFixed(5)}, ${lng.toFixed(5)})`, 'ok');
}

function gagalGPS(err) {
  gpsMencoba = false;
  const btn = document.getElementById('btnGPS');
  const status = document.getElementById('gpsStatus');
  const detail = document.getElementById('gpsDetail');

  if (btn) {
    btn.textContent = '📍 AMBIL TITIK LOKASI GPS SEKARANG';
    btn.disabled = false;
  }
  if (status) status.textContent = '⚠️ GPS gagal / izin lokasi ditolak.';
  if (detail) detail.textContent = 'Izinkan akses Lokasi pada browser Anda, atau klik "Lewati GPS".';

  showToast('GPS gagal: ' + err.message + '. Izinkan akses Lokasi di browser.', 'err', 4500);
}

async function lewatiGPS() {
  const ya = await showConfirm('Lewati GPS?', 'Laporan tetap bisa dikirim, tapi tercatat "GPS DILEWATI". Lanjut?', '⏭️');
  if (!ya) return;

  setGPSData({
    lat: 0,
    lng: 0,
    akurasi: 0,
    waktu: formatWaktu(new Date()),
    dilewati: true,
  });

  const errorBox = document.getElementById('errorBox');
  if (errorBox) errorBox.classList.add('hidden');
  showToast('GPS dilewati.', 'warn');
}

function bukaMapsGPS(lat, lng) {
  window.open(getMapsUrl(lat, lng), '_blank');
}

window.getGPSData = getGPSData;
window.setGPSData = setGPSData;
window.getMapsUrl = getMapsUrl;
window.copyCurrentGPSLink = copyCurrentGPSLink;
window.cekGPS = cekGPS;
window.lewatiGPS = lewatiGPS;
window.updateGPSBox = updateGPSBox;
window.bukaMapsGPS = bukaMapsGPS;
