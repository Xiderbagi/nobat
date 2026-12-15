(() => {
  const { D, tr, api, el, toast, today } = window.Nobat;
  const $ = (id) => document.getElementById(id);
  let rows = [];

  $('date').value = today();
  // Arrival times are stored in UTC; show them in Kurdistan time.
  const clock = (utc) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(utc.replace(' ', 'T') + 'Z'));

  async function load() {
    rows = (await api(`/api/s/checkin?date=${$('date').value}`)).rows;
    render();
  }

  async function setStatus(id, status) {
    try { await api(`/api/s/bookings/${id}/status`, 'POST', { status }); if (status === 'arrived') toast(tr('checkedInToast')); await load(); } catch (e) { toast(e.message); }
  }

  function card(r) {
    const money = r.status !== 'cancelled' ? window.Money.toggle(r.id) : null;
    const waiting = r.status === 'booked';
    const inNow = r.status === 'arrived';
    const when = r.time || (r.queueNo ? '#' + r.queueNo : '–');
    return el('article', { class: 'card checkin' + (inNow ? ' is-in' : '') + (r.late ? ' is-late' : '') },
      el('div', { class: 'ci-when', dir: 'ltr' }, when),
      el('div', { class: 'grow' },
        el('b', {}, r.name), r.phone ? el('span', { class: 'muted small', dir: 'ltr' }, ' · ' + r.phone) : null,
        el('div', { class: 'muted small' }, [r.staff, r.visit || r.services].filter(Boolean).join(' · ')),
        el('div', { class: 'flags' },
          r.late ? el('span', { class: 'pill warn' }, '⏱ ' + tr('late')) : null,
          r.noShows ? el('span', { class: 'pill bad' }, tr('missedN', { n: r.noShows })) : null,
          inNow ? el('span', { class: 'pill good' }, tr('checkedInAt', { time: r.arrivedAt ? clock(r.arrivedAt) : '' })) : null,
          !waiting && !inNow ? el('span', { class: 'pill' }, tr('st_' + r.status)) : null)),
      waiting ? el('button', { type: 'button', class: 'btn primary big', onclick: () => setStatus(r.id, 'arrived') }, tr('checkInBtn')) : null,
      inNow ? el('button', { type: 'button', class: 'btn ghost small', onclick: () => setStatus(r.id, 'booked') }, tr('undo')) : null,
      money ? money.btn : null, money ? money.wrap : null);
  }

  function render() {
    const q = $('q').value.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const shown = rows.filter((r) => !q || r.name.toLowerCase().includes(q) || (digits && (r.phone || '').replace(/\D/g, '').includes(digits)));
    const count = (s) => rows.filter((r) => r.status === s).length;
    $('kpis').replaceChildren(...[['ciExpected', count('booked')], ['ciIn', count('arrived')], ['ciDone', count('done') + count('in_room')]]
      .map(([k, n]) => el('div', { class: 'kpi' }, el('span', {}, tr(k)), el('b', {}, String(n)))));
    // Still to arrive first, then who is here, then everyone else.
    const rank = { booked: 0, arrived: 1, in_room: 2, done: 3, no_show: 4 };
    shown.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9));
    $('list').replaceChildren(...(shown.length ? shown.map(card) : [el('p', { class: 'muted card empty' }, tr('noneBooked'))]));
  }

  $('date').addEventListener('change', load);
  $('q').addEventListener('input', render);
  document.addEventListener('nobat:arrived', load);
  setInterval(() => { if (!document.hidden && !document.querySelector('.money-wrap:not(:empty)')) load(); }, 20000);
  load().catch((e) => toast(e.message));
})();
