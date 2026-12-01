#!/usr/bin/env node
// Single quality gate used by humans, CI, .githooks/pre-commit and the PostTaskExec hook.
// Encoding check, typecheck (also builds dist/ for the CLIs and apps), then all tests.
import { spawnSync } from 'node:child_process';

const steps = [
  ['encoding', 'node', ['scripts/check-encoding.mjs']],
  ['typecheck', 'npx', ['tsc', '-b', 'packages/protocol', 'packages/hub', 'packages/hub-node', 'packages/ai', 'tools/fake-phone', 'tools/hub-cli', 'tools/mcp-server', 'apps/desktop']],
  ['tests', 'npx', ['vitest', 'run', '--reporter=dot']],
  ['power bundle', 'node', ['scripts/build-power.mjs', '--check']],
];

let failed = false;
for (const [name, cmd, args] of steps) {
  const started = Date.now();
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  const ms = Date.now() - started;
  if (r.status !== 0) {
    console.error(`verify: ${name} FAILED (${ms} ms)`);
    failed = true;
    break;
  }
  console.log(`verify: ${name} ok (${ms} ms)`);
}
process.exit(failed ? 1 : 0);
