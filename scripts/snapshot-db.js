/**
 * Membuat snapshot database SQLite yang konsisten (WAL di-checkpoint dulu)
 * sebagai satu file bersih, siap diunggah ke volume host produksi.
 *
 * Usage: node scripts/snapshot-db.js [output]
 * Default output: ./snapshot/security.db
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const source = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, '..', 'server', 'database', 'security.db');
const target = path.resolve(process.argv[2] || path.join(__dirname, '..', 'snapshot', 'security.db'));

if (!fs.existsSync(source)) {
  console.error('Database tidak ditemukan:', source);
  process.exit(1);
}

fs.mkdirSync(path.dirname(target), { recursive: true });

const db = new Database(source);
db.pragma('wal_checkpoint(TRUNCATE)');
db.backup(target)
  .then(() => {
    db.close();
    const size = (fs.statSync(target).size / 1024).toFixed(1);
    const users = new Database(target, { readonly: true }).prepare('SELECT COUNT(*) as c FROM users').get().c;
    console.log(`Snapshot dibuat : ${target} (${size} KB, ${users} akun)`);
  })
  .catch((err) => {
    console.error('Gagal membuat snapshot:', err.message);
    process.exit(1);
  });
