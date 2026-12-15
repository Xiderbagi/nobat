// Your private admin screen at /admin: add clinics, see how each is doing, record payments, switch clinics on or off.
// English only: it is for the business owner, not for clinics.
import express from 'express';
import QRCode from 'qrcode';
import { tx } from './db.js';
import { createClinic, ClinicError, tempPassword } from './clinics.js';
import { addDays, checkSecret, displayPhone, esc, hashSecret, isIsoDate, localParts, normalizePhone, token } from './util.js';
import { appShell, page, posterPage } from './views.js';
import { avatarTone } from './icons.js';
import { launch, setSetting } from './settings.js';
import { MAX_BYTES, SITE_PHOTO_KEYS, isJpeg, removeFile, saveJpeg, sitePhotos } from './uploads.js';

const COOKIE = 'nobat_admin';
const SESSION_DAYS = 14;
const METHODS = ['Cash', 'FIB', 'FastPay', 'Zain Cash', 'Bank transfer'];

const ERRORS = {
  needName: 'Enter the clinic name.', needOwner: "Enter the owner's name.", badEmail: 'Enter a valid email for the owner.',
  emailTaken: 'That email already has an account. Use another email.', badKind: 'Choose clinic or salon.', shortPassword: 'The password needs at least 8 characters.'
};

const LOGO = '<svg viewBox="0 0 512 512" aria-hidden="true" class="logo"><rect width="512" height="512" rx="120" fill="#1b2a4a"/><g transform="translate(256 262) scale(1.45) translate(-256 -262)"><path d="M218.9 199.1L208.4 199.1L208.4 328.5L181.8 328.5L116.7 205.6L116.7 324.9L127.1 324.9L127.1 328.5L101.1 328.5L101.1 324.9L111.5 324.9L111.5 199.1L101.1 199.1L101.1 195.5L153.5 195.5L203.3 290.9L203.3 199.1L192.9 199.1L192.9 195.5L218.9 195.5L218.9 199.1Z" fill="#fff"/><path d="M256 186L256 338" stroke="#c69563" stroke-width="4" stroke-linecap="round"/><path d="M350.5 334.8L350.5 334.8Q342.3 334.8 334.5 332.1Q326.7 329.3 320.4 323.7Q314.2 318.1 310.5 309.7Q306.9 301.4 306.9 289.9L306.9 289.9Q306.9 280.3 311.0 271.5Q315.0 262.7 321.4 255.7Q327.8 248.8 334.6 244.4L334.6 244.4Q335.1 248.6 334.0 252.7Q332.9 256.7 330.2 260.2L330.2 260.2Q332.6 261.3 334.3 264.6Q335.9 267.9 336.6 271.5Q337.3 275.0 336.6 277.2L336.6 277.2Q334.4 275.4 332.2 274.5Q330 273.7 327.8 273.7L327.8 273.7Q323.0 273.7 319.4 278.4Q315.9 283.1 315.9 289.9L315.9 289.9Q315.9 299.6 319.7 306.1Q323.4 312.6 329.3 315.7Q335.3 318.8 341.9 318.8L341.9 318.8Q348.9 318.8 355.3 315.4Q361.7 311.9 365.8 305.2Q369.8 298.5 369.8 288.6L369.8 288.6Q369.8 283.8 368.4 279.1Q367.0 274.3 364.9 269.9Q362.8 265.5 360.6 262.2L360.6 262.2L375.5 232.3Q383.9 242.4 390.5 255.9Q397.1 269.5 397.1 288.8L397.1 288.8Q397.1 303.8 390.3 314.1Q383.5 324.5 372.8 329.6Q362.1 334.8 350.5 334.8ZM352 214.7L352 214.7Q346.7 214.7 343.0 211.0Q339.2 207.2 339.2 201.9L339.2 201.9Q339.2 196.7 343.0 192.9Q346.7 189.2 352 189.2L352 189.2Q357.3 189.2 361.0 192.9Q364.8 196.7 364.8 201.9L364.8 201.9Q364.8 207.2 361.0 211.0Q357.3 214.7 352 214.7Z" fill="#c69563"/></g></svg>';

// Small count of open support requests next to the Support tab.
let supportCount = () => 0;
const openSupport = () => { const n = supportCount(); return n ? `<span class="badge">${n}</span>` : ''; };

function shell(admin, title, main, notice) {
  const items = [['/admin', 'Clinics', 'clinics'], ['/admin/clinics/new', 'Add clinic', 'add'], ['/admin/photos', 'Website photos', 'photos'], ['/admin/noshows', 'No-shows', 'noshows'], ['/admin/support', 'Support', 'support']];
  const current = { Clinics: '/admin', 'Add clinic': '/admin/clinics/new', 'Clinic created': '/admin/clinics/new', 'Website photos': '/admin/photos', 'No-shows': '/admin/noshows', Support: '/admin/support' }[title];
  const body = appShell({
    home: '/admin', brandSub: `Admin · ${admin.name}`,
    nav: items.map(([href, label, icon]) => ({ href, label, icon, current: href === current, badge: href === '/admin/support' ? openSupport() : '' })),
    tools: '<form method="post" action="/admin/logout"><button class="btn ghost small">Sign out</button></form>',
    main: `<main class="wrap stack">${notice ? `<p class="note ok" role="status">${esc(notice)}</p>` : ''}${main}</main>`
  });
  return page({ title: `${title} · Nobat admin`, body, bodyClass: 'app', manifest: '/manifest.webmanifest' });
}

