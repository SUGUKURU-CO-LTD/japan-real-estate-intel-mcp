import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';

describe('server.json tools vs MCP runtime', () => {
  it('server.json tools has no duplicates', () => {
    const root = resolve(import.meta.dirname, '..');
    const raw = readFileSync(resolve(root, 'server.json'), 'utf-8');
    const parsed = JSON.parse(raw) as {
      _meta?: { 'io.modelcontextprotocol.registry/publisher-provided'?: { tools?: string[] } };
    };
    const tools = parsed._meta?.['io.modelcontextprotocol.registry/publisher-provided']?.tools ?? [];
    expect(tools).toHaveLength(16);
    expect(new Set(tools).size).toBe(tools.length);
  });

  it(
    'matches createServer() registered tool names (set equality)',
    { timeout: 15000 },
    async () => {
      const root = resolve(import.meta.dirname, '..');
      const raw = readFileSync(resolve(root, 'server.json'), 'utf-8');
      const parsed = JSON.parse(raw) as {
        _meta?: { 'io.modelcontextprotocol.registry/publisher-provided'?: { tools?: string[] } };
      };
      const listed = parsed._meta?.['io.modelcontextprotocol.registry/publisher-provided']?.tools ?? [];

      const { createServer } = await import('../src/server.js');
      const server = createServer('enterprise');
      const client = new Client({ name: 'sync-test', version: '1.0.0' });
      const [ct, st] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(st), client.connect(ct)]);

      const { tools } = await client.listTools();
      await client.close();

      const registered = tools.map((t) => t.name).sort((a, b) => a.localeCompare(b));
      const fromJson = [...listed].sort((a, b) => a.localeCompare(b));
      expect(registered).toEqual(fromJson);
    },
  );
});
