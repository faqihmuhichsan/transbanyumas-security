-- =============================================
-- Security Patrol System - Database Schema
-- PT. Banyumas Raya Transportasi (Trans Banyumas)
-- =============================================

-- Users table
CREATE TABLE IF NOT EXISTS users (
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
  is_active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Laporan (patrol report) table
CREATE TABLE IF NOT EXISTS laporan (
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

-- Foto (photo) for laporan
CREATE TABLE IF NOT EXISTS foto_laporan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  laporan_id INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  original_name TEXT,
  file_size INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (laporan_id) REFERENCES laporan(id) ON DELETE CASCADE
);

-- Pengajuan Cuti / Izin / Tukar Shift / Tukar Libur / Long Shift / Umumnya
CREATE TABLE IF NOT EXISTS pengajuan_cuti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  pemohon_nama TEXT NOT NULL,
  pemohon_no_id TEXT NOT NULL,
  pemohon_divisi TEXT DEFAULT 'SECURITY',
  jenis_permohonan TEXT NOT NULL CHECK(jenis_permohonan IN ('Izin', 'Long Shift', 'Cuti', 'Tukar Shift', 'Tukar Libur', 'Umumnya')),
  tgl_pengajuan DATE NOT NULL,
  tgl_mulai DATE NOT NULL,
  tgl_selesai DATE NOT NULL,
  tgl_masuk DATE NOT NULL,
  jumlah_hari INTEGER DEFAULT 1,
  alasan TEXT NOT NULL,
  pengganti_nama TEXT,
  pengganti_no_id TEXT,
  pengganti_divisi TEXT DEFAULT 'SECURITY',
  kota_surat TEXT DEFAULT 'Purwokerto',
  pernyataan_setuju INTEGER DEFAULT 1,
  status TEXT NOT NULL CHECK(status IN ('menunggu', 'disetujui', 'ditolak')) DEFAULT 'menunggu',
  catatan_approver TEXT,
  disetujui_oleh TEXT,
  disetujui_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Audit log
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  actor_username TEXT,
  action TEXT NOT NULL,
  target_table TEXT,
  target_id INTEGER,
  detail TEXT,
  ip_address TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- System settings & Role Permissions
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_laporan_user_id ON laporan(user_id);
CREATE INDEX IF NOT EXISTS idx_laporan_koridor ON laporan(koridor);
CREATE INDEX IF NOT EXISTS idx_laporan_status ON laporan(status);
CREATE INDEX IF NOT EXISTS idx_laporan_waktu ON laporan(waktu_patroli);
CREATE INDEX IF NOT EXISTS idx_laporan_created ON laporan(created_at);
CREATE INDEX IF NOT EXISTS idx_foto_laporan_id ON foto_laporan(laporan_id);
CREATE INDEX IF NOT EXISTS idx_cuti_user_id ON pengajuan_cuti(user_id);
CREATE INDEX IF NOT EXISTS idx_cuti_status ON pengajuan_cuti(status);
CREATE INDEX IF NOT EXISTS idx_cuti_tgl_mulai ON pengajuan_cuti(tgl_mulai);
CREATE INDEX IF NOT EXISTS idx_audit_user_id ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
