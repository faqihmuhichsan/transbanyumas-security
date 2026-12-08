/**
 * User model - CRUD & Profile operations for users table
 */
const db = require('../config/database');
const { getRoleConfig } = require('../utils/permissions');

const USER_SELECT_COLS = `
  id, username, nama_lengkap, role, no_id_karyawan, divisi, jabatan,
  no_hp, koridor_default, shift_default, alamat, foto_profil,
  must_change_password, is_active, created_at, updated_at
`;

const User = {
  findById(id) {
    return db.prepare(`SELECT ${USER_SELECT_COLS} FROM users WHERE id = ?`).get(id);
  },

  findByIdWithPassword(id) {
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  },

  findByUsername(username) {
    return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  },

  countSuperAdmins() {
    return db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'super_admin' AND is_active = 1").get().count;
  },

  findAll({ page = 1, limit = 100, search, role, roles } = {}) {
    const offset = (page - 1) * limit;
    let where = 'WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (username LIKE ? OR nama_lengkap LIKE ? OR no_id_karyawan LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (role) {
      where += ' AND role = ?';
      params.push(role);
    } else if (Array.isArray(roles)) {
      if (roles.length === 0) {
        return { data: [], total: 0, page, limit, totalPages: 0 };
      }
      where += ` AND role IN (${roles.map(() => '?').join(', ')})`;
      params.push(...roles);
    }

    const total = db.prepare(`SELECT COUNT(*) as count FROM users ${where}`).get(...params).count;

    const data = db.prepare(`
      SELECT ${USER_SELECT_COLS}
      FROM users ${where}
      ORDER BY CASE role WHEN 'super_admin' THEN 1 ELSE 2 END, created_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  },

  create({ username, password_hash, nama_lengkap, role, no_id_karyawan, divisi, jabatan, no_hp, koridor_default, shift_default }) {
    const empRole = role || 'security';
    const roleCfg = getRoleConfig(empRole);
    const defaultDiv = empRole === 'super_admin'
      ? 'IT / ADMINISTRATOR'
      : (roleCfg.dashboard_type === 'admin_panel' ? 'OPERASIONAL' : 'SECURITY');
    const defaultJab = empRole === 'super_admin'
      ? 'Super Administrator'
      : (roleCfg.label || 'Petugas Security');

    const result = db.prepare(`
      INSERT INTO users (
        username, password_hash, nama_lengkap, role, no_id_karyawan, divisi, jabatan,
        no_hp, koridor_default, shift_default
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      username,
      password_hash,
      nama_lengkap,
      empRole,
      no_id_karyawan || null,
      divisi || defaultDiv,
      jabatan || defaultJab,
      no_hp || null,
      koridor_default || null,
      shift_default || 'Pagi'
    );

    const id = result.lastInsertRowid;
    if (!no_id_karyawan) {
      db.prepare("UPDATE users SET no_id_karyawan = printf('2156%04d', ?) WHERE id = ?").run(id, id);
    }

    return this.findById(id);
  },

  update(id, { nama_lengkap, role, no_id_karyawan, divisi, jabatan, no_hp, koridor_default, shift_default, alamat }) {
    const existing = this.findById(id);
    if (!existing) return undefined;

    db.prepare(`
      UPDATE users
      SET nama_lengkap = COALESCE(?, nama_lengkap),
          role = COALESCE(?, role),
          no_id_karyawan = COALESCE(?, no_id_karyawan),
          divisi = COALESCE(?, divisi),
          jabatan = COALESCE(?, jabatan),
          no_hp = ?,
          koridor_default = ?,
          shift_default = COALESCE(?, shift_default),
          alamat = COALESCE(?, alamat),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      nama_lengkap || null,
      role || null,
      no_id_karyawan !== undefined ? no_id_karyawan : existing.no_id_karyawan,
      divisi !== undefined ? divisi : existing.divisi,
      jabatan !== undefined ? jabatan : existing.jabatan,
      no_hp !== undefined ? (no_hp || null) : existing.no_hp,
      koridor_default !== undefined ? (koridor_default || null) : existing.koridor_default,
      shift_default !== undefined ? shift_default : existing.shift_default,
      alamat !== undefined ? alamat : existing.alamat,
      id
    );

    return this.findById(id);
  },

  updateOwnProfile(id, { nama_lengkap, no_id_karyawan, divisi, jabatan, no_hp, koridor_default, shift_default, alamat, foto_profil }) {
    const existing = this.findById(id);
    if (!existing) return undefined;

    db.prepare(`
      UPDATE users
      SET nama_lengkap = COALESCE(?, nama_lengkap),
          no_id_karyawan = COALESCE(?, no_id_karyawan),
          divisi = COALESCE(?, divisi),
          jabatan = COALESCE(?, jabatan),
          no_hp = ?,
          koridor_default = ?,
          shift_default = COALESCE(?, shift_default),
          alamat = ?,
          foto_profil = COALESCE(?, foto_profil),
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      nama_lengkap || existing.nama_lengkap,
      (no_id_karyawan !== undefined && String(no_id_karyawan).trim() !== '') ? String(no_id_karyawan).trim() : existing.no_id_karyawan,
      divisi || existing.divisi,
      jabatan || existing.jabatan,
      no_hp !== undefined ? (no_hp || null) : existing.no_hp,
      koridor_default !== undefined ? (koridor_default || null) : existing.koridor_default,
      shift_default || existing.shift_default,
      alamat !== undefined ? (alamat || null) : existing.alamat,
      foto_profil !== undefined ? foto_profil : existing.foto_profil,
      id
    );

    return this.findById(id);
  },

  updatePassword(id, passwordHash) {
    const result = db.prepare(`
      UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(passwordHash, id);
    return result.changes > 0;
  },

  setMustChangePassword(id, flag) {
    const result = db.prepare(`
      UPDATE users SET must_change_password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?
    `).run(flag ? 1 : 0, id);
    return result.changes > 0;
  },

  toggleActive(id) {
    db.prepare(`
      UPDATE users SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(id);
    return this.findById(id);
  },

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
        UPDATE pengajuan_cuti
        SET user_id = NULL
        WHERE user_id = ?
      `).run(userObj.id);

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
