#!/usr/bin/env node
// Self-test for guard-user-data.mjs: proves the hook blocks and allows the right calls.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const guard = path.join(path.dirname(fileURLToPath(import.meta.url)), 'guard-user-data.mjs');
const cases = [
  [{ tool_name: 'read_file', tool_input: { path: '.crossboard/registry.json' } }, 2],
  [{ tool_name: 'execute_pwsh', tool_input: { command: 'Get-Content $env:APPDATA\\..\\Roaming\\Crossboard\\items.db' } }, 2],
  [{ tool_name: 'execute_pwsh', tool_input: { command: 'type C:\\Users\\x\\AppData\\Roaming\\Crossboard\\items.db' } }, 2],
  [{ tool_name: 'read_file', tool_input: { path: 'packages/protocol/src/messages.ts' } }, 0],
  [{ tool_name: 'fs_write', tool_input: { path: '.gitignore', text: '.crossboard/\n' } }, 0],
  [{ tool_name: 'execute_bash', tool_input: { command: 'cat ~/.config/Crossboard/registry.json' } }, 2],
];

let bad = 0;
for (const [event, expected] of cases) {
  const r = spawnSync(process.execPath, [guard], { input: JSON.stringify(event) });
  const ok = r.status === expected;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} exit=${r.status} expected=${expected} ${event.tool_name} ${JSON.stringify(event.tool_input).slice(0, 80)}`);
}
process.exit(bad ? 1 : 0);
