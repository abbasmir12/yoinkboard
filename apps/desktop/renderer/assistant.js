// Assistant popup: speaks, listens (local energy VAD), shows decisions and streamed answers.
// Audio is captured only while listening, sent to the main process for LOCAL transcription, never stored.
const cb = window.crossboard;
const A = cb.assistant;
const $ = (id) => document.getElementById(id);
const ic = (n, s = 16) => window.icon(n, s);
const card = $('card');

let voice = true;
let state = 'idle';
let aiBody = null; // element receiving streamed text
let aiText = '';
let rec = null; // active recorder

const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${Math.round(n / 1024)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`);
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Tiny, safe Markdown: escape first, then code blocks, inline code, bold, bullets, paragraphs. */
function md(src) {
  const blocks = [];
  let s = escapeHtml(src).replace(/```[\w-]*\n?([\s\S]*?)(```|$)/g, (_, code) => {
    blocks.push(`<pre><code>${code.replace(/\n$/, '')}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/^#{1,4}\s+(.+)$/gm, '<b>$1</b>');
  const out = [];
  for (const para of s.split(/\n{2,}/)) {
    const lines = para.split('\n');
    if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l) || !l.trim())) {
      out.push('<ul>' + lines.filter((l) => l.trim()).map((l) => `<li>${l.replace(/^\s*([-*•]|\d+\.)\s+/, '')}</li>`).join('') + '</ul>');
    } else out.push(`<p>${lines.join('<br>')}</p>`);
  }
  return out.join('').replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[Number(i)]);
}

function setMuteIcon() {
  $('mute').replaceChildren(ic(voice ? 'volume' : 'volumeOff'));
  $('mute').title = voice ? 'Voice on' : 'Voice off';
}

// ---- layout -------------------------------------------------------------------------------
new ResizeObserver(() => A.resize(card.getBoundingClientRect().height + 20)).observe(card);
card.addEventListener('mouseenter', () => A.hover(true));
card.addEventListener('mouseleave', () => A.hover(false));

// Waveform: 28 bars fed by a rolling level history.
const BARS = 28;
const wave = $('wave');
for (let i = 0; i < BARS; i++) wave.append(document.createElement('i'));
const levels = new Array(BARS).fill(0);
function pushLevel(l) {
  levels.shift();
  levels.push(l);
  const bars = wave.children;
  for (let i = 0; i < BARS; i++) bars[i].style.height = `${3 + Math.round(levels[i] * 31)}px`;
  wave.classList.toggle('voice', l > 0.08);
}

// ---- speech out -----------------------------------------------------------------------------
let voicePick = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
  return vs.find((v) => /natural|neural/i.test(v.name) && /aria|jenny|ava|emma|guy|andrew/i.test(v.name)) || vs.find((v) => /aria|jenny|zira|hazel|susan/i.test(v.name)) || vs[0] || null;
}
speechSynthesis.onvoiceschanged = () => (voicePick = pickVoice());

function say(text, force = false) {
  return new Promise((resolve) => {
    if ((!voice && !force) || !text) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    voicePick ??= pickVoice();
    if (voicePick) u.voice = voicePick;
    u.rate = 1.04;
    $('speaking').classList.add('on');
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      $('speaking').classList.remove('on');
      resolve();
    };
    u.onend = done;
    u.onerror = done;
    setTimeout(done, Math.max(4000, text.length * 90)); // never hang the flow on a stuck voice
    speechSynthesis.speak(u);
  });
}

// ---- speech in: energy VAD ------------------------------------------------------------------
/**
 * Records until 1.2 s of silence after speech, 15 s max, or `noSpeechMs` without any speech.
 * Resolves with Float32Array (16 kHz mono) or null when nobody spoke.
 */
