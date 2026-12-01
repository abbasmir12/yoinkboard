// MCP tools for Yoinkboard (spec agent-bridge, Req 3). Thin: all checks happen in the desktop app.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BridgeUnavailable, type Bridge } from './bridge-client.js';
import { formatItem, formatPhones, type ToolContent } from './format.js';

export const VERSION = '0.1.0';

const phoneArg = z.number().int().min(1).max(9).optional().describe('Pinned phone number (1-9). Omit for the newest item from any phone.');

export function createServer(bridge: Bridge): McpServer {
  const server = new McpServer({ name: 'yoinkboard', version: VERSION });
  const client = () => server.server.getClientVersion()?.name ?? 'A coding agent';

  const run = async (fn: () => Promise<ToolContent[]>) => {
    try {
      return { content: await fn() };
    } catch (e) {
      const text = e instanceof BridgeUnavailable ? e.message : 'Yoinkboard returned an unexpected answer.';
      return { content: [{ type: 'text' as const, text }], isError: true };
    }
  };

  server.registerTool(
    'list_phones',
    {
      title: 'List Yoinkboard phones',
      description: 'Lists the phones paired with Yoinkboard: pinned number, name, online state and what their latest item is (kind, size, age). Metadata only, never content.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => run(async () => [{ type: 'text', text: formatPhones(await bridge.phones(client())) }]),
  );

  server.registerTool(
    'get_latest_item',
    {
      title: 'Get the latest phone item',
      description:
        "Returns what the user last copied or screenshotted on their Android phone (via Yoinkboard). Use it when the user refers to something on their phone, e.g. 'the error I just screenshotted' or 'the text I yoinked'. " +
        'Screenshots come with locally extracted OCR text and the image. Items that look like secrets are withheld by the app.',
      inputSchema: {
        phone: phoneArg,
        include_image: z.boolean().optional().describe('Attach the screenshot image (default true). OCR text is always included.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ phone, include_image }) => run(async () => formatItem(await bridge.item({ phone, includeImage: include_image }, client()))),
  );

  server.registerTool(
    'wait_for_item',
    {
      title: 'Wait for a new phone item',
      description:
        'Waits until the user copies or screenshots something new on their phone, then returns it like get_latest_item. ' +
        "Use it after asking the user to take a screenshot or copy something now. Tell the user you're waiting before calling it.",
      inputSchema: {
        phone: phoneArg,
        timeout_s: z.number().int().min(5).max(60).optional().describe('How long to wait, in seconds (default 45, max 60).'),
        include_image: z.boolean().optional().describe('Attach the screenshot image (default true).'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ phone, timeout_s, include_image }) =>
      run(async () => formatItem(await bridge.item({ phone, includeImage: include_image, waitMs: (timeout_s ?? 45) * 1000 }, client()))),
  );

  return server;
}
