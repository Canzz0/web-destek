// The work board: staff, cards and comments. All rules of the board live here.
const crypto = require('crypto');
const { In, MoreThan } = require('typeorm');
const db = require('./db');

const STATUSES = ['yeni', 'yapiliyor', 'bekliyor', 'cozuldu'];
const KINDS = ['gorev', 'hata', 'talep'];
const SOURCES = ['elle', 'api', 'glitchback'];
const RESOLVED_DAYS_ON_BOARD = 30;
const MAX_PAYLOAD = 100000;

class BoardError extends Error {}

function check(condition, message) {
  if (!condition) throw new BoardError(message);
}

// ---------- Staff ----------

// Called whenever the company's backend gets a token for a staff member.
async function upsertStaff(id, name) {
  const now = new Date();
  const existing = await db.repo('Staff').findOneBy({ id });
  if (existing) {
    await db.repo('Staff').update({ id }, { name: name || existing.name, lastSeenAt: now });
  } else {
    await db.repo('Staff').insert({ id, name: name || id, active: true, firstSeenAt: now, lastSeenAt: now });
  }
}

async function setStaffActive(id, active) {
  const { affected } = await db.repo('Staff').update({ id }, { active: !!active });
  check(affected, 'Personel bulunamadı');
}

function listStaff() {
  return db.repo('Staff').find({ order: { name: 'ASC' } });
}

// ---------- Cards ----------

async function create({ title, description, customerInfo, kind = 'gorev', source = 'elle', createdBy, fingerprint, lastPayload }) {
  check(title?.trim(), 'Başlık gerekli');
  check(KINDS.includes(kind), 'Geçersiz kart türü');
  check(SOURCES.includes(source), 'Geçersiz kaynak');
  const now = new Date();
  const card = {
    title: title.trim().slice(0, 300),
    description: description || null,
    customerInfo: customerInfo || null,
    status: 'yeni',
    position: await nextPosition('yeni'),
    kind,
    source,
    fingerprint: fingerprint || null,
    occurrenceCount: 1,
    firstSeenAt: now,
    lastSeenAt: now,
    lastPayload: lastPayload || null,
    createdBy: createdBy || null,
    createdAt: now,
    updatedAt: now,
  };
  const { identifiers } = await db.repo('Card').insert(card);
  return { ...card, id: identifiers[0].id };
}

async function nextPosition(status) {
  const last = await db.repo('Card').findOne({ where: { status }, order: { position: 'DESC' } });
  return last ? last.position + 1 : 0;
}

// changes: any of title, description, customerInfo, assigneeId, status, position
async function update(id, changes) {
  const card = await db.repo('Card').findOneBy({ id });
  check(card, 'Kart bulunamadı');
  const fields = {};
  if (changes.title !== undefined) {
    check(changes.title.trim(), 'Başlık gerekli');
    fields.title = changes.title.trim().slice(0, 300);
  }
  if (changes.description !== undefined) fields.description = changes.description || null;
  if (changes.customerInfo !== undefined) fields.customerInfo = changes.customerInfo || null;
  if (changes.assigneeId !== undefined) {
    if (changes.assigneeId) check(await db.repo('Staff').findOneBy({ id: changes.assigneeId, active: true }), 'Personel bulunamadı');
    fields.assigneeId = changes.assigneeId || null;
  }
  if (changes.status !== undefined || changes.position !== undefined) {
    const status = changes.status ?? card.status;
    check(STATUSES.includes(status), 'Geçersiz durum');
    if (status !== card.status) {
      fields.status = status;
      fields.resolvedAt = status === 'cozuldu' ? new Date() : null;
    }
    await placeInColumn(card.id, status, changes.position);
  }
  fields.updatedAt = new Date();
  await db.repo('Card').update({ id }, fields);
  return db.repo('Card').findOneBy({ id });
}

