/*
 * config.mjs — the device config shape, its defaults, validation, and tag CSV.
 *
 * config = {
 *   schemaVersion: 1, preset: '<preset id>',
 *   device:  { name, description, identity: {…app}, updateMs, timeFactor, seed, run: 'run'|'stop' },
 *   model:   { initial, states: {…} }                         (model.mjs)
 *   groups:  [ { id, name, updateMs } ]                       (rate groups)
 *   tags:    [ tag ]
 *   alarms:  [ { id, code, text, severity, category } ]       (catalog)
 *   scenarios: [ { id, name, description, steps: [ … ] } ]    (scenarios.mjs)
 *   randomFaults: [ { type, target, params, mtbfS, durationS, enabled } ]
 *   settings: { … }                                           app-defined (opts.validateSettings checks it)
 *   postings: [ { id, name, counter, everyN, fields, … } ]   production postings (postings.mjs)
 *   alarmAck: { tag?, allTag? }   acknowledgment from clients: write an alarm key, id or code to `tag`
 *             (string or numeric, writable), or true to `allTag` (bool, writable); the simulator acks and resets it
 * }
 * tag = { id, name, description, dataType, arrayLength?, maxLength?, unit, range: {min,max},
 *         writable, updateMs?, group?, generator, noise: {sigma}, decimals, alarms: [], address: {} }
 */
import { DATA_TYPES, isNumericType } from './types.mjs';
import { GENERATOR_TYPES, validateGenerator } from './generators.mjs';
import { validateLimit } from './alarms.mjs';
import { validateFault } from './faults.mjs';
import { validateSteps } from './scenarios.mjs';
import { validatePostings } from './postings.mjs';

export const TAG_ID = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const MIN_UPDATE_MS = 50;

export function normalizeTag(t) {
  const tag = {
    id: t.id,
    name: t.name ?? t.id,
    description: t.description ?? '',
    dataType: t.dataType ?? 'float64',
    unit: t.unit ?? '',
    writable: !!t.writable,
    generator: t.generator ?? { type: 'manual', value: 0 },
    address: t.address ?? {},
    alarms: Array.isArray(t.alarms) ? t.alarms : []
  };
  for (const k of ['arrayLength', 'maxLength', 'updateMs', 'group', 'decimals', 'noise', 'range']) { if (t[k] !== undefined && t[k] !== null && t[k] !== '') { tag[k] = t[k]; } }
  return tag;
}

export function normalizeConfig(c) {
  const cfg = structuredClone(c || {});
  cfg.schemaVersion = 1;
  cfg.device = { name: 'DEVICE-01', description: '', identity: {}, updateMs: 1000, timeFactor: 1, seed: '1', run: 'run', ...(cfg.device || {}) };
  cfg.device.identity = cfg.device.identity || {};
  cfg.model = cfg.model || { initial: 'Running', states: { Running: {} } };
  cfg.groups = Array.isArray(cfg.groups) ? cfg.groups : [];
  cfg.tags = (Array.isArray(cfg.tags) ? cfg.tags : []).map(normalizeTag);
  cfg.alarms = Array.isArray(cfg.alarms) ? cfg.alarms : [];
  cfg.scenarios = Array.isArray(cfg.scenarios) ? cfg.scenarios : [];
  cfg.randomFaults = Array.isArray(cfg.randomFaults) ? cfg.randomFaults : [];
  cfg.postings = Array.isArray(cfg.postings) ? cfg.postings : [];
  cfg.alarmAck = cfg.alarmAck && typeof cfg.alarmAck === 'object' && !Array.isArray(cfg.alarmAck) ? cfg.alarmAck : {};
  cfg.settings = cfg.settings && typeof cfg.settings === 'object' && !Array.isArray(cfg.settings) ? cfg.settings : {};
  return cfg;
}

/*
 * Validate one tag. `ctx` = { tagIds: Set (all ids, for follow/deviation), groups: Set,
 * validateAddress?: (tag, { tags, settings }) => string[] (the app's own address rules; `tags` are the
 * OTHER tags, for overlap checks), tags?: [], settings?: {} }.
 */
export function validateTag(t, ctx = {}) {
  const errs = [];
  if (!t || typeof t !== 'object') { return ['tag must be an object']; }
  if (!TAG_ID.test(t.id || '')) { errs.push('id must match ' + TAG_ID + ' (letters, digits, _; not starting with a digit)'); }
  if (!DATA_TYPES[t.dataType]) { errs.push('unknown dataType ' + JSON.stringify(t.dataType)); }
  if (t.arrayLength !== undefined && !(Number.isInteger(+t.arrayLength) && +t.arrayLength > 0 && +t.arrayLength <= 10000)) { errs.push('arrayLength must be 1..10000'); }
  if (t.updateMs !== undefined && !(+t.updateMs >= MIN_UPDATE_MS)) { errs.push('updateMs must be >= ' + MIN_UPDATE_MS); }
  if (t.group !== undefined && ctx.groups && !ctx.groups.has(t.group)) { errs.push('unknown group ' + t.group); }
  if (t.range && (+t.range.max < +t.range.min)) { errs.push('range.max must be >= range.min'); }
  errs.push(...validateGenerator(t.generator, ctx.tagIds).map(e => 'generator: ' + e));
  (t.alarms || []).forEach((a, i) => errs.push(...validateLimit(a).map(e => `alarms[${i}]: ` + e)));
  if (ctx.validateAddress) { errs.push(...(ctx.validateAddress(t, { tags: (ctx.tags || []).filter(x => x.id !== t.id), settings: ctx.settings || {} }) || []).map(e => 'address: ' + e)); }
  return errs;
}

/* Returns [{ path, message }]; empty = valid. */
export function validateConfig(cfg, { validateAddress, validateIdentity, validateSettings } = {}) {
  const errs = [];
  const add = (path, list) => list.forEach(message => errs.push({ path, message }));
  const d = cfg.device || {};
  if (!d.name || typeof d.name !== 'string') { add('device.name', ['name is required']); }
  if (!(+d.updateMs >= MIN_UPDATE_MS)) { add('device.updateMs', ['updateMs must be >= ' + MIN_UPDATE_MS]); }
  if (!(+d.timeFactor > 0)) { add('device.timeFactor', ['timeFactor must be > 0']); }
  if (!['run', 'stop'].includes(d.run)) { add('device.run', ['run must be "run" or "stop"']); }
  if (validateIdentity) { add('device.identity', validateIdentity(d.identity || {}) || []); }
  if (validateSettings) { add('settings', validateSettings(cfg.settings || {}, cfg) || []); }

  const groups = new Set();
  (cfg.groups || []).forEach((g, i) => {
    if (!g.id) { add(`groups[${i}]`, ['id is required']); }
    if (groups.has(g.id)) { add(`groups[${i}]`, ['duplicate group ' + g.id]); }
    if (!(+g.updateMs >= MIN_UPDATE_MS)) { add(`groups[${i}]`, ['updateMs must be >= ' + MIN_UPDATE_MS]); }
    groups.add(g.id);
  });

  const tagIds = new Set();
  for (const t of cfg.tags || []) { if (tagIds.has(t.id)) { add('tags.' + t.id, ['duplicate tag id']); } tagIds.add(t.id); }
  for (const t of cfg.tags || []) { add('tags.' + (t.id || '?'), validateTag(t, { tagIds, groups, validateAddress, tags: cfg.tags || [], settings: cfg.settings || {} })); }

  const alarmIds = new Set();
  (cfg.alarms || []).forEach((a, i) => {
    if (!a.id) { add(`alarms[${i}]`, ['id is required']); }
    if (alarmIds.has(a.id)) { add(`alarms[${i}]`, ['duplicate alarm id ' + a.id]); }
    alarmIds.add(a.id);
  });

  const states = new Set(Object.keys(cfg.model?.states || {}));
  for (const [s, def] of Object.entries(cfg.model?.states || {})) {
    for (const n of Object.keys(def.next || {})) { if (!states.has(n)) { add('model.states.' + s, ['next: unknown state ' + n]); } }
    if (def.alarm && !alarmIds.has(def.alarm)) { add('model.states.' + s, ['unknown alarm ' + def.alarm]); }
  }
  if (cfg.model?.initial && !states.has(cfg.model.initial)) { add('model.initial', ['unknown state ' + cfg.model.initial]); }

  (cfg.scenarios || []).forEach((s, i) => {
    if (!s.id) { add(`scenarios[${i}]`, ['id is required']); }
    add('scenarios.' + (s.id || i), validateSteps(s.steps, { tagIds, alarmIds, states }));
  });
  (cfg.randomFaults || []).forEach((f, i) => add(`randomFaults[${i}]`, validateFault(f, tagIds)));
  errs.push(...validatePostings(cfg.postings || [], new Map((cfg.tags || []).map(t => [t.id, t]))));
  add('alarmAck', validateAlarmAck(cfg.alarmAck, new Map((cfg.tags || []).map(t => [t.id, t]))));
  return errs;
}

