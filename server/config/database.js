/**
 * Database configuration - SQLite via better-sqlite3
 * Auto-creates database file, runs schema, and safely migrates existing tables.
 */
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, '..', 'database');
const DB_PATH = path.join(DB_DIR, 'security.db');
const SCHEMA_PATH = path.join(DB_DIR, 'schema.sql');

// Ensure the database directory exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

// Open (or create) the SQLite database
const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');
// Enable foreign keys
db.pragma('foreign_keys = ON');

const DEFAULT_KORIDORS = [
  'Koridor I (Pasar Pon - Terminal Ajibarang)',
  'Koridor II (Terminal Notog - Terminal Baturaden Bawah)',
  'Koridor III A (Terminal Bulupitu - Terminal Kebondalem)',
  'Koridor III B (Terminal Bulupitu - Terminal Kebondalem)',
  'Koridor IV (Terminal Bulupitu - Terminal Kejawar RSUD)',
  'Kantor Pusat (Pool Bus & Fasilitas)',
];

const DEFAULT_PERMISSIONS = {
  super_admin: {
    label: 'Super Admin',
    description: 'Kontrol penuh atas akun, role, hak akses, laporan, audit log, dan konfigurasi sistem.',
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
  admin: {
    label: 'Admin / Koordinator Lapangan',
    description: 'Fokus monitoring patroli harian, tindak lanjut temuan, rekap bulanan, dan daftar petugas security (read-only).',
    manage_users: false,
    manage_roles: false,
    view_all_reports: true,
    verify_reports: true,
    delete_reports: false,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: false,
  },
  security: {
    label: 'Petugas Security',
    description: 'Mengirim laporan patroli lapangan, bukti foto, koordinat GPS, riwayat pribadi, dan rekap shift.',
    manage_users: false,
    manage_roles: false,
    view_all_reports: false,
    verify_reports: false,
    delete_reports: false,
    export_reports: true,
    view_audit_log: false,
    manage_settings: false,
    backup_database: false,
    submit_patrol: true,
  },
};

function runSafeMigrations() {
  // Ensure settings table exists
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Inspect existing laporan table for columns and user_id nullable constraint
  const laporanCols = db.prepare('PRAGMA table_info(laporan)').all();
  const colNames = new Set(laporanCols.map(c => c.name));
  const userIdCol = laporanCols.find(c => c.name === 'user_id');
  const needsLaporanRebuild = userIdCol && userIdCol.notnull === 1;

  if (needsLaporanRebuild) {
    console.log('[DB] Migrating laporan table so user deletion preserves historical reports...');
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
        FROM laporan l
        LEFT JOIN users u ON l.user_id = u.id;

        DROP TABLE laporan;
        ALTER TABLE laporan_new RENAME TO laporan;

        CREATE INDEX IF NOT EXISTS idx_laporan_user_id ON laporan(user_id);
        CREATE INDEX IF NOT EXISTS idx_laporan_koridor ON laporan(koridor);
        CREATE INDEX IF NOT EXISTS idx_laporan_status ON laporan(status);
        CREATE INDEX IF NOT EXISTS idx_laporan_waktu ON laporan(waktu_patroli);
        CREATE INDEX IF NOT EXISTS idx_laporan_created ON laporan(created_at);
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
      if (!colNames.has(col)) {
        db.exec(`ALTER TABLE laporan ADD COLUMN ${col} ${def}`);
      }
    }
  }

  // Ensure audit_log has actor_username column and allows ON DELETE SET NULL cleanly
  const auditCols = db.prepare('PRAGMA table_info(audit_log)').all();
  const auditColNames = new Set(auditCols.map(c => c.name));
  if (!auditColNames.has('actor_username')) {
    db.exec('ALTER TABLE audit_log ADD COLUMN actor_username TEXT');
  }

  // Seed default settings if absent
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  insertSetting.run('koridor_list', JSON.stringify(DEFAULT_KORIDORS));
  insertSetting.run('role_permissions', JSON.stringify(DEFAULT_PERMISSIONS));
}

module.exports = db;
module.exports.DB_PATH = DB_PATH;
module.exports.DEFAULT_KORIDORS = DEFAULT_KORIDORS;
module.exports.DEFAULT_PERMISSIONS = DEFAULT_PERMISSIONS;

// Run schema migration on startup
try {
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf-8');
  db.exec(schema);
  runSafeMigrations();
  console.log('[DB] Schema & migrations loaded successfully.');

  // Auto-seed initial users if table is empty
  const usersCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (usersCount === 0) {
    console.log('[DB] Users table kosong, menjalankan auto-seed...');
    const runSeed = require('../database/seed');
    runSeed(db);
  }
} catch (err) {
  console.error('[DB] Failed to load schema:', err.message);
  process.exit(1);
}

// Graceful shutdown
process.on('exit', () => db.close());
process.on('SIGHUP', () => process.exit(128 + 1));
process.on('SIGINT', () => process.exit(128 + 2));
process.on('SIGTERM', () => process.exit(128 + 15));
