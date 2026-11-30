/**
 * End-to-end verification that report/CSV/XLSX-producing tools
 * (generate_area_report, compare_prefectures, optimize_portfolio)
 * persist generated blobs via src/artifacts.ts and return a `resource_link`.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createServer } from '../src/server.js';

let tmpDir: string;
let client: Client;

type ContentBlock = { type: string; uri?: string; mimeType?: string; text?: string };

function resourceLinks(content: unknown): ContentBlock[] {
  return (content as ContentBlock[]).filter((c) => c.type === 'resource_link');
}

beforeAll(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), 'artifact-links-test-'));
  process.env.ARTIFACT_DIR = join(tmpDir, 'artifacts');
  process.env.ARTIFACT_DB_PATH = join(tmpDir, 'artifacts.sqlite');

  const server = createServer('enterprise');
  client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client.close();
  const { closeDb } = await import('../src/artifacts.js');
  closeDb();
  try {
    rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  delete process.env.ARTIFACT_DIR;
  delete process.env.ARTIFACT_DB_PATH;
});

describe('generate_area_report', () => {
  it('format=pdf returns a PDF resource_link (artifact:// in stdio mode) and drops pdfBase64', async () => {
    const result = await client.callTool({
      name: 'generate_area_report',
      arguments: {
        prefecture: '愛知県',
        area: '名古屋市中区',
        purpose: 'investment',
        format: 'pdf',
      },
    });
    const links = resourceLinks(result.content);
    expect(links).toHaveLength(1);
    expect(links[0].uri).toMatch(/^artifact:\/\//);
    expect(links[0].mimeType).toBe('application/pdf');
    expect(result.structuredContent).not.toHaveProperty('pdfBase64');
  });

  it('format=markdown (default) returns no resource_link — no PDF was generated', async () => {
    const result = await client.callTool({
      name: 'generate_area_report',
      arguments: { prefecture: '愛知県', area: '名古屋市中区', purpose: 'investment' },
    });
    expect(resourceLinks(result.content)).toHaveLength(0);
  });
});

describe('compare_prefectures', () => {
  it('exportFormat=xlsx returns a valid ZIP/OOXML Excel resource_link and drops xlsxBase64', async () => {
    const result = await client.callTool({
      name: 'compare_prefectures',
      arguments: { prefectures: ['愛知県', '東京都'], exportFormat: 'xlsx' },
    });
    const links = resourceLinks(result.content);
    expect(links).toHaveLength(1);
    expect(links[0].mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(result.structuredContent).not.toHaveProperty('xlsxBase64');

    const read = await client.readResource({ uri: links[0].uri! });
    const blob = (read.contents[0] as { blob?: string }).blob;
    expect(blob).toBeDefined();
    const buf = Buffer.from(blob!, 'base64');
    // ZIP local file header signature PK\x03\x04
    expect(buf.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004');
    // ZIP central directory / local headers contain OOXML paths
    expect(buf.includes(Buffer.from('xl/workbook.xml'))).toBe(true);
    expect(buf.includes(Buffer.from('xl/worksheets/sheet1.xml'))).toBe(true);
  });

  it('exportFormat=json (default) returns no resource_link', async () => {
    const result = await client.callTool({
      name: 'compare_prefectures',
      arguments: { prefectures: ['愛知県', '東京都'] },
    });
    expect(resourceLinks(result.content)).toHaveLength(0);
  });
});

describe('optimize_portfolio', () => {
  const sampleProps = [
    {
      name: 'テスト物件A',
      prefecture: '愛知県',
      city: '名古屋市中区',
      purchasePriceJpy: 30000000,
      annualRentJpy: 1800000,
      propertyType: 'residential' as const,
    },
  ];

  it('exportCsv=true returns a CSV resource_link', async () => {
    const result = await client.callTool({
      name: 'optimize_portfolio',
      arguments: { properties: sampleProps, exportCsv: true },
    });
    const links = resourceLinks(result.content);
    expect(links).toHaveLength(1);
    expect(links[0].mimeType).toBe('text/csv');
    expect(links[0].uri).toMatch(/^artifact:\/\//);
  });

  it('exportCsv=false (default) returns no resource_link', async () => {
    const result = await client.callTool({
      name: 'optimize_portfolio',
      arguments: { properties: sampleProps, exportCsv: false },
    });
    expect(resourceLinks(result.content)).toHaveLength(0);
  });
});

describe('artifact://{id} MCP resource', () => {
  it('resolves the same artifact referenced by a resource_link', async () => {
    const result = await client.callTool({
      name: 'optimize_portfolio',
      arguments: {
        properties: [
          {
            name: 'テスト物件A',
            prefecture: '愛知県',
            city: '名古屋市中区',
            purchasePriceJpy: 30000000,
            annualRentJpy: 1800000,
            propertyType: 'residential',
          },
        ],
        exportCsv: true,
      },
    });
    const link = resourceLinks(result.content)[0];
    expect(link).toBeDefined();
    const read = await client.readResource({ uri: link.uri! });
    expect((read.contents[0] as { text?: string }).text ?? '').toContain('テスト物件A');
  });

  it('returns a not-found message rather than throwing for a bogus ID', async () => {
    const read = await client.readResource({
      uri: 'artifact://00000000-0000-0000-0000-000000000000',
    });
    expect((read.contents[0] as { text?: string }).text ?? '').toContain('見つかりません');
  });
});
