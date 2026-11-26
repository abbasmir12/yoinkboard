// Every attack scenario the rogue-device agents ever wrote becomes a permanent regression test.
// A new file in evals/rogue/ is picked up automatically.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runArena } from '../src/arena.js';

const DIR = join(import.meta.dirname, '../../../evals/rogue');
const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

describe('rogue-device regression (evals/rogue)', () => {
  it('has scenarios', () => expect(files.length).toBeGreaterThan(0));

  for (const file of files) {
    it(file, async () => {
      const report = await runArena(JSON.parse(readFileSync(join(DIR, file), 'utf8')));
      expect(report.hubCrashed).toBeNull();
      expect(report.violated).toEqual([]);
    });
  }
});
