/**
 * Laporan (Patrol Report) routes
 */
const express = require('express');
const { validationResult } = require('express-validator');
const router = express.Router();

const Laporan = require('../models/Laporan');
const User = require('../models/User');
const { auditLog } = require('../utils/logger');
const { hasPermission } = require('../utils/permissions');
const authenticate = require('../middleware/auth');
const { requirePermission } = require('../middleware/role');
const { createLaporanRules } = require('../middleware/validator');

router.use(authenticate);

/**
 * GET /api/laporan/stats/today
 */
router.get('/stats/today', (req, res) => {
  const { koridor, tanggal } = req.query;
  const stats = Laporan.getStats({ koridor, tanggal });
  res.json({ success: true, data: stats });
});

/**
 * GET /api/laporan/stats/trend
 * Analitik tren beberapa bulan terakhir
 */
router.get('/stats/trend', (req, res) => {
  const trend = Laporan.getTrends({ months: req.query.months || 6 });
  res.json({ success: true, data: trend });
});

/**
 * GET /api/laporan/stats/monthly
 */
router.get('/stats/monthly', (req, res) => {
  const { bulan, tahun, koridor } = req.query;
  const stats = Laporan.getRekapBulanan({ bulan, tahun, koridor });
  res.json({ success: true, data: stats });
});

/**
 * GET /api/laporan/export/csv
 */
