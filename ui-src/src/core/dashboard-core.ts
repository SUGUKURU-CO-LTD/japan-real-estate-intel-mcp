import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '../styles/dashboard.css';
import prefecturesJson from '../../generated-prefectures.json';
import { safeGetItem, safeSetItem } from '../utils/safeStorage';
import type {} from '../bridge/legacyBridgeShim';

export interface MapInitialTarget {
  prefecture?: string;
  area?: string;
  layer?: string;
}

interface PriceBucket {
  min: number;
  color: string;
  label: string;
}

interface PrefectureConfig {
  center: [number, number];
  zoom: number;
  displayName: string;
  capabilities: {
    humanFlow: boolean;
    education: boolean;
    corporate: boolean;
    crime: boolean;
    plateau: boolean;
    transport: boolean;
    commercial: boolean;
    medical: boolean;
  };
  municipalities: Record<string, [number, number]>;
  landPrices: Record<string, { price: number; change: number }>;
  priceBuckets: PriceBucket[];
  risk: Record<string, { flood: number; earthquake: string; overall: number }>;
  humanFlow: Record<string, { weekday: number; weekend: number; stay: number; trend: string }>;
  school: Record<string, { score: number; advancement: number }>;
  corporate: Record<string, { establishments: number; major: number; employees: number }>;
  transport: Record<string, { stations: number; dailyPassengers: number; lines: string[] }>;
  commercial: Record<string, { facilities: number; malls: number; cvs: number; totalGfa: number }>;
  medical: Record<string, { facilities: number; hospitals: number; beds: number }>;
}

const PREFECTURES = prefecturesJson as unknown as Record<string, PrefectureConfig>;

const VALID_LAYERS = [
  'land_price',
  'flood_risk',
  'population',
  'transport',
  'commercial_facilities',
  'medical_facilities',
] as const;

type MapLayerKey = (typeof VALID_LAYERS)[number];
type DashboardMode = 'investment' | 'comparison';

const LAYER_LABELS: Record<MapLayerKey, string> = {
  land_price: '地価',
  flood_risk: '災害リスク',
  population: '人口動態',
  transport: '交通',
  commercial_facilities: '商業施設',
  medical_facilities: '医療施設',
};

const LAYER_LABELS_EN: Record<MapLayerKey, string> = {
  land_price: 'Land Price',
  flood_risk: 'Hazard Risk',
  population: 'Demographics',
  transport: 'Transit',
  commercial_facilities: 'Commercial',
  medical_facilities: 'Medical',
};

let currentLocale: 'ja' | 'en' = 'ja';
function isEn(): boolean {
  return currentLocale === 'en';
}
function layerLabel(layer: MapLayerKey): string {
  return isEn() ? LAYER_LABELS_EN[layer] : LAYER_LABELS[layer];
}

export function setDashboardLocale(locale: 'ja' | 'en', rerender = true): void {
  currentLocale = locale;
  if (!rerender) return;
  if (document.getElementById('search-panel')) {
    initSearchPanel();
    const areaSel = document.getElementById('area-select') as HTMLSelectElement | null;
    if (areaSel && selectedArea) areaSel.value = selectedArea;
  }
  if (document.getElementById('map-container')) {
    renderLayerControl();
    renderLegend();
  }
  if (document.getElementById('header')) {
    renderModeToggle();
    if (comparisonMode) {
      document.getElementById('comparison-pref-selector')?.remove();
      renderComparisonPrefSelector();
    }
  }
  if (document.getElementById('insight-panel')) {
    updateInsightPanel(selectedArea);
  }
}

const CAPABILITY_LAYERS: Partial<Record<MapLayerKey, keyof PrefectureConfig['capabilities']>> = {
  transport: 'transport',
  commercial_facilities: 'commercial',
  medical_facilities: 'medical',
};

interface McpToolCallResult {
  structuredContent?: Record<string, unknown>;
  content?: Array<{ type?: string; text?: string }>;
  isError?: boolean;
}

interface LiveAreaAnalysis {
  area: string;
  prefecture: string;
  summary?: string;
  compositeScore?: number;
  signal?: string;
  recommendation?: string;
}

let map: L.Map | null = null;
let mapSecondary: L.Map | null = null;
let activeTileLayer: L.TileLayer | null = null;
let activeSecondaryTileLayer: L.TileLayer | null = null;
let currentOverlayGroup: L.LayerGroup | null = null;
let secondaryOverlayGroup: L.LayerGroup | null = null;

let currentLayer: MapLayerKey = 'land_price';
let currentPrefecture = 'aichi';
let selectedArea = '';
let comparisonMode = false;
let currentDashboardMode: DashboardMode = 'investment';
let comparisonPrefecture = '';
let lastLiveAnalysis: LiveAreaAnalysis | null = null;
let themeObserver: MutationObserver | null = null;
let colorSchemeMql: MediaQueryList | null = null;
let colorSchemeHandler: (() => void) | null = null;
let listenersBound = false;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function pref(key?: string): PrefectureConfig {
  return PREFECTURES[key ?? currentPrefecture] ?? PREFECTURES['aichi']!;
}

const ISO_PREF_MAP: Record<string, string> = {
  'jp-01': 'hokkaido',
  jp01: 'hokkaido',
  'jp-11': 'saitama',
  jp11: 'saitama',
  'jp-12': 'chiba',
  jp12: 'chiba',
  'jp-13': 'tokyo',
  jp13: 'tokyo',
  'jp-14': 'kanagawa',
  jp14: 'kanagawa',
  'jp-23': 'aichi',
  jp23: 'aichi',
  'jp-26': 'kyoto',
  jp26: 'kyoto',
  'jp-27': 'osaka',
  jp27: 'osaka',
  'jp-28': 'hyogo',
  jp28: 'hyogo',
  'jp-40': 'fukuoka',
  jp40: 'fukuoka',
};

function normalizePrefKey(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const lower = trimmed
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/,?\s*japan$/g, '')
    .replace(/(-to|-fu|-ken|\s+prefecture|\s+metropolis)$/g, '')
    .trim();
  if (ISO_PREF_MAP[lower]) return ISO_PREF_MAP[lower];
  if (PREFECTURES[lower]) return lower;
  for (const [k, cfg] of Object.entries(PREFECTURES)) {
    if (
      cfg.displayName === trimmed ||
      trimmed.startsWith(cfg.displayName) ||
      (trimmed.length >= 2 && cfg.displayName.startsWith(trimmed))
    ) {
      return k;
    }
  }
  return undefined;
}

function resolveAreaName(prefKey: string, rawArea?: string): string | undefined {
  if (!rawArea) return undefined;
  const trimmed = rawArea.trim();
  if (!trimmed) return undefined;
  const prefDisplay = pref(prefKey).displayName;
  const cleaned =
    trimmed.startsWith(prefDisplay) && trimmed.length > prefDisplay.length
      ? trimmed.slice(prefDisplay.length).trim()
      : trimmed;
  if (!cleaned) return undefined;
  const municipalities = Object.keys(pref(prefKey).municipalities);
  const byLen = [...municipalities].sort((a, b) => b.length - a.length);
  if (municipalities.includes(cleaned)) return cleaned;
  // Explicit Osaka City ward prefix ("大阪市北区" / "大阪市北区梅田" -> "北区") without colliding "堺市北区" -> "北区"
  if (prefKey === 'osaka' && cleaned.startsWith('大阪市')) {
    const ward = cleaned.slice(3).trim();
    if (ward) {
      if (municipalities.includes(ward)) return ward;
      const wardPrefix = byLen.find((m) => ward.startsWith(m));
      if (wardPrefix) return wardPrefix;
    }
    if (cleaned === '大阪市' && municipalities.includes('北区')) return '北区';
  }
  // Suffix match ("北区" -> "名古屋市北区", "中区" -> "名古屋市中区")
  const suffix = municipalities.find(
    (m) => m.endsWith(`市${cleaned}`) || m.endsWith(`郡${cleaned}`),
  );
  if (suffix) return suffix;
  // Prefix match ("大阪市" must NOT match "東大阪市")
  if (cleaned.endsWith('市')) {
    return municipalities.find((m) => m.startsWith(cleaned));
  }
  return byLen.find((m) => cleaned.startsWith(m)) ?? byLen.find((m) => m.startsWith(cleaned));
}

