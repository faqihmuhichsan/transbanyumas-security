/**
 * One-off maintenance script.
 * Backs up the current role_permissions setting, then enables
 * view_all_reports + verify_reports for the HRD role only.
 * Every run writes an audit_log entry (actor: maintenance-script, role: system)
 * so the change is traceable even though no user session is involved.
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
const { auditLog } = require('../server/utils/logger');
const appDb = require('../server/config/database');

const next = JSON.parse(JSON.stringify(map));
for (const p of wantedPerms) next[targetRole][p] = true;
saveRolePermissionsMap(next);

const after = getRolePermissionsMap()[targetRole];
const changes = {};
const alreadyEnabled = [];
for (const p of wantedPerms) {
  if (snapshot[p] === after[p]) {
    alreadyEnabled.push(p);
  } else {
    changes[p] = { from: snapshot[p], to: after[p] };
  }
}

// Audit trail: this script runs outside any user session, so the actor is recorded
// as the maintenance script itself rather than a user account.
auditLog({
  userId: null,
  actorUsername: 'maintenance-script',
  actorNama: 'Skrip Maintenance (enable-hrd-report-perms.js)',
  actorRole: 'system',
  action: 'UPDATE_ROLE_PERMISSIONS',
  targetTable: 'settings',
  targetId: null,
  detail: {
    source: 'maintenance_script',
    script: 'scripts/enable-hrd-report-perms.js',
    setting_key: 'role_permissions',
    role: targetRole,
    changed_at: new Date().toISOString(),
    changes: Object.keys(changes).length ? { [targetRole]: changes } : {},
    already_enabled: alreadyEnabled,
    unchanged_roles: Object.keys(map).filter((k) => k !== targetRole),
    backup_file: backupPath,
    note: Object.keys(changes).length
      ? 'Perubahan diterapkan langsung ke tabel settings tanpa sesi pengguna, dicatat otomatis oleh skrip maintenance. Tidak ada akun pengguna yang bertindak sebagai pelaku.'
      : 'Skrip maintenance dijalankan ulang; izin sudah aktif sehingga tidak ada nilai yang berubah.',
  },
  ipAddress: null,
  userAgent: 'maintenance-script:node',
});

const auditRow = appDb.prepare('SELECT id, created_at FROM audit_log ORDER BY id DESC LIMIT 1').get();
console.log('\nAudit log tercatat:', auditRow ? `#${auditRow.id} (${auditRow.created_at})` : 'tidak terbaca');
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
