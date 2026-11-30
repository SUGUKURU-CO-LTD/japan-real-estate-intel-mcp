# Data Directory — Multi-Prefecture Real Estate Intelligence

## Overview

This directory contains **curated representative CSV / JSON / GeoJSON / TopoJSON snapshots** organized **per prefecture** (`data/<prefecture-key>/`) matching all **10 prefectures** in `src/data-loaders/*-loader.ts` (`aichi`, `tokyo`, `osaka`, `fukuoka`, `hokkaido`, `kanagawa`, `kyoto`, `hyogo`, `saitama`, `chiba`).

**These bundled files are representative demonstration/baseline snapshots.** For fresher statistics, run `npm run data:fetch` (with `MLIT_API_KEY` / `ESTAT_APP_ID`), or use `includeExternalFreshness: true` / `includeExternalSeries: true` on live-enabled MCP tools (`detect_arbitrage_signals`, `get_real_estate_macro_snapshot`).

## Dataset Coverage Per Prefecture

All 10 prefectures ship with bundled files across land prices, transactions, population, earthquake hazard, flood/landslide hazard, municipalities, human flow, education, corporate locations, crime stats, transport, commercial facilities, medical facilities, neighborhoods, zoning, vacancy, NIPSSR population projections, and 路線価 (rosenka) benchmarks.

`plateau_buildings.json` (present in `aichi`, `tokyo`, `osaka`) is retained strictly as static reference data; the interactive 3D PLATEAU / Three.js scene was removed from `ui/` in favor of inline MCP Apps result cards and the 6-layer 2D Leaflet dashboard (`land_price`, `flood_risk`, `population`, `transport`, `commercial_facilities`, `medical_facilities`).

## Data Sources

| Dataset | Official Source |
|---------|----------------|
| 地価公示 | 国土交通省 地価公示（https://www.land.mlit.go.jp/landPrice/AriaServlet?MOD=2&TYP=0） |
| 不動産取引価格情報 | 国土交通省 不動産取引価格情報 / 不動産情報ライブラリ（https://www.reinfolib.mlit.go.jp/） |
| 人口統計・推計 | 総務省統計局 e-Stat 国勢調査・国立社会保障・人口問題研究所（NIPSSR） |
| 地震・浸水・土砂 | 内閣府 / 国土交通省 ハザードマップポータルサイト（https://disaportal.gsi.go.jp/） |
| 行政区画 | 国土数値情報 / 国土地理院 |
| 交通・商業・医療・人流 | 国土交通省交通統計・経済センサス・厚労省公開統計・人流統計サマリー |

## Notice

- Bundled values are curated baseline snapshots for offline reproducibility and rapid prototyping; hazard polygons are simplified.
- Do not make final investment or legal decisions from bundled sample snapshots alone—refresh with `npm run data:fetch` and consult official primary sources.
