/*
 * filterModel: the serializable filter model of the table (the counterpart of MUI X's GridFilterModel) and the operator registry.
 * Pure TypeScript: compiles a model into one row predicate.
 *
 *   model   { items: [{ id, field, operator, value, value2? }], logic: 'and' | 'or' }       controlled with filterModel / onFilterModelChange
 *   types   string, number, date, dateTime, boolean, singleSelect, multiSelect, longText (see columnTypes.ts); each has its operator list
 *   custom  column.filterOperators adds / replaces operators:  { id, label, args, test(cell, value, value2) => boolean }
 *   rules   an item whose operator needs a value and has none is ignored (like MUI); isEmpty / isNotEmpty need none; isAnyOf takes an array
 */
import { nextLocalDay, toTime } from './dateOnly';
import { isBlank } from './tableModel';

export type FilterLogic = 'and' | 'or';
export type FilterItem = { id: string; field: string; operator: string; value?: unknown; value2?: unknown };
export type FilterModel = { items: FilterItem[]; logic: FilterLogic };
export const EMPTY_FILTER_MODEL: FilterModel = { items: [], logic: 'and' };

/** What an operator sees about one cell. */
export type FilterCell = { raw: unknown; text: string };
export type FilterOperator = {
  id: string;
  label: string;
  /** 0 = no value, 1 = one value, 2 = two values (between), 'list' = an array (isAnyOf). */
  args: 0 | 1 | 2 | 'list';
  test: (cell: FilterCell, value: unknown, value2?: unknown) => boolean;
};

const low = (v: unknown) => String(v ?? '').toLowerCase();
const num = (v: unknown): number => { if (typeof v === 'number') return v; if (v instanceof Date) return v.getTime(); const t = String(v ?? '').trim().replace(/,/g, ''); return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN; };
const time = toTime; // date-only text = the local day
const nextDay = nextLocalDay;
const isArr = (v: unknown): v is unknown[] => Array.isArray(v);
const blank = (c: FilterCell) => isBlank(c.raw) || (isArr(c.raw) && c.raw.length === 0);
const EMPTY_OPS: FilterOperator[] = [
  { id: 'isEmpty', label: 'is empty', args: 0, test: (c) => blank(c) },
  { id: 'isNotEmpty', label: 'is not empty', args: 0, test: (c) => !blank(c) },
];
const anyOf = (eq: (c: FilterCell, x: unknown) => boolean): FilterOperator => ({ id: 'isAnyOf', label: 'is any of', args: 'list', test: (c, v) => isArr(v) && v.some((x) => eq(c, x)) });

