// Picker + notices near the cursor. Metadata only.
const cb = window.crossboard;
const card = document.getElementById('card');
let candidates = [];

const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${Math.round(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
const ago = (t) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 5 ? 'just now' : s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`;
};
function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}

cb.on('popup', (p) => {
  card.style.animation = 'none';
  void card.offsetWidth; // restart the entry animation
  card.style.animation = '';
  if (p.mode === 'notice') {
    candidates = [];
    card.replaceChildren(el('div', 'notice', window.icon('alert', 16), p.message));
    return;
  }
  candidates = p.candidates;
  const rows = candidates.map((c) => {
    const tag = el('span', 'tag', c.number);
    tag.style.setProperty('--c', c.colour);
    const b = el('button', 'pick', tag, el('span', '', el('div', 'pn', c.name), el('div', 'pm', window.icon(c.kind === 'image' ? 'image' : 'text', 12), `${fmtBytes(c.size)} · ${ago(c.receivedAt)}`)), el('kbd', '', c.number));
    b.addEventListener('click', () => cb.choose(c.deviceId));
    return b;
  });
  card.replaceChildren(el('div', 'title', 'Paste from'), ...rows);
  rows[0]?.focus();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return cb.cancel();
  const n = Number(e.key);
  const c = candidates.find((x) => x.number === n);
  if (c) cb.choose(c.deviceId);
});