async function listen({ noSpeechMs = 8000, onLevel = () => {}, onTick = () => {} } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  const ctx = new AudioContext({ sampleRate: 16000 });
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(1024, 1, 1);
  const chunks = [];
  const pre = [];
  let floor = 0;
  let calib = 0;
  let speaking = false;
  let lastVoice = 0;
  const t0 = performance.now();
  let stopped = false;

  return new Promise((resolve) => {
    const finish = (result) => {
      if (stopped) return;
      stopped = true;
      proc.disconnect();
      src.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      rec = null;
      onLevel(0);
      resolve(result);
    };
    rec = { stop: () => finish(chunks.length ? concat(chunks) : null) };

    proc.onaudioprocess = (ev) => {
      const x = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
      const rms = Math.sqrt(sum / x.length);
      const now = performance.now() - t0;
      onLevel(Math.min(1, rms * 14));
      if (calib < 5) {
        floor = (floor * calib + rms) / (calib + 1);
        calib++;
      }
      const threshold = Math.max(0.012, floor * 3);
      const copy = new Float32Array(x);
      if (!speaking) {
        pre.push(copy);
        if (pre.length > 5) pre.shift(); // ~320 ms pre-roll
        onTick(1 - Math.min(1, now / noSpeechMs), Math.ceil((noSpeechMs - now) / 1000), false);
        if (rms > threshold && calib >= 5) {
          speaking = true;
          lastVoice = now;
          chunks.push(...pre);
        } else if (now > noSpeechMs) finish(null);
        return;
      }
      chunks.push(copy);
      if (rms > threshold) lastVoice = now;
      onTick(1 - Math.min(1, (now - lastVoice) / 1200), null, true);
      if (now - lastVoice > 1200 || now > 15000) finish(concat(chunks));
    };
    src.connect(proc);
    proc.connect(ctx.destination);
  });
}

