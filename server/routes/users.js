/**
 * User management routes
 * - Write operations (Create/Edit/Delete/Reset Password/Toggle Active): Super Admin ONLY
 * - Read field officer roster: Admin Panel monitoring roles (non-admin-panel users only) & Super Admin (all users)
 */
const express = require('express');
const { validationResult } = require('express-validator');
const router = express.Router();

const db = require('../config/database');
const User = require('../models/User');
const { hashPassword } = require('../utils/hash');
const { auditLog } = require('../utils/logger');
const { getRolePermissionsMap, hasPermission, isAdminPanelRole } = require('../utils/permissions');
const authenticate = require('../middleware/auth');
const { requireRole, requireAdminPanel } = require('../middleware/role');
const { createUserRules, updateUserRules } = require('../middleware/validator');

router.use(authenticate);

function getDefaultResetPassword() {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'production_config'").get();
    const cfg = row ? JSON.parse(row.value) : {};
    return String(cfg.reset_password_default || db.DEFAULT_PRODUCTION_CONFIG.reset_password_default || 'Banyumas#2026').trim();
  } catch {
    return 'Banyumas#2026';
  }
}

/**
 * CSV import may contain a role code ("security") or the human role name
 * ("Petugas Security"). Match either form against the role matrix.
 */
function normalizeRoleText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function resolveImportRoleKey(value, roleMap) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (roleMap[raw]) return raw;

  const wanted = normalizeRoleText(raw);
  if (!wanted) return '';

  for (const [key, cfg] of Object.entries(roleMap)) {
    if (normalizeRoleText(key) === wanted) return key;
    if (cfg && normalizeRoleText(cfg.label) === wanted) return key;
  }
  return '';
}

/**
 * GET /api/users
 * - super_admin (manage_users): sees all users across all configured roles
 * - other admin_panel roles: sees ONLY non-admin-panel (field/security) officers (read-only)
 */
router.get('/', requireAdminPanel(), (req, res) => {
  const { page = 1, limit = 100, search, role } = req.query;
  const canManageAll = req.user.role === 'super_admin' || hasPermission(req.user, 'manage_users');

  if (canManageAll) {
    const result = User.findAll({
      page: parseInt(page, 10) || 1,
      limit: parseInt(limit, 10) || 100,
      search,
      role,
    });
    return res.json({ success: true, ...result });
  }

  const roleMap = getRolePermissionsMap();
  const fieldRoles = Object.entries(roleMap)
    .filter(([, cfg]) => cfg.dashboard_type !== 'admin_panel')
    .map(([k]) => k);

  const allowedRoles = role ? (fieldRoles.includes(role) ? [role] : []) : fieldRoles;
  const result = User.findAll({
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 100,
    search,
    roles: allowedRoles,
  });

  res.json({ success: true, ...result });
});

/**
 * GET /api/users/:id
 */
router.get('/:id', requireAdminPanel(), (req, res) => {
  const user = User.findById(parseInt(req.params.id, 10));

  if (!user) {
    return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
  }

  const canManageAll = req.user.role === 'super_admin' || hasPermission(req.user, 'manage_users');
  if (!canManageAll && isAdminPanelRole(user.role)) {
    return res.status(403).json({ success: false, message: 'Akses ditolak. Anda hanya dapat melihat data petugas lapangan.' });
  }

  res.json({ success: true, data: user });
});

/**
 * POST /api/users
 * Create a new user (super_admin only)
 */
