import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/server.js';
import { hashSecret } from '../src/util.js';

process.env.NODE_ENV = 'test';

let server, base, db, owner;
before(async () => {
  db = openDb(':memory:');
  db.prepare("INSERT INTO clinics (id, name, slug, kind, city) VALUES (1, 'Smile Dental', 'smile', 'clinic', 'Erbil')").run();
  db.prepare("INSERT INTO doctors (id, clinic_id, name, category) VALUES (1, 1, 'Dr. A', 'dentist'), (2, 1, 'Dr. B', 'children')").run();
  db.prepare("INSERT INTO users (clinic_id, name, email, password_hash, role, lang) VALUES (1, 'Owner', 'o@t', ?, 'owner', 'en')").run(hashSecret('password123'));
  server = createApp(db, { baseUrl: 'https://nobat.example', dev: true }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  owner = (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'o@t', password: 'password123' }) })).headers.get('set-cookie').split(';')[0];
});
after(() => server.close());

test('a posted link shows the clinic name, what it offers and a picture', async () => {
  const html = await (await fetch(`${base}/c/smile?lang=en`)).text();
  assert.match(html, /<meta property="og:title" content="Smile Dental">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/nobat\.example\/c\/smile">/);
  assert.match(html, /og:description" content="Book your visit at Smile Dental online: [^"]*Dentist/);
  assert.match(html, /og:image" content="https:\/\/nobat\.example\/static\/icons\/icon-512\.png/);
});

test('the Promote screen has the link, share buttons data, pictures and captions in three languages', async () => {
  const html = await (await fetch(`${base}/app/promote`, { headers: { Cookie: owner } })).text();
  assert.match(html, /href="\/app\/promote" aria-current="page"/);
  const data = JSON.parse(html.match(/<script id="data" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.equal(data.link, 'https://nobat.example/c/smile');
  assert.deepEqual(Object.keys(data.texts), ['ckb', 'ar', 'en']);
  assert.ok(data.texts.en.specialties.includes('Dentist'));
  assert.match(data.texts.en.caption, /Smile Dental is now on Nobat[\s\S]*https:\/\/nobat\.example\/c\/smile/);
  const qr = await fetch(`${base}/app/promote/qr.svg`, { headers: { Cookie: owner } });
  assert.equal(qr.headers.get('content-type').split(';')[0], 'image/svg+xml');
  assert.match(await qr.text(), /^<svg/);
  assert.notEqual((await fetch(`${base}/app/promote/qr.svg`, { redirect: 'manual' })).status, 200); // staff only
});
