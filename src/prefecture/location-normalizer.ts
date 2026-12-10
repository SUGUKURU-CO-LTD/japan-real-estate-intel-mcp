/**
 * Smart location normalization across all 10 supported Japanese prefectures.
 *
 * Solves three real-world failure modes observed in production & directory reviews:
 * 1. English / Romaji city & ward names ("Shinjuku", "Shibuya-ku", "Umeda", "Sakae")
 *    previously failed exact Japanese substring matching and returned 0/100 scores.
 * 2. Famous Japanese commercial districts / hubs ("六本木", "栄", "梅田", "天神", "三宮",
 *    "すすきの") previously failed municipality lookup.
 * 3. Omitted `prefecture` (defaulted by Zod to "愛知県") previously caused non-Aichi
 *    queries like `{ area: "渋谷区" }` or `{ address: "東京都港区六本木" }` to search
 *    inside Aichi Prefecture instead of inferring the real prefecture.
 */
import { getLoader, listAvailable } from '../data-loaders/registry.js';
import {
  assertSupportedPrefecture,
  extractPrefectureFromText,
  getPrefectureDisplayName,
} from './resolver.js';

export interface ResolvedLocation {
  prefKey: string;
  prefDisplay: string;
  /** Canonical municipality name matching loader datasets, or cleaned original input if unmatched. */
  area: string;
  /** True when `area` matched a known municipality/alias in `prefKey`. */
  matched: boolean;
  /** True when `prefKey` was automatically inferred from `area` / `address`. */
  prefectureInferred: boolean;
  /** Representative municipalities available in `prefKey` (useful for helpful fallback hints). */
  sampleCities: string[];
}

interface AliasRule {
  /** Normalized lowercase Romaji or Japanese district/station aliases. */
  aliases: string[];
  /** Canonical municipality name used in that prefecture's dataset. */
  city: string;
}

/**
 * Per-prefecture Romaji city names and famous Japanese district/station aliases.
 * Canonical `city` values match each prefecture's `land_price.csv` / `geocodeMap`.
 */
