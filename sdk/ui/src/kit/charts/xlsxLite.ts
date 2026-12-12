/*
 * xlsxLite: a minimal .xlsx writer (OOXML in an uncompressed zip, no dependencies) for the chart "Excel" export.
 * One worksheet, text and number cells, bold header row, optional formula-injection guard (on by default).
 * Pure: buildXlsx() returns bytes; downloadXlsx() wraps them in a Blob for the browser.
 */

const te = new TextEncoder();

let crcTable: Uint32Array | null = null;
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) { crcTable = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** XML 1.0 cannot hold C0 controls (except tab, LF, CR) or lone surrogates: Excel calls such a file corrupt, so they are dropped. */
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
/**
 * CSV / TSV guard (OWASP): text that would be evaluated as a formula (starts with = + - @, tab or CR) gets a leading apostrophe.
 * Real numbers and plain-number strings ("-5", "+1.5e3") are untouched; already-neutralized values start with an apostrophe and do not
 * match again. For .xlsx the shared writer uses the quotePrefix cell style instead (see isFormulaLike / sheetXml).
 */
const PLAIN_NUMBER_RE = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
export function neutralizeFormula(s: string): string {
  if (!s) return s;
  const c = s.charCodeAt(0);
  if (c !== 61 && c !== 43 && c !== 45 && c !== 64 && c !== 9 && c !== 13) return s;
  return PLAIN_NUMBER_RE.test(s) ? s : "'" + s;
}
/** True for text a spreadsheet would evaluate: starts with = + - @ tab or CR and is not a plain number. */
export function isFormulaLike(s: string): boolean {
  if (!s) return false;
  const c = s.charCodeAt(0);
  return (c === 61 || c === 43 || c === 45 || c === 64 || c === 9 || c === 13) && !PLAIN_NUMBER_RE.test(s);
}
/** Excel's limit for the text of one cell. */
export const XLSX_MAX_CELL_CHARS = 32767;
const esc = (s: string) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const colName = (i: number): string => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

/** A number with a display format: dates are Excel serial numbers (see excelSerial). */
export type FmtCell = { v: number; fmt: 'date' | 'datetime' | 'integer' | 'decimal' };
export type Cell = string | number | FmtCell | null | undefined;
/** Excel's day number for a JS timestamp (UTC). */
export const excelSerial = (ms: number): number => ms / 86400000 + 25569;
const FMT_STYLE: Record<FmtCell['fmt'], number> = { date: 2, datetime: 3, integer: 4, decimal: 5 };
/** cellXfs indexes of the quotePrefix styles (plain and bold header): formula-looking text kept as text. */
const QUOTE_STYLE = 6, QUOTE_BOLD_STYLE = 7;

export interface XlsxOptions { /** column widths in characters (Excel units) */ colWidths?: number[]; /** freeze the header row and add a filter drop-down on every column */ freezeHeader?: boolean; sheetName?: string; /** Mark formula-looking text (= + - @ tab CR) with the quotePrefix cell style so it can never run as a formula (default true). */ escapeFormulas?: boolean; includeHeaders?: boolean; }

export const XLSX_MAX_ROWS = 1048576, XLSX_MAX_COLS = 16384;

export function sheetXml(rowsIn: Cell[][], o: XlsxOptions = {}): string {
  const guard = o.escapeFormulas !== false;
  // Excel refuses sheets beyond its limits: rows and columns past them are dropped
  const rows = rowsIn.length > XLSX_MAX_ROWS ? rowsIn.slice(0, XLSX_MAX_ROWS) : rowsIn;
  let nCols = 0;
  const body = rows.map((rowIn, ri) => {
    const r = rowIn.length > XLSX_MAX_COLS ? rowIn.slice(0, XLSX_MAX_COLS) : rowIn;
    if (r.length > nCols) nCols = r.length;
    const cells = r.map((v, ci) => {
      const ref = `${colName(ci)}${ri + 1}`;
      if (v == null || v === '') return '';
      if (typeof v === 'number') return isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : ''; // NaN / Infinity: blank, never the text "NaN"
      if (typeof v === 'object') return isFinite(v.v) ? `<c r="${ref}" s="${FMT_STYLE[v.fmt]}"><v>${v.v}</v></c>` : '';
      const full = String(v);
      const raw = full.length > XLSX_MAX_CELL_CHARS ? full.slice(0, XLSX_MAX_CELL_CHARS - 1) + '\u2026' : full; // Excel's cell limit: truncated with an ellipsis
      // formula-looking text (= + - @ tab CR, not a plain number) stays a string via the quotePrefix style: no visible apostrophe, and
      // editing the cell + Enter cannot turn it into a live formula. Headers get the bold + quotePrefix variant.
      const s = raw;
      const header = ri === 0 && o.includeHeaders !== false;
      const formulaLike = guard && isFormulaLike(raw);
      const style = formulaLike ? ` s="${header ? QUOTE_BOLD_STYLE : QUOTE_STYLE}"` : header ? ' s="1"' : '';
      return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${esc(s)}</t></is></c>`;
    }).join('');
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join('');
  const views = o.freezeHeader ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/></sheetView></sheetViews>' : '';
  const cols = o.colWidths && o.colWidths.length ? `<cols>${o.colWidths.slice(0, XLSX_MAX_COLS).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(1, Math.min(255, w))}" customWidth="1"/>`).join('')}</cols>` : '';
  const filter = o.freezeHeader && nCols > 0 && rows.length > 0 ? `<autoFilter ref="A1:${colName(nCols - 1)}${rows.length}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${views}${cols}<sheetData>${body}</sheetData>${filter}</worksheet>`;
}

interface Entry { name: string; data: Uint8Array; }

function zip(entries: Entry[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => [v & 255, (v >>> 8) & 255];
  const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const e of entries) {
    const name = te.encode(e.name);
    const crc = crc32(e.data);
    const local = Uint8Array.from([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(e.data.length), ...u32(e.data.length), ...u16(name.length), ...u16(0), ...name]);
    chunks.push(local, e.data);
    central.push(Uint8Array.from([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(e.data.length), ...u32(e.data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...name]));
    offset += local.length + e.data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = Uint8Array.from([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length), ...u32(cdSize), ...u32(offset), ...u16(0)]);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}

/** The bytes of an .xlsx workbook with one sheet. */
export function buildXlsx(rows: Cell[][], o: XlsxOptions = {}): Uint8Array {
  const name = esc((o.sheetName || 'Chart').replace(/[\\/?*[\]:']/g, ' ').slice(0, 31).trim() || 'Chart');
  const files: Entry[] = [
    { name: '[Content_Types].xml', data: te.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>') },
    { name: '_rels/.rels', data: te.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
    { name: 'xl/workbook.xml', data: te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: te.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>') },
    { name: 'xl/styles.xml', data: te.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" quotePrefix="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" quotePrefix="1"/></cellXfs></styleSheet>') },
    { name: 'xl/worksheets/sheet1.xml', data: te.encode(sheetXml(rows, o)) },
  ];
  return zip(files);
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function downloadXlsx(name: string, rows: Cell[][], o: XlsxOptions = {}) {
  const blob = new Blob([buildXlsx(rows, o) as unknown as BlobPart], { type: XLSX_MIME });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `${name}.xlsx`;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
}