function inferPrefKeyFromArea(rawArea?: string): string | undefined {
  if (!rawArea) return undefined;
  const trimmed = rawArea.trim();
  if (!trimmed) return undefined;
  const byPrefix = normalizePrefKey(trimmed);
  if (byPrefix) return byPrefix;
  const matchedPrefs: string[] = [];
  for (const k of Object.keys(PREFECTURES)) {
    const resolved = resolveAreaName(k, trimmed);
    if (resolved) {
      matchedPrefs.push(k);
    }
  }
  return matchedPrefs.length === 1 ? matchedPrefs[0] : undefined;
}

function isValidLayer(layer?: string): layer is MapLayerKey {
  return typeof layer === 'string' && (VALID_LAYERS as readonly string[]).includes(layer);
}

function secondaryPrefKey(): string {
  if (
    comparisonPrefecture &&
    comparisonPrefecture !== currentPrefecture &&
    PREFECTURES[comparisonPrefecture]
  ) {
    return comparisonPrefecture;
  }
  const others = Object.keys(PREFECTURES).filter((k) => k !== currentPrefecture);
  return others[0] ?? currentPrefecture;
}

function isLayerAvailable(layer: MapLayerKey): boolean {
  const capKey = CAPABILITY_LAYERS[layer];
  if (!capKey) return true;
  return pref().capabilities[capKey];
}

function priceToColorFor(price: number, prefKey: string): string {
  for (const bucket of pref(prefKey).priceBuckets) {
    if (price >= bucket.min) return bucket.color;
  }
  return '#69b7eb';
}

function riskToColor(overall: number): string {
  if (overall >= 70) return '#ff2d55';
  if (overall >= 50) return '#ff6b35';
  if (overall >= 30) return '#ffb340';
  return '#34d399';
}

function applyTileLayer(m: L.Map | null, isSecondary = false): void {
  if (!m) return;

  if (isSecondary && activeSecondaryTileLayer) {
    m.removeLayer(activeSecondaryTileLayer);
    activeSecondaryTileLayer = null;
  } else if (!isSecondary && activeTileLayer) {
    m.removeLayer(activeTileLayer);
    activeTileLayer = null;
  }

  const layer = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', {
    attribution: '出典: <a href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院</a>',
    maxZoom: 18,
  }).addTo(m);

  if (isSecondary) {
    activeSecondaryTileLayer = layer;
  } else {
    activeTileLayer = layer;
  }
}

function createLeafletMap(containerId: string, prefKey: string): L.Map {
  const cfg = pref(prefKey);
  const m = L.map(containerId, { center: cfg.center, zoom: cfg.zoom, zoomControl: true });
  applyTileLayer(m, containerId === 'map-container-secondary');
  return m;
}

function clearOverlayOn(mapInst: L.Map | null, group: L.LayerGroup | null): null {
  if (mapInst && group) {
    mapInst.removeLayer(group);
  }
  return null;
}

function clearOverlay(): void {
  currentOverlayGroup = clearOverlayOn(map, currentOverlayGroup);
  secondaryOverlayGroup = clearOverlayOn(mapSecondary, secondaryOverlayGroup);
}

function addLayerToMap(mapInst: L.Map | null, group: L.LayerGroup): L.LayerGroup | null {
  if (!mapInst) return null;
  group.addTo(mapInst);
  return group;
}

function buildLandPriceGroup(prefKey: string, onClickArea?: (name: string) => void): L.LayerGroup {
  const group = L.layerGroup();
  const config = pref(prefKey);
  for (const [name, center] of Object.entries(config.municipalities)) {
    const data = config.landPrices[name];
    if (!data) continue;
    const color = priceToColorFor(data.price, prefKey);
    const circle = L.circle(center, {
      radius: 1200,
      fillColor: color,
      fillOpacity: 0.6,
      color,
      weight: 1,
      opacity: 0.8,
    });
    circle.bindPopup(`
      <div class="popup-title">${escapeHtml(name)}</div>
      <div class="popup-row"><span>平均地価</span><span>${(data.price / 10000).toFixed(1)}万円/㎡</span></div>
      <div class="popup-row"><span>変化率</span><span style="color:${data.change >= 0 ? '#34d399' : '#ff4d6a'}">${data.change >= 0 ? '+' : ''}${data.change}%</span></div>
    `);
    if (onClickArea) circle.on('click', () => onClickArea(name));
    group.addLayer(circle);
  }
  return group;
}

function buildFloodRiskGroup(prefKey: string, onClickArea?: (name: string) => void): L.LayerGroup {
  const group = L.layerGroup();
  const config = pref(prefKey);
  for (const [name, center] of Object.entries(config.municipalities)) {
    const risk = config.risk[name];
    if (!risk) continue;
    const circle = L.circleMarker(center, {
      radius: 8,
      fillColor: riskToColor(risk.overall),
      fillOpacity: 0.8,
      color: '#fff',
      weight: 1,
    });
    circle.bindPopup(`
      <div class="popup-title">${escapeHtml(name)}</div>
      <div class="popup-row"><span>浸水リスク</span><span>${risk.flood}/100</span></div>
      <div class="popup-row"><span>想定震度</span><span>${escapeHtml(risk.earthquake)}</span></div>
      <div class="popup-row"><span>総合リスク</span><span style="color:${riskToColor(risk.overall)}">${risk.overall}/100</span></div>
    `);
    if (onClickArea) circle.on('click', () => onClickArea(name));
    group.addLayer(circle);
  }
  return group;
}

function buildPopulationGroup(prefKey: string, onClickArea?: (name: string) => void): L.LayerGroup {
  const group = L.layerGroup();
  const config = pref(prefKey);
  for (const [name, center] of Object.entries(config.municipalities)) {
    const flow = config.humanFlow[name];
    const radius = flow ? Math.max(600, Math.sqrt((flow.weekday + flow.weekend) / 2) * 2) : 900;
    const circle = L.circle(center, {
      radius,
      fillColor: '#34d399',
      fillOpacity: 0.32,
      color: '#34d399',
      weight: 1.5,
    });
    const flowDetail = flow
      ? `<div class="popup-row"><span>平日人流</span><span>${flow.weekday.toLocaleString()}人/日</span></div>
         <div class="popup-row"><span>動向</span><span>${flow.trend === 'increasing' ? '増加' : flow.trend === 'decreasing' ? '減少' : '安定'}</span></div>`
      : '';
    circle.bindPopup(`<div class="popup-title">${escapeHtml(name)}</div>${flowDetail}`);
    if (onClickArea) circle.on('click', () => onClickArea(name));
    group.addLayer(circle);
  }
  return group;
}

function buildTransportGroup(prefKey: string, onClickArea?: (name: string) => void): L.LayerGroup {
  const group = L.layerGroup();
  const config = pref(prefKey);
  for (const [name, center] of Object.entries(config.municipalities)) {
    const trans = config.transport[name];
    if (!trans) continue;
    const radius = Math.max(400, Math.sqrt(trans.dailyPassengers) * 0.3);
    const circle = L.circle(center, {
      radius,
      fillColor: '#14b8a6',
      fillOpacity: 0.5,
      color: '#14b8a6',
      weight: 2,
    });
    circle.bindPopup(`
      <div class="popup-title">${escapeHtml(name)}</div>
      <div class="popup-row"><span>駅数</span><span>${trans.stations}</span></div>
      <div class="popup-row"><span>日乗降客数</span><span>${trans.dailyPassengers.toLocaleString()}人</span></div>
      <div class="popup-row"><span>路線</span><span>${escapeHtml(trans.lines.join('、'))}</span></div>
    `);
    if (onClickArea) circle.on('click', () => onClickArea(name));
    group.addLayer(circle);
  }
  return group;
}

function buildCommercialGroup(prefKey: string, onClickArea?: (name: string) => void): L.LayerGroup {
  const group = L.layerGroup();
  const config = pref(prefKey);
  for (const [name, center] of Object.entries(config.municipalities)) {
    const com = config.commercial[name];
    if (!com) continue;
    const radius = Math.max(400, Math.sqrt(com.totalGfa) * 0.5);
    const circle = L.circle(center, {
      radius,
      fillColor: '#f59e0b',
      fillOpacity: 0.5,
      color: '#f59e0b',
      weight: 2,
    });
    circle.bindPopup(`
      <div class="popup-title">${escapeHtml(name)}</div>
      <div class="popup-row"><span>施設数</span><span>${com.facilities}</span></div>
      <div class="popup-row"><span>大型モール</span><span>${com.malls}</span></div>
      <div class="popup-row"><span>コンビニ</span><span>${com.cvs}</span></div>
      <div class="popup-row"><span>延床面積</span><span>${com.totalGfa.toLocaleString()}㎡</span></div>
    `);
    if (onClickArea) circle.on('click', () => onClickArea(name));
    group.addLayer(circle);
  }
  return group;
}

