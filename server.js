const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const CODE_TTL_MS = 5 * 60 * 1000;
const STAFF_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const RRWEB_DIR = path.join(__dirname, 'node_modules/rrweb/dist');
const VENDOR_FILES = { '/rrweb.min.js': 'rrweb.min.js', '/rrweb.min.css': 'rrweb.min.css' };
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const AUDIT_FILE = path.join(DATA_DIR, 'audit.log');
const AUDIT_ACTIONS = ['consent', 'page', 'click', 'input', 'navigate'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

// { staffSecret, allowedOrigins }. staffSecret is shared only with the company's own backend,
// which uses it to get panel tokens for its staff. Env vars win over the setup wizard's file.
let config = loadConfig();
// One-time code printed to the logs, so only whoever runs the server can complete the setup.
const setupCode = config ? null : String(crypto.randomInt(100000, 1000000));

function loadConfig() {
  if (process.env.STAFF_SECRET) {
    const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
    return { staffSecret: process.env.STAFF_SECRET, allowedOrigins };
  }
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return null;
  }
}

// code -> { visitorKey, createdAt, joined, adminToken, visitorSocket, adminSocket }
const sessions = new Map();
// token -> { staff, expiresAt }
const staffTokens = new Map();

function newCode() {
  let code;
  do code = String(crypto.randomInt(100000, 1000000));
  while (sessions.has(code));
  return code;
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 10e6) req.destroy();
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(e); }
    });
  });
}

