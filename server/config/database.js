/**
 * Database configuration - SQLite via better-sqlite3
 * Auto-creates database, runs schema & safe migrations, and initializes clean Production state.
 */
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const { DB_PATH } = require('./paths');

const DB_DIR = path.dirname(DB_PATH);
// Schema selalu ikut source code, bukan ikut volume database.
const SCHEMA_PATH = path.join(__dirname, '..', 'database', 'schema.sql');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const DEFAULT_KORIDORS = [
  'Koridor I (Pasar Pon - Terminal Ajibarang)',
  'Koridor II (Terminal Notog - Terminal Baturaden Bawah)',
  'Koridor III A (Terminal Bulupitu - Terminal Kebondalem)',
  'Koridor III B (Terminal Bulupitu - Terminal Kebondalem)',
  'Koridor IV (Terminal Bulupitu - Terminal Kejawar RSUD)',
  'Kantor Pusat (Pool Bus)',
];

const DEFAULT_CHECKLIST_ITEMS = {
  koridor: ['Start Poin Koridor', 'Pompa Air', 'Pos Jaga', 'Gerbang / Pintu', 'Parkiran', 'Lampu', 'Pagar / Tembok', 'CCTV', 'Kebersihan', 'Lainnya'],
  kantor: ['Ruang Kantor / Office', 'Ruang Meeting', 'Pompa Air', 'Ruang Lainnya', 'Pos Jaga', 'Gerbang', 'Parkir', 'Listrik / Lampu', 'CCTV', 'Kebersihan', 'Lainnya'],
};

const DEFAULT_PERMISSIONS = {
  super_admin: {
    label: 'IT / ADMINISTRATOR',
    description: 'Kontrol penuh atas akun, role, hak akses, laporan, audit log, dan konfigurasi sistem.',
    dashboard_type: 'admin_panel',
    is_system: true,
    manage_users: true,
    manage_roles: true,
    view_all_reports: true,
    verify_reports: true,
    delete_reports: true,
    export_reports: true,
    view_audit_log: true,
    manage_settings: true,
    backup_database: true,
    submit_patrol: true,
  },
};

const DEFAULT_PRODUCTION_CONFIG = {
  environment: process.env.NODE_ENV || 'production',
  maintenance_mode: false,
  maintenance_message: 'Sistem sedang dalam pemeliharaan terjadwal oleh Tim IT PT. Banyumas Raya Transportasi.',
  company_name: 'PT. BANYUMAS RAYA TRANSPORTASI ("Trans Banyumas")',
  pool_address: 'POOL TERPADU : JALAN SULTAN AGUNG NO. 11 KEL. KARANGKLESEM, PURWOKERTO',
  pool_phone: '081353297288',
  hr_email: 'hrbanyumasraya@gmail.com',
  kota_surat: 'Purwokerto',
  wa_koordinator: '6281353297288',
  gps_mandatory: true,
  foto_mandatory: true,
  max_photos_per_report: 6,
  gps_radius_meters: 200,
  shift_pagi_mulai: '07:00',
  shift_pagi_selesai: '19:00',
  shift_malam_mulai: '19:00',
  shift_malam_selesai: '07:00',
  checklist_items: DEFAULT_CHECKLIST_ITEMS,
  session_timeout_hours: 8,
  login_max_attempts: 25,
  data_retention_days: 365,
  min_password_length: 6,
  reset_password_default: 'Banyumas#2026',
  default_shift: 'Pagi',
  privacy_policy_title: 'Kebijakan Privasi & Tata Kelola Data Operasional Security Trans Banyumas',
  privacy_policy_updated: new Date().toISOString().slice(0, 10),
  privacy_policy_text: `1. PENGUMPULAN DATA: Aplikasi Patroli Security PT. Banyumas Raya Transportasi ("Trans Banyumas") mengumpulkan identitas petugas (Nama, No. ID Karyawan, Divisi, No. HP), koordinat lokasi GPS saat pelaporan patroli, dan foto bukti kondisi lapangan.

2. TUJUAN PENGGUNAAN: Data GPS dan foto bukti digunakan khusus untuk verifikasi kehadiran patroli koridor, keamanan fasilitas pool/halte, tindak lanjut temuan operasional.

3. KEAMANAN & ENKRIPSI: Seluruh kata sandi petugas dienkripsi menggunakan Bcrypt (12 rounds) dan pertukaran data diamankan menggunakan token JWT terotorisasi.

4. HAK AKSES & KERAHASIAAN: Data hanya diakses oleh Petugas bersangkutan, Kepala Operasional/Admin sesuai izin peran, HRD, dan Super Admin berwenang. PT. Banyumas Raya Transportasi tidak pernah membagikan data karyawan kepada pihak luar.

5. RETENSI ARSIP: Data laporan patroli dan foto bukti disimpan sesuai kebijakan retensi perusahaan untuk keperluan audit internal.`,
};

function runSafeMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const userCols = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));
  const userAdditions = [
    ['no_id_karyawan', 'TEXT'],
    ['divisi', "TEXT DEFAULT 'SECURITY'"],
    ['jabatan', "TEXT DEFAULT 'Petugas Security'"],
    ['shift_default', "TEXT DEFAULT 'Pagi'"],
    ['alamat', 'TEXT'],
    ['foto_profil', 'TEXT'],
    ['must_change_password', 'INTEGER DEFAULT 0'],
  ];
  for (const [col, def] of userAdditions) {
    if (!userCols.has(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
  }

  // Rebuild users table if legacy CHECK(role IN (...)) constraint is present so dynamic roles work
  const usersSqlRow = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  if (usersSqlRow && usersSqlRow.sql && /CHECK\s*\(\s*role\s+IN/i.test(usersSqlRow.sql)) {
    console.log('[DB] Migrating users table to support dynamic roles...');
    db.pragma('foreign_keys = OFF');
    db.transaction(() => {
      db.exec(`
        CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          nama_lengkap TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'security',
          no_id_karyawan TEXT,
          divisi TEXT DEFAULT 'SECURITY',
          jabatan TEXT DEFAULT 'Petugas Security',
          no_hp TEXT,
          koridor_default TEXT,
          shift_default TEXT DEFAULT 'Pagi',
          alamat TEXT,
          foto_profil TEXT,
          must_change_password INTEGER DEFAULT 0,
          is_active INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        INSERT INTO users_new (
          id, username, password_hash, nama_lengkap, role, no_id_karyawan, divisi, jabatan,
          no_hp, koridor_default, shift_default, alamat, foto_profil, must_change_password, is_active, created_at, updated_at
        )
        SELECT
          id, username, password_hash, nama_lengkap, role, no_id_karyawan, divisi, jabatan,
          no_hp, koridor_default, shift_default, alamat, foto_profil,
          COALESCE(must_change_password, 0), is_active, created_at, updated_at
        FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
    })();
    db.pragma('foreign_keys = ON');
  }

  const laporanCols = db.prepare('PRAGMA table_info(laporan)').all();
  const colNames = new Set(laporanCols.map(c => c.name));

  // One-time cleanup: remove leftover per-level (Jajaran) reports if present
  const jajaranCleanupFlag = db.prepare("SELECT value FROM settings WHERE key = 'cleanup_jajaran_v1'").get();
  if (!jajaranCleanupFlag) {
    if (colNames.has('kategori')) {
      db.prepare("DELETE FROM laporan WHERE kategori IS NOT NULL AND kategori != 'Patroli'").run();
    }
    db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('cleanup_jajaran_v1', 'true', CURRENT_TIMESTAMP)").run();
  }
  const userIdCol = laporanCols.find(c => c.name === 'user_id');
  const needsLaporanRebuild = userIdCol && userIdCol.notnull === 1;

  if (needsLaporanRebuild) {
    db.pragma('foreign_keys = OFF');
    db.transaction(() => {
      db.exec(`
        CREATE TABLE laporan_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER,
          petugas_nama TEXT,
          petugas_username TEXT,
          koridor TEXT NOT NULL,
          shift TEXT NOT NULL,
          jam_shift TEXT,
          titik TEXT NOT NULL,
          items_cek TEXT,
          status TEXT NOT NULL CHECK(status IN ('aman', 'temuan')) DEFAULT 'aman',
          kondisi TEXT DEFAULT 'Baik',
          prioritas TEXT DEFAULT 'Sedang',
          catatan TEXT,
          gps_lat REAL,
          gps_lng REAL,
          gps_akurasi INTEGER,
          gps_dilewati INTEGER DEFAULT 0,
          tindak_lanjut_status TEXT DEFAULT 'belum',
          tindak_lanjut_catatan TEXT,
          tindak_lanjut_oleh TEXT,
          tindak_lanjut_at DATETIME,
          waktu_patroli DATETIME DEFAULT CURRENT_TIMESTAMP,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
        );
        INSERT INTO laporan_new (
          id, user_id, petugas_nama, petugas_username, koridor, shift, jam_shift, titik,
          items_cek, status, kondisi, prioritas, catatan, gps_lat, gps_lng, gps_akurasi,
          gps_dilewati, waktu_patroli, created_at
        )
        SELECT
          l.id, l.user_id, u.nama_lengkap, u.username, l.koridor, l.shift, l.jam_shift, l.titik,
          l.items_cek, l.status, l.kondisi, l.prioritas, l.catatan, l.gps_lat, l.gps_lng, l.gps_akurasi,
          l.gps_dilewati, l.waktu_patroli, l.created_at
        FROM laporan l LEFT JOIN users u ON l.user_id = u.id;
        DROP TABLE laporan;
        ALTER TABLE laporan_new RENAME TO laporan;
      `);
    })();
    db.pragma('foreign_keys = ON');
  } else {
    const alterations = [
      ['petugas_nama', 'TEXT'],
      ['petugas_username', 'TEXT'],
      ['tindak_lanjut_status', "TEXT DEFAULT 'belum'"],
      ['tindak_lanjut_catatan', 'TEXT'],
      ['tindak_lanjut_oleh', 'TEXT'],
      ['tindak_lanjut_at', 'DATETIME'],
    ];
    for (const [col, def] of alterations) {
      if (!colNames.has(col)) db.exec(`ALTER TABLE laporan ADD COLUMN ${col} ${def}`);
    }
  }

  // Absensi: pastikan tabel ada dan kolom check-out catatan tersedia pada DB lama
  db.exec(`
    CREATE TABLE IF NOT EXISTS absensi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      petugas_nama TEXT,
      petugas_username TEXT,
      tanggal TEXT NOT NULL,
      shift TEXT,
      koridor TEXT,
      check_in_at DATETIME,
      check_in_lat REAL,
      check_in_lng REAL,
      check_in_akurasi INTEGER,
      catatan TEXT,
      check_out_at DATETIME,
      check_out_lat REAL,
      check_out_lng REAL,
      check_out_akurasi INTEGER,
      check_out_catatan TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_absensi_user_tanggal ON absensi(user_id, tanggal);
    CREATE INDEX IF NOT EXISTS idx_absensi_tanggal ON absensi(tanggal);
  `);
  const absensiColNames = new Set(db.prepare('PRAGMA table_info(absensi)').all().map(c => c.name));
  if (!absensiColNames.has('check_out_catatan')) db.exec('ALTER TABLE absensi ADD COLUMN check_out_catatan TEXT');

  const auditColNames = new Set(db.prepare('PRAGMA table_info(audit_log)').all().map(c => c.name));
  if (!auditColNames.has('actor_username')) db.exec('ALTER TABLE audit_log ADD COLUMN actor_username TEXT');
  if (!auditColNames.has('actor_nama')) db.exec('ALTER TABLE audit_log ADD COLUMN actor_nama TEXT');
  if (!auditColNames.has('actor_role')) db.exec('ALTER TABLE audit_log ADD COLUMN actor_role TEXT');
  if (!auditColNames.has('user_agent')) db.exec('ALTER TABLE audit_log ADD COLUMN user_agent TEXT');

  // Seed default settings
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insertSetting.run('koridor_list', JSON.stringify(DEFAULT_KORIDORS));
  insertSetting.run('role_permissions', JSON.stringify(DEFAULT_PERMISSIONS));
  insertSetting.run('production_config', JSON.stringify(DEFAULT_PRODUCTION_CONFIG));

  // Store the shared temporary reset password explicitly in production_config,
  // so Settings shows the real value and resets never fall back silently.
  const prodCfgRow = db.prepare("SELECT value FROM settings WHERE key = 'production_config'").get();
  if (prodCfgRow) {
    let prodCfg = {};
    try { prodCfg = JSON.parse(prodCfgRow.value) || {}; } catch { prodCfg = {}; }
    if (!prodCfg.reset_password_default) {
      prodCfg.reset_password_default = DEFAULT_PRODUCTION_CONFIG.reset_password_default;
      db.prepare("UPDATE settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = 'production_config'")
        .run(JSON.stringify(prodCfg));
    }
  }

  // One-time Production Reset Migration (v4): resets role structure and accounts
  // so only 1 Super Admin account and Super Admin role exist initially for clean Production setup.
  const prodInitFlag = db.prepare("SELECT value FROM settings WHERE key = 'production_clean_v4'").get();
  if (!prodInitFlag) {
    console.log('[DB] Menjalankan reset bersih struktur role & akun Mode Production (hanya Super Admin)...');
    db.transaction(() => {
      db.prepare('DELETE FROM foto_laporan').run();
      db.prepare('DELETE FROM laporan').run();
      db.prepare('DELETE FROM audit_log').run();
      db.prepare("DELETE FROM users WHERE role != 'super_admin' OR username != 'superadmin'").run();
      db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('role_permissions', ?, CURRENT_TIMESTAMP)")
        .run(JSON.stringify(DEFAULT_PERMISSIONS));
      db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('production_clean_v4', 'true', CURRENT_TIMESTAMP)").run();
    })();
  }

  // One-time sync: enable report viewing & submission for all roles (top-to-bottom synchronization)
  const syncFlag = db.prepare("SELECT value FROM settings WHERE key = 'sync_access_v1'").get();
  if (!syncFlag) {
    console.log('[DB] Sinkronisasi akses laporan untuk semua role...');
    db.transaction(() => {
      const row = db.prepare("SELECT value FROM settings WHERE key = 'role_permissions'").get();
      let parsed = {};
      try { parsed = (row && row.value) ? JSON.parse(row.value) : {}; } catch { parsed = {}; }
      for (const key of Object.keys(parsed)) {
        if (key === 'super_admin') continue;
        if (!parsed[key] || typeof parsed[key] !== 'object') continue;
        parsed[key].view_all_reports = true;
        parsed[key].submit_patrol = true;
        parsed[key].export_reports = parsed[key].export_reports !== false;
      }
      db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('role_permissions', ?, CURRENT_TIMESTAMP)")
        .run(JSON.stringify(parsed));
      db.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('sync_access_v1', 'true', CURRENT_TIMESTAMP)").run();
    })();
  }
}

module.exports = db;
module.exports.DB_PATH = DB_PATH;
module.exports.DEFAULT_KORIDORS = DEFAULT_KORIDORS;
module.exports.DEFAULT_CHECKLIST_ITEMS = DEFAULT_CHECKLIST_ITEMS;
module.exports.DEFAULT_PERMISSIONS = DEFAULT_PERMISSIONS;
module.exports.DEFAULT_PRODUCTION_CONFIG = DEFAULT_PRODUCTION_CONFIG;

try {
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schema);
  runSafeMigrations();
  console.log('[DB] Schema & Production configuration loaded successfully.');

  const runSeed = require('../database/seed');
  runSeed(db);
} catch (err) {
  console.error('[DB] Failed to initialize database:', err.message);
  process.exit(1);
}

process.on('exit', () => db.close());
process.on('SIGHUP', () => process.exit(128 + 1));
process.on('SIGINT', () => process.exit(128 + 2));
process.on('SIGTERM', () => process.exit(128 + 15));
