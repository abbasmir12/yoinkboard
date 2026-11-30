#!/usr/bin/env node
// Fails when a tracked text file is not valid UTF-8 (Windows PowerShell 5 writes ANSI/cp1252,
// which silently corrupts characters like … · — →). `--fix` repairs files in place by decoding
// each invalid byte as cp1252, which recovers exactly what PowerShell meant to write.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const fix = process.argv.includes('--fix');
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|md|css|html|kt|xml|yml|yaml|txt)$/i;
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => TEXT.test(f) && !f.includes('node_modules/'));

// cp1252 0x80–0x9F; other bytes map to the same code point (Latin-1).
const CP1252 = { 0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178 };

/** Length of a valid UTF-8 sequence starting at i, or 0. */
function seqLen(b, i) {
  const c = b[i];
  if (c < 0x80) return 1;
  const n = c >= 0xc2 && c <= 0xdf ? 2 : c >= 0xe0 && c <= 0xef ? 3 : c >= 0xf0 && c <= 0xf4 ? 4 : 0;
  if (!n || i + n > b.length) return 0;
  for (let k = 1; k < n; k++) if ((b[i + k] & 0xc0) !== 0x80) return 0;
  return n;
}

let bad = 0;
for (const f of files) {
  let b;
  try {
    b = readFileSync(f);
  } catch {
    continue;
  }
  let invalid = 0;
  const out = [];
  for (let i = 0; i < b.length; ) {
    const n = seqLen(b, i);
    if (n) {
      out.push(b.subarray(i, i + n));
      i += n;
    } else {
      invalid++;
      out.push(Buffer.from(String.fromCodePoint(CP1252[b[i]] ?? b[i]), 'utf8'));
      i++;
    }
  }
  if (!invalid) continue;
  bad++;
  if (fix) {
    writeFileSync(f, Buffer.concat(out));
    console.log(`fixed  ${f} (${invalid} bytes)`);
  } else console.log(`INVALID UTF-8  ${f} (${invalid} bytes)`);
}
if (bad && !fix) {
  console.error(`check-encoding: ${bad} file(s) are not UTF-8. Run: node scripts/check-encoding.mjs --fix`);
  process.exit(1);
}
console.log(`check-encoding: ${files.length} files ok${fix && bad ? ` (${bad} repaired)` : ''}`);
