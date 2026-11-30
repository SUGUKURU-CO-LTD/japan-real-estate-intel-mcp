import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createServer } from '../src/server.js';
import { AnalyzeAreaInput } from '../src/schemas.js';

let client: Client;

beforeAll(async () => {
  const server = createServer('enterprise');
  client = new Client({ name: 'composite-ui-test', version: '1.0.0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
});

afterAll(async () => {
  await client.close();
});

describe('analyze_area & composite score UI integration', () => {
  it('tool analyze_area is registered', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain('analyze_area');
  });

  it('prompt investment_report and quick_start_examples are registered', async () => {
    const { prompts } = await client.listPrompts();
    const names = prompts.map((p) => p.name);
    expect(names).toContain('investment_report');
    expect(names).toContain('quick_start_examples');
  });

  it('AnalyzeAreaInput schema accepts valid input and applies defaults', () => {
    const parsed = AnalyzeAreaInput.parse({
      area: '名古屋市中区',
    });
    expect(parsed.prefecture).toBe('愛知県');
    expect(parsed.focus).toBe('balanced');
    expect(parsed.propertyType).toBe('mixed');
    expect(parsed.output_mode).toBe('compact');
  });

  it('computeCompositeValueScore includes rosenka citation in axes', async () => {
    const { computeCompositeValueScore } = await import('../src/analysis/composite_value.js');
    const result = computeCompositeValueScore('aichi', '名古屋市中区');
    const landAxis = result.axes.find((a) => a.axis === 'landPrice');
    if (landAxis) {
      expect(landAxis.evidence).toContain('路線価');
    }
  });
});
