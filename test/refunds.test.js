import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/server.js';
import { hashSecret, localParts } from '../src/util.js';
import { setSetting } from '../src/settings.js';

process.env.NODE_ENV = 'test';

let server, base, db, desk, doctor, other, admin;
const today = localParts().date;

before(async () => {
  db = openDb(':memory:');
  db.prepare("INSERT INTO clinics (id, name, slug, kind, listed) VALUES (1, 'Shifa', 'shifa', 'clinic', 1), (2, 'Lavender Spa', 'lavender', 'salon', 1)").run();
  db.prepare("INSERT INTO doctors (id, clinic_id, name, mode, fee_iqd) VALUES (1, 1, 'Dr. A', 'queue', 25000), (2, 2, 'Nask', 'time', 0)").run();
  db.prepare("INSERT INTO visit_types (id, clinic_id, name, minutes, price_iqd) VALUES (5, 1, 'Cleaning', 45, 40000)").run();
  const pw = hashSecret('password123');
  const user = db.prepare('INSERT INTO users (clinic_id, name, email, password_hash, role, doctor_id, lang) VALUES (?, ?, ?, ?, ?, ?, ?)');
  user.run(1, 'Desk', 'desk@t', pw, 'reception', null, 'en');
  user.run(1, 'Dr. A', 'a@t', pw, 'doctor', 1, 'en');
  user.run(2, 'Spa owner', 's@t', pw, 'owner', null, 'en');
  db.prepare("INSERT INTO admins (name, email, password_hash) VALUES ('Me', 'me@t', ?)").run(pw);
  db.prepare("INSERT INTO patients (id, clinic_id, name, phone) VALUES (1, 1, 'Aram', '+9647500000001')").run();
  db.prepare("INSERT INTO bookings (id, clinic_id, doctor_id, patient_id, date, queue_no, status, token, visit_type_id, visit_name, lang) VALUES (10, 1, 1, 1, ?, 1, 'done', 'tk10', 5, 'Cleaning', 'en')").run(today);
  server = createApp(db, { baseUrl: 'http://test', dev: true }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const login = async (email) => (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'password123' }) })).headers.get('set-cookie').split(';')[0];
  [desk, doctor, other] = [await login('desk@t'), await login('a@t'), await login('s@t')];
  const a = await fetch(base + '/admin/login', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'email=me%40t&password=password123' });
  admin = a.headers.get('set-cookie').split(';')[0];
});
after(() => server.close());

const money = async (body, cookie) => {
  const res = await fetch(`${base}/api/s/bookings/10/money`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) } : { headers: { Cookie: cookie } });
  return { status: res.status, data: await res.json() };
};

test('reception records a payment; the visit type price is suggested', async () => {
  assert.equal((await money(null, desk)).data.price, 40000);
  const r = await money({ kind: 'payment', amount: 40000, method: 'fib' }, desk);
  assert.equal(r.status, 200);
  assert.equal(r.data.paid, 40000);
  assert.equal((await money({ kind: 'payment', amount: 0 }, desk)).data.error, 'payBadAmount');
});

test('a refund: never more than was paid, the patient gets a text, the ticket shows it', async () => {
  assert.equal((await money({ kind: 'refund', amount: 50000, method: 'cash' }, desk)).data.error, 'refundTooMuch');
  const r = await money({ kind: 'refund', amount: 15000, method: 'cash', note: 'Shorter visit' }, desk);
  assert.equal(r.status, 200);
  assert.deepEqual([r.data.paid, r.data.refunded], [40000, 15000]);
  assert.equal(r.data.items.at(-1).by, 'Desk');
  const msg = db.prepare("SELECT body FROM messages WHERE kind = 'refund'").get();
  assert.match(msg.body, /Shifa: we refunded 15,000 IQD/);
  assert.equal((await (await fetch(`${base}/api/p/t/tk10`)).json()).refunded, 15000);
  // The rest can still be refunded, but not a dinar more.
  assert.equal((await money({ kind: 'refund', amount: 25001 }, desk)).data.error, 'refundTooMuch');
  assert.equal((await money({ kind: 'refund', amount: 25000 }, desk)).status, 200);
});

test('doctors can see payments but not refund; other clinics cannot see them', async () => {
  const seen = await money(null, doctor);
  assert.equal(seen.data.canRefund, false);
  assert.equal((await money({ kind: 'refund', amount: 1000 }, doctor)).status, 403);
  assert.equal((await money(null, other)).status, 404);
});

test('launch one at a time: salons and spa each have their own switch', async () => {
  const home = async () => (await fetch(`${base}/?lang=en`)).text();
  const flip = (key, on) => fetch(`${base}/admin/settings/${key}`, { method: 'POST', redirect: 'manual', headers: { Cookie: admin, 'Content-Type': 'application/x-www-form-urlencoded' }, body: `on=${on}` });
  const salonsInSearch = async (q = '') => (await (await fetch(`${base}/api/p/search?kind=salon${q}`)).json()).results.filter((r) => r.kind === 'salon').map((r) => r.slug);
  db.prepare("UPDATE clinics SET tags = 'spa' WHERE id = 2").run();
  db.prepare("INSERT INTO clinics (id, name, slug, kind, listed, tags) VALUES (3, 'Kaka Barber', 'kaka', 'salon', 1, 'barber_men')").run();
  db.prepare("INSERT INTO doctors (clinic_id, name, mode) VALUES (3, 'Kaka', 'time')").run();
  assert.deepEqual((await salonsInSearch()).sort(), ['kaka', 'lavender']);

  // Clinics only: both off.
  assert.equal((await flip('salons', 0)).status, 303);
  await flip('spa', 0);
  let page = await home();
  assert.match(page, /href="\/clinics\?lang=en"/);
  assert.ok(!page.includes('href="/beauty'));
  assert.equal((page.match(/Coming soon/g) || []).length, 2);
  assert.equal((await fetch(`${base}/beauty?lang=en`, { redirect: 'manual' })).headers.get('location'), '/clinics?lang=en');
  assert.deepEqual(await salonsInSearch(), []);
  assert.match(await (await fetch(`${base}/admin`, { headers: { Cookie: admin } })).text(), /Salons and barbers on the website: Off[\s\S]*Spa and wellness on the website: Off/);

  // Launch spa only: the spa door opens, salons stay "Coming soon", search finds the spa but not the barber.
  await flip('spa', 1);
  page = await home();
  assert.match(page, /href="\/beauty\?cat=spa&amp;lang=en"/);
  assert.ok(!page.includes('href="/beauty?lang=en"'));
  assert.equal((page.match(/Coming soon/g) || []).length, 1);
  assert.deepEqual(await salonsInSearch(), ['lavender']);
  assert.deepEqual(await salonsInSearch('&cat=barber_men'), []);
  const beauty = await (await fetch(`${base}/beauty?lang=en`)).text();
  assert.match(beauty, /"cat":"spa"/);
  assert.ok(!beauty.includes('data-cat="barber_men"'));
  assert.ok(!beauty.includes('"key":"barber_men"'));

  // Then salons too; switching salons never changes spa.
  await flip('salons', 1);
  assert.deepEqual((await salonsInSearch()).sort(), ['kaka', 'lavender']);
  await flip('salons', 0);
  assert.deepEqual(await salonsInSearch(), ['lavender']);
  setSetting(db, 'salons_on', '1');
  assert.match(await home(), /href="\/beauty\?lang=en"/);
});
