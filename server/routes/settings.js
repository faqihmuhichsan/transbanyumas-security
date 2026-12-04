/**
 * Settings & Role Permissions Routes
 * Manage corridors, RBAC permission matrix, system metrics, and DB backup
 */
const express = require('express');
const fs = require('fs');
const router = express.Router();

const db = require('../config/database');
const { auditLog } = require('../utils/logger');
const authenticate = require('../middleware/auth');
const { requireRole } = require('../middleware/role');

router.use(authenticate);

function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

function setSetting(key, val) {
  db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
  `).run(key, JSON.stringify(val));
}

/**
 * GET /api/settings/koridor
 * Any authenticated user can read corridor list
 */
router.get('/koridor', (_req, res) => {
  const koridors = getSetting('koridor_list', db.DEFAULT_KORIDORS || []);
  res.json({ success: true, data: koridors });
});

/**
 * POST /api/settings/koridor (super_admin only)
 */
router.post('/koridor', requireRole('super_admin'), (req, res) => {
  const nama = (req.body.nama || '').trim();
  if (!nama) {
    return res.status(400).json({ success: false, message: 'Nama koridor wajib diisi.' });
  }
  const list = getSetting('koridor_list', []);
  if (!list.includes(nama)) list.push(nama);
  setSetting('koridor_list', list);

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_SETTING',
    targetTable: 'settings',
    detail: { action: 'add_koridor', nama },
    ipAddress: req.ip,
  });

  res.json({ success: true, message: 'Koridor berhasil ditambahkan.', data: list });
});

/**
 * DELETE /api/settings/koridor/:nama (super_admin only)
 */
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
  });

  res.json({ success: true, message: 'Koridor berhasil dihapus.', data: next });
});

/**
 * GET /api/settings/permissions
 */
router.get('/permissions', requireRole('super_admin', 'admin'), (_req, res) => {
  const perms = getSetting('role_permissions', db.DEFAULT_PERMISSIONS || {});
  res.json({ success: true, data: perms });
});

/**
 * PUT /api/settings/permissions (super_admin only)
 */
router.put('/permissions', requireRole('super_admin'), (req, res) => {
  const perms = req.body.permissions || req.body;
  if (!perms || typeof perms !== 'object' || !perms.admin || !perms.security) {
    return res.status(400).json({ success: false, message: 'Format hak akses role tidak valid.' });
  }

  // Ensure super_admin always retains full privileges
  const current = getSetting('role_permissions', db.DEFAULT_PERMISSIONS || {});
  const updated = {
    ...current,
    admin: { ...current.admin, ...perms.admin, manage_users: false, manage_roles: false },
    security: { ...current.security, ...perms.security, manage_users: false, manage_roles: false },
    super_admin: db.DEFAULT_PERMISSIONS.super_admin,
  };

  setSetting('role_permissions', updated);

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_ROLE_PERMISSIONS',
    targetTable: 'settings',
    detail: { admin: updated.admin, security: updated.security },
    ipAddress: req.ip,
  });

  res.json({ success: true, message: 'Matriks hak akses role berhasil disimpan.', data: updated });
});

/**
 * GET /api/settings/system (super_admin only)
 */
router.get('/system', requireRole('super_admin'), (_req, res) => {
  let dbSize = '-';
  try {
    const stat = fs.statSync(db.DB_PATH);
    dbSize = `${(stat.size / 1024).toFixed(1)} KB`;
  } catch { /* ignore */ }

  const totalUsers = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const totalLaporan = db.prepare('SELECT COUNT(*) as c FROM laporan').get().c;
  const totalFotos = db.prepare('SELECT COUNT(*) as c FROM foto_laporan').get().c;

  res.json({
    success: true,
    data: {
      version: '2.0.0',
      database: 'SQLite (WAL Mode)',
      dbSize,
      totalUsers,
      totalLaporan,
      totalFotos,
    },
  });
});

/**
 * GET /api/settings/backup (super_admin only)
 */
router.get('/backup', requireRole('super_admin'), (req, res) => {
  if (!fs.existsSync(db.DB_PATH)) {
    return res.status(404).json({ success: false, message: 'File database tidak ditemukan.' });
  }

  auditLog({
    userId: req.user.id,
    action: 'BACKUP_DB',
    targetTable: 'settings',
    ipAddress: req.ip,
  });

  res.download(db.DB_PATH, `backup-security-transbanyumas-${new Date().toISOString().slice(0, 10)}.db`);
});

module.exports = router;
