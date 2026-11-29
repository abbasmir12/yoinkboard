// Minimal .env loader (no dependency). Values never logged.
import { existsSync, readFileSync } from 'node:fs';

export function loadEnvFile(paths: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const file = paths.find((p) => existsSync(p));
  if (!file) return out;
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[line.slice(0, eq).trim()] = v;
  }
  return out;
}
