// Assistant popup: speaks, listens (local energy VAD), shows decisions and streamed answers.
// Audio is captured only while listening, sent to the main process for LOCAL transcription, never stored.
const cb = window.crossboard;
const A = cb.assistant;
const $ = (id) => document.getElementById(id);
const card = $('card');

let voice = true;
let state = 'idle';
let current = null; // { device, item, question }
let aiMsg = null; // element receiving streamed text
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
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  const out = [];
  for (const para of s.split(/\n{2,}/)) {
    const lines = para.split('\n');
    if (lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l) || !l.trim())) {
      out.push('<ul>' + lines.filter((l) => l.trim()).map((l) => `<li>${l.replace(/^\s*([-*•]|\d+\.)\s+/, '')}</li>`).join('') + '</ul>');
    } else out.push(`<p>${lines.join('<br>')}</p>`);
  }
  return out.join('').replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[Number(i)]);
}

// ---- layout -------------------------------------------------------------------------------
new ResizeObserver(() => A.resize(card.getBoundingClientRect().height + 16)).observe(card);
card.addEventListener('mouseenter', () => A.hover(true));
card.addEventListener('mouseleave', () => A.hover(false));

// ---- speech out -----------------------------------------------------------------------------
let voicePick = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
  return vs.find((v) => /natural|neural/i.test(v.name) && /aria|jenny|ava|emma|guy/i.test(v.name)) || vs.find((v) => /aria|jenny|zira|hazel|susan/i.test(v.name)) || vs[0] || null;
}
speechSynthesis.onvoiceschanged = () => (voicePick = pickVoice());

function say(text) {
  return new Promise((resolve) => {
    if (!voice || !text) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    voicePick ??= pickVoice();
    if (voicePick) u.voice = voicePick;
    u.rate = 1.05;
    u.pitch = 1.0;
    $('eq').classList.add('on');
    const done = () => {
      $('eq').classList.remove('on');
      resolve();
    };
    u.onend = done;
    u.onerror = done;
    setTimeout(done, 6000); // never hang the flow on a stuck voice
    speechSynthesis.speak(u);
  });
}

// ---- speech in: energy VAD ------------------------------------------------------------------
/**
 * Records until 1.2 s of silence after speech, 15 s max, or 8 s without any speech.
 * Resolves with Float32Array (16 kHz mono) or null when nobody spoke.
 */
async function listen({ noSpeechMs = 8000, onLevel = () => {}, onProgress = () => {} } = {}) {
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
      onLevel(Math.min(1, rms * 12));
      if (calib < 5) {
        floor = (floor * calib + rms) / (calib + 1);
        calib++;
      }
      const threshold = Math.max(0.012, floor * 3);
      const copy = new Float32Array(x);
      if (!speaking) {
        pre.push(copy);
        if (pre.length > 5) pre.shift(); // ~320 ms pre-roll
        onProgress(Math.min(1, now / noSpeechMs));
        if (rms > threshold && calib >= 5) {
          speaking = true;
          lastVoice = now;
          chunks.push(...pre);
        } else if (now > noSpeechMs) finish(null);
        return;
      }
      chunks.push(copy);
      if (rms > threshold) lastVoice = now;
      onProgress(Math.min(1, (now - lastVoice) / 1200));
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

const RING = 182.2;
async function runListening() {
  if (rec) return;
  show('ask', false);
  show('listen', true);
  $('listenTitle').textContent = 'Listening…';
  try {
    const pcm = await listen({
      onLevel: (l) => $('orb').style.setProperty('--lvl', l.toFixed(3)),
      onProgress: (p) => ($('ring').style.strokeDashoffset = String(RING * p)),
    });
    show('listen', false);
    if (!pcm) {
      show('ask', true);
      $('question').textContent = 'No worries. Tap Analyze or Speak when you want.';
      await A.noSpeech();
      return;
    }
    thinking('Transcribing…');
    await A.audio(pcm);
  } catch (e) {
    show('listen', false);
    show('ask', true);
    error(`Microphone unavailable: ${String(e?.message ?? e).slice(0, 80)}. Check Windows Settings → Privacy → Microphone.`);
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
      thinking('Transcribing…');
      await A.audio(pcm);
    }
  } catch {
    btn.classList.remove('rec');
  }
}

// ---- rendering --------------------------------------------------------------------------------
function thinking(text) {
  show('think', !!text);
  if (text) $('thinkText').textContent = text;
}
function error(text) {
  $('error').textContent = text;
  show('error', true);
}

