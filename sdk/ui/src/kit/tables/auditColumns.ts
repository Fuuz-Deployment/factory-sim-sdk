/*
 * auditColumns (pure): the MES DenseTable's Created / Updated columns (`audit` prop), ported from the MES kit's denseTable/tableTools.tsx
 * (readAudit, hasAudit; "@shared ui/table 2026.11.14b", deployed on mesIsa95 2026-11-28) and its DenseTable (the four columns).
 *
 * The values stay raw (an ISO date-time or a Date) and the table formats them like any date-time column (TableServices.formatDate, so the
 * tenant's format when the screen wires `tenantTableServices`); the MES table turned them into text first. Sort and filter use the instant.
 * The `audit` module (features/auditFeature.tsx) adds the user's switch, the right-click "Created ... by ..." header and the help entry.
 */
import type { CellValue } from './tableModel';

export type AuditInfo = { createdAt?: unknown; createdBy?: string; updatedAt?: unknown; updatedBy?: string };
export type AuditReader<R = any> = (row: R) => AuditInfo;

const blank = (v: unknown) => v === null || v === undefined || v === '';
const who = (u: any, id: any): string | undefined => (u && (u.name || u.displayName || u.username || u.email)) || (id ? String(id) : undefined);

/** Default reader: createdAt / updatedAt and createdByUser{name} / updatedByUser{name} (or createdBy / updatedBy, or the ...UserId) on the row. */
export function readAudit(r: any): AuditInfo {
  if (!r || typeof r !== 'object') return {};
  return { createdAt: r.createdAt, createdBy: who(r.createdByUser, r.createdBy ?? r.createdByUserId), updatedAt: r.updatedAt, updatedBy: who(r.updatedByUser, r.updatedBy ?? r.updatedByUserId) };
}

/** True when any of the first 25 rows carries a created or updated time. */
export const hasAudit = <R,>(rows: readonly R[], read: AuditReader<R> = readAudit): boolean => {
  const n = Math.min(rows.length, 25);
  for (let i = 0; i < n; i++) { const a = read(rows[i]); if (!blank(a.createdAt) || !blank(a.updatedAt)) return true; }
  return false;
};

/** An instant in ms (null for a blank or a value that is not a date). */
export const auditTime = (v: unknown): number | null => { if (blank(v)) return null; const t = v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(String(v)); return Number.isFinite(t) ? t : null; };
const asDate = (v: unknown): CellValue => { const t = auditTime(v); return t === null ? (blank(v) ? null : String(v)) : new Date(t); };

export const AUDIT_COLUMN_IDS = ['__createdAt', '__createdBy', '__updatedAt', '__updatedBy'] as const;

export type AuditColumn<R> = { id: string; header: string; width: number; kind?: 'date'; format?: 'datetime'; value: (r: R) => CellValue; sortValue?: (r: R) => CellValue; filterValue?: (r: R) => CellValue; groupable?: boolean; description: string; hideable?: boolean };

/** The four columns, in the MES order and widths. `read` is called through `get()` so a new reader needs no new columns. */
export function auditColumns<R>(get: () => AuditReader<R>): AuditColumn<R>[] {
  const at = (k: 'createdAt' | 'updatedAt') => (r: R) => asDate(get()(r)[k]);
  const ms = (k: 'createdAt' | 'updatedAt') => (r: R) => auditTime(get()(r)[k]);
  return [
    { id: '__createdAt', header: 'Created', width: 150, kind: 'date', format: 'datetime', value: at('createdAt'), sortValue: ms('createdAt'), filterValue: at('createdAt'), groupable: false, description: 'When the record was created.' },
    { id: '__createdBy', header: 'Created by', width: 120, value: (r) => get()(r).createdBy ?? null, description: 'Who created the record.' },
    { id: '__updatedAt', header: 'Updated', width: 150, kind: 'date', format: 'datetime', value: at('updatedAt'), sortValue: ms('updatedAt'), filterValue: at('updatedAt'), groupable: false, description: 'When the record was last changed.' },
    { id: '__updatedBy', header: 'Updated by', width: 120, value: (r) => get()(r).updatedBy ?? null, description: 'Who last changed the record.' },
  ];
}

/** The two lines of the right-click header ("Created <when> by <who>", "Updated ..."); empty when the row has neither. */
export function auditLines(a: AuditInfo, fmt: (v: unknown) => string): string[] {
  const out: string[] = [];
  if (!blank(a.createdAt)) out.push(`Created ${fmt(a.createdAt)}${a.createdBy ? ' by ' + a.createdBy : ''}`);
  if (!blank(a.updatedAt)) out.push(`Updated ${fmt(a.updatedAt)}${a.updatedBy ? ' by ' + a.updatedBy : ''}`);
  return out;
}