const PREF_CITY_ALIASES: Record<string, AliasRule[]> = {
  tokyo: [
    { aliases: ['chiyoda', 'tokyostation', 'marunouchi', 'otemachi', 'akihabara', 'kanda', 'yurakucho', 'nagatacho', '東京駅', '丸の内', '大手町', '秋葉原', '神田', '有楽町', '麹町', '飯田橋'], city: '千代田区' },
    { aliases: ['chuo', 'ginza', 'nihonbashi', 'nihombashi', 'tsukiji', 'kachidoki', 'tsukishima', 'kyobashi', '銀座', '日本橋', '築地', '勝どき', '月島', '京橋', '人形町'], city: '中央区' },
    { aliases: ['minato', 'roppongi', 'akasaka', 'aoyama', 'azabu', 'azabujuban', 'shinbashi', 'shimbashi', 'hamamatsucho', 'tamachi', 'odaiba', 'toranomon', 'shirokane', 'omotesando', '六本木', '赤坂', '青山', '麻布', '麻布十番', '新橋', '浜松町', '田町', '虎ノ門', '白金', '表参道', 'お台場', '芝浦'], city: '港区' },
    { aliases: ['shinjuku', 'kabukicho', 'nishishinjuku', 'takadanobaba', 'kagurazaka', 'yotsuya', '西新宿', '歌舞伎町', '高田馬場', '神楽坂', '四谷'], city: '新宿区' },
    { aliases: ['shibuya', 'ebisu', 'harajuku', 'daikanyama', 'yoyogi', 'sendagaya', 'sasazuka', 'hiroo', '恵比寿', '原宿', '代官山', '代々木', '千駄ヶ谷', '広尾', '幡ヶ谷'], city: '渋谷区' },
    { aliases: ['shinagawa', 'gotanda', 'osaki', 'megurostation', 'oimachi', 'tennozu', '五反田', '大崎', '大井町', '天王洲', '武蔵小山'], city: '品川区' },
    { aliases: ['meguro', 'nakameguro', 'jiyugaoka', 'gakugeidaigaku', '中目黒', '自由が丘', '学芸大学', '都立大学', '祐天寺'], city: '目黒区' },
    { aliases: ['ota', 'ohta', 'kamata', 'omori', 'haneda', 'denenchofu', '蒲田', '大森', '羽田', '田園調布'], city: '大田区' },
    { aliases: ['setagaya', 'futakotamagawa', 'shimokitazawa', 'sangenjaya', 'seijo', 'yoga', '二子玉川', '下北沢', '三軒茶屋', '成城', '用賀', '駒沢'], city: '世田谷区' },
    { aliases: ['suginami', 'ogikubo', 'koenji', 'asagaya', 'nishiogikubo', '荻窪', '高円寺', '阿佐ヶ谷', '西荻窪', '浜田山'], city: '杉並区' },
    { aliases: ['toshima', 'ikebukuro', 'sugamo', 'komagome', 'otsuka', 'mejiro', '池袋', '巣鴨', '駒込', '大塚', '目白'], city: '豊島区' },
    { aliases: ['kita', 'akabane', 'oji', 'tabata', '赤羽', '王子', '田端'], city: '北区' },
    { aliases: ['itabashi', 'narimasu', '成増', '高島平', '大山'], city: '板橋区' },
    { aliases: ['nerima', 'hikarigaoka', 'shakujii', '光が丘', '石神井'], city: '練馬区' },
    { aliases: ['bunkyo', 'hongo', 'korakuen', 'myogadani', 'ochanomizu', '本郷', '後楽園', '茗荷谷', '白山', '根津'], city: '文京区' },
    { aliases: ['taito', 'ueno', 'asakusa', 'okachimachi', 'kuramae', 'yanaka', '上野', '浅草', '御徒町', '蔵前', '谷中'], city: '台東区' },
    { aliases: ['sumida', 'kinshicho', 'oshiage', 'ryogoku', 'skytree', '錦糸町', '押上', '両国'], city: '墨田区' },
    { aliases: ['koto', 'toyosu', 'monzennakacho', 'ariake', 'kameido', 'kiyosumi', '豊洲', '門前仲町', '有明', '亀戸', '清澄白河', '東陽町'], city: '江東区' },
    { aliases: ['arakawa', 'nippori', 'machiiya', 'machiya', '日暮里', '町屋', '南千住'], city: '荒川区' },
    { aliases: ['adachi', 'kitasenju', 'ayase', '北千住', '綾瀬', '竹ノ塚'], city: '足立区' },
    { aliases: ['katsushika', 'shinkoiwa', 'kameari', 'kanamachi', '新小岩', '亀有', '金町', '柴又'], city: '葛飾区' },
    { aliases: ['edogawa', 'kasai', 'nishikasai', 'koiwa', '葛西', '西葛西', '小岩', '瑞江'], city: '江戸川区' },
    { aliases: ['nakano', 'nakanosakaue', '中野坂上', '東中野'], city: '中野区' },
  ],
  aichi: [
    { aliases: ['nakamura', 'meieki', 'nagoyastation', '名駅', '名古屋駅', '笹島', 'ささしま', '中村'], city: '名古屋市中村区' },
    { aliases: ['naka', 'sakae', 'osu', 'fushimi', 'kanayama', 'nishiki', 'nagoya', '栄', '大須', '伏見', '金山', '錦', '丸の内', '矢場町', '上前津'], city: '名古屋市中区' },
    { aliases: ['higashi', 'kurumamichi', 'ozone', '車道', '大曽根', '泉', '高岳'], city: '名古屋市東区' },
    { aliases: ['chikusa', 'imaike', 'kakuozan', 'hoshigaoka', 'motoyama', '今池', '覚王山', '星ヶ丘', '本山', '池下'], city: '名古屋市千種区' },
    { aliases: ['meito', 'fujigaoka', 'issya', 'issha', '藤が丘', '一社', '上社'], city: '名古屋市名東区' },
    { aliases: ['midori', 'arimatsu', 'tokushige', 'narumi', '有松', '徳重', '鳴海', '大高'], city: '名古屋市緑区' },
    { aliases: ['minato', 'nagoyako', 'kinjofuto', '名古屋港', '金城ふ頭', '築地口'], city: '名古屋市港区' },
    { aliases: ['showa', 'gokiso', 'yagoto', 'irina', '御器所', '八事', 'いりなか', '鶴舞'], city: '名古屋市昭和区' },
    { aliases: ['tempaku', 'tenpaku', 'ueda', 'shiogamaguchi', '植田', '塩釜口', '原', '平針'], city: '名古屋市天白区' },
    { aliases: ['mizuho', 'aratamabashi', 'sakurayama', '新瑞橋', '桜山', '瑞穂運動場'], city: '名古屋市瑞穂区' },
    { aliases: ['atsuta', 'jingu', '神宮前', '日比野'], city: '名古屋市熱田区' },
    { aliases: ['nakagawa', 'oto', 'otobashi', '尾頭橋', '高畑', '八田'], city: '名古屋市中川区' },
    { aliases: ['kita', 'kurokawa', '黒川', '志賀本通'], city: '名古屋市北区' },
    { aliases: ['nishi', 'joshin', 'mozo', '浄心', '庄内通', '則武'], city: '名古屋市西区' },
    { aliases: ['minami', 'kasadera', '笠寺', '道徳'], city: '名古屋市南区' },
    { aliases: ['moriyama', 'obata', '小幡', '守山'], city: '名古屋市守山区' },
    { aliases: ['toyota', '豊田'], city: '豊田市' },
    { aliases: ['okazaki', '岡崎'], city: '岡崎市' },
    { aliases: ['ichinomiya', '一宮'], city: '一宮市' },
    { aliases: ['kasugai', '春日井'], city: '春日井市' },
    { aliases: ['toyohashi', '豊橋'], city: '豊橋市' },
    { aliases: ['anjo', '安城'], city: '安城市' },
    { aliases: ['kariya', '刈谷'], city: '刈谷市' },
    { aliases: ['komaki', '小牧'], city: '小牧市' },
    { aliases: ['seto', '瀬戸'], city: '瀬戸市' },
    { aliases: ['handa', '半田'], city: '半田市' },
    { aliases: ['tokoname', 'centrair', '常滑', 'セントレア'], city: '常滑市' },
    { aliases: ['obu', '大府'], city: '大府市' },
    { aliases: ['nisshin', '日進'], city: '日進市' },
  ],
  osaka: [
    { aliases: ['kita', 'umeda', 'osakastation', 'nakanoshima', 'nakatsu', 'tenma', 'minamimorimachi', '梅田', '大阪駅', '中之島', '中津', '天満', '南森町', '北新地', '茶屋町', '大阪市北区'], city: '北区' },
    { aliases: ['chuo', 'namba', 'shinsaibashi', 'dotonbori', 'honmachi', 'yodoyabashi', 'kitahama', 'temmabashi', 'osaka', '難波', 'なんば', '心斎橋', '道頓堀', '本町', '淀屋橋', '北浜', '天満橋', '谷町四丁目', '大阪市中央区'], city: '中央区' },
    { aliases: ['naniwa', 'nipponbashi', 'shinsekai', 'daikokucho', 'sakuragawa', '日本橋', '新世界', '大国町', '恵美須町', '大阪市浪速区'], city: '浪速区' },
    { aliases: ['tennoji', 'uehommachi', 'tsuruhashi', '天王寺', '上本町', '鶴橋', '大阪市天王寺区'], city: '天王寺区' },
    { aliases: ['abeno', 'abenoharukas', '阿倍野', 'あべの', '大阪市阿倍野区'], city: '阿倍野区' },
    { aliases: ['nishi', 'horie', 'shinmachi', 'awaza', 'kujo', '堀江', '新町', '阿波座', '九条', '肥後橋', '大阪市西区'], city: '西区' },
    { aliases: ['fukushima', 'noda', '福島', '野田', '大阪市福島区'], city: '福島区' },
    { aliases: ['miyakojima', 'kyobashi', '京橋', '都島', '大阪市都島区'], city: '都島区' },
    { aliases: ['yodogawa', 'shinosaka', 'juso', 'nishinakajima', '新大阪', '十三', '西中島', '三国', '大阪市淀川区'], city: '淀川区' },
    { aliases: ['sakai', 'sakaiku', '堺'], city: '堺市堺区' },
    { aliases: ['higashiosaka', 'fuse', '東大阪', '布施'], city: '東大阪市' },
    { aliases: ['toyonaka', 'senrichuo', '豊中', '千里中央'], city: '豊中市' },
    { aliases: ['suita', 'esaka', '吹田', '江坂'], city: '吹田市' },
    { aliases: ['takatsuki', '高槻'], city: '高槻市' },
    { aliases: ['hirakata', '枚方'], city: '枚方市' },
  ],
  fukuoka: [
    { aliases: ['chuo', 'tenjin', 'daimyo', 'yakuin', 'ohori', 'ropponmatsu', 'imaizumi', '天神', '大名', '薬院', '大濠', '六本松', '今泉', '赤坂', '警固'], city: '福岡市中央区' },
    { aliases: ['hakata', 'nakasu', 'gion', 'fukuoka', '博多', '中洲', '祇園', '住吉', '吉塚'], city: '福岡市博多区' },
    { aliases: ['higashi', 'kashii', 'chihaya', 'islandcity', '香椎', '千早', 'アイランドシティ', '箱崎'], city: '福岡市東区' },
    { aliases: ['minami', 'ohashi', 'takamiya', '大橋', '高宮'], city: '福岡市南区' },
    { aliases: ['nishi', 'meinohama', 'kyudai', '姪浜', '九大学研都市'], city: '福岡市西区' },
    { aliases: ['jonan', 'befu', '別府', '七隈'], city: '福岡市城南区' },
    { aliases: ['sawara', 'nishijin', 'momochi', 'fujisaki', '西新', '百道', 'ももち', '藤崎'], city: '福岡市早良区' },
    { aliases: ['kokura', 'kokurakita', 'kitakyushu', '小倉', '北九州'], city: '北九州市小倉北区' },
    { aliases: ['yahatanishi', 'kurosaki', '黒崎', '折尾'], city: '北九州市八幡西区' },
    { aliases: ['kurume', '久留米'], city: '久留米市' },
    { aliases: ['kasuga', '春日'], city: '春日市' },
    { aliases: ['onojo', '大野城'], city: '大野城市' },
  ],
  hokkaido: [
    { aliases: ['chuo', 'sapporo', 'sapporostation', 'odori', 'susukino', 'maruyama', 'nakajima', '札幌', '札幌駅', '大通', 'すすきの', 'ススキノ', '円山', '中島公園', '桑園'], city: '札幌市中央区' },
    { aliases: ['kita', 'asabu', 'shinoro', '麻生', '篠路', '北24条'], city: '札幌市北区' },
    { aliases: ['shiroishi', '白石', '南郷'], city: '札幌市白石区' },
    { aliases: ['toyohira', 'hiragishi', 'fukuzumi', 'tsukisamu', '平岸', '福住', '月寒', '美園'], city: '札幌市豊平区' },
    { aliases: ['nishi', 'kotoni', 'hassamu', '琴似', '発寒', '宮の沢'], city: '札幌市西区' },
    { aliases: ['atsubetsu', 'shinsapporo', '新札幌', '新さっぽろ', '大谷地'], city: '札幌市厚別区' },
    { aliases: ['teine', '手稲'], city: '札幌市手稲区' },
    { aliases: ['hakodate', '函館'], city: '函館市' },
    { aliases: ['asahikawa', '旭川'], city: '旭川市' },
    { aliases: ['otaru', '小樽'], city: '小樽市' },
    { aliases: ['kushiro', '釧路'], city: '釧路市' },
  ],
  kanagawa: [
    { aliases: ['nishi', 'yokohama', 'minatomirai', 'yokohamastation', '横浜', '横浜駅', 'みなとみらい', '平沼'], city: '横浜市西区' },
    { aliases: ['naka', 'kannai', 'motomachi', 'chinatown', 'sakuragicho', 'bashamichi', '関内', '元町', '中華街', '桜木町', '馬車道', '伊勢佐木'], city: '横浜市中区' },
    { aliases: ['kanagawaku', 'higashikanagawa', '反町', '東神奈川', '白楽'], city: '横浜市神奈川区' },
    { aliases: ['kohoku', 'shinyokohama', 'hiyoshi', 'tsunashima', 'kikuna', '新横浜', '日吉', '綱島', '菊名', '大倉山'], city: '横浜市港北区' },
    { aliases: ['tsuzuki', 'centerkita', 'centerminami', 'センター北', 'センター南'], city: '横浜市都筑区' },
    { aliases: ['aoba', 'tamaplaza', 'azamino', 'aobadai', 'たまプラーザ', 'あざみ野', '青葉台'], city: '横浜市青葉区' },
    { aliases: ['kawasaki', 'kawasakiku', '川崎', '川崎駅'], city: '川崎市川崎区' },
    { aliases: ['nakahara', 'musashikosugi', 'motosumiyoshi', '武蔵小杉', '元住吉', '新丸子'], city: '川崎市中原区' },
    { aliases: ['sagamihara', 'hashimoto', '相模原', '橋本', '淵野辺'], city: '相模原市中央区' },
    { aliases: ['fujisawa', 'shonan', 'tsujido', 'enoshima', '藤沢', '湘南', '辻堂', '江ノ島'], city: '藤沢市' },
    { aliases: ['hiratsuka', '平塚'], city: '平塚市' },
    { aliases: ['odawara', '小田原'], city: '小田原市' },
  ],
  kyoto: [
    { aliases: ['nakagyo', 'karasuma', 'kawaramachi', 'shijo', 'nijo', 'kyoto', '烏丸', '河原町', '四条', '二条', '烏丸御池'], city: '京都市中京区' },
    { aliases: ['shimogyo', 'kyotostation', '京都駅', '五条', '七条'], city: '京都市下京区' },
    { aliases: ['kamigyo', 'imadegawa', 'nishijin', '今出川', '西陣'], city: '京都市上京区' },
    { aliases: ['higashiyama', 'gion', 'kiyomizu', '祇園', '清水'], city: '京都市東山区' },
    { aliases: ['sakyo', 'demachiyanagi', 'okazaki', '出町柳', '北山', '百万遍', '岡崎'], city: '京都市左京区' },
    { aliases: ['ukyo', 'arashiyama', 'saiin', '嵐山', '西院', '太秦'], city: '京都市右京区' },
    { aliases: ['fushimi', 'momoyama', '伏見', '桃山'], city: '京都市伏見区' },
    { aliases: ['minami', 'kujo', 'katsuragawa', '東寺', '桂川'], city: '京都市南区' },
    { aliases: ['uji', '宇治'], city: '宇治市' },
    { aliases: ['nagaokakyo', '長岡京'], city: '長岡京市' },
    { aliases: ['kyotanabe', '京田辺'], city: '京田辺市' },
  ],
  hyogo: [
    { aliases: ['chuo', 'kobe', 'sannomiya', 'motomachi', 'harborland', 'portisland', 'shinkobe', '三宮', '三ノ宮', '元町', '神戸', 'ハーバーランド', 'ポートアイランド', '新神戸'], city: '神戸市中央区' },
    { aliases: ['higashinada', 'okamoto', 'sumiyoshi', 'rokkoisland', '岡本', '摂津本山', '住吉', '六甲アイランド'], city: '神戸市東灘区' },
    { aliases: ['nada', 'rokkomichi', '六甲道', '六甲', '王子公園'], city: '神戸市灘区' },
    { aliases: ['hyogoku', 'shinkaichi', '新開地', '兵庫駅'], city: '神戸市兵庫区' },
    { aliases: ['nagata', 'shinnagata', '新長田', '長田'], city: '神戸市長田区' },
    { aliases: ['nishi', 'seishin', '西神中央'], city: '神戸市西区' },
    { aliases: ['himeji', '姫路'], city: '姫路市' },
    { aliases: ['nishinomiya', 'nishinomiyakitaguchi', 'shukugawa', '西宮', '西宮北口', '夙川', '甲子園'], city: '西宮市' },
    { aliases: ['amagasaki', 'tsukaguchi', '尼崎', '塚口'], city: '尼崎市' },
    { aliases: ['akashi', '明石'], city: '明石市' },
    { aliases: ['takarazuka', '宝塚'], city: '宝塚市' },
  ],
  saitama: [
    { aliases: ['omiya', 'oomiya', 'saitama', '大宮', 'さいたま'], city: 'さいたま市大宮区' },
    { aliases: ['urawa', '浦和'], city: 'さいたま市浦和区' },
    { aliases: ['chuo', 'saitamashintoshin', 'yono', 'さいたま新都心', '与野'], city: 'さいたま市中央区' },
    { aliases: ['kawagoe', '川越'], city: '川越市' },
    { aliases: ['tokorozawa', '所沢'], city: '所沢市' },
    { aliases: ['koshigaya', 'laketown', '越谷', 'レイクタウン'], city: '越谷市' },
    { aliases: ['kawaguchi', 'nishikawaguchi', '川口', '西川口'], city: '川口市' },
    { aliases: ['kumagaya', '熊谷'], city: '熊谷市' },
  ],
  chiba: [
    { aliases: ['chuo', 'chiba', 'chibastation', '千葉駅', '蘇我'], city: '千葉市中央区' },
    { aliases: ['mihama', 'kaihinmakuhari', 'makuharimesse', '海浜幕張', '幕張新都心', '美浜'], city: '千葉市美浜区' },
    { aliases: ['hanamigawa', 'makuhari', '幕張', '新検見川', '幕張本郷'], city: '千葉市花見川区' },
    { aliases: ['funabashi', 'nishifunabashi', 'tsudanuma', '船橋', '西船橋', '津田沼'], city: '船橋市' },
    { aliases: ['matsudo', 'shinmatsudo', '松戸', '新松戸'], city: '松戸市' },
    { aliases: ['kashiwa', 'kashiwanoha', '柏', '柏の葉'], city: '柏市' },
    { aliases: ['ichikawa', 'motoyawata', 'gyotoku', '市川', '本八幡', '行徳'], city: '市川市' },
    { aliases: ['urayasu', 'shinurayasu', 'maihama', '浦安', '新浦安', '舞浜'], city: '浦安市' },
    { aliases: ['narita', '成田'], city: '成田市' },
  ],
};

