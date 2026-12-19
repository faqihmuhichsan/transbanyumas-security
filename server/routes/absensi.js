/**
 * Absensi (shift attendance) routes
 * Petugas: check-in / check-out GPS. Admin: lihat daftar kehadiran.
 */
const express = require('express');
const router = express.Router();

const Absensi = require('../models/Absensi');
const User = require('../models/User');
const { auditLog } = require('../utils/logger');
const { hasPermission } = require('../utils/permissions');
const authenticate = require('../middleware/auth');
const { requirePermission } = require('../middleware/role');

router.use(authenticate);

function validateGps(lat, lng) {
  if (lat === undefined || lat === null || lat === '' || lng === undefined || lng === null || lng === '') return true;
  const la = Number(lat);
  const ln = Number(lng);
  if (Number.isNaN(la) || Number.isNaN(ln)) return false;
  if (la < -90 || la > 90 || ln < -180 || ln > 180) return false;
  return true;
}

// Waktu absensi offline: terima waktu asli dari perangkat, tetap dalam batas wajar.
const MAX_BACKDATE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FUTURE_MS = 5 * 60 * 1000;

function parseWaktu(value) {
  if (value === undefined || value === null || value === '') return { ok: true, value: null };
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return { ok: false };
  const now = Date.now();
  if (d.getTime() > now + MAX_FUTURE_MS) return { ok: false };
  if (d.getTime() < now - MAX_BACKDATE_MS) return { ok: false };
  return { ok: true, value: d };
}

/**
 * GET /api/absensi/today
 * Absensi hari ini (WIB) milik user yang login
 */
router.get('/today', (req, res) => {
  const tanggal = req.query.tanggal || Absensi.todayWIB();
  const data = Absensi.findToday(req.user.id, tanggal);
  res.json({ success: true, data: data || null, tanggal });
});

/**
 * GET /api/absensi/stats/today
 */
router.get('/stats/today', (req, res) => {
  res.json({ success: true, data: Absensi.statsToday(req.query.tanggal) });
});

/**
 * GET /api/absensi
 * Daftar kehadiran (admin / pengawas)
 */
router.get('/', requirePermission('view_all_reports'), (req, res) => {
  const { tanggal_mulai, tanggal_selesai, user_id, search, page, limit } = req.query;
  const result = Absensi.list({
    tanggal_mulai,
    tanggal_selesai,
    user_id: user_id ? parseInt(user_id, 10) : undefined,
    search,
    page: parseInt(page, 10) || 1,
    limit: Math.min(parseInt(limit, 10) || 100, 500),
  });
  res.json({ success: true, ...result, tanggal_hari_ini: Absensi.todayWIB() });
});

/**
 * POST /api/absensi/check-in
 */
router.post('/check-in', (req, res) => {
  const { shift, koridor, gps_lat, gps_lng, gps_akurasi, catatan, waktu_check_in } = req.body || {};

  if (!validateGps(gps_lat, gps_lng)) {
    return res.status(400).json({ success: false, message: 'Koordinat GPS tidak valid.' });
  }

  const cekWaktu = parseWaktu(waktu_check_in);
  if (!cekWaktu.ok) {
    return res.status(400).json({ success: false, message: 'Waktu check-in tidak valid.' });
  }
  const tanggal = cekWaktu.value ? Absensi.tanggalWIB(cekWaktu.value) : Absensi.todayWIB();

  const today = Absensi.findToday(req.user.id, tanggal);
  if (today) {
    if (!today.check_out_at) {
      return res.status(400).json({ success: false, message: 'Anda sudah check-in hari ini. Lakukan check-out saat shift selesai.' });
    }
    return res.status(400).json({ success: false, message: 'Absensi hari ini sudah selesai. Check-in hanya sekali per hari.' });
  }

  const currentUser = User.findById(req.user.id);
  const data = Absensi.checkIn(req.user.id, {
    shift: shift || (currentUser && currentUser.shift_default) || 'Pagi',
    koridor: koridor || (currentUser && currentUser.koridor_default) || null,
    gps_lat: gps_lat || null,
    gps_lng: gps_lng || null,
    gps_akurasi: gps_akurasi || null,
    catatan: catatan ? String(catatan).trim().slice(0, 500) : null,
    waktu: cekWaktu.value,
  });

  auditLog({
    userId: req.user.id,
    action: 'CHECK_IN_ABSENSI',
    targetTable: 'absensi',
    targetId: data.id,
    detail: { shift: data.shift, koridor: data.koridor, gps: !!(gps_lat && gps_lng) },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.status(201).json({ success: true, message: 'Check-in berhasil disimpan.', data });
});

/**
 * PUT /api/absensi/:id/check-out
 */
router.put('/:id/check-out', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = Absensi.findById(id);
  if (!existing) {
    return res.status(404).json({ success: false, message: 'Data absensi tidak ditemukan.' });
  }

  const isOwner = existing.user_id === req.user.id;
  const isAdmin = hasPermission(req.user, 'verify_reports') || hasPermission(req.user, 'view_all_reports');
  if (!isOwner && !isAdmin) {
    return res.status(403).json({ success: false, message: 'Akses ditolak.' });
  }
  if (existing.check_out_at) {
    return res.status(400).json({ success: false, message: 'Absensi ini sudah check-out.' });
  }

  const { gps_lat, gps_lng, gps_akurasi, catatan, waktu_check_out } = req.body || {};
  if (!validateGps(gps_lat, gps_lng)) {
    return res.status(400).json({ success: false, message: 'Koordinat GPS tidak valid.' });
  }

  const cekWaktu = parseWaktu(waktu_check_out);
  if (!cekWaktu.ok) {
    return res.status(400).json({ success: false, message: 'Waktu check-out tidak valid.' });
  }
  if (cekWaktu.value && existing.check_in_at) {
    const masuk = new Date(String(existing.check_in_at).replace(' ', 'T') + 'Z');
    if (!Number.isNaN(masuk.getTime()) && cekWaktu.value.getTime() < masuk.getTime()) {
      return res.status(400).json({ success: false, message: 'Waktu check-out tidak boleh sebelum check-in.' });
    }
  }

  const data = Absensi.checkOut(id, {
    gps_lat: gps_lat || null,
    gps_lng: gps_lng || null,
    gps_akurasi: gps_akurasi || null,
    catatan: catatan ? String(catatan).trim().slice(0, 500) : null,
    waktu: cekWaktu.value,
  });

  auditLog({
    userId: req.user.id,
    action: 'CHECK_OUT_ABSENSI',
    targetTable: 'absensi',
    targetId: id,
    detail: { user_id: existing.user_id, gps: !!(gps_lat && gps_lng) },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.json({ success: true, message: 'Check-out berhasil disimpan.', data });
});

module.exports = router;
