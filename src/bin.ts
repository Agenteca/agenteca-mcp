#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

// stdout is reserved for the MCP protocol: every human message goes to stderr.
createServer()
  .connect(new StdioServerTransport())
  .catch((e: unknown) => {
    process.stderr.write(`agenteca-mcp : ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });
