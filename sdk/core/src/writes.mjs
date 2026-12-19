/*
 * writes.mjs — client write validation and the rejected-write counters.
 *
 * Every write a protocol client makes goes through checkWrite() before anything changes:
 *
 *   reason          status  when
 *   'unknown'       404     no such tag
 *   'not-writable'  403     the tag is read-only (client writes only)
 *   'type-mismatch' 400     the value is not of the tag's kind (text for a number, an object, an
 *                           unparsable date, an array for a scalar tag)
 *   'non-finite'    400     NaN or ±Infinity for a numeric tag
 *   'out-of-range'  400     outside the tag's range { min, max }, outside its data type (40000 for an
 *                           int16, a float32 overflow), or more elements than the array has
 *
 * The status is the HTTP-ish code the SDK has always thrown (403 / 404), so existing callers keep
 * working; a protocol server maps the reason to its own answer (MODBUS_EXCEPTION, OPCUA_STATUS below).
 *
 * WriteRejects counts rejections per tag and reason and logs them rate-limited: the first rejection
 * of a tag/reason is logged at once, later ones are folded into one summary line every 10 s.
 */
import { DATA_TYPES } from './types.mjs';

export const WRITE_REASONS = { unknown: 404, 'not-writable': 403, 'type-mismatch': 400, 'non-finite': 400, 'out-of-range': 400 };

/* Modbus exception for a reason: 02 Illegal Data Address for "nothing writable there", 03 Illegal Data Value otherwise */
export const MODBUS_EXCEPTION = { unknown: 2, 'not-writable': 2, 'type-mismatch': 3, 'non-finite': 3, 'out-of-range': 3 };
/* OPC UA status names for a reason */
export const OPCUA_STATUS = { unknown: 'BadNodeIdUnknown', 'not-writable': 'BadNotWritable', 'type-mismatch': 'BadTypeMismatch', 'non-finite': 'BadOutOfRange', 'out-of-range': 'BadOutOfRange' };

const BOOL_TEXT = /^(1|0|true|false|on|off|yes|no)$/i;
const has = v => v !== undefined && v !== null && v !== '' && Number.isFinite(+v);

const fail = (reason, message) => ({ reason, message });

/* the number a numeric write means, or a failure */
function numberOf(v) {
  if (typeof v === 'number') { return Number.isFinite(v) ? v : fail('non-finite', 'not a finite number: ' + v); }
  if (typeof v === 'boolean') { return v ? 1 : 0; }
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^[-+]?(nan|inf(inity)?)$/i.test(s)) { return fail('non-finite', 'not a finite number: ' + s); }
    const n = s === '' ? NaN : Number(s);
    return Number.isFinite(n) ? n : fail('type-mismatch', `"${v.length > 40 ? v.slice(0, 40) + '…' : v}" is not a number`);
  }
  if (typeof v === 'bigint') { return Number(v); }
  return fail('type-mismatch', `a ${v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v} is not a number`);
}

/* One scalar against the tag's data type and range: null when fine, else { reason, message }. */
export function checkScalar(tag, v) {
  const dt = DATA_TYPES[tag.dataType];
  if (!dt) { return fail('type-mismatch', 'unknown dataType ' + tag.dataType); }
  switch (dt.kind) {
    case 'bool': {
      if (typeof v === 'boolean') { return null; }
      if (typeof v === 'string') { return BOOL_TEXT.test(v.trim()) ? null : fail('type-mismatch', `"${v}" is not a bool`); }
      const n = numberOf(v);
      return typeof n === 'number' ? null : n;
    }
    case 'int': case 'float': {
      const n = numberOf(v);
      if (typeof n !== 'number') { return n; }
      if (dt.kind === 'int') {
        const r = Math.round(n);
        if (r < dt.min || r > dt.max) { return fail('out-of-range', `${n} is outside ${tag.dataType} (${dt.min}..${dt.max})`); }
      } else if (dt.f32 && !Number.isFinite(Math.fround(n))) {
        return fail('out-of-range', `${n} does not fit a float32`);
      }
      const rg = tag.range || {};
      if (has(rg.min) && n < +rg.min) { return fail('out-of-range', `${n} is below the minimum ${rg.min}`); }
      if (has(rg.max) && n > +rg.max) { return fail('out-of-range', `${n} is above the maximum ${rg.max}`); }
      return null;
    }
    case 'string':
      return v === null || v === undefined || typeof v === 'object' || typeof v === 'function' ? fail('type-mismatch', `a ${v === null ? 'null' : typeof v} is not text`) : null;
    case 'datetime': {
      if (v instanceof Date) { return Number.isFinite(v.getTime()) ? null : fail('type-mismatch', 'invalid date'); }
      if (typeof v === 'string') { return Number.isFinite(Date.parse(v)) || Number.isFinite(Number(v)) ? null : fail('type-mismatch', `"${v}" is not a date`); }
      const n = numberOf(v);
      return typeof n === 'number' ? null : n;
    }
  }
  return null;
}