router.get('/export/csv', requirePermission('export_reports'), (req, res) => {
  const { koridor, shift, status, tanggal_mulai, tanggal_selesai, user_id } = req.query;
  const effectiveUserId = hasPermission(req.user, 'view_all_reports')
    ? (user_id ? parseInt(user_id, 10) : undefined)
    : req.user.id;

  const result = Laporan.findAll({
    page: 1,
    limit: 100000,
    koridor,
    shift,
    status,
    tanggal_mulai,
    tanggal_selesai,
    user_id: effectiveUserId,
  });

  const headers = [
    'ID', 'Petugas', 'Username', 'No HP', 'Koridor', 'Shift', 'Jam Shift', 'Titik',
    'Status', 'Kondisi', 'Prioritas', 'Catatan',
    'GPS Lat', 'GPS Lng', 'Link Google Maps', 'Jumlah Foto',
    'Tindak Lanjut', 'Catatan Tindak Lanjut', 'Waktu Patroli',
  ];

  const rows = result.data.map(r => {
    const mapsUrl = (r.gps_lat && !r.gps_dilewati)
      ? `https://www.google.com/maps?q=${r.gps_lat},${r.gps_lng}`
      : '-';
    return [
      r.id,
      `"${(r.nama_lengkap || '').replace(/"/g, '""')}"`,
      `"${(r.username || '').replace(/"/g, '""')}"`,
      `"${(r.no_hp_petugas || '').replace(/"/g, '""')}"`,
      `"${(r.koridor || '').replace(/"/g, '""')}"`,
      `"${(r.shift || '').replace(/"/g, '""')}"`,
      `"${(r.jam_shift || '').replace(/"/g, '""')}"`,
      `"${(r.titik || '').replace(/"/g, '""')}"`,
      r.status,
      `"${(r.kondisi || '').replace(/"/g, '""')}"`,
      r.prioritas,
      `"${(r.catatan || '').replace(/"/g, '""')}"`,
      r.gps_lat || '',
      r.gps_lng || '',
      `"${mapsUrl}"`,
      r.jumlah_foto || (r.fotos ? r.fotos.length : 0),
      r.tindak_lanjut_status || 'belum',
      `"${(r.tindak_lanjut_catatan || '').replace(/"/g, '""')}"`,
      r.waktu_patroli,
    ].join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename=laporan-patroli-${new Date().toISOString().slice(0, 10)}.csv`);
  res.send('\uFEFF' + csv);
});

/**
 * GET /api/laporan
 */
router.get('/', (req, res) => {
  const {
    page = 1, limit = 50, koridor, shift, status, tindak_lanjut,
    tanggal_mulai, tanggalDari, tanggal_selesai, tanggalSampai,
    user_id, petugas, search,
  } = req.query;

  let filteredUserId = user_id ? parseInt(user_id, 10) : (petugas ? parseInt(petugas, 10) : undefined);
  if (Number.isNaN(filteredUserId)) filteredUserId = undefined;

  if (!hasPermission(req.user, 'view_all_reports')) {
    filteredUserId = req.user.id;
  }

  const result = Laporan.findAll({
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 50,
    koridor,
    shift,
    status,
    tindak_lanjut,
    tanggal_mulai: tanggal_mulai || tanggalDari,
    tanggal_selesai: tanggal_selesai || tanggalSampai,
    user_id: filteredUserId,
    search,
  });

  res.json({ success: true, ...result });
});

/**
 * GET /api/laporan/:id
 */
router.get('/:id', (req, res) => {
  const laporan = Laporan.findById(parseInt(req.params.id, 10));

  if (!laporan) {
    return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan.' });
  }

  if (!hasPermission(req.user, 'view_all_reports') && laporan.user_id !== req.user.id) {
    return res.status(403).json({ success: false, message: 'Akses ditolak.' });
  }

  res.json({ success: true, data: laporan });
});

/**
 * POST /api/laporan
 */
router.post('/', requirePermission('submit_patrol'), createLaporanRules, (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ success: false, message: errors.array()[0]?.msg || 'Validasi gagal.', errors: errors.array() });
  }

  const {
    koridor, shift, jam_shift, titik, items_cek,
    status, kondisi, prioritas, catatan,
    gps_lat, gps_lng, gps_akurasi, gps_dilewati,
    waktu_patroli, fotos,
  } = req.body;

  const currentUser = User.findById(req.user.id);

  const data = {
    user_id: req.user.id,
    petugas_nama: currentUser ? currentUser.nama_lengkap : req.user.username,
    petugas_username: req.user.username,
    koridor, shift, jam_shift, titik, items_cek,
    status, kondisi, prioritas, catatan,
    gps_lat, gps_lng, gps_akurasi, gps_dilewati,
    waktu_patroli,
  };

  const laporan = Laporan.create(data, fotos || []);

  auditLog({
    userId: req.user.id,
    action: 'CREATE_LAPORAN',
    targetTable: 'laporan',
    targetId: laporan.id,
    detail: { koridor, shift, titik, status: status || 'aman' },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: 'Laporan berhasil dibuat.',
    data: laporan,
  });
});

/**
 * PUT /api/laporan/:id/tindak-lanjut
 * Supervisor / Super Admin verifies or updates follow-up on findings
 */
router.put('/:id/tindak-lanjut', requirePermission('verify_reports'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = Laporan.findById(id);
  if (!existing) {
    return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan.' });
  }

  const { status, catatan } = req.body;
  const allowed = ['belum', 'proses', 'selesai'];
  const cleanStatus = allowed.includes(status) ? status : 'selesai';
  const currentUser = User.findById(req.user.id);
  const oleh = currentUser ? `${currentUser.nama_lengkap} (${currentUser.role})` : req.user.username;

  const updated = Laporan.updateTindakLanjut(id, {
    status: cleanStatus,
    catatan,
    oleh,
  });

  auditLog({
    userId: req.user.id,
    action: 'UPDATE_LAPORAN',
    targetTable: 'laporan',
    targetId: id,
    detail: { tindak_lanjut_status: cleanStatus, catatan },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Status tindak lanjut berhasil diperbarui.',
    data: updated,
  });
});

/**
 * DELETE /api/laporan/:id
 * Delete laporan (super_admin ONLY by default)
 */
router.delete('/:id', requirePermission('delete_reports'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const laporan = Laporan.findById(id);

  if (!laporan) {
    return res.status(404).json({ success: false, message: 'Laporan tidak ditemukan.' });
  }

  Laporan.delete(id);

  auditLog({
    userId: req.user.id,
    action: 'DELETE_LAPORAN',
    targetTable: 'laporan',
    targetId: id,
    detail: { koridor: laporan.koridor, titik: laporan.titik },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: 'Laporan berhasil dihapus.',
  });
});

module.exports = router;
