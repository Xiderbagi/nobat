import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/server.js';
import { hashSecret, localParts, addDays } from '../src/util.js';
import { freeSlots, getDoctor, visitTypesFor } from '../src/queue.js';

process.env.NODE_ENV = 'test';

let server, base, db, owner, desk;
const day = addDays(localParts().date, 2);

before(async () => {
  db = openDb(':memory:');
  db.prepare("INSERT INTO clinics (id, name, slug, kind) VALUES (1, 'Smile Dental', 'smile', 'clinic')").run();
  db.prepare("INSERT INTO doctors (id, clinic_id, name, mode, slot_minutes) VALUES (1, 1, 'Dr. A', 'time', 30), (2, 1, 'Dr. B', 'time', 30)").run();
  for (let wd = 0; wd < 7; wd++) db.prepare("INSERT INTO schedules (doctor_id, weekday, start_time, end_time) VALUES (1, ?, '09:00', '13:00'), (2, ?, '09:00', '13:00')").run(wd, wd);
  const pw = hashSecret('password123');
  db.prepare("INSERT INTO users (clinic_id, name, email, password_hash, role, lang) VALUES (1, 'Owner', 'owner@t', ?, 'owner', 'en'), (1, 'Desk', 'desk@t', ?, 'reception', 'en')").run(pw, pw);
  db.prepare("INSERT INTO patients (id, clinic_id, name, phone) VALUES (1, 1, 'Aram', '+9647500000001')").run();
  // An existing 30-minute visit at 10:00.
  db.prepare("INSERT INTO bookings (clinic_id, doctor_id, patient_id, date, time, duration_min, queue_no, status, token) VALUES (1, 1, 1, ?, '10:00', 30, 1, 'booked', 'tk1')").run(day);
  server = createApp(db, { baseUrl: 'http://test', dev: true }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) })).headers.get('set-cookie').split(';')[0];
  [owner, desk] = [await login('owner@t'), await login('desk@t')];
});
after(() => server.close());

const post = async (path, body, cookie) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};

test('the owner adds visit types with a name, what it is for, length and price', async () => {
  assert.equal((await post('/api/s/visit-types', { name: 'Check-up' }, desk)).status, 403);
  assert.equal((await post('/api/s/visit-types', { name: ' ' }, owner)).data.error, 'vtNeedName');
  assert.equal((await post('/api/s/visit-types', { name: 'Check-up', about: 'A quick look', minutes: 15, price_iqd: 15000 }, owner)).status, 200);
  assert.equal((await post('/api/s/visit-types', { name: 'Teeth cleaning', about: 'Removes plaque and stains', minutes: 45, price_iqd: 40000 }, owner)).status, 200);
  assert.equal((await post('/api/s/visit-types', { name: 'Root canal', minutes: 90, price_iqd: 150000, doctorId: 2 }, owner)).status, 200);
  assert.deepEqual(visitTypesFor(db, getDoctor(db, 1)).map((v) => v.name), ['Check-up', 'Teeth cleaning']);
  assert.deepEqual(visitTypesFor(db, getDoctor(db, 2)).map((v) => v.name), ['Check-up', 'Root canal', 'Teeth cleaning']);
  const page = await (await fetch(`${base}/c/smile/d/1?lang=en`)).text();
  assert.match(page, /What is the visit for\?[\s\S]*Teeth cleaning[\s\S]*45 min[\s\S]*Removes plaque and stains[\s\S]*40,000 IQD/);
  assert.ok(!page.includes('Root canal'));
});

test('free times follow the visit length and never overlap another visit', async () => {
  const cleaning = visitTypesFor(db, getDoctor(db, 1)).find((v) => v.name === 'Teeth cleaning');
  const r = await (await fetch(`${base}/api/p/doctors/1/day?date=${day}&visit=${cleaning.id}`)).json();
  const free = r.slots.filter((s) => s.free).map((s) => s.time);
  assert.ok(free.includes('09:15'));            // 09:15–10:00 fits before the 10:00 visit
  assert.ok(!free.includes('09:30'));           // 09:30–10:15 would overlap it
  assert.ok(free.includes('10:30'));
  assert.ok(!free.includes('12:30'));           // 12:30–13:15 runs past closing
  // Without a visit type the doctor's usual 30-minute times are unchanged.
  assert.deepEqual(freeSlots(db, getDoctor(db, 1), day).map((s) => s.time).slice(0, 3), ['09:00', '09:30', '10:00']);
});

test('booking needs a visit type; the visit is saved with its length and shown to staff', async () => {
  const cleaning = visitTypesFor(db, getDoctor(db, 1)).find((v) => v.name === 'Teeth cleaning');
  const book = async (body) => {
    const otp = await post('/api/p/otp', { phone: '0750 000 0002', lang: 'en' });
    return post('/api/p/bookings', { doctorId: 1, date: day, name: 'Rozh', phone: '0750 000 0002', code: otp.data.devCode, lang: 'en', ...body });
  };
  assert.equal((await book({ time: '10:30' })).data.error, 'needVisitType');
  const ok = await book({ time: '10:30', visitTypeId: cleaning.id });
  assert.equal(ok.status, 200);
  const b = db.prepare('SELECT * FROM bookings WHERE token = ?').get(ok.data.token);
  assert.deepEqual([b.duration_min, b.visit_name], [45, 'Teeth cleaning']);
  // 10:30–11:15 is taken now, so an 11:00 check-up is not offered.
  const checkup = visitTypesFor(db, getDoctor(db, 1)).find((v) => v.name === 'Check-up');
  assert.equal(freeSlots(db, getDoctor(db, 1), day, new Date(), checkup.minutes).find((s) => s.time === '11:00').free, false);
  const rows = (await (await fetch(`${base}/api/s/day?date=${day}&doctorId=1`, { headers: { Cookie: desk } })).json()).rows;
  assert.equal(rows.find((x) => x.time === '10:30').visit, 'Teeth cleaning');
  assert.equal((await (await fetch(`${base}/api/p/t/${ok.data.token}`)).json()).visit, 'Teeth cleaning');
});