/* A whole value (scalar, or an array for an array tag) against the tag: null when fine. */
export function checkValue(tag, value) {
  if (tag.arrayLength) {
    const list = Array.isArray(value) ? value : [value];
    if (list.length > tag.arrayLength) { return fail('out-of-range', `${list.length} elements for an array of ${tag.arrayLength}`); }
    for (let i = 0; i < list.length; i++) { const f = checkScalar(tag, list[i]); if (f) { return { ...f, message: `[${i}] ` + f.message }; } }
    return null;
  }
  if (Array.isArray(value)) {
    if (value.length !== 1) { return fail('type-mismatch', `an array of ${value.length} for a scalar tag`); }
    return checkScalar(tag, value[0]);
  }
  return checkScalar(tag, value);
}

/*
 * The full check for one write. tag: the tag definition or null (unknown id).
 *   writable  check tag.writable (client writes)       values  check type and range
 * → { ok: true } or { ok: false, id, reason, status, message }
 */
export function checkWrite(id, tag, value, { writable = true, values = true } = {}) {
  const no = (reason, message) => ({ ok: false, id, reason, status: WRITE_REASONS[reason], message });
  /* the 404 / 403 messages are the ones the SDK has always used */
  if (!tag) { return no('unknown', 'no tag ' + id); }
  if (writable && !tag.writable) { return no('not-writable', 'tag ' + id + ' is read-only'); }
  if (values) { const f = checkValue(tag, value); if (f) { return no(f.reason, `${id}: ${f.message}`); } }
  return { ok: true, id };
}

/* An Error carrying a rejected write (or the first of a batch): status, reason, rejected[]. */
export function writeError(rejected) {
  const first = rejected[0];
  const msg = rejected.length === 1 ? first.message : `${rejected.length} writes rejected, nothing written: ` + rejected.map(r => r.message).join('; ');
  return Object.assign(new Error(msg), { status: first.status, reason: first.reason, id: first.id, rejected, details: rejected });
}

/*
 * Rejected-write counters and rate-limited logging.
 *   log(level, line)   where lines go ('warn' for the first of a tag/reason, 'info' for summaries)
 *   clock              ms timestamps;  intervalMs  summary period (10 s)
 */
export class WriteRejects {
  constructor({ log = () => {}, clock = Date.now, intervalMs = 10000 } = {}) {
    this.logFn = log; this.clock = clock; this.intervalMs = intervalMs;
    this.reset();
  }

  reset() {
    this.total = 0;
    this.byTag = new Map();        /* id -> { reason -> count } */
    this.last = null;
    this.warned = new Set();       /* tag/reason keys already logged in this window */
    this.suppressed = new Map();   /* key -> count since the last summary */
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
  }

  record({ id, reason, message, source = 'client' }) {
    this.total++;
    const per = this.byTag.get(id) || {};
    per[reason] = (per[reason] || 0) + 1;
    this.byTag.set(id, per);
    this.last = { at: this.clock(), id, reason, message, source };
    const key = id + '\u0000' + reason;
    if (!this.warned.has(key)) {
      this.warned.add(key);
      this.logFn('warn', `write rejected (${reason}) from ${source}: ${message}`);
    } else {
      this.suppressed.set(key, (this.suppressed.get(key) || 0) + 1);
      if (!this.timer) { this.timer = setTimeout(() => this.flush(), this.intervalMs); this.timer.unref?.(); }
    }
  }

  /* log the summary of what was suppressed since the last one; a tag/reason that stayed quiet warns afresh next time */
  flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (!this.suppressed.size) { this.warned.clear(); return null; }
    const parts = [...this.suppressed].map(([k, n]) => { const [id, reason] = k.split('\u0000'); return `${id} ${reason} ×${n}`; });
    const n = [...this.suppressed.values()].reduce((a, b) => a + b, 0);
    const line = `${n} more rejected write${n === 1 ? '' : 's'} in the last ${Math.round(this.intervalMs / 1000)} s: ${parts.join(', ')}`;
    this.warned = new Set(this.suppressed.keys());
    this.suppressed.clear();
    this.logFn('info', line);
    return line;
  }

  stop() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }

  view() {
    return { total: this.total, byTag: Object.fromEntries(this.byTag), last: this.last };
  }
}
