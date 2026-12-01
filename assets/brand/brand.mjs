// Crossboard brand mark, as vector geometry (traced from assets/brand/icon-source.png, 1254 px → 1024 grid).
// Run with Electron to (re)generate every icon:  cd apps/desktop && npx electron ../../assets/brand/brand.mjs
// Outputs SVG masters into assets/brand/ and PNG/ICO files into the apps.
import { app, BrowserWindow } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
export const ORANGE = '#FF6B2C';
export const INK = '#0B0B0F';

// ---- geometry (1024 grid) ---------------------------------------------------------------
const phone = { x: 296, y: 255, w: 329, h: 480, rx: 72, stroke: 36 }; // stroke centreline
const speaker = { x: 410, y: 294, w: 102, h: 35, rx: 17.5 };
const card = { x: 456, y: 369, w: 297, h: 272, rx: 46 };
const clip = { x: 560, y: 337, w: 97, h: 64, rx: 30 };
const lines = [
  { x: 510, y: 449, w: 190, h: 36, rx: 18 },
  { x: 510, y: 521, w: 190, h: 36, rx: 18 },
];
const GAP = 16; // background gap separating the card from the phone outline
// Optical centre of the symbol (for padding-safe, centred variants)
const cx = (phone.x - phone.stroke / 2 + card.x + card.w) / 2;
const cy = (clip.y + phone.y + phone.h + phone.stroke / 2 - clip.y) / 2 + (phone.y - phone.stroke / 2 - clip.y) / 2;

const rect = (r, extra = '') => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${r.rx}"${extra}/>`;
const grow = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d, rx: r.rx + d });

/** Symbol only, transparent background. `scale` shrinks around the centre (Android safe zone). */
function symbol(color, { scale = 1, id = 's', centreY = phone.y + phone.h / 2 } = {}) {
  const t = `translate(512 512) scale(${scale}) translate(${-cx} ${-centreY})`;
  return `
  <defs>
    <mask id="${id}-phone" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect width="1024" height="1024" fill="#fff"/>
      <g fill="#000">${rect(grow(card, GAP))}${rect(grow(clip, GAP))}</g>
    </mask>
    <mask id="${id}-card" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect width="1024" height="1024" fill="#fff"/>
      <g fill="#000">${lines.map((l) => rect(l)).join('')}</g>
    </mask>
  </defs>
  <g transform="${t}">
    <g mask="url(#${id}-phone)">
      ${rect(phone, ` fill="none" stroke="${color}" stroke-width="${phone.stroke}"`)}
      ${rect(speaker, ` fill="${color}"`)}
    </g>
    <g mask="url(#${id}-card)" fill="${color}">${rect(card)}${rect(clip)}</g>
  </g>`;
}

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${body}\n</svg>\n`;

export const SVGS = {
  /** Full app icon: rounded-square tile + symbol (like the source image). */
  icon: svg(`\n  <rect width="1024" height="1024" rx="232" fill="${INK}"/>${symbol(ORANGE, { scale: 1.04, id: 'i' })}`),
  /** Square, no rounding (Android legacy / stores apply their own mask). */
  square: svg(`\n  <rect width="1024" height="1024" fill="${INK}"/>${symbol(ORANGE, { scale: 1.04, id: 'q' })}`),
  /** Android adaptive foreground: symbol inside the 66 % safe zone, transparent. */
  foreground: svg(symbol(ORANGE, { scale: 1.0, id: 'f' })),
  /** Monochrome (Android 13 themed icons, Windows tray). */
  mono: svg(symbol('#FFFFFF', { scale: 1.0, id: 'm' })),
  /** Tight crop for in-app logos, splash and README. */
  mark: svg(symbol(ORANGE, { scale: 1.9, id: 'k' })),
  /** Transparent app icon: symbol only, about 7 % margin (bounding box is the phone outline, 516 units tall).
   *  Desktop window/taskbar/installer and the Kiro Power use this. */
  glyph: svg(symbol(ORANGE, { scale: 1.7, id: 'g' })),
};

// ---- rendering ---------------------------------------------------------------------------
async function renderPng(win, svgText, size, bg = null) {
  const url = `data:image/svg+xml;base64,${Buffer.from(svgText).toString('base64')}`;
  const dataUrl = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image(); img.src = ${JSON.stringify(url)}; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = ${size};
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    ${bg ? `g.fillStyle = ${JSON.stringify(bg)}; g.fillRect(0, 0, ${size}, ${size});` : ''}
    g.drawImage(img, 0, 0, ${size}, ${size});
    return c.toDataURL('image/png');
  })()`);
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