router.post('/', requireRole('super_admin'), (req, _res, next) => {
  if (req.body.nama && !req.body.nama_lengkap) req.body.nama_lengkap = req.body.nama;
  if (req.body.noHp !== undefined && req.body.no_hp === undefined) req.body.no_hp = req.body.noHp;
  if (req.body.koridor !== undefined && req.body.koridor_default === undefined) req.body.koridor_default = req.body.koridor;
  next();
}, createUserRules, (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: errors.array()[0]?.msg || 'Validasi gagal.',
      errors: errors.array(),
    });
  }

  const {
    username, password, nama_lengkap, role,
    no_id_karyawan, divisi, jabatan, no_hp, koridor_default, shift_default,
  } = req.body;

  const roleMap = getRolePermissionsMap();
  if (!roleMap[role]) {
    return res.status(400).json({
      success: false,
      message: `Role "${role}" belum terdaftar. Buat role tersebut terlebih dahulu di menu Kelola Role & Hak Akses.`,
    });
  }

  const existing = User.findByUsername(username);
  if (existing) {
    return res.status(409).json({ success: false, message: 'Username sudah digunakan.' });
  }

  const password_hash = hashPassword(password);
  const user = User.create({
    username, password_hash, nama_lengkap, role,
    no_id_karyawan, divisi, jabatan, no_hp, koridor_default, shift_default,
  });

  // Bulk import may create accounts with the shared temporary password.
  // Flag them so the owner must set a personal password after first login.
  const mustChange = req.body.must_change_password === true;
  if (mustChange) User.setMustChangePassword(user.id, 1);

  auditLog({
    userId: req.user.id,
    action: 'CREATE_USER',
    targetTable: 'users',
    targetId: user.id,
    detail: { username, role, must_change_password: mustChange },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.status(201).json({
    success: true,
    message: 'User berhasil dibuat.',
    data: user,
  });
});

/**
 * PUT /api/users/:id
 * Update user and optionally update password (super_admin only)
 */
router.put('/:id', requireRole('super_admin'), (req, _res, next) => {
  if (req.body.nama && !req.body.nama_lengkap) req.body.nama_lengkap = req.body.nama;
  if (req.body.noHp !== undefined && req.body.no_hp === undefined) req.body.no_hp = req.body.noHp;
  if (req.body.koridor !== undefined && req.body.koridor_default === undefined) req.body.koridor_default = req.body.koridor;
  next();
}, updateUserRules, (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: errors.array()[0]?.msg || 'Validasi gagal.',
      errors: errors.array(),
    });
  }

  const id = parseInt(req.params.id, 10);
  const existing = User.findById(id);

  if (!existing) {
    return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
  }

  const { nama_lengkap, role, password, no_id_karyawan, divisi, jabatan, no_hp, koridor_default, shift_default } = req.body;

  if (role) {
    const roleMap = getRolePermissionsMap();
    if (!roleMap[role]) {
      return res.status(400).json({
        success: false,
        message: `Role "${role}" tidak ditemukan.`,
      });
    }
  }

  // Prevent demoting the last active super_admin
  if (existing.role === 'super_admin' && role && role !== 'super_admin' && User.countSuperAdmins() <= 1) {
    return res.status(400).json({ success: false, message: 'Tidak dapat menurunkan role Super Admin terakhir.' });
  }

  const updated = User.update(id, { nama_lengkap, role, no_id_karyawan, divisi, jabatan, no_hp, koridor_default, shift_default });

  let passwordChanged = false;
  if (password && String(password).length >= 6) {
    User.updatePassword(id, hashPassword(String(password)));
    passwordChanged = true;
  }

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_USER',
    targetTable: 'users',
    targetId: id,
    detail: { username: existing.username, nama_lengkap, role, no_hp, koridor_default, passwordChanged },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: passwordChanged ? 'Data user & password baru berhasil diperbarui.' : 'User berhasil diperbarui.',
    data: updated,
  });
});

/**
 * POST /api/users/import
 * Bulk create users from a parsed CSV/Excel import (super_admin only).
 * Every row is validated with the same rules as single-user creation.
 * Rows without a password use the company temporary password and are flagged
 * must_change_password so the officer sets a personal password on first login.
 */
