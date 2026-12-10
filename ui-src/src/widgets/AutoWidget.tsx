import { formatValue, getByPath, type FieldFormat, type WidgetConfig } from './types';
import { getUiStrings, type UiLocale } from '../utils/i18n';

export function toneClass(
  tone: WidgetConfig['kpis'][number]['tone'],
  value: unknown,
  format?: FieldFormat,
): string {
  if (tone === 'neutral' || tone === undefined || typeof value !== 'number') return '';
  if (format === 'percent') {
    if (tone === 'good-high') return value >= 2 ? 'tone-good' : value >= 0 ? 'tone-mid' : 'tone-bad';
    return value <= 10 ? 'tone-good' : value <= 25 ? 'tone-mid' : 'tone-bad';
  }
  if (format === 'number') {
    if (tone === 'good-high') return value >= 1.5 ? 'tone-good' : value >= 1.0 ? 'tone-mid' : 'tone-bad';
    return value <= 0 ? 'tone-good' : value <= 1.0 ? 'tone-mid' : 'tone-bad';
  }
  if (format === 'currency-jpy') {
    if (tone === 'good-high') return value > 0 ? 'tone-good' : value === 0 ? 'tone-mid' : 'tone-bad';
    return value <= 0 ? 'tone-good' : 'tone-bad';
  }
  if (tone === 'good-high') return value >= 70 ? 'tone-good' : value >= 40 ? 'tone-mid' : 'tone-bad';
  return value <= 30 ? 'tone-good' : value <= 60 ? 'tone-mid' : 'tone-bad';
}

export function AutoWidget({
  config,
  data,
  locale = 'ja',
}: {
  config: WidgetConfig;
  data: Record<string, unknown>;
  locale?: UiLocale;
}) {
  const strings = getUiStrings(locale);
  const title = locale === 'en' ? (config.titleEn ?? config.title) : config.title;

  if (data.__isError === true) {
    return (
      <div className="rei-widget rei-widget-error" role="alert">
        <div className="rei-widget-header">
          <span className="rei-widget-icon">⚠️</span>
          <h3>
            {title} — {strings.errorTitleSuffix}
          </h3>
        </div>
        <p className="rei-widget-error-text">
          {String(data.errorMessage ?? strings.toolErrorFallback)}
        </p>
      </div>
    );
  }

  const summary = config.summaryPath
    ? (getByPath(data, config.summaryPath) as string | undefined)
    : undefined;
  const badge = config.badgePath
    ? (getByPath(data, config.badgePath) as string | undefined)
    : undefined;

  return (
    <div className="rei-widget">
      <div className="rei-widget-header">
        <span className="rei-widget-icon">{config.icon}</span>
        <h3>{title}</h3>
        {badge && <span className="rei-widget-badge">{badge}</span>}
      </div>

      {summary && <p className="rei-widget-summary">{summary}</p>}

      {config.kpis.length > 0 && (
        <div className="rei-widget-kpis">
          {config.kpis.map((kpi) => {
            const value = getByPath(data, kpi.path);
            return (
              <div className="rei-widget-kpi" key={kpi.path}>
                <span className="rei-widget-kpi-label">
                  {locale === 'en' && kpi.labelEn ? kpi.labelEn : kpi.label}
                </span>
                <span className={`rei-widget-kpi-value ${toneClass(kpi.tone, value, kpi.format)}`}>
                  {formatValue(value, kpi.format)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {config.lists?.map((list) => {
        const raw = getByPath(data, list.path);
        if (!Array.isArray(raw) || raw.length === 0) return null;
        const items = list.limit ? raw.slice(0, list.limit) : raw;
        return (
          <div className="rei-widget-list" key={list.path}>
            <span className="rei-widget-list-label">
              {locale === 'en' && list.labelEn ? list.labelEn : list.label}
            </span>
            <ul>
              {items.map((item, i) => (
                <li key={i}>{list.itemFormatter ? list.itemFormatter(item) : String(item)}</li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
