/*
 * TableServices: everything the table used to reach for in the qms screens' globals (tenant date / number settings, the platform's
 * field descriptions and custom fields, where saved layouts live) is injected through ONE context. Every member is optional; with
 * no provider the table formats with Intl in the browser's locale, stores layouts in localStorage (try/catch) and shows no custom
 * fields, so the kit works without flows.
 *
 * A host wires its own implementations once, near the top of the screen:
 *
 *   <TableServicesProvider value={{ version: tenantVersion, formatDate: (v, kind) => fmtTenant(v, kind),
 *                                   describeFields: (model) => flowToDescriptions(model) }}>
 *
 * Bump `version` when the underlying settings change (the settings arrive late): consumers re-render and re-format.
 * Adapted from qms denseTable/tenantFormat.ts + localeNumber.tsx (formatting / parsing), without the fuuz.graphQL globals.
 */
import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { makeT, type LocaleText, type TranslateFn } from './localeText';
// one copy of the locale marks for the kit (formUtils has no imports); `marks` stays exported from here for existing importers
import { indianGrouping, marks } from '../forms/formUtils';
import { formatMoment } from '../components/tenantFormat';
export { marks };

export type DateKind = 'date' | 'datetime' | 'time';
export type TableStorage = { get: (key: string) => string | null; set: (key: string, value: string) => void; remove?: (key: string) => void };

export type TableServices = {
  /** Bump when tenant settings arrive so memoized cell text is recomputed. */
  version?: number;
  /** Date / date-time / time text. Return undefined to fall back to the default. */
  formatDate?: (v: unknown, kind: DateKind) => string | undefined;
  /** Display text of a number (max `decimals` fraction digits, default 2). Safe integers keep their exact text. */
  formatNumber?: (n: number, decimals?: number) => string;
  /** Typed text -> number | null (null = not a number in the user's locale). Used by the cell editor and paste. */
  parseNumber?: (text: string) => number | null;
  /** A number as the editor shows it (no grouping). */
  editNumberText?: (n: number) => string;
  /** Where saved layouts and views live. Default: window.localStorage in try/catch (a convenience, never required). */
  storage?: TableStorage;
  /** Field descriptions of a data model (column heading tooltips); called once per model. */
  describeFields?: (model: string) => Promise<Record<string, string>>;
  /** A HOOK returning extra columns for a model (custom fields...). Must be the same function for the provider's lifetime. */
  useExtraColumns?: (model: string | undefined, rows: readonly any[]) => any[];
  /** Locale for default number / date text and number parsing. Default: the MES rule, en-US with MES date text ("11/28/2026 2:34 PM"). */
  locale?: string;
  /** Translations of the table's own strings (see localeText.ts). */
  localeText?: Partial<LocaleText>;
  /** 'rtl' mirrors the table (columns, pinned sides, alignment, arrows); default: the document's direction. */
  direction?: 'ltr' | 'rtl';
};

const validLocale = (l?: string) => { try { return l && Intl.NumberFormat.supportedLocalesOf([l])[0] ? l : undefined; } catch { return undefined; } };
/* shared-ui: with no locale the table follows the MES rule (en-US numbers, MES "L" / "LT" date text), not the browser's language, so a
   screen shows the same text on every machine and an MES screen looks the same on the kit table. Pass `locale` to follow a language. */
const DEFAULT_LOCALE = 'en-US';
const MES_DATE_FMT: Record<DateKind, string> = { date: 'L', time: 'LT', datetime: 'L LT' };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const toDate = (v: unknown): Date | null => { if (v === null || v === undefined || v === '') return null; const d = v instanceof Date ? v : typeof v === 'number' ? new Date(v) : new Date(String(v)); return Number.isNaN(d.getTime()) ? null : d; };

export function defaultFormatDate(v: unknown, kind: DateKind, locale?: string): string | undefined {
  const given = validLocale(locale);
  if (!given) {
    if (kind === 'date' && typeof v === 'string' && ISO_DATE.test(v)) { const [y, m, d] = v.split('-').map(Number); return formatMoment(new Date(Date.UTC(y, m - 1, d, 12)), 'L', 'UTC', DEFAULT_LOCALE); }
    const d = toDate(v);
    return d ? formatMoment(d, MES_DATE_FMT[kind] ?? 'L LT', undefined, DEFAULT_LOCALE) : undefined;
  }
  const loc = given;
  if (kind === 'date' && typeof v === 'string' && ISO_DATE.test(v)) { const [y, m, d] = v.split('-').map(Number); return new Intl.DateTimeFormat(loc, { dateStyle: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12))); }
  const d = toDate(v);
  if (!d) return undefined;
  try {
    if (kind === 'date') return new Intl.DateTimeFormat(loc, { dateStyle: 'short' }).format(d);
    if (kind === 'time') return new Intl.DateTimeFormat(loc, { timeStyle: 'short' }).format(d);
    return new Intl.DateTimeFormat(loc, { dateStyle: 'short', timeStyle: 'short' }).format(d);
  } catch { return d.toLocaleString(); }
}

