/**
 * Audit log utility - writes detailed forensic entries to audit_log table
 */
const db = require('../config/database');

function auditLog({ userId, actorUsername, actorNama, actorRole, action, targetTable, targetId, detail, ipAddress, userAgent }) {
  try {
    let uname = actorUsername || null;
    let anama = actorNama || null;
    let arole = actorRole || null;

    if (userId && (!uname || !anama || !arole)) {
      const u = db.prepare('SELECT username, nama_lengkap, role FROM users WHERE id = ?').get(userId);
      if (u) {
        uname = uname || u.username;
        anama = anama || u.nama_lengkap;
        arole = arole || u.role;
      }
    }

    const detailStr = detail && typeof detail === 'object' ? JSON.stringify(detail) : detail || null;
    db.prepare(`
      INSERT INTO audit_log (user_id, actor_username, actor_nama, actor_role, action, target_table, target_id, detail, ip_address, user_agent)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId || null, uname, anama, arole, action, targetTable || null, targetId || null, detailStr, ipAddress || null, userAgent || null);
  } catch (err) {
    console.error('[AuditLog] Failed to write audit log:', err.message);
  }
}

module.exports = { auditLog };