// Phone keyboards turn " into “ ” and add stray spaces; strip those from typed emails and passwords.
export const cleanTyped = (v) => String(v ?? '').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();

// Your admin login from Render's Environment page (ADMIN_EMAIL and ADMIN_PASSWORD): created or reset at every start,
// so you never need to type commands. Returns a short message for the server log.
export function ensureAdminFromEnv(db, env = process.env) {
  const email = cleanTyped(env.ADMIN_EMAIL).toLowerCase();
  const password = cleanTyped(env.ADMIN_PASSWORD);
  if (!email && !password) return null;
  if (!email.includes('@')) return 'ADMIN_EMAIL is not a valid email; admin login not changed.';
  if (password.length < 8) return 'ADMIN_PASSWORD needs at least 8 characters; admin login not changed.';
  const existing = db.prepare('SELECT id, password_hash FROM admins WHERE email = ?').get(email);
  if (existing && checkSecret(password, existing.password_hash)) return `Admin login ready for ${email}.`;
  if (existing) {
    db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hashSecret(password), existing.id);
    db.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').run(existing.id);
  } else {
    db.prepare('INSERT INTO admins (name, email, password_hash) VALUES (?, ?, ?)').run('Owner', email, hashSecret(password));
  }
  return `Admin login ready for ${email}.`;
}

// What a clinic's row says about it, and whether it needs attention.
export function clinicState(c, today) {
  if (c.status === 'off') return { label: 'Switched off', cls: 'bad', alert: false };
  if (c.status === 'trial') {
    if (c.trial_ends && c.trial_ends < today) return { label: `Trial ended ${c.trial_ends}`, cls: 'bad', alert: true };
    const left = c.trial_ends ? Math.round((Date.parse(c.trial_ends) - Date.parse(today)) / 864e5) : null;
    return { label: left == null ? 'Free trial' : `Free trial · ${left} days left`, cls: 'warn', alert: left != null && left <= 7 };
  }
  if (!c.paid_until) return { label: 'Active · no payment yet', cls: 'warn', alert: true };
  if (c.paid_until < today) return { label: `Payment due since ${c.paid_until}`, cls: 'bad', alert: true };
  return { label: `Paid until ${c.paid_until}`, cls: 'good', alert: false };
}

