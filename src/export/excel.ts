/**
 * Zero-dependency OpenXML (.xlsx) workbook writer using Node built-in zlib.
 * Generates OOXML SpreadsheetML packaged as a valid PKZIP archive and returns
 * it as a Base64-encoded string without external SheetJS (`xlsx`) dependencies.
 */
import { deflateRawSync } from 'node:zlib';
import type { ComparePrefecturesOutput } from '../schemas.js';

type CellValue = string | number | null | undefined;

interface SheetSpec {
  name: string;
  headers: string[];
  rows: CellValue[][];
}

interface ZipEntry {
  name: Buffer;
  uncompressed: Buffer;
  compressed: Buffer;
  crc: number;
  method: number;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXml(value: string): string {
  // Strip invalid XML 1.0 control characters before escaping entities.
  const clean = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  return clean
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function renderCell(ref: string, value: CellValue): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}"><v>${value}</v></c>`;
  }
  const text = value === null || value === undefined ? '-' : String(value);
  return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(text)}</t></is></c>`;
}

function buildWorksheetXml(sheet: SheetSpec): string {
  const allRows: CellValue[][] = [sheet.headers, ...sheet.rows];
  const rowsXml = allRows
    .map((row, rowIdx) => {
      const rowNum = rowIdx + 1;
      const cellsXml = row
        .map((val, colIdx) => renderCell(`${colLetter(colIdx)}${rowNum}`, val))
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>'
  );
}

function buildZipBuffer(files: Array<{ path: string; content: string }>): Buffer {
  const entries: ZipEntry[] = files.map(({ path, content }) => {
    const name = Buffer.from(path, 'utf8');
    const uncompressed = Buffer.from(content, 'utf8');
    const compressed = deflateRawSync(uncompressed);
    const useDeflate = compressed.length < uncompressed.length;
    return {
      name,
      uncompressed,
      compressed: useDeflate ? compressed : uncompressed,
      crc: crc32(uncompressed),
      method: useDeflate ? 8 : 0,
    };
  });

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const local = Buffer.alloc(30 + entry.name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(entry.method, 8);
    local.writeUInt16LE(0, 10); // mod time
    local.writeUInt16LE(0x5421, 12); // mod date
    local.writeUInt32LE(entry.crc, 14);
    local.writeUInt32LE(entry.compressed.length, 18);
    local.writeUInt32LE(entry.uncompressed.length, 22);
    local.writeUInt16LE(entry.name.length, 26);
    local.writeUInt16LE(0, 28); // extra len
    entry.name.copy(local, 30);

    localParts.push(local, entry.compressed);

    const central = Buffer.alloc(46 + entry.name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0x0800, 8); // UTF-8 flag
    central.writeUInt16LE(entry.method, 10);
    central.writeUInt16LE(0, 12); // mod time
    central.writeUInt16LE(0x5421, 14); // mod date
    central.writeUInt32LE(entry.crc, 16);
    central.writeUInt32LE(entry.compressed.length, 20);
    central.writeUInt32LE(entry.uncompressed.length, 24);
    central.writeUInt16LE(entry.name.length, 28);
    central.writeUInt16LE(0, 30); // extra len
    central.writeUInt16LE(0, 32); // comment len
    central.writeUInt16LE(0, 34); // disk start
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42);
    entry.name.copy(central, 46);
    centralParts.push(central);

    offset += local.length + entry.compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // comment len

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function buildWorkbookBase64(sheets: SheetSpec[]): string {
  const sheetContentTypes = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('');

  const contentTypesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheetContentTypes +
    '</Types>';

  const rootRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const sheetTags = sheets
    .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheetTags}</sheets>` +
    '</workbook>';

  const sheetRels = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join('');

  const workbookRelsXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheetRels +
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
    '</styleSheet>';

  const files: Array<{ path: string; content: string }> = [
    { path: '[Content_Types].xml', content: contentTypesXml },
    { path: '_rels/.rels', content: rootRelsXml },
    { path: 'xl/workbook.xml', content: workbookXml },
    { path: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { path: 'xl/styles.xml', content: stylesXml },
    ...sheets.map((s, i) => ({
      path: `xl/worksheets/sheet${i + 1}.xml`,
      content: buildWorksheetXml(s),
    })),
  ];

  return buildZipBuffer(files).toString('base64');
}

/** Convert compare_prefectures output to a Base64-encoded xlsx string. */
export function comparePrefecturesToXlsxBase64(result: ComparePrefecturesOutput): string {
  const sheets: SheetSpec[] = [
    {
      name: 'ランキング',
      headers: ['順位', '都道府県', '投資スコア'],
      rows: result.ranking.map((r) => [r.rank, r.prefecture, r.score]),
    },
    {
      name: '詳細指標',
      headers: [
        '都道府県',
        'エリア',
        '地価（万円/㎡）',
        '地価変化率（%）',
        'リスクスコア',
        '人流スコア',
        '教育スコア',
        '企業スコア',
        '交通スコア',
        '商業スコア',
        '医療スコア',
        '総合投資スコア',
      ],
      rows: result.scores.map((s) => [
        s.prefecture,
        s.area,
        s.metrics.price != null ? Math.round((s.metrics.price / 10000) * 10) / 10 : '-',
        s.metrics.priceChangeRate ?? '-',
        s.metrics.riskScore ?? '-',
        s.metrics.humanFlowScore ?? '-',
        s.metrics.educationScore ?? '-',
        s.metrics.corporateScore ?? '-',
        s.metrics.transportScore ?? '-',
        s.metrics.commercialScore ?? '-',
        s.metrics.medicalScore ?? '-',
        s.metrics.investmentScore,
      ]),
    },
  ];

  if (result.diffs.length > 0) {
    sheets.push({
      name: '差分ハイライト',
      headers: ['指標', '基準', '比較', '差分', '方向'],
      rows: result.diffs.map((d) => [d.metric, d.base, d.target, d.delta, d.direction]),
    });
  }

  return buildWorkbookBase64(sheets);
}
