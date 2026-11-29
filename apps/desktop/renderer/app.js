// Main window. Receives metadata-only state from the main process; never sees item content.
const cb = window.crossboard;
const $ = (id) => document.getElementById(id);
let state = null;
let justPaired = null;
let lastSeen = new Map();

const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${Math.round(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
const ago = (t) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 5 ? 'just now' : s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    // CSP (style-src 'self') blocks style attributes, but CSSOM property writes are allowed.
    else if (k === 'style') for (const decl of String(v).split(';')) {
      const i = decl.indexOf(':');
      if (i > 0) e.style.setProperty(decl.slice(0, i).trim(), decl.slice(i + 1).trim());
    }
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};

function setTab(name) {
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('active', b.dataset.tab === name);
  for (const s of document.querySelectorAll('main section')) s.classList.toggle('hidden', s.id !== `tab-${name}`);
  if (name === 'pair' && (!state?.pairing || state.pairing.expiresAt < Date.now()) && !justPaired) cb.newPairing();
}
for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => setTab(b.dataset.tab));

function renderHeader() {
  $('hub-name').textContent = state.hubName;
  const n = state.devices.filter((d) => d.connected).length;
  $('hub-sub').replaceChildren(
    el('span', { class: 'status-dot' }),
    `${n} of ${state.devices.length} phone${state.devices.length === 1 ? '' : 's'} connected · ${state.address ?? 'no network'}:${state.port}${state.pushMode ? ' · push mode' : ''}`,
  );
  const banners = [];
  if (state.hotkeyFailures.length) banners.push(el('div', { class: 'banner' }, `Another app already uses ${state.hotkeyFailures.join(', ')}. Those hotkeys won't work until it releases them.`));
  if (state.pasteHelper === 'unavailable') banners.push(el('div', { class: 'banner' }, 'Automatic paste is unavailable. Crossboard will copy and you press Ctrl+V.'));
  $('banners').replaceChildren(...banners);
}

function renderDevices() {
  const list = $('devices');
  if (!state.devices.length) {
    list.replaceChildren(
      el('div', { class: 'empty' }, el('p', {}, 'No phones paired yet.'), el('button', { class: 'primary', onclick: () => setTab('pair') }, 'Pair your first phone')),
    );
    return;
  }
  list.replaceChildren(
    ...state.devices.map((d) => {
      const latestKey = d.latest ? `${d.latest.receivedAt}` : '';
      const fresh = lastSeen.has(d.deviceId) && lastSeen.get(d.deviceId) !== latestKey;
      lastSeen.set(d.deviceId, latestKey);
      return el(
        'div',
        { class: `device${fresh ? ' flash' : ''}`, style: `--c:${d.colour}` },
        el('div', { class: 'badge' }, d.number),
        el(
          'div',
          {},
          el('div', { class: 'name' }, d.name),
          el(
            'div',
            { class: 'meta' },
            el('span', { class: d.connected ? 'on' : '' }, d.connected ? '● connected' : '○ offline'),
            d.latest ? ` · ${d.latest.kind} · ${fmtBytes(d.latest.size)} · ${ago(d.latest.receivedAt)}` : ' · nothing sent yet',
          ),
        ),
        el(
          'div',
          { class: 'side' },
          el('div', { class: 'hint' }, el('kbd', {}, 'Ctrl'), ' ', el('kbd', {}, 'Alt'), ' ', el('kbd', {}, d.number)),
          el('button', { class: 'link', onclick: () => confirm(`Unpair ${d.name}? It will lose number ${d.number}.`) && cb.unpair(d.deviceId) }, 'Unpair'),
        ),
      );
    }),
  );
}

let tick = null;
function renderPair() {
  const box = $('pair');
  if (justPaired) {
    const d = state.devices.find((x) => x.deviceId === justPaired);
    if (d) {
      box.replaceChildren(
        el('div', { class: 'success', style: `--c:${d.colour}` }, el('div', { class: 'badge' }, d.number), el('h2', {}, `${d.name} is paired`), el('p', { class: 'addr' }, `It is phone ${d.number}. Paste from it any time with Ctrl+Alt+${d.number}.`)),
        el('button', { class: 'secondary', onclick: () => ((justPaired = null), cb.newPairing()) }, 'Pair another phone'),
      );
      return;
    }
  }
  const p = state.pairing;
  if (!p) {
    box.replaceChildren(el('p', { class: 'addr' }, 'Preparing a pairing code…'));
    return;
  }
  const img = el('img', { src: p.qr, alt: 'Pairing QR code' });
  const wrap = el('div', { class: 'qr-wrap' }, img);
  const count = el('div', { class: 'countdown' });
  const bar = el('i');
  box.replaceChildren(
    wrap,
    count,
    el('div', { class: 'bar' }, bar),
    el('div', { class: 'addr' }, 'Open Crossboard on your Android phone and tap Scan QR.', el('br'), `Both devices must be on the same Wi-Fi · ${p.address}`),
  );
  const update = () => {
    const left = Math.max(0, Math.round((p.expiresAt - Date.now()) / 1000));
    bar.style.width = `${(left / 120) * 100}%`;
    if (left > 0) {
      count.replaceChildren('Code expires in ', el('b', {}, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`));
    } else {
      // Req 2.2: never auto-refresh; a fresh code only on request.
      clearInterval(tick);
      wrap.classList.add('expired');
      wrap.append(el('div', { class: 'over' }, el('button', { class: 'primary', onclick: () => cb.newPairing() }, 'Show new code')));
      count.replaceChildren('This code expired.');
    }
  };
  clearInterval(tick);
  update();
  tick = setInterval(update, 1000);
}

let pairingKey = null;
function render() {
  if (!state) return;
  renderHeader();
  renderDevices();
  const key = `${state.pairing?.expiresAt ?? ''}|${justPaired ?? ''}`;
  if (key !== pairingKey) {
    pairingKey = key;
    renderPair();
  }
  $('push').classList.toggle('on', state.pushMode);
  $('assistant').classList.toggle('on', state.assistant);
  $('voice').classList.toggle('on', state.voice);
  if (!state.aiReady) $('aiDesc').textContent = 'AI is off: add CROSSBOARD_AI_API_KEY to .env and restart.';
  $('helper').textContent = { ready: 'Ready: pastes into the app you are typing in.', starting: 'Starting…', unavailable: 'Unavailable on this system. Crossboard copies; you press Ctrl+V.' }[state.pasteHelper];
}

$('push').addEventListener('click', () => cb.setPushMode(!state.pushMode));
$('assistant').addEventListener('click', () => cb.setSetting('assistant', !state.assistant));
$('voice').addEventListener('click', () => cb.setSetting('voice', !state.voice));
cb.on('state', (s) => ((state = s), render()));
cb.on('tab', (t) => setTab(t));
cb.on('paired', ({ deviceId }) => {
  justPaired = deviceId;
  setTab('pair');
  render();
});
cb.on('pairing-error', (msg) => $('pair').replaceChildren(el('div', { class: 'banner' }, msg)));
cb.getState().then((s) => ((state = s), render()));
