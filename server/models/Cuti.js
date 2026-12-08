/**
 * Pengajuan Cuti / Izin / Tukar Shift / Tukar Libur / Long Shift / Umumnya Model
 * PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */
const db = require('../config/database');

function calcDaysInclusive(startStr, endStr) {
  try {
    const s = new Date(startStr);
    const e = new Date(endStr || startStr);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
    const diff = Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  } catch {
    return 1;
  }
}

const Cuti = {
  findById(id) {
    return db.prepare(`
      SELECT c.*, u.username, u.no_hp as pemohon_no_hp, u.koridor_default
      FROM pengajuan_cuti c
      LEFT JOIN users u ON c.user_id = u.id
      WHERE c.id = ?
    `).get(id);
  },

  findAll({ page = 1, limit = 100, user_id, jenis, status, bulan, tahun, search } = {}) {
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params = [];

    if (user_id) {
      where += ' AND c.user_id = ?';
      params.push(user_id);
    }
    if (jenis) {
      where += ' AND c.jenis_permohonan = ?';
      params.push(jenis);
    }
    if (status) {
      where += ' AND c.status = ?';
      params.push(status);
    }
    if (bulan && tahun) {
      const ym = `${tahun}-${String(bulan).padStart(2, '0')}`;
      where += " AND (strftime('%Y-%m', c.tgl_mulai) = ? OR strftime('%Y-%m', c.tgl_pengajuan) = ?)";
      params.push(ym, ym);
    }
    if (search) {
      where += ' AND (c.pemohon_nama LIKE ? OR c.pemohon_no_id LIKE ? OR c.alasan LIKE ? OR c.pengganti_nama LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const total = db.prepare(`SELECT COUNT(*) as count FROM pengajuan_cuti c ${where}`).get(...params).count;

    const data = db.prepare(`
      SELECT c.*, u.username, u.no_hp as pemohon_no_hp, u.koridor_default
      FROM pengajuan_cuti c
      LEFT JOIN users u ON c.user_id = u.id
      ${where}
      ORDER BY c.created_at DESC, c.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  },

  create(data) {
    const tglSelesai = data.tgl_selesai || data.tgl_mulai;
    const jumlahHari = data.jumlah_hari || calcDaysInclusive(data.tgl_mulai, tglSelesai);

    const res = db.prepare(`
      INSERT INTO pengajuan_cuti (
        user_id, pemohon_nama, pemohon_no_id, pemohon_divisi,
        jenis_permohonan, tgl_pengajuan, tgl_mulai, tgl_selesai, tgl_masuk,
        jumlah_hari, alasan, pengganti_nama, pengganti_no_id, pengganti_divisi,
        kota_surat, pernyataan_setuju, status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu')
    `).run(
      data.user_id,
      data.pemohon_nama,
      data.pemohon_no_id,
      data.pemohon_divisi || 'SECURITY',
      data.jenis_permohonan,
      data.tgl_pengajuan,
      data.tgl_mulai,
      tglSelesai,
      data.tgl_masuk,
      jumlahHari,
      data.alasan,
      data.pengganti_nama || null,
      data.pengganti_no_id || null,
      data.pengganti_divisi || 'SECURITY',
      data.kota_surat || 'Purwokerto',
      data.pernyataan_setuju ? 1 : 0
    );

    return this.findById(res.lastInsertRowid);
  },

  updateStatus(id, { status, catatan_approver, disetujui_oleh }) {
    db.prepare(`
      UPDATE pengajuan_cuti
      SET status = ?,
          catatan_approver = ?,
          disetujui_oleh = ?,
          disetujui_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(status, catatan_approver || null, disetujui_oleh || null, id);

    return this.findById(id);
  },

  delete(id) {
    const res = db.prepare('DELETE FROM pengajuan_cuti WHERE id = ?').run(id);
    return res.changes > 0;
  },

  getRekapBulanan({ bulan, tahun, user_id } = {}) {
    const now = new Date();
    let month = now.getMonth() + 1;
    let year = now.getFullYear();

    if (typeof bulan === 'string' && bulan.includes('-')) {
      const p = bulan.split('-');
      year = parseInt(p[0], 10) || year;
      month = parseInt(p[1], 10) || month;
    } else {
      if (bulan) month = parseInt(bulan, 10) || month;
      if (tahun) year = parseInt(tahun, 10) || year;
    }

    const ym = `${year}-${String(month).padStart(2, '0')}`;
    let where = "WHERE (strftime('%Y-%m', c.tgl_mulai) = ? OR strftime('%Y-%m', c.tgl_pengajuan) = ?)";
    const params = [ym, ym];

    if (user_id) {
      where += ' AND c.user_id = ?';
      params.push(user_id);
    }

    const rows = db.prepare(`SELECT * FROM pengajuan_cuti c ${where} ORDER BY c.tgl_mulai DESC`).all(...params);
    const total = rows.length;
    const menunggu = rows.filter(r => r.status === 'menunggu').length;
    const disetujui = rows.filter(r => r.status === 'disetujui').length;
    const ditolak = rows.filter(r => r.status === 'ditolak').length;
    const totalHariDisetujui = rows.filter(r => r.status === 'disetujui').reduce((s, r) => s + (r.jumlah_hari || 1), 0);

    const byJenis = {};
    const byPemohon = {};

    rows.forEach(r => {
      byJenis[r.jenis_permohonan] = (byJenis[r.jenis_permohonan] || 0) + 1;
      const key = `${r.pemohon_nama}|${r.pemohon_no_id}`;
      if (!byPemohon[key]) {
        byPemohon[key] = {
          pemohon_nama: r.pemohon_nama,
          pemohon_no_id: r.pemohon_no_id,
          pemohon_divisi: r.pemohon_divisi,
          total: 0,
          disetujui: 0,
          menunggu: 0,
          ditolak: 0,
          total_hari: 0,
        };
      }
      byPemohon[key].total++;
      if (r.status === 'disetujui') {
        byPemohon[key].disetujui++;
        byPemohon[key].total_hari += (r.jumlah_hari || 1);
      } else if (r.status === 'menunggu') {
        byPemohon[key].menunggu++;
      } else {
        byPemohon[key].ditolak++;
      }
    });

    return {
      bulan: month,
      tahun: year,
      total,
      menunggu,
      disetujui,
      ditolak,
      totalHariDisetujui,
      byJenis,
      byPemohon: Object.values(byPemohon),
      items: rows,
    };
  },
};

module.exports = Cuti;
