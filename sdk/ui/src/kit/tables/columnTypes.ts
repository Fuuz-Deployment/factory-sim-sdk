/*
 * columnTypes: the column TYPE registry shared by DenseTable and BigTable (pure TypeScript: no React, no DOM).
 *
 *   A type says how a value is shown, compared, filtered, edited and parsed:
 *     filterType   operator set in filterModel.ts          editor    which editor opens (text, multiline, number, select, multiselect, date, datetime, boolean)
 *     align        default alignment                        format    value -> display text (options give select labels; boolean = Yes / No)
 *     parse        typed text -> { ok, value } | { ok:false, error }   (the editor commit path validates through it)
 *     compare      sort comparator kind: 'number' | 'string' | 'date'
 *   Built-in: string, longText, number, date, dateTime, boolean, singleSelect, multiSelect, actions. `registerColumnType(def)` adds or replaces one.
 *   `column.type` names a type; DenseTable infers one from the data when it is omitted (`inferType`).
 */
import type { FilterType } from './filterModel';

export type ColumnTypeName = 'string' | 'longText' | 'number' | 'date' | 'dateTime' | 'boolean' | 'singleSelect' | 'multiSelect' | 'actions' | (string & {});
export type EditorKind = 'text' | 'multiline' | 'number' | 'select' | 'multiselect' | 'date' | 'datetime' | 'time' | 'color' | 'boolean';
export type TypeOption = { value: string; label: string };
/** Services a type needs (from TableServices): number parsing / formatting and the column's select options. */
export type TypeCtx = { options?: readonly TypeOption[]; parseNumber?: (t: string) => number | null; formatNumber?: (n: number) => string; formatDate?: (v: unknown, kind: 'date' | 'datetime') => string | undefined };
export type ParseResult = { ok: true; value: unknown } | { ok: false; error: string };
export interface ColumnTypeDef {
  name: ColumnTypeName;
  filterType: FilterType;
  editor: EditorKind;
  align?: 'left' | 'right' | 'center';
  compare: 'number' | 'string' | 'date';
  /** false: no editor, no sort (actions columns). */
  editable?: boolean;
  format: (value: unknown, ctx?: TypeCtx) => string | undefined;
  parse: (text: string, ctx?: TypeCtx) => ParseResult;
}

const isBlank = (v: unknown) => v === null || v === undefined || v === '' || (typeof v === 'number' && v !== v) || (v instanceof Date && Number.isNaN(v.getTime()));
const ok = (value: unknown): ParseResult => ({ ok: true, value });
const bad = (error: string): ParseResult => ({ ok: false, error });
const label = (ctx: TypeCtx | undefined, v: unknown) => ctx?.options?.find((o) => String(o.value) === String(v))?.label ?? String(v);
const optionOk = (ctx: TypeCtx | undefined, v: string) => !ctx?.options || ctx.options.some((o) => String(o.value) === v || o.label === v);
const optionValue = (ctx: TypeCtx | undefined, v: string) => ctx?.options?.find((o) => String(o.value) === v || o.label === v)?.value ?? v;
const pad = (n: number) => String(n).padStart(2, '0');

