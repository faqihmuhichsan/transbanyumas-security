/**
 * Filesystem paths that must survive restarts in production.
 * On hosts with an ephemeral filesystem (SnapDeploy) keep the defaults;
 * on hosts with a persistent volume (Fly.io, VPS) point DB_PATH and
 * UPLOAD_DIR at the mounted volume, e.g. /data/security.db.
 */
require('dotenv').config();
const path = require('path');

const SERVER_DIR = path.join(__dirname, '..');

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(SERVER_DIR, 'database', 'security.db');

const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(SERVER_DIR, 'uploads');

module.exports = { DB_PATH, UPLOAD_DIR };
