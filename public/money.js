// Payments and refunds for one visit: a small panel staff open from Check-in or a patient's file.
window.Money = (() => {
  const { tr, api, el, toast } = window.Nobat;
  const iqd = (n) => `${Number(n || 0).toLocaleString('en-US')} ${tr('iqdShort')}`;
  const clock = (utc) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baghdad', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(utc.replace(' ', 'T') + 'Z'));

  function panel(bookingId, onChange) {
    const box = el('div', { class: 'money stack' }, el('p', { class: 'muted small' }, '…'));
    const methodSelect = (id, methods) => el('select', { id }, methods.map((m) => el('option', { value: m }, tr('pay_' + m))));

    function render(m) {
      const left = m.paid - m.refunded;
      const summary = el('div', { class: 'money-sum' },
        m.paid ? el('span', {}, `${tr('paidLabel')}: `, el('b', { dir: 'ltr' }, iqd(m.paid))) : el('span', { class: 'muted' }, tr('nothingPaid')),
        m.refunded ? el('span', { class: 'pill warn' }, `${tr('refundedLabel')}: `, el('bdi', { dir: 'ltr' }, iqd(m.refunded))) : null,
        m.price ? el('span', { class: 'muted small' }, `${tr('priceLabel')}: `, el('bdi', { dir: 'ltr' }, iqd(m.price))) : null);
      const history = m.items.length ? el('ul', { class: 'money-list' }, m.items.map((i) => el('li', { class: i.kind },
        el('b', { dir: 'ltr' }, (i.kind === 'refund' ? '− ' : '+ ') + iqd(i.amount_iqd)), ` · ${tr('pay_' + i.method)}`,
        el('span', { class: 'muted small' }, ` · ${clock(i.created_at)}${i.by ? ' · ' + i.by : ''}${i.note ? ' · ' + i.note : ''}`)))) : null;
      if (!m.canRefund) { box.replaceChildren(...[summary, history].filter(Boolean)); return; }

      const p = `m${bookingId}_`;
      const pay = el('form', { class: 'money-form', onsubmit: (e) => { e.preventDefault(); save({ kind: 'payment', amount: box.querySelector(`#${p}pa`).value, method: box.querySelector(`#${p}pm`).value }); } },
        el('label', {}, tr('recordPayment'), el('input', { id: `${p}pa`, type: 'number', min: 1, step: 'any', value: Math.max(m.price - m.paid, 0) || '' })),
        el('label', {}, tr('payMethod'), methodSelect(`${p}pm`, m.methods)),
        el('button', { class: 'btn primary small' }, tr('savePayment')));
      let sure = false;
      const refundBtn = el('button', { class: 'btn danger small' }, tr('refundBtn'));
      const refund = left > 0 ? el('form', { class: 'money-form', onsubmit: (e) => {
        e.preventDefault();
        if (!sure) { sure = true; refundBtn.textContent = tr('refundSure', { amount: iqd(box.querySelector(`#${p}ra`).value) }); return; }
        save({ kind: 'refund', amount: box.querySelector(`#${p}ra`).value, method: box.querySelector(`#${p}rm`).value, note: box.querySelector(`#${p}rn`).value });
      } },
        el('label', {}, tr('refundAmount'), el('input', { id: `${p}ra`, type: 'number', min: 1, max: left, step: 'any', value: left })),
        el('label', {}, tr('payMethod'), methodSelect(`${p}rm`, m.methods)),
        el('label', { class: 'grow' }, tr('refundReason'), el('input', { id: `${p}rn`, maxlength: 200, placeholder: tr('refundReasonPh') })),
        refundBtn) : null;
      box.replaceChildren(...[summary, history, pay, refund, refund ? el('p', { class: 'muted small' }, tr('refundHint')) : null].filter(Boolean));
    }

    async function save(body) {
      try {
        const m = await api(`/api/s/bookings/${bookingId}/money`, 'POST', body);
        toast(tr(body.kind === 'refund' ? 'refundDone' : 'paymentSaved'));
        render(m); if (onChange) onChange(m);
      } catch (e) { toast(e.message); }
    }

    api(`/api/s/bookings/${bookingId}/money`).then(render).catch((e) => box.replaceChildren(el('p', { class: 'err' }, e.message)));
    return box;
  }

  // A "Payment" button that opens and closes the panel under it.
  function toggle(bookingId) {
    const wrap = el('div', { class: 'money-wrap' });
    const btn = el('button', { type: 'button', class: 'btn ghost small', onclick: () => {
      if (wrap.firstChild) { wrap.replaceChildren(); btn.setAttribute('aria-expanded', 'false'); return; }
      wrap.replaceChildren(panel(bookingId)); btn.setAttribute('aria-expanded', 'true');
    } }, tr('paymentBtn'));
    return { btn, wrap };
  }

  return { panel, toggle };
})();
