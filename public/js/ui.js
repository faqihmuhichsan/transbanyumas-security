/**
 * UI Utilities
 * Toast alerts, confirmation modals, formatters, spinners, and password visibility toggles
 */

let confirmResolve = null;

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getToastSvg(type) {
  if (type === 'ok') {
    return '<svg class="w-4 h-4 shrink-0 text-emerald-500" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
  }
  if (type === 'err') {
    return '<svg class="w-4 h-4 shrink-0 text-red-500" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"/></svg>';
  }
  if (type === 'warn') {
    return '<svg class="w-4 h-4 shrink-0 text-amber-500" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>';
  }
  return '<svg class="w-4 h-4 shrink-0 text-blue-500" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"/></svg>';
}

function getConfirmIconSvg(icon = 'warn') {
  const s = String(icon || '').toLowerCase();
  if (s.includes('trash') || s.includes('delete') || s.includes('hapus') || icon === '🗑️') {
    return '<div class="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto"><svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg></div>';
  }
  if (s.includes('logout') || s.includes('keluar') || icon === '🚪') {
    return '<div class="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center mx-auto"><svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg></div>';
  }
  if (s.includes('ok') || s.includes('check') || icon === '✅') {
    return '<div class="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto"><svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg></div>';
  }
  return '<div class="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto"><svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"/></svg></div>';
}

function getPasswordEyeSvg(isVisible) {
  if (isVisible) {
    return '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 3l18 18M10.584 10.587a2 2 0 002.828 2.83M9.363 5.365A9.466 9.466 0 0112 5c4.478 0 8.268 2.943 9.542 7a9.958 9.958 0 01-2.043 3.362M6.228 6.228A9.956 9.956 0 002.458 12c1.274 4.057 5.064 7 9.542 7 1.65 0 3.21-.397 4.585-1.102"/></svg>';
  }
  return '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';
}

function togglePasswordField(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  if (btn) {
    btn.innerHTML = getPasswordEyeSvg(show);
    btn.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Lihat kata sandi');
    btn.setAttribute('title', show ? 'Sembunyikan kata sandi' : 'Lihat kata sandi');
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
  }
}

function resetPasswordField(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.type = 'password';
  const btn = input.parentElement?.querySelector('button[data-pw-toggle], button[onclick*="togglePasswordField"]');
  if (btn) {
    btn.innerHTML = getPasswordEyeSvg(false);
    btn.setAttribute('aria-label', 'Lihat kata sandi');
    btn.setAttribute('title', 'Lihat kata sandi');
    btn.setAttribute('aria-pressed', 'false');
  }
}

function showToast(msg, type = 'info', dur = 3200) {
  let wrap = document.getElementById('toastWrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'toastWrap';
    document.body.appendChild(wrap);
  }

  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = `
    <span class="flex items-center">${getToastSvg(type)}</span>
    <span style="flex:1">${escapeHtml(msg)}</span>
    <button type="button" onclick="this.parentElement.remove()" style="opacity:.65;font-weight:bold;cursor:pointer;padding:0 4px" aria-label="Tutup">✕</button>
  `;
  wrap.appendChild(el);

  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, dur);
}

function showConfirm(title, msg, icon = 'warn') {
  return new Promise(res => {
    confirmResolve = res;
    const modal = document.getElementById('confirmModal');
    if (!modal) {
      res(false);
      return;
    }
    const ic = document.getElementById('confirmIcon');
    const tt = document.getElementById('confirmTitle');
    const ms = document.getElementById('confirmMsg');
    if (ic) ic.innerHTML = getConfirmIconSvg(icon);
    if (tt) tt.textContent = title;
    if (ms) ms.textContent = msg;
    modal.classList.add('show');
  });
}

function tutupConfirm(ya) {
  const modal = document.getElementById('confirmModal');
  if (modal) modal.classList.remove('show');
  if (confirmResolve) {
    confirmResolve(ya);
    confirmResolve = null;
  }
}

function tutupModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}

function bukaModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
}

function parseTanggal(d) {
  if (d instanceof Date) return isNaN(d.getTime()) ? new Date() : d;
  if (d === null || d === undefined || d === '') return new Date();
  if (typeof d !== 'string') {
    const parsed = new Date(d);
    return isNaN(parsed.getTime()) ? new Date() : parsed;
  }
  // SQLite stores UTC without a timezone marker. Treat such strings as UTC.
  const s = d.trim();
  let iso = s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    iso = s + 'T00:00:00Z';
  } else if (/\d$/.test(s) && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) {
    iso = s.replace(' ', 'T') + 'Z';
  }
  const parsed = new Date(iso);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

function tanggalIndo(d = new Date()) {
  const dateObj = parseTanggal(d);
  return dateObj.toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatWaktu(d = new Date()) {
  const dateObj = parseTanggal(d);
  return dateObj.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  }) + ' WIB';
}

function formatWaktuLengkap(d = new Date()) {
  const dateObj = parseTanggal(d);
  return dateObj.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }) + ' WIB';
}

function showLoading(btn, text = 'Memproses...') {
  if (!btn) return;
  btn.dataset.originalText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<svg class="inline-block animate-spin w-4 h-4 mr-1.5 -mt-0.5" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg> ${text}`;
}

function hideLoading(btn) {
  if (!btn || !btn.dataset.originalText) return;
  btn.innerHTML = btn.dataset.originalText;
  btn.disabled = false;
}

window.escapeHtml = escapeHtml;
window.togglePasswordField = togglePasswordField;
window.resetPasswordField = resetPasswordField;
window.getPasswordEyeSvg = getPasswordEyeSvg;
window.showToast = showToast;
window.showConfirm = showConfirm;
window.tutupConfirm = tutupConfirm;
window.tutupModal = tutupModal;
window.bukaModal = bukaModal;
window.tanggalIndo = tanggalIndo;
window.formatWaktu = formatWaktu;
window.formatWaktuLengkap = formatWaktuLengkap;
window.showLoading = showLoading;
window.hideLoading = hideLoading;