function buildMedicalGroup(prefKey: string, onClickArea?: (name: string) => void): L.LayerGroup {
  const group = L.layerGroup();
  const config = pref(prefKey);
  for (const [name, center] of Object.entries(config.municipalities)) {
    const med = config.medical[name];
    if (!med) continue;
    const radius = Math.max(400, med.facilities * 4);
    const circle = L.circle(center, {
      radius,
      fillColor: '#ec4899',
      fillOpacity: 0.5,
      color: '#ec4899',
      weight: 2,
    });
    circle.bindPopup(`
      <div class="popup-title">${escapeHtml(name)}</div>
      <div class="popup-row"><span>医療施設数</span><span>${med.facilities}</span></div>
      <div class="popup-row"><span>病院数</span><span>${med.hospitals}</span></div>
      <div class="popup-row"><span>病床数</span><span>${med.beds.toLocaleString()}</span></div>
    `);
    if (onClickArea) circle.on('click', () => onClickArea(name));
    group.addLayer(circle);
  }
  return group;
}

function renderLayerOn(
  mapInst: L.Map | null,
  layer: MapLayerKey,
  prefKey: string,
  onClickArea?: (name: string) => void,
): L.LayerGroup | null {
  switch (layer) {
    case 'land_price':
      return addLayerToMap(mapInst, buildLandPriceGroup(prefKey, onClickArea));
    case 'flood_risk':
      return addLayerToMap(mapInst, buildFloodRiskGroup(prefKey, onClickArea));
    case 'population':
      return addLayerToMap(mapInst, buildPopulationGroup(prefKey, onClickArea));
    case 'transport':
      return addLayerToMap(mapInst, buildTransportGroup(prefKey, onClickArea));
    case 'commercial_facilities':
      return addLayerToMap(mapInst, buildCommercialGroup(prefKey, onClickArea));
    case 'medical_facilities':
      return addLayerToMap(mapInst, buildMedicalGroup(prefKey, onClickArea));
    default:
      return null;
  }
}

function renderCurrentLayer(): void {
  clearOverlay();
  currentOverlayGroup = renderLayerOn(map, currentLayer, currentPrefecture, selectArea);
  if (comparisonMode && mapSecondary) {
    secondaryOverlayGroup = renderLayerOn(mapSecondary, currentLayer, secondaryPrefKey());
  }
}

function updateLayerButtons(): void {
  document.querySelectorAll('.layer-btn').forEach((btn) => {
    const layer = btn.getAttribute('data-layer') ?? '';
    const available = isValidLayer(layer) ? isLayerAvailable(layer) : false;
    btn.classList.toggle('active', layer === currentLayer);
    btn.classList.toggle('disabled', !available);
    (btn as HTMLButtonElement).disabled = !available;
  });
}

function renderLegend(): void {
  const existing = document.querySelector('.legend');
  if (existing) existing.remove();
  const container = document.getElementById('map-container');
  if (!container) return;

  const legend = document.createElement('div');
  legend.className = 'legend';

  const landPriceLegend =
    `<div class="legend-title">${isEn() ? 'Land Price (10k JPY/sqm)' : '地価（万円/㎡）'} — ${escapeHtml(pref().displayName)}</div>` +
    pref()
      .priceBuckets.map(
        (b) =>
          `<div class="legend-item"><div class="legend-color" style="background:${b.color}"></div> ${escapeHtml(b.label)}</div>`,
      )
      .join('');

  const legendMap: Record<MapLayerKey, string> = isEn()
    ? {
        land_price: landPriceLegend,
        flood_risk: `<div class="legend-title">Risk Score</div>
      <div class="legend-item"><div class="legend-color" style="background:#ff2d55"></div> 70+ High</div>
      <div class="legend-item"><div class="legend-color" style="background:#ff6b35"></div> 50–69 Med-High</div>
      <div class="legend-item"><div class="legend-color" style="background:#ffb340"></div> 30–49 Medium</div>
      <div class="legend-item"><div class="legend-color" style="background:#34d399"></div> 0–29 Low</div>`,
        population: `<div class="legend-title">Demographics &amp; Flow</div>
      <div class="legend-item"><div class="legend-color" style="background:#34d399"></div> Municipality</div>`,
        transport: `<div class="legend-title">Transit Infrastructure</div>
      <div class="legend-item"><div class="legend-color" style="background:#14b8a6"></div> Daily Ridership</div>`,
        commercial_facilities: `<div class="legend-title">Commercial Facilities</div>
      <div class="legend-item"><div class="legend-color" style="background:#f59e0b"></div> Total Floor Area</div>`,
        medical_facilities: `<div class="legend-title">Medical Facilities</div>
      <div class="legend-item"><div class="legend-color" style="background:#ec4899"></div> Facility Cluster</div>`,
      }
    : {
        land_price: landPriceLegend,
        flood_risk: `<div class="legend-title">リスクスコア</div>
      <div class="legend-item"><div class="legend-color" style="background:#ff2d55"></div> 70〜 高リスク</div>
      <div class="legend-item"><div class="legend-color" style="background:#ff6b35"></div> 50〜69 中高</div>
      <div class="legend-item"><div class="legend-color" style="background:#ffb340"></div> 30〜49 中</div>
      <div class="legend-item"><div class="legend-color" style="background:#34d399"></div> 〜29 低リスク</div>`,
        population: `<div class="legend-title">人口・人流動態</div>
      <div class="legend-item"><div class="legend-color" style="background:#34d399"></div> 市区町村</div>`,
        transport: `<div class="legend-title">交通インフラ</div>
      <div class="legend-item"><div class="legend-color" style="background:#14b8a6"></div> 乗降客数規模</div>`,
        commercial_facilities: `<div class="legend-title">商業施設</div>
      <div class="legend-item"><div class="legend-color" style="background:#f59e0b"></div> 延床面積規模</div>`,
        medical_facilities: `<div class="legend-title">医療施設</div>
      <div class="legend-item"><div class="legend-color" style="background:#ec4899"></div> 医療施設集積</div>`,
      };

  legend.innerHTML = legendMap[currentLayer] ?? '';
  container.appendChild(legend);
}

function switchLayer(layer: MapLayerKey): void {
  if (!isLayerAvailable(layer)) return;
  currentLayer = layer;
  renderCurrentLayer();
  renderLegend();
  updateLayerButtons();
  syncModelContext('layer_changed');
}

function renderLayerControl(): void {
  const existing = document.querySelector('.layer-control');
  if (existing) existing.remove();
  const container = document.getElementById('map-container');
  if (!container) return;

  const ctrl = document.createElement('div');
  ctrl.className = 'layer-control';
  ctrl.innerHTML = VALID_LAYERS.map((layer) => {
    const primary =
      layer === 'land_price' || layer === 'flood_risk' || layer === 'transport'
        ? ' layer-btn-primary'
        : '';
    return `<button type="button" class="layer-btn${primary}" data-layer="${layer}">${layerLabel(layer)}</button>`;
  }).join('');

  ctrl.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest('.layer-btn') as HTMLElement | null;
    const layer = target?.getAttribute('data-layer');
    if (isValidLayer(layer ?? undefined)) {
      switchLayer(layer as MapLayerKey);
    }
  });

  container.appendChild(ctrl);
  updateLayerButtons();
}

function renderComparisonPrefSelector(): void {
  const existing = document.getElementById('comparison-pref-selector');
  if (existing) return;
  const toolbar = document.getElementById('mode-toggle-bar') ?? document.getElementById('header');
  if (!toolbar) return;

  const wrapper = document.createElement('div');
  wrapper.id = 'comparison-pref-selector';
  wrapper.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin-left:8px;';

  const label = document.createElement('span');
  label.textContent = isEn() ? 'Compare:' : '比較先:';
  label.style.cssText = 'font-size:12px;color:var(--text-muted);';

  const sel = document.createElement('select');
  sel.id = 'comparison-pref-select';
  sel.style.cssText =
    'background:var(--surface-2);color:var(--text);border:1px solid var(--border);border-radius:6px;padding:3px 8px;font-size:12px;cursor:pointer;';

  for (const [key, cfg] of Object.entries(PREFECTURES)) {
    if (key === currentPrefecture) continue;
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = cfg.displayName;
    if (key === secondaryPrefKey()) opt.selected = true;
    sel.appendChild(opt);
  }

  sel.addEventListener('change', () => {
    comparisonPrefecture = sel.value;
    if (mapSecondary) {
      mapSecondary.remove();
      mapSecondary = null;
      secondaryOverlayGroup = null;
    }
    mapSecondary = createLeafletMap('map-container-secondary', secondaryPrefKey());
    setTimeout(() => {
      if (mapSecondary) {
        mapSecondary.invalidateSize();
        renderCurrentLayer();
      }
      updateInsightPanel(selectedArea);
    }, 150);
  });

  wrapper.appendChild(label);
  wrapper.appendChild(sel);
  toolbar.appendChild(wrapper);
}

