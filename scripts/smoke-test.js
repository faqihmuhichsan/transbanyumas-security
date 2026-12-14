const { spawn } = require('child_process');
const http = require('http');

const port = 3099;
const env = { ...process.env, PORT: String(port), NODE_ENV: 'test' };
const server = spawn(process.execPath, ['server/server.js'], { env, stdio: 'inherit' });

let done = false;
const finish = (code) => {
  if (done) return;
  done = true;
  try { server.kill(); } catch {}
  process.exit(code);
};

setTimeout(() => {
  http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
    let body = '';
    res.on('data', (c) => body += c);
    res.on('end', () => {
      console.log('HEALTH:', res.statusCode, body);
      finish(res.statusCode === 200 ? 0 : 1);
    });
  }).on('error', (err) => {
    console.error('HEALTH ERROR:', err.message);
    finish(1);
  });
}, 3000);

server.on('exit', (code) => {
  if (!done) finish(code || 1);
});
