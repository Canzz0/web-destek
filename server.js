const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const db = require('./db');
const board = require('./board');
const sessionLog = require('./sessions');
const { s3Storage, diskStorage } = require('./storage');

const PORT = process.env.PORT || 3000;
const CODE_TTL_MS = 5 * 60 * 1000;
const STAFF_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const RRWEB_DIR = path.join(__dirname, 'node_modules/rrweb/dist');
const VENDOR_FILES = { '/rrweb.min.js': 'rrweb.min.js', '/rrweb.min.css': 'rrweb.min.css' };
// Each module has its own embed script; all of them are panel.js, which picks the module by file name.
const MODULE_SCRIPTS = ['/pano.js', '/destek.js', '/oturumlar.js', '/personel.js'];
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const AUDIT_ACTIONS = ['consent', 'page', 'click', 'input', 'navigate'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

// { staffSecret, allowedOrigins, db, storage }. staffSecret is shared only with the company's own backend,
// which uses it to get panel tokens for its staff. db: { type, host, port, username, password, database }.
// storage: { endpoint, region, bucket, accessKeyId, secretAccessKey }, or null for the local disk.
// Env vars win over the setup wizard's file.
const envConfig = loadEnvConfig();
let config = loadConfig();
// One-time code printed to the logs, so only whoever runs the server can complete the setup.
const setupCode = config ? null : String(crypto.randomInt(100000, 1000000));

function loadEnvConfig() {
  const env = process.env;
  const result = {};
  if (env.STAFF_SECRET) {
    result.staffSecret = env.STAFF_SECRET;
    result.allowedOrigins = (env.ALLOWED_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
  }
  if (env.DB_TYPE) {
    result.db = { type: env.DB_TYPE, host: env.DB_HOST, port: env.DB_PORT, username: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME };
  }
  if (env.S3_BUCKET) {
    result.storage = { endpoint: env.S3_ENDPOINT, region: env.S3_REGION, bucket: env.S3_BUCKET, accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY };
  }
  return result;
}

function loadConfig() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch { /* not set up yet */ }
  const merged = { storage: null, ...saved, ...envConfig };
  return merged.staffSecret && merged.db ? merged : null;
}

const detailFiles = () => diskStorage(path.join(DATA_DIR, 'detaylar'), config.staffSecret);

// Connects to the database (running migrations) and picks where session details are stored.
async function startServices() {
  await db.connect(config.db);
  sessionLog.init(path.join(DATA_DIR, 'oturumlar'), config.storage ? s3Storage(config.storage) : detailFiles());
  await sessionLog.recover();
}

// code -> { visitorKey, createdAt, joined, adminToken, staff, logFile, visitorSocket, adminSocket }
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

// Panel pages send the token in the Authorization header or the request body. Returns { staff, token } or null.
// The token is either one from /api/staff-token or a JWT the company's backend signed with the staff secret.
async function staffOf(req, body) {
  const token = req.headers.authorization?.replace(/^Bearer /, '') || body?.token;
  if (!isValidStaffToken(token) && !(await acceptSignedToken(token))) return null;
  return { staff: staffTokens.get(token).staff, token };
}

// HS256 JWT: { staff, name?, exp }. Valid for at most 8 hours, like tokens from /api/staff-token.
function verifyJwt(token, secret) {
  const [header, payload, signature] = String(token || '').split('.');
  if (!signature) return null;
  const expected = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest('base64url');
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    if (JSON.parse(Buffer.from(header, 'base64url')).alg !== 'HS256') return null;
    return JSON.parse(Buffer.from(payload, 'base64url'));
  } catch {
    return null;
  }
}

const CLOCK_SKEW_MS = 5 * 60 * 1000;

