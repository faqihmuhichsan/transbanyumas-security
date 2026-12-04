/**
 * Audit Log Routes
 * Restricted strictly to Super Admin
 */
const express = require('express');
const router = express.Router();
const AuditLog = require('../models/AuditLog');
const authenticate = require('../middleware/auth');
const { requireRole } = require('../middleware/role');

router.use(authenticate);
router.use(requireRole('super_admin'));

router.get('/', (req, res) => {
  const {
    page = 1,
    limit = 50,
    user_id,
    user,
    action,
    aksi,
    tanggal_mulai,
    tanggalDari,
    tanggal_selesai,
    tanggalSampai,
  } = req.query;

  const result = AuditLog.findAll({
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 50,
    user_id: user_id ? parseInt(user_id, 10) : undefined,
    username: user,
    action: action || aksi,
    tanggal_mulai: tanggal_mulai || tanggalDari,
    tanggal_selesai: tanggal_selesai || tanggalSampai,
  });

  res.json({ success: true, ...result });
});

module.exports = router;
