/**
 * API Client & Persistent Local Fallback Store (Clean Production Baseline v3)
 * Includes Profiles, Extensible Production Config & Privacy Policy
 * PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */

(function ensureProductionCleanStorage() {
  try {
    const PROD_VERSION = '4.0-prod-clean';
    if (localStorage.getItem('tb_app_version') !== PROD_VERSION) {
      [
        'tb_token', 'token', 'tb_refresh_token', 'tb_user', 'user',
        'tb_demo_users_v2', 'tb_demo_reports_v2',
        'tb_demo_audit_v2', 'tb_demo_koridors_v2', 'tb_demo_permissions_v2', 'tb_demo_prod_v2',
        'tb_prod_users_v3', 'tb_prod_reports_v3',
        'tb_prod_audit_v3', 'tb_prod_koridors_v3', 'tb_prod_permissions_v3', 'tb_prod_config_v3',
        'tb_last_koridor', 'tb_draft_patroli',
      ].forEach(k => localStorage.removeItem(k));
      localStorage.setItem('tb_app_version', PROD_VERSION);
    }
  } catch {}
})();

const DEFAULT_KORIDOR_LIST = [
  'Koridor I (Pasar Pon - Terminal Ajibarang)',
  'Koridor II (Terminal Notog - Terminal Baturaden Bawah)',
  'Koridor III A (Terminal Bulupitu - Terminal Kebondalem)',
  'Koridor III B (Terminal Bulupitu - Terminal Kebondalem)',
  'Koridor IV (Terminal Bulupitu - Terminal Kejawar RSUD)',
  'Kantor Pusat (Pool Bus)',
];

const DEFAULT_CHECKLIST_ITEMS = {
  koridor: ['Start Poin Koridor', 'Pompa Air', 'Pos Jaga', 'Gerbang / Pintu', 'Parkiran', 'Lampu', 'Pagar / Tembok', 'CCTV', 'Kebersihan', 'Lainnya'],
  kantor: ['Ruang Kantor / Office', 'Ruang Meeting', 'Pompa Air', 'Ruang Lainnya', 'Pos Jaga', 'Gerbang', 'Parkir', 'Listrik / Lampu', 'CCTV', 'Kebersihan', 'Lainnya'],
};

const DEFAULT_ROLE_PERMISSIONS = {
  super_admin: {
    label: 'Super Admin',
    description: 'Kontrol penuh atas akun, role, hak akses, semua laporan, audit log, & mode production.',
    dashboard_type: 'admin_panel',
    is_system: true,
    manage_users: true,
    manage_roles: true,
    view_all_reports: true,
    verify_reports: true,
    delete_reports: true,
    export_reports: true,
    view_audit_log: true,
    manage_settings: true,
    backup_database: true,
    submit_patrol: true,
  },
};

const ROLE_PRESET_TEMPLATES = {
  admin: {
    label: 'Admin / Koordinator Lapangan',
    description: 'Monitoring laporan patroli harian, tindak lanjut temuan, & daftar security.',
    dashboard_type: 'admin_panel',
    is_system: false,
    manage_users: false,
    manage_roles: false,
    view_all_reports: true,
    verify_reports: true,
    delete_reports: false,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: false,
  },
  hrd: {
    label: 'HRD / Verifikator Pengajuan',
    description: 'Verifikator laporan patroli petugas security tanpa akses kelola user.',
    dashboard_type: 'admin_panel',
    is_system: false,
    manage_users: false,
    manage_roles: false,
    view_all_reports: false,
    verify_reports: false,
    delete_reports: false,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: false,
  },
  security: {
    label: 'Petugas Security',
    description: 'Mengirim laporan patroli, foto bukti, GPS, & kelola profil security.',
    dashboard_type: 'security_dashboard',
    is_system: false,
    manage_users: false,
    manage_roles: false,
    view_all_reports: false,
    verify_reports: false,
    delete_reports: false,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: true,
  },
};

function normalizeRoleKeyClient(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_\s-]/g, '')
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function normalizeRoleTextClient(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// CSV import accepts a role code ("security") or its display name ("Petugas Security").
function resolveRoleKeyClient(value, roleMap) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (roleMap && roleMap[raw]) return raw;
  const wanted = normalizeRoleTextClient(raw);
  if (!wanted) return '';
  for (const [key, cfg] of Object.entries(roleMap || {})) {
    if (normalizeRoleTextClient(key) === wanted) return key;
    if (cfg && normalizeRoleTextClient(cfg.label) === wanted) return key;
  }
  return '';
}

function sanitizeRoleEntryClient(key, rawEntry = {}) {
  if (key === 'super_admin') return { ...DEFAULT_ROLE_PERMISSIONS.super_admin };
  const dashType = rawEntry.dashboard_type === 'admin_panel'
    ? 'admin_panel'
    : (rawEntry.dashboard_type === 'security_dashboard'
      ? 'security_dashboard'
      : (key === 'admin' ? 'admin_panel' : 'security_dashboard'));
  return {
    label: String(rawEntry.label || key).trim() || key,
    description: String(rawEntry.description || '').trim(),
    dashboard_type: dashType,
    is_system: false,
    manage_users: false,
    manage_roles: false,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    view_all_reports: Boolean(rawEntry.view_all_reports),
    verify_reports: Boolean(rawEntry.verify_reports),
    export_reports: rawEntry.export_reports !== undefined ? Boolean(rawEntry.export_reports) : true,
    delete_reports: Boolean(rawEntry.delete_reports),
    submit_patrol: rawEntry.submit_patrol !== undefined ? Boolean(rawEntry.submit_patrol) : (dashType === 'security_dashboard'),
  };
}

const DEFAULT_PROD_CONFIG = {
  environment: 'production',
  maintenance_mode: false,
  maintenance_message: 'Sistem sedang dalam pemeliharaan terjadwal oleh Tim IT PT. Banyumas Raya Transportasi.',
  company_name: 'PT. BANYUMAS RAYA TRANSPORTASI ("Trans Banyumas")',
  pool_address: 'POOL TERPADU : JALAN SULTAN AGUNG NO. 11 KEL. KARANGKLESEM, PURWOKERTO',
  pool_phone: '081353297288',
  hr_email: 'hrbanyumasraya@gmail.com',
  kota_surat: 'Purwokerto',
  wa_koordinator: '6281353297288',
  gps_mandatory: true,
  foto_mandatory: true,
  max_photos_per_report: 6,
  gps_radius_meters: 200,
  shift_pagi_mulai: '07:00',
  shift_pagi_selesai: '19:00',
  shift_malam_mulai: '19:00',
  shift_malam_selesai: '07:00',
  checklist_items: DEFAULT_CHECKLIST_ITEMS,
  session_timeout_hours: 8,
  login_max_attempts: 25,
  data_retention_days: 365,
  reset_password_default: 'Banyumas#2026',
  privacy_policy_title: 'Kebijakan Privasi & Tata Kelola Data Operasional Security Trans Banyumas',
  privacy_policy_updated: new Date().toISOString().slice(0, 10),
  privacy_policy_text: `1. PENGUMPULAN DATA: Aplikasi Patroli Security PT. Banyumas Raya Transportasi ("Trans Banyumas") mengumpulkan data identitas petugas (Nama, No. ID Karyawan, Divisi, No. HP), koordinat lokasi GPS saat pelaporan patroli, dan foto bukti kondisi lapangan.

2. TUJUAN PENGGUNAAN: Data lokasi GPS dan bukti foto hanya dipakai untuk verifikasi kehadiran patroli, keamanan pool & koridor BRT, dan tindak lanjut temuan lapangan.

3. KEAMANAN & ENKRIPSI: Seluruh kata sandi akun dilindungi hashing Bcrypt 12 rounds dan autentikasi berbasis JWT (JSON Web Token) sesuai standar production.

4. HAK AKSES & KERAHASIAAN: Data hanya diakses oleh Petugas bersangkutan, Kepala Operasional/Admin sesuai izin peran, HRD, dan Super Admin. PT. Banyumas Raya Transportasi tidak pernah membagikan data karyawan kepada pihak luar tanpa dasar hukum yang sah.

5. RETENSI ARSIP: Data laporan patroli dan foto bukti disimpan selama masa retensi yang ditentukan Super Admin guna audit operasional perusahaan.`,
};

function calcDaysClient(startStr, endStr) {
  try {
    const s = new Date(startStr);
    const e = new Date(endStr || startStr);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
    return Math.max(1, Math.round((e - s) / 86400000) + 1);
  } catch { return 1; }
}

