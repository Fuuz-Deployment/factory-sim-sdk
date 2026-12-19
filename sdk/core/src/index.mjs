/*
 * @fuuz-sims/sdk — the shared engine every equipment simulator is built on.
 *
 * An app's src/main.mjs:
 *
 *   import { startSim } from '@fuuz-sims/sdk';
 *   import { startServer } from './server/index.mjs';
 *
 *   const { sim } = await startSim({
 *     app: { id: 's7-siemens', title: 'Siemens S7 simulator', protocol: 'S7comm', version },
 *     appDir: new URL('..', import.meta.url),            // presets/ live here
 *     defaultPreset: 'siemens-1516-3pn',
 *     validateAddress: tag => [],                          // the protocol's address rules
 *     meta: { addressFields: [...], identityFields: [...], endpoints: sim => [...] }
 *   });
 *   await startServer(sim);                              // the protocol listener
 *
 * Environment (all optional):
 *   PRESET        preset id used on first boot (no saved config yet)
 *   STATE_FILE    where the live config is saved     (default /data/config.json, else <app>/.data/config.json)
 *   UI_PORT       control API + UI port              (default 8080)
 *   UI_HOST       bind address                       (default 0.0.0.0)
 *   DEVICE_NAME   device name on first boot
 *   SEED          random seed on first boot
 *   TIME_FACTOR   time acceleration on first boot
 *   SIM_ALLOWED_ORIGINS  extra browser origins allowed to call the API ('*' = any); see api.mjs apiSecurity
 *   SIM_API_TOKEN        when set, API writes need this token (x-sim-token or Authorization: Bearer)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Simulator } from './engine.mjs';
import { createApi, fuuzSetup, apiSecurity } from './api.mjs';

export { Simulator } from './engine.mjs';
export { createApi, fuuzSetup, apiSecurity, originAllowed, accessCheck, sameSecret } from './api.mjs';
export { DATA_TYPES, coerce, coerceScalar, jsonValue, isNumericType } from './types.mjs';
export { GENERATOR_TYPES, makeGenerator } from './generators.mjs';
export { TAG_FAULTS, DEVICE_FAULTS } from './faults.mjs';
export { StateModel } from './model.mjs';
export { normalizePosting, validatePostings, postingTags } from './postings.mjs';
export { normalizeConfig, validateConfig, tagsToCsv, csvToTags, TAG_ID } from './config.mjs';
export { Rng, Pink } from './rng.mjs';
export { checkWrite, checkValue, checkScalar, writeError, WriteRejects, WRITE_REASONS, MODBUS_EXCEPTION, OPCUA_STATUS } from './writes.mjs';
export { createModbusServer, ModbusError, MODBUS_FUNCTIONS } from './modbus.mjs';

const toPath = p => (p instanceof URL ? fileURLToPath(p) : p);

/* presets/<id>.json in the app folder; each file is a full config (plus optional title/description). */
export function presetStore(appDir) {
  const dir = path.join(toPath(appDir), 'presets');
  const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  return {
    dir,
    list() {
      if (!fs.existsSync(dir)) { return []; }
      return fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => {
        const c = read(f);
        return { id: f.slice(0, -5), title: c.title || f.slice(0, -5), description: c.description || '', device: c.device?.name || null, tags: (c.tags || []).length };
      });
    },
    load(id) {
      if (!/^[A-Za-z0-9._-]+$/.test(id || '')) { return null; }
      const f = id + '.json';
      if (!fs.existsSync(path.join(dir, f))) { return null; }
      return { ...read(f), preset: id };
    }
  };
}

/* Debounced atomic save of the live config. */
export function configFile(file) {
  let timer = null;
  const save = cfg => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2));
    fs.renameSync(tmp, file);
  };
  return {
    file,
    load() { try { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; } catch (e) { console.error(`[sim] ${file} is not valid JSON (${e.message}); starting from the preset`); return null; } },
    saveSoon(getCfg) { clearTimeout(timer); timer = setTimeout(() => { try { save(getCfg()); } catch (e) { console.error('[sim] save failed: ' + e.message); } }, 300); },
    saveNow(cfg) { clearTimeout(timer); save(cfg); }
  };
}

function defaultStateFile(appDir) {
  if (fs.existsSync('/data')) { return '/data/config.json'; }
  return path.join(toPath(appDir), '.data', 'config.json');
}

export async function startSim(opts) {
  const env = opts.env || process.env;
  const presets = presetStore(opts.appDir);
  const store = configFile(env.STATE_FILE || opts.stateFile || defaultStateFile(opts.appDir));

  let cfg = store.load();
  let from = 'saved config ' + store.file;
  if (!cfg) {
    const id = env.PRESET || opts.defaultPreset;
    cfg = presets.load(id);
    if (!cfg) { throw new Error(`preset "${id}" not found in ${presets.dir}`); }
    from = 'preset ' + id;
    cfg.device = { ...(cfg.device || {}) };
    if (env.DEVICE_NAME) { cfg.device.name = env.DEVICE_NAME; }
    if (env.SEED) { cfg.device.seed = env.SEED; }
    if (env.TIME_FACTOR) { cfg.device.timeFactor = +env.TIME_FACTOR; }
  }

  let sim;
  try {
    sim = new Simulator(cfg, opts);
  } catch (e) {
    if (from.startsWith('preset')) { throw e; }
    console.error(`[sim] saved config rejected (${e.message}); starting from the preset`);
    const id = env.PRESET || opts.defaultPreset;
    sim = new Simulator(presets.load(id), opts);
    from = 'preset ' + id + ' (saved config was invalid)';
  }
  store.saveNow(sim.exportConfig());
  sim.on('config', () => store.saveSoon(() => sim.exportConfig()));
  sim.start();

  const api = createApi(sim, { meta: opts.meta, presets, uiDir: opts.uiDir, fuuz: fuuzSetup(env), routes: opts.routes, security: apiSecurity(env) });
  const port = +(env.UI_PORT || opts.uiPort || 8080);
  const host = env.UI_HOST || '0.0.0.0';
  await new Promise((res, rej) => { api.server.once('error', rej); api.server.listen(port, host, res); });
  const actual = api.server.address().port;
  console.log(`[${sim.app.id}] ${sim.cfg.device.name} from ${from}; config UI + API on http://${host === '0.0.0.0' ? 'localhost' : host}:${actual}`);

  const shutdown = async () => { sim.stop(); await api.close(); store.saveNow(sim.exportConfig()); };
  if (opts.handleSignals !== false) {
    for (const s of ['SIGINT', 'SIGTERM']) { process.once(s, () => { shutdown().finally(() => process.exit(0)); }); }
    /* backstop: a bug in one connection's handler is logged, and the simulator keeps serving the others */
    process.on('uncaughtException', e => console.error(`[${sim.app.id}] uncaught: ` + (e?.stack || e)));
    process.on('unhandledRejection', e => console.error(`[${sim.app.id}] unhandled rejection: ` + (e?.stack || e)));
  }
  return { sim, api, port: actual, store, presets, shutdown };
}
