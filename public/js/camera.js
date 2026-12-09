/**
 * Camera, Photo Capture & Image Sharing Helper Module
 * Trans Banyumas Security Patrol
 */

let fotoList = []; // stores compressed DataURLs
let fotoBlobs = []; // stores compressed Blobs
let stream = null;
let facing = 'environment';

// Photo ratio options. Every proof photo is cropped to the chosen ratio.
const RASIO_FOTO = {
  '9:16': { w: 1080, h: 1920, label: 'potret 9:16' },
  '1:1': { w: 1080, h: 1080, label: 'persegi 1:1' },
  '3:4': { w: 1080, h: 1440, label: 'potret 3:4' },
};
let rasioAktif = '9:16';

function setRasioFoto(rasio) {
  const cfg = RASIO_FOTO[rasio];
  if (!cfg) return;
  rasioAktif = rasio;

  const ar = `${cfg.w} / ${cfg.h}`;
  ['video', 'hasilFoto', 'kameraLoading'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.aspectRatio = ar;
  });

  document.querySelectorAll('[data-rasio]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-rasio') === rasio);
  });

  const info = document.getElementById('kameraRasioInfo');
  if (info) info.textContent = `Foto diambil dengan rasio ${cfg.label}.`;

  // If a shot is already on screen, crop it again with the new ratio.
  const hasilBox = document.getElementById('hasilBox');
  if (window._lastRawCapture && hasilBox && !hasilBox.classList.contains('hidden')) {
    kompresFoto(window._lastRawCapture, (kecil, blob) => {
      document.getElementById('hasilFoto').src = kecil;
      window._lastCapturedBlob = blob;
    });
  }
}
let lightboxList = [];
let lightboxIdx = 0;
let lightboxJudul = '';

function hentikanKamera() {
  if (stream) {
    stream.getTracks().forEach(t => t.stop());
    stream = null;
  }
  const el = document.getElementById('kameraAktif');
  if (el) el.classList.add('hidden');
}

function tutupKamera() {
  hentikanKamera();
  document.getElementById('modalKamera')?.classList.add('hidden');
}

async function bukaKamera() {
  const modal = document.getElementById('modalKamera');
  if (modal) modal.classList.remove('hidden');
  document.getElementById('kameraLoading')?.classList.remove('hidden');
  try {
    hentikanKamera();
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: facing,
        width: { ideal: 1080 },
        height: { ideal: 1920 },
      },
      audio: false,
    });
    const video = document.getElementById('video');
    video.srcObject = stream;
    document.getElementById('kameraLoading')?.classList.add('hidden');
    document.getElementById('kameraAktif').classList.remove('hidden');
    document.getElementById('kameraPlaceholder')?.classList.add('hidden');
    document.getElementById('hasilBox').classList.add('hidden');
  } catch {
    tutupKamera();
    showToast('Kamera tidak tersedia/ditolak. Gunakan tombol PILIH GALERI.', 'warn');
  }
}

function gantiKamera() {
  facing = facing === 'environment' ? 'user' : 'environment';
  bukaKamera();
}

function kompresFoto(dataURL, cb) {
  const cfg = RASIO_FOTO[rasioAktif] || RASIO_FOTO['9:16'];
  const img = new Image();
  img.onload = () => {
    // Crop the center of the source to the chosen ratio (HD size).
    const w = cfg.w;
    const h = cfg.h;
    const targetRatio = w / h;
    let sw = img.width;
    let sh = img.height;
    if (sw / sh > targetRatio) sw = Math.round(sh * targetRatio);
    else sh = Math.round(sw / targetRatio);
    const sx = (img.width - sw) / 2;
    const sy = (img.height - sh) / 2;

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

    c.toBlob((blob) => {
      const compressedUrl = c.toDataURL('image/jpeg', 0.9);
      cb(compressedUrl, blob);
    }, 'image/jpeg', 0.9);
  };
  img.src = dataURL;
}

function jepret() {
  const v = document.getElementById('video');
  const c = document.getElementById('canvas');
  const vw = v.videoWidth || 720;
  const vh = v.videoHeight || 960;

  // Save the camera frame, then kompresFoto crops it to the chosen ratio.
  window._lastRawCapture = null;
  c.width = vw;
  c.height = vh;
  c.getContext('2d').drawImage(v, 0, 0, vw, vh);

  // High quality first, so the crop in kompresFoto keeps the detail.
  const rawUrl = c.toDataURL('image/jpeg', 0.95);
  window._lastRawCapture = rawUrl;
  kompresFoto(rawUrl, (kecil, blob) => {
    document.getElementById('hasilFoto').src = kecil;
    window._lastCapturedBlob = blob;
    document.getElementById('hasilBox').classList.remove('hidden');
    document.getElementById('kameraAktif').classList.add('hidden');
    hentikanKamera();
  });
}

function pakaiFoto() {
  const src = document.getElementById('hasilFoto').src;
  if (src && window._lastCapturedBlob) {
    tambahFoto(src, window._lastCapturedBlob);
  }
  document.getElementById('hasilBox').classList.add('hidden');
  document.getElementById('kameraPlaceholder')?.classList.add('hidden');
  tutupKamera();
}

function ulangiFoto() {
  document.getElementById('hasilBox').classList.add('hidden');
  bukaKamera();
}

function previewGaleri(e) {
  const files = e.target.files;
  if (!files || !files.length) return;

  Array.from(files).forEach((f) => {
    const r = new FileReader();
    r.onload = (ev) => {
      kompresFoto(ev.target.result, (kecil, blob) => {
        tambahFoto(kecil, blob);
      });
    };
    r.readAsDataURL(f);
  });
  e.target.value = '';
}

