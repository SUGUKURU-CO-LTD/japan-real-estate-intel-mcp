import { getLoader, listAvailable } from '../data-loaders/index.js';
import {
  resolvePrefecture,
  getPrefectureDisplayName,
  isKnownPrefecture,
} from '../prefecture/resolver.js';
import { getCitySearchKeywords } from '../prefecture/location-normalizer.js';

const MAX_SUGGESTIONS = 20;
const PREFECTURE_ALIASES: Record<string, string[]> = {
  愛知県: ['aichi', 'あいち', 'アイチ', 'nagoya', 'jp-23'],
  東京都: ['tokyo', 'とうきょう', 'トウキョウ', 'jp-13'],
  大阪府: ['osaka', 'おおさか', 'オオサカ', 'jp-27'],
  福岡県: ['fukuoka', 'ふくおか', 'フクオカ', 'hakata', 'jp-40'],
  北海道: ['hokkaido', 'ほっかいどう', 'ホッカイドウ', 'sapporo', 'jp-01'],
  神奈川県: ['kanagawa', 'かながわ', 'カナガワ', 'yokohama', 'jp-14'],
  京都府: ['kyoto', 'きょうと', 'キョウト', 'jp-26'],
  兵庫県: ['hyogo', 'ひょうご', 'ヒョウゴ', 'kobe', 'jp-28'],
  埼玉県: ['saitama', 'さいたま', 'サイタマ', 'omiya', 'jp-11'],
  千葉県: ['chiba', 'ちば', 'チバ', 'jp-12'],
};

const READING_ALIASES: Record<string, string[]> = {
  名古屋市中村区: ['なごやしなかむらく', 'ナゴヤシナカムラク', 'nagoya nakamura'],
  名古屋市中区: ['なごやしなかく', 'ナゴヤシナカク', 'nagoya naka'],
  名古屋市東区: ['なごやしひがしく', 'ナゴヤシヒガシク', 'nagoya higashi'],
  名古屋市千種区: ['なごやしちくさく', 'ナゴヤシチクサク', 'nagoya chikusa'],
  名古屋市名東区: ['なごやしめいとうく', 'ナゴヤシメイトウク', 'nagoya meito'],
  新宿区: ['しんじゅくく', 'シンジュクク', 'shinjuku'],
  渋谷区: ['しぶやく', 'シブヤク', 'shibuya'],
  世田谷区: ['せたがやく', 'セタガヤク', 'setagaya'],
  大阪市北区: ['おおさかしきたく', 'オオサカシキタク', 'osaka kita'],
  大阪市中央区: ['おおさかしちゅうおうく', 'オオサカシチュウオウク', 'osaka chuo'],
  横浜市西区: ['よこはましにしく', 'ヨコハマシニシク', 'yokohama nishi'],
  福岡市博多区: ['ふくおかしはかたく', 'フクオカシハカタク', 'fukuoka hakata'],
};

const ALL_PREFECTURE_NAMES: string[] = (() => {
  const keys = listAvailable();
  const names: string[] = [];
  for (const key of keys) {
    names.push(getPrefectureDisplayName(key));
  }
  return names.sort();
})();

function normalize(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-_]+/g, '');
}

function prefixMatch(
  candidates: string[],
  partial: string,
  aliases: Record<string, string[]> = {},
): string[] {
  const normalized = normalize(partial);
  if (!normalized) return candidates.slice(0, MAX_SUGGESTIONS);
  return candidates
    .filter((c) => {
      const candidate = normalize(c);
      if (candidate.startsWith(normalized) || candidate.includes(normalized)) return true;
      return (aliases[c] ?? []).some((alias) => {
        const normalizedAlias = normalize(alias);
        return normalizedAlias.startsWith(normalized) || normalizedAlias.includes(normalized);
      });
    })
    .slice(0, MAX_SUGGESTIONS);
}

export function completePrefecture(value: string | undefined): string[] {
  const raw = value ?? '';
  const lastToken = raw.split(',').pop()?.trim() ?? raw;
  return prefixMatch(ALL_PREFECTURE_NAMES, lastToken, PREFECTURE_ALIASES);
}

export function completeArea(
  value: string | undefined,
  context?: { arguments?: Record<string, string> },
): string[] {
  const prefInput = context?.arguments?.prefecture;
  const prefKey = resolvePrefecture(prefInput);
  if (!isKnownPrefecture(prefKey)) return [];
  const loader = getLoader(prefKey);
  const cities = loader.getCities();
  const mergedAliases: Record<string, string[]> = {};
  for (const city of cities) {
    const kws = [...(READING_ALIASES[city] ?? []), ...getCitySearchKeywords(prefKey, city)];
    if (kws.length > 0) mergedAliases[city] = kws;
  }
  return prefixMatch(cities, value ?? '', mergedAliases);
}
