/**
 * Routes Pengajuan Cuti / Izin / Tukar Shift / Tukar Libur / Long Shift / Umumnya
 * PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */
const express = require('express');
const router = express.Router();

const Cuti = require('../models/Cuti');
const User = require('../models/User');
const { auditLog } = require('../utils/logger');
const { hasPermission } = require('../utils/permissions');
const authenticate = require('../middleware/auth');
const { requirePermission } = require('../middleware/role');

const ALLOWED_JENIS = ['Izin', 'Long Shift', 'Cuti', 'Tukar Shift', 'Tukar Libur', 'Umumnya'];

router.use(authenticate);

/**
 * GET /api/cuti/rekap/bulanan
 */
router.get('/rekap/bulanan', (req, res) => {
  const { bulan, tahun, user_id } = req.query;
  const canViewAll = hasPermission(req.user, 'view_all_reports') || hasPermission(req.user, 'approve_cuti');
  const uid = canViewAll ? (user_id ? parseInt(user_id, 10) : undefined) : req.user.id;
  const rekap = Cuti.getRekapBulanan({ bulan, tahun, user_id: uid });
  res.json({ success: true, data: rekap });
});

/**
 * GET /api/cuti/export/csv
 */
router.get('/export/csv', requirePermission('export_reports'), (req, res) => {
  const { bulan, tahun, jenis, status } = req.query;
  const canViewAll = hasPermission(req.user, 'view_all_reports') || hasPermission(req.user, 'approve_cuti');
  const result = Cuti.findAll({ page: 1, limit: 100000, user_id: canViewAll ? undefined : req.user.id, bulan, tahun, jenis, status });

  const headers = [
    'ID', 'Tanggal Pengajuan', 'Nama Pemohon', 'No ID', 'Divisi',
    'Jenis Permohonan', 'Tanggal Mulai', 'Tanggal Selesai', 'Tanggal Masuk',
    'Jumlah Hari', 'Alasan', 'Pengganti Nama', 'Pengganti No ID', 'Status',
    'Disetujui Oleh', 'Catatan Approver',
  ];

  const rows = result.data.map(r => [
    r.id,
    r.tgl_pengajuan,
    `"${(r.pemohon_nama || '').replace(/"/g, '""')}"`,
    `"${(r.pemohon_no_id || '').replace(/"/g, '""')}"`,
    `"${(r.pemohon_divisi || '').replace(/"/g, '""')}"`,
    `"${r.jenis_permohonan}"`,
    r.tgl_mulai,
    r.tgl_selesai,
    r.tgl_masuk,
    r.jumlah_hari,
    `"${(r.alasan || '').replace(/"/g, '""')}"`,
    `"${(r.pengganti_nama || '-').replace(/"/g, '""')}"`,
    `"${(r.pengganti_no_id || '-').replace(/"/g, '""')}"`,
    r.status,
    `"${(r.disetujui_oleh || '-').replace(/"/g, '""')}"`,
    `"${(r.catatan_approver || '-').replace(/"/g, '""')}"`,
  ].join(','));

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename=rekap-cuti-transbanyumas-${new Date().toISOString().slice(0, 10)}.csv`);
  res.send('\uFEFF' + [headers.join(','), ...rows].join('\n'));
});

/**
 * GET /api/cuti
 */
router.get('/', (req, res) => {
  const { page = 1, limit = 100, user_id, jenis, status, bulan, tahun, search } = req.query;

  let monthNum = bulan;
  let yearNum = tahun;
  if (typeof bulan === 'string' && bulan.includes('-')) {
    const [y, m] = bulan.split('-');
    yearNum = y;
    monthNum = m;
  }

  const canViewAll = hasPermission(req.user, 'view_all_reports') || hasPermission(req.user, 'approve_cuti');
  const uid = canViewAll ? (user_id ? parseInt(user_id, 10) : undefined) : req.user.id;

  const result = Cuti.findAll({
    page: parseInt(page, 10) || 1,
    limit: parseInt(limit, 10) || 100,
    user_id: uid,
    jenis,
    status,
    bulan: monthNum,
    tahun: yearNum,
    search,
  });

  res.json({ success: true, ...result });
});

/**
 * GET /api/cuti/:id
 */
router.get('/:id', (req, res) => {
  const cuti = Cuti.findById(parseInt(req.params.id, 10));
  if (!cuti) return res.status(404).json({ success: false, message: 'Pengajuan tidak ditemukan.' });
  const canViewAll = hasPermission(req.user, 'view_all_reports') || hasPermission(req.user, 'approve_cuti');
  if (!canViewAll && cuti.user_id !== req.user.id) {
    return res.status(403).json({ success: false, message: 'Akses ditolak.' });
  }
  res.json({ success: true, data: cuti });
});

/**
 * POST /api/cuti
 */
router.post('/', (req, res) => {
  const {
    pemohon_nama,
    pemohon_no_id,
    pemohon_divisi,
    jenis_permohonan,
    tgl_pengajuan,
    tgl_mulai,
    tgl_selesai,
    tgl_masuk,
    alasan,
    pengganti_nama,
    pengganti_no_id,
    pengganti_divisi,
    kota_surat,
    pernyataan_setuju,
  } = req.body;

  if (!pemohon_nama || !pemohon_no_id || !jenis_permohonan || !tgl_pengajuan || !tgl_mulai || !tgl_masuk || !alasan) {
    return res.status(400).json({
      success: false,
      message: 'Harap lengkapi Nama, No. ID, Jenis Permohonan, Tanggal Pengajuan, Tanggal Cuti/Izin, Tanggal Masuk, dan Alasan.',
    });
  }

  if (!ALLOWED_JENIS.includes(jenis_permohonan)) {
    return res.status(400).json({ success: false, message: 'Jenis permohonan tidak valid.' });
  }

  if (!pernyataan_setuju) {
    return res.status(400).json({ success: false, message: 'Harap centang surat pernyataan tanggung jawab.' });
  }

  const created = Cuti.create({
    user_id: req.user.id,
    pemohon_nama: pemohon_nama.trim(),
    pemohon_no_id: pemohon_no_id.trim(),
    pemohon_divisi: (pemohon_divisi || 'SECURITY').trim(),
    jenis_permohonan,
    tgl_pengajuan,
    tgl_mulai,
    tgl_selesai: tgl_selesai || tgl_mulai,
    tgl_masuk,
    alasan: alasan.trim(),
    pengganti_nama: pengganti_nama ? pengganti_nama.trim() : null,
    pengganti_no_id: pengganti_no_id ? pengganti_no_id.trim() : null,
    pengganti_divisi: pengganti_divisi ? pengganti_divisi.trim() : 'SECURITY',
    kota_surat: kota_surat || 'Purwokerto',
    pernyataan_setuju: 1,
  });

  auditLog({
    userId: req.user.id,
    action: 'CREATE_CUTI',
    targetTable: 'pengajuan_cuti',
    targetId: created.id,
    detail: { jenis: jenis_permohonan, tgl_mulai, tgl_masuk },
    ipAddress: req.ip,
  });

  res.status(201).json({
    success: true,
    message: 'Formulir permohonan berhasil diajukan.',
    data: created,
  });
});

/**
 * PUT /api/cuti/:id/status (Admin / Super Admin approval)
 */
router.put('/:id/status', requirePermission('approve_cuti'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = Cuti.findById(id);
  if (!existing) return res.status(404).json({ success: false, message: 'Pengajuan tidak ditemukan.' });

  const { status, catatan_approver } = req.body;
  if (!['disetujui', 'ditolak', 'menunggu'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Status persetujuan tidak valid.' });
  }

  const approver = User.findById(req.user.id);
  const oleh = approver ? `${approver.nama_lengkap} (${approver.role === 'super_admin' ? 'HRD / Super Admin' : 'Kepala Operasional'})` : req.user.username;

  const updated = Cuti.updateStatus(id, {
    status,
    catatan_approver,
    disetujui_oleh: oleh,
  });

  auditLog({
    userId: req.user.id,
    action: 'APPROVE_CUTI',
    targetTable: 'pengajuan_cuti',
    targetId: id,
    detail: { status, pemohon: existing.pemohon_nama },
    ipAddress: req.ip,
  });

  res.json({
    success: true,
    message: `Pengajuan berhasil diubah menjadi ${status.toUpperCase()}.`,
    data: updated,
  });
});

/**
 * DELETE /api/cuti/:id
 */
router.delete('/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = Cuti.findById(id);
  if (!existing) return res.status(404).json({ success: false, message: 'Pengajuan tidak ditemukan.' });

  const isOwnerPending = existing.user_id === req.user.id && existing.status === 'menunggu';
  if (req.user.role !== 'super_admin' && !isOwnerPending) {
    return res.status(403).json({ success: false, message: 'Hanya Super Admin atau pemohon (saat status Menunggu) yang dapat membatalkan pengajuan.' });
  }

  Cuti.delete(id);
  auditLog({
    userId: req.user.id,
    action: 'DELETE_CUTI',
    targetTable: 'pengajuan_cuti',
    targetId: id,
    detail: { pemohon: existing.pemohon_nama, jenis: existing.jenis_permohonan },
    ipAddress: req.ip,
  });

  res.json({ success: true, message: 'Pengajuan cuti/izin dihapus.' });
});

module.exports = router;
