/*
 * Tenant date / time and number settings: the tenant hook the QMS-derived kit left out.
 *
 * Source: the MES kit's denseTable/tenantFormat.ts ("@shared ui/table 2026.11.13j") and the tenant half of denseTable/localeNumber.tsx
 * ("@shared ui/table 2026.11.13t"), as deployed on mesIsa95 (snapshot 2026-11-28; identical in all 56 / 58 screens that embed them,
 * e.g. cmms/workOrders). The formatting is copied unchanged. One change, for README rule 9 (kit components never fetch): the MES module
 * read the settings itself (`fuuz.graphQL('{ currentUser { settingValues } }')`); here the screen hands them in, either directly
 * (`setTenantSettings(values)`) or as a callback (`loadTenantSettings(read)`). The flow shape is in CONTRACTS.md section 7.
 *
 * The platform keeps the tenant's (and the user's) display settings in the user's resolved settings:
 *   currentUser { settingValues }  ->  DateFormat ("L"), DateTimeFormat ("L LT"), TimeFormat ("LT"), TimeZone ("America/Detroit"), Locale (null = the browser's),
 *   AlwaysDisplayTimeZones, FloatFormat ("0,0.[00000000]"), IntegerFormat ("0,0"), ...  (moment-style date tokens, Numeral-style number shapes).
 * They are held once per page (module store), then every table and field formats with them, so createdAt / updatedAt and any date column
 * agree with the rest of the platform. Until the settings arrive the browser's own locale and time zone are used.
 */
import { useEffect, useState } from 'react';
import { DEFAULT_NUMBER_SETTINGS, browserLocale, validLocale, type NumberSettings } from '../forms/formUtils';

export type TenantSettings = {
  DateFormat?: string; DateTimeFormat?: string; TimeFormat?: string; TimeZone?: string | null; Locale?: string | null; AlwaysDisplayTimeZones?: boolean;
  FloatFormat?: string; IntegerFormat?: string;
};

let settings: TenantSettings = {};
let version = 0;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();

export const tenantSettings = () => settings;
/** The current settings version (bumps on every set): put it in memo dependencies, or in TableServices `version`. */
export const tenantVersion = () => version;
/** Test / host hook: set the settings directly. Re-renders every component that uses useTenantFormat / useNumberSettings. */
export function setTenantSettings(s: TenantSettings) { settings = s || {}; version++; subs.forEach((f) => f()); }
/**
 * Reads the settings ONCE per page through the screen's own callback (it wraps the flow / query; the kit never fetches) and stores them.
 * Later calls return the same promise. A rejection or a non-object answer keeps the browser's locale and zone (as the MES did).
 */
export function loadTenantSettings(read: () => Promise<unknown>): Promise<void> {
  if (!loading) {
    loading = (async () => {
      try {
        const v = await read();
        if (v && typeof v === 'object') setTenantSettings(v as TenantSettings);
      } catch { /* the browser's locale and zone stay in use */ }
    })();
  }
  return loading;
}
/** Test hook: forget the settings and the one-per-page read. */
export function resetTenantSettings() { loading = null; setTenantSettings({}); }

