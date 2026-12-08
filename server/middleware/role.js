/**
 * Role-based and dynamic permission authorization middleware
 * Checks authenticated user's role or dynamic role permissions from settings.
 */
const { hasPermission, isAdminPanelRole } = require('../utils/permissions');

/**
 * Require one of the exact role keys
 * @param  {...string} roles - Allowed role keys, e.g. 'super_admin'
 * @returns {Function} Express middleware
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Akses ditolak. Silakan login terlebih dahulu.',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Akses ditolak. Anda tidak memiliki izin untuk aksi ini.',
      });
    }

    next();
  };
}

/**
 * Require at least one of the given dynamic permissions (super_admin always passes)
 * @param  {...string} permissions - Permission keys in role_permissions
 * @returns {Function} Express middleware
 */
function requirePermission(...permissions) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Akses ditolak. Silakan login terlebih dahulu.',
      });
    }

    if (req.user.role === 'super_admin' || permissions.some(p => hasPermission(req.user, p))) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: 'Akses ditolak. Role Anda tidak memiliki izin untuk fitur ini.',
    });
  };
}

/**
 * Require a role whose dashboard_type is 'admin_panel' (or super_admin)
 * @returns {Function} Express middleware
 */
function requireAdminPanel() {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Akses ditolak. Silakan login terlebih dahulu.',
      });
    }

    if (req.user.role === 'super_admin' || isAdminPanelRole(req.user.role)) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: 'Akses ditolak. Halaman ini hanya untuk peran Panel Kontrol / Admin.',
    });
  };
}

module.exports = { requireRole, requirePermission, requireAdminPanel };
