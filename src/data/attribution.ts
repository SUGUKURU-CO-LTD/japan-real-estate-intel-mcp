export const SNAPSHOT_DATE = '2025-12-01';

const PREFECTURE_SPECIFIC_SOURCES: Record<string, string> = {
  aichi: ', 愛知県教育委員会, 愛知県警察, 愛知県オープンデータ',
  愛知県: ', 愛知県教育委員会, 愛知県警察, 愛知県オープンデータ',
};

export function buildAttribution(prefecture?: string): string {
  const key = prefecture?.trim().toLowerCase() ?? '';
  const extra = PREFECTURE_SPECIFIC_SOURCES[key] ?? (key ? ', 各自治体オープンデータ' : ', 各都道府県オープンデータ');
  return (
    `出典: 国土交通省 不動産価格情報 / 地価公示 / ハザードマップポータル / PLATEAU / 全国うごき統計, ` +
    `総務省統計局 e-Stat（事業所統計・人口統計）${extra}. ` +
    `取得日: ${SNAPSHOT_DATE}. ` +
    `投資判断・契約判断には専門家へのご相談を併せてお願いします。`
  );
}

export const ATTRIBUTION = buildAttribution();