const TEXT = (name: ColumnTypeName, editor: EditorKind): ColumnTypeDef => ({ name, filterType: name === 'longText' ? 'longText' : 'string', editor, compare: 'string', format: (v) => (isBlank(v) ? undefined : String(v)), parse: (t) => ok(t) });
const NUMBER: ColumnTypeDef = {
  name: 'number', filterType: 'number', editor: 'number', align: 'right', compare: 'number',
  format: (v, ctx) => (isBlank(v) ? undefined : typeof v === 'number' ? (Number.isSafeInteger(v) ? String(v) : ctx?.formatNumber ? ctx.formatNumber(v) : String(v)) : String(v)),
  parse: (t, ctx) => { const s = t.trim(); if (!s) return ok(null); const n = ctx?.parseNumber ? ctx.parseNumber(s) : /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s.replace(/,/g, '')) ? Number(s.replace(/,/g, '')) : null; return n === null || !Number.isFinite(n) ? bad('A number is needed.') : ok(n); },
};
const dateParse = (withTime: boolean) => (t: string): ParseResult => {
  const s = t.trim();
  if (!s) return ok(null);
  if (!withTime) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return bad('A date like 2026-03-01 is needed.'); const d = new Date(s + 'T00:00:00'); return Number.isNaN(d.getTime()) || `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` !== s ? bad('That date does not exist.') : ok(s); }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? bad('A date and time is needed.') : ok(d.toISOString());
};
const DATE = (withTime: boolean): ColumnTypeDef => ({
  name: withTime ? 'dateTime' : 'date', filterType: withTime ? 'dateTime' : 'date', editor: withTime ? 'datetime' : 'date', compare: 'date',
  format: (v, ctx) => (isBlank(v) ? undefined : ctx?.formatDate?.(v, withTime ? 'datetime' : 'date') ?? (v instanceof Date ? v.toISOString() : String(v))),
  parse: dateParse(withTime),
});
const TRUE = new Set(['true', 'yes', 'y', '1', 'on']);
const FALSE = new Set(['false', 'no', 'n', '0', 'off']);
const BOOLEAN: ColumnTypeDef = {
  name: 'boolean', filterType: 'boolean', editor: 'boolean', align: 'center', compare: 'number',
  format: (v) => (isBlank(v) ? undefined : v === true || v === 'true' || v === 1 ? 'Yes' : 'No'),
  parse: (t) => { const s = t.trim().toLowerCase(); if (!s) return ok(null); if (TRUE.has(s)) return ok(true); if (FALSE.has(s)) return ok(false); return bad('Yes or No is needed.'); },
};
const SINGLE: ColumnTypeDef = {
  name: 'singleSelect', filterType: 'singleSelect', editor: 'select', compare: 'string',
  format: (v, ctx) => (isBlank(v) ? undefined : label(ctx, v)),
  parse: (t, ctx) => { const s = t.trim(); if (!s) return ok(null); return optionOk(ctx, s) ? ok(optionValue(ctx, s)) : bad('Pick one of the listed values.'); },
};
const MULTI: ColumnTypeDef = {
  name: 'multiSelect', filterType: 'multiSelect', editor: 'multiselect', compare: 'string',
  format: (v, ctx) => (Array.isArray(v) ? v.map((x) => label(ctx, x)).join(', ') || undefined : isBlank(v) ? undefined : label(ctx, v)),
  parse: (t, ctx) => { const parts = t.split(',').map((x) => x.trim()).filter(Boolean); const badOne = parts.find((x) => !optionOk(ctx, x)); return badOne ? bad(`"${badOne}" is not one of the listed values.`) : ok(parts.map((x) => optionValue(ctx, x))); },
};
const ACTIONS: ColumnTypeDef = { name: 'actions', filterType: 'string', editor: 'text', compare: 'string', editable: false, format: () => undefined, parse: (t) => ok(t) };

const registry = new Map<string, ColumnTypeDef>();
[TEXT('string', 'text'), TEXT('longText', 'multiline'), NUMBER, DATE(false), DATE(true), BOOLEAN, SINGLE, MULTI, ACTIONS].forEach((d) => registry.set(d.name, d));
const STRING = registry.get('string')!;

/** The definition of a type (unknown or missing names give `string`). */
export const getColumnType = (name?: string): ColumnTypeDef => registry.get(name ?? 'string') ?? STRING;
/** Adds or replaces a type (project-wide). */
export function registerColumnType(def: ColumnTypeDef): void { registry.set(def.name, def); }
export const columnTypeNames = (): string[] => Array.from(registry.keys());

const ISO_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const ISO_D = /^\d{4}-\d{2}-\d{2}$/;
/** A type for a column from sample values (first non-blank wins): numbers, booleans, Dates / ISO strings, arrays, else string. */
export function inferType(samples: readonly unknown[]): ColumnTypeName {
  for (const v of samples) {
    if (isBlank(v)) continue;
    if (typeof v === 'number') return 'number';
    if (typeof v === 'boolean') return 'boolean';
    if (v instanceof Date) return 'dateTime';
    if (Array.isArray(v)) return 'multiSelect';
    if (typeof v === 'string') return ISO_DT.test(v) ? 'dateTime' : ISO_D.test(v) ? 'date' : 'string';
    return 'string';
  }
  return 'string';
}
/** Parse a typed / pasted / edited value for a column type; `raw` that is not text passes through unchanged. */
export function parseForType(typeName: string | undefined, raw: unknown, ctx?: TypeCtx): ParseResult {
  if (typeof raw !== 'string') return ok(raw);
  return getColumnType(typeName).parse(raw, ctx);
}
