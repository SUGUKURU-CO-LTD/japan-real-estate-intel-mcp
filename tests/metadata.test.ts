import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('cross-file version consistency', () => {
  const root = resolve(import.meta.dirname, '..');

  const pkgJson = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf-8'));
  const serverJson = JSON.parse(readFileSync(resolve(root, 'server.json'), 'utf-8'));
  const serverTs = readFileSync(resolve(root, 'src', 'server.ts'), 'utf-8');
  const httpTs = readFileSync(resolve(root, 'src', 'http.ts'), 'utf-8');
  const changelog = readFileSync(resolve(root, 'CHANGELOG.md'), 'utf-8');

  const version = pkgJson.version;

  it('package.json version is semver', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('server.json version matches package.json', () => {
    expect(serverJson.version).toBe(version);
  });

  it('server.json npm package version matches', () => {
    const npmPkg = serverJson.packages.find(
      (p: { registryType: string }) => p.registryType === 'npm',
    );
    expect(npmPkg?.version).toBe(version);
  });

  it('src/server.ts version matches package.json', () => {
    expect(serverTs).toContain(`version: '${version}'`);
  });

  it('src/http.ts health version matches package.json', () => {
    expect(httpTs).toContain(`version: '${version}'`);
  });

  it('CHANGELOG.md has entry for current version', () => {
    expect(changelog).toContain(`## [${version}]`);
  });

  it('package.json has mcpName field', () => {
    expect(pkgJson.mcpName).toBeTruthy();
  });

  it('package.json has repository field', () => {
    expect(pkgJson.repository?.url).toBeTruthy();
  });

  it('package.json has homepage field', () => {
    expect(pkgJson.homepage).toMatch(/^https:\/\//);
  });

  it('server.json publisher-provided tools array matches the 16 consolidated tools', () => {
    expect(serverJson.tools).toBeUndefined();
    const tools = serverJson._meta?.['io.modelcontextprotocol.registry/publisher-provided']?.tools;
    expect(Array.isArray(tools)).toBe(true);
    expect(tools).toHaveLength(16);
    expect(tools).toContain('analyze_area');
    expect(tools).toContain('open_map_dashboard');
    expect(tools).toContain('forecast_market_trend');
    expect(tools).toContain('optimize_portfolio');
    expect(tools).toContain('check_zoning');
    expect(tools).toContain('detect_arbitrage_signals');
    expect(tools).toContain('get_real_estate_macro_snapshot');
    expect(tools).toContain('review_purchase_recommendation');
    expect(tools).toContain('simulate_leveraged_cashflow');
  });
});