router.post('/import', requireRole('super_admin'), (req, res) => {
  const rows = Array.isArray(req.body && req.body.users) ? req.body.users : null;

  if (!rows) {
    return res.status(400).json({ success: false, message: 'Data import tidak valid. Kirim daftar "users".' });
  }
  if (rows.length === 0) {
    return res.status(400).json({ success: false, message: 'Tidak ada baris yang diimpor.' });
  }
  if (rows.length > 500) {
    return res.status(400).json({ success: false, message: 'Maksimal 500 baris per import.' });
  }

  const roleMap = getRolePermissionsMap();
  const defaultPassword = getDefaultResetPassword();
  const created = [];
  const skipped = [];
  const seenUsernames = new Set();

  rows.forEach((raw, index) => {
    const row = raw && typeof raw === 'object' ? raw : {};
    const username = String(row.username || '').trim();
    const nama = String(row.nama_lengkap || row.nama || '').trim();
    const roleInput = String(row.role || row.kode_role || '').trim();
    const role = resolveImportRoleKey(roleInput, roleMap);
    const password = String(row.password || '').trim();
    const no_hp = String(row.no_hp || row.noHp || '').trim();
    const koridor_default = String(row.koridor_default || row.koridor || '').trim();
    const no_id_karyawan = String(row.no_id_karyawan || '').trim();
    const divisi = String(row.divisi || '').trim();
    const jabatan = String(row.jabatan || '').trim();
    const shift_default = String(row.shift_default || '').trim();
    const line = Number(row.line) || index + 2;

    const skip = (reason) => skipped.push({ line, username, nama_lengkap: nama, role: role || roleInput, role_input: roleInput, reason });

    if (!username) return skip('Username wajib diisi.');
    if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) return skip('Username 3-50 karakter, hanya huruf/angka/underscore.');
    if (!nama || nama.length < 2) return skip('Nama lengkap wajib diisi (min. 2 karakter).');
    if (nama.length > 100) return skip('Nama lengkap maksimal 100 karakter.');
    if (!roleInput) return skip('Role wajib diisi.');
    if (!role) return skip(`Role "${roleInput}" tidak dikenali. Gunakan kode role (mis. security) atau nama role persis seperti di Kelola Role.`);
    if (password && password.length < 6) return skip('Password minimal 6 karakter.');
    if (no_hp.length > 25) return skip('Nomor HP maksimal 25 karakter.');
    if (koridor_default.length > 100) return skip('Koridor maksimal 100 karakter.');

    const usernameKey = username.toLowerCase();
    if (seenUsernames.has(usernameKey)) return skip('Username duplikat di dalam file.');
    seenUsernames.add(usernameKey);
    if (User.findByUsername(username)) return skip('Username sudah digunakan.');

    try {
      const user = User.create({
        username,
        password_hash: hashPassword(password || defaultPassword),
        nama_lengkap: nama,
        role,
        no_id_karyawan: no_id_karyawan || null,
        divisi: divisi || null,
        jabatan: jabatan || null,
        no_hp: no_hp || null,
        koridor_default: koridor_default || null,
        shift_default: shift_default || null,
      });

      const usedTemporaryPassword = !password;
      if (usedTemporaryPassword) User.setMustChangePassword(user.id, 1);

      created.push({
        id: user.id,
        username: user.username,
        nama_lengkap: user.nama_lengkap,
        role: user.role,
        must_change_password: usedTemporaryPassword,
      });
    } catch (err) {
      skip(`Gagal menyimpan: ${err.message || 'kesalahan database'}`);
    }
  });

  auditLog({
    userId: req.user.id,
    action: 'IMPORT_USERS',
    targetTable: 'users',
    targetId: null,
    detail: {
      total: rows.length,
      created: created.length,
      skipped: skipped.length,
      default_password_used: created.some(u => u.must_change_password),
    },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  const message = created.length
    ? `${created.length} akun berhasil dibuat${skipped.length ? `, ${skipped.length} baris dilewati` : ''}.`
    : 'Tidak ada akun yang dibuat. Periksa alasan pada setiap baris.';

  res.status(created.length ? 201 : 200).json({
    success: created.length > 0,
    message,
    data: {
      total: rows.length,
      created_count: created.length,
      skipped_count: skipped.length,
      created,
      skipped,
      temporary_password: defaultPassword,
    },
  });
});

/**
 * DELETE /api/users/:id
 * Permanently delete user while keeping patrol report history (super_admin only)
 */
router.delete('/:id', requireRole('super_admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = User.findById(id);

  if (!existing) {
    return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
  }

  if (id === req.user.id) {
    return res.status(400).json({ success: false, message: 'Tidak dapat menghapus akun Anda sendiri yang sedang login.' });
  }

  if (existing.role === 'super_admin' && User.countSuperAdmins() <= 1) {
    return res.status(400).json({ success: false, message: 'Tidak dapat menghapus satu-satunya Super Admin aktif.' });
  }

  const deleted = User.delete(id);
  if (!deleted) {
    return res.status(500).json({ success: false, message: 'Gagal menghapus user dari database.' });
  }

  auditLog({
    userId: req.user.id,
    action: 'DELETE_USER',
    targetTable: 'users',
    targetId: id,
    detail: { username: existing.username, role: existing.role },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: `User "${existing.username}" berhasil dihapus permanen.`,
  });
});

/**
 * PUT /api/users/:id/reset-password
 * Reset user password to the company default temporary password (or a custom one).
 * Available to Super Admin and Admin Panel roles (Admin may not reset a Super Admin account).
 * The account is flagged so the owner must change the password after logging in.
 */
router.put('/:id/reset-password', requireAdminPanel(), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = User.findById(id);

  if (!existing) {
    return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
  }

  if (req.user.role !== 'super_admin' && existing.role === 'super_admin') {
    return res.status(403).json({ success: false, message: 'Hanya Super Admin yang dapat mereset sandi akun Super Admin.' });
  }

  const useDefault = req.body.use_default_password === true || (!req.body.password && !req.body.password_baru);
  const newPass = String(useDefault ? getDefaultResetPassword() : (req.body.password_baru || req.body.password || '')).trim();

  if (!newPass || newPass.length < 6) {
    return res.status(400).json({ success: false, message: 'Password baru minimal 6 karakter.' });
  }

  // A password typed directly by the admin is final; a shared temporary
  // password must still be replaced by the officer after login.
  const mustChange = useDefault || req.body.must_change_password !== false ? 1 : 0;

  User.updatePassword(id, hashPassword(newPass));
  User.setMustChangePassword(id, mustChange);

  auditLog({
    userId: req.user.id,
    action: 'RESET_PASSWORD',
    targetTable: 'users',
    targetId: id,
    detail: { username: existing.username, use_default_password: useDefault, must_change_password: !!mustChange },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: useDefault
      ? 'Sandi sementara berhasil direset. Petugas wajib menggantinya setelah login.'
      : 'Password baru berhasil disimpan.',
    data: {
      temporary_password: newPass,
      must_change_password: !!mustChange,
    },
  });
});

/**
 * PUT /api/users/:id/toggle-active
 * Activate or deactivate a user (super_admin only)
 */
router.put('/:id/toggle-active', requireRole('super_admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = User.findById(id);

  if (!existing) {
    return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
  }

  if (id === req.user.id) {
    return res.status(400).json({ success: false, message: 'Tidak dapat menonaktifkan akun sendiri.' });
  }

  if (existing.role === 'super_admin' && existing.is_active === 1 && User.countSuperAdmins() <= 1) {
    return res.status(400).json({ success: false, message: 'Tidak dapat menonaktifkan Super Admin terakhir.' });
  }

  const updated = User.toggleActive(id);

  auditLog({
    userId: req.user.id,
    action: updated.is_active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
    targetTable: 'users',
    targetId: id,
    detail: { username: existing.username, is_active: updated.is_active },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({
    success: true,
    message: updated.is_active ? 'User berhasil diaktifkan.' : 'User berhasil dinonaktifkan.',
    data: updated,
  });
});

module.exports = router;
