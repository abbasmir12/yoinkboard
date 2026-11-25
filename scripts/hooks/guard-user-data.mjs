#!/usr/bin/env node
// PreToolUse guard: the agent must never read real Crossboard user data
// (paired device keys, stored clipboard items). Development uses synthetic fixtures.
//
// Input: hook event JSON on stdin ({ tool_name, tool_input, ... }).
// Exit 0 = allow. Exit 2 = block, stderr goes back to the agent.

const USER_DATA = [
  /(^|[\\/\s"'`=])\.crossboard([\\/]|$|[\s"'`])/i,             // repo-local / home data dir
  // Electron userData on Windows / macOS / Linux, including env-var and ".." spellings
  /(appdata|roaming|application support|\.config)[^\n]*?[\\/]crossboard([\\/]|$|[\s"'`])/i,
];

// Only inspect fields that name something to access, never file *contents* being written
// (steering docs and .gitignore legitimately mention the data dir).
const ACCESS_FIELDS = ['path', 'paths', 'targetFile', 'command', 'cwd', 'query', 'includePattern', 'sourcePath', 'destinationPath'];

function collect(input) {
  const out = [];
  if (!input || typeof input !== 'object') return out;
  for (const key of ACCESS_FIELDS) {
    const v = input[key];
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) out.push(...v.filter((x) => typeof x === 'string'));
  }
  return out;
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  let event;
  try {
    event = JSON.parse(raw || '{}');
  } catch {
    process.exit(0); // not a decision; never block on our own parse failure
  }
  const hits = collect(event.tool_input).filter((s) => USER_DATA.some((re) => re.test(s)));
  if (hits.length > 0) {
    process.stderr.write(
      'Blocked by Crossboard privacy guard: this tool call targets the real Crossboard user-data ' +
        'directory (paired keys / clipboard items). Use synthetic fixtures under packages/*/test/fixtures ' +
        'or a temp dir instead. See .kiro/steering/privacy-untrusted-input.md.\n',
    );
    process.exit(2);
  }
  process.exit(0);
});
