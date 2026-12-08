/**
 * One-off maintenance script.
 * Backs up the current role_permissions setting, then enables
 * view_all_reports + verify_reports for the HRD role only.
 *
 * Usage: node scripts/enable-hrd-report-perms.js
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const dbPath = path.join(__dirname, '..', 'server', 'database', 'security.db');
const targetRole = 'hrd';
const wantedPerms = ['view_all_reports', 'verify_reports'];

const db = new Database(dbPath);

const row = db.prepare("SELECT value, updated_at FROM settings WHERE key = 'role_permissions'").get();
if (!row) {
  console.error('Setting role_permissions tidak ditemukan. Dibatalkan.');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = path.join(process.env.TEMP || process.env.TMP || '/tmp', `role_permissions_backup_${stamp}.json`);
fs.writeFileSync(backupPath, row.value, 'utf8');
console.log('Backup nilai lama  :', backupPath);
console.log('Updated_at lama    :', row.updated_at);

const map = JSON.parse(row.value);
const before = map[targetRole];
if (!before) {
  console.error(`Role "${targetRole}" tidak ada di role_permissions. Dibatalkan.`);
  process.exit(1);
}

const snapshot = {};
for (const p of wantedPerms) snapshot[p] = before[p];

db.close();

// Same write path the Super Admin matrix uses (sanitizes + upserts the setting).
const { saveRolePermissionsMap, getRolePermissionsMap } = require('../server/utils/permissions');

const next = JSON.parse(JSON.stringify(map));
for (const p of wantedPerms) next[targetRole][p] = true;
saveRolePermissionsMap(next);

const after = getRolePermissionsMap()[targetRole];
console.log('\nPerubahan role hrd:');
for (const p of wantedPerms) {
  console.log(`  ${p}: ${snapshot[p]} -> ${after[p]}`);
}
console.log('\nRingkasan izin hrd sekarang:');
console.log(JSON.stringify({
  view_all_reports: after.view_all_reports,
  verify_reports: after.verify_reports,
  approve_cuti: after.approve_cuti,
  export_reports: after.export_reports,
  dashboard_type: after.dashboard_type,
}, null, 2));