/** Re-renders the caller when the settings arrive; returns a version number to put in memo dependencies. With `read`, starts the one-per-page read. */
export function useTenantFormat(read?: () => Promise<unknown>): number {
  const [v, setV] = useState(version);
  useEffect(() => {
    const f = () => setV(version);
    subs.add(f);
    if (read) void loadTenantSettings(read);
    f();
    return () => { subs.delete(f); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

const ISO_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ISO_D = /^\d{4}-\d{2}-\d{2}$/;
export const looksIsoDateTime = (s: unknown): s is string => typeof s === 'string' && ISO_DT.test(s);
export const looksIsoDate = (s: unknown): s is string => typeof s === 'string' && ISO_D.test(s);

const zoneOk = (tz?: string | null) => { if (!tz) return undefined; try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return undefined; } };
/* shared-ui: every '_' becomes '-' (zh_Hant_TW) and a tag Intl refuses ('en US') falls back to the browser locale; the MES passed it on, and
   Intl.DateTimeFormat threw a RangeError out of formatMoment (a crashed table cell). */
const localeOf = (l?: string | null) => (l && String(l).trim() ? validLocale(String(l).trim().replace(/_/g, '-')) ?? undefined : undefined);
const p2 = (n: number | string) => String(n).padStart(2, '0');

/** Formats an instant with a moment-style format ("L LT", "YYYY-MM-DD HH:mm", "MMM D, h:mm A", [literal]) in the given zone and locale. */
export function formatMoment(d: Date, fmt: string, tz?: string | null, locale?: string | null): string {
  const zone = zoneOk(tz);
  const loc = localeOf(locale);
  const num = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' }).formatToParts(d);
  const g = (t: string) => num.find((x) => x.type === t)?.value ?? '';
  const Y = Number(g('year')), M = Number(g('month')), D = Number(g('day')), H = Number(g('hour')) % 24, m = Number(g('minute')), s = Number(g('second'));
  const named = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc, { timeZone: zone, ...o }).format(d);
  const off = () => { try { const t = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(d).find((x) => x.type === 'timeZoneName')?.value || ''; const r = /GMT([+-]\d{2}:\d{2})/.exec(t); return r ? r[1] : '+00:00'; } catch { return ''; } };
  const tzName = () => { try { return new Intl.DateTimeFormat(loc, { timeZone: zone, timeZoneName: 'short' }).formatToParts(d).find((x) => x.type === 'timeZoneName')?.value || ''; } catch { return ''; } };
  const h12 = H % 12 || 12;
  const T: Record<string, () => string> = {
    LLLL: () => named({ dateStyle: 'full', timeStyle: 'short' }),
    LLL: () => named({ dateStyle: 'long', timeStyle: 'short' }),
    LTS: () => named({ hour: 'numeric', minute: '2-digit', second: '2-digit' }),
    LT: () => named({ hour: 'numeric', minute: '2-digit' }),
    LL: () => named({ year: 'numeric', month: 'long', day: 'numeric' }),
    L: () => named({ year: 'numeric', month: '2-digit', day: '2-digit' }),
    ll: () => named({ year: 'numeric', month: 'short', day: 'numeric' }),
    l: () => named({ year: 'numeric', month: 'numeric', day: 'numeric' }),
    YYYY: () => String(Y), YY: () => String(Y).slice(-2),
    MMMM: () => named({ month: 'long' }), MMM: () => named({ month: 'short' }), MM: () => p2(M), M: () => String(M),
    DD: () => p2(D), D: () => String(D),
    dddd: () => named({ weekday: 'long' }), ddd: () => named({ weekday: 'short' }),
    HH: () => p2(H), H: () => String(H), hh: () => p2(h12), h: () => String(h12),
    mm: () => p2(m), m: () => String(m), ss: () => p2(s), s: () => String(s),
    A: () => (H >= 12 ? 'PM' : 'AM'), a: () => (H >= 12 ? 'pm' : 'am'),
    ZZ: () => off().replace(':', ''), Z: off, z: tzName,
  };
  return fmt.replace(/\[([^\]]*)\]|LLLL|LLL|LTS|LT|LL|L|ll|l|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|m|ss|s|A|a|ZZ|Z|z/g, (tok, lit) => (lit !== undefined ? lit : T[tok] ? T[tok]() : tok));
}

const toD = (v: unknown): Date | null => {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : typeof v === 'number' ? new Date(v) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
};

/** A date-time in the tenant's DateTimeFormat / zone / locale ('' when empty or not a date). */
export function fmtDateTimeTenant(v: unknown): string {
  const d = toD(v);
  if (!d) return '';
  const s = settings;
  const out = formatMoment(d, s.DateTimeFormat || 'L LT', s.TimeZone, s.Locale);
  return s.AlwaysDisplayTimeZones ? out + ' ' + formatMoment(d, 'z', s.TimeZone, s.Locale) : out;
}
/** A calendar date. A bare YYYY-MM-DD is a calendar date, not an instant: it is never shifted by the time zone. */
export function fmtDateTenant(v: unknown): string {
  const s = settings;
  if (looksIsoDate(v)) { const [y, m, d] = v.split('-').map(Number); return formatMoment(new Date(Date.UTC(y, m - 1, d, 12)), s.DateFormat || 'L', 'UTC', s.Locale); }
  const d = toD(v);
  return d ? formatMoment(d, s.DateFormat || 'L', s.TimeZone, s.Locale) : '';
}
export function fmtTimeTenant(v: unknown): string {
  const d = toD(v);
  return d ? formatMoment(d, settings.TimeFormat || 'LT', settings.TimeZone, settings.Locale) : '';
}
/** What a table prints for a Date, an ISO date-time or (format 'date') a date string. format: false keeps the raw text. */
export function fmtTenant(v: unknown, format?: 'date' | 'datetime' | 'time' | false): string | undefined {
  if (format === false) return undefined;
  if (format === 'date') return fmtDateTenant(v) || undefined;
  if (format === 'time') return fmtTimeTenant(v) || undefined;
  if (format === 'datetime') return fmtDateTimeTenant(v) || undefined;
  if (v instanceof Date) return fmtDateTimeTenant(v) || undefined;
  if (looksIsoDateTime(v)) return fmtDateTimeTenant(v) || undefined;
  return undefined;
}

/* ------------------------------------------------------------------ numbers (the tenant half of localeNumber.tsx) */

/** The number settings in a settingValues object (Locale / FloatFormat / IntegerFormat; Locale falls back to the browser's, formats to the platform defaults). */
export function numberSettingsFrom(t: TenantSettings | null | undefined): NumberSettings {
  const v = (t || {}) as TenantSettings;
  return {
    locale: localeOf(v.Locale) || validLocale(browserLocale()) || 'en-US',
    floatFormat: typeof v.FloatFormat === 'string' && v.FloatFormat ? v.FloatFormat : DEFAULT_NUMBER_SETTINGS.floatFormat,
    integerFormat: typeof v.IntegerFormat === 'string' && v.IntegerFormat ? v.IntegerFormat : DEFAULT_NUMBER_SETTINGS.integerFormat,
  };
}
/** The tenant's number settings as the platform resolves them for the signed-in user (user value, else role, else tenant default). */
export const currentNumberSettings = (): NumberSettings => numberSettingsFrom(settings);
/** Re-renders when the settings arrive; until then the browser's locale and the platform's default formats are used. */
export function useNumberSettings(): NumberSettings {
  useTenantFormat();
  return currentNumberSettings();
}

/**
 * The tenant date formatting as TableServices members (kit addition, not in the MES): `<TableServicesProvider value={tenantTableServices(useTenantFormat())}>`.
 * Only dates: the table's number text is left to TableServices (see the PR's conflict list).
 */
export function tenantTableServices(v: number = version): { version: number; formatDate: (value: unknown, kind: 'date' | 'datetime' | 'time') => string | undefined } {
  return { version: v, formatDate: (value, kind) => fmtTenant(value, kind) };
}
