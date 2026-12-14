/**
 * Settings, Production Config, Master Checklists, Privacy Policy & Dynamic Role Management Routes
 * PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */
const express = require('express');
const fs = require('fs');
const router = express.Router();

const db = require('../config/database');
const { auditLog } = require('../utils/logger');
const {
  SUPER_ADMIN_ROLE,
  ROLE_PRESET_TEMPLATES,
  normalizeRoleKey,
  sanitizeRoleEntry,
  getRolePermissionsMap,
  saveRolePermissionsMap,
} = require('../utils/permissions');
const authenticate = require('../middleware/auth');
const { requireRole, requireAdminPanel } = require('../middleware/role');

function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}

function setSetting(key, val) {
  db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
  `).run(key, JSON.stringify(val));
}

function listRolesWithCounts() {
  const map = getRolePermissionsMap();
  const countRows = db.prepare('SELECT role, COUNT(*) as count FROM users GROUP BY role').all();
  const counts = {};
  countRows.forEach(r => { counts[r.role] = r.count; });
  return Object.entries(map).map(([key, cfg]) => ({
    key,
    ...cfg,
    user_count: counts[key] || 0,
  }));
}

/**
 * PUBLIC endpoint: GET /api/settings/public-policy
 * Exposes public company identity, active shifts, checklist items, mandatory rules & privacy policy
 */
router.get('/public-policy', (_req, res) => {
  const cfg = { ...db.DEFAULT_PRODUCTION_CONFIG, ...getSetting('production_config', {}) };
  const koridors = getSetting('koridor_list', db.DEFAULT_KORIDORS || []);
  res.json({
    success: true,
    data: {
      environment: process.env.NODE_ENV || cfg.environment || 'production',
      maintenance_mode: !!cfg.maintenance_mode,
      maintenance_message: cfg.maintenance_message,
      company_name: cfg.company_name,
      pool_address: cfg.pool_address,
      pool_phone: cfg.pool_phone,
      hr_email: cfg.hr_email,
      kota_surat: cfg.kota_surat || 'Purwokerto',
      wa_koordinator: cfg.wa_koordinator || cfg.pool_phone,
      gps_mandatory: cfg.gps_mandatory !== false,
      foto_mandatory: cfg.foto_mandatory !== false,
      max_photos_per_report: cfg.max_photos_per_report || 6,
      gps_radius_meters: cfg.gps_radius_meters || 200,
      min_password_length: cfg.min_password_length || 6,
      default_shift: cfg.default_shift || 'Pagi',
      shift_pagi_mulai: cfg.shift_pagi_mulai || '07:00',
      shift_pagi_selesai: cfg.shift_pagi_selesai || '19:00',
      shift_malam_mulai: cfg.shift_malam_mulai || '19:00',
      shift_malam_selesai: cfg.shift_malam_selesai || '07:00',
      checklist_items: cfg.checklist_items || db.DEFAULT_CHECKLIST_ITEMS,
      koridors,
      privacy_policy_title: cfg.privacy_policy_title,
      privacy_policy_updated: cfg.privacy_policy_updated,
      privacy_policy_text: cfg.privacy_policy_text,
    },
  });
});

router.use(authenticate);

/**
 * GET /api/settings/reset-password
 * Default temporary password used by Super Admin / Admin saat reset sandi akun.
 * Hanya role Panel Admin yang boleh membacanya (tidak pernah diekspos ke publik).
 */
router.get('/reset-password', requireAdminPanel(), (_req, res) => {
  const cfg = { ...db.DEFAULT_PRODUCTION_CONFIG, ...getSetting('production_config', {}) };
  res.json({
    success: true,
    data: { default_password: cfg.reset_password_default || 'Banyumas#2026' },
  });
});

/**
 * Koridor Master
 */
router.get('/koridor', (_req, res) => {
  res.json({ success: true, data: getSetting('koridor_list', db.DEFAULT_KORIDORS || []) });
});

router.post('/koridor', requireRole('super_admin'), (req, res) => {
  const nama = (req.body.nama || '').trim();
  if (!nama) return res.status(400).json({ success: false, message: 'Nama koridor wajib diisi.' });
  const list = getSetting('koridor_list', []);
  if (!list.includes(nama)) list.push(nama);
  setSetting('koridor_list', list);

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_SETTING',
    targetTable: 'settings',
    detail: { action: 'add_koridor', nama },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  res.json({ success: true, message: 'Koridor berhasil ditambahkan.', data: list });
});

router.delete('/koridor/:nama', requireRole('super_admin'), (req, res) => {
  const nama = decodeURIComponent(req.params.nama || '');
  const list = getSetting('koridor_list', []);
  const next = list.filter(k => (typeof k === 'string' ? k : k.nama) !== nama);
  setSetting('koridor_list', next);

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_SETTING',
    targetTable: 'settings',
    detail: { action: 'delete_koridor', nama },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  res.json({ success: true, message: 'Koridor berhasil dihapus.', data: next });
});

/**
 * Dynamic Role CRUD & Permissions Matrix
 */
router.get('/roles', requireAdminPanel(), (_req, res) => {
  res.json({
    success: true,
    data: listRolesWithCounts(),
    presets: ROLE_PRESET_TEMPLATES,
  });
});

router.post('/roles', requireRole('super_admin'), (req, res) => {
  const b = req.body || {};
  const label = String(b.label || '').trim();
  const rawKey = b.key || label;
  const key = normalizeRoleKey(rawKey);

  if (!label || label.length < 2) {
    return res.status(400).json({ success: false, message: 'Nama role minimal 2 karakter.' });
  }
  if (!key || key.length < 2 || !/^[a-z][a-z0-9_]*$/.test(key)) {
    return res.status(400).json({ success: false, message: 'Kode role harus diawali huruf kecil dan hanya boleh berisi huruf kecil, angka, atau underscore.' });
  }
  if (key === 'super_admin') {
    return res.status(400).json({ success: false, message: 'Kode role "super_admin" sudah dipakai sebagai role sistem utama.' });
  }

  const current = getRolePermissionsMap();
  if (current[key]) {
    return res.status(409).json({ success: false, message: `Role "${key}" sudah ada.` });
  }

  const entry = sanitizeRoleEntry(key, {
    label,
    description: b.description || '',
    dashboard_type: b.dashboard_type,
    ...(b.permissions || {}),
    view_all_reports: b.permissions?.view_all_reports ?? b.view_all_reports,
    verify_reports: b.permissions?.verify_reports ?? b.verify_reports,
    export_reports: b.permissions?.export_reports ?? b.export_reports,
    delete_reports: b.permissions?.delete_reports ?? b.delete_reports,
    submit_patrol: b.permissions?.submit_patrol ?? b.submit_patrol,
  });

  saveRolePermissionsMap({ ...current, [key]: entry });

  auditLog({
    userId: req.user.id,
    action: 'CREATE_ROLE',
    targetTable: 'settings',
    detail: { key, label: entry.label, dashboard_type: entry.dashboard_type },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.status(201).json({
    success: true,
    message: `Role "${entry.label}" berhasil dibuat.`,
    data: { key, ...entry, user_count: 0 },
    roles: listRolesWithCounts(),
  });
});

router.post('/roles/preset', requireRole('super_admin'), (req, res) => {
  const current = getRolePermissionsMap();
  const added = [];
  for (const [k, tpl] of Object.entries(ROLE_PRESET_TEMPLATES)) {
    if (!current[k]) {
      current[k] = sanitizeRoleEntry(k, tpl);
      added.push(tpl.label);
    }
  }
  saveRolePermissionsMap(current);

  auditLog({
    userId: req.user.id,
    action: 'APPLY_ROLE_PRESETS',
    targetTable: 'settings',
    detail: { added },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: added.length ? `Template role ditambahkan: ${added.join(', ')}.` : 'Semua role standar sudah tersedia.',
    data: listRolesWithCounts(),
  });
});

router.post('/roles/reset', requireRole('super_admin'), (req, res) => {
  const nonSuperCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role != 'super_admin'").get().c;
  if (nonSuperCount > 0) {
    return res.status(400).json({
      success: false,
      message: `Masih terdapat ${nonSuperCount} akun selain Super Admin. Hapus/pindahkan akun tersebut atau gunakan "Reset Awal Mode Production".`,
    });
  }

  saveRolePermissionsMap({ super_admin: { ...SUPER_ADMIN_ROLE } });

  auditLog({
    userId: req.user.id,
    action: 'RESET_ROLES',
    targetTable: 'settings',
    detail: { baseline: 'super_admin_only' },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: 'Struktur role berhasil direset ke kondisi awal Production (hanya Super Admin).',
    data: listRolesWithCounts(),
  });
});

router.put('/roles/:key', requireRole('super_admin'), (req, res) => {
  const key = normalizeRoleKey(req.params.key);
  if (key === 'super_admin') {
    return res.status(400).json({ success: false, message: 'Role Super Admin adalah role sistem inti dan terkunci penuh.' });
  }

  const current = getRolePermissionsMap();
  if (!current[key]) {
    return res.status(404).json({ success: false, message: 'Role tidak ditemukan.' });
  }

  const b = req.body || {};
  const merged = {
    ...current[key],
    label: b.label !== undefined ? String(b.label).trim() : current[key].label,
    description: b.description !== undefined ? String(b.description).trim() : current[key].description,
    dashboard_type: b.dashboard_type || current[key].dashboard_type,
    ...(b.permissions || {}),
  };
  if (b.view_all_reports !== undefined) merged.view_all_reports = b.view_all_reports;
  if (b.verify_reports !== undefined) merged.verify_reports = b.verify_reports;
  if (b.export_reports !== undefined) merged.export_reports = b.export_reports;
  if (b.delete_reports !== undefined) merged.delete_reports = b.delete_reports;
  if (b.submit_patrol !== undefined) merged.submit_patrol = b.submit_patrol;

  const entry = sanitizeRoleEntry(key, merged);
  current[key] = entry;
  saveRolePermissionsMap(current);

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_ROLE',
    targetTable: 'settings',
    detail: { key, label: entry.label, dashboard_type: entry.dashboard_type },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: `Role "${entry.label}" berhasil diperbarui.`,
    data: { key, ...entry },
    roles: listRolesWithCounts(),
  });
});

router.delete('/roles/:key', requireRole('super_admin'), (req, res) => {
  const key = normalizeRoleKey(req.params.key);
  if (key === 'super_admin') {
    return res.status(400).json({ success: false, message: 'Role Super Admin tidak dapat dihapus.' });
  }

  const current = getRolePermissionsMap();
  if (!current[key]) {
    return res.status(404).json({ success: false, message: 'Role tidak ditemukan.' });
  }

  const userCount = db.prepare('SELECT COUNT(*) as c FROM users WHERE role = ?').get(key).c;
  if (userCount > 0) {
    return res.status(400).json({
      success: false,
      message: `Role "${current[key].label}" masih digunakan oleh ${userCount} akun user. Ubah role atau hapus akun tersebut terlebih dahulu.`,
    });
  }

  const deletedLabel = current[key].label;
  delete current[key];
  saveRolePermissionsMap(current);

  auditLog({
    userId: req.user.id,
    action: 'DELETE_ROLE',
    targetTable: 'settings',
    detail: { key, label: deletedLabel },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: `Role "${deletedLabel}" berhasil dihapus.`,
    roles: listRolesWithCounts(),
  });
});

/**
 * Role Permissions Matrix
 */
router.get('/permissions', requireAdminPanel(), (_req, res) => {
  res.json({ success: true, data: getRolePermissionsMap() });
});

router.put('/permissions', requireRole('super_admin'), (req, res) => {
  const perms = req.body.permissions || req.body;
  if (!perms || typeof perms !== 'object') {
    return res.status(400).json({ success: false, message: 'Format hak akses role tidak valid.' });
  }
  const current = getRolePermissionsMap();
  const next = { super_admin: { ...SUPER_ADMIN_ROLE } };

  for (const [key, existingCfg] of Object.entries(current)) {
    if (key === 'super_admin') continue;
    const incoming = perms[key] || {};
    next[key] = sanitizeRoleEntry(key, { ...existingCfg, ...incoming });
  }

  const updated = saveRolePermissionsMap(next);

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_ROLE_PERMISSIONS',
    targetTable: 'settings',
    detail: { roles: Object.keys(updated) },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  res.json({ success: true, message: 'Matriks hak akses role disimpan.', data: updated, roles: listRolesWithCounts() });
});

/**
 * Production Config & Extensible Settings (super_admin ONLY)
 */
router.get('/production', requireRole('super_admin'), (_req, res) => {
  const cfg = { ...db.DEFAULT_PRODUCTION_CONFIG, ...getSetting('production_config', {}) };
  res.json({ success: true, data: { ...cfg, node_env: process.env.NODE_ENV || 'production' } });
});

router.put('/production', requireRole('super_admin'), (req, res) => {
  const current = { ...db.DEFAULT_PRODUCTION_CONFIG, ...getSetting('production_config', {}) };
  const b = req.body || {};

  const requestedResetPassword = b.reset_password_default !== undefined
    ? String(b.reset_password_default).trim()
    : null;
  if (requestedResetPassword !== null && requestedResetPassword.length < 6) {
    return res.status(400).json({
      success: false,
      message: 'Sandi sementara reset minimal 6 karakter. Perubahan lain tidak disimpan.',
    });
  }

  const updated = {
    ...current,
    environment: b.environment || 'production',
    maintenance_mode: typeof b.maintenance_mode === 'boolean' ? b.maintenance_mode : current.maintenance_mode,
    maintenance_message: b.maintenance_message !== undefined ? String(b.maintenance_message).trim() : current.maintenance_message,
    company_name: b.company_name !== undefined ? String(b.company_name).trim() : current.company_name,
    pool_address: b.pool_address !== undefined ? String(b.pool_address).trim() : current.pool_address,
    pool_phone: b.pool_phone !== undefined ? String(b.pool_phone).trim() : current.pool_phone,
    hr_email: b.hr_email !== undefined ? String(b.hr_email).trim() : current.hr_email,
    kota_surat: b.kota_surat !== undefined ? String(b.kota_surat).trim() : current.kota_surat,
    wa_koordinator: b.wa_koordinator !== undefined ? String(b.wa_koordinator).trim() : current.wa_koordinator,
    gps_mandatory: typeof b.gps_mandatory === 'boolean' ? b.gps_mandatory : current.gps_mandatory,
    foto_mandatory: typeof b.foto_mandatory === 'boolean' ? b.foto_mandatory : current.foto_mandatory,
    max_photos_per_report: Number(b.max_photos_per_report) || current.max_photos_per_report || 6,
    gps_radius_meters: Number(b.gps_radius_meters) || current.gps_radius_meters || 200,
    shift_pagi_mulai: b.shift_pagi_mulai || current.shift_pagi_mulai || '07:00',
    shift_pagi_selesai: b.shift_pagi_selesai || current.shift_pagi_selesai || '19:00',
    shift_malam_mulai: b.shift_malam_mulai || current.shift_malam_mulai || '19:00',
    shift_malam_selesai: b.shift_malam_selesai || current.shift_malam_selesai || '07:00',
    checklist_items: b.checklist_items || current.checklist_items || db.DEFAULT_CHECKLIST_ITEMS,
    session_timeout_hours: Number(b.session_timeout_hours) || current.session_timeout_hours || 8,
    login_max_attempts: Number(b.login_max_attempts) || current.login_max_attempts || 25,
    data_retention_days: Number(b.data_retention_days) || current.data_retention_days || 365,
    min_password_length: Number(b.min_password_length) || current.min_password_length || 6,
    reset_password_default: requestedResetPassword || current.reset_password_default || db.DEFAULT_PRODUCTION_CONFIG.reset_password_default || 'Banyumas#2026',
    default_shift: b.default_shift || current.default_shift || 'Pagi',
    privacy_policy_title: b.privacy_policy_title !== undefined ? String(b.privacy_policy_title).trim() : current.privacy_policy_title,
    privacy_policy_updated: new Date().toISOString().slice(0, 10),
    privacy_policy_text: b.privacy_policy_text !== undefined ? String(b.privacy_policy_text).trim() : current.privacy_policy_text,
  };

  setSetting('production_config', updated);

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_PRODUCTION_CONFIG',
    targetTable: 'settings',
    detail: {
      maintenance_mode: updated.maintenance_mode,
      gps_mandatory: updated.gps_mandatory,
      foto_mandatory: updated.foto_mandatory,
      data_retention_days: updated.data_retention_days,
    },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: 'Seluruh pengaturan sistem & kebijakan privasi berhasil disimpan.',
    data: updated,
  });
});

/**
 * Reset Non-SuperAdmin Users, Role Structure & Operational Data (Fresh Production Reset - super_admin ONLY)
 */
router.post('/reset-production', requireRole('super_admin'), (req, res) => {
  db.transaction(() => {
    db.prepare('DELETE FROM foto_laporan').run();
    db.prepare('DELETE FROM laporan').run();
    db.prepare('DELETE FROM audit_log').run();
    db.prepare("DELETE FROM users WHERE id != ? AND role != 'super_admin'").run(req.user.id);
    saveRolePermissionsMap({ super_admin: { ...SUPER_ADMIN_ROLE } });
  })();

  auditLog({
    userId: req.user.id,
    action: 'RESET_PRODUCTION_DATA',
    targetTable: 'system',
    detail: { initiated_by: req.user.username, reset_roles: true },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: 'Database & struktur role telah direset ke awal Mode Production (hanya menyisakan akun & role Super Admin).',
    roles: listRolesWithCounts(),
  });
});

/**
 * GET /api/settings/system
 */
router.get('/system', requireRole('super_admin'), (_req, res) => {
  let dbSize = '-';
  try { dbSize = `${(fs.statSync(db.DB_PATH).size / 1024).toFixed(1)} KB`; } catch {}
  const totalUsers = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const totalRoles = Object.keys(getRolePermissionsMap()).length;
  const totalLaporan = db.prepare('SELECT COUNT(*) as c FROM laporan').get().c;
  const totalAudit = db.prepare('SELECT COUNT(*) as c FROM audit_log').get().c;

  res.json({
    success: true,
    data: {
      version: '4.0.0-prod',
      node_env: process.env.NODE_ENV || 'production',
      database: 'SQLite (WAL Mode)',
      dbSize,
      totalUsers,
      totalRoles,
      totalLaporan,
      totalAudit,
      uptimeSeconds: Math.round(process.uptime()),
    },
  });
});

router.get('/backup', requireRole('super_admin'), (req, res) => {
  if (!fs.existsSync(db.DB_PATH)) return res.status(404).json({ success: false, message: 'File database tidak ditemukan.' });
  auditLog({ userId: req.user.id, action: 'BACKUP_DB', targetTable: 'settings', ipAddress: req.ip, userAgent: req.headers['user-agent'] });
  res.download(db.DB_PATH, `backup-security-transbanyumas-${new Date().toISOString().slice(0, 10)}.db`);
});

router.get('/backup/full', requireRole('super_admin'), (req, res) => {
  const archiver = require('archiver');
  const { UPLOAD_DIR: uploadDir } = require('../config/paths');

  if (!db.DB_PATH || !fs.existsSync(db.DB_PATH)) {
    return res.status(404).json({ success: false, message: 'File database tidak ditemukan.' });
  }

  const safeDate = new Date().toISOString().slice(0, 10);
  const name = `backup-security-transbanyumas-full-${safeDate}.zip`;
  res.attachment(name);
  res.setHeader('Content-Type', 'application/zip');

  const archive = archiver('zip', { zlib: { level: 9 } });
  let auditDone = false;
  const writeAudit = () => {
    if (auditDone) return;
    auditDone = true;
    auditLog({ userId: req.user.id, action: 'BACKUP_FULL', targetTable: 'settings', ipAddress: req.ip, userAgent: req.headers['user-agent'] });
  };

  archive.on('warning', (err) => {
    if (err.code !== 'ENOENT') throw err;
  });
  archive.on('error', (err) => {
    if (!res.headersSent) res.status(500).json({ success: false, message: 'Backup gagal.' });
    else res.end();
  });
  archive.on('end', writeAudit);
  archive.pipe(res);

  archive.file(db.DB_PATH, { name: 'security.db' });
  if (fs.existsSync(uploadDir)) archive.directory(uploadDir, 'uploads');
  archive.finalize();
});

module.exports = router;
