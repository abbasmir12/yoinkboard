// Shows the Yoinkboard icon, name and description for the locally imported Power in Kiro's Powers panel.
// Kiro ignores icons in custom powers (kirodotdev/Kiro#11161), but its local registry entry accepts an
// `iconUrl` data URI. This edits ~/.kiro/powers/registries/user-added.json (backup: .bak next to it).
// Only affects this machine. Run after "Add Custom Power" → "Import power from a folder".
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const power = join(root, 'power', 'yoinkboard');
const reg = join(homedir(), '.kiro', 'powers', 'registries', 'user-added.json');
if (!existsSync(reg)) {
  console.error('power-icon-local: no user-added registry yet. Import the power in Kiro first.');
  process.exit(1);
}
const j = JSON.parse(readFileSync(reg, 'utf8'));
const entry = j.powers?.find((p) => p.name === 'yoinkboard');
if (!entry) {
  console.error('power-icon-local: the yoinkboard power is not in the user-added registry. Import it first.');
  process.exit(1);
}
const m = JSON.parse(readFileSync(join(power, 'plugin.json'), 'utf8'));
if (!existsSync(`${reg}.bak`)) copyFileSync(reg, `${reg}.bak`);
Object.assign(entry, {
  displayName: 'Yoinkboard',
  description: m.description,
  author: m.author.name,
  // Shown as #tag chips in the panel; activation still uses the keywords in plugin.json.
  keywords: [],
  iconUrl: `data:image/png;base64,${readFileSync(join(power, 'icon.png')).toString('base64')}`,
});
writeFileSync(reg, JSON.stringify(j, null, 2));
console.log('power-icon-local: updated the Yoinkboard entry. Reload the Kiro window if the panel does not refresh.');
