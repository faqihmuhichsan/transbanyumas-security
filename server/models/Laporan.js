/**
 * Laporan (Patrol Report) model - CRUD, Tindak Lanjut, and Stats
 */
const db = require('../config/database');
const { getRolePermissionsMap } = require('../utils/permissions');

const Laporan = {
  /**
   * Find a single laporan by ID, including photos and sender profile info
   */
  findById(id) {
    const laporan = db.prepare(`
      SELECT l.*,
             COALESCE(u.nama_lengkap, l.petugas_nama, 'Petugas') as nama_lengkap,
             COALESCE(u.username, l.petugas_username, '-') as username,
             u.no_hp as no_hp_petugas,
             u.koridor_default as koridor_petugas
      FROM laporan l
      LEFT JOIN users u ON l.user_id = u.id
      WHERE l.id = ?
    `).get(id);

    if (laporan) {
      laporan.fotos = db.prepare('SELECT id, file_path, original_name, file_size FROM foto_laporan WHERE laporan_id = ?').all(id);
      laporan.jumlah_foto = laporan.fotos.length;
    }
    return laporan;
  },

  /**
   * List laporan with filters and pagination
   */
  findAll({ page = 1, limit = 20, koridor, shift, status, tindak_lanjut, tanggal_mulai, tanggal_selesai, user_id, search } = {}) {
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params = [];

    if (koridor) {
      where += ' AND l.koridor LIKE ?';
      params.push(`%${koridor}%`);
    }
    if (shift) {
      where += ' AND l.shift = ?';
      params.push(shift);
    }
    if (status) {
      where += ' AND l.status = ?';
      params.push(status);
    }
    if (tindak_lanjut === 'open') {
      where += " AND l.status = 'temuan' AND COALESCE(l.tindak_lanjut_status, 'belum') != 'selesai'";
    } else if (tindak_lanjut && ['belum', 'proses', 'selesai'].includes(tindak_lanjut)) {
      where += " AND COALESCE(l.tindak_lanjut_status, 'belum') = ?";
      params.push(tindak_lanjut);
    }
    if (user_id) {
      where += ' AND l.user_id = ?';
      params.push(user_id);
    }
    if (tanggal_mulai) {
      where += ' AND DATE(l.waktu_patroli) >= ?';
      params.push(tanggal_mulai);
    }
    if (tanggal_selesai) {
      where += ' AND DATE(l.waktu_patroli) <= ?';
      params.push(tanggal_selesai);
    }
    if (search) {
      where += " AND (l.titik LIKE ? OR l.catatan LIKE ? OR COALESCE(u.nama_lengkap, l.petugas_nama, '') LIKE ? OR COALESCE(u.username, l.petugas_username, '') LIKE ?)";
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }

    const total = db.prepare(`
      SELECT COUNT(*) as count FROM laporan l
      LEFT JOIN users u ON l.user_id = u.id
      ${where}
    `).get(...params).count;

    const data = db.prepare(`
      SELECT l.*,
             COALESCE(u.nama_lengkap, l.petugas_nama, 'Petugas') as nama_lengkap,
             COALESCE(u.username, l.petugas_username, '-') as username,
             u.no_hp as no_hp_petugas,
             u.koridor_default as koridor_petugas
      FROM laporan l
      LEFT JOIN users u ON l.user_id = u.id
      ${where}
      ORDER BY l.waktu_patroli DESC, l.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    // Attach all proof photos for each laporan
    const stmtFotos = db.prepare('SELECT id, file_path, original_name, file_size FROM foto_laporan WHERE laporan_id = ?');
    data.forEach(row => {
      row.fotos = stmtFotos.all(row.id);
      row.jumlah_foto = row.fotos.length;
    });

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  },

  findByUserId(userId, { page = 1, limit = 20 } = {}) {
    return this.findAll({ page, limit, user_id: userId });
  },

  /**
   * Create a new laporan and attach photos
   */
  create(data, fotos = []) {
    const insertLaporan = db.prepare(`
      INSERT INTO laporan (
        user_id, petugas_nama, petugas_username, koridor, shift, jam_shift,
        titik, items_cek, status, kondisi, prioritas, catatan,
        gps_lat, gps_lng, gps_akurasi, gps_dilewati, waktu_patroli
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
    `);

    const insertFoto = db.prepare(`
      INSERT INTO foto_laporan (laporan_id, file_path, original_name, file_size)
      VALUES (?, ?, ?, ?)
    `);

    const transaction = db.transaction((reportData, photos) => {
      const result = insertLaporan.run(
        reportData.user_id,
        reportData.petugas_nama || null,
        reportData.petugas_username || null,
        reportData.koridor || 'Umum',
        reportData.shift || '-',
        reportData.jam_shift || null,
        reportData.titik || 'Umum',
        reportData.items_cek ? (typeof reportData.items_cek === 'string' ? reportData.items_cek : JSON.stringify(reportData.items_cek)) : null,
        reportData.status || 'aman',
        reportData.kondisi || 'Baik',
        reportData.prioritas || 'Sedang',
        reportData.catatan || null,
        reportData.gps_lat || null,
        reportData.gps_lng || null,
        reportData.gps_akurasi ? Math.round(Number(reportData.gps_akurasi)) : null,
        reportData.gps_dilewati || 0,
        reportData.waktu_patroli || null
      );

      const laporanId = result.lastInsertRowid;

      for (const foto of photos) {
        const filePath = typeof foto === 'string' ? foto : (foto.file_path || foto.path || '');
        const originalName = typeof foto === 'object' ? (foto.original_name || foto.originalName || null) : null;
        const fileSize = typeof foto === 'object' ? (foto.file_size || foto.size || null) : null;
        if (filePath) {
          insertFoto.run(laporanId, filePath, originalName, fileSize);
        }
      }

      return laporanId;
    });

    const laporanId = transaction(data, fotos);
    return this.findById(laporanId);
  },

  /**
   * Update supervisor/admin follow-up (tindak lanjut) status & note
   */
  updateTindakLanjut(id, { status, catatan, oleh }) {
    db.prepare(`
      UPDATE laporan
      SET tindak_lanjut_status = ?,
          tindak_lanjut_catatan = ?,
          tindak_lanjut_oleh = ?,
          tindak_lanjut_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(status, catatan || null, oleh || null, id);
    return this.findById(id);
  },

  delete(id) {
    const result = db.prepare('DELETE FROM laporan WHERE id = ?').run(id);
    return result.changes > 0;
  },

  /**
   * Get today's statistics
   */
  getStats({ koridor, tanggal } = {}) {
    const dateFilter = tanggal || new Date().toISOString().slice(0, 10);
    let where = 'WHERE DATE(l.waktu_patroli) = ?';
    const params = [dateFilter];

    if (koridor) {
      where += ' AND l.koridor = ?';
      params.push(koridor);
    }

    const total = db.prepare(`SELECT COUNT(*) as count FROM laporan l ${where}`).get(...params).count;
    const aman = db.prepare(`SELECT COUNT(*) as count FROM laporan l ${where} AND l.status = 'aman'`).get(...params).count;
    const temuan = db.prepare(`SELECT COUNT(*) as count FROM laporan l ${where} AND l.status = 'temuan'`).get(...params).count;
    const roleMap = getRolePermissionsMap();
    const fieldRoles = Object.entries(roleMap)
      .filter(([, cfg]) => cfg.dashboard_type !== 'admin_panel')
      .map(([k]) => k);
    const securityAktif = fieldRoles.length
      ? db.prepare(`SELECT COUNT(*) as count FROM users WHERE is_active = 1 AND role IN (${fieldRoles.map(() => '?').join(', ')})`).get(...fieldRoles).count
      : 0;

    const byKoridor = db.prepare(`
      SELECT l.koridor, COUNT(*) as total,
        SUM(CASE WHEN l.status = 'aman' THEN 1 ELSE 0 END) as aman,
        SUM(CASE WHEN l.status = 'temuan' THEN 1 ELSE 0 END) as temuan
      FROM laporan l ${where}
      GROUP BY l.koridor
      ORDER BY l.koridor
    `).all(...params);

    const byShift = db.prepare(`
      SELECT l.shift, COUNT(*) as total
      FROM laporan l ${where}
      GROUP BY l.shift
      ORDER BY l.shift
    `).all(...params);

    // Semua temuan yang belum ditindaklanjuti selesai (tanpa filter tanggal/koridor)
    const temuanBelumTL = db.prepare(`
      SELECT COUNT(*) as count FROM laporan
      WHERE status = 'temuan' AND COALESCE(tindak_lanjut_status, 'belum') != 'selesai'
    `).get().count;

    return {
      tanggal: dateFilter,
      total,
      total_hari_ini: total,
      totalLaporan: total,
      aman,
      temuan,
      temuanBelumTL,
      temuan_belum_tl: temuanBelumTL,
      securityAktif,
      byKoridor,
      byShift,
    };
  },

  /**
   * Analitik tren: total laporan & temuan per bulan (default 6 bulan terakhir),
   * rekap koridor, status tindak lanjut temuan, dan prioritas temuan.
   */
  getTrends({ months = 6 } = {}) {
    const count = Math.min(24, Math.max(2, parseInt(months, 10) || 6));
    const nowWIB = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const bulanKeys = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(nowWIB.getUTCFullYear(), nowWIB.getUTCMonth() - i, 1));
      bulanKeys.push(d.toISOString().slice(0, 7));
    }
    const fromYm = bulanKeys[0];
    const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    const rows = db.prepare(`
      SELECT strftime('%Y-%m', waktu_patroli) as ym,
        COUNT(*) as total,
        SUM(CASE WHEN status = 'aman' THEN 1 ELSE 0 END) as aman,
        SUM(CASE WHEN status = 'temuan' THEN 1 ELSE 0 END) as temuan
      FROM laporan
      WHERE strftime('%Y-%m', waktu_patroli) >= ?
      GROUP BY ym
    `).all(fromYm);
    const byYm = {};
    rows.forEach(r => { byYm[r.ym] = r; });

    const monthly = bulanKeys.map(ym => {
      const [y, m] = ym.split('-').map(Number);
      const r = byYm[ym] || {};
      return {
        bulan: ym,
        label: `${NAMA_BULAN[m - 1]} ${String(y).slice(-2)}`,
        total: r.total || 0,
        aman: r.aman || 0,
        temuan: r.temuan || 0,
      };
    });

    const byKoridor = db.prepare(`
      SELECT koridor, COUNT(*) as total,
        SUM(CASE WHEN status = 'aman' THEN 1 ELSE 0 END) as aman,
        SUM(CASE WHEN status = 'temuan' THEN 1 ELSE 0 END) as temuan
      FROM laporan
      WHERE strftime('%Y-%m', waktu_patroli) >= ?
      GROUP BY koridor
      ORDER BY total DESC
    `).all(fromYm);

    const tlRows = db.prepare(`
      SELECT COALESCE(tindak_lanjut_status, 'belum') as status, COUNT(*) as total
      FROM laporan WHERE status = 'temuan'
      GROUP BY status
    `).all();
    const tindakLanjut = { belum: 0, proses: 0, selesai: 0 };
    tlRows.forEach(r => {
      if (r.status in tindakLanjut) tindakLanjut[r.status] = r.total;
      else tindakLanjut.belum += r.total;
    });

    const byPrioritas = db.prepare(`
      SELECT COALESCE(prioritas, 'Sedang') as prioritas, COUNT(*) as total
      FROM laporan WHERE status = 'temuan'
      GROUP BY prioritas
      ORDER BY total DESC
    `).all();

    const openFindings = db.prepare(`
      SELECT COUNT(*) as c FROM laporan
      WHERE status = 'temuan' AND COALESCE(tindak_lanjut_status, 'belum') != 'selesai'
    `).get().c;

    return {
      months: monthly,
      byKoridor,
      tindakLanjut,
      byPrioritas,
      openFindings,
      generated_at: new Date().toISOString(),
    };
  },

  /**
   * Get monthly recap - accepts either (bulan="2026-12") OR (bulan=12, tahun=2026)
   */
  getRekapBulanan({ bulan, tahun, koridor } = {}) {
    const now = new Date();
    let month = now.getMonth() + 1;
    let year = now.getFullYear();

    if (typeof bulan === 'string' && bulan.includes('-')) {
      const parts = bulan.split('-');
      year = parseInt(parts[0], 10) || year;
      month = parseInt(parts[1], 10) || month;
    } else {
      if (bulan) month = parseInt(bulan, 10) || month;
      if (tahun) year = parseInt(tahun, 10) || year;
    }

    const monthStr = String(month).padStart(2, '0');
    let where = "WHERE strftime('%Y-%m', l.waktu_patroli) = ?";
    const params = [`${year}-${monthStr}`];

    if (koridor) {
      where += ' AND l.koridor = ?';
      params.push(koridor);
    }

    const total = db.prepare(`SELECT COUNT(*) as count FROM laporan l ${where}`).get(...params).count;
    const aman = db.prepare(`SELECT COUNT(*) as count FROM laporan l ${where} AND l.status = 'aman'`).get(...params).count;
    const temuan = db.prepare(`SELECT COUNT(*) as count FROM laporan l ${where} AND l.status = 'temuan'`).get(...params).count;

    const daily = db.prepare(`
      SELECT DATE(l.waktu_patroli) as tanggal, COUNT(*) as total,
        SUM(CASE WHEN l.status = 'aman' THEN 1 ELSE 0 END) as aman,
        SUM(CASE WHEN l.status = 'temuan' THEN 1 ELSE 0 END) as temuan
      FROM laporan l ${where}
      GROUP BY DATE(l.waktu_patroli)
      ORDER BY tanggal
    `).all(...params);

    const byKoridor = db.prepare(`
      SELECT l.koridor, COUNT(*) as total,
        SUM(CASE WHEN l.status = 'aman' THEN 1 ELSE 0 END) as aman,
        SUM(CASE WHEN l.status = 'temuan' THEN 1 ELSE 0 END) as temuan
      FROM laporan l ${where}
      GROUP BY l.koridor
      ORDER BY l.koridor
    `).all(...params);

    const byUser = db.prepare(`
      SELECT COALESCE(u.nama_lengkap, l.petugas_nama, 'Eks-Petugas') as nama_lengkap,
        COALESCE(u.username, l.petugas_username, '-') as username,
        COUNT(*) as total,
        SUM(CASE WHEN l.status = 'aman' THEN 1 ELSE 0 END) as aman,
        SUM(CASE WHEN l.status = 'temuan' THEN 1 ELSE 0 END) as temuan
      FROM laporan l
      LEFT JOIN users u ON l.user_id = u.id
      ${where}
      GROUP BY COALESCE(u.username, l.petugas_username, l.petugas_nama)
      ORDER BY total DESC
    `).all(...params);

    return {
      bulan: month,
      tahun: year,
      total,
      aman,
      temuan,
      daily,
      byKoridor,
      perKoridor: byKoridor,
      byUser,
      perPetugas: byUser,
    };
  },
};

module.exports = Laporan;
