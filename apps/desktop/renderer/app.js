// Main window. Receives metadata-only state from the main process; never sees item content.
const cb = window.crossboard;
const $ = (id) => document.getElementById(id);
let state = null;
let justPaired = null;
const lastSeen = new Map();

const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${Math.round(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
const ago = (t) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 5 ? 'just now' : s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`;
};

/** el('div', {class, onclick, css: {'--c': '#fff'}}, ...children). Styles go through CSSOM (CSP-safe). */
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'css') for (const [p, val] of Object.entries(v)) e.style.setProperty(p, val);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
const ic = (name, size = 14) => window.icon(name, size);
const keys = (...ks) => el('span', { class: 'keys' }, ...ks.map((k) => el('kbd', {}, k)));

function setTab(name) {
  for (const b of document.querySelectorAll('nav.tabs button')) b.classList.toggle('active', b.dataset.tab === name);
  for (const s of document.querySelectorAll('main section')) s.classList.toggle('hidden', s.id !== `tab-${name}`);
  if (name === 'pair' && (!state?.pairing || state.pairing.expiresAt < Date.now()) && !justPaired) requestPairing();
  if (name === 'pair') {
    pairingKey = null; // re-render the pair screen when it is shown again
    render();
  }
}
for (const b of document.querySelectorAll('nav.tabs button')) b.addEventListener('click', () => setTab(b.dataset.tab));

function renderHeader() {
  $('hub-name').textContent = state.hubName;
  $('hub-sub').textContent = `${state.address ?? 'no network'}:${state.port}${state.pushMode ? ' · push mode' : ''}`;
  const n = state.devices.filter((d) => d.connected).length;
  const s = $('status');
  s.classList.toggle('on', n > 0);
  s.replaceChildren(ic(n > 0 ? 'wifi' : 'wifiOff'), el('span', {}, n > 0 ? `${n} online` : state.devices.length ? 'Phones offline' : 'No phones'));
  const banners = [];
  if (state.hotkeyFailures.length) banners.push(el('div', { class: 'banner' }, ic('alert', 15), el('div', {}, `Another app is using ${state.hotkeyFailures.join(', ')}. Those shortcuts won't work until it releases them.`)));
  if (state.pasteHelper === 'unavailable') banners.push(el('div', { class: 'banner' }, ic('alert', 15), el('div', {}, 'Automatic paste is unavailable here. Yoinkboard copies, you press Ctrl+V.')));
  $('banners').replaceChildren(...banners);
}

function renderDevices() {
  const list = $('devices');
  if (!state.devices.length) {
    list.replaceChildren(
      el(
        'div',
        { class: 'empty' },
        el('div', { class: 'art' }, ic('phone', 28)),
        el('h3', {}, 'Pair your first phone'),
        el('p', {}, 'Scan a QR code with the Yoinkboard app. It takes ten seconds.'),
        el('button', { class: 'btn-primary', onclick: () => setTab('pair') }, ic('qr', 16), 'Show pairing code'),
      ),
    );
    return;
  }
  list.replaceChildren(
    ...state.devices.map((d) => {
      const latestKey = d.latest ? String(d.latest.receivedAt) : '';
      const fresh = lastSeen.has(d.deviceId) && lastSeen.get(d.deviceId) !== latestKey;
      lastSeen.set(d.deviceId, latestKey);
      const latest = d.latest
        ? el('span', {}, ic(d.latest.kind === 'image' ? 'image' : 'text', 13), `${fmtBytes(d.latest.size)} · ${ago(d.latest.receivedAt)}`)
        : el('span', {}, ic('clock', 13), 'Nothing yet');
      return el(
        'div',
        { class: `device${fresh ? ' fresh' : ''}`, css: { '--c': d.colour } },
        el('div', { class: 'tag' }, d.number),
        el(
          'div',
          {},
          el('div', { class: 'name', title: d.model ? d.name + ' · ' + d.model : d.name }, d.name),
          el('div', { class: 'meta' }, el('span', { class: d.connected ? 'online' : '' }, ic(d.connected ? 'wifi' : 'wifiOff', 13), d.connected ? 'Online' : 'Offline'), latest),
        ),
        el(
          'div',
          { class: 'side' },
          keys('Ctrl', 'Alt', String(d.number)),
          el('button', { class: 'btn-icon danger', title: 'Unpair', 'aria-label': `Unpair ${d.name}`, onclick: () => confirm(`Unpair ${d.name}? It will lose number ${d.number}.`) && cb.unpair(d.deviceId) }, ic('trash', 16)),
        ),
      );
    }),
  );
}

let tick = null;
function renderPair() {
  const box = $('pair');
  clearInterval(tick);
  if (justPaired) {
    const d = state.devices.find((x) => x.deviceId === justPaired);
    if (d) {
      box.replaceChildren(
        el(
          'div',
          { class: 'success', css: { '--c': d.colour } },
          el('div', { class: 'art' }, d.number),
          el('h2', {}, `${d.name} is paired`),
          el('p', {}, 'Paste from it any time with ', keys('Ctrl', 'Alt', String(d.number))),
          el('button', { class: 'btn-secondary', onclick: () => ((justPaired = null), cb.newPairing()) }, ic('plus', 15), 'Pair another phone'),
        ),
      );
      return;
    }
  }
  const p = state.pairing;
  if (!p) {
    box.replaceChildren(el('p', { class: 'addr' }, 'Preparing a pairing code…'));
    if (onPairTab()) requestPairing(); // the last code was used or none exists yet: never wait forever
    return;
  }
  const card = el('div', { class: 'qr-card' }, el('img', { src: p.qr, alt: 'Pairing QR code' }));
  const bar = el('i');
  const t = el('span', { class: 't' });
  box.replaceChildren(
    card,
    el('div', { class: 'timer' }, ic('clock', 14), el('div', { class: 'bar' }, bar), t),
    el(
      'div',
      { class: 'steps' },
      el('div', { class: 'st' }, el('span', { class: 'n' }, '1'), el('div', {}, 'Open Yoinkboard on your Android phone.')),
      el('div', { class: 'st' }, el('span', { class: 'n' }, '2'), el('div', {}, 'Tap ', el('b', {}, 'Scan QR'), ' and point it at this code.')),
      el('div', { class: 'st' }, el('span', { class: 'n' }, '3'), el('div', {}, 'Keep both on the same Wi-Fi.')),
    ),
    el('div', { class: 'addr' }, p.address),
  );
  const update = () => {
    const left = Math.max(0, Math.round((p.expiresAt - Date.now()) / 1000));
    bar.style.width = `${(left / 120) * 100}%`;
    t.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (left === 0) {
      clearInterval(tick); // never auto-refresh (desktop-hub Req 2.2)
      card.classList.add('expired');
      card.append(el('div', { class: 'over' }, el('button', { class: 'btn-primary', onclick: () => cb.newPairing() }, ic('refresh', 15), 'New code')));
    }
  };
  update();
  tick = setInterval(update, 1000);
}

let pairingKey = null;
let pairingAskedAt = 0;
/** Ask the main process for a fresh QR, at most every 3 s (it answers with a state broadcast). */
function requestPairing() {
  if (Date.now() - pairingAskedAt < 3000) return;
  pairingAskedAt = Date.now();
  cb.newPairing();
}
const onPairTab = () => !$('tab-pair').classList.contains('hidden');

function render() {
  if (!state) return;
  // The phone we just paired was unpaired again: drop the success screen so a new code can show.
  if (justPaired && !state.devices.some((d) => d.deviceId === justPaired)) justPaired = null;
  renderHeader();
  renderDevices();
  const key = `${state.pairing?.expiresAt ?? ''}|${justPaired ?? ''}|${state.devices.length}`;
  if (key !== pairingKey) {
    pairingKey = key;
    renderPair();
  }
  $('push').classList.toggle('on', state.pushMode);
  $('assistant').classList.toggle('on', state.assistant);
  $('voice').classList.toggle('on', state.voice);
  $('agents').classList.toggle('on', state.agents);
  $('agentsCfg').classList.toggle('hidden', !state.agents);
  $('aiDesc').textContent = state.aiReady ? 'Offer to analyze new items. Nothing is sent unless you say yes.' : 'Off: choose an AI provider below.';
  $('helper').textContent = { ready: 'Shortcuts paste straight into the app you are typing in.', starting: 'Starting…', unavailable: 'Unavailable here. Yoinkboard copies, you press Ctrl+V.' }[state.pasteHelper];
}

$('push').addEventListener('click', () => cb.setPushMode(!state.pushMode));
$('assistant').addEventListener('click', () => cb.setSetting('assistant', !state.assistant));
$('voice').addEventListener('click', () => cb.setSetting('voice', !state.voice));
$('agents').addEventListener('click', () => cb.setSetting('agents', !state.agents));

// ---- AI provider (ADR-016). The saved key never reaches this window; we only learn hasKey. -----
let aiInfo = null;
let aiTab = 'openrouter';

function aiActiveLine(v) {
  if (!v.enabled) return { text: 'AI is off until you save a working provider.', cls: '' };
  const where = v.local ? 'stays on this computer or network' : `goes to ${v.host}`;
  return { text: `In use: ${v.model}. An item you approve ${where}.`, cls: 'ok' };
}

function setAiStatus(text, cls = '') {
  const s = $('aiStatus');
  s.className = `ai-status ${cls}`;
  s.textContent = text;
}

function fillAi(tab) {
  aiTab = tab;
  const v = aiInfo.view;
  const p = aiInfo.presets[tab];
  for (const b of document.querySelectorAll('#aiProviders button')) b.classList.toggle('active', b.dataset.provider === tab);
  const saved = v.provider === tab;
  $('aiHint').textContent = p.hint;
  $('aiBase').value = saved ? v.baseUrl : p.baseUrl;
  $('aiModel').value = saved ? v.model : p.model;
  $('aiDecision').value = saved ? v.decisionModel : '';
  $('aiKey').value = '';
  $('aiKeyField').classList.toggle('hidden', tab === 'ollama');
  const keySaved = saved && v.hasKey;
  $('aiKeyState').textContent = keySaved ? 'saved' : p.needsKey ? 'required' : 'optional';
  $('aiKeyState').className = keySaved ? 'ok' : '';
  $('aiKey').placeholder = keySaved ? '•••••••• saved. Leave empty to keep it' : p.needsKey ? 'Paste your key' : 'Only if your server needs one';
  $('aiModelList').replaceChildren();
  const line = aiActiveLine(v);
  setAiStatus(line.text, line.cls);
}

const aiForm = () => {
  const f = { provider: aiTab, baseUrl: $('aiBase').value, model: $('aiModel').value, decisionModel: $('aiDecision').value };
  if ($('aiKey').value.trim()) f.key = $('aiKey').value.trim();
  return f;
};

async function loadAiSettings() {
  aiInfo = await cb.ai.get();
  fillAi(aiInfo.view.provider);
  if (!aiInfo.canStoreKey) setAiStatus('This system cannot encrypt keys, so keys cannot be saved here.', 'err');
}

for (const b of document.querySelectorAll('#aiProviders button')) b.addEventListener('click', () => fillAi(b.dataset.provider));

$('aiTest').addEventListener('click', async () => {
  setAiStatus('Testing…');
  const r = await cb.ai.test(aiForm());
  setAiStatus(r.ok ? `Works: ${r.model} answered in ${r.ms} ms.` : r.error, r.ok ? 'ok' : 'err');
});

$('aiSave').addEventListener('click', async () => {
  setAiStatus('Saving…');
  const r = await cb.ai.save(aiForm());
  if (!r.ok) return setAiStatus(r.error, 'err');
  aiInfo.view = r.view;
  fillAi(r.view.provider);
  setAiStatus(r.view.enabled ? 'Saved. The assistant uses it right away.' : 'Saved, but AI stays off: add the API key.', r.view.enabled ? 'ok' : 'err');
});

$('aiReset').addEventListener('click', async () => {
  if (!confirm('Forget the AI provider settings and the saved key? Yoinkboard falls back to .env if you have one.')) return;
  const r = await cb.ai.reset();
  aiInfo.view = r.view;
  fillAi(r.view.provider);
});

$('aiLoadModels').addEventListener('click', async () => {
  setAiStatus('Loading models…');
  const r = await cb.ai.models(aiForm());
  if (!r.ok) return setAiStatus(r.error, 'err');
  $('aiModelList').replaceChildren(...r.models.map((m) => el('option', { value: m })));
  setAiStatus(`${r.models.length} models found. Start typing in Model to pick one.`, 'ok');
  $('aiModel').focus();
});

void loadAiSettings();
$('copyCfg').addEventListener('click', () => cb.copyAgentConfig());
cb.on('state', (s) => ((state = s), render()));
cb.on('tab', (t) => setTab(t));
cb.on('paired', ({ deviceId }) => {
  justPaired = deviceId;
  setTab('pair');
  render();
});
cb.on('pairing-error', (msg) => $('pair').replaceChildren(el('div', { class: 'banner' }, ic('alert', 15), el('div', {}, msg))));
cb.getState().then((s) => ((state = s), render()));
