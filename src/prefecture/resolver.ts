import { InvalidPrefectureError } from '../errors.js';

const PREFECTURE_KEYS: Record<string, string> = {
  愛知県: 'aichi',
  愛知: 'aichi',
  aichi: 'aichi',
  'aichi-ken': 'aichi',
  'aichi prefecture': 'aichi',
  'jp-23': 'aichi',
  jp23: 'aichi',

  東京都: 'tokyo',
  東京: 'tokyo',
  tokyo: 'tokyo',
  'tokyo-to': 'tokyo',
  'tokyo prefecture': 'tokyo',
  'tokyo metropolis': 'tokyo',
  'jp-13': 'tokyo',
  jp13: 'tokyo',

  大阪府: 'osaka',
  大阪: 'osaka',
  osaka: 'osaka',
  'osaka-fu': 'osaka',
  'osaka prefecture': 'osaka',
  'jp-27': 'osaka',
  jp27: 'osaka',

  福岡県: 'fukuoka',
  福岡: 'fukuoka',
  fukuoka: 'fukuoka',
  'fukuoka-ken': 'fukuoka',
  'fukuoka prefecture': 'fukuoka',
  'jp-40': 'fukuoka',
  jp40: 'fukuoka',

  北海道: 'hokkaido',
  hokkaido: 'hokkaido',
  'hokkaido prefecture': 'hokkaido',
  'jp-01': 'hokkaido',
  jp01: 'hokkaido',

  神奈川県: 'kanagawa',
  神奈川: 'kanagawa',
  kanagawa: 'kanagawa',
  'kanagawa-ken': 'kanagawa',
  'kanagawa prefecture': 'kanagawa',
  'jp-14': 'kanagawa',
  jp14: 'kanagawa',

  京都府: 'kyoto',
  京都: 'kyoto',
  kyoto: 'kyoto',
  'kyoto-fu': 'kyoto',
  'kyoto prefecture': 'kyoto',
  'jp-26': 'kyoto',
  jp26: 'kyoto',

  兵庫県: 'hyogo',
  兵庫: 'hyogo',
  hyogo: 'hyogo',
  'hyogo-ken': 'hyogo',
  'hyogo prefecture': 'hyogo',
  'jp-28': 'hyogo',
  jp28: 'hyogo',

  埼玉県: 'saitama',
  埼玉: 'saitama',
  saitama: 'saitama',
  'saitama-ken': 'saitama',
  'saitama prefecture': 'saitama',
  'jp-11': 'saitama',
  jp11: 'saitama',

  千葉県: 'chiba',
  千葉: 'chiba',
  chiba: 'chiba',
  'chiba-ken': 'chiba',
  'chiba prefecture': 'chiba',
  'jp-12': 'chiba',
  jp12: 'chiba',
};

const DISPLAY_NAMES: Record<string, string> = {
  aichi: '愛知県',
  tokyo: '東京都',
  osaka: '大阪府',
  fukuoka: '福岡県',
  hokkaido: '北海道',
  kanagawa: '神奈川県',
  kyoto: '京都府',
  hyogo: '兵庫県',
  saitama: '埼玉県',
  chiba: '千葉県',
};

const ALL_JAPAN_PREFECTURES_JA = [
  '北海道',
  '青森県',
  '岩手県',
  '宮城県',
  '秋田県',
  '山形県',
  '福島県',
  '茨城県',
  '栃木県',
  '群馬県',
  '埼玉県',
  '千葉県',
  '東京都',
  '神奈川県',
  '新潟県',
  '富山県',
  '石川県',
  '福井県',
  '山梨県',
  '長野県',
  '岐阜県',
  '静岡県',
  '愛知県',
  '三重県',
  '滋賀県',
  '京都府',
  '大阪府',
  '兵庫県',
  '奈良県',
  '和歌山県',
  '鳥取県',
  '島根県',
  '岡山県',
  '広島県',
  '山口県',
  '徳島県',
  '香川県',
  '愛媛県',
  '高知県',
  '福岡県',
  '佐賀県',
  '長崎県',
  '熊本県',
  '大分県',
  '宮崎県',
  '鹿児島県',
  '沖縄県',
] as const;

const DEFAULT_PREFECTURE = 'aichi';