async function acceptSignedToken(token) {
  const claims = config && verifyJwt(token, config.staffSecret);
  const expiresAt = claims?.exp * 1000;
  if (!claims?.staff || !(expiresAt > Date.now()) || expiresAt > Date.now() + STAFF_TOKEN_TTL_MS + CLOCK_SKEW_MS) return false;
  await board.upsertStaff(String(claims.staff), claims.name && String(claims.name));
  staffTokens.set(token, { staff: String(claims.staff), expiresAt });
  return true;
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

async function issueStaffToken(staff, name, ttl) {
  const token = crypto.randomBytes(24).toString('hex');
  await board.upsertStaff(staff, name);
  staffTokens.set(token, { staff, expiresAt: Date.now() + ttl });
  return token;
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

function endSession(code, endedBy) {
  const session = sessions.get(code);
  if (!session) return;
  sessions.delete(code);
  if (session.logFile) {
    sessionLog.end(session.logFile, endedBy).catch(err => console.error('Oturum kaydı yazılamadı:', err.message));
  }
  for (const socket of [session.visitorSocket, session.adminSocket]) {
    push(socket, { type: 'ended' });
    socket?.close();
  }
}

function serveStatic(req, res) {
  const requested = req.url.split('?')[0];
  const urlPath = MODULE_SCRIPTS.includes(requested) ? '/panel.js' : requested;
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

// Panel routes answer 401 unless the request carries a valid staff token.
const staffRoute = handler => async (req, res, params, id) => {
  const body = ['POST', 'PATCH'].includes(req.method) ? await readBody(req) : {};
  const auth = await staffOf(req, body);
  if (!auth) return sendJson(res, 401, { error: 'Oturum süresi doldu, paneli yenileyin' });
  return handler({ res, params, id, body, ...auth });
};

const routes = {
  'GET /api/setup': async (req, res) => {
    sendJson(res, 200, { configured: !!config, dbFromEnv: !!envConfig.db, storageFromEnv: !!envConfig.storage });
  },

  // First-run wizard: saves the allowed sites, database and storage, and creates the staff secret.
  'POST /api/setup': async (req, res) => {
    if (config) return sendJson(res, 409, { error: 'Kurulum zaten yapılmış' });
    const body = await readBody(req);
    if (body.code !== setupCode) return sendJson(res, 401, { error: 'Kurulum kodu yanlış' });
    let origins;
    try {
      origins = (body.allowedOrigins || []).map(o => new URL(o).origin);
    } catch {
      return sendJson(res, 400, { error: 'Site adreslerini https://site.com biçiminde yazın' });
    }
    if (!origins.length) return sendJson(res, 400, { error: 'En az bir site adresi girin' });
    const saved = {
      staffSecret: crypto.randomBytes(32).toString('hex'),
      allowedOrigins: origins,
      db: envConfig.db || body.db,
      storage: envConfig.storage || (body.storage?.bucket ? body.storage : null),
    };
    try {
      await db.testConnection(saved.db);
    } catch (err) {
      return sendJson(res, 400, { error: `Veritabanına bağlanılamadı: ${err.message}` });
    }
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(saved, null, 2), { mode: 0o600 });
    config = loadConfig();
    try {
      await startServices();
    } catch (err) {
      config = null;
      fs.unlinkSync(CONFIG_FILE);
      throw err;
    }
    // Lets whoever finished the setup open the board right away, before writing any integration.
    const trialToken = await issueStaffToken('kurulum', 'Kurulum (deneme)', 60 * 60 * 1000);
    sendJson(res, 200, { staffSecret: config.staffSecret, allowedOrigins: config.allowedOrigins, trialToken });
  },

  // Visitor asks for a new support code.
  'POST /api/session': async (req, res) => {
    const code = newCode();
    const visitorKey = crypto.randomBytes(16).toString('hex');
    sessions.set(code, { visitorKey, createdAt: Date.now(), joined: false });
    sendJson(res, 200, { code, key: visitorKey });
  },

  // Called by the company's backend (never the browser) for a logged-in staff member.
  // expiresIn (seconds) can only shorten the token, e.g. for a vendor's support engineer.
  'POST /api/staff-token': async (req, res) => {
    const { secret, staff, name, expiresIn } = await readBody(req);
    if (secret !== config.staffSecret) return sendJson(res, 401, { error: 'unauthorized' });
    if (!staff) return sendJson(res, 400, { error: 'staff gerekli' });
    const ttl = Math.min(STAFF_TOKEN_TTL_MS, (Number(expiresIn) || Infinity) * 1000);
    sendJson(res, 200, { token: await issueStaffToken(String(staff), name && String(name), ttl), expiresIn: Math.round(ttl / 1000) });
  },

  // Staff enters the code, optionally from a card. Each code can be joined only once.
  'POST /api/join': staffRoute(async ({ res, body, staff, token }) => {
    const card = body.cardId ? await board.get(Number(body.cardId)) : null;
    // Checked after the card lookup, so two staff joining the same code at once cannot both claim it.
    const session = sessions.get(body.code);
    if (!session || session.joined) return sendJson(res, 404, { error: 'Kod geçersiz veya kullanılmış' });
    session.joined = true;
    session.adminToken = token;
    session.staff = staff;
    session.logFile = sessionLog.start({ code: body.code, staffId: staff, cardId: card?.id, customerInfo: card?.customerInfo });
    push(session.visitorSocket, { type: 'admin-joined' });
    sendJson(res, 200, { ok: true });
  }),

  'GET /api/board': staffRoute(async ({ res, staff }) => {
    sendJson(res, 200, { ...(await board.board()), me: staff });
  }),

  // With the staff secret: an error or request from the company's systems. With a token: a card opened by staff.
  'POST /api/cards': async (req, res) => {
    const body = await readBody(req);
    if (body.secret !== undefined) {
      if (body.secret !== config.staffSecret) return sendJson(res, 401, { error: 'unauthorized' });
      return sendJson(res, 200, await board.ingest(body));
    }
    const auth = await staffOf(req, body);
    if (!auth) return sendJson(res, 401, { error: 'Oturum süresi doldu, paneli yenileyin' });
    const { title, description, customerInfo, kind } = body;
    sendJson(res, 200, await board.create({ title, description, customerInfo, kind, createdBy: auth.staff }));
  },

  'GET /api/cards/:id': staffRoute(async ({ res, id }) => {
    sendJson(res, 200, await board.get(id));
  }),

  'PATCH /api/cards/:id': staffRoute(async ({ res, id, body }) => {
    const { title, description, customerInfo, assigneeId, status, position } = body;
    sendJson(res, 200, await board.update(id, { title, description, customerInfo, assigneeId, status, position }));
  }),

  'POST /api/cards/:id/comments': staffRoute(async ({ res, id, body, staff }) => {
    sendJson(res, 200, await board.addComment(id, staff, body.body));
  }),

  'PATCH /api/staff': staffRoute(async ({ res, body }) => {
    await board.setStaffActive(body.id, body.active);
    sendJson(res, 200, { ok: true });
  }),

  'GET /api/sessions': staffRoute(async ({ res, params }) => {
    sendJson(res, 200, await sessionLog.list(Object.fromEntries(params)));
  }),

  'GET /api/sessions/:id/detail': staffRoute(async ({ res, id }) => {
    const url = await sessionLog.detailUrl(id);
    if (!url) return sendJson(res, 404, { error: 'Detay bulunamadı' });
    sendJson(res, 200, { url });
  }),

  // Detail files on the local disk, opened through the expiring links made above.
  'GET /api/detail-file': async (req, res, params) => {
    const file = !config.storage && detailFiles().resolve(Object.fromEntries(params));
    if (!file || !fs.existsSync(file)) return sendJson(res, 404, { error: 'Bağlantının süresi dolmuş' });
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    fs.createReadStream(file).pipe(res);
  },
};

const server = http.createServer(async (req, res) => {
  // client.js runs on your own site, which may be on another domain.
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', origin || '*');
  res.setHeader('Vary', 'Origin');
  if (!isAllowedOrigin(origin, req.headers.host)) return sendJson(res, 403, { error: 'origin not allowed' });
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.end();

  const url = new URL(req.url, 'http://localhost');
  // /api/cards/42/comments is routed as /api/cards/:id/comments with id 42.
  const id = Number(url.pathname.match(/\/(\d+)(?=\/|$)/)?.[1]);
  const handler = routes[`${req.method} ${url.pathname.replace(/\/\d+(?=\/|$)/, '/:id')}`];
  if (!handler) return serveStatic(req, res);
  if (!config && !url.pathname.startsWith('/api/setup')) return sendJson(res, 503, { error: 'Kurulum yapılmadı' });
  try {
    await handler(req, res, url.searchParams, id);
  } catch (err) {
    if (err instanceof board.BoardError) return sendJson(res, 400, { error: err.message });
    if (err instanceof SyntaxError) return sendJson(res, 400, { error: 'bad request' });
    console.error(err);
    sendJson(res, 500, { error: 'Sunucu hatası' });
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
      if (socketKey !== 'visitorSocket' || !session.logFile || !AUDIT_ACTIONS.includes(message.action)) return;
      const { action, url, title, target, value } = message;
      return sessionLog.step(session.logFile, { event: action, url, title, target, value });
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

// The database is ready (migrations applied) before the server takes any request.
(async () => {
  if (config) {
    try {
      await startServices();
    } catch (err) {
      console.error('Veritabanı açılamadı:', err.message);
      process.exit(1);
    }
  }
  server.listen(PORT, () => {
    console.log(`Destek sunucusu: http://localhost:${PORT}`);
    if (setupCode) {
      console.log(`Kurulum yapılmadı. Kurulum kodu: ${setupCode}`);
      console.log(`Kurulumu başlatmak için açın: http://localhost:${PORT}/?kod=${setupCode}`);
      console.log('(Başka bir sunucudaysa localhost yerine o sunucunun adresini yazın.)');
    }
  });
})();
