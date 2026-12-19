/**
 * Absensi (shift attendance) model - check-in / check-out with GPS proof
 * Tanggal memakai zona WIB (UTC+7).
 */
const db = require('../config/database');

function todayWIB() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function toDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Simpan dalam format UTC SQLite seperti CURRENT_TIMESTAMP.
function toSqliteUtc(d) {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

// Tanggal WIB (YYYY-MM-DD) dari sebuah waktu.
function tanggalWIB(date = new Date()) {
  const d = toDate(date) || new Date();
  return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function roundAcc(n) {
  return n === null || n === undefined || n === '' ? null : Math.round(Number(n));
}

const Absensi = {
  todayWIB,
  tanggalWIB,

  findById(id) {
    return db.prepare(`
      SELECT a.*, u.nama_lengkap, u.username, u.no_id_karyawan, u.koridor_default
      FROM absensi a
      LEFT JOIN users u ON a.user_id = u.id
      WHERE a.id = ?
    `).get(id);
  },

  findToday(userId, tanggal) {
    return db.prepare(`
      SELECT * FROM absensi
      WHERE user_id = ? AND tanggal = ?
      ORDER BY id DESC LIMIT 1
    `).get(userId, tanggal || todayWIB());
  },

  list({ tanggal_mulai, tanggal_selesai, user_id, search, page = 1, limit = 100 } = {}) {
    let where = 'WHERE 1=1';
    const params = [];
    if (tanggal_mulai) { where += ' AND a.tanggal >= ?'; params.push(tanggal_mulai); }
    if (tanggal_selesai) { where += ' AND a.tanggal <= ?'; params.push(tanggal_selesai); }
    if (user_id) { where += ' AND a.user_id = ?'; params.push(user_id); }
    if (search) {
      where += " AND (COALESCE(u.nama_lengkap, a.petugas_nama, '') LIKE ? OR COALESCE(u.username, a.petugas_username, '') LIKE ? OR a.koridor LIKE ?)";
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const total = db.prepare(`
      SELECT COUNT(*) as count FROM absensi a LEFT JOIN users u ON a.user_id = u.id ${where}
    `).get(...params).count;

    const offset = (Math.max(1, parseInt(page, 10) || 1) - 1) * limit;
    const data = db.prepare(`
      SELECT a.*,
             COALESCE(u.nama_lengkap, a.petugas_nama, 'Petugas') as nama_lengkap,
             COALESCE(u.username, a.petugas_username, '-') as username,
             u.no_id_karyawan
      FROM absensi a
      LEFT JOIN users u ON a.user_id = u.id
      ${where}
      ORDER BY a.tanggal DESC, a.check_in_at DESC, a.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return { data, total, page: parseInt(page, 10) || 1, limit, totalPages: Math.ceil(total / limit) };
  },

  checkIn(userId, { shift, koridor, gps_lat, gps_lng, gps_akurasi, catatan, waktu } = {}) {
    const u = db.prepare('SELECT nama_lengkap, username FROM users WHERE id = ?').get(userId) || {};
    // waktu = waktu check-in asli (dipakai untuk absensi offline yang dikirim belakangan).
    const when = toDate(waktu) || new Date();
    const tanggal = tanggalWIB(when);
    const result = db.prepare(`
      INSERT INTO absensi (
        user_id, petugas_nama, petugas_username, tanggal, shift, koridor,
        check_in_at, check_in_lat, check_in_lng, check_in_akurasi, catatan
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      userId,
      u.nama_lengkap || null,
      u.username || null,
      tanggal,
      shift || 'Pagi',
      koridor || null,
      toSqliteUtc(when),
      gps_lat || null,
      gps_lng || null,
      roundAcc(gps_akurasi),
      catatan || null
    );
    return this.findById(result.lastInsertRowid);
  },

  checkOut(id, { gps_lat, gps_lng, gps_akurasi, catatan, waktu } = {}) {
    const when = toDate(waktu) || new Date();
    db.prepare(`
      UPDATE absensi
      SET check_out_at = ?,
          check_out_lat = ?,
          check_out_lng = ?,
          check_out_akurasi = ?,
          check_out_catatan = ?
      WHERE id = ?
    `).run(
      toSqliteUtc(when),
      gps_lat || null,
      gps_lng || null,
      roundAcc(gps_akurasi),
      catatan || null,
      id
    );
    return this.findById(id);
  },

  statsToday(tanggal) {
    const tgl = tanggal || todayWIB();
    const hadir = db.prepare('SELECT COUNT(*) as c FROM absensi WHERE tanggal = ?').get(tgl).c;
    const selesai = db.prepare('SELECT COUNT(*) as c FROM absensi WHERE tanggal = ? AND check_out_at IS NOT NULL').get(tgl).c;
    const aktif = db.prepare('SELECT COUNT(*) as c FROM absensi WHERE tanggal = ? AND check_in_at IS NOT NULL AND check_out_at IS NULL').get(tgl).c;
    return { tanggal: tgl, hadir, selesai, aktif };
  },
};

module.exports = Absensi;
module.exports.todayWIB = todayWIB;