const nfCache = new Map<string, Intl.NumberFormat>();
export function defaultFormatNumber(n: number, decimals = 2, locale?: string): string {
  if (!Number.isFinite(n)) return '-';
  if (Number.isSafeInteger(n)) return String(n);
  try {
    const loc = validLocale(locale) ?? DEFAULT_LOCALE;
    /* shared-ui: a value that rounds to zero prints "0", not "-0" (the MES rule) */
    if (Math.abs(n) < 0.5 * Math.pow(10, -decimals)) n = 0;
    const k = loc + '|' + decimals;
    let f = nfCache.get(k);
    if (!f) { f = new Intl.NumberFormat(loc, { maximumFractionDigits: decimals }); nfCache.set(k, f); }
    return f.format(n);
  } catch { return n.toFixed(decimals); }
}

/** Typed text -> number. Group separators are accepted, the locale's decimal mark only; letters, exponents and two marks are refused. */
export function defaultParseNumber(text: string, locale?: string): number | null {
  const t = text.trim().replace(/[\s  ]/g, '');
  if (!t) return null;
  const { group, decimal } = marks(validLocale(locale) ?? DEFAULT_LOCALE);
  const g = group.replace(/[\s  ]/g, '');
  /* group marks only between groups of three (as the MES parseDecimal): otherwise de-DE "1.5" silently became 15 and en-US "1,2" 12 */
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* shared-ui: a locale that groups by two above the thousands (en-IN "12,34,567.5", the text defaultFormatNumber prints there) also
     accepts that shape; en-US "12,34,567" is still refused */
  const intPart = indianGrouping(validLocale(locale) ?? DEFAULT_LOCALE) ? `(?:\\d{1,3}(?:${esc(g)}\\d{3})+|\\d{1,2}(?:${esc(g)}\\d{2})+${esc(g)}\\d{3})` : `\\d{1,3}(?:${esc(g)}\\d{3})+`;
  if (g && t.includes(g) && !new RegExp(`^[+-]?${intPart}(?:${esc(decimal)}\\d*)?$`).test(t)) return null;
  let s = g ? t.split(g).join('') : t;
  if (decimal !== '.') { if (s.includes('.')) return null; s = s.split(decimal).join('.'); }
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function defaultEditNumberText(n: number, locale?: string): string {
  const { decimal } = marks(validLocale(locale) ?? DEFAULT_LOCALE);
  return String(n).replace('.', decimal);
}

export const defaultStorage: TableStorage = {
  get: (k) => { try { return window.localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { window.localStorage.setItem(k, v); } catch { /* a convenience only */ } },
  remove: (k) => { try { window.localStorage.removeItem(k); } catch { /* ignore */ } },
};

const EMPTY: any[] = [];
const noExtra = (): any[] => EMPTY;
export type ResolvedServices = Required<Pick<TableServices, 'version' | 'formatDate' | 'formatNumber' | 'parseNumber' | 'editNumberText' | 'storage' | 'useExtraColumns'>> & Pick<TableServices, 'describeFields' | 'locale' | 'localeText' | 'direction'> & { t: TranslateFn };

export function resolveServices(s: TableServices = {}): ResolvedServices {
  const loc = s.locale;
  return {
    version: s.version ?? 0,
    locale: loc,
    formatDate: (v, k) => s.formatDate?.(v, k) ?? defaultFormatDate(v, k, loc),
    formatNumber: s.formatNumber ?? ((n, d) => defaultFormatNumber(n, d, loc)),
    parseNumber: s.parseNumber ?? ((t) => defaultParseNumber(t, loc)),
    editNumberText: s.editNumberText ?? ((n) => defaultEditNumberText(n, loc)),
    storage: s.storage ?? defaultStorage,
    useExtraColumns: s.useExtraColumns ?? noExtra,
    describeFields: s.describeFields,
    localeText: s.localeText,
    direction: s.direction,
    t: makeT(s.localeText),
  };
}

const DEFAULT = resolveServices();
const Ctx = createContext<ResolvedServices>(DEFAULT);

export function TableServicesProvider({ value, children }: { value: TableServices; children: ReactNode }) {
  const parent = useContext(Ctx);
  const resolved = useMemo(() => {
    const r = resolveServices(value);
    // members the provider leaves out fall back to the PARENT provider, not the defaults, so providers nest
    const lt = { ...(parent.localeText ?? {}), ...(value.localeText ?? {}) };
    return { ...r, storage: value.storage ?? parent.storage, describeFields: value.describeFields ?? parent.describeFields, useExtraColumns: value.useExtraColumns ?? parent.useExtraColumns, localeText: lt, direction: value.direction ?? parent.direction, t: makeT(lt) };
  }, [value, parent]);
  return <Ctx.Provider value={resolved}>{children}</Ctx.Provider>;
}
export const useTableServices = (): ResolvedServices => useContext(Ctx);