/**
 * Unambiguous city/district keywords that uniquely identify a prefecture even
 * when `prefecture` is omitted (so `{ area: "渋谷区" }` or `{ area: "梅田" }`
 * never falls back to Aichi).
 */
const UNIQUE_PREF_HINTS: Array<{ prefKey: string; city: string; tokens: string[] }> = [
  // Tokyo 23 wards (unique ones; skip 中央区/北区/港区 which exist in multiple prefectures)
  { prefKey: 'tokyo', city: '千代田区', tokens: ['千代田区', 'chiyoda', '東京駅', 'tokyostation', '丸の内', '大手町', '秋葉原', 'akihabara'] },
  { prefKey: 'tokyo', city: '新宿区', tokens: ['新宿区', '新宿', 'shinjuku', '西新宿', '歌舞伎町', '高田馬場'] },
  { prefKey: 'tokyo', city: '渋谷区', tokens: ['渋谷区', '渋谷', 'shibuya', '恵比寿', 'ebisu', '原宿', 'harajuku', '代官山'] },
  { prefKey: 'tokyo', city: '港区', tokens: ['六本木', 'roppongi', '赤坂', '表参道', '麻布十番', '麻布', 'お台場', '虎ノ門', '新橋'] },
  { prefKey: 'tokyo', city: '中央区', tokens: ['銀座', 'ginza', '日本橋', '築地', '勝どき', '月島'] },
  { prefKey: 'tokyo', city: '品川区', tokens: ['品川区', '品川', 'shinagawa', '五反田', '大崎'] },
  { prefKey: 'tokyo', city: '目黒区', tokens: ['目黒区', '目黒', 'meguro', '中目黒', '自由が丘'] },
  { prefKey: 'tokyo', city: '世田谷区', tokens: ['世田谷区', '世田谷', 'setagaya', '二子玉川', '下北沢', '三軒茶屋'] },
  { prefKey: 'tokyo', city: '杉並区', tokens: ['杉並区', 'suginami', '荻窪', '高円寺', '阿佐ヶ谷'] },
  { prefKey: 'tokyo', city: '豊島区', tokens: ['豊島区', 'toshima', '池袋', 'ikebukuro'] },
  { prefKey: 'tokyo', city: '文京区', tokens: ['文京区', 'bunkyo'] },
  { prefKey: 'tokyo', city: '台東区', tokens: ['台東区', 'taito', '上野', 'ueno', '浅草', 'asakusa'] },
  { prefKey: 'tokyo', city: '墨田区', tokens: ['墨田区', 'sumida', '錦糸町', '押上'] },
  { prefKey: 'tokyo', city: '江東区', tokens: ['江東区', 'koto', '豊洲', 'toyosu', '有明'] },
  { prefKey: 'tokyo', city: '大田区', tokens: ['大田区', '蒲田', '羽田'] },
  { prefKey: 'tokyo', city: '中野区', tokens: ['中野区', 'nakano'] },
  { prefKey: 'tokyo', city: '板橋区', tokens: ['板橋区', 'itabashi'] },
  { prefKey: 'tokyo', city: '練馬区', tokens: ['練馬区', 'nerima'] },
  { prefKey: 'tokyo', city: '荒川区', tokens: ['荒川区', 'arakawa', '日暮里'] },
  { prefKey: 'tokyo', city: '足立区', tokens: ['足立区', 'adachi', '北千住'] },
  { prefKey: 'tokyo', city: '葛飾区', tokens: ['葛飾区', 'katsushika'] },
  { prefKey: 'tokyo', city: '江戸川区', tokens: ['江戸川区', 'edogawa'] },
  // Osaka
  { prefKey: 'osaka', city: '北区', tokens: ['大阪市北区', '梅田', 'umeda', '中之島', '北新地'] },
  { prefKey: 'osaka', city: '中央区', tokens: ['大阪市中央区', '難波', 'なんば', 'namba', '心斎橋', 'shinsaibashi', '道頓堀', '淀屋橋'] },
  { prefKey: 'osaka', city: '浪速区', tokens: ['大阪市浪速区', '浪速区', 'naniwa'] },
  { prefKey: 'osaka', city: '天王寺区', tokens: ['大阪市天王寺区', '天王寺区', '天王寺', 'tennoji'] },
  { prefKey: 'osaka', city: '阿倍野区', tokens: ['大阪市阿倍野区', '阿倍野区', 'abeno'] },
  { prefKey: 'osaka', city: '淀川区', tokens: ['大阪市淀川区', '淀川区', '新大阪', 'shinosaka'] },
  { prefKey: 'osaka', city: '堺市堺区', tokens: ['堺市', 'sakai'] },
  { prefKey: 'osaka', city: '東大阪市', tokens: ['東大阪市', 'higashiosaka'] },
  { prefKey: 'osaka', city: '豊中市', tokens: ['豊中市', 'toyonaka'] },
  { prefKey: 'osaka', city: '吹田市', tokens: ['吹田市', 'suita'] },
  { prefKey: 'osaka', city: '高槻市', tokens: ['高槻市', 'takatsuki'] },
  { prefKey: 'osaka', city: '枚方市', tokens: ['枚方市', 'hirakata'] },
  // Fukuoka
  { prefKey: 'fukuoka', city: '福岡市博多区', tokens: ['福岡市博多区', '博多区', '博多', 'hakata', '中洲'] },
  { prefKey: 'fukuoka', city: '福岡市中央区', tokens: ['福岡市中央区', '天神', 'tenjin', '薬院'] },
  { prefKey: 'fukuoka', city: '福岡市早良区', tokens: ['福岡市早良区', '早良区', '西新'] },
  { prefKey: 'fukuoka', city: '北九州市小倉北区', tokens: ['北九州市', '小倉北区', '小倉', 'kokura', 'kitakyushu'] },
  { prefKey: 'fukuoka', city: '久留米市', tokens: ['久留米市', 'kurume'] },
  // Hokkaido
  { prefKey: 'hokkaido', city: '札幌市中央区', tokens: ['札幌市', '札幌', 'sapporo', 'すすきの', 'susukino'] },
  { prefKey: 'hokkaido', city: '函館市', tokens: ['函館市', 'hakodate'] },
  { prefKey: 'hokkaido', city: '旭川市', tokens: ['旭川市', 'asahikawa'] },
  { prefKey: 'hokkaido', city: '小樽市', tokens: ['小樽市', 'otaru'] },
  { prefKey: 'hokkaido', city: '釧路市', tokens: ['釧路市', 'kushiro'] },
  // Kanagawa
  { prefKey: 'kanagawa', city: '横浜市西区', tokens: ['横浜市', '横浜', 'yokohama', 'みなとみらい', 'minatomirai'] },
  { prefKey: 'kanagawa', city: '川崎市川崎区', tokens: ['川崎市', 'kawasaki'] },
  { prefKey: 'kanagawa', city: '川崎市中原区', tokens: ['武蔵小杉', 'musashikosugi'] },
  { prefKey: 'kanagawa', city: '相模原市中央区', tokens: ['相模原市', 'sagamihara'] },
  { prefKey: 'kanagawa', city: '藤沢市', tokens: ['藤沢市', 'fujisawa', '湘南'] },
  { prefKey: 'kanagawa', city: '小田原市', tokens: ['小田原市', 'odawara'] },
  // Kyoto
  { prefKey: 'kyoto', city: '京都市中京区', tokens: ['京都市', '河原町', '烏丸', 'kawaramachi'] },
  { prefKey: 'kyoto', city: '京都市東山区', tokens: ['祇園', 'gion'] },
  { prefKey: 'kyoto', city: '京都市右京区', tokens: ['嵐山', 'arashiyama'] },
  { prefKey: 'kyoto', city: '宇治市', tokens: ['宇治市', 'uji'] },
  // Hyogo
  { prefKey: 'hyogo', city: '神戸市中央区', tokens: ['神戸市', '神戸', 'kobe', '三宮', '三ノ宮', 'sannomiya'] },
  { prefKey: 'hyogo', city: '姫路市', tokens: ['姫路市', 'himeji'] },
  { prefKey: 'hyogo', city: '西宮市', tokens: ['西宮市', '西宮北口', 'nishinomiya'] },
  { prefKey: 'hyogo', city: '尼崎市', tokens: ['尼崎市', 'amagasaki'] },
  { prefKey: 'hyogo', city: '明石市', tokens: ['明石市', 'akashi'] },
  { prefKey: 'hyogo', city: '宝塚市', tokens: ['宝塚市', 'takarazuka'] },
  // Saitama
  { prefKey: 'saitama', city: 'さいたま市大宮区', tokens: ['さいたま市', '大宮区', '大宮', 'omiya', 'saitama'] },
  { prefKey: 'saitama', city: 'さいたま市浦和区', tokens: ['浦和区', '浦和', 'urawa'] },
  { prefKey: 'saitama', city: '川越市', tokens: ['川越市', 'kawagoe'] },
  { prefKey: 'saitama', city: '所沢市', tokens: ['所沢市', 'tokorozawa'] },
  { prefKey: 'saitama', city: '越谷市', tokens: ['越谷市', 'koshigaya'] },
  { prefKey: 'saitama', city: '川口市', tokens: ['川口市', 'kawaguchi'] },
  // Chiba
  { prefKey: 'chiba', city: '千葉市中央区', tokens: ['千葉市'] },
  { prefKey: 'chiba', city: '千葉市美浜区', tokens: ['海浜幕張', '幕張新都心', 'kaihinmakuhari'] },
  { prefKey: 'chiba', city: '千葉市花見川区', tokens: ['幕張', 'makuhari'] },
  { prefKey: 'chiba', city: '船橋市', tokens: ['船橋市', 'funabashi'] },
  { prefKey: 'chiba', city: '松戸市', tokens: ['松戸市', 'matsudo'] },
  { prefKey: 'chiba', city: '柏市', tokens: ['柏市', 'kashiwa'] },
  { prefKey: 'chiba', city: '市川市', tokens: ['市川市', 'ichikawa'] },
  { prefKey: 'chiba', city: '浦安市', tokens: ['浦安市', 'urayasu', '舞浜'] },
  { prefKey: 'chiba', city: '成田市', tokens: ['成田市', 'narita'] },
];

