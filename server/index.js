import {createServer} from 'node:http';
import {db} from './db.js';

const send = (response, status, body) => {
  response.writeHead(status, {'content-type': 'application/json; charset=utf-8'});
  response.end(JSON.stringify(body));
};

const readJson = async (request) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  return JSON.parse(raw);
};

const BOOKING_SELECT = `
  SELECT b.id, b.room_id AS roomId, r.name AS roomName, r.retired_at AS roomRetiredAt, b.owner, b.title,
         b.date, b.start_time AS startTime, b.end_time AS endTime
  FROM bookings b
  JOIN rooms r ON r.id = b.room_id
`;

createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (request.method === 'GET' && url.pathname === '/api/rooms') {
    const where = url.searchParams.get('all') === '1' ? '' : 'WHERE retired_at IS NULL';
    return send(response, 200, db.prepare(`SELECT id, name, capacity, retired_at AS retiredAt FROM rooms ${where}`).all());
  }
  const roomMatch = url.pathname.match(/^\/api\/rooms\/(\d+)(\/bookings|\/retire)?$/);
  if (roomMatch) {
    const [, id, action] = roomMatch;
    if (request.method === 'DELETE') {
      return send(response, 405, {error: 'Không xóa phòng. Hãy dùng chức năng ngừng sử dụng'});
    }
    let body = {};
    if (request.method === 'PATCH' && action === '/retire') {
      try {
        body = (await readJson(request)) || {};
      } catch {
        return send(response, 400, {error: 'Thiếu xác nhận'});
      }
    }
    const room = db.prepare('SELECT * FROM rooms WHERE id = ?').get(Number(id));
    if (!room) return send(response, 404, {error: 'Không tìm thấy'});
    if (request.method === 'GET' && action === '/bookings') {
      return send(response, 200, db.prepare(`
        SELECT id, owner, title, date, start_time AS startTime, end_time AS endTime, cancelled_at AS cancelledAt
        FROM bookings WHERE room_id = ? ORDER BY date, start_time`).all(room.id));
    }
    if (request.method === 'PATCH' && action === '/retire') {
      if (body.confirmName !== room.name) return send(response, 400, {error: 'Tên xác nhận không khớp'});
      if (room.retired_at) return send(response, 409, {error: 'Phòng đã ngừng trước đó'});
      db.prepare('UPDATE rooms SET retired_at = ? WHERE id = ?').run(new Date().toISOString(), room.id);
      return send(response, 200, {ok: true});
    }
  }
  if (request.method === 'GET' && url.pathname === '/api/bookings') {
    const owner = url.searchParams.get('owner');
    const baseQuery = `${BOOKING_SELECT} WHERE b.cancelled_at IS NULL`;
    const rows = owner
      ? db.prepare(`${baseQuery} AND b.owner = ? ORDER BY b.date ASC, b.start_time ASC`).all(owner)
      : db.prepare(`${baseQuery} ORDER BY b.date ASC, b.start_time ASC`).all();
    return send(response, 200, rows);
  }
  if (request.method === 'POST' && url.pathname === '/api/bookings') {
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {roomId, owner, title, date, startTime, endTime} = body || {};
    if (!roomId || !owner || !title || !date || !startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const room = db.prepare('SELECT retired_at FROM rooms WHERE id = ?').get(Number(roomId));
    if (!room) return send(response, 404, {error: 'Không tìm thấy phòng'});
    if (room.retired_at) return send(response, 409, {error: 'Phòng đã ngừng sử dụng'});
    const clash = db
      .prepare('SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND start_time < ? AND end_time > ?')
      .get(roomId, date, endTime, startTime);
    if (clash) return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    db.prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)').run(
      roomId, owner, title, date, startTime, endTime,
    );
    return send(response, 201, {ok: true});
  }
  const cancelMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/);
  if (request.method === 'PATCH' && cancelMatch) {
    const id = Number(cancelMatch[1]);
    const result = db
      .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
      .run(new Date().toISOString(), id);
    if (result.changes === 0) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    return send(response, 200, {ok: true});
  }
  const rescheduleMatch = url.pathname.match(/^\/api\/bookings\/(\d+)\/reschedule$/);
  if (request.method === 'PATCH' && rescheduleMatch) {
    const id = Number(rescheduleMatch[1]);
    let body;
    try {
      body = await readJson(request);
    } catch {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const {startTime, endTime} = body || {};
    if (!startTime || !endTime || endTime <= startTime) {
      return send(response, 400, {error: 'Thông tin chưa hợp lệ'});
    }
    const existing = db
      .prepare('SELECT id, room_id, owner, title, date FROM bookings WHERE id = ? AND cancelled_at IS NULL')
      .get(id);
    if (!existing) {
      return send(response, 404, {error: 'Không tìm thấy'});
    }
    if (db.prepare('SELECT retired_at FROM rooms WHERE id = ?').get(existing.room_id).retired_at) {
      return send(response, 409, {error: 'Phòng đã ngừng sử dụng, không đổi giờ được'});
    }
    const clash = db
      .prepare('SELECT id FROM bookings WHERE room_id = ? AND date = ? AND cancelled_at IS NULL AND id != ? AND start_time < ? AND end_time > ?')
      .get(existing.room_id, existing.date, id, endTime, startTime);
    if (clash) {
      return send(response, 409, {error: 'Phòng đã có người đặt trong giờ này'});
    }
    let newId;
    db.exec('BEGIN');
    try {
      const updated = db
        .prepare('UPDATE bookings SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL')
        .run(new Date().toISOString(), id);
      if (updated.changes === 0) {
        db.exec('ROLLBACK');
        return send(response, 404, {error: 'Không tìm thấy'});
      }
      const inserted = db
        .prepare('INSERT INTO bookings (room_id, owner, title, date, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)')
        .run(existing.room_id, existing.owner, existing.title, existing.date, startTime, endTime);
      newId = Number(inserted.lastInsertRowid);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const booking = db.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(newId);
    return send(response, 200, {ok: true, booking});
  }
  return send(response, 404, {error: 'Không tìm thấy'});
}).listen(5191, () => console.log('API: http://localhost:5191'));
