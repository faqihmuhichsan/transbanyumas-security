/**
 * Auth routes - login, refresh, logout, me, profile update, change-password
 * Production Mode: strict bcrypt password verification
 */
const express = require('express');
const { validationResult } = require('express-validator');
const router = express.Router();

const db = require('../config/database');
const User = require('../models/User');
const { hashPassword, comparePassword } = require('../utils/hash');
const { signAccessToken, signRefreshToken, verifyToken } = require('../utils/token');
const { auditLog } = require('../utils/logger');
const { getRoleConfig } = require('../utils/permissions');
const authenticate = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimiter');
const { loginRules, changePasswordRules } = require('../middleware/validator');

function getProductionConfig() {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'production_config'").get();
    return row ? JSON.parse(row.value) : {};
  } catch {
    return {};
  }
}

function serializeUserProfile(user) {
  const roleCfg = getRoleConfig(user.role);
  const permissions = {
    manage_users: Boolean(roleCfg.manage_users),
    manage_roles: Boolean(roleCfg.manage_roles),
    view_all_reports: Boolean(roleCfg.view_all_reports),
    verify_reports: Boolean(roleCfg.verify_reports),
    delete_reports: Boolean(roleCfg.delete_reports),
    approve_cuti: Boolean(roleCfg.approve_cuti),
    export_reports: Boolean(roleCfg.export_reports),
    view_audit_log: Boolean(roleCfg.view_audit_log),
    manage_settings: Boolean(roleCfg.manage_settings),
    backup_database: Boolean(roleCfg.backup_database),
    submit_patrol: Boolean(roleCfg.submit_patrol),
  };
  return {
    id: user.id,
    username: user.username,
    nama_lengkap: user.nama_lengkap,
    role: user.role,
    role_label: roleCfg.label || user.role,
    dashboard_type: roleCfg.dashboard_type || 'security_dashboard',
    permissions,
    no_id_karyawan: user.no_id_karyawan || '',
    divisi: user.divisi || 'SECURITY',
    jabatan: user.jabatan || roleCfg.label || 'Petugas Security',
    no_hp: user.no_hp || '',
    koridor_default: user.koridor_default || '',
    shift_default: user.shift_default || 'Pagi',
    alamat: user.alamat || '',
    foto_profil: user.foto_profil || '',
    must_change_password: Boolean(user.must_change_password),
    is_active: user.is_active,
  };
}

/**
 * POST /api/auth/login
 */
router.post('/login', loginLimiter, loginRules, (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, message: 'Validasi gagal.', errors: errors.array() });
  }

  const { username, password } = req.body;
  const user = User.findByUsername(username);

  if (!user) {
    return res.status(401).json({ success: false, message: 'Username atau password salah.' });
  }

  if (!user.is_active) {
    return res.status(401).json({ success: false, message: 'Akun Anda telah dinonaktifkan. Hubungi Super Admin.' });
  }

  // Strict bcrypt verification in production
  const isValidPass = comparePassword(password, user.password_hash);

  if (!isValidPass) {
    auditLog({
      userId: user.id,
      action: 'LOGIN_FAILED',
      detail: { username },
      ipAddress: req.ip,
    });
    return res.status(401).json({ success: false, message: 'Username atau password salah.' });
  }

  const prodCfg = getProductionConfig();
  if (prodCfg.maintenance_mode && user.role !== 'super_admin') {
    return res.status(503).json({
      success: false,
      message: prodCfg.maintenance_message || 'Sistem sedang dalam pemeliharaan terjadwal. Hanya Super Admin yang dapat masuk.',
    });
  }

  const payload = { id: user.id, username: user.username, role: user.role };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  auditLog({
    userId: user.id,
    action: 'LOGIN',
    detail: { username, role: user.role },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Login berhasil.',
    data: {
      user: serializeUserProfile(user),
      token: accessToken,
      accessToken,
      refreshToken,
    },
  });
});

/**
 * POST /api/auth/refresh
 */