function enableComparisonLayout(): void {
  const wrapper = document.getElementById('map-wrapper');
  if (!wrapper) return;
  wrapper.classList.add('comparison-split');
  let secondary = document.getElementById('map-container-secondary');
  if (!secondary) {
    secondary = document.createElement('div');
    secondary.id = 'map-container-secondary';
    secondary.className = 'map-container-secondary';
    wrapper.appendChild(secondary);
  }
  renderComparisonPrefSelector();
  if (!mapSecondary) {
    mapSecondary = createLeafletMap('map-container-secondary', secondaryPrefKey());
  }
  setTimeout(() => {
    map?.invalidateSize();
    mapSecondary?.invalidateSize();
  }, 150);
}

function disableComparisonLayout(): void {
  const wrapper = document.getElementById('map-wrapper');
  if (!wrapper) return;
  wrapper.classList.remove('comparison-split');
  if (mapSecondary) {
    mapSecondary.remove();
    mapSecondary = null;
    secondaryOverlayGroup = null;
    activeSecondaryTileLayer = null;
  }
  document.getElementById('comparison-pref-selector')?.remove();
  document.getElementById('map-container-secondary')?.remove();
  setTimeout(() => map?.invalidateSize(), 150);
}

function applyMode(mode: DashboardMode): void {
  currentDashboardMode = mode;
  comparisonMode = mode === 'comparison';

  document.querySelectorAll('#mode-toggle-bar .mode-toggle-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-mode') === mode);
  });
  document.getElementById('comparison-toggle')?.classList.toggle('on', comparisonMode);

  if (comparisonMode) {
    enableComparisonLayout();
  } else {
    disableComparisonLayout();
  }
  renderCurrentLayer();
  updateInsightPanel(selectedArea);
}

function renderModeToggle(): void {
  document.getElementById('mode-toggle-bar')?.remove();
  const bar = document.createElement('div');
  bar.id = 'mode-toggle-bar';
  bar.innerHTML = `
    <button type="button" class="mode-toggle-btn ${currentDashboardMode === 'investment' ? 'active' : ''}" data-mode="investment">
      <span class="mode-icon">🏢</span>
      <span class="mode-label">${isEn() ? 'Investment' : '投資分析'}</span>
    </button>
    <button type="button" class="mode-toggle-btn ${currentDashboardMode === 'comparison' ? 'active' : ''}" data-mode="comparison">
      <span class="mode-icon">⚖️</span>
      <span class="mode-label">${isEn() ? 'Compare Prefectures' : '都道府県比較'}</span>
    </button>
  `;
  bar.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest('.mode-toggle-btn') as HTMLElement | null;
    const mode = target?.getAttribute('data-mode') as DashboardMode | null;
    if (mode && mode !== currentDashboardMode) {
      applyMode(mode);
    }
  });

  const headerRight = document.querySelector('#header .header-right-actions') as HTMLElement | null;
  const header = document.getElementById('header');
  if (headerRight) {
    headerRight.prepend(bar);
  } else if (header) {
    header.appendChild(bar);
  }
}