export const generatorTypes = () => GENERATOR_TYPES;

/* ── CSV (tags only; nested fields as JSON cells) ─────────────────────────────────────────── */

const CSV_COLS = ['id', 'name', 'description', 'dataType', 'arrayLength', 'unit', 'min', 'max', 'writable', 'updateMs', 'group', 'decimals', 'generator', 'alarms', 'address'];

const cell = v => {
  if (v === undefined || v === null) { return ''; }
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

export function tagsToCsv(tags) {
  const rows = [CSV_COLS.join(',')];
  for (const t of tags) {
    rows.push(CSV_COLS.map(c => cell(c === 'min' ? t.range?.min : c === 'max' ? t.range?.max : c === 'alarms' ? (t.alarms?.length ? t.alarms : '') : c === 'address' ? (Object.keys(t.address || {}).length ? t.address : '') : t[c])).join(','));
  }
  return rows.join('\r\n') + '\r\n';
}

export function parseCsv(text) {
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else { q = false; } } else { f += ch; }
    } else if (ch === '"') { q = true; }
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') { i++; } row.push(f); f = ''; if (row.some(x => x !== '')) { rows.push(row); } row = []; }
    else { f += ch; }
  }
  row.push(f); if (row.some(x => x !== '')) { rows.push(row); }
  return rows;
}

export function csvToTags(text) {
  const rows = parseCsv(text);
  if (!rows.length) { return []; }
  const head = rows[0].map(h => h.trim());
  const json = (s, d) => { if (s === '' || s === undefined) { return d; } try { return JSON.parse(s); } catch { throw Object.assign(new Error('bad JSON cell: ' + s.slice(0, 60)), { status: 400 }); } };
  return rows.slice(1).map(r => {
    const o = Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']));
    const t = { id: o.id, name: o.name || o.id, description: o.description, dataType: o.dataType || 'float64', unit: o.unit, writable: /^(1|true|yes)$/i.test(o.writable || '') };
    if (o.arrayLength) { t.arrayLength = +o.arrayLength; }
    if (o.updateMs) { t.updateMs = +o.updateMs; }
    if (o.group) { t.group = o.group; }
    if (o.decimals !== '' && o.decimals !== undefined) { t.decimals = +o.decimals; }
    if (o.min !== '' || o.max !== '') { t.range = { min: o.min === '' ? undefined : +o.min, max: o.max === '' ? undefined : +o.max }; }
    t.generator = json(o.generator, { type: 'manual', value: 0 });
    t.alarms = json(o.alarms, []);
    t.address = json(o.address, {});
    return normalizeTag(t);
  });
}

/* alarmAck: the tags a client writes to acknowledge alarms (see the config comment at the top). */
export const alarmAckTags = a => [a?.tag, a?.allTag].filter(Boolean);
export function validateAlarmAck(a, tags) {
  const errs = [];
  if (!a) { return errs; }
  const check = (k, ok, what) => {
    if (!a[k]) { return; }
    const t = tags.get(a[k]);
    if (!t) { errs.push(k + ': no tag ' + a[k]); return; }
    if (t.arrayLength > 1 || !ok(t.dataType)) { errs.push(k + ': ' + a[k] + ' must be ' + what); }
    if (!t.writable) { errs.push(k + ': ' + a[k] + ' must be writable by clients (Client access: read / write)'); }
  };
  check('tag', dt => dt === 'string' || isNumericType(dt), 'a string or numeric scalar tag');
  check('allTag', dt => dt === 'bool', 'a bool tag');
  if (a.tag && a.tag === a.allTag) { errs.push('tag and allTag must be different tags'); }
  return errs;
}
