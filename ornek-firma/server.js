// Example of a company that installs Web Destek on its own systems.
// Its site (demo.html) loads client.js; its staff page (personel.html) embeds panel.js
// with a token that this backend gets from the support server.
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = 4000;
const STAFF_SECRET = 'demo-secret';

// Start the support server too, so the demo is one command: npm run demo
// It needs the database from docker-compose.yml: docker compose up -d postgres
process.env.STAFF_SECRET = STAFF_SECRET;
process.env.ALLOWED_ORIGINS = `http://localhost:${PORT}`;
process.env.DB_TYPE ??= 'postgres';
process.env.DB_HOST ??= 'localhost';
process.env.DB_USER ??= 'webdestek';
process.env.DB_NAME ??= 'webdestek';
require('../server.js');

// The company's backend signs the staff token itself (a JWT, HS256); a library like jsonwebtoken does the same.
function staffToken(staff, name) {
  const part = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ staff, name, exp: Math.floor(Date.now() / 1000) + 8 * 3600 })}`;
  return `${body}.${crypto.createHmac('sha256', STAFF_SECRET).update(body).digest('base64url')}`;
}

http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/personel')) {
      // In a real app this page is only shown to logged-in staff.
      const html = fs.readFileSync(path.join(__dirname, 'personel.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end(html.replace('{{TOKEN}}', staffToken('demo-personel', 'Demo Personel')));
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(fs.readFileSync(path.join(__dirname, 'demo.html')));
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(err.message);
  }
}).listen(PORT, () => {
  console.log(`Örnek firma sitesi: http://localhost:${PORT}/demo.html`);
  console.log(`Örnek firma personel sayfası: http://localhost:${PORT}/personel`);
});