/** PNG-compressed ICO (Windows Vista+). */
function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt16LE(1, o + 4); // colour planes
    dir.writeUInt16LE(32, o + 6); // bits per pixel
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

function out(rel, data) {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  console.log(`wrote ${rel} (${data.length} B)`);
}

async function main() {
  await app.whenReady();
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,<html><body></body></html>');

  for (const [name, text] of Object.entries(SVGS)) out(`assets/brand/crossboard-${name}.svg`, Buffer.from(text));

  // Android / Expo (app.json references these paths)
  out('apps/phone/assets/images/icon.png', await renderPng(win, SVGS.square, 1024));
  out('apps/phone/assets/images/android-icon-foreground.png', await renderPng(win, SVGS.foreground, 1024));
  out('apps/phone/assets/images/android-icon-background.png', await renderPng(win, svg(`<rect width="1024" height="1024" fill="${INK}"/>`), 1024));
  out('apps/phone/assets/images/android-icon-monochrome.png', await renderPng(win, SVGS.mono, 1024));
  out('apps/phone/assets/images/splash-icon.png', await renderPng(win, SVGS.mark, 512));
  out('apps/phone/assets/images/favicon.png', await renderPng(win, SVGS.icon, 64));

  // Desktop: window/taskbar icon, tray icons, installer .ico
  out('apps/desktop/assets/icon.png', await renderPng(win, SVGS.glyph, 512));
  out('apps/desktop/assets/tray.png', await renderPng(win, SVGS.mark, 32));
  out('apps/desktop/assets/tray@2x.png', await renderPng(win, SVGS.mark, 64));
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const icoPngs = [];
  for (const size of icoSizes) icoPngs.push({ size, data: await renderPng(win, SVGS.glyph, size) });
  out('apps/desktop/assets/icon.ico', ico(icoPngs));

  // README / docs
  out('assets/brand/crossboard-icon-1024.png', await renderPng(win, SVGS.icon, 1024));
  out('assets/brand/crossboard-icon-256.png', await renderPng(win, SVGS.icon, 256));
  out('assets/brand/crossboard-glyph-1024.png', await renderPng(win, SVGS.glyph, 1024));
  out('assets/brand/crossboard-glyph-256.png', await renderPng(win, SVGS.glyph, 256));

  // Side-by-side check against the AI source (left: source, right: vector)
  const src = `data:image/png;base64,${(await import('node:fs')).readFileSync(join(here, 'icon-source.png')).toString('base64')}`;
  const cmp = await win.webContents.executeJavaScript(`(async () => {
    const a = new Image(); a.src = ${JSON.stringify(src)}; await a.decode();
    const b = new Image(); b.src = ${JSON.stringify(`data:image/svg+xml;base64,${Buffer.from(SVGS.icon).toString('base64')}`)}; await b.decode();
    const c = document.createElement('canvas'); c.width = 1064; c.height = 532;
    const g = c.getContext('2d'); g.fillStyle = '#2a2d35'; g.fillRect(0, 0, 1064, 532);
    g.drawImage(a, 10, 10, 512, 512); g.drawImage(b, 542, 10, 512, 512);
    return c.toDataURL('image/png');
  })()`);
  out('.cache/brand-compare.png', Buffer.from(cmp.split(',')[1], 'base64'));
  app.exit(0);
}

void main();