export function adminRouter(db, { baseUrl, secure, uploads }) {
  const r = express.Router();
  r.use(express.urlencoded({ extended: false, limit: '20kb' }));
  supportCount = () => db.prepare('SELECT COUNT(*) AS n FROM support_requests WHERE done = 0').get().n;

  const readCookie = (req) => (new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`).exec(req.headers.cookie || '') || [])[1];
  const cookie = (id, maxAge) => `${COOKIE}=${id}; HttpOnly; SameSite=Strict; Path=/admin; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

  r.use((req, _res, next) => {
    req.admin = null;
    const id = readCookie(req);
    if (id) {
      const row = db.prepare('SELECT a.id, a.name, a.email, s.id AS session_id, s.expires_at FROM admin_sessions s JOIN admins a ON a.id = s.admin_id WHERE s.id = ?').get(id);
      if (row && row.expires_at > Date.now()) req.admin = row;
    }
    next();
  });

  function loginPage(res, error, status = 200) {
    const hasAdmin = db.prepare('SELECT 1 FROM admins LIMIT 1').get();
    const body = `<main class="wrap narrow stack login">
      <div class="brand big">${LOGO}<span><b>Nobat admin</b><small>Only for the business owner</small></span></div>
      ${hasAdmin ? `<form class="card stack" method="post" action="/admin/login">
        <label>Email<input name="email" type="email" autocomplete="username" dir="ltr" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" dir="ltr" required></label>
        <button class="btn primary big">Sign in</button>
        ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
      </form>` : `<section class="card stack"><h2>No admin account yet</h2>
        <p>On Render, open your service → <b>Environment</b> → add <b>ADMIN_EMAIL</b> and <b>ADMIN_PASSWORD</b> (at least 8 characters) → <b>Save</b>. Wait about 3 minutes, then reload this page.</p><p class="muted small">Or create it in the Render Shell:</p>
        <pre class="code-box">npm run create-admin -- --name "Your Name" --email you@example.com --password "a-long-password"</pre></section>`}
    </main>`;
    res.status(status).send(page({ title: 'Nobat admin', body }));
  }

  r.post('/login', (req, res) => {
    const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(cleanTyped(req.body.email).toLowerCase());
    const ok = checkSecret(cleanTyped(req.body.password), admin ? admin.password_hash : '00:00');
    if (!admin || !ok) return loginPage(res, 'Wrong email or password.', 401);
    const id = token(24);
    db.prepare('INSERT INTO admin_sessions (id, admin_id, expires_at) VALUES (?, ?, ?)').run(id, admin.id, Date.now() + SESSION_DAYS * 864e5);
    res.set('Set-Cookie', cookie(id, SESSION_DAYS * 86400)).redirect(303, '/admin');
  });

  r.use((req, res, next) => (req.admin ? next() : loginPage(res)));

  r.post('/logout', (req, res) => {
    db.prepare('DELETE FROM admin_sessions WHERE id = ?').run(req.admin.session_id);
    res.set('Set-Cookie', cookie('', 0)).redirect(303, '/admin');
  });

  // ---------- All clinics ----------
  r.get('/', (req, res) => {
    const today = localParts().date;
    const month = today.slice(0, 7);
    const clinics = db.prepare(`SELECT c.*,
        (SELECT COUNT(*) FROM bookings b WHERE b.clinic_id = c.id AND b.status != 'cancelled' AND substr(b.date, 1, 7) = ?) AS month_bookings,
        (SELECT MAX(created_at) FROM bookings b WHERE b.clinic_id = c.id) AS last_booking,
        (SELECT name FROM users u WHERE u.clinic_id = c.id AND u.role = 'owner' ORDER BY u.id LIMIT 1) AS owner
      FROM clinics c ORDER BY c.created_at DESC`).all(month);
    const income = db.prepare("SELECT currency, SUM(amount) AS total FROM payments WHERE substr(created_at, 1, 7) = ? GROUP BY currency").all(month);
    const count = (s) => clinics.filter((c) => c.status === s).length;
    const paidUp = clinics.filter((c) => c.status === 'active' && c.paid_until && c.paid_until >= today).length;
    const due = clinics.filter((c) => c.status === 'active' && (!c.paid_until || c.paid_until < today)).length;
    const idle = (c) => !c.last_booking || c.last_booking.slice(0, 10) < addDays(today, -7);
    const covers = Object.fromEntries(db.prepare("SELECT clinic_id, file FROM photos WHERE kind = 'cover' ORDER BY id").all().map((p) => [p.clinic_id, `/uploads/${p.file}`]));
    const initials = (name) => esc(String(name).split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2));
    const cards = clinics.map((c) => {
      const st = clinicState(c, today);
      const attn = st.alert || (c.status !== 'off' && idle(c));
      return `<a class="clinic-card${attn ? ' attn' : ''}${c.status === 'off' ? ' off' : ''}" href="/admin/clinics/${c.id}">
        <span class="cc-pic ${avatarTone(c.name)}">${covers[c.id] ? `<img src="${esc(covers[c.id])}" alt="" loading="lazy">` : `<b>${initials(c.name)}</b>`}
          <span class="cc-kind">${c.kind === 'salon' ? 'Salon' : 'Clinic'}</span></span>
        <span class="cc-body"><b class="cc-name">${esc(c.name)}</b><span class="muted small">${esc([c.city, c.owner].filter(Boolean).join(' · '))}</span>
          <span class="cc-stats"><span><b>${c.month_bookings}</b> bookings this month</span><span class="muted">Last: ${c.last_booking ? esc(c.last_booking.slice(0, 10)) : 'never'}</span></span>
          <span class="cc-pills"><span class="pill ${st.cls}">${esc(st.label)}</span>${c.status !== 'off' && idle(c) ? '<span class="pill warn">Not using it</span>' : ''}${c.featured_until && c.featured_until >= today ? `<span class="pill accent">★ Featured</span>` : ''}</span></span></a>`;
    }).join('');
    // Clinics are always live; salons and spa each launch with their own switch.
    const live = launch(db);
    const launchRow = (key, name, on, what) => `<div class="row launch-row ${on ? '' : 'is-off'}">
        <div class="grow"><b>${name} on the website: ${on ? 'On' : 'Off (coming soon)'}</b>
          <div class="muted small">${on ? `Everyone can find and book ${what}.` : `Shown as "Coming soon" on the home page and left out of search. ${what[0].toUpperCase() + what.slice(1)} can still be set up and tested.`}</div></div>
        <form method="post" action="/admin/settings/${key}"><input type="hidden" name="on" value="${on ? '0' : '1'}">
          <button class="btn ${on ? 'ghost' : 'primary'}">${on ? 'Switch off' : `Launch ${name.toLowerCase()}`}</button></form></div>`;
    const launchBox = `<section class="card stack launch"><h2>Launch</h2>
        <p class="muted small">Clinics and doctors are always live. Launch the others one at a time, when you are ready.</p>
        ${launchRow('salons', 'Salons and barbers', live.salons, 'salons and barbers')}
        ${launchRow('spa', 'Spa and wellness', live.spa, 'spas')}</section>`;
    const main = `
      <section class="welcome admin-welcome"><div class="welcome-text"><span class="welcome-date">${esc(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baghdad', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()))}</span><h1>Your clinics</h1>
        <p>${clinics.length} on Nobat · ${clinics.reduce((a, c) => a + c.month_bookings, 0)} bookings this month</p>
        <a class="btn primary" href="/admin/clinics/new">+ Add clinic</a></div></section>
      <div class="kpis admin-kpis">
        <div class="kpi"><span>Paid up</span><b>${paidUp}</b></div>
        <div class="kpi"><span>On free trial</span><b>${count('trial')}</b></div>
        <div class="kpi"><span>Payment due</span><b>${due}</b>${count('off') ? `<small class="muted">${count('off')} switched off</small>` : ''}</div>
        <div class="kpi"><span>Received this month</span><b class="money">${income.length ? income.map((i) => `${i.total.toLocaleString('en-US')} ${i.currency}`).join(' + ') : '0'}</b></div>
      </div>
      ${launchBox}
      <div class="clinic-grid">${cards || '<p class="card empty muted">No clinics yet. Add your first one.</p>'}</div>
      <p class="muted small">Cards with an orange edge need attention: a trial ending, a payment due, or a clinic that hasn't had a booking in 7 days.</p>`;
    res.send(shell(req.admin, 'Clinics', main, NOTICES[req.query.ok]));
  });

  // ---------- Add a clinic ----------
  function newForm(req, res, values = {}, error) {
    const v = (k, d = '') => esc(values[k] ?? d);
    const main = `<h1>Add a clinic or salon</h1>
      <form class="card stack" method="post" action="/admin/clinics">
        <div class="grid2">
          <label>Name<input name="name" value="${v('name')}" maxlength="80" required placeholder="Shifa Clinic"></label>
          <label>City<input name="city" value="${v('city', 'Erbil')}" maxlength="40"></label>
          <label>Type<select name="kind"><option value="clinic" ${values.kind !== 'salon' ? 'selected' : ''}>Clinic</option><option value="salon" ${values.kind === 'salon' ? 'selected' : ''}>Salon or barber</option></select></label>
          <label>Clinic phone<input name="phone" value="${v('phone')}" maxlength="20" dir="ltr"></label>
          <label>Owner's name<input name="owner" value="${v('owner')}" maxlength="60" required placeholder="Dr. Hemin Rasul"></label>
          <label>Owner's email (used to sign in)<input name="email" type="email" value="${v('email')}" dir="ltr" required></label>
          <label>Owner's screen language<select name="lang">${[['ckb', 'Kurdish'], ['ar', 'Arabic'], ['en', 'English']].map(([k, n]) => `<option value="${k}" ${(values.lang || 'ckb') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label>Start with<select name="plan"><option value="trial" ${values.plan !== 'active' ? 'selected' : ''}>Free trial</option><option value="active" ${values.plan === 'active' ? 'selected' : ''}>Paying from today</option></select></label>
          <label>Free trial length (days)<input name="trialDays" type="number" min="1" max="90" value="${v('trialDays', '30')}"></label>
        </div>
        <label class="check"><input type="checkbox" name="demo" value="1" ${values.demo ? 'checked' : ''}> Add example doctors (or staff and services) to show how it works. They can delete them later.</label>
        ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
        <button class="btn primary big">Create clinic</button>
      </form>`;
    res.status(error ? 400 : 200).send(shell(req.admin, 'Add clinic', main));
  }

  r.get('/clinics/new', (req, res) => newForm(req, res));

  r.post('/clinics', (req, res) => {
    const b = req.body;
    const trialDays = Math.min(90, Math.max(1, Math.round(Number(b.trialDays) || 30)));
    try {
      const out = createClinic(db, { name: b.name, city: b.city, kind: b.kind, phone: b.phone, owner: b.owner, email: b.email, lang: b.lang, demo: b.demo === '1', status: b.plan === 'active' ? 'active' : 'trial', trialDays });
      const link = `${baseUrl}/c/${out.slug}`;
      const main = `<h1>${esc(b.name)} is ready</h1>
        <section class="card stack">
          <p>Give the owner these details. They should change the password after signing in.</p>
          <div class="handover">
            <div><span>Sign in at</span><b dir="ltr">${esc(baseUrl)}/login</b></div>
            <div><span>Email</span><b dir="ltr">${esc(String(b.email).trim().toLowerCase())}</b></div>
            <div><span>Temporary password</span><b dir="ltr" class="pw">${esc(out.password)}</b></div>
            <div><span>Patients book at</span><b dir="ltr">${esc(link)}</b></div>
          </div>
          <p class="muted small">Write the password down now. It is not shown again, but you can always make a new one from the clinic's page.</p>
          <div class="row"><a class="btn primary" href="/admin/clinics/${out.clinicId}/poster">Print their QR poster</a><a class="btn ghost" href="/admin/clinics/${out.clinicId}">Open clinic</a><a class="btn ghost" href="/admin">All clinics</a></div>
        </section>
        <section class="card stack"><h2>Next, sit with the owner for 10 minutes</h2>
          <ol><li>They sign in and change the password (Settings → Staff accounts).</li><li>They add their ${b.kind === 'salon' ? 'staff, working hours and services' : 'doctors and working hours'}.</li><li>They add accounts for reception${b.kind === 'salon' ? '' : ' and doctors'}.</li><li>You put the QR poster in the waiting room and on the door.</li></ol></section>`;
      res.send(shell(req.admin, 'Clinic created', main));
    } catch (err) {
      if (err instanceof ClinicError) return newForm(req, res, b, ERRORS[err.code] || 'Check the form and try again.');
      throw err;
    }
  });

  // ---------- One clinic ----------
  const getClinic = (id) => db.prepare('SELECT * FROM clinics WHERE id = ?').get(Number(id));

  function clinicPage(req, res, c, notice) {
    const today = localParts().date;
    const month = today.slice(0, 7);
    const st = clinicState(c, today);
    const stats = db.prepare(`SELECT
        (SELECT COUNT(*) FROM bookings WHERE clinic_id = ? AND status != 'cancelled' AND substr(date, 1, 7) = ?) AS month_bookings,
        (SELECT COUNT(*) FROM bookings WHERE clinic_id = ? AND status != 'cancelled') AS all_bookings,
        (SELECT COUNT(*) FROM bookings WHERE clinic_id = ? AND status = 'no_show' AND substr(date, 1, 7) = ?) AS month_no_shows,
        (SELECT COUNT(*) FROM patients WHERE clinic_id = ?) AS patients,
        (SELECT COUNT(*) FROM doctors WHERE clinic_id = ? AND active = 1) AS staff,
        (SELECT MAX(created_at) FROM bookings WHERE clinic_id = ?) AS last_booking`).get(c.id, month, c.id, c.id, month, c.id, c.id, c.id);
    const users = db.prepare('SELECT id, name, email, role FROM users WHERE clinic_id = ? ORDER BY role, name').all(c.id);
    const payments = db.prepare('SELECT * FROM payments WHERE clinic_id = ? ORDER BY id DESC').all(c.id);
    const nextUntil = addDays(c.paid_until && c.paid_until > today ? c.paid_until : today, 30);
    const featured = c.featured_until && c.featured_until >= today;
    const reviews = db.prepare('SELECT * FROM reviews WHERE clinic_id = ? ORDER BY id DESC LIMIT 50').all(c.id);
    const rating = db.prepare('SELECT COUNT(*) AS n, AVG(overall) AS avg FROM reviews WHERE clinic_id = ? AND hidden = 0').get(c.id);
    const roleName = { owner: 'Owner', reception: 'Reception', doctor: c.kind === 'salon' ? 'Staff member' : 'Doctor' };
    const main = `
      <a class="back" href="/admin">← All clinics</a>
      <div class="row"><h1>${esc(c.name)}</h1><span class="pill ${st.cls}">${esc(st.label)}</span></div>
      <p class="muted">${c.kind === 'salon' ? 'Salon' : 'Clinic'} · ${esc(c.city)} · added ${esc(c.created_at.slice(0, 10))} · <a href="/c/${esc(c.slug)}" target="_blank" rel="noopener" dir="ltr">${esc(baseUrl)}/c/${esc(c.slug)}</a></p>
      <div class="kpis">
        <div class="kpi"><span>Bookings this month</span><b>${stats.month_bookings}</b></div>
        <div class="kpi"><span>No-shows this month</span><b>${stats.month_no_shows}</b></div>
        <div class="kpi"><span>Patients / customers</span><b>${stats.patients}</b></div>
        <div class="kpi"><span>Last booking</span><b class="money">${stats.last_booking ? esc(stats.last_booking.slice(0, 10)) : 'never'}</b></div>
      </div>
      <div class="split">
        <div class="stack">
          <section class="card stack"><h2>Record a payment</h2>
            <form method="post" action="/admin/clinics/${c.id}/payments" class="stack">
              <div class="grid2">
                <label>Amount<input name="amount" type="number" min="1" step="1" required></label>
                <label>Currency<select name="currency"><option>USD</option><option>IQD</option></select></label>
                <label>Paid with<select name="method">${METHODS.map((m) => `<option>${m}</option>`).join('')}</select></label>
                <label>Paid until<input name="paid_until" type="date" value="${nextUntil}" required></label>
              </div>
              <label>Note (optional)<input name="note" maxlength="200" placeholder="Pro plan, November"></label>
              <button class="btn primary">Save payment</button>
            </form>
            <div class="tablewrap"><table><thead><tr><th>Date</th><th>Amount</th><th>Paid with</th><th>Until</th><th>Note</th></tr></thead><tbody>
              ${payments.map((p) => `<tr><td class="nowrap">${esc(p.created_at.slice(0, 10))}</td><td class="num nowrap">${p.amount.toLocaleString('en-US')} ${p.currency}</td><td>${esc(p.method)}</td><td class="nowrap">${esc(p.paid_until)}</td><td>${esc(p.note)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No payments yet.</td></tr>'}
            </tbody></table></div>
          </section>
          <section class="card stack"><h2>Reviews ${rating.n ? `<span class="muted small">${rating.avg.toFixed(1)} ★ from ${rating.n}</span>` : ''}</h2>
            ${reviews.length ? `<div class="tablewrap"><table><thead><tr><th>Date</th><th>By</th><th>Stars</th><th>Comment</th><th></th></tr></thead><tbody>
              ${reviews.map((rv) => `<tr class="${rv.hidden ? 'faded' : ''}"><td class="nowrap">${esc(rv.created_at.slice(0, 10))}</td><td>${esc(rv.author)}</td><td class="nowrap">${rv.overall.toFixed(1)} ★</td><td dir="auto">${esc(rv.comment)}</td>
                <td class="actions"><form method="post" action="/admin/reviews/${rv.id}/${rv.hidden ? 'show' : 'hide'}"><button class="btn ghost small">${rv.hidden ? 'Show' : 'Hide'}</button></form></td></tr>`).join('')}
            </tbody></table></div><p class="muted small">Hide only reviews that are abusive or not about a real visit. Hidden reviews don't count in the rating.</p>` : '<p class="muted">No reviews yet.</p>'}
          </section>
          <section class="card stack"><h2>Staff accounts</h2>
            <div class="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead><tbody>
              ${users.map((u) => `<tr><td>${esc(u.name)}</td><td dir="ltr">${esc(u.email)}</td><td>${roleName[u.role] || u.role}</td>
                <td class="actions"><form method="post" action="/admin/users/${u.id}/reset"><button class="btn ghost small">New password</button></form></td></tr>`).join('')}
            </tbody></table></div>
          </section>
        </div>
        <aside class="stack">
          <section class="card stack"><h2>Status</h2>
            ${c.status === 'off'
              ? `<p>Staff can't sign in and patients can't book. Their data is kept.</p>
                 <form method="post" action="/admin/clinics/${c.id}/status"><input type="hidden" name="status" value="active"><button class="btn primary big">Switch on</button></form>`
              : `<form method="post" action="/admin/clinics/${c.id}/status" class="stack"><input type="hidden" name="status" value="off">
                 <p class="muted small">Switching off stops staff signing in and patients booking. Nothing is deleted, and you can switch it back on any time.</p>
                 <button class="btn danger">Switch off</button></form>`}
            ${c.status === 'trial' ? `<form method="post" action="/admin/clinics/${c.id}/trial" class="row"><label class="inline">Trial ends <input type="date" name="trial_ends" value="${esc(c.trial_ends || today)}"></label><button class="btn ghost small">Change</button></form>` : ''}
          </section>
          <section class="card stack"><h2>Featured in search ${featured ? '<span class="pill accent">★ On</span>' : ''}</h2>
            <p class="muted small">Featured clinics show first in search, marked "Featured". Charge for it and record the payment on the left.</p>
            <form method="post" action="/admin/clinics/${c.id}/featured" class="stack">
              <label>Featured until<input type="date" name="featured_until" value="${esc(featured ? c.featured_until : addDays(today, 30))}"></label>
              <div class="row"><button class="btn primary small">${featured ? 'Change date' : 'Make featured'}</button>${featured ? '<button class="btn ghost small" name="stop" value="1">Stop featuring</button>' : ''}</div>
            </form>
          </section>
          <section class="card stack"><h2>Quick links</h2>
            <a class="btn ghost" href="/admin/clinics/${c.id}/poster">QR poster</a>
            <a class="btn ghost" href="/c/${esc(c.slug)}" target="_blank" rel="noopener">Their booking page ↗</a>
          </section>
          <form class="card stack" method="post" action="/admin/clinics/${c.id}/note"><h2>Your notes</h2>
            <textarea name="note" rows="4" maxlength="2000" placeholder="Who you spoke to, what they asked for, when to visit">${esc(c.admin_note)}</textarea>
            <button class="btn ghost">Save note</button></form>
        </aside>
      </div>`;
    res.send(shell(req.admin, c.name, main, notice));
  }

  const NOTICES = { paid: 'Payment saved.', on: 'Clinic switched on.', off: 'Clinic switched off.', note: 'Note saved.', trial: 'Trial date changed.', featured: 'Featured placement updated.', review: 'Review updated.' };

  r.post('/clinics/:id/featured', (req, res) => {
    const c = getClinic(req.params.id);
    if (!c) return res.redirect(303, '/admin');
    const until = req.body.stop ? null : isIsoDate(req.body.featured_until) ? req.body.featured_until : c.featured_until;
    db.prepare('UPDATE clinics SET featured_until = ? WHERE id = ?').run(until, c.id);
    res.redirect(303, `/admin/clinics/${c.id}?ok=featured`);
  });

  r.post('/reviews/:id/:action', (req, res) => {
    const rv = db.prepare('SELECT * FROM reviews WHERE id = ?').get(Number(req.params.id));
    if (!rv || !['hide', 'show'].includes(req.params.action)) return res.redirect(303, '/admin');
    db.prepare('UPDATE reviews SET hidden = ? WHERE id = ?').run(req.params.action === 'hide' ? 1 : 0, rv.id);
    res.redirect(303, `/admin/clinics/${rv.clinic_id}?ok=review`);
  });

  r.get('/clinics/:id', (req, res) => {
    const c = getClinic(req.params.id);
    if (!c) return res.redirect(303, '/admin');
    clinicPage(req, res, c, NOTICES[req.query.ok]);
  });

  r.post('/clinics/:id/status', (req, res) => {
    const c = getClinic(req.params.id);
    if (!c) return res.redirect(303, '/admin');
    if (req.body.status === 'off') {
      tx(db, () => {
        db.prepare("UPDATE clinics SET status = 'off' WHERE id = ?").run(c.id);
        db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE clinic_id = ?)').run(c.id);
      });
      return res.redirect(303, `/admin/clinics/${c.id}?ok=off`);
    }
    // Switching back on returns a clinic to its trial if the trial is still running, otherwise to paying.
    const back = c.trial_ends && c.trial_ends >= localParts().date && !c.paid_until ? 'trial' : 'active';
    db.prepare('UPDATE clinics SET status = ? WHERE id = ?').run(back, c.id);
    res.redirect(303, `/admin/clinics/${c.id}?ok=on`);
  });

  r.post('/clinics/:id/trial', (req, res) => {
    const c = getClinic(req.params.id);
    if (c && isIsoDate(req.body.trial_ends)) db.prepare('UPDATE clinics SET trial_ends = ? WHERE id = ?').run(req.body.trial_ends, c.id);
    res.redirect(303, c ? `/admin/clinics/${c.id}?ok=trial` : '/admin');
  });

  r.post('/clinics/:id/note', (req, res) => {
    const c = getClinic(req.params.id);
    if (c) db.prepare('UPDATE clinics SET admin_note = ? WHERE id = ?').run(String(req.body.note || '').slice(0, 2000), c.id);
    res.redirect(303, c ? `/admin/clinics/${c.id}?ok=note` : '/admin');
  });

  r.post('/clinics/:id/payments', (req, res) => {
    const c = getClinic(req.params.id);
    if (!c) return res.redirect(303, '/admin');
    const amount = Math.round(Number(req.body.amount));
    const currency = req.body.currency === 'IQD' ? 'IQD' : 'USD';
    const method = METHODS.includes(req.body.method) ? req.body.method : 'Cash';
    if (!(amount > 0) || !isIsoDate(req.body.paid_until)) return clinicPage(req, res.status(400), c, 'Enter an amount and a "paid until" date.');
    tx(db, () => {
      db.prepare('INSERT INTO payments (clinic_id, amount, currency, method, paid_until, note, admin_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(c.id, amount, currency, method, req.body.paid_until, String(req.body.note || '').slice(0, 200), req.admin.id);
      // A payment makes the clinic a paying one; it also switches a clinic back on.
      db.prepare("UPDATE clinics SET paid_until = MAX(COALESCE(paid_until, ''), ?), status = 'active' WHERE id = ?").run(req.body.paid_until, c.id);
    });
    res.redirect(303, `/admin/clinics/${c.id}?ok=paid`);
  });

  // Shows the new password once on the page (never in the address bar).
  r.post('/users/:id/reset', (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
    if (!u) return res.redirect(303, '/admin');
    const pass = tempPassword();
    tx(db, () => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashSecret(pass), u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    });
    clinicPage(req, res, getClinic(u.clinic_id), `New password for ${u.email}: ${pass}. Give it to them now; it isn't shown again.`);
  });

  // ---------- Photos for the website's own pages ----------
  const SITE_PHOTO_INFO = {
    clinics_hero: ['Doctors and clinics page', 'Big photo at the top of the clinics page. A bright, friendly clinic or doctor with a patient.'],
    beauty_hero: ['Salons and spa page', 'Big photo at the top of the salons page. Calm and natural: plants, soft light, a spa or salon.'],
    beauty_barber: ['Barbers', 'Photo for the "Barbers" card on the salons page.'],
    beauty_spa: ['Spa and wellness', 'Photo for the "Spa and wellness" picture on the home page and the salons page.'],
    beauty_salon: ["Salons and women's salons", 'Photo for the "Salons and barbers" picture on the home page and the "Women\'s salons" card.']
  };
  r.get('/photos', (req, res) => {
    const photos = sitePhotos(db);
    const main = `<h1>Website photos</h1>
      <p class="muted">These photos appear on the public pages. Use photos you own or free ones (for example from unsplash.com or pexels.com). Wide photos look best. Until you add one, the page shows a drawing.</p>
      <div class="photo-admin">${SITE_PHOTO_KEYS.map((k) => `<section class="card stack">
        <h2>${esc(SITE_PHOTO_INFO[k][0])}</h2><p class="muted small">${esc(SITE_PHOTO_INFO[k][1])}</p>
        ${photos[k] ? `<img src="${esc(photos[k])}" alt="" class="photo-preview">` : '<div class="photo-empty">No photo yet</div>'}
        <label class="btn ghost">Choose photo<input type="file" accept="image/*" data-site-photo="${k}" hidden></label>
        <p class="muted small" data-status="${k}" role="status"></p></section>`).join('')}</div>`;
    res.send(shell(req.admin, 'Website photos', main).replace('</body>', '<script src="/static/photo-upload.js" defer></script><script src="/static/admin-photos.js" defer></script></body>'));
  });
  r.post('/photos/:key', express.raw({ type: 'image/jpeg', limit: MAX_BYTES }), (req, res) => {
    if (!SITE_PHOTO_KEYS.includes(req.params.key)) return res.status(404).json({ error: 'Unknown photo.' });
    if (!isJpeg(req.body)) return res.status(400).json({ error: 'That file is not a photo we can use. Try a JPG or PNG.' });
    const old = db.prepare('SELECT file FROM site_photos WHERE key = ?').get(req.params.key);
    const name = saveJpeg(uploads, req.body);
    db.prepare("INSERT INTO site_photos (key, file) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET file = excluded.file, updated_at = datetime('now')").run(req.params.key, name);
    if (old) removeFile(uploads, old.file);
    res.json({ ok: true, url: `/uploads/${name}` });
  });

  r.post('/settings/:key', (req, res) => {
    const key = { salons: 'salons_on', spa: 'spa_on' }[req.params.key];
    if (!key) return res.redirect(303, '/admin');
    // Fix the spa switch to its current state first, so changing salons never changes spa by accident.
    if (key === 'salons_on') setSetting(db, 'spa_on', launch(db).spa ? '1' : '0');
    setSetting(db, key, req.body.on === '1' ? '1' : '0');
    res.redirect(303, '/admin');
  });

  // ---------- No-shows: people who miss visits at several places; ban a number from booking online anywhere ----------
  r.get('/noshows', (req, res) => {
    const rows = db.prepare(`SELECT p.phone, COUNT(*) AS misses, COUNT(DISTINCT b.clinic_id) AS places, MAX(b.date) AS last, group_concat(DISTINCT c.name) AS clinics,
        MAX(p.name) AS name, (SELECT 1 FROM banned_phones x WHERE x.phone = p.phone) AS banned
      FROM bookings b JOIN patients p ON p.id = b.patient_id JOIN clinics c ON c.id = b.clinic_id
      WHERE b.status = 'no_show' AND b.date >= ? GROUP BY p.phone HAVING misses >= 2 ORDER BY misses DESC, last DESC LIMIT 200`).all(addDays(localParts().date, -180));
    const banned = db.prepare('SELECT * FROM banned_phones ORDER BY created_at DESC').all();
    const banForm = (phone) => `<form method="post" action="/admin/noshows/ban" class="row"><input type="hidden" name="phone" value="${esc(phone)}"><button class="btn ghost small danger">Ban from Nobat</button></form>`;
    const main = `<h1>No-shows</h1>
      <p class="muted">People who missed 2 or more visits in the last 6 months, at any clinic or salon. Each clinic already stops online booking by its own rules; a ban here stops online booking for that number <b>everywhere on Nobat</b>. They can still book by phone.</p>
      <section class="card stack"><h2>Missed visits</h2>${rows.length ? `<div class="tablewrap"><table><thead><tr><th>Name</th><th>Phone</th><th>Missed</th><th>At</th><th>Last</th><th></th></tr></thead><tbody>${rows.map((x) => `<tr>
        <td>${esc(x.name)}</td><td dir="ltr">${esc(displayPhone(x.phone))}</td><td><b>${x.misses}</b></td><td class="small">${esc(x.clinics)}</td><td dir="ltr">${esc(x.last)}</td>
        <td>${x.banned ? '<span class="pill bad">Banned</span>' : banForm(x.phone)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No one has missed 2 or more visits. 👍</p>'}</section>
      <section class="card stack"><h2>Banned numbers</h2>
        <form method="post" action="/admin/noshows/ban" class="row"><input name="phone" placeholder="0750 123 4567" dir="ltr" required><input name="reason" placeholder="Reason (only you see it)"><button class="btn primary small">Ban number</button></form>
        ${banned.length ? `<div class="tablewrap"><table><tbody>${banned.map((x) => `<tr><td dir="ltr">${esc(displayPhone(x.phone))}</td><td class="small">${esc(x.reason)}</td><td dir="ltr" class="small">${esc(x.created_at.slice(0, 10))}</td>
          <td><form method="post" action="/admin/noshows/unban"><input type="hidden" name="phone" value="${esc(x.phone)}"><button class="btn ghost small">Lift ban</button></form></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No banned numbers.</p>'}
      </section>`;
    res.send(shell(req.admin, 'No-shows', main, { ban: 'Number banned from online booking.', unban: 'Ban lifted.', bad: 'That phone number is not valid.' }[req.query.ok]));
  });
  r.post('/noshows/ban', (req, res) => {
    const phone = normalizePhone(req.body.phone);
    if (!phone) return res.redirect(303, '/admin/noshows?ok=bad');
    db.prepare('INSERT INTO banned_phones (phone, reason) VALUES (?, ?) ON CONFLICT(phone) DO NOTHING').run(phone, String(req.body.reason || 'Many no-shows').slice(0, 200));
    res.redirect(303, '/admin/noshows?ok=ban');
  });
  r.post('/noshows/unban', (req, res) => {
    db.prepare('DELETE FROM banned_phones WHERE phone = ?').run(String(req.body.phone || ''));
    res.redirect(303, '/admin/noshows?ok=unban');
  });

  // ---------- Support desk: messages sent from the public Support page ----------
  const TOPICS = { cancel: 'Cancel or change a booking', blocked: 'Online booking stopped', clinic: 'Problem with a clinic or salon', join: 'Add my clinic or salon', other: 'Something else' };
  r.get('/support', (req, res) => {
    const rows = db.prepare('SELECT * FROM support_requests ORDER BY done, id DESC LIMIT 200').all();
    const main = `<h1>Support</h1><p class="muted">Messages from the Support page. Call or text them back, then mark them done.</p>
      ${rows.length ? rows.map((x) => `<section class="card stack${x.done ? ' muted' : ''}">
        <div class="row"><b>${esc(x.name)}</b>${x.phone ? `<a href="tel:${esc(x.phone)}" dir="ltr">${esc(displayPhone(x.phone))}</a>` : ''}<span class="pill">${esc(TOPICS[x.topic] || x.topic)}</span>
          <span class="muted small" dir="ltr">${esc(x.created_at)} UTC · ${esc(x.lang)}</span>${x.done ? '<span class="pill good">Done</span>' : ''}</div>
        <p dir="auto">${esc(x.message)}</p>
        <form method="post" action="/admin/support/${x.id}"><button class="btn ghost small">${x.done ? 'Open again' : 'Mark done'}</button></form></section>`).join('') : '<p class="muted card">No messages yet.</p>'}`;
    res.send(shell(req.admin, 'Support', main));
  });
  r.post('/support/:id', (req, res) => {
    db.prepare('UPDATE support_requests SET done = 1 - done WHERE id = ?').run(Number(req.params.id));
    res.redirect(303, '/admin/support');
  });

  r.get('/clinics/:id/poster', async (req, res, next) => {
    try {
      const c = getClinic(req.params.id);
      if (!c) return res.redirect(303, '/admin');
      const url = `${baseUrl}/c/${c.slug}`;
      const svg = await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#121a2bff', light: '#ffffffff' } });
      res.send(posterPage(c, null, url, svg));
    } catch (err) { next(err); }
  });

  return r;
}