function concat(chunks) {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

async function runListening() {
  if (rec) return;
  show('ask', false);
  show('listen', true);
  levels.fill(0);
  try {
    const pcm = await listen({
      onLevel: pushLevel,
      onTick: (p, secs, hearing) => {
        $('progress').style.transform = `scaleX(${p.toFixed(3)})`;
        $('count').textContent = hearing ? 'hearing you' : `${secs}s`;
      },
    });
    show('listen', false);
    if (state === 'opened' || state === 'closed') return; // the user already clicked Open / closed it
    if (!pcm) {
      show('ask', true);
      $('question').textContent = isLink ? 'No problem. Tap Open or Speak when you want.' : 'No problem. Tap Analyze or Speak when you want.';
      await A.noSpeech();
      return;
    }
    status('Transcribing');
    await A.audio(pcm);
  } catch (e) {
    show('listen', false);
    show('ask', true);
    error(`Microphone unavailable. Check Settings → Privacy & security → Microphone. (${String(e?.message ?? e).slice(0, 60)})`);
    await A.noSpeech();
  }
}

async function chatMic() {
  const btn = $('mic2');
  if (rec) return rec.stop();
  btn.classList.add('rec');
  try {
    const pcm = await listen({ noSpeechMs: 6000 });
    btn.classList.remove('rec');
    if (pcm) {
      status('Transcribing');
      await A.audio(pcm);
    }
  } catch {
    btn.classList.remove('rec');
  }
}

// ---- rendering --------------------------------------------------------------------------------
function status(text) {
  show('think', !!text);
  if (text) $('thinkText').textContent = text;
}
function error(text) {
  $('errorText').textContent = text;
  show('error', true);
}

function open(p) {
  voice = p.voice;
  state = 'prompting';
  aiBody = null;
  card.classList.remove('out', 'compact');
  card.style.animation = 'none';
  void card.offsetWidth;
  card.style.animation = '';
  card.style.setProperty('--c', p.device.colour);
  $('tag').textContent = p.device.number;
  $('tag').style.setProperty('--c', p.device.colour);
  $('kindIcon').replaceChildren(ic(p.item.kind === 'image' ? 'image' : 'text', 15));
  $('title').textContent = p.item.kind === 'image' ? 'Screenshot' : 'Copied text';
  $('sub').textContent = `${p.device.name} · ${fmtBytes(p.item.size)}`;
  setMuteIcon();
  const pv = $('preview');
  pv.replaceChildren();
  if (p.item.kind === 'image' && p.item.preview) {
    const img = document.createElement('img');
    img.src = p.item.preview;
    img.alt = 'Screenshot preview';
    pv.append(img);
  } else if (p.item.preview) {
    const d = document.createElement('div');
    d.className = 'txt';
    d.textContent = p.item.preview;
    pv.append(d);
  }
  $('chat').replaceChildren();
  for (const id of ['chat', 'inputRow', 'you', 'think', 'blocked', 'error', 'incoming', 'listen', 'opened']) show(id, false);
  itemCount = 1;
  $('input').placeholder = 'Ask a follow-up…';
  show('ask', true);
  show('actions', true);
  show('foot', true);
  isLink = !!p.link;
  if (p.link) return openLinkMode(p);
  show('openLink', false);
  show('analyze', true);
  show('micLabel', true);
  $('analyze').className = 'btn-primary grow';
  $('analyzeLabel').textContent = 'Analyze';
  $('listenHint').innerHTML = 'Try <b>“yes, summarize it”</b>, <b>“what does this error mean?”</b> or <b>“not now”</b>';
  $('footText').textContent = 'Nothing leaves this laptop unless you say so';
  $('question').textContent = p.aiReady ? p.question : 'AI is off. Choose a provider in Settings. The item is ready on Ctrl+Alt+V.';
  $('analyze').disabled = !p.aiReady;
  if (voice && p.aiReady) {
    say(p.question).then(() => {
      if (state === 'prompting') A.spoken();
    });
  }
}

// ---- link mode (spec link-actions): open needs no AI; summarise needs web search ---------------
let isLink = false;

function openLinkMode(p) {
  const l = p.link;
  const yt = l.kind === 'youtube';
  $('kindIcon').replaceChildren(ic(yt ? 'play' : 'link', 15));
  $('title').textContent = yt ? (l.shorts ? 'YouTube Short' : 'YouTube video') : 'Link';
  $('sub').textContent = `${p.device.name} · ${l.host}`;
  const box = document.createElement('div');
  box.className = `as-link${yt ? ' yt' : ''}`;
  const badge = document.createElement('div');
  badge.className = 'badge';
  badge.append(ic(yt ? 'play' : 'link', 22));
  const body = document.createElement('div');
  body.style.minWidth = '0';
  const host = document.createElement('div');
  host.className = 'host';
  host.textContent = yt ? 'youtube.com' : l.host;
  if (l.start) {
    const t = document.createElement('span');
    t.className = 'chip-time';
    t.textContent = `from ${l.start}`;
    host.append(t);
  }
  const url = document.createElement('div');
  url.className = 'url';
  url.textContent = l.url;
  url.title = l.url;
  body.append(host, url);
  box.append(badge, body);
  if (l.lookalike) {
    const w = document.createElement('div');
    w.className = 'warn';
    w.append(ic('alert', 14), document.createTextNode('This address uses look-alike letters. Check it before opening.'));
    box.append(w);
  }
  $('preview').replaceChildren(box);

  show('openLink', true);
  show('analyze', l.canSummarise);
  $('analyze').disabled = !l.canSummarise;
  // Four buttons don't fit at full width: shorter labels when Summarise is offered.
  $('openLabel').textContent = l.canSummarise ? 'Open' : 'Open in browser';
  show('micLabel', !l.canSummarise);
  $('analyze').className = l.canSummarise ? 'btn-secondary' : 'btn-primary grow';
  $('analyzeLabel').textContent = 'Summarise';
  $('listenHint').innerHTML = l.canSummarise
    ? 'Try <b>“yes, open it”</b>, <b>“what is this about?”</b> or <b>“not now”</b>'
    : 'Try <b>“yes, open it”</b> or <b>“not now”</b>';
  $('footText').textContent = 'Nothing opens until you say so';
  $('question').textContent = p.question;
  if (voice) {
    say(p.question).then(() => {
      if (state === 'prompting') A.spoken();
    });
  }
}

function startAnswer() {
  show('actions', false);
  show('ask', false);
  show('you', false);
  status('');
  card.classList.add('compact');
  show('chat', true);
  show('inputRow', true);
  show('foot', false);
  aiText = '';
  const msg = document.createElement('div');
  msg.className = 'msg-ai';
  const who = document.createElement('div');
  who.className = 'who';
  who.append(ic('sparkle', 13), 'Yoinkboard');
  aiBody = document.createElement('div');
  aiBody.className = 'body streaming';
  const sk = document.createElement('div');
  sk.className = 'skeleton';
  sk.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
  aiBody.append(sk);
  msg.append(who, aiBody);
  $('chat').append(msg);
}

function toolButton(iconName, label, onClick) {
  const b = document.createElement('button');
  const set = (n, l) => b.replaceChildren(ic(n, 14), l);
  set(iconName, label);
  b.onclick = () => onClick(set);
  return b;
}

function endAnswer() {
  if (!aiBody) return;
  aiBody.classList.remove('streaming');
  const text = aiText;
  const tools = document.createElement('div');
  tools.className = 'msg-tools';
  tools.append(
    toolButton('copy', 'Copy', async (set) => {
      await navigator.clipboard.writeText(text); // only on click (ai-pipeline steering)
      set('check', 'Copied');
      setTimeout(() => set('copy', 'Copy'), 1500);
    }),
    toolButton('volume', 'Read aloud', () => say(text.replace(/[`*#>]/g, '').slice(0, 1200), true)),
  );
  aiBody.parentElement.append(tools);
  aiBody = null;
}

function addUser(text) {
  const d = document.createElement('div');
  d.className = 'msg-user';
  d.textContent = text;
  $('chat').append(d);
  $('chat').scrollTop = $('chat').scrollHeight;
}

cb.on('assistant', async (m) => {
  switch (m.type) {
    case 'open':
      open(m);
      break;
    case 'state':
      state = m.state;
      if (m.state === 'listening' && !rec) void runListening();
      if (m.state === 'deciding') status('Understanding');
      if (m.state === 'gating') status('Checking for private info');
      break;
    case 'transcript':
      status('');
      if (m.text && state !== 'chatting' && state !== 'answering') {
        $('you').textContent = m.text;
        show('you', true);
      }
      break;
    case 'decision':
      status(m.decision === 'analyze' ? (isLink ? 'Looking it up' : 'Analyzing') : m.decision === 'open' ? 'Opening' : '');
      break;
    case 'say':
      await say(m.text);
      break;
    case 'reask':
      show('ask', true);
      $('question').textContent = m.question;
      await say(m.question);
      if (state === 'prompting') A.spoken();
      break;
    case 'hint':
      show('ask', true);
      $('question').textContent = m.text;
      break;
    case 'blocked':
      status('');
      $('blockedText').textContent = m.reason;
      show('blocked', true);
      show('actions', false);
      break;
    case 'opened':
      state = 'opened';
      status('');
      speechSynthesis.cancel();
      rec?.stop();
      show('error', false);
      show('listen', false);
      show('ask', false);
      show('actions', false);
      $('openedText').textContent = m.kind === 'youtube' ? 'Playing in your browser' : 'Opened in your browser';
      show('opened', true);
      break;
    case 'answerStart':
      if (!aiBody) startAnswer();
      break;
    case 'delta':
      if (!aiBody) startAnswer();
      aiText += m.text;
      aiBody.innerHTML = md(aiText);
      $('chat').scrollTop = $('chat').scrollHeight;
      break;
    case 'answerEnd':
      endAnswer();
      break;
    case 'userMessage':
      addUser(m.text);
      break;
    case 'error':
      status('');
      error(m.text);
      break;
    case 'incoming':
      showIncoming(m);
      break;
    case 'incomingBlocked':
      $('incNoteText').textContent = m.reason;
      show('incActions', false);
      show('incNote', true);
      setTimeout(hideIncoming, 3200);
      break;
    case 'incomingClear':
      hideIncoming();
      break;
    case 'attached':
      hideIncoming();
      addAttachment(m);
      break;
    case 'close':
      speechSynthesis.cancel();
      rec?.stop();
      card.classList.add('out');
      state = 'closed';
      break;
  }
});


// ---- incoming tray ------------------------------------------------------------------------
let itemCount = 1;
let incTimer = null;

function thumbInto(box, kind, preview) {
  box.replaceChildren();
  if (kind === 'image' && preview) {
    const img = document.createElement('img');
    img.src = preview;
    img.alt = '';
    box.append(img);
  } else if (preview) {
    const d = document.createElement('div');
    d.className = 'txt';
    d.textContent = preview;
    box.append(d);
  } else box.append(ic(kind === 'image' ? 'image' : 'text', 18));
}

function showIncoming(m) {
  const box = $('incoming');
  box.classList.remove('leaving');
  box.style.setProperty('--ic', m.device.colour);
  $('incTag').textContent = m.device.number;
  $('incTag').style.setProperty('--c', m.device.colour);
  $('incTitle').textContent = m.item.kind === 'image' ? 'New screenshot' : 'New copied text';
  $('incSub').textContent = `${m.device.name} · ${fmtBytes(m.item.size)} · Ctrl+Alt+V pastes it`;
  thumbInto($('incThumb'), m.item.kind, m.item.preview);
  $('incAttach').replaceChildren(ic('plus', 14), m.count >= 1 ? 'Add to chat' : 'Add');
  show('incActions', true);
  show('incNote', false);
  // restart the auto-dismiss line
  const bar = $('incTimer').firstElementChild;
  bar.style.animation = 'none';
  void bar.offsetWidth;
  bar.style.animation = '';
  show('incoming', true);
  clearTimeout(incTimer);
  incTimer = setTimeout(() => {
    if (!box.matches(':hover')) A.incoming('dismiss');
  }, 12000);
}

function hideIncoming() {
  clearTimeout(incTimer);
  const box = $('incoming');
  if (box.classList.contains('hidden')) return;
  box.classList.add('leaving');
  setTimeout(() => {
    show('incoming', false);
    box.classList.remove('leaving');
  }, 220);
}

function addAttachment(m) {
  itemCount = m.index;
  const wrap = document.createElement('div');
  wrap.className = 'msg-attach';
  const frame = document.createElement('div');
  frame.className = 'frame';
  thumbInto(frame, m.kind, m.preview);
  const cap = document.createElement('div');
  cap.className = 'cap';
  cap.append(ic('check', 12), `Added as item ${m.index}`);
  wrap.append(frame, cap);
  $('chat').append(wrap);
  $('chat').scrollTop = $('chat').scrollHeight;
  const input = $('input');
  input.placeholder = itemCount === 2 ? 'Ask about both, e.g. “compare them”' : `Ask about all ${itemCount} items…`;
  const row = $('inputRow');
  row.classList.remove('nudge');
  void row.offsetWidth;
  row.classList.add('nudge');
  input.focus();
}

$('incAttach').onclick = () => A.incoming('attach');
$('incNew').onclick = () => {
  hideIncoming();
  A.incoming('new');
};
$('incDismiss').onclick = () => A.incoming('dismiss');
// ---- controls -----------------------------------------------------------------------------
$('analyze').onclick = () => {
  speechSynthesis.cancel();
  rec?.stop();
  status('Checking for private info');
  A.analyze();
};
$('later').onclick = () => A.dismiss();
$('openLink').onclick = () => {
  speechSynthesis.cancel();
  A.open();
};
$('close').onclick = () => A.dismiss();
$('mic').onclick = () => {
  speechSynthesis.cancel();
  A.mic();
};
$('mic2').onclick = () => void chatMic();
$('mute').onclick = () => {
  voice = !voice;
  if (!voice) speechSynthesis.cancel();
  setMuteIcon();
  cb.setSetting('voice', voice);
};
$('inputRow').onsubmit = (e) => {
  e.preventDefault();
  const t = $('input').value.trim();
  if (!t || state !== 'chatting') return;
  $('input').value = '';
  A.followUp(t);
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') A.dismiss();
});
setMuteIcon();