const STRING_OPS: FilterOperator[] = [
  { id: 'contains', label: 'contains', args: 1, test: (c, v) => c.text.toLowerCase().includes(low(v)) },
  { id: 'doesNotContain', label: 'does not contain', args: 1, test: (c, v) => !c.text.toLowerCase().includes(low(v)) },
  { id: 'equals', label: 'equals', args: 1, test: (c, v) => c.text.toLowerCase() === low(v) },
  { id: 'doesNotEqual', label: 'does not equal', args: 1, test: (c, v) => c.text.toLowerCase() !== low(v) },
  { id: 'startsWith', label: 'starts with', args: 1, test: (c, v) => c.text.toLowerCase().startsWith(low(v)) },
  { id: 'endsWith', label: 'ends with', args: 1, test: (c, v) => c.text.toLowerCase().endsWith(low(v)) },
  ...EMPTY_OPS,
  anyOf((c, x) => c.text.toLowerCase() === low(x)),
];
const NUMBER_OPS: FilterOperator[] = [
  { id: '=', label: '=', args: 1, test: (c, v) => num(c.raw) === num(v) },
  { id: '!=', label: '!=', args: 1, test: (c, v) => !(num(c.raw) === num(v)) },
  { id: '>', label: '>', args: 1, test: (c, v) => num(c.raw) > num(v) },
  { id: '>=', label: '>=', args: 1, test: (c, v) => num(c.raw) >= num(v) },
  { id: '<', label: '<', args: 1, test: (c, v) => num(c.raw) < num(v) },
  { id: '<=', label: '<=', args: 1, test: (c, v) => num(c.raw) <= num(v) },
  { id: 'between', label: 'between', args: 2, test: (c, a, b) => num(c.raw) >= num(a) && num(c.raw) <= num(b) },
  ...EMPTY_OPS,
  anyOf((c, x) => num(c.raw) === num(x)),
];
const dateOps = (): FilterOperator[] => [
  { id: 'is', label: 'is', args: 1, test: (c, v) => { const t = time(c.raw), a = time(v); return t >= a && t < nextDay(a); } },
  { id: 'not', label: 'is not', args: 1, test: (c, v) => { const t = time(c.raw), a = time(v); return !(t >= a && t < nextDay(a)); } },
  { id: 'after', label: 'is after', args: 1, test: (c, v) => time(c.raw) >= nextDay(time(v)) },
  { id: 'onOrAfter', label: 'is on or after', args: 1, test: (c, v) => time(c.raw) >= time(v) },
  { id: 'before', label: 'is before', args: 1, test: (c, v) => time(c.raw) < time(v) },
  { id: 'onOrBefore', label: 'is on or before', args: 1, test: (c, v) => time(c.raw) < nextDay(time(v)) },
  { id: 'between', label: 'is between', args: 2, test: (c, a, b) => time(c.raw) >= time(a) && time(c.raw) < nextDay(time(b)) },
  ...EMPTY_OPS,
];
const same = (a: unknown, b: unknown) => (typeof a === 'number' || typeof b === 'number' ? num(a) === num(b) : String(a) === String(b));
const BOOLEAN_OPS: FilterOperator[] = [
  { id: 'is', label: 'is', args: 1, test: (c, v) => (c.raw === true || c.raw === 'true' || c.raw === 1) === (v === true || v === 'true') && !isBlank(c.raw) },
  ...EMPTY_OPS,
];
const SINGLE_OPS: FilterOperator[] = [
  { id: 'is', label: 'is', args: 1, test: (c, v) => !isBlank(c.raw) && same(c.raw, v) },
  { id: 'not', label: 'is not', args: 1, test: (c, v) => isBlank(c.raw) || !same(c.raw, v) },
  anyOf((c, x) => !isBlank(c.raw) && same(c.raw, x)),
  ...EMPTY_OPS,
];
const MULTI_OPS: FilterOperator[] = [
  { id: 'contains', label: 'has', args: 1, test: (c, v) => isArr(c.raw) && c.raw.some((x) => same(x, v)) },
  { id: 'containsAll', label: 'has all of', args: 'list', test: (c, v) => isArr(c.raw) && isArr(v) && v.every((y) => (c.raw as unknown[]).some((x) => same(x, y))) },
  { id: 'isAnyOf', label: 'has any of', args: 'list', test: (c, v) => isArr(c.raw) && isArr(v) && v.some((y) => (c.raw as unknown[]).some((x) => same(x, y))) },
  ...EMPTY_OPS,
];
export type FilterType = 'string' | 'longText' | 'number' | 'date' | 'dateTime' | 'boolean' | 'singleSelect' | 'multiSelect';
export const OPERATORS_BY_TYPE: Record<FilterType, FilterOperator[]> = {
  string: STRING_OPS, longText: STRING_OPS, number: NUMBER_OPS, date: dateOps(), dateTime: dateOps(), boolean: BOOLEAN_OPS, singleSelect: SINGLE_OPS, multiSelect: MULTI_OPS,
};

/** Operators of a column: its own list (column.filterOperators) replaces the type's; `extra` adds to the type's. */
export function operatorsFor(type: FilterType, custom?: FilterOperator[], extra?: FilterOperator[]): FilterOperator[] {
  if (custom) return custom;
  const base = OPERATORS_BY_TYPE[type] ?? STRING_OPS;
  if (!extra?.length) return base;
  const ids = new Set(extra.map((o) => o.id));
  return [...base.filter((o) => !ids.has(o.id)), ...extra];
}

/** Does the item carry enough to be applied? (needs-a-value operators without a value are skipped.) */
export function itemActive(item: FilterItem, op: FilterOperator | undefined): boolean {
  if (!op) return false;
  if (op.args === 0) return true;
  if (op.args === 'list') return isArr(item.value) && item.value.length > 0;
  if (op.args === 2) return !isBlank(item.value) && !isBlank(item.value2);
  return !isBlank(item.value);
}

