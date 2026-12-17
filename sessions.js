// Support session records. While a session runs, every step is appended to a local JSON Lines file.
// When it ends, the file goes to storage and the database gets one row for the session.
const fs = require('fs');
const path = require('path');
const { Between, MoreThanOrEqual, LessThanOrEqual } = require('typeorm');
const db = require('./db');

const DETAIL_LINK_SEC = 15 * 60;
let dir, storage;

// liveDir: where running sessions are written; target: a storage from storage.js
function init(liveDir, target) {
  dir = liveDir;
  storage = target;
  fs.mkdirSync(dir, { recursive: true });
}

const writeLine = (file, data, time = new Date()) => fs.appendFileSync(file, JSON.stringify({ time: time.toISOString(), ...data }) + '\n');
const readLines = file => fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));

// The first line describes the session, so a file left behind by a crash can still be recorded.
function start({ code, staffId, cardId, customerInfo }) {
  const startedAt = new Date();
  const file = path.join(dir, `${code}-${startedAt.getTime()}.jsonl`);
  writeLine(file, { event: 'session-joined', code, staff: staffId, cardId: cardId || null, customerInfo: customerInfo || null });
  return file;
}

function step(file, data) {
  writeLine(file, data);
}

async function end(file, endedBy) {
  const first = readLines(file)[0];
  // An unfinished session ends at its last recorded step, not when the server came back.
  const endedAt = endedBy === 'yarim' ? new Date(readLines(file).at(-1).time) : new Date();
  writeLine(file, { event: 'session-ended', endedBy }, endedAt);
  const startedAt = new Date(first.time);
  const key = `oturumlar/${first.time.slice(0, 10)}/${path.basename(file)}`;
  await storage.put(key, file);
  await db.repo('SupportSession').insert({
    code: first.code,
    cardId: first.cardId,
    staffId: first.staff,
    customerInfo: first.customerInfo,
    startedAt,
    endedAt,
    durationSec: Math.round((endedAt - startedAt) / 1000),
    endedBy,
    detailKey: key,
  });
  fs.unlinkSync(file);
}

// Sessions that were running when the server stopped are closed as unfinished ("yarim").
async function recover() {
  for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.jsonl'))) {
    try {
      await end(path.join(dir, name), 'yarim');
    } catch (err) {
      console.error(`Yarım oturum kaydedilemedi (${name}):`, err.message);
    }
  }
}

// filter: { staffId, cardId, from, to } (from/to are dates)
function list({ staffId, cardId, from, to } = {}) {
  const where = {};
  if (staffId) where.staffId = staffId;
  if (cardId) where.cardId = Number(cardId);
  if (from && to) where.startedAt = Between(new Date(from), new Date(to));
  else if (from) where.startedAt = MoreThanOrEqual(new Date(from));
  else if (to) where.startedAt = LessThanOrEqual(new Date(to));
  return db.repo('SupportSession').find({ where, order: { id: 'DESC' }, take: 500 });
}

async function detailUrl(id) {
  const session = await db.repo('SupportSession').findOneBy({ id });
  if (!session?.detailKey) return null;
  return storage.url(session.detailKey, DETAIL_LINK_SEC);
}

module.exports = { init, start, step, end, recover, list, detailUrl };
