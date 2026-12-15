(() => {
  const { D, tr, api, el, toast } = window.Nobat;
  const box = document.getElementById('msgs');
  const text = document.getElementById('chatText');
  let last = 0;

  const clock = (utc) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(utc.replace(' ', 'T') + 'Z'));
  const roleName = { owner: tr('roleOwner'), reception: tr('roleReception'), doctor: tr('roleDoctor') };

  function bubble(m) {
    const mine = m.user_id === D.me;
    return el('div', { class: 'msg' + (mine ? ' mine' : '') },
      mine ? null : el('span', { class: 'msg-who' }, `${m.name} · ${roleName[m.role] || ''}`),
      el('p', { dir: 'auto' }, m.body),
      el('span', { class: 'msg-time', dir: 'ltr' }, clock(m.created_at)));
  }

  async function load() {
    try {
      const r = await api(`/api/s/chat?after=${last}`);
      if (!r.messages.length) { if (!last && !box.childElementCount) box.replaceChildren(el('p', { class: 'muted center empty' }, tr('chatEmptyList'))); return; }
      if (!last) box.replaceChildren();
      const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
      box.append(...r.messages.map(bubble));
      last = r.messages.at(-1).id;
      if (atBottom || r.messages.some((m) => m.user_id === D.me)) box.scrollTop = box.scrollHeight;
    } catch { /* offline: try again next time */ }
  }

  document.getElementById('chatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = text.value.trim();
    if (!body) return;
    try { await api('/api/s/chat', 'POST', { body }); text.value = ''; await load(); box.scrollTop = box.scrollHeight; } catch (err) { toast(err.message); }
  });
  // Enter sends; Shift + Enter makes a new line.
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('chatForm').requestSubmit(); } });

  load();
  setInterval(load, 4000);
})();