const DemoStore = {
  KEYS: {
    USERS: 'tb_prod_users_v4',
    REPORTS: 'tb_prod_reports_v4',
    AUDIT: 'tb_prod_audit_v4',
    KORIDOR: 'tb_prod_koridors_v4',
    PERMS: 'tb_prod_permissions_v4',
    PROD: 'tb_prod_config_v4',
  },

  init() {
    if (!localStorage.getItem(this.KEYS.USERS)) {
      const seedUsers = [
        {
          id: 1,
          username: 'superadmin',
          password: 'Admin@TransBms2024',
          nama_lengkap: 'Super Administrator Trans Banyumas',
          role: 'super_admin',
          no_id_karyawan: '21560001',
          divisi: 'IT / ADMINISTRATOR',
          jabatan: 'Super Administrator',
          no_hp: '081353297288',
          koridor_default: 'Kantor Pusat',
          shift_default: 'Pagi',
          alamat: 'Jl. Sultan Agung No. 11 Karangklesem, Purwokerto',
          foto_profil: '',
          is_active: 1,
          created_at: new Date().toISOString(),
        },
      ];
      localStorage.setItem(this.KEYS.USERS, JSON.stringify(seedUsers));
    }

    if (!localStorage.getItem(this.KEYS.REPORTS)) {
      localStorage.setItem(this.KEYS.REPORTS, JSON.stringify([]));
    }

    if (!localStorage.getItem(this.KEYS.AUDIT)) {
      const seedAudit = [
        {
          id: 1,
          user_id: 1,
          username: 'superadmin',
          nama_lengkap: 'Super Administrator Trans Banyumas',
          role: 'super_admin',
          actor_username: 'superadmin',
          actor_nama: 'Super Administrator Trans Banyumas',
          actor_role: 'super_admin',
          action: 'SYSTEM_BOOT_PRODUCTION',
          target_table: 'system',
          target_id: null,
          detail: JSON.stringify({ mode: 'production', baseline: 'clean_superadmin_only' }),
          ip_address: '127.0.0.1',
          user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          created_at: new Date().toISOString(),
        },
      ];
      localStorage.setItem(this.KEYS.AUDIT, JSON.stringify(seedAudit));
    }

    if (!localStorage.getItem(this.KEYS.KORIDOR)) {
      localStorage.setItem(this.KEYS.KORIDOR, JSON.stringify(DEFAULT_KORIDOR_LIST));
    }
    if (!localStorage.getItem(this.KEYS.PERMS)) {
      localStorage.setItem(this.KEYS.PERMS, JSON.stringify(DEFAULT_ROLE_PERMISSIONS));
    }
    if (!localStorage.getItem(this.KEYS.PROD)) {
      localStorage.setItem(this.KEYS.PROD, JSON.stringify(DEFAULT_PROD_CONFIG));
    }
  },

  read(key, fallback = []) {
    this.init();
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
  },

  write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch { return false; }
  },

  getRoleMap() {
    const raw = this.read(this.KEYS.PERMS, DEFAULT_ROLE_PERMISSIONS);
    const map = { super_admin: { ...DEFAULT_ROLE_PERMISSIONS.super_admin } };
    for (const [k, v] of Object.entries(raw || {})) {
      if (k === 'super_admin' || !v || typeof v !== 'object') continue;
      const ck = normalizeRoleKeyClient(k);
      if (ck) map[ck] = sanitizeRoleEntryClient(ck, v);
    }
    return map;
  },

  getRoleConfig(roleKey) {
    if (roleKey === 'super_admin') return { key: 'super_admin', ...DEFAULT_ROLE_PERMISSIONS.super_admin };
    const map = this.getRoleMap();
    if (map[roleKey]) return { key: roleKey, ...map[roleKey] };
    return { key: roleKey || 'security', label: roleKey || 'Petugas', description: '', dashboard_type: 'security_dashboard', is_system: false };
  },

  hasPerm(userObj, permKey) {
    if (!userObj) return false;
    if (userObj.role === 'super_admin') return true;
    const cfg = this.getRoleConfig(userObj.role);
    return Boolean(cfg && cfg[permKey]);
  },

  enrichUser(userObj) {
    if (!userObj) return null;
    const { password, ...safe } = userObj;
    const cfg = this.getRoleConfig(safe.role);
    return {
      ...safe,
      role_label: cfg.label || safe.role,
      dashboard_type: cfg.dashboard_type || 'security_dashboard',
      permissions: {
        manage_users: Boolean(cfg.manage_users),
        manage_roles: Boolean(cfg.manage_roles),
        view_all_reports: Boolean(cfg.view_all_reports),
        verify_reports: Boolean(cfg.verify_reports),
        delete_reports: Boolean(cfg.delete_reports),
        export_reports: Boolean(cfg.export_reports),
        view_audit_log: Boolean(cfg.view_audit_log),
        manage_settings: Boolean(cfg.manage_settings),
        backup_database: Boolean(cfg.backup_database),
        submit_patrol: Boolean(cfg.submit_patrol),
      },
    };
  },

  listRolesWithCounts() {
    const map = this.getRoleMap();
    const users = this.read(this.KEYS.USERS, []);
    const counts = {};
    users.forEach(u => { counts[u.role] = (counts[u.role] || 0) + 1; });
    return Object.entries(map).map(([key, cfg]) => ({ key, ...cfg, user_count: counts[key] || 0 }));
  },

  addAudit(user, action, detail = {}, targetTable = null, targetId = null) {
    const logs = this.read(this.KEYS.AUDIT, []);
    const nextId = logs.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
    logs.unshift({
      id: nextId,
      user_id: user?.id || null,
      username: user?.username || 'system',
      nama_lengkap: user?.nama_lengkap || user?.username || '-',
      role: user?.role || '-',
      actor_username: user?.username || 'system',
      actor_nama: user?.nama_lengkap || user?.username || '-',
      actor_role: user?.role || '-',
      action,
      target_table: targetTable || null,
      target_id: targetId || null,
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail),
      ip_address: '127.0.0.1',
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      created_at: new Date().toISOString(),
    });
    this.write(this.KEYS.AUDIT, logs.slice(0, 500));
  },

  async handleUpload(formData) {
    const files = formData instanceof FormData ? formData.getAll('photos') : [];
    const results = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const dataUrl = await new Promise((resolve) => {
        if (typeof f === 'string') return resolve(f);
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = new Image();
          img.onload = () => {
            const maxW = 640;
            let w = img.width;
            let h = img.height;
            if (w > maxW) { h = Math.round((h * maxW) / w); w = maxW; }
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            c.getContext('2d').drawImage(img, 0, 0, w, h);
            resolve(c.toDataURL('image/jpeg', 0.65));
          };
          img.onerror = () => resolve(ev.target.result);
          img.src = ev.target.result;
        };
        reader.onerror = () => resolve('assets/img/logo-transbanyumas.png');
        reader.readAsDataURL(f);
      });
      results.push({ file_path: dataUrl, original_name: f.name || `patroli_${Date.now()}_${i}.jpg`, file_size: f.size || 0 });
    }
    return { success: true, data: results };
  },

  handleRequest(endpoint, options = {}, currentUser = null) {
    this.init();
    const [pathOnly, queryStr] = endpoint.split('?');
    const params = new URLSearchParams(queryStr || '');
    const method = (options.method || 'GET').toUpperCase();
    let body = {};
    if (options.body && typeof options.body === 'string') {
      try { body = JSON.parse(options.body); } catch { body = {}; }
    }

    // Public policy accessible even before login
    if (pathOnly.endsWith('/api/settings/public-policy')) {
      const cfg = { ...DEFAULT_PROD_CONFIG, ...this.read(this.KEYS.PROD, DEFAULT_PROD_CONFIG) };
      cfg.koridors = this.read(this.KEYS.KORIDOR, DEFAULT_KORIDOR_LIST);
      return { success: true, data: cfg };
    }

    const user = currentUser || API.getUser();
    if (!user) throw new Error('Sesi tidak ditemukan. Silakan login kembali.');

    if (pathOnly.endsWith('/api/auth/me')) {
      const users = this.read(this.KEYS.USERS, []);
      const uName = String(user.username || '').toLowerCase();
      const fresh = uName
        ? users.find(u => String(u.username || '').toLowerCase() === uName)
        : users.find(u => u.id === user.id);
      if (!fresh) {
        return { success: true, data: this.enrichUser(user) };
      }
      return { success: true, data: this.enrichUser(fresh) };
    }

    if (pathOnly.endsWith('/api/auth/permissions')) {
      const enriched = this.enrichUser(user);
      return {
        success: true,
        data: {
          role: enriched.role,
          role_label: enriched.role_label,
          dashboard_type: enriched.dashboard_type,
          permissions: enriched.permissions,
        },
      };
    }

    if (pathOnly.endsWith('/api/auth/profile') && method === 'PUT') {
      const users = this.read(this.KEYS.USERS, []);
      const uName = String(user.username || '').toLowerCase();
      let idx = uName ? users.findIndex(u => String(u.username || '').toLowerCase() === uName) : users.findIndex(u => u.id === user.id);
      if (idx === -1) throw new Error('User tidak ditemukan.');
      users[idx] = {
        ...users[idx],
        nama_lengkap: body.nama_lengkap || users[idx].nama_lengkap,
        no_id_karyawan: (body.no_id_karyawan !== undefined && String(body.no_id_karyawan).trim() !== '') ? String(body.no_id_karyawan).trim() : users[idx].no_id_karyawan,
        divisi: body.divisi || users[idx].divisi,
        jabatan: body.jabatan || users[idx].jabatan,
        no_hp: body.no_hp !== undefined ? body.no_hp : users[idx].no_hp,
        koridor_default: body.koridor_default !== undefined ? body.koridor_default : users[idx].koridor_default,
        shift_default: body.shift_default || users[idx].shift_default,
        alamat: body.alamat !== undefined ? body.alamat : users[idx].alamat,
        foto_profil: body.foto_profil !== undefined ? body.foto_profil : users[idx].foto_profil,
      };
      this.write(this.KEYS.USERS, users);
      const safeUser = this.enrichUser(users[idx]);
      API.setUser(safeUser);
      this.addAudit(safeUser, 'UPDATE_PROFILE', { no_id_karyawan: safeUser.no_id_karyawan, koridor_default: safeUser.koridor_default }, 'users', safeUser.id);
      return { success: true, message: 'Profil berhasil diperbarui!', data: safeUser };
    }

    if (pathOnly.endsWith('/api/auth/change-password') && method === 'PUT') {
      const users = this.read(this.KEYS.USERS, []);
      const uName = String(user.username || '').toLowerCase();
      const idx = uName ? users.findIndex(u => String(u.username || '').toLowerCase() === uName) : users.findIndex(u => u.id === user.id);
      if (idx === -1) throw new Error('User tidak ditemukan.');
      const oldPass = body.password_lama || body.oldPassword;
      const newPass = body.password_baru || body.newPassword;
      if (users[idx].password && oldPass !== users[idx].password) throw new Error('Password lama tidak cocok.');
      if (!newPass || newPass.length < 6) throw new Error('Password baru minimal 6 karakter.');
      users[idx].password = newPass;
      users[idx].must_change_password = 0;
      this.write(this.KEYS.USERS, users);
      this.addAudit(user, 'CHANGE_PASSWORD', { username: user.username });
      return { success: true, message: 'Password berhasil diubah.', data: { must_change_password: false } };
    }

    if (pathOnly.endsWith('/api/upload') && method === 'POST') {
      return this.handleUpload(options.body);
    }

    // Settings: Koridor
    if (pathOnly.startsWith('/api/settings/koridor')) {
      if (method === 'GET') return { success: true, data: this.read(this.KEYS.KORIDOR, DEFAULT_KORIDOR_LIST) };
      if (user.role !== 'super_admin') throw new Error('Akses ditolak. Khusus Super Admin.');
      const list = this.read(this.KEYS.KORIDOR, DEFAULT_KORIDOR_LIST);
      if (method === 'POST') {
        if (body.nama && !list.includes(body.nama)) list.push(body.nama);
        this.write(this.KEYS.KORIDOR, list);
        return { success: true, message: 'Koridor ditambahkan.', data: list };
      }
      if (method === 'DELETE') {
        const target = decodeURIComponent(pathOnly.split('/').pop() || '');
        const next = list.filter(k => k !== target);
        this.write(this.KEYS.KORIDOR, next);
        return { success: true, message: 'Koridor dihapus.', data: next };
      }
    }

    // Settings: Dynamic Role CRUD
    if (pathOnly.startsWith('/api/settings/roles')) {
      const isAdminPanel = user.role === 'super_admin' || this.getRoleConfig(user.role).dashboard_type === 'admin_panel';
      if (pathOnly === '/api/settings/roles' && method === 'GET') {
        if (!isAdminPanel) throw new Error('Akses ditolak.');
        return { success: true, data: this.listRolesWithCounts(), presets: ROLE_PRESET_TEMPLATES };
      }
      if (user.role !== 'super_admin') throw new Error('Akses ditolak. Khusus Super Admin.');
      const currMap = this.getRoleMap();
      if (pathOnly.endsWith('/preset') && method === 'POST') {
        const added = [];
        for (const [k, tpl] of Object.entries(ROLE_PRESET_TEMPLATES)) {
          if (!currMap[k]) {
            currMap[k] = sanitizeRoleEntryClient(k, tpl);
            added.push(tpl.label);
          }
        }
        this.write(this.KEYS.PERMS, currMap);
        return { success: true, message: added.length ? `Template role ditambahkan: ${added.join(', ')}.` : 'Semua role standar sudah tersedia.', data: this.listRolesWithCounts() };
      }
      if (pathOnly.endsWith('/reset') && method === 'POST') {
        const users = this.read(this.KEYS.USERS, []);
        const nonSuper = users.filter(u => u.role !== 'super_admin').length;
        if (nonSuper > 0) throw new Error(`Masih terdapat ${nonSuper} akun selain Super Admin. Hapus akun tersebut terlebih dahulu.`);
        this.write(this.KEYS.PERMS, { super_admin: { ...DEFAULT_ROLE_PERMISSIONS.super_admin } });
        return { success: true, message: 'Struktur role direset ke kondisi awal Production (hanya Super Admin).', data: this.listRolesWithCounts() };
      }
      if (pathOnly === '/api/settings/roles' && method === 'POST') {
        const label = String(body.label || '').trim();
        const key = normalizeRoleKeyClient(body.key || label);
        if (!label || label.length < 2) throw new Error('Nama role minimal 2 karakter.');
        if (!key || key.length < 2 || !/^[a-z][a-z0-9_]*$/.test(key)) throw new Error('Kode role tidak valid.');
        if (key === 'super_admin') throw new Error('Kode role super_admin adalah role sistem.');
        if (currMap[key]) throw new Error(`Role "${key}" sudah ada.`);
        const entry = sanitizeRoleEntryClient(key, { ...body, ...(body.permissions || {}) });
        currMap[key] = entry;
        this.write(this.KEYS.PERMS, currMap);
        this.addAudit(user, 'CREATE_ROLE', { key, label: entry.label });
        return { success: true, message: `Role "${entry.label}" berhasil dibuat.`, data: { key, ...entry, user_count: 0 }, roles: this.listRolesWithCounts() };
      }
      const roleKeyMatch = pathOnly.match(/\/api\/settings\/roles\/([^/]+)$/);
      const targetKey = roleKeyMatch ? normalizeRoleKeyClient(decodeURIComponent(roleKeyMatch[1])) : '';
      if (targetKey && method === 'PUT') {
        if (targetKey === 'super_admin') throw new Error('Role Super Admin terkunci penuh.');
        if (!currMap[targetKey]) throw new Error('Role tidak ditemukan.');
        currMap[targetKey] = sanitizeRoleEntryClient(targetKey, { ...currMap[targetKey], ...body, ...(body.permissions || {}) });
        this.write(this.KEYS.PERMS, currMap);
        this.addAudit(user, 'UPDATE_ROLE', { key: targetKey });
        return { success: true, message: `Role "${currMap[targetKey].label}" diperbarui.`, data: { key: targetKey, ...currMap[targetKey] }, roles: this.listRolesWithCounts() };
      }
      if (targetKey && method === 'DELETE') {
        if (targetKey === 'super_admin') throw new Error('Role Super Admin tidak dapat dihapus.');
        if (!currMap[targetKey]) throw new Error('Role tidak ditemukan.');
        const usedBy = this.read(this.KEYS.USERS, []).filter(u => u.role === targetKey).length;
        if (usedBy > 0) throw new Error(`Role "${currMap[targetKey].label}" masih dipakai ${usedBy} user.`);
        const lbl = currMap[targetKey].label;
        delete currMap[targetKey];
        this.write(this.KEYS.PERMS, currMap);
        this.addAudit(user, 'DELETE_ROLE', { key: targetKey });
        return { success: true, message: `Role "${lbl}" berhasil dihapus.`, roles: this.listRolesWithCounts() };
      }
    }

    // Settings: Role Permissions
    if (pathOnly.startsWith('/api/settings/permissions')) {
      if (method === 'GET') return { success: true, data: this.getRoleMap() };
      if (method === 'PUT') {
        if (user.role !== 'super_admin') throw new Error('Akses ditolak. Khusus Super Admin.');
        const curr = this.getRoleMap();
        const incoming = body.permissions || body;
        const updated = { super_admin: { ...DEFAULT_ROLE_PERMISSIONS.super_admin } };
        for (const [k, existingCfg] of Object.entries(curr)) {
          if (k === 'super_admin') continue;
          updated[k] = sanitizeRoleEntryClient(k, { ...existingCfg, ...(incoming[k] || {}) });
        }
        this.write(this.KEYS.PERMS, updated);
        this.addAudit(user, 'UPDATE_ROLE_PERMISSIONS', { roles: Object.keys(updated) });
        return { success: true, message: 'Matriks hak akses role disimpan.', data: updated, roles: this.listRolesWithCounts() };
      }
    }

    // Settings: Production Config & Privacy Policy
    if (pathOnly.startsWith('/api/settings/production')) {
      if (user.role !== 'super_admin') throw new Error('Akses ditolak. Pengaturan Production & Privasi khusus Super Admin.');
      const curr = this.read(this.KEYS.PROD, DEFAULT_PROD_CONFIG);
      if (method === 'GET') return { success: true, data: { ...DEFAULT_PROD_CONFIG, ...curr, node_env: 'production' } };
      if (method === 'PUT') {
        const updated = {
          ...DEFAULT_PROD_CONFIG,
          ...curr,
          ...body,
          privacy_policy_updated: new Date().toISOString().slice(0, 10),
        };
        this.write(this.KEYS.PROD, updated);
        this.addAudit(user, 'UPDATE_PRODUCTION_CONFIG', { maintenance_mode: updated.maintenance_mode });
        return { success: true, message: 'Pengaturan Production & Kebijakan Privasi berhasil disimpan!', data: updated };
      }
    }

    if (pathOnly.endsWith('/api/settings/reset-production') && method === 'POST') {
      if (user.role !== 'super_admin') throw new Error('Akses ditolak. Khusus Super Admin.');
      const users = this.read(this.KEYS.USERS, []).filter(u => u.role === 'super_admin');
      this.write(this.KEYS.USERS, users);
      this.write(this.KEYS.REPORTS, []);
      this.write(this.KEYS.AUDIT, []);
      this.write(this.KEYS.PERMS, { super_admin: { ...DEFAULT_ROLE_PERMISSIONS.super_admin } });
      this.addAudit(user, 'RESET_PRODUCTION_DATA', { initiated_by: user.username, reset_roles: true }, 'system', null);
      return { success: true, message: 'Data & struktur role direset ke Mode Production bersih (hanya menyisakan akun & role Super Admin).', roles: this.listRolesWithCounts() };
    }

    if (pathOnly.endsWith('/api/settings/system')) {
      if (user.role !== 'super_admin') throw new Error('Akses ditolak. Khusus Super Admin.');
      const users = this.read(this.KEYS.USERS, []);
      const reports = this.read(this.KEYS.REPORTS, []);
      const audits = this.read(this.KEYS.AUDIT, []);
      return {
        success: true,
        data: {
          version: '4.2.0-prod',
          node_env: 'production',
          database: 'LocalStorage Production Sync',
          dbSize: `${Math.round((JSON.stringify(reports).length + JSON.stringify(audits).length) / 1024)} KB`,
          totalUsers: users.length,
          totalLaporan: reports.length,
              totalAudit: audits.length,
        },
      };
    }

    // Audit Log (Super Admin ONLY)
    if (pathOnly.startsWith('/api/audit-log')) {
      if (user.role !== 'super_admin') throw new Error('Akses ditolak. Audit Log khusus Super Admin.');
      let logs = this.read(this.KEYS.AUDIT, []);
      const uFilter = (params.get('user') || '').toLowerCase();
      const aFilter = (params.get('aksi') || params.get('action') || '').toLowerCase();
      const tglDari = params.get('tanggal_mulai') || params.get('tanggalDari') || '';
      const tglSampai = params.get('tanggal_selesai') || params.get('tanggalSampai') || '';
      if (uFilter) logs = logs.filter(l => (l.username || '').toLowerCase().includes(uFilter) || (l.nama_lengkap || '').toLowerCase().includes(uFilter) || String(l.user_id) === uFilter);
      if (aFilter) logs = logs.filter(l => (l.action || '').toLowerCase().includes(aFilter));
      if (tglDari) logs = logs.filter(l => (l.created_at || '').slice(0, 10) >= tglDari);
      if (tglSampai) logs = logs.filter(l => (l.created_at || '').slice(0, 10) <= tglSampai);
      return { success: true, data: logs, total: logs.length, totalPages: 1 };
    }

    // Users Management
    if (pathOnly.startsWith('/api/users')) {
      let users = this.read(this.KEYS.USERS, []);
      const roleMap = this.getRoleMap();
      const userDash = this.getRoleConfig(user.role).dashboard_type;
      if (method === 'GET') {
        if (user.role !== 'super_admin' && userDash !== 'admin_panel') throw new Error('Akses ditolak.');
        let list = user.role === 'super_admin'
          ? users
          : users.filter(u => this.getRoleConfig(u.role).dashboard_type !== 'admin_panel');
        const roleFilter = params.get('role');
        const search = (params.get('search') || '').toLowerCase();
        if (roleFilter) list = list.filter(u => u.role === roleFilter);
        if (search) list = list.filter(u => u.username.toLowerCase().includes(search) || u.nama_lengkap.toLowerCase().includes(search));
        return { success: true, data: list.map(({ password, ...r }) => r), total: list.length, totalPages: 1 };
      }

      const idMatch = pathOnly.match(/\/api\/users\/(\d+)/);
      const targetId = idMatch ? parseInt(idMatch[1], 10) : null;

      // Reset sandi: Super Admin & role Panel Admin (Admin tidak boleh reset akun Super Admin).
      if (pathOnly.endsWith('/reset-password') && method === 'PUT' && targetId) {
        const idx = users.findIndex(u => u.id === targetId);
        if (idx === -1) throw new Error('User tidak ditemukan.');
        if (user.role !== 'super_admin' && (userDash !== 'admin_panel' || users[idx].role === 'super_admin')) {
          throw new Error('Hanya Super Admin yang dapat mereset sandi akun Super Admin.');
        }
        const useDefault = body.use_default_password === true || (!body.password && !body.password_baru);
        const cfg = { ...DEFAULT_PROD_CONFIG, ...this.read(this.KEYS.PROD, DEFAULT_PROD_CONFIG) };
        const newPass = String(useDefault ? (cfg.reset_password_default || 'Banyumas#2026') : (body.password_baru || body.password || '')).trim();
        if (!newPass || newPass.length < 6) throw new Error('Password baru minimal 6 karakter.');
        users[idx].password = newPass;
        users[idx].must_change_password = 1;
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'RESET_PASSWORD', { username: users[idx].username, use_default_password: useDefault, must_change_password: true });
        return {
          success: true,
          message: 'Sandi sementara berhasil direset. Petugas wajib menggantinya setelah login.',
          data: { temporary_password: newPass, must_change_password: true },
        };
      }

      if (user.role !== 'super_admin') throw new Error('Akses ditolak. Hanya Super Admin yang berhak mengelola user/role.');

      if (pathOnly.endsWith('/import') && method === 'POST') {
        const rows = Array.isArray(body.users) ? body.users : [];
        if (!rows.length) throw new Error('Tidak ada baris yang diimpor.');
        if (rows.length > 500) throw new Error('Maksimal 500 baris per import.');
        const cfg = { ...DEFAULT_PROD_CONFIG, ...this.read(this.KEYS.PROD, DEFAULT_PROD_CONFIG) };
        const defaultPass = String(cfg.reset_password_default || 'Banyumas#2026').trim();
        const created = [];
        const skipped = [];
        const seen = new Set();
        rows.forEach((raw, index) => {
          const r = raw && typeof raw === 'object' ? raw : {};
          const username = String(r.username || '').trim();
          const nama = String(r.nama_lengkap || r.nama || '').trim();
          const roleInput = String(r.role || r.kode_role || '').trim();
          const role = resolveRoleKeyClient(roleInput, roleMap);
          const pass = String(r.password || '').trim();
          const line = Number(r.line) || index + 2;
          const skip = (reason) => skipped.push({ line, username, nama_lengkap: nama, role, reason });
          if (!username) return skip('Username wajib diisi.');
          if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) return skip('Username 3-50 karakter, hanya huruf/angka/underscore.');
          if (!nama || nama.length < 2) return skip('Nama lengkap wajib diisi (min. 2 karakter).');
          if (!roleInput) return skip('Role wajib diisi.');
          if (!role) return skip(`Role "${roleInput}" tidak dikenali (pakai kode atau nama role).`);
          if (pass && pass.length < 6) return skip('Password minimal 6 karakter.');
          const key = username.toLowerCase();
          if (seen.has(key)) return skip('Username duplikat di dalam file.');
          seen.add(key);
          if (users.some(u => String(u.username || '').toLowerCase() === key)) return skip('Username sudah digunakan.');
          const nextId = users.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
          const rCfg = roleMap[role];
          const newUser = {
            id: nextId,
            username,
            password: pass || defaultPass,
            must_change_password: pass ? 0 : 1,
            nama_lengkap: nama,
            role,
            no_id_karyawan: (r.no_id_karyawan || `2156${String(nextId).padStart(4, '0')}`).trim(),
            divisi: r.divisi || (rCfg.dashboard_type === 'admin_panel' ? 'OPERASIONAL' : 'SECURITY'),
            jabatan: r.jabatan || rCfg.label || 'Petugas Security',
            no_hp: (r.no_hp || r.noHp || '').trim() || null,
            koridor_default: r.koridor_default || r.koridor || null,
            shift_default: r.shift_default || r.shift || 'Pagi',
            is_active: 1,
            created_at: new Date().toISOString(),
          };
          users.push(newUser);
          created.push({ id: newUser.id, username, nama_lengkap: nama, role, must_change_password: !pass });
        });
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'IMPORT_USERS', { total: rows.length, created: created.length, skipped: skipped.length });
        return {
          success: created.length > 0,
          message: created.length
            ? `${created.length} akun berhasil dibuat${skipped.length ? `, ${skipped.length} baris dilewati` : ''}.`
            : 'Tidak ada akun yang dibuat. Periksa alasan pada setiap baris.',
          data: { total: rows.length, created_count: created.length, skipped_count: skipped.length, created, skipped, temporary_password: defaultPass },
        };
      }

      if (method === 'POST') {
        if (!body.username || !body.password || !(body.nama_lengkap || body.nama) || !body.role) throw new Error('Username, nama, role, dan password wajib diisi.');
        if (!roleMap[body.role]) throw new Error(`Role "${body.role}" belum terdaftar.`);
        if (users.some(u => u.username.toLowerCase() === body.username.toLowerCase().trim())) throw new Error('Username sudah digunakan.');
        const nextId = users.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
        const rCfg = roleMap[body.role];
        const newUser = {
          id: nextId,
          username: body.username.trim(),
          password: body.password,
          nama_lengkap: (body.nama_lengkap || body.nama).trim(),
          role: body.role,
          no_id_karyawan: (body.no_id_karyawan || `2156${String(nextId).padStart(4, '0')}`).trim(),
          divisi: body.divisi || (rCfg.dashboard_type === 'admin_panel' ? 'OPERASIONAL' : 'SECURITY'),
          jabatan: body.jabatan || rCfg.label || 'Petugas Security',
          no_hp: (body.no_hp || body.noHp || '').trim() || null,
          koridor_default: body.koridor_default || body.koridor || null,
          shift_default: body.shift_default || 'Pagi',
          is_active: 1,
          created_at: new Date().toISOString(),
        };
        users.push(newUser);
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'CREATE_USER', { username: newUser.username, role: newUser.role });
        const { password, ...safeUser } = newUser;
        return { success: true, message: 'User berhasil dibuat.', data: safeUser };
      }

      if (pathOnly.endsWith('/toggle-active') && method === 'PUT' && targetId) {
        if (targetId === user.id) throw new Error('Tidak dapat menonaktifkan akun sendiri.');
        const idx = users.findIndex(u => u.id === targetId);
        if (idx === -1) throw new Error('User tidak ditemukan.');
        if (users[idx].role === 'super_admin' && users[idx].is_active === 1 && users.filter(x => x.role === 'super_admin' && x.is_active === 1).length <= 1) {
          throw new Error('Tidak dapat menonaktifkan Super Admin terakhir.');
        }
        users[idx].is_active = users[idx].is_active ? 0 : 1;
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, users[idx].is_active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER', { username: users[idx].username });
        return { success: true, message: users[idx].is_active ? 'User diaktifkan.' : 'User dinonaktifkan.', data: users[idx] };
      }

      if (method === 'PUT' && targetId) {
        const idx = users.findIndex(u => u.id === targetId);
        if (idx === -1) throw new Error('User tidak ditemukan.');
        if (body.role && !roleMap[body.role]) throw new Error(`Role "${body.role}" tidak ditemukan.`);
        if (users[idx].role === 'super_admin' && body.role && body.role !== 'super_admin' && users.filter(x => x.role === 'super_admin' && x.is_active === 1).length <= 1) {
          throw new Error('Tidak dapat menurunkan role Super Admin terakhir.');
        }
        users[idx] = {
          ...users[idx],
          nama_lengkap: (body.nama_lengkap || body.nama || users[idx].nama_lengkap).trim(),
          role: body.role || users[idx].role,
          no_id_karyawan: body.no_id_karyawan ?? users[idx].no_id_karyawan,
          divisi: body.divisi || users[idx].divisi,
          jabatan: body.jabatan || users[idx].jabatan,
          no_hp: (body.no_hp ?? body.noHp ?? users[idx].no_hp) || null,
          koridor_default: (body.koridor_default ?? body.koridor ?? users[idx].koridor_default) || null,
          shift_default: body.shift_default || users[idx].shift_default,
          updated_at: new Date().toISOString(),
        };
        if (body.password && String(body.password).length >= 6) {
          users[idx].password = String(body.password);
        }
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'UPDATE_USER', { username: users[idx].username, role: users[idx].role });
        const { password, ...safeUser } = users[idx];
        return { success: true, message: 'User berhasil diperbarui.', data: safeUser };
      }

      if (method === 'DELETE' && targetId) {
        if (targetId === user.id) throw new Error('Tidak dapat menghapus akun sendiri.');
        const targetUser = users.find(u => u.id === targetId);
        if (!targetUser) throw new Error('User tidak ditemukan.');
        if (targetUser.role === 'super_admin' && users.filter(x => x.role === 'super_admin' && x.is_active === 1).length <= 1) {
          throw new Error('Tidak dapat menghapus satu-satunya Super Admin aktif.');
        }
        users = users.filter(u => u.id !== targetId);
        this.write(this.KEYS.USERS, users);
        this.addAudit(user, 'DELETE_USER', { username: targetUser.username, role: targetUser.role });
        return { success: true, message: `User "${targetUser.username}" berhasil dihapus permanen.` };
      }
    }

    // Absensi (check-in / check-out shift GPS) - offline demo store
    if (pathOnly.startsWith('/api/absensi')) {
      const KEY = 'tb_prod_absensi_v4';
      const todayWib = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
      let rows = this.read(KEY, []);
      const idMatch = pathOnly.match(/\/api\/absensi\/(\d+)/);
      const targetId = idMatch ? parseInt(idMatch[1], 10) : null;
      const fmtWib = (iso) => {
        const d = new Date(iso);
        return d.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' }) + ' • ' +
          d.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }) + ' WIB';
      };
      if (pathOnly.endsWith('/api/absensi/today') && method === 'GET') {
        const found = rows.filter(r => r.user_id === user.id && r.tanggal === todayWib).sort((a, b) => b.id - a.id)[0] || null;
        return { success: true, data: found, tanggal: todayWib };
      }
      if (pathOnly.endsWith('/api/absensi/stats/today')) {
        const t = rows.filter(r => r.tanggal === todayWib);
        return { success: true, data: { tanggal: todayWib, hadir: t.length, selesai: t.filter(r => r.check_out_at).length, aktif: t.filter(r => !r.check_out_at).length } };
      }
      if (pathOnly.endsWith('/check-in') && method === 'POST') {
        const existing = rows.find(r => r.user_id === user.id && r.tanggal === todayWib);
        if (existing) throw new Error(existing.check_out_at ? 'Absensi hari ini sudah selesai.' : 'Anda sudah check-in hari ini.');
        const nextId = rows.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
        const rec = {
          id: nextId, user_id: user.id, petugas_nama: user.nama_lengkap || user.username,
          petugas_username: user.username, nama_lengkap: user.nama_lengkap || user.username, username: user.username,
          tanggal: todayWib, shift: body.shift || 'Pagi', koridor: body.koridor || user.koridor_default || null,
          check_in_at: new Date().toISOString(), check_in_lat: body.gps_lat || null, check_in_lng: body.gps_lng || null,
          check_in_akurasi: body.gps_akurasi || null, catatan: body.catatan || null, check_out_at: null,
        };
        rows.unshift(rec);
        this.write(KEY, rows);
        this.addAudit(user, 'CHECK_IN_ABSENSI', { shift: rec.shift, koridor: rec.koridor });
        return { success: true, message: 'Check-in berhasil disimpan.', data: rec };
      }
      if (pathOnly.endsWith('/check-out') && method === 'PUT' && targetId) {
        const idx = rows.findIndex(r => r.id === targetId);
        if (idx === -1) throw new Error('Data absensi tidak ditemukan.');
        if (rows[idx].check_out_at) throw new Error('Absensi ini sudah check-out.');
        rows[idx] = {
          ...rows[idx], check_out_at: new Date().toISOString(),
          check_out_lat: body.gps_lat || null, check_out_lng: body.gps_lng || null,
          check_out_akurasi: body.gps_akurasi || null, check_out_catatan: body.catatan || null,
        };
        this.write(KEY, rows);
        this.addAudit(user, 'CHECK_OUT_ABSENSI', { id: targetId });
        return { success: true, message: 'Check-out berhasil disimpan.', data: rows[idx] };
      }
      if (pathOnly === '/api/absensi' && method === 'GET') {
        if (!this.hasPerm(user, 'view_all_reports')) throw new Error('Akses ditolak.');
        let list = rows.slice();
        const dari = params.get('tanggal_mulai');
        const sampai = params.get('tanggal_selesai');
        const uid = params.get('user_id');
        const search = (params.get('search') || '').toLowerCase();
        if (dari) list = list.filter(r => r.tanggal >= dari);
        if (sampai) list = list.filter(r => r.tanggal <= sampai);
        if (uid) list = list.filter(r => String(r.user_id) === String(uid));
        if (search) list = list.filter(r => ((r.nama_lengkap || '') + ' ' + (r.username || '') + ' ' + (r.koridor || '')).toLowerCase().includes(search));
        list.sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || '') || (b.id - a.id));
        return { success: true, data: list, total: list.length, totalPages: 1, tanggal_hari_ini: todayWib };
      }
      return { success: true, message: 'Berhasil' };
    }

    // Laporan stats trend (analitik 6 bulan)
    if (pathOnly.endsWith('/api/laporan/stats/trend')) {
      const reports = this.read(this.KEYS.REPORTS, []);
      const n = Math.min(24, Math.max(2, parseInt(params.get('months') || '6', 10) || 6));
      const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
      const names = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const keys = [];
      for (let i = n - 1; i >= 0; i--) {
        const d = new Date(Date.UTC(nowWib.getUTCFullYear(), nowWib.getUTCMonth() - i, 1));
        keys.push(d.toISOString().slice(0, 7));
      }
      const fromYm = keys[0];
      const monthly = keys.map(ym => {
        const list = reports.filter(r => (r.waktu_patroli || r.created_at || '').slice(0, 7) === ym);
        const [y, m] = ym.split('-').map(Number);
        return {
          bulan: ym, label: `${names[m - 1]} ${String(y).slice(-2)}`,
          total: list.length, aman: list.filter(r => r.status === 'aman').length, temuan: list.filter(r => r.status === 'temuan').length,
        };
      });
      const period = reports.filter(r => (r.waktu_patroli || r.created_at || '').slice(0, 7) >= fromYm);
      const korMap = {};
      period.forEach(r => {
        const k = r.koridor || 'Lainnya';
        if (!korMap[k]) korMap[k] = { koridor: k, total: 0, aman: 0, temuan: 0 };
        korMap[k].total++; if (r.status === 'aman') korMap[k].aman++; else korMap[k].temuan++;
      });
      const findings = reports.filter(r => r.status === 'temuan');
      const tl = { belum: 0, proses: 0, selesai: 0 };
      findings.forEach(r => { const s = r.tindak_lanjut_status || 'belum'; tl[s in tl ? s : 'belum']++; });
      const priMap = {};
      findings.forEach(r => { const p = r.prioritas || 'Sedang'; priMap[p] = (priMap[p] || 0) + 1; });
      return {
        success: true,
        data: {
          months: monthly,
          byKoridor: Object.values(korMap).sort((a, b) => b.total - a.total),
          tindakLanjut: tl,
          byPrioritas: Object.entries(priMap).map(([prioritas, total]) => ({ prioritas, total })).sort((a, b) => b.total - a.total),
          openFindings: findings.filter(r => (r.tindak_lanjut_status || 'belum') !== 'selesai').length,
        },
      };
    }

    // Laporan stats today
    if (pathOnly.endsWith('/api/laporan/stats/today')) {
      const reports = this.read(this.KEYS.REPORTS, []);
      const users = this.read(this.KEYS.USERS, []);
      const today = new Date().toISOString().slice(0, 10);
      const korFilter = params.get('koridor');
      const todayReports = reports.filter(r => (r.waktu_patroli || r.created_at || '').slice(0, 10) === today && (!korFilter || r.koridor === korFilter));
      const aman = todayReports.filter(r => r.status === 'aman').length;
      const temuan = todayReports.filter(r => r.status === 'temuan').length;
      const securityAktif = users.filter(u => u.is_active !== 0 && this.getRoleConfig(u.role).dashboard_type !== 'admin_panel').length;
      return {
        success: true,
        data: (() => {
          const belumTL = reports.filter(r => r.status === 'temuan' && (r.tindak_lanjut_status || 'belum') !== 'selesai').length;
          return { totalLaporan: todayReports.length, total_hari_ini: todayReports.length, total: todayReports.length, aman, temuan, temuanBelumTL: belumTL, temuan_belum_tl: belumTL, securityAktif, aktif: securityAktif };
        })(),
      };
    }

    // Laporan stats monthly
    if (pathOnly.endsWith('/api/laporan/stats/monthly')) {
      const reports = this.read(this.KEYS.REPORTS, []);
      const bulanParam = params.get('bulan') || '';
      const tahunParam = params.get('tahun') || '';
      let ym = new Date().toISOString().slice(0, 7);
      if (bulanParam.includes('-')) ym = bulanParam;
      else if (bulanParam && tahunParam) ym = `${tahunParam}-${String(bulanParam).padStart(2, '0')}`;

      const monthReports = reports.filter(r => (r.waktu_patroli || r.created_at || '').startsWith(ym));
      const aman = monthReports.filter(r => r.status === 'aman').length;
      const temuan = monthReports.filter(r => r.status === 'temuan').length;

      const korMap = {};
      const userMap = {};
      monthReports.forEach(r => {
        const k = r.koridor || 'Lainnya';
        if (!korMap[k]) korMap[k] = { koridor: k, total: 0, aman: 0, temuan: 0 };
        korMap[k].total++;
        if (r.status === 'aman') korMap[k].aman++; else korMap[k].temuan++;

        const p = r.nama_lengkap || r.petugas_nama || r.username || 'Petugas';
        if (!userMap[p]) userMap[p] = { nama_lengkap: p, username: r.username || '-', total: 0, aman: 0, temuan: 0 };
        userMap[p].total++;
        if (r.status === 'aman') userMap[p].aman++; else userMap[p].temuan++;
      });

      const byKoridor = Object.values(korMap);
      const byUser = Object.values(userMap).sort((a, b) => b.total - a.total);
      return { success: true, data: { total: monthReports.length, aman, temuan, byKoridor, perKoridor: byKoridor, byUser, perPetugas: byUser } };
    }

    // Laporan CRUD & Tindak Lanjut
    if (pathOnly.startsWith('/api/laporan')) {
      let reports = this.read(this.KEYS.REPORTS, []);
      const idMatch = pathOnly.match(/\/api\/laporan\/(\d+)/);
      const targetId = idMatch ? parseInt(idMatch[1], 10) : null;

      if (pathOnly.endsWith('/tindak-lanjut') && method === 'PUT' && targetId) {
        if (!this.hasPerm(user, 'verify_reports')) throw new Error('Akses ditolak.');
        const idx = reports.findIndex(r => r.id === targetId);
        if (idx === -1) throw new Error('Laporan tidak ditemukan.');
        reports[idx].tindak_lanjut_status = body.status || 'selesai';
        reports[idx].tindak_lanjut_catatan = body.catatan || '';
        reports[idx].tindak_lanjut_oleh = `${user.nama_lengkap || user.username} (${user.role})`;
        reports[idx].tindak_lanjut_at = new Date().toISOString();
        this.write(this.KEYS.REPORTS, reports);
        this.addAudit(user, 'UPDATE_LAPORAN', { id: targetId, tindak_lanjut_status: reports[idx].tindak_lanjut_status });
        return { success: true, message: 'Tindak lanjut disimpan.', data: reports[idx] };
      }

      if (method === 'GET' && targetId) {
        const rep = reports.find(r => r.id === targetId);
        if (!rep) throw new Error('Laporan tidak ditemukan.');
        return { success: true, data: rep };
      }

      if (method === 'GET') {
        let list = reports.slice();
        if (!this.hasPerm(user, 'view_all_reports')) {
          const uName = String(user.username || '').toLowerCase();
          list = list.filter(r =>
            (r.username && String(r.username).toLowerCase() === uName) ||
            String(r.user_id) === String(user.id)
          );
        }
        const kor = params.get('koridor');
        const st = params.get('status');
        const tlFilter = params.get('tindak_lanjut');
        const uid = params.get('user_id') || params.get('petugas');
        const tglDari = params.get('tanggal_mulai') || params.get('tanggalDari');
        const tglSampai = params.get('tanggal_selesai') || params.get('tanggalSampai');
        const search = (params.get('search') || '').toLowerCase();

        if (kor) list = list.filter(r => (r.koridor || '').includes(kor));
        if (st) list = list.filter(r => r.status === st);
        if (tlFilter === 'open') list = list.filter(r => r.status === 'temuan' && (r.tindak_lanjut_status || 'belum') !== 'selesai');
        else if (tlFilter) list = list.filter(r => (r.tindak_lanjut_status || 'belum') === tlFilter);
        if (uid) list = list.filter(r => String(r.user_id) === String(uid) || r.username === uid || r.nama_lengkap === uid);
        if (tglDari) list = list.filter(r => (r.waktu_patroli || '').slice(0, 10) >= tglDari);
        if (tglSampai) list = list.filter(r => (r.waktu_patroli || '').slice(0, 10) <= tglSampai);
        if (search) {
          list = list.filter(r =>
            (r.titik || '').toLowerCase().includes(search) ||
            (r.catatan || '').toLowerCase().includes(search) ||
            (r.nama_lengkap || '').toLowerCase().includes(search) ||
            (r.username || '').toLowerCase().includes(search)
          );
        }
        return { success: true, data: list, total: list.length, totalPages: 1 };
      }

      if (method === 'POST') {
        if (!this.hasPerm(user, 'submit_patrol')) throw new Error('Role Anda tidak memiliki izin mengirim laporan patroli.');
        const nextId = reports.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
        const nowIso = new Date().toISOString();
        const fotosFormatted = (body.fotos || []).map((f, idx) =>
          typeof f === 'string'
            ? { file_path: f, original_name: `foto-${idx + 1}.jpg` }
            : { file_path: f.file_path || f.url, original_name: f.original_name || `foto-${idx + 1}.jpg` }
        );
        const newRep = {
          id: nextId, user_id: user.id,
          petugas_nama: user.nama_lengkap || user.username,
          nama_lengkap: user.nama_lengkap || user.username,
          username: user.username, no_hp_petugas: user.no_hp || '',
          koridor: body.koridor, shift: body.shift, jam_shift: body.jam_shift || '',
          titik: body.titik, items_cek: body.items_cek || [],
          status: body.status || 'aman', kondisi: body.kondisi || 'Baik', prioritas: body.prioritas || 'Sedang',
          catatan: body.catatan || '',
          gps_lat: body.gps_lat ? Number(body.gps_lat) : null,
          gps_lng: body.gps_lng ? Number(body.gps_lng) : null,
          gps_akurasi: body.gps_akurasi ? Number(body.gps_akurasi) : null,
          gps_dilewati: body.gps_dilewati ? 1 : 0,
          tindak_lanjut_status: 'belum', tindak_lanjut_catatan: '',
          fotos: fotosFormatted, jumlah_foto: fotosFormatted.length,
          waktu_patroli: body.waktu_patroli || nowIso, created_at: nowIso,
        };
        reports.unshift(newRep);
        if (!this.write(this.KEYS.REPORTS, reports)) {
          reports = reports.map((r, i) => i > 10 ? { ...r, fotos: [] } : r);
          this.write(this.KEYS.REPORTS, reports);
        }
        this.addAudit(user, 'CREATE_LAPORAN', { koridor: newRep.koridor, titik: newRep.titik, status: newRep.status });
        return { success: true, message: 'Laporan berhasil disimpan.', data: newRep };
      }

      if (method === 'DELETE' && targetId) {
        if (!this.hasPerm(user, 'delete_reports')) throw new Error('Akses ditolak. Anda tidak memiliki izin menghapus laporan.');
        const rep = reports.find(r => r.id === targetId);
        reports = reports.filter(r => r.id !== targetId);
        this.write(this.KEYS.REPORTS, reports);
        this.addAudit(user, 'DELETE_LAPORAN', { id: targetId, titik: rep?.titik });
        return { success: true, message: 'Laporan berhasil dihapus.' };
      }
    }

    return { success: true, message: 'Berhasil' };
  },
};

