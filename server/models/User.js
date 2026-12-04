/**
 * User model - CRUD operations for users table
 */
const db = require('../config/database');

const User = {
  /**
   * Find a user by ID
   * @param {number} id
   * @returns {object|undefined}
   */
  findById(id) {
    return db.prepare(`
      SELECT id, username, nama_lengkap, role, no_hp, koridor_default, is_active, created_at, updated_at
      FROM users WHERE id = ?
    `).get(id);
  },

  /**
   * Find a user by ID including password hash (for auth)
   * @param {number} id
   * @returns {object|undefined}
   */
  findByIdWithPassword(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  },

  /**
   * Find a user by username (includes password_hash for login)
   * @param {string} username
   * @returns {object|undefined}
   */
  findByUsername(username) {
    return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  },

  /**
   * Count active super admins to avoid locking out the system
   * @returns {number}
   */
  countSuperAdmins() {
    return db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'super_admin' AND is_active = 1").get().count;
  },

  /**
   * Get all users with optional pagination and search
   * @param {object} opts
   * @returns {{ data: object[], total: number }}
   */
  findAll({ page = 1, limit = 100, search, role } = {}) {
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (username LIKE ? OR nama_lengkap LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (role) {
      where += ' AND role = ?';
      params.push(role);
    }

    const total = db.prepare(`SELECT COUNT(*) as count FROM users ${where}`).get(...params).count;

    const data = db.prepare(`
      SELECT id, username, nama_lengkap, role, no_hp, koridor_default, is_active, created_at, updated_at
      FROM users ${where}
      ORDER BY CASE role WHEN 'super_admin' THEN 1 WHEN 'admin' THEN 2 ELSE 3 END, created_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  },

  /**
   * Create a new user
   */
  create({ username, password_hash, nama_lengkap, role, no_hp, koridor_default }) {
    const result = db.prepare(`
      INSERT INTO users (username, password_hash, nama_lengkap, role, no_hp, koridor_default)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(username, password_hash, nama_lengkap, role || 'security', no_hp || null, koridor_default || null);

    return this.findById(result.lastInsertRowid);
  },

  /**
   * Update user fields (allows clearing no_hp or koridor_default if empty string passed)
   */
  update(id, { nama_lengkap, role, no_hp, koridor_default }) {
    db.prepare(`
      UPDATE users
      SET nama_lengkap = COALESCE(?, nama_lengkap),
          role = COALESCE(?, role),
          no_hp = ?,
          koridor_default = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      nama_lengkap || null,
      role || null,
      no_hp !== undefined ? (no_hp || null) : null,
      koridor_default !== undefined ? (koridor_default || null) : null,
      id
    );

    return this.findById(id);
  },

  /**
   * Update a user's password hash
   */
  updatePassword(id, passwordHash) {
    const result = db.prepare(`
      UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(passwordHash, id);
    return result.changes > 0;
  },

  /**
   * Toggle user active status
   */
  toggleActive(id) {
    db.prepare(`
      UPDATE users SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(id);
    return this.findById(id);
  },

  /**
   * Hard-delete a user safely inside a transaction:
   * - Preserves petugas_nama & petugas_username snapshot on existing laporan
   * - Preserves actor_username on existing audit logs
   * - Sets FK references to NULL then deletes the user record
   */
  delete(id) {
    const existing = this.findById(id);
    if (!existing) return false;

    const deleteTx = db.transaction((userObj) => {
      db.prepare(`
        UPDATE laporan
        SET petugas_nama = COALESCE(petugas_nama, ?),
            petugas_username = COALESCE(petugas_username, ?),
            user_id = NULL
        WHERE user_id = ?
      `).run(userObj.nama_lengkap, userObj.username, userObj.id);

      db.prepare(`
        UPDATE audit_log
        SET actor_username = COALESCE(actor_username, ?),
            user_id = NULL
        WHERE user_id = ?
      `).run(userObj.username, userObj.id);

      const res = db.prepare('DELETE FROM users WHERE id = ?').run(userObj.id);
      return res.changes > 0;
    });

    return deleteTx(existing);
  },
};

module.exports = User;
