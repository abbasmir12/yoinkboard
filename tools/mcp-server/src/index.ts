#!/usr/bin/env node
// Yoinkboard MCP server (stdio). Started by the agent (Kiro reads .kiro/settings/mcp.json).
// stdout is the MCP channel: never print anything else to it.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { HttpBridge } from './bridge-client.js';
import { createServer } from './server.js';

await createServer(new HttpBridge()).connect(new StdioServerTransport());
