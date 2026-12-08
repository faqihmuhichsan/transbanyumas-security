/**
 * Shared Role & Permission Definitions and Helpers
 * PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */
const db = require('../config/database');

const ALL_PERMISSION_DEFS = [
  { key: 'manage_users', label: 'Kelola User (Tambah / Edit / Reset Password / Hapus Akun)', locked: true, desc: 'Eksklusif Super Admin' },
  { key: 'manage_roles', label: 'Buat, Edit, Hapus & Atur Matriks Hak Akses Role', locked: true, desc: 'Eksklusif Super Admin' },
  { key: 'view_audit_log', label: 'Lihat Audit Log Keamanan Sistem', locked: true, desc: 'Eksklusif Super Admin' },
  { key: 'manage_settings', label: 'Kelola Pengaturan Production, Koridor & Kebijakan Privasi', locked: true, desc: 'Eksklusif Super Admin' },
  { key: 'backup_database', label: 'Download Backup Database SQLite & Reset Production', locked: true, desc: 'Eksklusif Super Admin' },
  { key: 'view_all_reports', label: 'Lihat Semua Laporan, Foto Bukti & GPS Seluruh Petugas', locked: false },
  { key: 'verify_reports', label: 'Verifikasi & Tindak Lanjut Temuan Lapangan', locked: false },
  { key: 'approve_cuti', label: 'Verifikasi & Setujui/Tolak Pengajuan Cuti / Izin', locked: false },
  { key: 'export_reports', label: 'Export Rekap Laporan CSV / Cetak PDF', locked: false },
  { key: 'delete_reports', label: 'Hapus Permanen Laporan Patroli', locked: false },
  { key: 'submit_patrol', label: 'Kirim Laporan Patroli Lapangan + Foto + GPS', locked: false },
];

const SUPER_ADMIN_ROLE = {
  label: 'Super Admin',
  description: 'Kontrol penuh atas akun, role, hak akses, semua laporan, cuti/izin, audit log, dan konfigurasi production.',
  dashboard_type: 'admin_panel',
  is_system: true,
  manage_users: true,
  manage_roles: true,
  view_all_reports: true,
  verify_reports: true,
  delete_reports: true,
  approve_cuti: true,
  export_reports: true,
  view_audit_log: true,
  manage_settings: true,
  backup_database: true,
  submit_patrol: true,
};

const ROLE_PRESET_TEMPLATES = {
  admin: {
    label: 'Admin / Koordinator Lapangan',
    description: 'Monitoring patroli harian, tindak lanjut temuan, persetujuan cuti/izin, rekap bulanan, dan daftar security (read-only).',
    dashboard_type: 'admin_panel',
    is_system: false,
    manage_users: false,
    manage_roles: false,
    view_all_reports: true,
    verify_reports: true,
    delete_reports: false,
    approve_cuti: true,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: false,
  },
  hrd: {
    label: 'HRD / Verifikator Pengajuan',
    description: 'Memverifikasi dan menyetujui/menolak pengajuan cuti, izin, dan tukar shift petugas security tanpa akses kelola user atau laporan patroli.',
    dashboard_type: 'admin_panel',
    is_system: false,
    manage_users: false,
    manage_roles: false,
    view_all_reports: false,
    verify_reports: false,
    delete_reports: false,
    approve_cuti: true,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: false,
  },
  security: {
    label: 'Petugas Security',
    description: 'Mengirim laporan patroli, foto bukti, GPS, kelola profil KTA pribadi, dan pengajuan cuti/izin.',
    dashboard_type: 'security_dashboard',
    is_system: false,
    manage_users: false,
    manage_roles: false,
    view_all_reports: false,
    verify_reports: false,
    delete_reports: false,
    approve_cuti: false,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: true,
  },
};

function normalizeRoleKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_\s-]/g, '')
    .replace(/[\s-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function sanitizeRoleEntry(key, rawEntry = {}) {
  if (key === 'super_admin') {
    return { ...SUPER_ADMIN_ROLE };
  }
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
    // Super Admin exclusive controls always locked false for non-super_admin roles
    manage_users: false,
    manage_roles: false,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    view_all_reports: Boolean(rawEntry.view_all_reports),
    verify_reports: Boolean(rawEntry.verify_reports),
    approve_cuti: Boolean(rawEntry.approve_cuti),
    export_reports: rawEntry.export_reports !== undefined ? Boolean(rawEntry.export_reports) : true,
    delete_reports: Boolean(rawEntry.delete_reports),
    submit_patrol: rawEntry.submit_patrol !== undefined ? Boolean(rawEntry.submit_patrol) : (dashType === 'security_dashboard'),
  };
}

function getRolePermissionsMap() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'role_permissions'").get();
  let parsed = {};
  if (row && row.value) {
    try {
      parsed = JSON.parse(row.value) || {};
    } catch {
      parsed = {};
    }
  }
  const map = { super_admin: { ...SUPER_ADMIN_ROLE } };
  for (const [key, val] of Object.entries(parsed)) {
    if (key === 'super_admin' || !val || typeof val !== 'object') continue;
    const cleanKey = normalizeRoleKey(key);
    if (!cleanKey) continue;
    map[cleanKey] = sanitizeRoleEntry(cleanKey, val);
  }
  return map;
}

function saveRolePermissionsMap(map) {
  const clean = { super_admin: { ...SUPER_ADMIN_ROLE } };
  for (const [key, val] of Object.entries(map || {})) {
    if (key === 'super_admin' || !val || typeof val !== 'object') continue;
    const cleanKey = normalizeRoleKey(key);
    if (!cleanKey) continue;
    clean[cleanKey] = sanitizeRoleEntry(cleanKey, val);
  }
  db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES ('role_permissions', ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
  `).run(JSON.stringify(clean));
  return clean;
}

function getRoleConfig(roleKey) {
  if (roleKey === 'super_admin') return { key: 'super_admin', ...SUPER_ADMIN_ROLE };
  const map = getRolePermissionsMap();
  if (map[roleKey]) return { key: roleKey, ...map[roleKey] };
  // Safe least-privilege fallback if a user references a removed role
  return {
    key: roleKey || 'security',
    label: roleKey || 'Petugas',
    description: '',
    dashboard_type: 'security_dashboard',
    is_system: false,
    manage_users: false,
    manage_roles: false,
    view_all_reports: false,
    verify_reports: false,
    approve_cuti: false,
    export_reports: false,
    delete_reports: false,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: false,
  };
}

function hasPermission(user, permKey) {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  const cfg = getRoleConfig(user.role);
  return Boolean(cfg && cfg[permKey]);
}

function isAdminPanelRole(roleKey) {
  if (roleKey === 'super_admin') return true;
  const cfg = getRoleConfig(roleKey);
  return cfg.dashboard_type === 'admin_panel';
}

module.exports = {
  ALL_PERMISSION_DEFS,
  SUPER_ADMIN_ROLE,
  ROLE_PRESET_TEMPLATES,
  normalizeRoleKey,
  sanitizeRoleEntry,
  getRolePermissionsMap,
  saveRolePermissionsMap,
  getRoleConfig,
  hasPermission,
  isAdminPanelRole,
};
