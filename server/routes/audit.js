/**
 * Audit Log Routes - Detailed Security Forensics & Export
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
    page = 1, limit = 100, user_id, user, action, aksi,
    tanggal_mulai, tanggalDari, tanggal_selesai, tanggalSampai,
  } = req.query;

  const result = AuditLog.findAll({
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 100,
    user_id: user_id ? parseInt(user_id, 10) : undefined,
    username: user,
    action: action || aksi,
    tanggal_mulai: tanggal_mulai || tanggalDari,
    tanggal_selesai: tanggal_selesai || tanggalSampai,
  });

  res.json({ success: true, ...result });
});

router.get('/export/csv', (req, res) => {
  const result = AuditLog.findAll({ page: 1, limit: 100000 });
  const headers = ['ID', 'Waktu', 'Nama', 'Username', 'Role', 'Aksi', 'Tabel', 'Target ID', 'Detail', 'IP Address'];
  const rows = result.data.map(l => [
    l.id,
    l.created_at,
    `"${(l.nama_lengkap || '').replace(/"/g, '""')}"`,
    `"${(l.username || '').replace(/"/g, '""')}"`,
    l.role || '-',
    l.action,
    l.target_table || '-',
    l.target_id || '-',
    `"${(l.detail || '').replace(/"/g, '""')}"`,
    l.ip_address || '-',
  ].join(','));

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename=audit-log-transbanyumas-${new Date().toISOString().slice(0, 10)}.csv`);
  res.send('\uFEFF' + [headers.join(','), ...rows].join('\n'));
});

module.exports = router;