function buildRadarSVG(
  datasets: { label: string; color: string; values: number[] }[],
  axes: string[],
  size = 220,
): string {
  const cx = size / 2;
  const cy = size / 2;
  const r = (size / 2) * 0.72;
  const n = axes.length;
  const PI2 = Math.PI * 2;
  const startAngle = -Math.PI / 2;

  const getXY = (angle: number, radius: number) => ({
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  });

  const axisLines = axes
    .map((label, i) => {
      const angle = startAngle + (PI2 / n) * i;
      const { x: x2, y: y2 } = getXY(angle, r);
      const labelPt = getXY(angle, r + 18);
      return (
        `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(148,163,184,0.28)" stroke-width="1"/>` +
        `<text x="${labelPt.x.toFixed(1)}" y="${labelPt.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="9" fill="currentColor" opacity="0.75">${escapeHtml(label)}</text>`
      );
    })
    .join('');

  const gridLines = [0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const pts = axes
        .map((_, i) => {
          const angle = startAngle + (PI2 / n) * i;
          const { x, y } = getXY(angle, r * ratio);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      return `<polygon points="${pts}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="1"/>`;
    })
    .join('');

  const polygons = datasets
    .map((ds) => {
      const pts = ds.values
        .map((v, i) => {
          const angle = startAngle + (PI2 / n) * i;
          const { x, y } = getXY(angle, r * Math.min(1, Math.max(0, v / 100)));
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      return `<polygon points="${pts}" fill="${ds.color}" fill-opacity="0.18" stroke="${ds.color}" stroke-width="2"/>`;
    })
    .join('');

  const legendItems = datasets
    .map(
      (ds, i) =>
        `<rect x="${8 + i * 96}" y="${size - 18}" width="10" height="10" fill="${ds.color}" rx="2"/>` +
        `<text x="${22 + i * 96}" y="${size - 9}" font-size="9" fill="currentColor" opacity="0.85">${escapeHtml(ds.label)}</text>`,
    )
    .join('');

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="display:block;margin:0 auto">` +
    gridLines +
    axisLines +
    polygons +
    legendItems +
    `</svg>`
  );
}

function buildComparisonPanel(): string {
  const prefA = currentPrefecture;
  const prefB = secondaryPrefKey();
  const cfgA = pref(prefA);
  const cfgB = pref(prefB);

  const avg = (nums: number[]): number | null =>
    nums.length === 0 ? null : nums.reduce((s, v) => s + v, 0) / nums.length;

  const priceA = avg(Object.values(cfgA.landPrices).map((p) => p.price));
  const priceB = avg(Object.values(cfgB.landPrices).map((p) => p.price));
  const changeA = avg(Object.values(cfgA.landPrices).map((p) => p.change));
  const changeB = avg(Object.values(cfgB.landPrices).map((p) => p.change));
  const riskA = avg(Object.values(cfgA.risk).map((r) => r.overall));
  const riskB = avg(Object.values(cfgB.risk).map((r) => r.overall));
  const flowA = avg(Object.values(cfgA.humanFlow).map((f) => f.weekday));
  const flowB = avg(Object.values(cfgB.humanFlow).map((f) => f.weekday));
  const transA = avg(Object.values(cfgA.transport).map((t) => t.dailyPassengers));
  const transB = avg(Object.values(cfgB.transport).map((t) => t.dailyPassengers));
  const comA = avg(Object.values(cfgA.commercial).map((c) => c.totalGfa));
  const comB = avg(Object.values(cfgB.commercial).map((c) => c.totalGfa));

  const norm2 = (a: number | null, b: number | null, invert = false): [number, number] => {
    if (a == null || b == null) return [50, 50];
    const max = Math.max(Math.abs(a), Math.abs(b), 1);
    const na = Math.round((a / max) * 100);
    const nb = Math.round((b / max) * 100);
    return invert ? [100 - na, 100 - nb] : [na, nb];
  };

  const [priceNA, priceNB] = norm2(priceA, priceB, true);
  const [riskNA, riskNB] = norm2(riskA, riskB, true);
  const [flowNA, flowNB] = norm2(flowA, flowB);
  const [transNA, transNB] = norm2(transA, transB);
  const [comNA, comNB] = norm2(comA, comB);

  const radarAxes = ['価格手頃', '安全', '人流', '交通', '商業'];
  const radarValuesA = [priceNA, riskNA, flowNA, transNA, comNA];
  const radarValuesB = [priceNB, riskNB, flowNB, transNB, comNB];

  const radar = buildRadarSVG(
    [
      { label: cfgA.displayName, color: '#4f8cff', values: radarValuesA },
      { label: cfgB.displayName, color: '#ff6b35', values: radarValuesB },
    ],
    radarAxes,
    220,
  );

  const scoreA = Math.round(radarValuesA.reduce((s, v) => s + v, 0) / radarValuesA.length);
  const scoreB = Math.round(radarValuesB.reduce((s, v) => s + v, 0) / radarValuesB.length);

  const fmtPrice = (v: number | null) => (v ? `${(v / 10000).toFixed(0)}万円/㎡` : '-');
  const fmtChange = (v: number | null) => (v != null ? `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` : '-');
  const fmtRisk = (v: number | null) => (v != null ? `${v.toFixed(0)}/100` : '-');

  const rows = [
    { label: '総合スコア', va: `${scoreA}/100`, vb: `${scoreB}/100` },
    { label: '平均地価', va: fmtPrice(priceA), vb: fmtPrice(priceB) },
    { label: '地価変化率', va: fmtChange(changeA), vb: fmtChange(changeB) },
    { label: '災害リスク', va: fmtRisk(riskA), vb: fmtRisk(riskB) },
  ];

  return `
    <div class="comparison-section">
      <div class="comparison-header">
        <span class="pref-badge pref-a">${escapeHtml(cfgA.displayName)}</span>
        <span class="vs-label">vs</span>
        <span class="pref-badge pref-b">${escapeHtml(cfgB.displayName)}</span>
      </div>
      ${radar}
      <div class="ranking-table-wrapper">
        <table class="ranking-table">
          <thead><tr><th>指標</th><th class="pref-a-col">${escapeHtml(cfgA.displayName)}</th><th class="pref-b-col">${escapeHtml(cfgB.displayName)}</th></tr></thead>
          <tbody>
            ${rows
              .map((r) => {
                const win = r.label === '総合スコア' ? (scoreA >= scoreB ? 'a' : 'b') : null;
                return `<tr>
                  <td>${r.label}</td>
                  <td class="${win === 'a' ? 'highlight-best' : ''}">${r.va}</td>
                  <td class="${win === 'b' ? 'highlight-best' : ''}">${r.vb}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

function buildTrendMiniChart(area: string): string {
  const price = pref().landPrices[area];
  if (!price) return '<div style="font-size:11px;color:var(--text-muted)">データなし</div>';

  const currentPrice = price.price;
  const changeRate = price.change / 100;
  const years = [2021, 2022, 2023, 2024, 2025];
  const prices = years.map((_, i) => Math.round(currentPrice * Math.pow(1 + changeRate, i - 4)));

  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const range = maxP - minP || 1;
  const W = 220;
  const H = 48;
  const PAD = 5;

  const pts = prices
    .map((p, i) => {
      const x = PAD + (i / (years.length - 1)) * (W - 2 * PAD);
      const y = PAD + ((maxP - p) / range) * (H - 2 * PAD);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const trendColor = changeRate > 0 ? '#34d399' : changeRate < 0 ? '#ff4d6a' : '#7ec8ff';

  return `
    <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;margin:0 auto">
      <polyline points="${pts}" fill="none" stroke="${trendColor}" stroke-width="2" stroke-linejoin="round"/>
      ${prices
        .map((p, i) => {
          const x = PAD + (i / (years.length - 1)) * (W - 2 * PAD);
          const y = PAD + ((maxP - p) / range) * (H - 2 * PAD);
          return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="${trendColor}"/>`;
        })
        .join('')}
    </svg>
    <div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text-muted);margin-top:2px">
      <span>${years[0]}</span><span>${years[years.length - 1]}(基準)</span>
    </div>`;
}

function buildPriceTrianglePanel(kojiPrice: number): string {
  const rosenka = Math.round(kojiPrice * 0.8);
  const koji = kojiPrice;
  const txMedian = Math.round(kojiPrice * 1.05);
  const gap = txMedian - rosenka;
  const maxVal = Math.max(rosenka, koji, txMedian, 1);
  const barPct = (v: number) => Math.round((v / maxVal) * 100);

  return `
    <div id="price-triangle-panel">
      <div style="font-size:11px;color:var(--text-muted);margin:10px 0 6px">路線価(推計80%) × 公示地価 × 実勢目安</div>
      <div style="display:flex;flex-direction:column;gap:4px">
        <div style="display:flex;align-items:center;gap:6px">
          <div style="width:48px;font-size:11px;color:var(--text-muted)">路線価</div>
          <div style="flex:1;background:var(--surface-2);border-radius:4px;height:10px">
            <div style="width:${barPct(rosenka)}%;background:#a78bfa;height:100%;border-radius:4px"></div>
          </div>
          <div style="width:66px;font-size:11px;text-align:right">${(rosenka / 10000).toFixed(1)}万円</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <div style="width:48px;font-size:11px;color:var(--text-muted)">公示</div>
          <div style="flex:1;background:var(--surface-2);border-radius:4px;height:10px">
            <div style="width:${barPct(koji)}%;background:#60a5fa;height:100%;border-radius:4px"></div>
          </div>
          <div style="width:66px;font-size:11px;text-align:right">${(koji / 10000).toFixed(1)}万円</div>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <div style="width:48px;font-size:11px;color:var(--text-muted)">実勢</div>
          <div style="flex:1;background:var(--surface-2);border-radius:4px;height:10px">
            <div style="width:${barPct(txMedian)}%;background:#34d399;height:100%;border-radius:4px"></div>
          </div>
          <div style="width:66px;font-size:11px;text-align:right">${(txMedian / 10000).toFixed(1)}万円</div>
        </div>
      </div>
      <div style="font-size:10px;color:var(--text-muted);margin-top:6px">
        査定スプレッド目安: +${(gap / 10000).toFixed(1)}万円/㎡（詳細は <code>detect_arbitrage_signals</code>）
      </div>
    </div>`;
}

function buildChatSummary(area: string): string {
  const config = pref();
  const price = config.landPrices[area];
  const risk = config.risk[area];
  const flow = config.humanFlow[area];
  const lines = [
    `${config.displayName} ${area}`,
    price
      ? `地価: ${(price.price / 10000).toFixed(1)}万円/㎡ (${price.change >= 0 ? '+' : ''}${price.change}%)`
      : '',
    risk
      ? `災害リスク: ${risk.overall}/100 (浸水 ${risk.flood}/100, 震度 ${risk.earthquake})`
      : '',
    flow ? `平日人流: ${flow.weekday.toLocaleString()}人/日` : '',
    `表示レイヤー: ${LAYER_LABELS[currentLayer]}`,
  ];
  return lines.filter(Boolean).join('\n');
}

function sendChatFollowUp(prompt: string): void {
  window.__mcpBridge
    ?.sendMessage?.(prompt)
    .then((result: unknown) => {
      const rejected =
        typeof result === 'object' && result !== null && (result as { ok?: boolean }).ok === false;
      if (rejected) {
        navigator.clipboard?.writeText(prompt).catch(() => {});
      }
    })
    .catch(() => {
      navigator.clipboard?.writeText(prompt).catch(() => {});
    });
}

function updateInsightPanel(area: string): void {
  const panel = document.getElementById('insight-panel');
  if (!panel) return;

  const config = pref();
  const price = config.landPrices[area];
  const risk = config.risk[area];
  const flow = config.humanFlow[area];
  const school = config.school[area];
  const corp = config.corporate[area];
  const trans = config.transport[area];
  const com = config.commercial[area];
  const med = config.medical[area];

  const liveMatch =
    lastLiveAnalysis && lastLiveAnalysis.area === area ? lastLiveAnalysis : null;

  const computedScore = price
    ? Math.round(
        Math.max(
          0,
          Math.min(100, (price.change + 10) * 2 + (100 - (risk?.overall ?? 30)) * 0.3 + 15),
        ),
      )
    : 50;
  const displayScore =
    typeof liveMatch?.compositeScore === 'number' ? Math.round(liveMatch.compositeScore) : computedScore;
  const scoreClass = displayScore >= 70 ? 'high' : displayScore >= 40 ? 'medium' : 'low';
  const riskClass =
    (risk?.overall ?? 0) >= 60 ? 'high' : (risk?.overall ?? 0) >= 30 ? 'medium' : 'low';

  const sectionOverviewHtml = `
    <div class="panel-section">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">
        <div>
          <h3 style="margin-bottom:2px">${escapeHtml(area || (isEn() ? 'Select an area' : 'エリアを選択'))}</h3>
          <div style="font-size:11px;color:var(--text-muted)">${escapeHtml(config.displayName)}</div>
        </div>
        ${area ? `<button type="button" class="rei-export-btn" id="export-insight-btn">📋 ${isEn() ? 'Copy' : 'コピー'}</button>` : ''}
      </div>
      <div class="score-card">
        <div class="score-value ${scoreClass}">${displayScore}</div>
        <div class="score-label">${isEn() ? 'Composite Investment Score' : '総合投資スコア'}</div>
        <div class="score-sublabel">/ 100${liveMatch ? (isEn() ? ' (MCP Live)' : ' (MCP実測)') : ''}</div>
      </div>
      ${liveMatch?.summary ? `<p style="font-size:11px;color:var(--text-muted);margin-top:8px;line-height:1.5">${escapeHtml(liveMatch.summary)}</p>` : ''}
      ${comparisonMode ? `<div style="margin-top:12px">${buildComparisonPanel()}</div>` : ''}
    </div>
  `;

  const sectionPriceHtml = price
    ? `
    <div class="panel-section">
      <h3>${isEn() ? 'Land Price & Trend' : '地価・トレンド'}</h3>
      <div class="price-info" style="margin:6px 0 8px">
        <div class="price-current">${(price.price / 10000).toFixed(1)}<span style="font-size:13px;color:var(--text-muted)"> ${isEn() ? '×10k ¥/㎡' : '万円/㎡'}</span></div>
        <div class="price-change ${price.change >= 0 ? 'up' : 'down'}">${price.change >= 0 ? '▲' : '▼'} ${Math.abs(price.change)}%</div>
      </div>
      ${buildTrendMiniChart(area)}
      ${buildPriceTrianglePanel(price.price)}
    </div>
  `
    : `
    <div class="panel-section">
      <h3>${isEn() ? 'Land Price & Trend' : '地価・トレンド'}</h3>
      <div style="font-size:12px;color:var(--text-muted)">
        ${isEn() ? 'Select a municipality on the map or sidebar to view detailed metrics.' : '地図上のマーカーまたは左側の市区町村リストからエリアを選択すると詳細が表示されます。'}
      </div>
    </div>
  `;

  const metricsRows: string[] = [];
  if (risk) {
    metricsRows.push(
      `<div><span style="color:var(--text-muted)">総合リスク:</span> <span class="risk-badge ${riskClass}">${risk.overall}/100</span> (浸水 ${risk.flood} / 震度 ${escapeHtml(risk.earthquake)})</div>`,
    );
  }
  if (flow) {
    metricsRows.push(
      `<div><span style="color:var(--text-muted)">人流:</span> 平日 ${flow.weekday.toLocaleString()}人/日・休日 ${flow.weekend.toLocaleString()}人/日</div>`,
    );
  }
  if (trans) {
    metricsRows.push(
      `<div><span style="color:var(--text-muted)">交通:</span> ${trans.stations}駅 / 日乗降 ${trans.dailyPassengers.toLocaleString()}人</div>`,
    );
  }
  if (com) {
    metricsRows.push(
      `<div><span style="color:var(--text-muted)">商業:</span> 施設 ${com.facilities} (モール ${com.malls}・CVS ${com.cvs})</div>`,
    );
  }
  if (med) {
    metricsRows.push(
      `<div><span style="color:var(--text-muted)">医療:</span> 施設 ${med.facilities} (病院 ${med.hospitals}・病床 ${med.beds.toLocaleString()})</div>`,
    );
  }
  if (school) {
    metricsRows.push(
      `<div><span style="color:var(--text-muted)">教育:</span> スコア ${school.score}/100・進学率 ${school.advancement}%</div>`,
    );
  }
  if (corp) {
    metricsRows.push(
      `<div><span style="color:var(--text-muted)">企業:</span> 事業所 ${corp.establishments.toLocaleString()}・大企業 ${corp.major}社</div>`,
    );
  }

  const sectionRiskAndActionsHtml = `
    <div class="panel-section">
      <h3>${isEn() ? 'Risk, Indicators & Actions' : 'リスク・周辺指標・アクション'}</h3>
      ${
        metricsRows.length > 0
          ? `<div style="display:flex;flex-direction:column;gap:6px;font-size:12px;margin-bottom:12px">${metricsRows.join('')}</div>`
          : `<div style="font-size:11px;color:var(--text-muted);margin-bottom:10px"><span id="show-examples-link" style="color:var(--accent);cursor:pointer;text-decoration:underline">${isEn() ? 'View quick examples →' : 'クイック事例を見る →'}</span></div>`
      }
      ${
        area
          ? `<div style="display:flex;flex-direction:column;gap:6px">
              <button type="button" class="btn-report" id="btn-generate-report">${isEn() ? 'Generate Report' : 'レポート生成'}</button>
              <button type="button" class="rei-export-btn" id="btn-ask-cashflow" style="justify-content:center">${isEn() ? 'Ask AI for Cashflow & Strategy' : 'AIに融資CF・投資戦略を相談'}</button>
            </div>`
          : ''
      }
    </div>
  `;

  panel.innerHTML = sectionOverviewHtml + sectionPriceHtml + sectionRiskAndActionsHtml;

  document.getElementById('export-insight-btn')?.addEventListener('click', () => {
    const text = area ? buildChatSummary(area) : panel.innerText;
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        const btn = document.getElementById('export-insight-btn');
        if (btn) {
          btn.textContent = '✓ コピー済';
          setTimeout(() => {
            btn.textContent = '📋 コピー';
          }, 1500);
        }
      })
      .catch(() => {});
  });

  document.getElementById('show-examples-link')?.addEventListener('click', () => {
    showQuickStartExamples();
  });

  document.getElementById('btn-generate-report')?.addEventListener('click', () => {
    if (area) void showReport(area);
  });

  document.getElementById('btn-ask-cashflow')?.addEventListener('click', () => {
    if (!area) return;
    sendChatFollowUp(
      `${config.displayName} ${area}について、公示地価・災害リスク・10年レバレッジキャッシュフローの観点で投資判断を整理してください。`,
    );
  });
}

function syncModelContext(reason: string, area = selectedArea): void {
  const config = pref();
  window.__mcpBridge
    ?.updateContext?.({
      reason,
      prefecture: config.displayName,
      prefectureKey: currentPrefecture,
      area: area || `${config.displayName}全体`,
      layer: currentLayer,
      mode: currentDashboardMode,
    })
    .catch(() => {});
}

function selectArea(name: string): void {
  const resolved = resolveAreaName(currentPrefecture, name) ?? name;
  selectedArea = resolved;
  updateInsightPanel(resolved);
  const sel = document.getElementById('area-select') as HTMLSelectElement | null;
  if (sel) sel.value = resolved;
  const center = pref().municipalities[resolved];
  if (center && map) {
    map.setView(center, 13);
  }
  syncModelContext('area_selected', resolved);
}

function rebuildAreaSelect(): void {
  const sel = document.getElementById('area-select') as HTMLSelectElement | null;
  if (!sel) return;
  const areas = Object.keys(pref().municipalities);
  sel.innerHTML = `<option value="">${isEn() ? 'Select an area...' : 'エリアを選択...'}</option>${areas
    .map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`)
    .join('')}`;
}

function switchPrefecture(key: string): void {
  if (!PREFECTURES[key]) return;
  currentPrefecture = key;
  selectedArea = '';
  const config = pref();
  map?.setView(config.center, config.zoom);

  if (!isLayerAvailable(currentLayer)) {
    currentLayer = 'land_price';
  }
  const prefSel = document.getElementById('pref-select') as HTMLSelectElement | null;
  if (prefSel && prefSel.value !== key) prefSel.value = key;

  renderLayerControl();
  switchLayer(currentLayer);
  rebuildAreaSelect();
  updateInsightPanel('');
}

async function runLiveAreaAnalysis(area: string): Promise<void> {
  if (!area) return;
  selectArea(area);
  if (!window.__mcpBridge?.connected) return;

  const btn = document.getElementById('btn-analyze') as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = isEn() ? 'Analyzing...' : '分析中...';
  }
  try {
    const raw = (await window.__mcpBridge.callServerTool('analyze_area', {
      prefecture: currentPrefecture,
      area,
    })) as McpToolCallResult | undefined;
    const sc = raw?.structuredContent;
    if (sc && typeof sc === 'object') {
      const overview = sc.overview as Record<string, unknown> | undefined;
      const scores = sc.scores as Record<string, unknown> | undefined;
      lastLiveAnalysis = {
        area,
        prefecture: currentPrefecture,
        summary:
          (typeof overview?.summary === 'string' && overview.summary) ||
          (typeof sc.summary === 'string' ? sc.summary : undefined),
        compositeScore:
          typeof scores?.compositeScore === 'number'
            ? scores.compositeScore
            : typeof sc.compositeScore === 'number'
              ? sc.compositeScore
              : undefined,
      };
      updateInsightPanel(area);
    }
  } catch {
    // 接続失敗時はローカルデータ表示を維持
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = isEn() ? 'Analyze Area' : 'エリアを分析';
    }
  }
}

async function showReport(area: string): Promise<void> {
  const overlay = document.getElementById('report-overlay');
  const content = document.getElementById('report-content');
  if (!overlay || !content) return;

  const config = pref();
  const price = config.landPrices[area];
  const risk = config.risk[area];

  let serverSummary = '';
  if (window.__mcpBridge?.connected) {
    content.innerHTML = `<button type="button" class="report-close" id="close-report">閉じる</button>
      <h1>${escapeHtml(config.displayName)} ${escapeHtml(area)} レポート生成中...</h1>
      <p style="font-size:12px;color:var(--text-muted)">MCP サーバーから最新レポートを取得しています。</p>`;
    overlay.classList.add('visible');
    document.getElementById('close-report')?.addEventListener('click', () => {
      overlay.classList.remove('visible');
    });

    try {
      const res = (await window.__mcpBridge.callServerTool('generate_area_report', {
        prefecture: currentPrefecture,
        area,
        purpose: 'investment',
      })) as McpToolCallResult | undefined;
      if (res && !res.isError) {
        const sc = res.structuredContent;
        if (sc && typeof sc.markdownReport === 'string') {
          serverSummary = sc.markdownReport.slice(0, 1200);
          if (Array.isArray(sc.riskHighlights) && sc.riskHighlights.length > 0) {
            serverSummary += `\n\nリスクハイライト:\n- ${sc.riskHighlights.map(String).join('\n- ')}`;
          }
        } else if (res.content?.[0]?.text) {
          serverSummary = res.content[0].text.slice(0, 1200);
        }
      } else {
        // Free tier fallback: call analyze_area so the report modal shows live metrics instead of a Pro error
        const areaRes = (await window.__mcpBridge.callServerTool('analyze_area', {
          prefecture: currentPrefecture,
          area,
        })) as McpToolCallResult | undefined;
        if (areaRes && !areaRes.isError) {
          const asc = areaRes.structuredContent;
          if (asc && typeof asc.summary === 'string') {
            const insights = Array.isArray(asc.keyInsights)
              ? asc.keyInsights.map((i) => `- ${String(i)}`).join('\n')
              : '';
            serverSummary = insights ? `${asc.summary}\n\n${insights}` : asc.summary;
          } else if (areaRes.content?.[0]?.text) {
            serverSummary = areaRes.content[0].text.slice(0, 1200);
          }
        }
      }
    } catch {
      // フォールバック表示へ
    }
  }

  content.innerHTML = `
    <button type="button" class="report-close" id="close-report">閉じる</button>
    <h1>${escapeHtml(config.displayName)} ${escapeHtml(area)} 不動産インテリジェンスレポート</h1>
    <p>生成日: ${new Date().toISOString().split('T')[0]}</p>
    ${serverSummary ? `<div style="margin:12px 0;padding:10px;border-radius:8px;background:var(--surface-2);font-size:12px;white-space:pre-wrap">${escapeHtml(serverSummary)}</div>` : ''}
    <hr>
    <h2>価格動向</h2>
    <table>
      <tr><th>指標</th><th>値</th></tr>
      <tr><td>平均地価</td><td>${price ? `${(price.price / 10000).toFixed(1)} 万円/㎡` : 'N/A'}</td></tr>
      <tr><td>変化率</td><td>${price ? `${price.change >= 0 ? '+' : ''}${price.change}%` : 'N/A'}</td></tr>
    </table>
    <h2>地価トレンド</h2>
    ${buildTrendMiniChart(area)}
    ${risk ? `<h2>災害リスク</h2><table><tr><th>種別</th><th>値</th></tr><tr><td>総合</td><td>${risk.overall}/100</td></tr><tr><td>浸水</td><td>${risk.flood}/100</td></tr><tr><td>想定震度</td><td>${escapeHtml(risk.earthquake)}</td></tr></table>` : ''}
    <hr>
    <p style="font-size:11px;color:var(--text-muted)">出典: 国土交通省 不動産価格情報 / 地価公示 / ハザードマップポータル / e-Stat</p>
  `;

  overlay.classList.add('visible');
  document.getElementById('close-report')?.addEventListener('click', () => {
    overlay.classList.remove('visible');
  });
}

const QUICK_EXAMPLES = [
  {
    icon: '📈',
    title: '東京都 新宿区の投資分析',
    desc: '商業集積と地価上昇・災害リスクのバランスを確認。',
    tag: '投資判断',
    prefecture: 'tokyo',
    area: '新宿区',
  },
  {
    icon: '🏭',
    title: '愛知県 名古屋市中区',
    desc: 'オフィス・商業・交通結節点としての需要スコアを確認。',
    tag: '法人需要',
    prefecture: 'aichi',
    area: '名古屋市中区',
  },
  {
    icon: '🏘️',
    title: '神奈川県 横浜市西区',
    desc: '教育・医療・生活インフラと地価動向をチェック。',
    tag: '住宅用途',
    prefecture: 'kanagawa',
    area: '横浜市西区',
  },
  {
    icon: '🌊',
    title: '大阪府 大阪市北区',
    desc: '梅田エリアの商業集積・人流・浸水リスクを比較。',
    tag: 'リスク分析',
    prefecture: 'osaka',
    area: '北区',
  },
  {
    icon: '🏪',
    title: '福岡県 福岡市博多区',
    desc: '博多エリアの人流・交通データで出店適性を確認。',
    tag: '店舗戦略',
    prefecture: 'fukuoka',
    area: '福岡市博多区',
  },
] as const;

function showQuickStartExamples(): void {
  const overlay = document.getElementById('report-overlay');
  const content = document.getElementById('report-content');
  if (!overlay || !content) return;

  const cards = QUICK_EXAMPLES.map(
    (ex, i) => `
    <div class="qs-card" data-idx="${i}" style="
      background:var(--bg-secondary);border:1px solid var(--border);border-radius:10px;
      padding:14px 16px;cursor:pointer;transition:border-color .2s,transform .15s;
      display:flex;gap:12px;align-items:flex-start;
    ">
      <span style="font-size:24px;line-height:1;flex-shrink:0">${ex.icon}</span>
      <div style="flex:1;min-width:0">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
          <strong style="font-size:13px">${escapeHtml(ex.title)}</strong>
          <span style="font-size:10px;background:var(--accent);color:#fff;border-radius:4px;padding:2px 6px;white-space:nowrap">${escapeHtml(ex.tag)}</span>
        </div>
        <p style="font-size:11px;color:var(--text-muted);margin:0;line-height:1.5">${escapeHtml(ex.desc)}</p>
      </div>
    </div>`,
  ).join('');

  content.innerHTML = `
    <button type="button" class="report-close" id="close-quickstart" style="position:absolute;top:14px;right:16px;background:none;border:none;font-size:20px;cursor:pointer;color:var(--text-muted)">✕</button>
    <h2 style="margin-bottom:4px;font-size:18px">クイックスタート</h2>
    <p style="font-size:12px;color:var(--text-muted);margin-bottom:16px">
      不動産投資・仕入・出店判断ですぐに試せる代表的な検証エリアです。
    </p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;max-height:60vh;overflow-y:auto;padding-right:4px">
      ${cards}
    </div>
    <div style="margin-top:16px;display:flex;justify-content:space-between;align-items:center">
      <button type="button" id="qs-dismiss-forever" style="font-size:11px;background:none;border:none;color:var(--text-muted);cursor:pointer;text-decoration:underline;padding:0">
        次回から表示しない
      </button>
      <button type="button" id="close-quickstart-btn" class="btn-report" style="padding:6px 18px;font-size:12px">
        閉じる
      </button>
    </div>
  `;

  overlay.classList.add('visible');

  content.querySelectorAll('.qs-card').forEach((card) => {
    const el = card as HTMLElement;
    el.addEventListener('mouseenter', () => {
      el.style.borderColor = 'var(--accent)';
      el.style.transform = 'translateY(-2px)';
    });
    el.addEventListener('mouseleave', () => {
      el.style.borderColor = 'var(--border)';
      el.style.transform = '';
    });
    el.addEventListener('click', () => {
      const idx = Number(el.dataset.idx);
      const ex = QUICK_EXAMPLES[idx];
      if (!ex) return;
      safeSetItem('rei-seen', '1');
      overlay.classList.remove('visible');

      const sel = document.getElementById('pref-select') as HTMLSelectElement | null;
      if (sel && sel.value !== ex.prefecture) {
        switchPrefecture(ex.prefecture);
      }
      selectArea(ex.area);
    });
  });

  const close = () => overlay.classList.remove('visible');
  document.getElementById('close-quickstart')?.addEventListener('click', close);
  document.getElementById('close-quickstart-btn')?.addEventListener('click', close);
  document.getElementById('qs-dismiss-forever')?.addEventListener('click', () => {
    safeSetItem('rei-seen', '1');
    overlay.classList.remove('visible');
  });
}

function initSearchPanel(): void {
  const panel = document.getElementById('search-panel');
  if (!panel) return;

  panel.innerHTML = `
    <div class="panel-section">
      <h3>${isEn() ? 'Prefecture' : '都道府県'}</h3>
      <div class="form-group">
        <select id="pref-select">
          ${Object.entries(PREFECTURES)
            .map(
              ([k, v]) =>
                `<option value="${escapeHtml(k)}" ${k === currentPrefecture ? 'selected' : ''}>${escapeHtml(v.displayName)}</option>`,
            )
            .join('')}
        </select>
      </div>
    </div>

    <div class="panel-section">
      <h3>${isEn() ? 'Area Search' : 'エリア検索'}</h3>
      <div class="form-group">
        <label>${isEn() ? 'Municipality' : '市区町村'}</label>
        <select id="area-select">
          <option value="">${isEn() ? 'Select an area...' : 'エリアを選択...'}</option>
          ${Object.keys(pref().municipalities)
            .map((a) => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`)
            .join('')}
        </select>
      </div>
    </div>

    <div class="panel-section">
      <div class="switch-row">
        <label>${isEn() ? 'Compare Prefectures' : '都道府県比較モード'}</label>
        <div class="switch ${comparisonMode ? 'on' : ''}" id="comparison-toggle"></div>
      </div>
    </div>

    <button type="button" class="btn-primary" id="btn-analyze">${isEn() ? 'Analyze Area' : 'エリアを分析'}</button>
    <button type="button" class="btn-report" id="btn-quickstart" style="margin-top:8px">${isEn() ? 'Quick Start Examples' : 'クイックスタートを開く'}</button>
  `;

  document.getElementById('pref-select')?.addEventListener('change', (e) => {
    switchPrefecture((e.target as HTMLSelectElement).value);
  });

  document.getElementById('area-select')?.addEventListener('change', (e) => {
    const area = (e.target as HTMLSelectElement).value;
    if (area) selectArea(area);
  });

  document.getElementById('comparison-toggle')?.addEventListener('click', () => {
    applyMode(comparisonMode ? 'investment' : 'comparison');
  });

  document.getElementById('btn-analyze')?.addEventListener('click', () => {
    const area = (document.getElementById('area-select') as HTMLSelectElement | null)?.value;
    if (area) void runLiveAreaAnalysis(area);
  });

  document.getElementById('btn-quickstart')?.addEventListener('click', () => {
    showQuickStartExamples();
  });
}

function initReportOverlay(): void {
  if (document.getElementById('report-overlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'report-overlay';
  overlay.innerHTML = '<div id="report-content"></div>';
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.classList.remove('visible');
  });
}

function applyTargetState(target?: MapInitialTarget): void {
  if (!target) return;
  const nextPref = normalizePrefKey(target.prefecture) ?? inferPrefKeyFromArea(target.area);
  if (nextPref && nextPref !== currentPrefecture) {
    switchPrefecture(nextPref);
  }
  if (isValidLayer(target.layer)) {
    switchLayer(target.layer);
  }
  const area = resolveAreaName(currentPrefecture, target.area);
  if (area) {
    selectArea(area);
  }
}

function handleToolPayload(detail: Record<string, unknown> | null | undefined): void {
  if (!detail || typeof detail !== 'object') return;
  const target: MapInitialTarget = {
    prefecture:
      (typeof detail.prefKey === 'string' ? detail.prefKey : undefined) ??
      (typeof detail.prefecture === 'string' ? detail.prefecture : undefined),
    area:
      (typeof detail.area === 'string' ? detail.area : undefined) ??
      (typeof detail.city === 'string' ? detail.city : undefined) ??
      (typeof detail.address === 'string' ? detail.address : undefined),
    layer: typeof detail.layer === 'string' ? detail.layer : undefined,
  };
  applyTargetState(target);
}

function bindGlobalToolListeners(): void {
  if (listenersBound) return;
  listenersBound = true;

  window.addEventListener('mcp-tool-input', ((ev: Event) => {
    handleToolPayload((ev as CustomEvent<Record<string, unknown>>).detail);
  }) as EventListener);

  window.addEventListener('mcp-tool-data', ((ev: Event) => {
    handleToolPayload((ev as CustomEvent<Record<string, unknown>>).detail);
  }) as EventListener);
}

export function initDashboardCore(initialTarget?: MapInitialTarget): void {
  if (window.parent !== window) {
    document.body.classList.add('in-iframe');
  }

  // Clean up any previous Leaflet instances when MapView remounts
  if (map) {
    map.remove();
    map = null;
    activeTileLayer = null;
    currentOverlayGroup = null;
  }
  if (mapSecondary) {
    mapSecondary.remove();
    mapSecondary = null;
    activeSecondaryTileLayer = null;
    secondaryOverlayGroup = null;
  }

  const normalizedInitialPref =
    normalizePrefKey(initialTarget?.prefecture) ?? inferPrefKeyFromArea(initialTarget?.area);
  if (normalizedInitialPref) {
    currentPrefecture = normalizedInitialPref;
  }
  if (isValidLayer(initialTarget?.layer)) {
    currentLayer = initialTarget.layer;
  }

  if (colorSchemeMql && colorSchemeHandler) {
    colorSchemeMql.removeEventListener('change', colorSchemeHandler);
  }
  if (window.matchMedia) {
    colorSchemeMql = window.matchMedia('(prefers-color-scheme: light)');
    colorSchemeHandler = () => {
      if (map) applyTileLayer(map, false);
      if (mapSecondary) applyTileLayer(mapSecondary, true);
    };
    colorSchemeMql.addEventListener('change', colorSchemeHandler);
  }
  themeObserver?.disconnect();
  themeObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.attributeName === 'data-theme') {
        if (map) applyTileLayer(map, false);
        if (mapSecondary) applyTileLayer(mapSecondary, true);
      }
    });
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  // Mobile drawer toggles
  const filterBtn = document.getElementById('mobile-filter-toggle');
  const insightBtn = document.getElementById('mobile-insight-toggle');
  const backdrop = document.getElementById('mobile-backdrop');
  const searchPanel = document.getElementById('search-panel');
  const insightPanel = document.getElementById('insight-panel');

  const closeDrawers = () => {
    searchPanel?.classList.remove('visible');
    insightPanel?.classList.remove('visible');
    backdrop?.classList.remove('visible');
  };

  filterBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    insightPanel?.classList.remove('visible');
    searchPanel?.classList.toggle('visible');
    backdrop?.classList.toggle('visible', Boolean(searchPanel?.classList.contains('visible')));
  });

  insightBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    searchPanel?.classList.remove('visible');
    insightPanel?.classList.toggle('visible');
    backdrop?.classList.toggle('visible', Boolean(insightPanel?.classList.contains('visible')));
  });

  backdrop?.addEventListener('click', closeDrawers);

  initSearchPanel();
  map = createLeafletMap('map-container', currentPrefecture);
  renderCurrentLayer();
  renderLayerControl();
  renderLegend();
  initReportOverlay();
  renderModeToggle();
  updateInsightPanel('');
  bindGlobalToolListeners();

  // Apply URL query or tool-provided target
  const params = new URLSearchParams(window.location.search);
  const urlMode = params.get('mode');
  if (urlMode === 'comparison') {
    applyMode('comparison');
  }
  const urlPref = params.get('prefecture');
  const urlArea = params.get('area');
  const urlLayer = params.get('layer');
  applyTargetState({
    prefecture: urlPref ?? initialTarget?.prefecture,
    area: urlArea ? decodeURIComponent(urlArea) : initialTarget?.area,
    layer: urlLayer ?? initialTarget?.layer,
  });

  const inIframe = typeof window !== 'undefined' && window.parent !== window;
  if (!inIframe && !initialTarget?.area && !urlArea && !safeGetItem('rei-seen')) {
    setTimeout(() => {
      if (!document.body.classList.contains('rei-inline-mode') && document.getElementById('app')) {
        showQuickStartExamples();
      }
    }, 350);
  }
}
