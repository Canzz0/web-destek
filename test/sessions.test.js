const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { freshDatabase, db } = require('./helper');
const board = require('../board');
const sessionLog = require('../sessions');
const { diskStorage, s3Storage } = require('../storage');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'web-destek-'));
const liveDir = path.join(tmp, 'oturumlar');
const disk = diskStorage(path.join(tmp, 'detaylar'), 'test-key');
const readLines = text => text.trim().split('\n').map(line => JSON.parse(line));

test.before(async () => {
  await freshDatabase();
  sessionLog.init(liveDir, disk);
});
test.after(() => db.source.destroy());

test('a finished session is one row, and its steps are in the detail file', async () => {
  const card = await board.create({ title: 'Ödeme sorunu', customerInfo: 'Ali, 4821' });
  const file = sessionLog.start({ code: '123456', staffId: 'ayse', cardId: card.id, customerInfo: card.customerInfo });
  sessionLog.step(file, { event: 'consent' });
  sessionLog.step(file, { event: 'input', url: 'https://firma.com/odeme', value: '[gizli]' });
  await sessionLog.end(file, 'staff');

  assert.deepStrictEqual(fs.readdirSync(liveDir), []);
  const { sessions } = await board.get(card.id);
  assert.strictEqual(sessions.length, 1);
  const [row] = sessions;
  assert.deepStrictEqual([row.code, row.staffId, row.customerInfo, row.endedBy], ['123456', 'ayse', 'Ali, 4821', 'staff']);
  assert.ok(row.durationSec >= 0);

  const url = new URL(await sessionLog.detailUrl(row.id), 'http://x');
  const detail = fs.readFileSync(disk.resolve(Object.fromEntries(url.searchParams)), 'utf8');
  assert.deepStrictEqual(readLines(detail).map(l => l.event), ['session-joined', 'consent', 'input', 'session-ended']);
});

test('sessions can be listed by staff and card', async () => {
  const file = sessionLog.start({ code: '654321', staffId: 'mehmet' });
  await sessionLog.end(file, 'customer');
  assert.deepStrictEqual((await sessionLog.list({ staffId: 'mehmet' })).map(s => s.code), ['654321']);
  assert.strictEqual((await sessionLog.list({ from: new Date(Date.now() + 864e5).toISOString() })).length, 0);
});

test('a session left running by a crash is recorded as unfinished on startup', async () => {
  const file = sessionLog.start({ code: '111111', staffId: 'ayse' });
  sessionLog.step(file, { event: 'page', url: 'https://firma.com' });
  const lastStep = JSON.parse(fs.readFileSync(file, 'utf8').trim().split('\n').at(-1)).time;
  await new Promise(resolve => setTimeout(resolve, 1100));
  await sessionLog.recover();
  const [row] = await sessionLog.list({ staffId: 'ayse' });
  assert.deepStrictEqual([row.code, row.endedBy], ['111111', 'yarim']);
  // The time the server was down is not counted.
  assert.strictEqual(new Date(row.endedAt).toISOString(), lastStep);
  assert.strictEqual(row.durationSec, 0);
  assert.deepStrictEqual(fs.readdirSync(liveDir), []);
});

test('disk links stop working when they expire or are changed', async () => {
  const file = path.join(tmp, 'x.jsonl');
  fs.writeFileSync(file, '{}\n');
  await disk.put('a/x.jsonl', file);
  const params = Object.fromEntries(new URL(await disk.url('a/x.jsonl', 60), 'http://x').searchParams);
  assert.ok(disk.resolve(params));
  assert.strictEqual(disk.resolve({ ...params, key: '../config.json' }), null);
  assert.strictEqual(disk.resolve({ ...params, expires: String(Date.now() - 1) }), null);
});

// Runs when an S3-compatible server is given, e.g. S3_ENDPOINT=http://localhost:8333 S3_BUCKET=webdestek
test('S3 storage uploads the file and gives a working presigned link', { skip: !process.env.S3_ENDPOINT }, async () => {
  const s3 = s3Storage({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION || 'us-east-1',
    bucket: process.env.S3_BUCKET,
    accessKeyId: process.env.S3_ACCESS_KEY || 'test',
    secretAccessKey: process.env.S3_SECRET_KEY || 'test',
  });
  const file = path.join(tmp, 's3.jsonl');
  fs.writeFileSync(file, '{"event":"page"}\n');
  await s3.put('test/s3.jsonl', file);
  const res = await fetch(await s3.url('test/s3.jsonl', 60));
  assert.strictEqual(await res.text(), '{"event":"page"}\n');
});
