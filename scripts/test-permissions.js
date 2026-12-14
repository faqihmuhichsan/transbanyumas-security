const assert = require('assert');
const perms = require('../server/utils/permissions');

function run() {
  const map = perms.getRolePermissionsMap();
  assert.ok(map && typeof map === 'object', 'role permissions map must exist');
  assert.ok(map.super_admin, 'super_admin role must exist');

  const sa = { id: 1, role: 'super_admin' };
  assert.strictEqual(perms.hasPermission(sa, 'manage_users'), true);
  assert.strictEqual(perms.hasPermission(sa, 'backup_database'), true);
  assert.strictEqual(perms.isAdminPanelRole('super_admin'), true);

  const securityUser = { id: 2, role: 'security' };
  // security role may not exist in local DB; if it does, check submit_patrol.
  if (map.security) {
    assert.strictEqual(perms.hasPermission(securityUser, 'submit_patrol'), true);
    assert.strictEqual(perms.hasPermission(securityUser, 'manage_users'), false);
    assert.strictEqual(perms.isAdminPanelRole('security'), false);
  }

  // sanitizeRoleEntry must lock super-admin-only permissions for other roles.
  const sanitized = perms.sanitizeRoleEntry('custom', { label: 'Custom', view_all_reports: true });
  assert.strictEqual(sanitized.manage_users, false);
  assert.strictEqual(sanitized.manage_roles, false);
  assert.strictEqual(sanitized.view_audit_log, false);
  assert.strictEqual(sanitized.manage_settings, false);
  assert.strictEqual(sanitized.backup_database, false);

  // normalizeRoleKey basic.
  assert.strictEqual(perms.normalizeRoleKey('Admin Panel'), 'admin_panel');

  console.log('Permission tests passed.');
}

try {
  run();
} catch (err) {
  console.error('Permission tests failed:', err.message);
  process.exit(1);
}
