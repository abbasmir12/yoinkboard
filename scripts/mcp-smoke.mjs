// End-to-end smoke test of the Yoinkboard MCP server over stdio against the RUNNING desktop app.
// Prints metadata only (tool names, phone list, content types and sizes, the first header line),
// never the item content itself (privacy steering).
//   node scripts/mcp-smoke.mjs            list tools + phones + get_latest_item
//   node scripts/mcp-smoke.mjs --wait 30  also wait up to 30 s for a new item
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

//   node scripts/mcp-smoke.mjs --server power/yoinkboard/server/yoinkboard-mcp.mjs   test the Power's bundle
const serverIdx = process.argv.indexOf('--server');
const serverScript = serverIdx > 0 ? process.argv[serverIdx + 1] : 'tools/mcp-server/dist/index.js';
const waitIdx = process.argv.indexOf('--wait');
const waitS = waitIdx > 0 ? Number(process.argv[waitIdx + 1] ?? 30) : 0;

const client = new Client({ name: 'yoinkboard-smoke', version: '0.1.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [serverScript] }));

const describe = (r) => ({
  isError: r.isError ?? false,
  parts: r.content.map((c) => (c.type === 'text' ? { type: 'text', chars: c.text.length, head: c.text.split('\n')[0] } : { type: c.type, mime: c.mimeType, b64chars: c.data.length })),
});

console.log('tools:', (await client.listTools()).tools.map((t) => t.name).join(', '));
const phones = await client.callTool({ name: 'list_phones', arguments: {} });
console.log('list_phones:\n' + phones.content.map((c) => c.text).join('\n'));
let t0 = performance.now();
console.log('get_latest_item:', JSON.stringify(describe(await client.callTool({ name: 'get_latest_item', arguments: {} }))), `${Math.round(performance.now() - t0)} ms`);
if (waitS) {
  console.log(`wait_for_item: waiting up to ${waitS} s, copy or screenshot something on the phone now...`);
  t0 = performance.now();
  const r = await client.callTool({ name: 'wait_for_item', arguments: { timeout_s: waitS } }, undefined, { timeout: (waitS + 50) * 1000 });
  console.log('wait_for_item:', JSON.stringify(describe(r)), `${Math.round(performance.now() - t0)} ms`);
}
await client.close();
