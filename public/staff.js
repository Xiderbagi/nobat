// Shared by the staff screens: page data, translated text, API calls, a small DOM helper, toast, language and sign out.
window.Nobat = (() => {
  const dataEl = document.getElementById('data');
  const D = dataEl ? JSON.parse(dataEl.textContent) : {};
  const L = D.t || {};
  const tr = (key, vars) => {
    let s = L[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(String(v));
    return s;
  };

  async function api(path, method = 'GET', body) {
    const res = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    if (res.status === 401) { location.href = '/login'; throw new Error(tr('signInAgain')); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error && L[data.error] ? L[data.error] : tr('errGeneric'));
    return data;
  }
  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
    return n;
  }
  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500);
  }
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());

  document.getElementById('logout')?.addEventListener('click', async () => {
    await fetch('/api/logout', { method: 'POST' });
    location.href = '/login';
  });
  document.getElementById('staffLang')?.addEventListener('change', async (e) => {
    await api('/api/s/lang', 'POST', { lang: e.target.value });
    location.reload();
  });
  // ---------- Every few seconds: unread team chat, and (for doctors) patients who just checked in ----------
  const store = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } } };
  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25].forEach((t) => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = 880; g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
        o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
      });
    } catch { /* no sound available */ }
  }
  function arrivalAlert(a) {
    const what = [a.time || (a.queue_no ? '#' + a.queue_no : ''), a.visit_name].filter(Boolean).join(' · ');
    const text = tr('arrivedAlert', { name: a.name });
    let box = document.getElementById('alerts');
    if (!box) { box = el('div', { id: 'alerts', class: 'alerts', role: 'alert' }); document.body.append(box); }
    const card = el('div', { class: 'alert-card' }, el('b', {}, '✓ ' + text), what ? el('span', { class: 'small' }, what) : null,
      el('button', { type: 'button', class: 'btn ghost small', onclick: () => card.remove() }, tr('ok')));
    box.append(card);
    beep();
    if ('Notification' in window && Notification.permission === 'granted') { try { new Notification(text, { body: what, icon: '/static/icons/icon-192.png' }); } catch { /* not allowed here */ } }
  }
  // Doctors: a button to allow pop-up alerts outside this tab (the browser asks once).
  if (D.isDoctor && 'Notification' in window && Notification.permission === 'default') {
    const btn = el('button', { type: 'button', class: 'btn ghost small', id: 'alertsOn', onclick: async () => { await Notification.requestPermission(); btn.remove(); } }, tr('alertsOn'));
    document.getElementById('logout')?.before(btn);
  }
  async function pulse() {
    try {
      const r = await api(`/api/s/pulse?since=${encodeURIComponent(store.get('nobat.since') || '')}`);
      store.set('nobat.since', r.now);
      const badge = document.getElementById('chatBadge');
      if (badge) { badge.textContent = String(r.chatUnread); badge.hidden = !r.chatUnread || location.pathname === '/app/chat'; }
      r.arrivals.forEach(arrivalAlert);
      if (r.arrivals.length) document.dispatchEvent(new CustomEvent('nobat:arrived'));
    } catch { /* offline: try again next time */ }
  }
  if (document.getElementById('logout')) { pulse(); setInterval(pulse, 5000); }

  return { D, L, tr, api, el, toast, today };
})();
