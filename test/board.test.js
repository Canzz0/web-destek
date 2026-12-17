const test = require('node:test');
const assert = require('node:assert');
const { freshDatabase, db } = require('./helper');
const board = require('../board');

test.before(freshDatabase);
test.after(() => db.source.destroy());

test('staff are added on their first token and updated later', async () => {
  await board.upsertStaff('ayse', 'Ayşe Yılmaz');
  await board.upsertStaff('ayse', 'Ayşe Y.');
  await board.upsertStaff('mehmet');
  const staff = await board.listStaff();
  assert.deepStrictEqual(staff.map(s => [s.id, s.name, s.active]), [['ayse', 'Ayşe Y.', true], ['mehmet', 'mehmet', true]]);
});

test('a new card goes to the end of the Yeni column', async () => {
  const first = await board.create({ title: 'Fatura ekranı açılmıyor', customerInfo: 'Müşteri no 4821', createdBy: 'ayse' });
  const second = await board.create({ title: 'Şifre sıfırlama', createdBy: 'ayse' });
  const { cards } = await board.board();
  const column = cards.filter(c => c.status === 'yeni').map(c => c.id);
  assert.deepStrictEqual(column.slice(-2), [first.id, second.id]);
  assert.strictEqual((await board.get(first.id)).customerInfo, 'Müşteri no 4821');
});

test('a card without a title is refused', async () => {
  await assert.rejects(board.create({ title: '  ' }), board.BoardError);
});

test('moving a card changes its column and order, and Çözüldü sets the resolve time', async () => {
  const a = await board.create({ title: 'A' });
  const b = await board.create({ title: 'B' });
  await board.update(a.id, { status: 'yapiliyor' });
  await board.update(b.id, { status: 'yapiliyor', position: 0 });
  const { cards } = await board.board();
  assert.deepStrictEqual(cards.filter(c => c.status === 'yapiliyor').map(c => c.id), [b.id, a.id]);

  const resolved = await board.update(a.id, { status: 'cozuldu' });
  assert.ok(resolved.resolvedAt);
  const reopened = await board.update(a.id, { status: 'yeni' });
  assert.strictEqual(reopened.resolvedAt, null);
});

test('cards are assigned only to active staff', async () => {
  const card = await board.create({ title: 'Atama' });
  assert.strictEqual((await board.update(card.id, { assigneeId: 'mehmet' })).assigneeId, 'mehmet');
  await board.setStaffActive('mehmet', false);
  await assert.rejects(board.update(card.id, { assigneeId: 'mehmet' }), /Personel bulunamadı/);
  assert.strictEqual((await board.update(card.id, { assigneeId: null })).assigneeId, null);
  await board.setStaffActive('mehmet', true);
});

test('comments are listed on the card in order', async () => {
  const card = await board.create({ title: 'Yorumlu' });
  await board.addComment(card.id, 'ayse', 'Müşteri arandı');
  await board.addComment(card.id, 'mehmet', 'Çözüm denendi');
  const { comments } = await board.get(card.id);
  assert.deepStrictEqual(comments.map(c => [c.staffId, c.body]), [['ayse', 'Müşteri arandı'], ['mehmet', 'Çözüm denendi']]);
});

test('the same error is counted on one card', async () => {
  const first = await board.ingest({ title: 'TypeError: x is undefined', message: 'stack…', fingerprint: 'abc' });
  const second = await board.ingest({ title: 'TypeError: x is undefined', fingerprint: 'abc', details: { url: '/odeme' } });
  assert.deepStrictEqual([first.created, second.created, second.occurrenceCount], [true, false, 2]);
  assert.strictEqual(first.id, second.id);
  const card = await board.get(first.id);
  assert.deepStrictEqual([card.kind, card.source], ['hata', 'api']);
  assert.deepStrictEqual(JSON.parse(card.lastPayload).details, { url: '/odeme' });
});

test('without a fingerprint, errors with the same source, kind and title are grouped', async () => {
  const a = await board.ingest({ title: 'Timeout /api/fatura' });
  const b = await board.ingest({ title: 'Timeout /api/fatura' });
  const other = await board.ingest({ title: 'Timeout /api/fatura', kind: 'talep' });
  assert.strictEqual(a.id, b.id);
  assert.notStrictEqual(a.id, other.id);
});

test('many errors arriving at once still make one card', async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => board.ingest({ title: 'Aynı anda', fingerprint: 'race' })));
  assert.strictEqual(new Set(results.map(r => r.id)).size, 1);
  assert.strictEqual((await board.get(results[0].id)).occurrenceCount, 5);
});

test('a resolved error that happens again is reopened with a note', async () => {
  const { id } = await board.ingest({ title: 'Geri gelen hata', fingerprint: 'back' });
  await board.update(id, { status: 'cozuldu' });
  await board.ingest({ title: 'Geri gelen hata', fingerprint: 'back' });
  const card = await board.get(id);
  assert.strictEqual(card.status, 'yeni');
  assert.strictEqual(card.resolvedAt, null);
  assert.match(card.comments.at(-1).body, /tekrar oluştu/);
});

test('a very long error payload is cut but stays readable', async () => {
  const { id } = await board.ingest({ title: 'Uzun hata', message: 'x'.repeat(200000) });
  const payload = JSON.parse((await board.get(id)).lastPayload);
  assert.strictEqual(payload.truncated, true);
});