const API = {
  baseUrl: (function () {
    if (typeof window === 'undefined') return 'http://localhost:3000';
    const devStaticPorts = ['5500', '5501', '5502', '5173', '4173', '8000'];
    if (window.location.protocol === 'file:' || devStaticPorts.includes(window.location.port)) {
      return 'http://localhost:3000';
    }
    return window.location.origin;
  })(),

  DemoStore,

  resolveMediaUrl(p) {
    if (!p) return '';
    if (p.startsWith('data:') || p.startsWith('http://') || p.startsWith('https://') || p.startsWith('assets/')) return p;
    if (p.startsWith('/uploads/')) return `${this.baseUrl}${p}`;
    return p;
  },

  // Sesi disimpan di localStorage, jadi login tetap hidup setelah browser ditutup.
  // Sesi hanya berakhir lewat tombol keluar atau setelah 1 jam tidak aktif.
  getToken() {
    try { return localStorage.getItem('tb_token') || sessionStorage.getItem('tb_token'); } catch { return null; }
  },
  setToken(token) {
    try {
      if (token) localStorage.setItem('tb_token', token);
      else localStorage.removeItem('tb_token');
      sessionStorage.removeItem('tb_token');
    } catch {}
  },
  getRefreshToken() {
    try { return localStorage.getItem('tb_refresh_token') || sessionStorage.getItem('tb_refresh_token'); } catch { return null; }
  },
  setRefreshToken(token) {
    try {
      if (token) localStorage.setItem('tb_refresh_token', token);
      else localStorage.removeItem('tb_refresh_token');
      sessionStorage.removeItem('tb_refresh_token');
    } catch {}
  },
  getUser() {
    try { return JSON.parse(localStorage.getItem('tb_user') || sessionStorage.getItem('tb_user') || 'null'); } catch { return null; }
  },
  setUser(user) {
    try {
      if (user) localStorage.setItem('tb_user', JSON.stringify(user));
      else localStorage.removeItem('tb_user');
      sessionStorage.removeItem('tb_user');
    } catch {}
  },
  getLastActivity() {
    try { return Number(localStorage.getItem('tb_last_activity')) || 0; } catch { return 0; }
  },
  setLastActivity(ts) {
    try { localStorage.setItem('tb_last_activity', String(ts || Date.now())); } catch {}
  },
  touchActivity() {
    if (this.getToken()) this.setLastActivity(Date.now());
  },
  clearSession() {
    ['tb_token', 'tb_refresh_token', 'tb_user', 'tb_last_activity'].forEach(k => {
      try { localStorage.removeItem(k); } catch {}
      try { sessionStorage.removeItem(k); } catch {}
    });
    ['token', 'user'].forEach(k => { try { localStorage.removeItem(k); } catch {} });
  },

  get(endpoint, params = null) {
    let url = endpoint;
    if (params) {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== null && v !== undefined && v !== '') query.append(k, v);
      });
      const qs = query.toString();
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }
    return this.request(url, { method: 'GET' });
  },

  post(endpoint, data = null) {
    const opts = { method: 'POST' };
    // Never send a literal "null" body: Express' strict JSON parser rejects it.
    if (data !== null && data !== undefined) {
      opts.body = data instanceof FormData ? data : JSON.stringify(data);
    }
    return this.request(endpoint, opts);
  },

  put(endpoint, data = null) {
    const opts = { method: 'PUT' };
    if (data !== null && data !== undefined) opts.body = JSON.stringify(data);
    return this.request(endpoint, opts);
  },

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  },

  async request(endpoint, options = {}) {
    const token = this.getToken();
    const isOfflineDemo = token && token.startsWith('offline-demo-token-');
    if (token && !endpoint.includes('/api/auth/login')) this.touchActivity();

    if (isOfflineDemo && !endpoint.includes('/api/auth/login')) {
      return DemoStore.handleRequest(endpoint, options, this.getUser());
    }

    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint}`;
    const headers = options.headers || {};

    if (token && !headers['Authorization']) headers['Authorization'] = `Bearer ${token}`;
    if (options.body !== undefined && !(options.body instanceof FormData) && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

    try {
      const response = await fetch(url, { ...options, headers });

      if (response.status === 401) {
        if (isOfflineDemo) return DemoStore.handleRequest(endpoint, options, this.getUser());
        if (!endpoint.includes('/api/auth/login')) {
          const refreshed = await this.tryRefreshToken();
          if (refreshed) {
            headers['Authorization'] = `Bearer ${this.getToken()}`;
            const retryRes = await fetch(url, { ...options, headers });
            const retryData = await retryRes.json().catch(() => ({}));
            if (!retryRes.ok) {
              const retryErr = new Error(retryData.message || `Request failed with status ${retryRes.status}`);
              retryErr.status = retryRes.status;
              throw retryErr;
            }
            return retryData;
          }
          this.clearSession();
        }
        const errData = await response.json().catch(() => ({}));
        const err = new Error(errData.message || 'Username atau password salah / sesi berakhir.');
        err.status = 401;
        throw err;
      }

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const err = new Error(data.message || `Request failed with status ${response.status}`);
        err.status = response.status;
        throw err;
      }
      return data;
    } catch (err) {
      const isGenuineNetworkError = !err.status && (
        err.name === 'TypeError' ||
        err.message === 'Failed to fetch' ||
        (err.message && err.message.includes('NetworkError')) ||
        err.message === 'Load failed'
      );

      if (isGenuineNetworkError) {
        const netErr = new Error('Koneksi ke server gagal. Pastikan server berjalan atau coba lagi.');
        netErr.isNetworkError = true;
        // noFallback dipakai antrian laporan offline: jangan simpan diam-diam ke localStorage.
        if (!options.noFallback && !endpoint.includes('/api/auth/login')) {
          return DemoStore.handleRequest(endpoint, options, this.getUser());
        }
        throw netErr;
      }
      throw err;
    }
  },

  async tryRefreshToken() {
    const refresh = this.getRefreshToken();
    if (!refresh) return false;
    try {
      const res = await fetch(`${this.baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: refresh }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      const newTok = data?.data?.accessToken || data?.data?.token;
      if (data.success && newTok) {
        this.setToken(newTok);
        if (data?.data?.refreshToken) this.setRefreshToken(data.data.refreshToken);
        return true;
      }
      return false;
    } catch { return false; }
  },

  auth: {
    login(username, password) {
      return API.request('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
    },
    me() { return API.request('/api/auth/me'); },
    getPermissions() { return API.request('/api/auth/permissions'); },
    updateProfile(data) { return API.request('/api/auth/profile', { method: 'PUT', body: JSON.stringify(data) }); },
    changePassword(oldPassword, newPassword) {
      return API.request('/api/auth/change-password', {
        method: 'PUT',
        body: JSON.stringify({ oldPassword, newPassword, password_lama: oldPassword, password_baru: newPassword, konfirmasi_password: newPassword }),
      });
    },
  },

  laporan: {
    getAll(params = {}) { return API.get('/api/laporan', params); },
    getById(id) { return API.request(`/api/laporan/${id}`); },
    create(data) { return API.request('/api/laporan', { method: 'POST', body: JSON.stringify(data) }); },
    createDirect(data) { return API.request('/api/laporan', { method: 'POST', body: JSON.stringify(data), noFallback: true }); },
    getTrends(months = 6) { return API.get('/api/laporan/stats/trend', { months }); },
    updateTindakLanjut(id, data) { return API.request(`/api/laporan/${id}/tindak-lanjut`, { method: 'PUT', body: JSON.stringify(data) }); },
    delete(id) { return API.request(`/api/laporan/${id}`, { method: 'DELETE' }); },
    getStatsToday(koridor) { return API.request(`/api/laporan/stats/today${koridor ? `?koridor=${encodeURIComponent(koridor)}` : ''}`); },
    getStatsMonthly(bulan, tahun, koridor) { return API.get('/api/laporan/stats/monthly', { bulan, tahun, koridor }); },
    getCSVUrl(params = {}) {
      const query = new URLSearchParams();
      Object.keys(params).forEach(k => { if (params[k]) query.append(k, params[k]); });
      return `${API.baseUrl}/api/laporan/export/csv?${query.toString()}`;
    },
  },

  upload: {
    photos(formData) { return API.request('/api/upload', { method: 'POST', body: formData }); },
    photosDirect(formData) { return API.request('/api/upload', { method: 'POST', body: formData, noFallback: true }); },
  },

  absensi: {
    getToday(tanggal) { return API.request(`/api/absensi/today${tanggal ? `?tanggal=${encodeURIComponent(tanggal)}` : ''}`); },
    getStatsToday() { return API.request('/api/absensi/stats/today'); },
    checkIn(data) { return API.request('/api/absensi/check-in', { method: 'POST', body: JSON.stringify(data) }); },
    checkInDirect(data) { return API.request('/api/absensi/check-in', { method: 'POST', body: JSON.stringify(data), noFallback: true }); },
    checkOut(id, data) { return API.request(`/api/absensi/${id}/check-out`, { method: 'PUT', body: JSON.stringify(data || {}) }); },
    checkOutDirect(id, data) { return API.request(`/api/absensi/${id}/check-out`, { method: 'PUT', body: JSON.stringify(data || {}), noFallback: true }); },
    getAll(params = {}) { return API.get('/api/absensi', params); },
  },

  users: {
    getAll(params = {}) { return API.get('/api/users', params); },
    getById(id) { return API.request(`/api/users/${id}`); },
    create(data) { return API.request('/api/users', { method: 'POST', body: JSON.stringify(data) }); },
    import(list) { return API.request('/api/users/import', { method: 'POST', body: JSON.stringify({ users: list }) }); },
    update(id, data) { return API.request(`/api/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }); },
    resetPassword(id, password) { return API.request(`/api/users/${id}/reset-password`, { method: 'PUT', body: JSON.stringify({ password, password_baru: password }) }); },
    toggleActive(id) { return API.request(`/api/users/${id}/toggle-active`, { method: 'PUT' }); },
    delete(id) { return API.request(`/api/users/${id}`, { method: 'DELETE' }); },
  },

  audit: {
    getAll(params = {}) { return API.get('/api/audit-log', params); },
    getCSVUrl() { return `${API.baseUrl}/api/audit-log/export/csv`; },
  },

  settings: {
    getPublicPolicy() { return API.get('/api/settings/public-policy'); },
    getProduction() { return API.get('/api/settings/production'); },
    updateProduction(data) { return API.put('/api/settings/production', data); },
    resetProduction() { return API.post('/api/settings/reset-production', {}); },
    getKoridors() { return API.get('/api/settings/koridor'); },
    addKoridor(nama) { return API.post('/api/settings/koridor', { nama }); },
    deleteKoridor(nama) { return API.delete(`/api/settings/koridor/${encodeURIComponent(nama)}`); },
    getPermissions() { return API.get('/api/settings/permissions'); },
    updatePermissions(permissions) { return API.put('/api/settings/permissions', { permissions }); },
    getRoles() { return API.get('/api/settings/roles'); },
    createRole(data) { return API.post('/api/settings/roles', data); },
    updateRole(key, data) { return API.put(`/api/settings/roles/${encodeURIComponent(key)}`, data); },
    deleteRole(key) { return API.delete(`/api/settings/roles/${encodeURIComponent(key)}`); },
    applyRolePresets() { return API.post('/api/settings/roles/preset', {}); },
    resetRoles() { return API.post('/api/settings/roles/reset', {}); },
    getSystemInfo() { return API.get('/api/settings/system'); },
    getBackupUrl() { return `${API.baseUrl}/api/settings/backup`; },
  },
};

window.API = API;
window.DemoStore = DemoStore;
