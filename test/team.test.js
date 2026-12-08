import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/server.js';
import { hashSecret, localParts } from '../src/util.js';

process.env.NODE_ENV = 'test';

let server, base, db, desk, drA, drB, other;
const today = localParts().date;
const OLD = '2000-01-01 00:00:00';

before(async () => {
  db = openDb(':memory:');
  db.prepare("INSERT INTO clinics (id, name, slug, kind) VALUES (1, 'Shifa', 'shifa', 'clinic'), (2, 'Other', 'other', 'clinic')").run();
  db.prepare("INSERT INTO doctors (id, clinic_id, name, mode) VALUES (1, 1, 'Dr. A', 'queue'), (2, 1, 'Dr. B', 'queue'), (3, 2, 'Dr. C', 'queue')").run();
  const pw = hashSecret('password123');
  const user = db.prepare('INSERT INTO users (clinic_id, name, email, password_hash, role, doctor_id, lang) VALUES (?, ?, ?, ?, ?, ?, ?)');
  user.run(1, 'Desk', 'desk@t', pw, 'reception', null, 'en');
  user.run(1, 'Dr. A', 'a@t', pw, 'doctor', 1, 'en');
  user.run(1, 'Dr. B', 'b@t', pw, 'doctor', 2, 'en');
  user.run(2, 'Other', 'o@t', pw, 'owner', null, 'en');
  db.prepare("INSERT INTO patients (id, clinic_id, name, phone) VALUES (1, 1, 'Aram', '+9647500000001')").run();
  db.prepare("INSERT INTO bookings (id, clinic_id, doctor_id, patient_id, date, queue_no, status, token) VALUES (10, 1, 1, 1, ?, 1, 'booked', 'tk10')").run(today);
  server = createApp(db, { baseUrl: 'http://test', dev: true }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) })).headers.get('set-cookie').split(';')[0];
  [desk, drA, drB, other] = [await login('desk@t'), await login('a@t'), await login('b@t'), await login('o@t')];
});
after(() => server.close());

const get = async (path, cookie) => (await fetch(base + path, { headers: { Cookie: cookie } })).json();
const post = async (path, body, cookie) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};

test('reception checks a patient in, and only that patient\'s doctor is alerted', async () => {
  const list = await get('/api/s/checkin', desk);
  assert.equal(list.rows.length, 1);
  assert.equal(list.rows[0].status, 'booked');
  assert.equal((await post('/api/s/bookings/10/status', { status: 'arrived' }, desk)).status, 200);
  assert.ok(db.prepare('SELECT arrived_at FROM bookings WHERE id = 10').get().arrived_at);
  assert.ok((await get('/api/s/checkin', desk)).rows[0].arrivedAt);

  const a = await get(`/api/s/pulse?since=${encodeURIComponent(OLD)}`, drA);
  assert.deepEqual(a.arrivals.map((x) => x.name), ['Aram']);
  assert.deepEqual((await get(`/api/s/pulse?since=${encodeURIComponent(OLD)}`, drB)).arrivals, []);
  assert.deepEqual((await get(`/api/s/pulse?since=${encodeURIComponent(OLD)}`, desk)).arrivals, []);
  // The next check, from the time the server gave back, does not repeat the alert.
  assert.deepEqual((await get(`/api/s/pulse?since=${encodeURIComponent(a.now)}`, drA)).arrivals, []);
  // Undo clears the check-in time.
  await post('/api/s/bookings/10/status', { status: 'booked' }, desk);
  assert.equal(db.prepare('SELECT arrived_at FROM bookings WHERE id = 10').get().arrived_at, null);
});

test('a walk-in counts as checked in straight away', async () => {
  assert.equal((await post('/api/s/walkin', { doctorId: 2, date: today, name: 'Rozh' }, desk)).status, 200);
  assert.deepEqual((await get(`/api/s/pulse?since=${encodeURIComponent(OLD)}`, drB)).arrivals.map((x) => x.name), ['Rozh']);
});

test('team chat: messages reach the whole clinic, with an unread count, and stay inside the clinic', async () => {
  assert.equal((await post('/api/s/chat', { body: '  ' }, desk)).data.error, 'chatEmpty');
  assert.equal((await post('/api/s/chat', { body: 'Dr. A, your 4 pm patient is running 10 minutes late.' }, desk)).status, 200);
  assert.equal((await get('/api/s/pulse', drA)).chatUnread, 1);
  assert.equal((await get('/api/s/pulse', desk)).chatUnread, 0); // your own messages are not "unread"
  const chat = await get('/api/s/chat', drA);
  assert.equal(chat.messages.length, 1);
  assert.equal(chat.messages[0].name, 'Desk');
  assert.equal((await get('/api/s/pulse', drA)).chatUnread, 0); // opening the chat marks it read
  await post('/api/s/chat', { body: 'Thanks, noted.' }, drA);
  assert.equal((await get(`/api/s/chat?after=${chat.messages[0].id}`, desk)).messages[0].body, 'Thanks, noted.');
  assert.equal((await get('/api/s/chat', other)).messages.length, 0);
});

test('the Check-in and Team chat screens open for staff', async () => {
  for (const path of ['/app/checkin', '/app/chat']) {
    const html = await (await fetch(base + path, { headers: { Cookie: drA } })).text();
    assert.match(html, /href="\/app\/checkin"[\s\S]*href="\/app\/chat"/, path);
  }
});
