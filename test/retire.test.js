import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const DB_PATH = join(mkdtempSync(join(tmpdir(), 'retire-')), 'test.db');
let server;
const start = () => new Promise((resolve) => {
  server = spawn(process.execPath, ['server/index.js'], {env: {...process.env, DB_PATH}});
  server.stdout.once('data', resolve);
});
const stop = () => new Promise((resolve) => { server.once('exit', resolve); server.kill(); });
const api = async (method, path, body) => {
  const r = await fetch(`http://localhost:5191/api${path}`, {method, body: body && JSON.stringify(body)});
  return {status: r.status, data: await r.json()};
};
const dump = () => {
  const db = new DatabaseSync(DB_PATH);
  const rows = JSON.stringify(db.prepare('SELECT * FROM bookings ORDER BY id').all());
  db.close();
  return rows;
};
const booking = {roomId: 1, owner: 'Nam', title: 'Thử', date: '2027-01-05', startTime: '09:00', endTime: '10:00'};
after(() => server.kill());

test('ngừng phòng và ba cách phá', async (t) => {
  await start();
  await api('POST', '/bookings', booking);
  await api('PATCH', '/bookings/4/cancel');
  const before = dump();

  await t.test('Phá 1: gọi API trực tiếp', async () => {
    assert.equal((await api('DELETE', '/rooms/1')).status, 405);
    assert.equal((await api('PATCH', '/rooms/1/retire')).status, 400);
    assert.equal((await api('PATCH', '/rooms/1/retire', {confirmName: 'sai'})).status, 400);
    assert.equal((await api('GET', '/rooms')).data.length, 3);
    assert.equal((await api('PATCH', '/rooms/1/retire', {confirmName: 'Phòng Sen'})).status, 200);
    assert.equal((await api('PATCH', '/rooms/1/retire', {confirmName: 'Phòng Sen'})).status, 409);
    assert.equal(dump(), before);
  });
  await t.test('Phá 2: tải lại / khởi động lại server', async () => {
    await stop();
    await start();
    assert.deepEqual((await api('GET', '/rooms')).data.map((r) => r.id), [2, 3]);
    const history = (await api('GET', '/rooms/1/bookings')).data;
    assert.equal(history.length, 2);
    assert.ok(history.some((b) => b.cancelledAt));
    assert.equal(dump(), before);
  });
  await t.test('Phá 3: đặt hoặc đổi giờ vào phòng đã ngừng', async () => {
    for (const roomId of [1, '1']) {
      assert.equal((await api('POST', '/bookings', {...booking, roomId, date: '2027-02-01'})).status, 409);
    }
    assert.equal((await api('PATCH', '/bookings/1/reschedule', {startTime: '11:00', endTime: '12:00'})).status, 409);
    assert.equal(dump(), before);
  });
  await t.test('Thêm: SQL trực tiếp bị trigger chặn', () => {
    const db = new DatabaseSync(DB_PATH);
    assert.throws(() => db.exec('DELETE FROM bookings'));
    assert.throws(() => db.exec('DELETE FROM rooms WHERE id = 1'));
    assert.throws(() => db.exec("INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (1,'a','b','2027-03-01','09:00','10:00')"));
    db.close();
    assert.equal(dump(), before);
  });
});
