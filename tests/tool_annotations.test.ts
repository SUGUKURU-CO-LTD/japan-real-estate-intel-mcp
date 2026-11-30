import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createServer } from '../src/server.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgVersion: string = JSON.parse(
  readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'),
).version;

// Tools that cross the trust boundary to third-party/government services
const OPEN_WORLD_TOOLS = new Set([
  'analyze_area',
  'discover_opportunities',
  'get_real_estate_macro_snapshot',
  'detect_arbitrage_signals',
]);

// Tools that persist a generated file via saveArtifact() and mint a fresh artifact ID
const NON_IDEMPOTENT_ARTIFACT_TOOLS = new Set([
  'generate_area_report',
  'compare_prefectures',
  'optimize_portfolio',
]);

let client: Client;
let tools: Awaited<ReturnType<Client['listTools']>>['tools'];

beforeAll(async () => {
  const server = createServer('enterprise');
  client = new Client({ name: 'annotations-test', version: '1.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  const listed = await client.listTools();
  tools = listed.tools;
});

afterAll(async () => {
  await client.close();
});

describe('tool annotations (all 16 consolidated tools)', () => {
  it('registers exact 16 tools', () => {
    expect(tools).toHaveLength(16);
  });

  it('all tools have readOnlyHint: true', () => {
    for (const tool of tools) {
      expect(tool.annotations, `Tool "${tool.name}" should have annotations`).toBeDefined();
      expect(
        tool.annotations?.readOnlyHint,
        `Tool "${tool.name}" should have readOnlyHint: true`,
      ).toBe(true);
    }
  });

  it('all tools have destructiveHint: false', () => {
    for (const tool of tools) {
      expect(
        tool.annotations?.destructiveHint,
        `Tool "${tool.name}" should have destructiveHint: false`,
      ).toBe(false);
    }
  });

  it('openWorldHint is true only for tools that call third-party/government APIs', () => {
    for (const tool of tools) {
      const expected = OPEN_WORLD_TOOLS.has(tool.name);
      expect(
        tool.annotations?.openWorldHint,
        `Tool "${tool.name}" should have openWorldHint: ${expected}`,
      ).toBe(expected);
    }
  });

  it('idempotentHint is false only for tools that persist a new artifact on every call', () => {
    for (const tool of tools) {
      const expected = !NON_IDEMPOTENT_ARTIFACT_TOOLS.has(tool.name);
      expect(
        tool.annotations?.idempotentHint,
        `Tool "${tool.name}" should have idempotentHint: ${expected}`,
      ).toBe(expected);
    }
  });

  it('every tool has a human-readable title and matching annotations.title', () => {
    for (const tool of tools) {
      expect(typeof tool.title, `Tool "${tool.name}" should have a string title`).toBe('string');
      expect(tool.title!.length, `Tool "${tool.name}" title should be non-empty`).toBeGreaterThan(0);
      expect(
        tool.annotations?.title,
        `Tool "${tool.name}" should set annotations.title matching title`,
      ).toBe(tool.title);
    }
  });

  it(`server version matches package.json (${pkgVersion})`, async () => {
    const info = client.getServerVersion();
    expect(info?.version).toBe(pkgVersion);
  });

  it('search and fetch tools are registered', () => {
    const names = tools.map((t) => t.name);
    expect(names).toContain('search');
    expect(names).toContain('fetch');
  });

  it('tool descriptions are bilingual (EN | JP)', () => {
    for (const tool of tools) {
      expect(
        tool.description?.includes(' | '),
        `Tool "${tool.name}" description should be bilingual (EN | JP)`,
      ).toBe(true);
    }
  });
});
