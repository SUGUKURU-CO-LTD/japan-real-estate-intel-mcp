import type { WidgetConfig } from '../types';

export const checkZoningWidget: WidgetConfig = {
  toolName: 'check_zoning',
  title: '用途地域・建築法規チェック',
  titleEn: 'Zoning & Compliance Audit',
  icon: '🏗️',
  summaryPath: 'summary',
  badgePath: 'primaryZoneType',
  kpis: [
    { label: '法定建蔽率', labelEn: 'Max Coverage', path: 'legalMaxCoverageRatio', format: 'percent' },
    { label: '法定容積率', labelEn: 'Max FAR', path: 'legalMaxFloorAreaRatio', format: 'percent' },
    { label: '計画建蔽率', labelEn: 'Planned Coverage', path: 'complianceAudit.proposedCoverageRatio', format: 'percent' },
    { label: '計画容積率', labelEn: 'Planned FAR', path: 'complianceAudit.proposedFloorAreaRatio', format: 'percent' },
  ],
  lists: [
    {
      label: '用途地域サンプル',
      labelEn: 'Zoning Records',
      path: 'records',
      itemFormatter: (item) => {
        const r = item as {
          city?: string;
          district?: string;
          zone_type?: string;
          coverage_ratio?: number;
          floor_area_ratio?: number;
        };
        return `${r.city ?? ''} ${r.district ?? ''}: ${r.zone_type ?? ''} (${r.coverage_ratio ?? '—'}%/${r.floor_area_ratio ?? '—'}%)`;
      },
      limit: 5,
    },
    { label: '最適化アドバイス', labelEn: 'Optimization Tips', path: 'complianceAudit.optimizationTipsJa', limit: 4 },
  ],
};