function foldPrefectureString(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function resolvePrefecture(input: string | undefined | null): string {
  if (input == null) return DEFAULT_PREFECTURE;
  const trimmed = input.trim();
  if (trimmed === '') return DEFAULT_PREFECTURE;

  if (PREFECTURE_KEYS[trimmed]) return PREFECTURE_KEYS[trimmed];

  const folded = foldPrefectureString(trimmed);
  if (PREFECTURE_KEYS[folded]) return PREFECTURE_KEYS[folded];

  // Handle variants like "Tokyo, Japan" or "Osaka-fu, Japan"
  const withoutJapan = folded.replace(/,?\s*japan$/, '').trim();
  if (PREFECTURE_KEYS[withoutJapan]) return PREFECTURE_KEYS[withoutJapan];

  return folded;
}

/**
 * Extracts a Japanese prefecture name (supported or unsupported) embedded inside
 * a free-form address/area string (e.g. "東京都港区六本木" -> "東京都",
 * "沖縄県那覇市" -> "沖縄県", "Shinjuku, Tokyo" -> "tokyo").
 */
export function extractPrefectureFromText(text: string | undefined | null): string | undefined {
  if (!text) return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;

  for (const pref of ALL_JAPAN_PREFECTURES_JA) {
    if (trimmed.includes(pref)) {
      return pref;
    }
  }

  const folded = foldPrefectureString(trimmed);
  // Check supported prefectures first so e.g. "Fukushima-ku, Osaka" resolves to Osaka
  const supportedEnglishPatterns: Array<[RegExp, string]> = [
    [/\btokyo(?:-to|\s+prefecture|\s+metropolis)?\b/, 'tokyo'],
    [/\bosaka(?:-fu|\s+prefecture)?\b/, 'osaka'],
    [/\baichi(?:-ken|\s+prefecture)?\b/, 'aichi'],
    [/\bfukuoka(?:-ken|\s+prefecture)?\b/, 'fukuoka'],
    [/\bhokkaido(?:\s+prefecture)?\b/, 'hokkaido'],
    [/\bkanagawa(?:-ken|\s+prefecture)?\b/, 'kanagawa'],
    [/\bkyoto(?:-fu|\s+prefecture)?\b/, 'kyoto'],
    [/\bhyogo(?:-ken|\s+prefecture)?\b/, 'hyogo'],
    [/\bsaitama(?:-ken|\s+prefecture)?\b/, 'saitama'],
    [/\bchiba(?:-ken|\s+prefecture)?\b/, 'chiba'],
  ];
  for (const [pattern, key] of supportedEnglishPatterns) {
    if (pattern.test(folded)) return key;
  }

  // Also detect unsupported Japanese prefectures in English (e.g. "Naha, Okinawa", "Hiroshima, Japan")
  // Guard "fukushima" against Osaka's "Fukushima-ku" / "Fukushima Ward".
  const unsupportedEnglishPatterns: Array<[RegExp, string]> = [
    [/\bokinawa(?:-ken|\s+prefecture)?\b/, 'okinawa'],
    [/\bmiyagi(?:-ken|\s+prefecture)?\b/, 'miyagi'],
    [/\bhiroshima(?:-ken|\s+prefecture)?\b/, 'hiroshima'],
    [/\bshizuoka(?:-ken|\s+prefecture)?\b/, 'shizuoka'],
    [/\bnagano(?:-ken|\s+prefecture)?\b/, 'nagano'],
    [/\bniigata(?:-ken|\s+prefecture)?\b/, 'niigata'],
    [/\bnara(?:-ken|\s+prefecture)?\b/, 'nara'],
    [/\bshiga(?:-ken|\s+prefecture)?\b/, 'shiga'],
    [/\bmie(?:-ken|\s+prefecture)?\b/, 'mie'],
    [/\bgifu(?:-ken|\s+prefecture)?\b/, 'gifu'],
    [/\bibaraki(?:-ken|\s+prefecture|(?!-?shi\b|\s+city\b))\b/, 'ibaraki'],
    [/\btochigi(?:-ken|\s+prefecture)?\b/, 'tochigi'],
    [/\bgunma(?:-ken|\s+prefecture)?\b/, 'gunma'],
    [/\bfukushima(?:-ken|\s+prefecture)?(?!-?ku\b|\s+ward\b)\b/, 'fukushima'],
    [/\baomori(?:-ken|\s+prefecture)?\b/, 'aomori'],
    [/\biwate(?:-ken|\s+prefecture)?\b/, 'iwate'],
    [/\bakita(?:-ken|\s+prefecture)?\b/, 'akita'],
    [/\byamagata(?:-ken|\s+prefecture)?\b/, 'yamagata'],
    [/\btoyama(?:-ken|\s+prefecture)?\b/, 'toyama'],
    [/\bishikawa(?:-ken|\s+prefecture)?\b/, 'ishikawa'],
    [/\bfukui(?:-ken|\s+prefecture)?\b/, 'fukui'],
    [/\byamanashi(?:-ken|\s+prefecture)?\b/, 'yamanashi'],
    [/\bwakayama(?:-ken|\s+prefecture)?\b/, 'wakayama'],
    [/\btottori(?:-ken|\s+prefecture)?\b/, 'tottori'],
    [/\bshimane(?:-ken|\s+prefecture)?\b/, 'shimane'],
    [/\bokayama(?:-ken|\s+prefecture)?\b/, 'okayama'],
    [/\byamaguchi(?:-ken|\s+prefecture)?\b/, 'yamaguchi'],
    [/\btokushima(?:-ken|\s+prefecture)?\b/, 'tokushima'],
    [/\bkagawa(?:-ken|\s+prefecture)?\b/, 'kagawa'],
    [/\behime(?:-ken|\s+prefecture)?\b/, 'ehime'],
    [/\bkochi(?:-ken|\s+prefecture)?\b/, 'kochi'],
    [/\bsaga(?:-ken|\s+prefecture)?\b/, 'saga'],
    [/\bnagasaki(?:-ken|\s+prefecture)?\b/, 'nagasaki'],
    [/\bkumamoto(?:-ken|\s+prefecture)?\b/, 'kumamoto'],
    [/\boita(?:-ken|\s+prefecture)?\b/, 'oita'],
    [/\bmiyazaki(?:-ken|\s+prefecture)?\b/, 'miyazaki'],
    [/\bkagoshima(?:-ken|\s+prefecture)?\b/, 'kagoshima'],
  ];
  for (const [pattern, key] of unsupportedEnglishPatterns) {
    if (pattern.test(folded)) return key;
  }

  return undefined;
}

export function getPrefectureDisplayName(key: string): string {
  return DISPLAY_NAMES[key] ?? key;
}

export function isKnownPrefecture(key: string): boolean {
  return key in DISPLAY_NAMES;
}

export function assertSupportedPrefecture(input: string | undefined | null): string {
  const key = resolvePrefecture(input);
  if (!isKnownPrefecture(key)) {
    throw new InvalidPrefectureError(input?.trim() || key);
  }
  return key;
}