function foldAscii(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function collapseRaw(raw: string): string {
  return foldAscii(raw).replace(/[\s\-_,./()（）・]+/g, '').trim();
}

function normalizeToken(raw: string): string {
  const folded = foldAscii(raw)
    // Strip trailing ", Tokyo" / ", Osaka, Japan" prefecture qualifiers without destroying hyphenated compounds like "Shin-Osaka" or "Higashi-Osaka"
    .replace(/,\s*(japan|tokyo|osaka|aichi|fukuoka|hokkaido|kanagawa|kyoto|hyogo|saitama|chiba)(?:-(?:to|fu|ken)|\s+prefecture|\s+metropolis)?\b/g, ' ')
    .replace(/\b(ward|city|prefecture|metropolis|district|area|japan)\b/g, ' ')
    .replace(/[-_](ku|shi|cho|machi|mura|to|fu|ken)\b/g, '')
    .replace(/[\s\-_,./()（）・]+/g, '')
    .trim();
  return folded;
}

function getCanonicalCities(prefKey: string): string[] {
  const loader = getLoader(prefKey);
  const lpCities = [...new Set(loader.getLandPrices().map((r) => r.city).filter(Boolean))];
  const geoCities = loader.getCities().filter(Boolean);
  const merged = [...lpCities];
  for (const c of geoCities) {
    if (!merged.includes(c)) merged.push(c);
  }
  return merged;
}

function matchDirectCity(prefKey: string, query: string): string | undefined {
  const trimmed = query.trim();
  if (!trimmed) return undefined;
  const prefDisplay = getPrefectureDisplayName(prefKey);
  const stripped = trimmed.startsWith(prefDisplay) ? trimmed.slice(prefDisplay.length).trim() : trimmed;
  const cities = getCanonicalCities(prefKey);

  // 1. Exact match
  for (const candidate of [stripped, trimmed]) {
    const exact = cities.find((c) => c === candidate);
    if (exact) return exact;
  }

  // 1b. Designated-city umbrella prefix (e.g. "大阪市", "名古屋市", "札幌市", "福岡市", "横浜市")
  // Preserve city-level query when multiple wards share that prefix in land price or zoning data.
  if (stripped.endsWith('市')) {
    const loader = getLoader(prefKey);
    const hasPrefix =
      cities.some((c) => c.startsWith(stripped)) ||
      loader.getZoning().some((z) => z.city.startsWith(stripped));
    if (hasPrefix) return stripped;
  }

  // 2. Suffix / prefix containment sorted by longest canonical city first
  // Skip bare umbrella designated cities (e.g. "名古屋市") when candidate carries a more specific district ("名古屋市丸の内", "名古屋市栄")
  const umbrellaCities = new Set(
    cities.filter((c) => c.endsWith('市') && cities.some((other) => other !== c && other.startsWith(c))),
  );
  const sortedByLen = [...cities].sort((a, b) => b.length - a.length);
  for (const candidate of [stripped, trimmed]) {
    if (!candidate) continue;
    const suffix = sortedByLen.find(
      (c) =>
        c.length >= 2 &&
        !umbrellaCities.has(c) &&
        (c.endsWith(`市${candidate}`) ||
          c.endsWith(`郡${candidate}`) ||
          (candidate.startsWith(c) && (!c.endsWith('区') || candidate === c || !candidate.includes('市')))),
    );
    if (suffix) return suffix;
  }

  // 2b. Osaka ward address prefix ("大阪市北区梅田1-1" -> "北区")
  if (prefKey === 'osaka' && stripped.startsWith('大阪市')) {
    const withoutOsaka = stripped.slice(3);
    const wardMatch = sortedByLen.find((c) => c.endsWith('区') && !c.includes('市') && withoutOsaka.startsWith(c));
    if (wardMatch) return wardMatch;
  }

  // 3. Partial prefix containment (only for Japanese 2+ char strings; avoid matching "東大阪市" for "大阪市")
  if (stripped.length >= 2 && /[^\x00-\x7f]/.test(stripped) && !stripped.endsWith('市') && !stripped.endsWith('区')) {
    const partial = sortedByLen.find(
      (c) => !umbrellaCities.has(c) && (c.startsWith(stripped) || c.includes(stripped)),
    );
    if (partial) return partial;
  }

  return undefined;
}

/**
 * Pure alias lookup against the static per-prefecture alias table (no loader registry dependency).
 * Safe to call from BaseLoader.geocode() without circular imports.
 */
export function resolveStaticCityAlias(prefKey: string, query: string): string | undefined {
  const trimmed = query.trim();
  if (!trimmed) return undefined;

  const rules = PREF_CITY_ALIASES[prefKey] ?? [];
  const foldedLower = foldAscii(trimmed);
  const rawCollapsed = collapseRaw(trimmed);
  const strippedToken = normalizeToken(trimmed);
  const withoutTrailingSuffix = rawCollapsed.replace(/(ku|shi|ward|city)$/, '');

  // Flatten aliases sorted longest-first so compound names ("海浜幕張", "shinosaka", "higashiosaka",
  // "osakastation", "kyotostation", "nagoyastation", "saitamashintoshin") beat short names ("幕張", "osaka").
  const jaPairs: Array<{ alias: string; city: string }> = [];
  const enPairs: Array<{ alias: string; norm: string; city: string }> = [];
  for (const rule of rules) {
    for (const alias of rule.aliases) {
      if (/[^\x00-\x7f]/.test(alias)) {
        jaPairs.push({ alias, city: rule.city });
      } else {
        enPairs.push({ alias, norm: collapseRaw(alias), city: rule.city });
      }
    }
  }
  jaPairs.sort((a, b) => b.alias.length - a.alias.length);
  enPairs.sort((a, b) => b.norm.length - a.norm.length);

  // 1. Japanese exact or substring match (longest first)
  for (const { alias, city } of jaPairs) {
    if (trimmed === alias || trimmed.includes(alias)) {
      return city;
    }
  }

  // 2. Exact Romaji match on raw collapsed form BEFORE stripping prefecture/station tokens
  for (const { norm, city } of enPairs) {
    if (
      rawCollapsed === norm ||
      strippedToken === norm ||
      (withoutTrailingSuffix.length >= 2 && withoutTrailingSuffix === norm)
    ) {
      return city;
    }
  }

  // 3. Compound Romaji substring / word-boundary match (longest alias first)
  for (const { alias, norm, city } of enPairs) {
    if (norm.length >= 5 && rawCollapsed.includes(norm)) {
      return city;
    }
    if (alias.length < 3) continue;
    const re = new RegExp(`(?:^|[^a-z])${alias}(?:-?(?:ku|shi))?(?:$|[^a-z])`, 'i');
    if (re.test(foldedLower)) {
      return city;
    }
  }

  return undefined;
}

/**
 * Resolves a city/district/address alias inside a known `prefKey`.
 */
export function resolveCityAlias(prefKey: string, query: string): string | undefined {
  const trimmed = query.trim();
  if (!trimmed) return undefined;

  const direct = matchDirectCity(prefKey, trimmed);
  if (direct) return direct;

  const alias = resolveStaticCityAlias(prefKey, trimmed);
  if (alias) return alias;

  // Umbrella designated city fallback for addresses like "名古屋市未知町"
  const prefDisplay = getPrefectureDisplayName(prefKey);
  const stripped = trimmed.startsWith(prefDisplay) ? trimmed.slice(prefDisplay.length).trim() : trimmed;
  const cities = getCanonicalCities(prefKey);
  const umbrella = cities.find(
    (c) => c.endsWith('市') && cities.some((other) => other !== c && other.startsWith(c)) && stripped.startsWith(c),
  );
  if (umbrella) return umbrella;

  return undefined;
}

function isExplicitAichiInput(prefectureInput: string | undefined | null): boolean {
  if (!prefectureInput) return false;
  const t = prefectureInput.trim().toLowerCase();
  return t === '愛知県' || t === '愛知' || t === 'aichi' || t === 'jp-23' || t === 'jp23';
}

function isDefaultAichiInput(prefectureInput: string | undefined | null): boolean {
  if (!prefectureInput) return true;
  const t = prefectureInput.trim().toLowerCase();
  return t === '' || isExplicitAichiInput(prefectureInput);
}

function inferPrefectureFromArea(areaInput: string): { prefKey: string; city?: string } | undefined {
  const trimmed = areaInput.trim();
  if (!trimmed) return undefined;

  // 1. Explicit prefecture embedded in area/address (e.g. "東京都港区六本木", "沖縄県那覇市", "Naha, Okinawa", "Shinjuku, Tokyo")
  const embedded = extractPrefectureFromText(trimmed);
  if (embedded) {
    const prefKey = assertSupportedPrefecture(embedded); // throws InvalidPrefectureError for unsupported prefectures
    return { prefKey, city: resolveCityAlias(prefKey, trimmed) };
  }

  // 2. Unambiguous city/district token match (e.g. "渋谷区", "梅田", "福岡市博多区", "Shinjuku")
  const lower = foldAscii(trimmed);
  const rawCollapsed = collapseRaw(trimmed);
  const normalized = normalizeToken(trimmed);
  for (const hint of UNIQUE_PREF_HINTS) {
    for (const token of hint.tokens) {
      if (/[^\x00-\x7f]/.test(token)) {
        if (trimmed === token || trimmed.includes(token)) {
          return { prefKey: hint.prefKey, city: hint.city };
        }
      } else {
        const re = new RegExp(`(?:^|[^a-z])${token}(?:-?(?:ku|shi))?(?:$|[^a-z])`, 'i');
        if (rawCollapsed === token || normalized === token || re.test(lower)) {
          return { prefKey: hint.prefKey, city: hint.city };
        }
      }
    }
  }

  // 3. Unique direct municipality match across all other supported prefectures
  const matches: Array<{ prefKey: string; city: string }> = [];
  for (const pk of listAvailable()) {
    if (pk === 'aichi') continue;
    const direct = matchDirectCity(pk, trimmed);
    if (direct) matches.push({ prefKey: pk, city: direct });
  }
  if (matches.length === 1) {
    return matches[0];
  }

  return undefined;
}

/**
 * Resolves `(prefectureInput, areaInput)` into canonical `(prefKey, prefDisplay, area)`.
 *
 * - Always rejects explicitly unsupported prefectures (e.g. `沖縄県`, `okinawa`, `Naha, Okinawa`, `JP-47`).
 * - When `prefectureInput` is omitted or defaulted to `'愛知県'` and `areaInput` does not
 *   match Aichi, automatically infers the real prefecture from embedded prefecture text
 *   or unambiguous Japanese/Romaji city & district names.
 * - Normalizes Romaji city names and famous Japanese districts/hubs to the canonical
 *   municipality name in the prefecture's dataset.
 */
export function resolveLocation(
  prefectureInput: string | undefined | null,
  areaInput: string | undefined | null,
): ResolvedLocation {
  const rawArea = areaInput?.trim() ?? '';

  // Non-default prefecture input is strictly validated first
  if (!isDefaultAichiInput(prefectureInput)) {
    const prefKey = assertSupportedPrefecture(prefectureInput);
    const prefDisplay = getPrefectureDisplayName(prefKey);
    const resolvedCity = rawArea ? resolveCityAlias(prefKey, rawArea) : undefined;
    return {
      prefKey,
      prefDisplay,
      area: resolvedCity ?? rawArea,
      matched: Boolean(resolvedCity),
      prefectureInferred: false,
      sampleCities: getCanonicalCities(prefKey).slice(0, 6),
    };
  }

  // Default ('愛知県') or omitted: honor embedded prefecture text first, then check Aichi vs inference
  if (rawArea) {
    // If an explicit prefecture name appears in the text (e.g. "東京都港区六本木", "沖縄県那覇市", "Naha, Okinawa"), honor it first
    const embeddedPref = extractPrefectureFromText(rawArea);
    if (embeddedPref) {
      const prefKey = assertSupportedPrefecture(embeddedPref);
      const prefDisplay = getPrefectureDisplayName(prefKey);
      const resolvedCity = resolveCityAlias(prefKey, rawArea);
      return {
        prefKey,
        prefDisplay,
        area: resolvedCity ?? rawArea,
        matched: Boolean(resolvedCity),
        prefectureInferred: prefKey !== 'aichi',
        sampleCities: getCanonicalCities(prefKey).slice(0, 6),
      };
    }

    const aichiDirect = matchDirectCity('aichi', rawArea);
    if (aichiDirect) {
      return {
        prefKey: 'aichi',
        prefDisplay: '愛知県',
        area: aichiDirect,
        matched: true,
        prefectureInferred: false,
        sampleCities: getCanonicalCities('aichi').slice(0, 6),
      };
    }

    // When Aichi was supplied (explicitly or via schema default), respect Aichi's own aliases
    // (e.g. "丸の内", "伏見", "栄", "名駅") before inferring another prefecture, so explicit
    // `{ prefecture: "愛知県", area: "伏見" }` is never hijacked to Kyoto/Tokyo.
    if (isExplicitAichiInput(prefectureInput)) {
      const aichiAlias = resolveStaticCityAlias('aichi', rawArea);
      if (aichiAlias) {
        return {
          prefKey: 'aichi',
          prefDisplay: '愛知県',
          area: aichiAlias,
          matched: true,
          prefectureInferred: false,
          sampleCities: getCanonicalCities('aichi').slice(0, 6),
        };
      }
    }

    const inferred = inferPrefectureFromArea(rawArea);
    if (inferred) {
      const prefDisplay = getPrefectureDisplayName(inferred.prefKey);
      const resolvedCity = inferred.city ?? resolveCityAlias(inferred.prefKey, rawArea);
      return {
        prefKey: inferred.prefKey,
        prefDisplay,
        area: resolvedCity ?? rawArea,
        matched: Boolean(resolvedCity),
        prefectureInferred: inferred.prefKey !== 'aichi',
        sampleCities: getCanonicalCities(inferred.prefKey).slice(0, 6),
      };
    }

    const aichiAlias = resolveCityAlias('aichi', rawArea);
    if (aichiAlias) {
      return {
        prefKey: 'aichi',
        prefDisplay: '愛知県',
        area: aichiAlias,
        matched: true,
        prefectureInferred: false,
        sampleCities: getCanonicalCities('aichi').slice(0, 6),
      };
    }
  }

  const prefKey = assertSupportedPrefecture(prefectureInput);
  return {
    prefKey,
    prefDisplay: getPrefectureDisplayName(prefKey),
    area: rawArea,
    matched: false,
    prefectureInferred: false,
    sampleCities: getCanonicalCities(prefKey).slice(0, 6),
  };
}

/**
 * Returns Romaji and famous district search keywords for a canonical `(prefKey, city)`
 * so the `search` tool matches both English ("Shibuya", "Umeda") and Japanese district
 * ("六本木", "栄", "天神") queries.
 */
export function getCitySearchKeywords(prefKey: string, city: string): string[] {
  const rules = PREF_CITY_ALIASES[prefKey] ?? [];
  const matched = rules.filter((r) => r.city === city);
  return matched.flatMap((r) => r.aliases);
}