function tambahFoto(dataUrl, blob) {
  const maxFotos = window.MAX_PHOTOS_PER_REPORT || 6;
  if (fotoList.length >= maxFotos) {
    showToast(`Maksimal ${maxFotos} foto per laporan.`, 'warn');
    return;
  }
  fotoList.push(dataUrl);
  fotoBlobs.push(blob);
  renderGaleri();
}

function renderGaleri() {
  const g = document.getElementById('galeriFoto');
  if (!g) return;
  g.innerHTML = '';

  fotoList.forEach((src, i) => {
    const d = document.createElement('div');
    d.className = 'relative';
    d.innerHTML = `
      <img onclick="bukaLightboxFoto(${i}, 'form')" src="${src}" loading="lazy" class="w-full aspect-[9/16] object-cover bg-slate-900 rounded-xl border border-slate-200 cursor-pointer hover:opacity-90 shadow-sm">
      <button type="button" onclick="hapusFoto(${i})" class="absolute -top-1.5 -right-1.5 bg-red-600 text-white w-5 h-5 rounded-full text-xs font-extrabold shadow flex items-center justify-center">×</button>
    `;
    g.appendChild(d);
  });

  const infoFoto = document.getElementById('infoFoto');
  const statusKamera = document.getElementById('statusKamera');
  if (infoFoto) infoFoto.textContent = `${fotoList.length} foto`;
  if (statusKamera) statusKamera.textContent = fotoList.length ? `${fotoList.length} foto siap dikirim.` : 'Belum ada foto.';

  const placeholder = document.getElementById('kameraPlaceholder');
  if (placeholder) {
    placeholder.classList.toggle('hidden', fotoList.length > 0);
  }
}

function hapusFoto(i) {
  fotoList.splice(i, 1);
  fotoBlobs.splice(i, 1);
  renderGaleri();
}

function bukaLightboxFoto(idx, sumber) {
  if (sumber === 'form') {
    lightboxList = fotoList.slice();
    lightboxJudul = 'Bukti Foto - Form';
  } else if (window.lastSavedUrls && window.lastSavedUrls.length && sumber === 'saved') {
    lightboxList = window.lastSavedUrls.slice();
    lightboxJudul = (window.laporanTerakhir && window.laporanTerakhir.titik) || 'Bukti Foto';
  } else if (window.laporanTerakhir && window.laporanTerakhir.fotos) {
    lightboxList = window.laporanTerakhir.fotos.map(f => {
      const raw = typeof f === 'string' ? f : f.file_path;
      return API.resolveMediaUrl ? API.resolveMediaUrl(raw) : raw;
    });
    lightboxJudul = window.laporanTerakhir.titik || 'Bukti Foto';
  } else return;

  lightboxIdx = idx;
  tampilFoto();
  document.getElementById('lightbox').classList.remove('hidden');
}

function tampilFoto() {
  if (!lightboxList.length) return;
  document.getElementById('lightboxImg').src = lightboxList[lightboxIdx];
  document.getElementById('lightboxCounter').textContent = `${lightboxIdx + 1} / ${lightboxList.length}`;
  document.getElementById('lightboxCaption').textContent = `${lightboxJudul} • Foto ${lightboxIdx + 1}`;
}

function nextFoto() {
  if (!lightboxList.length) return;
  lightboxIdx = (lightboxIdx + 1) % lightboxList.length;
  tampilFoto();
}

function prevFoto() {
  if (!lightboxList.length) return;
  lightboxIdx = (lightboxIdx - 1 + lightboxList.length) % lightboxList.length;
  tampilFoto();
}

function tutupLightbox() {
  document.getElementById('lightbox').classList.add('hidden');
}

function downloadFotoAktif() {
  if (!lightboxList.length) return;
  const a = document.createElement('a');
  a.href = lightboxList[lightboxIdx];
  a.download = `bukti-patroli-${lightboxIdx + 1}.jpg`;
  a.click();
  showToast('Foto berhasil di-download', 'ok');
}

/**
 * Converts an image URL / DataURL to PNG Blob for ClipboardItem (paste directly into WhatsApp Web on Laptop!)
 */
async function copyImageSrcToClipboard(src) {
  if (!src) throw new Error('Tidak ada gambar untuk disalin.');
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('Browser tidak mendukung salin gambar langsung ke clipboard.');
  }

  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = src;
  });

  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  c.getContext('2d').drawImage(img, 0, 0);

  const pngBlob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
}

window.setRasioFoto = setRasioFoto;
window.bukaKamera = bukaKamera;
window.hentikanKamera = hentikanKamera;
window.tutupKamera = tutupKamera;
window.gantiKamera = gantiKamera;
window.jepret = jepret;
window.pakaiFoto = pakaiFoto;
window.ulangiFoto = ulangiFoto;
window.previewGaleri = previewGaleri;
window.hapusFoto = hapusFoto;
window.bukaLightboxFoto = bukaLightboxFoto;
window.nextFoto = nextFoto;
window.prevFoto = prevFoto;
window.tutupLightbox = tutupLightbox;
window.downloadFotoAktif = downloadFotoAktif;
window.copyImageSrcToClipboard = copyImageSrcToClipboard;
window.getFotoBlobs = () => fotoBlobs;
window.getFotoUrls = () => fotoList;
window.resetFotoList = () => {
  fotoList = [];
  fotoBlobs = [];
  renderGaleri();
};