function push(socket, message) {
  if (socket && socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
}

// The server's own pages (panel, setup) are always allowed; other sites must be in the list.
// An empty list allows any site (local development only).
function isAllowedOrigin(origin, host) {
  if (!origin) return true;
  try {
    if (new URL(origin).host === host) return true;
  } catch {
    return false;
  }
  return !config?.allowedOrigins.length || config.allowedOrigins.includes(origin);
}

function isValidStaffToken(token) {
  return staffTokens.get(token)?.expiresAt > Date.now();
}

// Returns 'visitor', 'admin' or null depending on who is making the request.
function authenticate(session, { key, token }) {
  if (!session) return null;
  if (key && key === session.visitorKey) return 'visitor';
  if (token && token === session.adminToken && isValidStaffToken(token)) return 'admin';
  return null;
}

// One JSON line per event: who connected to which session, and when it ended.
function audit(event, data) {
  const line = JSON.stringify({ time: new Date().toISOString(), event, ...data });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.appendFile(AUDIT_FILE, line + '\n', err => err && console.error('audit.log yazılamadı:', err.message));
}

function endSession(code, endedBy) {
  const session = sessions.get(code);
  if (!session) return;
  sessions.delete(code);
  if (session.joined) {
    const durationSec = Math.round((Date.now() - session.joinedAt) / 1000);
    audit('session-ended', { code, staff: session.staff, endedBy, durationSec });
  }
  for (const socket of [session.visitorSocket, session.adminSocket]) {
    push(socket, { type: 'ended' });
    socket?.close();
  }
}

function serveStatic(req, res) {
  const urlPath = req.url.split('?')[0];
  const filePath = VENDOR_FILES[urlPath]
    ? path.join(RRWEB_DIR, VENDOR_FILES[urlPath])
    : path.join(PUBLIC_DIR, urlPath === '/' ? 'kurulum.html' : urlPath);
  if (!filePath.startsWith(PUBLIC_DIR) && !VENDOR_FILES[urlPath]) return sendJson(res, 403, { error: 'forbidden' });
  fs.readFile(filePath, (err, data) => {
    if (err) return sendJson(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

const routes = {
  'GET /api/setup': async (req, res) => {
    sendJson(res, 200, { configured: !!config });
  },

  // First-run wizard: saves the allowed sites and creates the staff secret.
  'POST /api/setup': async (req, res) => {
    if (config) return sendJson(res, 409, { error: 'Kurulum zaten yapılmış' });
    const { code, allowedOrigins } = await readBody(req);
    if (code !== setupCode) return sendJson(res, 401, { error: 'Kurulum kodu yanlış' });
    const origins = (allowedOrigins || []).map(o => new URL(o).origin);
    if (!origins.length) return sendJson(res, 400, { error: 'En az bir site adresi girin' });
    const newConfig = { staffSecret: crypto.randomBytes(32).toString('hex'), allowedOrigins: origins };
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(newConfig, null, 2), { mode: 0o600 });
    config = newConfig;
    sendJson(res, 200, newConfig);
  },

  // Visitor asks for a new support code.
  'POST /api/session': async (req, res) => {
    if (!config) return sendJson(res, 503, { error: 'Kurulum yapılmadı' });
    const code = newCode();
    const visitorKey = crypto.randomBytes(16).toString('hex');
    sessions.set(code, { visitorKey, createdAt: Date.now(), joined: false });
    sendJson(res, 200, { code, key: visitorKey });
  },

  // Called by the company's backend (never the browser) for a logged-in staff member.
  'POST /api/staff-token': async (req, res) => {
    const { secret, staff } = await readBody(req);
    if (!config || secret !== config.staffSecret) return sendJson(res, 401, { error: 'unauthorized' });
    const token = crypto.randomBytes(24).toString('hex');
    staffTokens.set(token, { staff: String(staff || ''), expiresAt: Date.now() + STAFF_TOKEN_TTL_MS });
    audit('staff-token', { staff: String(staff || '') });
    sendJson(res, 200, { token, expiresIn: STAFF_TOKEN_TTL_MS / 1000 });
  },

  // Staff enters the code. Each code can be joined only once.
  'POST /api/join': async (req, res) => {
    const { code, token } = await readBody(req);
    if (!isValidStaffToken(token)) return sendJson(res, 401, { error: 'Oturum süresi doldu, paneli yenileyin' });
    const session = sessions.get(code);
    if (!session || session.joined) return sendJson(res, 404, { error: 'Kod geçersiz veya kullanılmış' });
    session.joined = true;
    session.joinedAt = Date.now();
    session.adminToken = token;
    session.staff = staffTokens.get(token).staff;
    audit('session-joined', { code, staff: session.staff });
    push(session.visitorSocket, { type: 'admin-joined' });
    sendJson(res, 200, { ok: true });
  },
};

const server = http.createServer(async (req, res) => {
  // client.js runs on your own site, which may be on another domain.
  const origin = req.headers.origin;
  if (!isAllowedOrigin(origin, req.headers.host)) return sendJson(res, 403, { error: 'origin not allowed' });
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.end();

  const url = new URL(req.url, 'http://localhost');
  const handler = routes[`${req.method} ${url.pathname}`];
  if (!handler) return serveStatic(req, res);
  try {
    await handler(req, res, url.searchParams);
  } catch {
    sendJson(res, 400, { error: 'bad request' });
  }
});

// Both sides keep one WebSocket open. The first message proves who they are:
// { type: 'auth', code, key } for the visitor, { type: 'auth', code, token } for the staff panel.
// After that every message is relayed to the other side, in order.
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 10e6,
  // Page snapshots are large JSON; compression makes them several times smaller.
  perMessageDeflate: true,
  verifyClient: ({ origin, req }) => isAllowedOrigin(origin, req.headers.host),
});

wss.on('connection', socket => {
  let code, session, socketKey;

  socket.on('message', data => {
    let message;
    try { message = JSON.parse(data); } catch { return; }

    if (!session) {
      const candidate = sessions.get(message.code);
      const role = message.type === 'auth' && authenticate(candidate, message);
      if (!role) {
        push(socket, { type: 'ended' });
        return socket.close();
      }
      code = message.code;
      session = candidate;
      socketKey = role === 'visitor' ? 'visitorSocket' : 'adminSocket';
      // A newer connection (new page, new tab) wins; 4000 tells the old one not to reconnect.
      session[socketKey]?.close(4000);
      session[socketKey] = socket;
      // The visitor sends a full snapshot whenever both sides are (re)connected.
      if (role === 'visitor' && session.joined) push(socket, { type: 'admin-joined' });
      if (session.adminSocket && session.visitorSocket) push(session.visitorSocket, { type: 'admin-online' });
      return;
    }

    if (message.type === 'end') return endSession(code, socketKey === 'visitorSocket' ? 'customer' : 'staff');
    // The customer's page reports what the staff did there (and the customer's consent).
    if (message.type === 'audit') {
      if (socketKey !== 'visitorSocket' || !AUDIT_ACTIONS.includes(message.action)) return;
      const { action, url, title, target, value } = message;
      return audit(action, { code, staff: session.staff, url, title, target, value });
    }
    const target = socketKey === 'visitorSocket' ? session.adminSocket : session.visitorSocket;
    push(target, message);
  });

  socket.on('close', () => {
    if (session?.[socketKey] === socket) session[socketKey] = null;
  });
});

// Remove codes that were never used, and expired staff tokens.
setInterval(() => {
  for (const [code, session] of sessions) {
    if (!session.joined && Date.now() - session.createdAt > CODE_TTL_MS) endSession(code);
  }
  for (const [token] of staffTokens) {
    if (!isValidStaffToken(token)) staffTokens.delete(token);
  }
}, 30000);

server.listen(PORT, () => {
  console.log(`Destek sunucusu: http://localhost:${PORT}`);
  if (setupCode) {
    console.log(`Kurulum yapılmadı. Kurulum kodu: ${setupCode}`);
    console.log(`Kurulumu başlatmak için açın: http://localhost:${PORT}/?kod=${setupCode}`);
    console.log('(Başka bir sunucudaysa localhost yerine o sunucunun adresini yazın.)');
  }
});
