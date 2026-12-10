/**
 * Multi-angle readiness tests validating directory manifests (server.json,
 * glama.json, smithery.yaml, Dockerfile.glama), 1280x800 PNG screenshots,
 * and active markdown relative links before directory submission.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TIER_CONFIG } from '../src/tiers.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function stripFencedCodeBlocks(md: string): string {
  return md.replace(/```[\s\S]*?```/g, '');
}

describe('Directory submission readiness manifests & assets', () => {
  it('server.json aligns with package.json, src/tiers.ts (16 tools), and local assets', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8')) as {
      version: string;
      files: string[];
      mcpName: string;
    };
    const srv = JSON.parse(readFileSync(join(ROOT, 'server.json'), 'utf-8')) as {
      name: string;
      version: string;
      description: string;
      icons?: Array<{ src: string }>;
      packages?: Array<{ version: string }>;
      _meta?: Record<string, { tools?: string[]; privacyPolicyUrl?: string; termsOfServiceUrl?: string }>;
    };

    expect(srv.name).toBe(pkg.mcpName);
    expect(srv.version).toBe(pkg.version);
    expect(srv.packages?.[0]?.version).toBe(pkg.version);
    expect(srv.description.length).toBeLessThanOrEqual(100);
    expect(pkg.files).toContain('server.json');

    const regMeta = srv._meta?.['io.modelcontextprotocol.registry/publisher-provided'];
    expect(regMeta?.privacyPolicyUrl).toBe('https://realestate-mcp.jp/privacy-policy.html');
    expect(regMeta?.termsOfServiceUrl).toBe('https://realestate-mcp.jp/terms.html');
    expect(new Set(regMeta?.tools ?? [])).toEqual(new Set(TIER_CONFIG.pro.tools));

    // Confirm icon path exists locally
    const iconUrl = srv.icons?.[0]?.src ?? '';
    expect(iconUrl).toContain('/assets/');
    const relIcon = iconUrl.slice(iconUrl.indexOf('/assets/') + 1);
    expect(existsSync(join(ROOT, relIcon))).toBe(true);
    expect(existsSync(join(ROOT, 'assets', 'logo-512.png'))).toBe(true);
  });

  it('glama.json, smithery.yaml, and Dockerfile.glama are valid and include UI/assets', () => {
    const glama = JSON.parse(readFileSync(join(ROOT, 'glama.json'), 'utf-8')) as {
      maintainers?: string[];
    };
    expect(glama.maintainers).toContain('kabebe');
    expect(glama.maintainers).toContain('sugukurukabe');

    const smithery = readFileSync(join(ROOT, 'smithery.yaml'), 'utf-8');
    expect(smithery).toContain('dist/index.js');
    expect(smithery).toContain('GOOGLE_GENAI_API_KEY');

    const dockerfileGlama = readFileSync(join(ROOT, 'Dockerfile.glama'), 'utf-8');
    expect(dockerfileGlama).toContain('COPY ui ./ui');
    expect(dockerfileGlama).toContain('COPY assets ./assets');
    expect(dockerfileGlama).toContain('dist/index.js');
  });

  it('Google Antigravity native plugin.json, mcp_config.json, and workflow SKILL.md are valid', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8')) as {
      version: string;
      files: string[];
    };
    const plugin = JSON.parse(readFileSync(join(ROOT, 'plugin.json'), 'utf-8')) as {
      name?: string;
      displayName?: string;
      version?: string;
      description?: string;
      logo?: string;
      suggestedPrompts?: string[];
      [key: string]: unknown;
    };
    const allowedKeys = new Set([
      'name',
      'description',
      'logo',
      'suggestedPrompts',
      'displayName',
      'version',
      'author',
      'homepage',
      'repository',
      'disabled',
    ]);
    for (const key of Object.keys(plugin)) {
      expect(allowedKeys.has(key), `Unexpected plugin.json key: ${key}`).toBe(true);
    }
    expect(plugin.name).toBe('japan-real-estate-intel');
    expect(plugin.version).toBe(pkg.version);
    expect(plugin.logo).toBe('assets/logo.svg');
    expect(existsSync(join(ROOT, plugin.logo ?? ''))).toBe(true);
    expect(plugin.suggestedPrompts).toHaveLength(3);

    const mcpCfg = JSON.parse(readFileSync(join(ROOT, 'mcp_config.json'), 'utf-8')) as {
      mcpServers?: Record<string, { url?: string }>;
    };
    expect(mcpCfg.mcpServers?.['japan-real-estate-intel']?.url).toBe('https://realestate-mcp.jp/mcp');

    const skillPath = join(ROOT, 'skills', 'japan-real-estate-intel', 'SKILL.md');
    expect(existsSync(skillPath)).toBe(true);
    const skillContent = readFileSync(skillPath, 'utf-8');
    expect(skillContent).toContain('name: japan-real-estate-intel');
    expect(skillContent).toContain('_licenseKey');

    expect(pkg.files).toContain('plugin.json');
    expect(pkg.files).toContain('mcp_config.json');
    expect(pkg.files).toContain('skills');
  });

  it('all 5 current >=1000px PNG screenshots exist and legacy screenshots are removed', () => {
    const mapScreenshots = [
      'dashboard-overview.png',
      'investment-mode.png',
      'comparison-mode.png',
    ];
    const widgetScreenshots = [
      'inline-widget.png',
      'area-analysis-widget.png',
    ];

    for (const file of mapScreenshots) {
      const fullPath = join(ROOT, 'docs', 'screenshots', file);
      expect(existsSync(fullPath), `Missing screenshot: ${file}`).toBe(true);
      const buf = readFileSync(fullPath);
      expect(buf.subarray(0, 4).toString('hex')).toBe('89504e47');
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      expect(width, `${file} width`).toBe(1280);
      expect(height, `${file} height`).toBe(800);
    }

    for (const file of widgetScreenshots) {
      const fullPath = join(ROOT, 'docs', 'screenshots', file);
      expect(existsSync(fullPath), `Missing screenshot: ${file}`).toBe(true);
      const buf = readFileSync(fullPath);
      expect(buf.subarray(0, 4).toString('hex')).toBe('89504e47');
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      // Claude Interactive Connector / MCP Apps requires >= 1000px wide pure-UI PNGs
      expect(width, `${file} width`).toBeGreaterThanOrEqual(1000);
      expect(height, `${file} height`).toBeGreaterThanOrEqual(800);
    }

    expect(existsSync(join(ROOT, 'docs', 'screenshots', '3d-view.png'))).toBe(false);
    expect(existsSync(join(ROOT, 'docs', 'screenshots', 'cashflow-mode.png'))).toBe(false);
  });

  it('active documentation contains no broken relative file links', () => {
    const docsDir = join(ROOT, 'docs');
    const archiveDocs = new Set([
      'nagoya-pitch-followup.md',
      'aichi-agent-guide.md',
      'implementation-story.md',
      'mcp-building-playbook.md',
      'v6.3.0-design.md',
      'ui-audit.md',
      'ui-redesign-report.md',
    ]);

    const targets = [
      join(ROOT, 'README.md'),
      join(ROOT, 'CONTRIBUTING.md'),
      join(ROOT, 'SECURITY.md'),
      ...readdirSync(docsDir)
        .filter((f) => f.endsWith('.md') && !archiveDocs.has(f))
        .map((f) => join(docsDir, f)),
      join(docsDir, 'screenshots', 'README.md'),
      join(docsDir, 'releases', 'v8.1.0.md'),
      join(docsDir, 'releases', 'v8.1.1.md'),
      join(docsDir, 'releases', 'v8.1.2.md'),
      join(docsDir, 'releases', 'v8.2.0.md'),
    ];

    const broken: string[] = [];
    const linkRe = /\[[^\]]*\]\((?!https?:\/\/|mailto:|#)([^)#?]+)(?:[?#][^)]*)?\)/g;

    for (const filePath of targets) {
      const content = stripFencedCodeBlocks(readFileSync(filePath, 'utf-8'));
      let match: RegExpExecArray | null;
      while ((match = linkRe.exec(content)) !== null) {
        const ref = match[1].trim();
        if (
          !ref ||
          ref.startsWith('artifact://') ||
          ref.startsWith('ui://') ||
          ref.startsWith('realestate://') ||
          ref.startsWith('hazard://') ||
          ref.startsWith('stats://')
        ) {
          continue;
        }
        const resolved = ref.startsWith('/') ? join(ROOT, ref.slice(1)) : resolve(dirname(filePath), ref);
        if (!existsSync(resolved)) {
          broken.push(`${filePath} -> ${ref}`);
        }
      }
    }

    expect(broken).toEqual([]);
  });
});
