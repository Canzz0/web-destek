const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const { freshDatabase, dbConfig, db } = require('./helper');

const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const SECRET = 'test-secret';
let server;

function call(method, url, { body, token } = {}) {
  return fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  }).then(async res => ({ status: res.status, data: await res.json() }));
}

async function tokenFor(staff, name) {
  return (await call('POST', '/api/staff-token', { body: { secret: SECRET, staff, name } })).data.token;
}

test.before(async () => {
  await freshDatabase();
  await db.source.destroy();
  server = spawn(process.execPath, [path.join(__dirname, '../server.js')], {
    env: {
      ...process.env,
      PORT,
      STAFF_SECRET: SECRET,
      DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'web-destek-')),
      DB_TYPE: dbConfig.type, DB_HOST: dbConfig.host, DB_PORT: dbConfig.port || '', DB_USER: dbConfig.username, DB_PASSWORD: dbConfig.password, DB_NAME: dbConfig.database,
      S3_BUCKET: '',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(resolve => server.stdout.on('data', chunk => String(chunk).includes('Destek sunucusu') && resolve()));
});
test.after(() => server.kill());

test('panel routes need a staff token', async () => {
  for (const [method, url] of [['GET', '/api/board'], ['POST', '/api/cards'], ['GET', '/api/cards/1'], ['PATCH', '/api/cards/1'], ['GET', '/api/sessions']]) {
    assert.strictEqual((await call(method, url, { token: 'yanlis' })).status, 401, `${method} ${url}`);
  }
});

test('error reports need the right secret and are grouped on one card', async () => {
  assert.strictEqual((await call('POST', '/api/cards', { body: { secret: 'yanlis', title: 'Hata' } })).status, 401);
  const first = await call('POST', '/api/cards', { body: { secret: SECRET, title: 'API 500 /fatura', fingerprint: 'f1' } });
  const second = await call('POST', '/api/cards', { body: { secret: SECRET, title: 'API 500 /fatura', fingerprint: 'f1' } });
  assert.deepStrictEqual(first.data, { id: first.data.id, created: true, occurrenceCount: 1 });
  assert.deepStrictEqual(second.data, { id: first.data.id, created: false, occurrenceCount: 2 });
  assert.strictEqual((await call('POST', '/api/cards', { body: { secret: SECRET } })).status, 400);
});

test('staff open, move, assign and comment on cards', async () => {
  const token = await tokenFor('ayse', 'Ayşe Yılmaz');
  const { data: card } = await call('POST', '/api/cards', { token, body: { title: 'Fatura indirilemiyor' } });
  await call('PATCH', `/api/cards/${card.id}`, { token, body: { status: 'yapiliyor', assigneeId: 'ayse' } });
  await call('POST', `/api/cards/${card.id}/comments`, { token, body: { body: 'Bakıyorum' } });

  const { data: boardData } = await call('GET', '/api/board', { token });
  assert.strictEqual(boardData.me, 'ayse');
  assert.ok(boardData.staff.some(s => s.id === 'ayse' && s.name === 'Ayşe Yılmaz'));
  const onBoard = boardData.cards.find(c => c.id === card.id);
  assert.deepStrictEqual([onBoard.status, onBoard.assigneeId, onBoard.createdBy], ['yapiliyor', 'ayse', undefined]);
  const { data: full } = await call('GET', `/api/cards/${card.id}`, { token });
  assert.deepStrictEqual([full.createdBy, full.comments[0].body], ['ayse', 'Bakıyorum']);
});

test('a session joined from a card is recorded on the card with a detail link', async () => {
  const token = await tokenFor('mehmet');
  const { data: card } = await call('POST', '/api/cards', { token, body: { title: 'Bağlanılacak', customerInfo: 'Zeynep' } });
  const { data: { code, key } } = await call('POST', '/api/session');
  assert.strictEqual((await call('POST', '/api/join', { body: { code, token, cardId: card.id } })).status, 200);

  const visitor = new WebSocket(`ws://localhost:${PORT}/ws`);
  await new Promise(resolve => visitor.on('open', resolve));
  visitor.send(JSON.stringify({ type: 'auth', code, key }));
  visitor.send(JSON.stringify({ type: 'audit', action: 'consent' }));
  visitor.send(JSON.stringify({ type: 'end' }));
  await new Promise(resolve => visitor.on('close', resolve));

  let sessions = [];
  for (let i = 0; i < 20 && !sessions.length; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
    sessions = (await call('GET', `/api/cards/${card.id}`, { token })).data.sessions;
  }
  assert.deepStrictEqual([sessions[0].staffId, sessions[0].customerInfo, sessions[0].endedBy], ['mehmet', 'Zeynep', 'customer']);

  const { data: { url } } = await call('GET', `/api/sessions/${sessions[0].id}/detail`, { token });
  const detail = await (await fetch(BASE + url)).text();
  assert.deepStrictEqual(detail.trim().split('\n').map(l => JSON.parse(l).event), ['session-joined', 'consent', 'session-ended']);
  assert.strictEqual((await fetch(BASE + url.replace('sig=', 'sig=0'))).status, 404);
});

test('a shorter token can be given, but never a longer one', async () => {
  const short = await call('POST', '/api/staff-token', { body: { secret: SECRET, staff: 'satici', expiresIn: 600 } });
  const long = await call('POST', '/api/staff-token', { body: { secret: SECRET, staff: 'satici', expiresIn: 999999 } });
  assert.deepStrictEqual([short.data.expiresIn, long.data.expiresIn], [600, 28800]);
});

function signJwt(claims, secret = SECRET, alg = 'HS256') {
  const part = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const body = `${part({ alg, typ: 'JWT' })}.${part(claims)}`;
  return `${body}.${require('crypto').createHmac('sha256', secret).update(body).digest('base64url')}`;
}

test('a JWT signed by the company with the secret opens the board', async () => {
  const now = Math.floor(Date.now() / 1000);
  const token = signJwt({ staff: 'zeynep', name: 'Zeynep Kaya', exp: now + 3600 });
  const { status, data } = await call('GET', '/api/board', { token });
  assert.strictEqual(status, 200);
  assert.strictEqual(data.me, 'zeynep');
  assert.ok(data.staff.some(s => s.id === 'zeynep' && s.name === 'Zeynep Kaya'));

  for (const bad of [
    signJwt({ staff: 'zeynep', exp: now + 3600 }, 'yanlis'),
    signJwt({ staff: 'zeynep', exp: now - 10 }),
    signJwt({ staff: 'zeynep', exp: now + 10 * 3600 }),
    signJwt({ staff: 'zeynep' }),
    signJwt({ staff: 'zeynep', exp: now + 3600 }, SECRET, 'none'),
  ]) {
    assert.strictEqual((await call('GET', '/api/board', { token: bad })).status, 401);
  }
});