function open(p) {
  current = p;
  voice = p.voice;
  state = 'prompting';
  aiMsg = null;
  card.classList.remove('out', 'compact');
  card.style.setProperty('--c', p.device.colour);
  $('badge').textContent = p.device.number;
  $('title').textContent = p.item.kind === 'image' ? 'New screenshot' : 'New copied text';
  $('sub').textContent = `${p.device.name} · ${fmtBytes(p.item.size)} · ${p.item.source === 'auto' ? 'copied' : p.item.source}`;
  $('mute').textContent = voice ? '🔊' : '🔇';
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
  for (const id of ['chat', 'inputRow', 'you', 'think', 'blocked', 'error', 'banner', 'listen']) show(id, false);
  show('ask', true);
  show('actions', true);
  show('foot', true);
  $('question').textContent = p.aiReady ? p.question : 'AI is off (no API key). The item is ready on Ctrl+Alt+V.';
  $('analyze').disabled = !p.aiReady;
  if (voice && p.aiReady) {
    say(p.question).then(() => {
      if (state === 'prompting') A.spoken();
    });
  }
}

function startAnswer() {
  show('actions', false);
  show('ask', false);
  show('you', false);
  thinking('');
  card.classList.add('compact');
  show('chat', true);
  show('inputRow', true);
  show('foot', false);
  aiText = '';
  aiMsg = document.createElement('div');
  aiMsg.className = 'msg-ai streaming';
  aiMsg.innerHTML = '<p>…</p>';
  $('chat').append(aiMsg);
}

function endAnswer() {
  if (!aiMsg) return;
  aiMsg.classList.remove('streaming');
  const tools = document.createElement('div');
  tools.className = 'msg-tools';
  const copy = document.createElement('button');
  copy.textContent = '📋 Copy';
  const text = aiText;
  copy.onclick = async () => {
    await navigator.clipboard.writeText(text); // only on click (ai-pipeline steering)
    copy.textContent = '✓ Copied';
    setTimeout(() => (copy.textContent = '📋 Copy'), 1500);
  };
  const speak = document.createElement('button');
  speak.textContent = '🔊 Read aloud';
  speak.onclick = () => {
    const v = voice;
    voice = true;
    say(text.replace(/[`*#>]/g, '').slice(0, 1200));
    voice = v;
  };
  tools.append(copy, speak);
  aiMsg.append(tools);
  aiMsg = null;
  $('input').focus();
}

function addUser(text) {
  const d = document.createElement('div');
  d.className = 'msg-user';
  d.textContent = text;
  $('chat').append(d);
}

cb.on('assistant', async (m) => {
  switch (m.type) {
    case 'open':
      open(m);
      break;
    case 'state':
      state = m.state;
      if (m.state === 'listening' && !rec) void runListening();
      if (m.state === 'deciding') thinking('Understanding…');
      if (m.state === 'gating') thinking('Checking for private info…');
      break;
    case 'transcript':
      thinking('');
      if (m.text && state !== 'chatting' && state !== 'answering') {
        $('you').textContent = `“${m.text}”`;
        show('you', true);
      }
      break;
    case 'decision':
      thinking('');
      if (m.decision === 'analyze') thinking('Analyzing…');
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
      thinking('');
      $('blocked').textContent = m.reason;
      show('blocked', true);
      show('actions', false);
      break;
    case 'answerStart':
      if (aiMsg) break;
      startAnswer();
      break;
    case 'delta':
      if (!aiMsg) startAnswer();
      aiText += m.text;
      aiMsg.innerHTML = md(aiText);
      $('chat').scrollTop = $('chat').scrollHeight;
      break;
    case 'answerEnd':
      endAnswer();
      break;
    case 'userMessage':
      addUser(m.text);
      break;
    case 'error':
      thinking('');
      error(m.text);
      break;
    case 'banner':
      $('banner').textContent = `${m.text} · press Ctrl+Alt+V to paste it`;
      show('banner', true);
      break;
    case 'close':
      speechSynthesis.cancel();
      rec?.stop();
      card.classList.add('out');
      state = 'closed';
      break;
  }
});

// ---- controls -----------------------------------------------------------------------------
$('analyze').onclick = () => {
  speechSynthesis.cancel();
  rec?.stop();
  thinking('Checking for private info…');
  A.analyze();
};
$('later').onclick = () => A.dismiss();
$('close').onclick = () => A.dismiss();
$('mic').onclick = () => {
  speechSynthesis.cancel();
  A.mic();
};
$('mic2').onclick = () => void chatMic();
$('mute').onclick = () => {
  voice = !voice;
  if (!voice) speechSynthesis.cancel();
  $('mute').textContent = voice ? '🔊' : '🔇';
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
