# Screenshots

Place screenshots and demo recordings here for README and directory submissions.

## Required for Directory Listings (1280×800)

| File | Description | Size |
|------|-------------|------|
| `area-analysis-widget.png` | A2UI v0.9 interactive area analysis card (`analyze_area`, Scoring Focus ChoicePicker + 5-axis bars) | 1520px HiDPI (pure UI) |
| `inline-widget.png` | A2UI v0.9 interactive cashflow card (`simulate_leveraged_cashflow`, What-If sliders + live 10Y recalculate) | 1520px HiDPI (pure UI) |
| `dashboard-overview.png` | Main 2D map dashboard with panels (6 layers, 10 prefectures) | 1280x800 |
| `investment-mode.png` | 不動産投資 (investment) mode — area drilldown with investment score | 1280x800 |
| `comparison-mode.png` | Prefecture side-by-side comparison map + radar chart | 1280x800 |
| `demo-preview.webm` | ~45s dashboard demo (`pnpm run demo:record`) | 1280x800 |

## How to Capture

**Automated (recommended):**

```bash
pnpm run build:ui
pnpm run screenshots
```

Uses Playwright at 1280×800 against the local `ui/` build (`dashboard.html` standalone modes and iframe MCP Apps host handshake).

**Manual:**

1. Open `https://realestate-mcp.jp/dashboard.html`
2. Use browser DevTools to set viewport to 1280x800
3. Capture with `Cmd+Shift+4` (macOS) or `Win+Shift+S` (Windows)
4. Save as PNG in this directory

## For README

Add to README with relative paths:

```markdown
![Dashboard Overview](docs/screenshots/dashboard-overview.png)
```
