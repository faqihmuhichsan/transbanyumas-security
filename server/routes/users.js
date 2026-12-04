/**
 * User management routes
 * - Write operations (Create/Edit/Delete/Reset Password/Toggle Active): super_admin ONLY
 * - Read Security roster: admin (security role only) & super_admin (all roles)
 */
const express = require('express');
const { validationResult } = require('express-validator');
const router = express.Router();

const User = require('../models/User');
const { hashPassword } = require('../utils/hash');
const { auditLog } = require('../utils/logger');
const authenticate = require('../middleware/auth');
const { requireRole } = require('../middleware/role');
const { createUserRules, updateUserRules } = require('../middleware/validator');

router.use(authenticate);

/**
 * GET /api/users
 * - super_admin: sees all users (super_admin, admin, security)
 * - admin: sees ONLY security officers (read-only monitoring)
 */
router.get('/', requireRole('super_admin', 'admin'), (req, res) => {
  const { page = 1, limit = 100, search, role } = req.query;
  const effectiveRole = req.user.role === 'admin' ? 'security' : role;

  const result = User.findAll({
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 100,
    search,
    role: effectiveRole,
  });

  res.json({ success: true, ...result });
});

/**
 * GET /api/users/:id
 * Get user detail
 */
router.get('/:id', requireRole('super_admin', 'admin'), (req, res) => {
  const user = User.findById(parseInt(req.params.id, 10));

  if (!user) {
    return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
  }

  if (req.user.role === 'admin' && user.role !== 'security') {
    return res.status(403).json({ success: false, message: 'Akses ditolak. Admin hanya dapat melihat data petugas security.' });
  }

  res.json({ success: true, data: user });
});

/**
 * POST /api/users
 * Create a new user (super_admin only)
 */
router.post('/', requireRole('super_admin'), (req, _res, next) => {
  // Normalize camelCase / snake_case fields before validation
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

  const { username, password, nama_lengkap, role, no_hp, koridor_default } = req.body;

  const existing = User.findByUsername(username);
  if (existing) {
    return res.status(409).json({ success: false, message: 'Username sudah digunakan.' });
  }

  const password_hash = hashPassword(password);
  const user = User.create({ username, password_hash, nama_lengkap, role, no_hp, koridor_default });

  auditLog({
    userId: req.user.id,
    action: 'CREATE_USER',
    targetTable: 'users',
    targetId: user.id,
    detail: { username, role: role || 'security' },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: 'User berhasil dibuat.',
    data: user,
  });
});

/**
 * PUT /api/users/:id
 * Update user (super_admin only)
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

  const { nama_lengkap, role, no_hp, koridor_default } = req.body;

  // Prevent demoting the last active super_admin
  if (existing.role === 'super_admin' && role && role !== 'super_admin' && User.countSuperAdmins() <= 1) {
    return res.status(400).json({ success: false, message: 'Tidak dapat menurunkan role Super Admin terakhir.' });
  }

  const updated = User.update(id, { nama_lengkap, role, no_hp, koridor_default });

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_USER',
    targetTable: 'users',
    targetId: id,
    detail: { username: existing.username, nama_lengkap, role, no_hp, koridor_default },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'User berhasil diperbarui.',
    data: updated,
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
  });

  res.json({
    success: true,
    message: `User "${existing.username}" berhasil dihapus permanen.`,
  });
});

/**
 * PUT /api/users/:id/reset-password
 * Reset user password (super_admin only)
 */
router.put('/:id/reset-password', requireRole('super_admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = User.findById(id);

  if (!existing) {
    return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
  }

  const newPass = req.body.password_baru || req.body.password;
  if (!newPass || newPass.length < 6) {
    return res.status(400).json({ success: false, message: 'Password baru minimal 6 karakter.' });
  }

  const newHash = hashPassword(newPass);
  User.updatePassword(id, newHash);

  auditLog({
    userId: req.user.id,
    action: 'RESET_PASSWORD',
    targetTable: 'users',
    targetId: id,
    detail: { username: existing.username },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Password berhasil direset.',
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
  });

  res.json({
    success: true,
    message: updated.is_active ? 'User berhasil diaktifkan.' : 'User berhasil dinonaktifkan.',
    data: updated,
  });
});

module.exports = router;