// Puts the card at the given index of its column and renumbers the column.
async function placeInColumn(cardId, status, position) {
  const column = await db.repo('Card').find({ where: { status }, order: { position: 'ASC' }, select: { id: true } });
  const ids = column.map(c => c.id).filter(id => id !== cardId);
  const index = Number.isInteger(position) ? Math.max(0, Math.min(position, ids.length)) : ids.length;
  ids.splice(index, 0, cardId);
  await db.source.transaction(async manager => {
    for (const [i, id] of ids.entries()) await manager.update('Card', { id }, { status, position: i });
  });
}

async function addComment(cardId, staffId, body) {
  check(body?.trim(), 'Yorum boş olamaz');
  check(await db.repo('Card').existsBy({ id: cardId }), 'Kart bulunamadı');
  const comment = { cardId, staffId: staffId || null, body: body.trim(), createdAt: new Date() };
  const { identifiers } = await db.repo('CardComment').insert(comment);
  return { ...comment, id: identifiers[0].id };
}

// Open cards plus cards resolved in the last 30 days, and the staff for the assignee list.
async function board() {
  const since = new Date(Date.now() - RESOLVED_DAYS_ON_BOARD * 864e5);
  const cards = await db.repo('Card').find({
    where: [{ status: In(STATUSES.slice(0, 3)) }, { status: 'cozuldu', resolvedAt: MoreThan(since) }],
    order: { position: 'ASC' },
    select: {
      id: true, title: true, status: true, position: true, kind: true, source: true,
      occurrenceCount: true, lastSeenAt: true, customerInfo: true, assigneeId: true, updatedAt: true,
    },
  });
  return { cards, staff: await listStaff() };
}

async function get(id) {
  const card = await db.repo('Card').findOneBy({ id });
  check(card, 'Kart bulunamadı');
  const comments = await db.repo('CardComment').find({ where: { cardId: id }, order: { id: 'ASC' } });
  const sessions = await db.repo('SupportSession').find({ where: { cardId: id }, order: { id: 'DESC' } });
  return { ...card, comments, sessions };
}

// Errors and requests sent by the company's systems. The same error is kept on one card.
async function ingest({ title, message, kind = 'hata', source = 'api', fingerprint, details, customer }) {
  check(title?.trim(), 'Başlık gerekli');
  const print = String(fingerprint || crypto.createHash('sha256').update(`${source}|${kind}|${title.trim()}`).digest('hex')).slice(0, 64);
  let payload = JSON.stringify({ message, details, customer });
  // Cut long payloads in a way that stays valid JSON, so the card can still be opened.
  if (payload.length > MAX_PAYLOAD) payload = JSON.stringify({ truncated: true, text: payload.slice(0, MAX_PAYLOAD) });
  const existing = await db.repo('Card').findOneBy({ fingerprint: print });
  if (!existing) {
    try {
      const card = await create({ title, description: message, customerInfo: customer, kind, source, fingerprint: print, lastPayload: payload });
      return { id: card.id, created: true, occurrenceCount: 1 };
    } catch (err) {
      // Another request created the same card a moment ago; count this one on it.
      if (err instanceof BoardError || !(await db.repo('Card').existsBy({ fingerprint: print }))) throw err;
    }
  }
  return recordOccurrence(print, payload);
}

async function recordOccurrence(fingerprint, payload) {
  const now = new Date();
  await db.repo('Card').update({ fingerprint }, {
    occurrenceCount: () => 'occurrence_count + 1',
    lastSeenAt: now,
    lastPayload: payload,
    updatedAt: now,
  });
  const card = await db.repo('Card').findOneBy({ fingerprint });
  if (card.status === 'cozuldu') {
    await update(card.id, { status: 'yeni', position: 0 });
    await addComment(card.id, null, 'Hata tekrar oluştu, kart yeniden açıldı');
  }
  return { id: card.id, created: false, occurrenceCount: card.occurrenceCount };
}

module.exports = {
  STATUSES, BoardError,
  upsertStaff, setStaffActive, listStaff,
  create, update, addComment, board, get, ingest,
};
