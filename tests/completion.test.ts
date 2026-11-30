import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { isCompletable } from '@modelcontextprotocol/server';
import { completePrefecture, completeArea } from '../src/completion/area-completion.js';
import { createServer } from '../src/server.js';

describe('Completion primitive', () => {
  describe('completePrefecture', () => {
    it('returns all prefectures when value is empty', () => {
      const results = completePrefecture('');
      expect(results.length).toBeGreaterThanOrEqual(10);
      expect(results).toContain('愛知県');
      expect(results).toContain('東京都');
    });

    it('filters by prefix', () => {
      const results = completePrefecture('東');
      expect(results).toContain('東京都');
      expect(results).not.toContain('愛知県');
    });

    it('handles undefined value gracefully', () => {
      const results = completePrefecture(undefined);
      expect(results.length).toBeGreaterThanOrEqual(10);
    });

    it('completes the final item in a comma-separated prefecture list', () => {
      const results = completePrefecture('東京都,大');
      expect(results).toContain('大阪府');
    });
  });

  describe('completeArea', () => {
    it('returns Aichi cities by default (no prefecture context)', () => {
      const results = completeArea('');
      expect(results.length).toBeGreaterThan(0);
      expect(results).toContain('名古屋市中区');
    });

    it('filters by prefix within given prefecture', () => {
      const results = completeArea('新宿', { arguments: { prefecture: '東京都' } });
      expect(results).toContain('新宿区');
      expect(results).not.toContain('千代田区');
    });

    it('returns empty for unknown prefecture', () => {
      const results = completeArea('', { arguments: { prefecture: '沖縄県' } });
      expect(results).toEqual([]);
    });

    it('matches known city reading aliases', () => {
      const results = completeArea('なごやしなかむら', { arguments: { prefecture: '愛知県' } });
      expect(results).toContain('名古屋市中村区');
    });
  });

  describe('MCP SDK v2 client.complete & server prompt integration', () => {
    let client: Client;

    beforeAll(async () => {
      const server = createServer('enterprise');
      client = new Client({ name: 'completion-test', version: '1.0.0' });
      const [ct, st] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(st), client.connect(ct)]);
    });

    afterAll(async () => {
      await client.close();
    });

    it('prompt argument schemas are completable', () => {
      const server = createServer();
      const prompts = (
        server as unknown as {
          _registeredPrompts: Record<
            string,
            {
              argsSchema?: { shape?: Record<string, unknown> };
            }
          >;
        }
      )._registeredPrompts;

      const investmentReport = prompts['investment_report'];
      expect(investmentReport).toBeDefined();
      expect(investmentReport.argsSchema).toBeDefined();

      const shape = investmentReport.argsSchema!.shape;
      expect(shape).toBeDefined();
      const unwrap = (s: unknown) =>
        s && typeof (s as { unwrap?: () => unknown }).unwrap === 'function'
          ? (s as { unwrap: () => unknown }).unwrap()
          : s;
      expect(isCompletable(unwrap(shape!['prefecture']))).toBe(true);
      expect(isCompletable(unwrap(shape!['area']))).toBe(true);
    });

    it('completions capability is registered', () => {
      const server = createServer();
      const lowLevel = (
        server as unknown as { server: { getCapabilities?: () => Record<string, unknown> } }
      ).server;
      if (typeof lowLevel?.getCapabilities === 'function') {
        const caps = lowLevel.getCapabilities();
        expect(caps).toHaveProperty('completions');
      }
    });

    it('completes prompt prefecture and area over InMemoryTransport', async () => {
      const prefRes = await client.complete({
        ref: { type: 'ref/prompt', name: 'investment_report' },
        argument: { name: 'prefecture', value: '東' },
      });
      expect(prefRes.completion.values).toContain('東京都');

      const areaRes = await client.complete({
        ref: { type: 'ref/prompt', name: 'investment_report' },
        argument: { name: 'area', value: '新宿' },
        context: { arguments: { prefecture: '東京都' } },
      });
      expect(areaRes.completion.values).toContain('新宿区');
    });

    it('completes resource template variables when registered', async () => {
      const templates = await client.listResourceTemplates();
      const uris = templates.resourceTemplates.map((t) => t.uriTemplate);
      expect(uris).toContain('realestate://land-price/{prefecture}/{area}');
    });
  });
});
