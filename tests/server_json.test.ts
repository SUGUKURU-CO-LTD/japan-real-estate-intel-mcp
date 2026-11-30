import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('server.json schema validity (2025-12-11)', () => {
  const raw = readFileSync(resolve(import.meta.dirname, '..', 'server.json'), 'utf-8');
  const json = JSON.parse(raw) as {
    $schema?: string;
    name: string;
    description: string;
    version: string;
    icons?: Array<{ src: string; mimeType?: string; sizes?: string[] }>;
    packages: Array<{
      registryType: string;
      identifier: string;
      version: string;
      transport: { type: string };
    }>;
    remotes: Array<{ type: string; url: string }>;
    tools?: unknown;
    repository?: { url: string };
    _meta?: {
      'io.modelcontextprotocol.registry/publisher-provided'?: {
        tools?: string[];
        privacyPolicyUrl?: string;
        termsOfServiceUrl?: string;
      };
    };
  };

  it('parses as valid JSON with 2025-12-11 schema', () => {
    expect(json).toBeDefined();
    expect(json.$schema).toContain('2025-12-11/server.schema.json');
  });

  it('has required name field', () => {
    expect(json.name).toMatch(/^io\.github\.[a-z0-9-]+\/[a-z0-9-]+$/);
  });

  it('has description <= 100 chars', () => {
    expect(typeof json.description).toBe('string');
    expect(json.description.length).toBeGreaterThan(20);
    expect(json.description.length).toBeLessThanOrEqual(100);
  });

  it('has icons array for registry listing', () => {
    expect(Array.isArray(json.icons)).toBe(true);
    expect(json.icons!.length).toBeGreaterThanOrEqual(1);
    expect(json.icons![0].src).toMatch(/^https:\/\//);
  });

  it('has top-level version matching semver', () => {
    expect(json.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('has at least one npm stdio package', () => {
    expect(Array.isArray(json.packages)).toBe(true);
    expect(json.packages.length).toBeGreaterThanOrEqual(1);
    expect(json.packages[0].registryType).toBe('npm');
    expect(json.packages[0].identifier).toBe('@sugukuru/japan-real-estate-intel-mcp');
    expect(json.packages[0].transport.type).toBe('stdio');
  });

  it('has at least one streamable-http remote', () => {
    expect(Array.isArray(json.remotes)).toBe(true);
    expect(json.remotes.length).toBeGreaterThanOrEqual(1);
    expect(json.remotes[0].type).toBe('streamable-http');
    expect(json.remotes[0].url).toMatch(/^https:\/\//);
  });

  it('stores vendor tools metadata under _meta publisher-provided (not top-level)', () => {
    expect(json.tools).toBeUndefined();
    const tools = json._meta?.['io.modelcontextprotocol.registry/publisher-provided']?.tools;
    expect(Array.isArray(tools)).toBe(true);
    expect(tools).toHaveLength(16);
    expect(tools).toContain('analyze_area');
    expect(tools).toContain('open_map_dashboard');
    expect(tools).toContain('search');
    expect(tools).toContain('fetch');
  });

  it('has repository field', () => {
    expect(json.repository?.url).toMatch(/github\.com/);
  });
});