export type FilterColumnInfo<R> = { type: FilterType; raw: (row: R) => unknown; text: (row: R) => string; operators?: FilterOperator[] };
/** Compiles the model into one row predicate (null when no item is applicable). Items on an unknown field or operator are ignored. */
export function compileFilterModel<R>(model: FilterModel | undefined, column: (field: string) => FilterColumnInfo<R> | undefined): ((row: R) => boolean) | null {
  if (!model || !model.items.length) return null;
  const tests: ((row: R) => boolean)[] = [];
  for (const item of model.items) {
    const col = column(item.field);
    if (!col) continue;
    const op = operatorsFor(col.type, col.operators).find((o) => o.id === item.operator);
    if (!itemActive(item, op)) continue;
    const o = op!;
    tests.push((row) => { try { return o.test({ raw: col.raw(row), text: col.text(row) }, item.value, item.value2); } catch { return false; } });
  }
  if (!tests.length) return null;
  if (model.logic === 'or') return (row) => { for (let i = 0; i < tests.length; i++) if (tests[i](row)) return true; return false; };
  return (row) => { for (let i = 0; i < tests.length; i++) if (!tests[i](row)) return false; return true; };
}

let counter = 0;
export const newFilterId = () => 'f' + ++counter + Math.random().toString(36).slice(2, 6);
/** Reads a saved model defensively (objects or JSON text). */
export function parseFilterModel(input: unknown): FilterModel {
  let j: any = input;
  if (typeof j === 'string') { try { j = JSON.parse(j); } catch { j = null; } }
  if (!j || typeof j !== 'object') return { items: [], logic: 'and' };
  const items: FilterItem[] = [];
  for (const it of Array.isArray(j.items) ? j.items : []) {
    if (!it || typeof it.field !== 'string' || typeof it.operator !== 'string') continue;
    items.push({ id: typeof it.id === 'string' ? it.id : newFilterId(), field: it.field, operator: it.operator, value: it.value, value2: it.value2 });
  }
  return { items, logic: j.logic === 'or' ? 'or' : 'and' };
}

const TEXT_MAP: Record<string, string> = { contains: 'contains', notContains: 'doesNotContain', equals: 'equals', notEquals: 'doesNotEqual', starts: 'startsWith', ends: 'endsWith', empty: 'isEmpty', notEmpty: 'isNotEmpty' };
const NUM_MAP: Record<string, string> = { eq: '=', ne: '!=', gt: '>', ge: '>=', lt: '<', le: '<=', between: 'between', empty: 'isEmpty', notEmpty: 'isNotEmpty' };
const DATE_MAP: Record<string, string> = { on: 'is', before: 'before', after: 'after', between: 'between', empty: 'isEmpty', notEmpty: 'isNotEmpty' };
/** The column-menu filter ({ op, a, b, set }) as filter-model items (id `menu:<field>[:n]`), so a server query carries it. A value set becomes isAnyOf; an inactive filter gives no items. */
export function colFilterToItems(field: string, f: { op: string; a?: string; b?: string; set?: string[] } | undefined, kind: 'text' | 'number' | 'date'): FilterItem[] {
  if (!f) return [];
  const items: FilterItem[] = [];
  const map = kind === 'number' ? NUM_MAP : kind === 'date' ? DATE_MAP : TEXT_MAP;
  const operator = map[f.op];
  const needs = operator === 'isEmpty' || operator === 'isNotEmpty' ? 0 : operator === 'between' ? 2 : 1;
  /* a number operand is parsed like the client filter does (thousands commas allowed); one that is not a number is dropped, never sent as NaN */
  const operand = (v?: string): string | number | undefined => { if (kind !== 'number') return v || undefined; if (v === undefined || v === '') return undefined; const x = num(v); return Number.isFinite(x) ? x : undefined; };
  const a = operand(f.a), b = operand(f.b);
  if (operator && (needs === 0 || (needs === 1 && a !== undefined) || (needs === 2 && (a !== undefined || b !== undefined)))) {
    const half = needs === 2 && !(a !== undefined && b !== undefined);
    items.push({ id: `menu:${field}`, field, operator: half ? (a !== undefined ? (kind === 'number' ? '>=' : 'onOrAfter') : (kind === 'number' ? '<=' : 'onOrBefore')) : operator, value: half ? (a ?? b) : a, value2: needs === 2 && !half ? b : undefined });
  }
  if (f.set) items.push({ id: `menu:${field}:set`, field, operator: 'isAnyOf', value: f.set.map((x) => (x === '(blank)' ? '' : x)) });
  return items;
}
/** Model with the column-menu items of `field` replaced by `items` (other conditions untouched). */
export function withMenuItems(model: FilterModel, field: string, items: FilterItem[]): FilterModel {
  return { ...model, items: [...model.items.filter((i) => !(i.id === `menu:${field}` || i.id === `menu:${field}:set`)), ...items] };
}
