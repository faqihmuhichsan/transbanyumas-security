/**
 * Server Entry Point (Production Ready)
 * Security Patrol System - PT. Banyumas Raya Transportasi ("Trans Banyumas")
 */
require('dotenv').config();
if (!process.env.NODE_ENV) process.env.NODE_ENV = 'production';

const http = require('http');
const app = require('./app');

// Initialize SQLite database, migrations & seeders
require('./config/database');

const PORT = process.env.PORT || 3000;
const server = http.createServer(app);

server.listen(PORT, () => {
  console.log('======================================================');
  console.log('🛡️  TRANS BANYUMAS SECURITY PATROL SYSTEM');
  console.log(`🚀 MODE : ${(process.env.NODE_ENV || 'production').toUpperCase()}`);
  console.log(`📡 URL  : http://localhost:${PORT}`);
  console.log(`🕒 TIME : ${new Date().toLocaleString('id-ID')}`);
  console.log('======================================================');
});

const shutdown = (signal) => {
  console.log(`\n[Server] Menerima sinyal ${signal}. Menutup server dengan aman...`);
  server.close(() => {
    console.log('[Server] Koneksi ditutup. Keluar.');
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[Server] Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('[Server] Uncaught Exception:', err.message);
});
