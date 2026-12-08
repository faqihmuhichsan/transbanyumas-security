/**
 * Database Seeder (Production Mode)
 * Seeds ONLY the primary Super Administrator account so all Admin & Security roles
 * are provisioned clean from Super Admin Console.
 */
const { hashPassword } = require('../utils/hash');

const SUPER_ADMIN_DEFAULTS = {
  username: 'superadmin',
  nama_lengkap: 'Super Administrator Trans Banyumas',
  no_id_karyawan: '21560001',
  divisi: 'IT / ADMINISTRATOR',
  jabatan: 'Super Administrator',
  no_hp: '081353297288',
  koridor_default: 'Kantor Pusat',
  shift_default: 'Pagi',
};

function runSeed(dbInstance) {
  const db = dbInstance || require('../config/database');
  console.log('[Seed] Checking initial Super Admin account...');

  const existing = db.prepare("SELECT * FROM users WHERE role = 'super_admin' ORDER BY id LIMIT 1").get();

  if (existing) {
    // Repair legacy placeholder profile data (old seed used Security defaults).
    const needsRepair =
      existing.divisi === 'SECURITY' ||
      existing.jabatan === 'Petugas Security' ||
      !existing.no_id_karyawan ||
      !existing.no_hp;

    if (needsRepair) {
      db.prepare(`
        UPDATE users
        SET divisi = ?,
            jabatan = ?,
            no_id_karyawan = COALESCE(NULLIF(no_id_karyawan, ''), ?),
            no_hp = COALESCE(NULLIF(no_hp, ''), ?),
            koridor_default = COALESCE(NULLIF(koridor_default, ''), ?),
            shift_default = COALESCE(NULLIF(shift_default, ''), ?),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        existing.divisi === 'SECURITY' ? SUPER_ADMIN_DEFAULTS.divisi : existing.divisi,
        existing.jabatan === 'Petugas Security' ? SUPER_ADMIN_DEFAULTS.jabatan : existing.jabatan,
        SUPER_ADMIN_DEFAULTS.no_id_karyawan,
        SUPER_ADMIN_DEFAULTS.no_hp,
        SUPER_ADMIN_DEFAULTS.koridor_default,
        SUPER_ADMIN_DEFAULTS.shift_default,
        existing.id
      );
      console.log('[Seed] Profil Super Admin diperbaiki (divisi/jabatan/identitas).');
    } else {
      console.log('[Seed] Akun Super Admin sudah tersedia.');
    }
    return;
  }

  const insertUser = db.prepare(`
    INSERT INTO users (
      username, password_hash, nama_lengkap, role, no_id_karyawan, divisi, jabatan,
      no_hp, koridor_default, shift_default, is_active
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertUser.run(
    SUPER_ADMIN_DEFAULTS.username,
    hashPassword('Admin@TransBms2024'),
    SUPER_ADMIN_DEFAULTS.nama_lengkap,
    'super_admin',
    SUPER_ADMIN_DEFAULTS.no_id_karyawan,
    SUPER_ADMIN_DEFAULTS.divisi,
    SUPER_ADMIN_DEFAULTS.jabatan,
    SUPER_ADMIN_DEFAULTS.no_hp,
    SUPER_ADMIN_DEFAULTS.koridor_default,
    SUPER_ADMIN_DEFAULTS.shift_default
  );

  console.log('✅ Seeding Production berhasil! Hanya akun Super Admin yang disiapkan.');
}

if (require.main === module) {
  runSeed();
  process.exit(0);
}

module.exports = runSeed;
