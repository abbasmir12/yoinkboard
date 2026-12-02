// Builds the Windows installer: bundles the Electron main process (workspace packages included),
// then runs electron-builder. Output: apps/desktop/release/Yoinkboard-Setup-<version>.exe
//   node scripts/build-desktop.mjs            bundle + installer
//   node scripts/build-desktop.mjs --bundle   bundle only (apps/desktop/bundle/main.mjs)
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const desktop = join(root, 'apps', 'desktop');

await build({
  entryPoints: [join(desktop, 'src', 'main.ts')],
  outfile: join(desktop, 'bundle', 'main.mjs'), // bundle/ sits next to renderer/, so appRoot = ".." still works
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  legalComments: 'eof',
  logLevel: 'warning',
  // electron is provided at runtime; ws's optional native speedups are optional.
  external: ['electron', 'bufferutil', 'utf-8-validate'],
  alias: {
    '@crossboard/protocol': join(root, 'packages', 'protocol', 'src', 'index.ts'),
    '@crossboard/hub': join(root, 'packages', 'hub', 'src', 'index.ts'),
    '@crossboard/hub-node': join(root, 'packages', 'hub-node', 'src', 'index.ts'),
    '@crossboard/ai': join(root, 'packages', 'ai', 'src', 'index.ts'),
  },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
console.log('build-desktop: bundled main process');

if (!process.argv.includes('--bundle')) {
  const r = spawnSync('npx', ['electron-builder', '--win', 'nsis', '--x64', '--config', 'electron-builder.yml', '--publish', 'never'], {
    cwd: desktop,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  process.exit(r.status ?? 1);
}