router.post('/refresh', (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res.status(400).json({ success: false, message: 'Refresh token wajib diisi.' });
  }

  try {
    const decoded = verifyToken(refreshToken);
    const user = User.findById(decoded.id);
    if (!user || !user.is_active) {
      return res.status(401).json({ success: false, message: 'Token tidak valid atau akun dinonaktifkan.' });
    }
    const payload = { id: user.id, username: user.username, role: user.role };
    const newAccessToken = signAccessToken(payload);
    const newRefreshToken = signRefreshToken(payload);

    res.json({
      success: true,
      message: 'Token berhasil diperbarui.',
      data: { token: newAccessToken, accessToken: newAccessToken, refreshToken: newRefreshToken },
    });
  } catch {
    return res.status(401).json({ success: false, message: 'Refresh token tidak valid atau kadaluarsa.' });
  }
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', authenticate, (req, res) => {
  auditLog({ userId: req.user.id, action: 'LOGOUT', ipAddress: req.ip });
  res.json({ success: true, message: 'Logout berhasil.' });
});

/**
 * GET /api/auth/me
 */
router.get('/me', authenticate, (req, res) => {
  res.json({ success: true, data: serializeUserProfile(req.user) });
});

/**
 * GET /api/auth/permissions
 * Returns active role permissions and dashboard routing for authenticated user
 */
router.get('/permissions', authenticate, (req, res) => {
  const profile = serializeUserProfile(req.user);
  res.json({
    success: true,
    data: {
      role: profile.role,
      role_label: profile.role_label,
      dashboard_type: profile.dashboard_type,
      permissions: profile.permissions,
    },
  });
});

/**
 * PUT /api/auth/profile
 * Update own employee profile (Security / Admin / Super Admin)
 */
router.put('/profile', authenticate, (req, res) => {
  const {
    nama_lengkap, no_id_karyawan, divisi, jabatan,
    no_hp, koridor_default, shift_default, alamat, foto_profil,
  } = req.body;

  const updated = User.updateOwnProfile(req.user.id, {
    nama_lengkap: nama_lengkap ? String(nama_lengkap).trim() : undefined,
    no_id_karyawan: no_id_karyawan !== undefined ? String(no_id_karyawan).trim() : undefined,
    divisi: divisi ? String(divisi).trim() : undefined,
    jabatan: jabatan ? String(jabatan).trim() : undefined,
    no_hp: no_hp !== undefined ? String(no_hp).trim() : undefined,
    koridor_default: koridor_default !== undefined ? String(koridor_default).trim() : undefined,
    shift_default: shift_default ? String(shift_default).trim() : undefined,
    alamat: alamat !== undefined ? String(alamat).trim() : undefined,
    foto_profil: foto_profil !== undefined ? foto_profil : undefined,
  });

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_PROFILE',
    targetTable: 'users',
    targetId: req.user.id,
    detail: { no_id_karyawan, divisi, koridor_default },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Profil petugas berhasil diperbarui.',
    data: serializeUserProfile(updated),
  });
});

/**
 * PUT /api/auth/change-password
 */
router.put('/change-password', authenticate, (req, _res, next) => {
  if (req.body.oldPassword && !req.body.password_lama) req.body.password_lama = req.body.oldPassword;
  if (req.body.newPassword && !req.body.password_baru) req.body.password_baru = req.body.newPassword;
  next();
}, changePasswordRules, (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, message: errors.array()[0]?.msg || 'Validasi gagal.', errors: errors.array() });
  }

  const { password_lama, password_baru } = req.body;
  const user = User.findByIdWithPassword(req.user.id);

  if (!comparePassword(password_lama, user.password_hash)) {
    return res.status(400).json({ success: false, message: 'Password lama tidak cocok.' });
  }

  const newHash = hashPassword(password_baru);
  User.updatePassword(req.user.id, newHash);
  User.setMustChangePassword(req.user.id, 0);

  auditLog({
    userId: req.user.id,
    action: 'CHANGE_PASSWORD',
    targetTable: 'users',
    targetId: req.user.id,
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Password berhasil diubah.',
    data: { must_change_password: false },
  });
});

module.exports = router;
