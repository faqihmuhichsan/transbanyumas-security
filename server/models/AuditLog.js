/**
 * AuditLog model - Detailed read operations for audit_log table
 */
const db = require('../config/database');

const AuditLog = {
  create({ userId, actorUsername, actorNama, actorRole, action, targetTable, targetId, detail, ipAddress, userAgent }) {
    const detailStr = detail && typeof detail === 'object' ? JSON.stringify(detail) : detail || null;
    const result = db.prepare(`
      INSERT INTO audit_log (user_id, actor_username, actor_nama, actor_role, action, target_table, target_id, detail, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId || null, actorUsername || null, actorNama || null, actorRole || null, action, targetTable || null, targetId || null, detailStr, ipAddress || null, userAgent || null);
    return result.lastInsertRowid;
  },

  findAll({ page = 1, limit = 100, user_id, username, action, tanggal_mulai, tanggal_selesai } = {}) {
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params = [];

    if (user_id) {
      where += ' AND a.user_id = ?';
      params.push(user_id);
    }
    if (username) {
      where += " AND (u.username = ? OR a.actor_username = ? OR CAST(a.user_id AS TEXT) = ?)";
      params.push(username, username, username);
    }
    if (action) {
      where += ' AND LOWER(a.action) LIKE ?';
      params.push(`%${action.toLowerCase()}%`);
    }
    if (tanggal_mulai) {
      where += ' AND DATE(a.created_at) >= ?';
      params.push(tanggal_mulai);
    }
    if (tanggal_selesai) {
      where += ' AND DATE(a.created_at) <= ?';
      params.push(tanggal_selesai);
    }

    const total = db.prepare(`
      SELECT COUNT(*) as count
      FROM audit_log a
      LEFT JOIN users u ON a.user_id = u.id
      ${where}
    `).get(...params).count;

    const data = db.prepare(`
      SELECT a.*,
             COALESCE(u.username, a.actor_username, '-') as username,
             COALESCE(u.nama_lengkap, a.actor_nama, '-') as nama_lengkap,
             COALESCE(u.role, a.actor_role, '-') as role
      FROM audit_log a
      LEFT JOIN users u ON a.user_id = u.id
      ${where}
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  },
};

module.exports = AuditLog;
