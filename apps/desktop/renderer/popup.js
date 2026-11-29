// Picker + notices near the cursor. Metadata only.
const cb = window.crossboard;
const card = document.getElementById('card');
let candidates = [];

const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${Math.round(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
const ago = (t) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 5 ? 'just now' : s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`;
};
function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}

cb.on('popup', (p) => {
  if (p.mode === 'notice') {
    candidates = [];
    card.replaceChildren(el('div', 'notice', p.message));
    return;
  }
  candidates = p.candidates;
  const rows = candidates.map((c) => {
    const b = el('button', 'pick', el('span', 'badge', c.number), el('span', '', el('div', '', c.name), el('div', 'meta', `${c.kind} · ${fmtBytes(c.size)} · ${ago(c.receivedAt)}`)), el('kbd', '', c.number));
    b.style.setProperty('--c', c.colour);
    b.querySelector('.badge').style.background = c.colour;
    b.addEventListener('click', () => cb.choose(c.deviceId));
    return b;
  });
  card.replaceChildren(el('div', 'title', 'Paste from which phone?'), ...rows);
  rows[0]?.focus();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return cb.cancel();
  const n = Number(e.key);
  const c = candidates.find((x) => x.number === n);
  if (c) cb.choose(c.deviceId);
});
