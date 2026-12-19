/**
 * Express Application Setup (Production Ready)
 * Security Patrol System - PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */
const express = require('express');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
require('dotenv').config();

const { generalLimiter } = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth');
const userRoutes = require('./routes/users');
const laporanRoutes = require('./routes/laporan');
const uploadRoutes = require('./routes/upload');
const auditRoutes = require('./routes/audit');
const settingsRoutes = require('./routes/settings');
const absensiRoutes = require('./routes/absensi');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

// Trust reverse proxy headers in production (Nginx / Cloudflare / Cloud Run)
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Security HTTP headers
app.use(
  helmet({
    contentSecurityPolicy: false, // Allows Tailwind CDN & Google Fonts
    crossOriginEmbedderPolicy: false,
  })
);

// CORS config
const corsOrigin = process.env.CORS_ORIGIN && process.env.CORS_ORIGIN !== '*'
  ? process.env.CORS_ORIGIN.split(',').map(s => s.trim())
  : '*';

app.use(
  cors({
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Logging (combined Apache format in production)
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(isProd ? 'combined' : 'dev'));
}

// Rate limiting
app.use('/api', generalLimiter);

// Body Parsers
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Version token for JS/CSS links (?v=...). A new deploy or restart gets a new token,
// so the browser fetches the changed files instead of a stale cached copy.
const publicDir = path.join(__dirname, '..', 'public');
const assetVersion = String(process.env.APP_VERSION || process.env.FLY_MACHINE_VERSION || '').trim() || String(Date.now());
const htmlCache = new Map();

function renderHtml(filePath) {
  if (htmlCache.has(filePath)) return htmlCache.get(filePath);
  const html = fs.readFileSync(filePath, 'utf8').replace(/([?&]v=)[0-9A-Za-z._-]+/g, `$1${assetVersion}`);
  htmlCache.set(filePath, html);
  return html;
}

const ROOT_HTML_PATHS = new Set(['/', '/index.html', '/public', '/public/', '/public/index.html']);

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const isRootHtml = ROOT_HTML_PATHS.has(req.path);
  if (!isRootHtml && !req.path.endsWith('.html')) return next();
  const rel = isRootHtml
    ? '/index.html'
    : (req.path.startsWith('/public/') ? req.path.slice('/public'.length) : req.path);
  const filePath = path.resolve(publicDir, '.' + rel);
  if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath)) return next();
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(renderHtml(filePath));
});

// Static files with clean production caching for media assets.
// Mounted at both root and /public so links like /public/admin.html keep working.
app.use('/public', express.static(path.join(__dirname, '..', 'public'), {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store');
    } else if (filePath.endsWith('.js')) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (isProd) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  },
}));
app.use(express.static(path.join(__dirname, '..', 'public'), {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store');
    } else if (filePath.endsWith('.js')) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (isProd) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
    }
  },
}));
app.use('/uploads', express.static(require('./config/paths').UPLOAD_DIR, {
  maxAge: isProd ? '7d' : 0,
}));

// Health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'OK',
    app: 'Security Patrol Trans Banyumas',
    mode: process.env.NODE_ENV || 'production',
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/laporan', laporanRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/audit-log', auditRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/absensi', absensiRoutes);

// Fallback for SPA routing
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ success: false, message: 'Endpoint tidak ditemukan.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(renderHtml(path.join(__dirname, '..', 'public', 'index.html')));
});

app.use(errorHandler);

module.exports = app;
