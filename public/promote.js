// Promote: copy and share the booking link, make ready-to-post pictures (post and story) and a caption.
(() => {
  const { D, tr, el, toast } = window.Nobat;
  const $ = (id) => document.getElementById(id);
  const NAVY = '#1b2a4a', NAVY_DARK = '#0f1a33', WOOD = '#c69563', CREAM = '#f7f5f1';
  const FONT = '"Vazirmatn Variable", "Noto Sans Arabic", system-ui, sans-serif';
  const state = { lang: ['ckb', 'ar', 'en'].includes(document.documentElement.lang) ? document.documentElement.lang : 'ckb', style: 'navy' };

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = el('textarea', {}, text); document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
    }
    toast(tr('copied'));
  }

  // ---------- Link and share buttons ----------
  $('copyLink').addEventListener('click', () => copy(D.link));
  const u = encodeURIComponent(D.link);
  const shareLinks = [
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['Telegram', `https://t.me/share/url?url=${u}`],
    ['X', `https://x.com/intent/post?url=${u}`]
  ];
  $('shareBtns').append(...shareLinks.map(([name, href]) => el('a', { class: 'btn ghost small', href, target: '_blank', rel: 'noopener' }, tr('shareOn', { name }))));
  // On phones this opens the phone's own share menu (Instagram, TikTok, Snapchat, messages…).
  if (navigator.share) {
    $('shareBtns').append(el('button', { type: 'button', class: 'btn ghost small', onclick: () => navigator.share({ title: document.title, text: D.texts[state.lang].caption, url: D.link }).catch(() => {}) }, tr('shareMore')));
  }

  // ---------- Pictures ----------
  const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  const assets = Promise.all([load('/static/icons/icon-512.png?v=4'), load('/app/promote/qr.svg'), D.cover ? load(D.cover) : null]);

  // Fills the box with the photo, cropping the edges like a cover photo.
  function cover(ctx, img, x, y, w, h) {
    const r = Math.max(w / img.width, h / img.height);
    const sw = w / r, sh = h / r;
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
  // Writes text centred, wrapping onto more lines when it is too wide. Returns where it ended.
  function lines(ctx, text, cx, y, maxW, lineH, maxLines = 3) {
    const words = String(text).split(/\s+/);
    const out = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > maxW && line) { out.push(line); line = w; } else line = next;
    }
    if (line) out.push(line);
    out.slice(0, maxLines).forEach((l, i) => ctx.fillText(l, cx, y + i * lineH));
    return y + Math.min(out.length, maxLines) * lineH;
  }

  async function draw(canvas, tall) {
    const [logo, qr, photo] = await assets;
    const T = D.texts[state.lang];
    const W = 1080, H = tall ? 1920 : 1080;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const light = state.style === 'light';
    const ink = light ? NAVY : '#ffffff';
    ctx.direction = state.lang === 'en' ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';

    // Background: the clinic's photo under a soft navy shade, or plain navy / cream.
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, light ? CREAM : '#2c4373'); g.addColorStop(1, light ? '#efe6da' : NAVY_DARK);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const photoH = tall && photo ? 560 : 0;
    if (photo && tall) {
      cover(ctx, photo, 0, 0, W, photoH);
      const fade = ctx.createLinearGradient(0, photoH - 320, 0, photoH);
      fade.addColorStop(0, 'rgba(15,26,51,0)'); fade.addColorStop(1, light ? CREAM : NAVY_DARK);
      ctx.fillStyle = fade; ctx.fillRect(0, photoH - 320, W, 320);
    } else if (photo) {
      ctx.globalAlpha = light ? 0.12 : 0.22; cover(ctx, photo, 0, 0, W, H); ctx.globalAlpha = 1;
    } else if (tall) {
      // No photo yet: a soft wood circle so the top is not empty.
      ctx.fillStyle = light ? 'rgba(198,149,99,.18)' : 'rgba(198,149,99,.14)';
      ctx.beginPath(); ctx.arc(W / 2, 300, 260, 0, Math.PI * 2); ctx.fill();
    }

    // Logo, clinic name, what they offer, a short line.
    let y = tall ? (photo ? photoH + 20 : 240) : 90;
    if (logo) { roundRect(ctx, W / 2 - 60, y, 120, 120, 28); ctx.save(); ctx.clip(); ctx.drawImage(logo, W / 2 - 60, y, 120, 120); ctx.restore(); }
    y += 200;
    ctx.fillStyle = ink; ctx.font = `800 ${tall ? 92 : 80}px ${FONT}`;
    y = lines(ctx, D.clinicName, W / 2, y, W - 140, tall ? 104 : 92, 2);
    if (T.specialties.length) {
      ctx.fillStyle = WOOD; ctx.font = `700 ${tall ? 46 : 40}px ${FONT}`;
      y = lines(ctx, T.specialties.join(' · '), W / 2, y + 16, W - 160, tall ? 58 : 50, 2);
    }
    ctx.fillStyle = light ? '#4a5468' : 'rgba(255,255,255,.85)'; ctx.font = `500 ${tall ? 40 : 34}px ${FONT}`;
    y = lines(ctx, T.tagline, W / 2, y + 24, W - 200, tall ? 52 : 44, 2);

    // "Book online" button shape and the QR code.
    ctx.font = `800 ${tall ? 54 : 46}px ${FONT}`;
    const label = T.bookOnline;
    const bw = ctx.measureText(label).width + 120, bh = tall ? 112 : 96;
    const by = tall ? H - 760 : H - 300;
    ctx.fillStyle = WOOD; roundRect(ctx, (W - bw) / 2, by, bw, bh, bh / 2); ctx.fill();
    ctx.fillStyle = NAVY_DARK; ctx.textBaseline = 'middle'; ctx.fillText(label, W / 2, by + bh / 2 + 4); ctx.textBaseline = 'alphabetic';

    if (qr) {
      const q = tall ? 320 : 190;
      const qx = tall ? (W - q) / 2 : W - q - 70, qy = tall ? H - 560 : H - q - 70;
      ctx.fillStyle = '#ffffff'; roundRect(ctx, qx - 20, qy - 20, q + 40, q + 40, 28); ctx.fill();
      ctx.drawImage(qr, qx, qy, q, q);
      ctx.fillStyle = ink; ctx.font = `600 ${tall ? 36 : 26}px ${FONT}`;
      if (tall) ctx.fillText(T.scan, W / 2, qy + q + 76);
    }
    // The link (short, without https://) and the city at the bottom.
    ctx.direction = 'ltr';
    ctx.fillStyle = light ? '#4a5468' : 'rgba(255,255,255,.8)'; ctx.font = `600 ${tall ? 34 : 28}px ${FONT}`;
    const short = D.link.replace(/^https?:\/\//, '');
    if (tall) ctx.fillText(short, W / 2, H - 70);
    else { ctx.textAlign = 'left'; ctx.fillText(short, 70, H - 90); ctx.textAlign = 'center'; }
  }

  function download(canvas, name) {
    canvas.toBlob((blob) => {
      const a = el('a', { href: URL.createObjectURL(blob), download: name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  }

  const post = el('canvas', { class: 'pic-post', 'aria-label': tr('postSize') });
  const story = el('canvas', { class: 'pic-story', 'aria-label': tr('storySize') });
  $('pics').append(
    el('figure', {}, post, el('figcaption', {}, el('b', {}, tr('postSize')), el('button', { type: 'button', class: 'btn primary small', onclick: () => download(post, `${D.clinicSlug}-post.png`) }, tr('downloadPic')))),
    el('figure', {}, story, el('figcaption', {}, el('b', {}, tr('storySize')), el('button', { type: 'button', class: 'btn primary small', onclick: () => download(story, `${D.clinicSlug}-story.png`) }, tr('downloadPic')))));

  const langSel = el('select', { id: 'picLang', onchange: (e) => { state.lang = e.target.value; refresh(); } },
    [['ckb', 'کوردی'], ['ar', 'العربية'], ['en', 'English']].map(([v, n]) => el('option', { value: v, selected: v === state.lang }, n)));
  const styleSel = el('select', { id: 'picStyle', onchange: (e) => { state.style = e.target.value; refresh(); } },
    el('option', { value: 'navy' }, tr('styleNavy')), el('option', { value: 'light' }, tr('styleLight')));
  $('picOptions').append(el('label', {}, tr('pictureLang'), langSel), el('label', {}, tr('pictureStyle'), styleSel));

  async function refresh() {
    $('caption').value = D.texts[state.lang].caption;
    try { await document.fonts.load(`800 40px ${FONT}`); } catch { /* use the fallback font */ }
    await draw(post, false); await draw(story, true);
  }
  $('copyCaption').addEventListener('click', () => copy($('caption').value));
  refresh();
})();
