/*
 * api.mjs — the control API, the live WebSocket and the config UI, on one HTTP port.
 *
 * REST under /api (sdk/core/API.md), WebSocket at /ws, and the built UI (sdk/ui/dist) for every
 * other path. Plain node:http, JSON.
 *
 * Access (apiSecurity below): browsers may call the API only from the simulator's own host name (its UI, the sims
 * portal on the same machine or tailnet name) or from origins in SIM_ALLOWED_ORIGINS. A page anywhere else can no
 * longer change a simulator: a write that carries a foreign Origin is refused, and CORS is not granted to it.
 * Clients that send no Origin (the Fuuz gateway, flows, curl, scripts) are not affected, unless SIM_API_TOKEN is set:
 * then every write needs the token (x-sim-token header, or Authorization: Bearer). Reads stay open.
 * Errors are { error, details? } with 400 / 403 / 404 / 409.
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { jsonValue, DATA_TYPES, QUALITIES } from './types.mjs';
import { GENERATOR_TYPES } from './generators.mjs';
import { TAG_FAULTS, DEVICE_FAULTS } from './faults.mjs';
import { LIMIT_TYPES } from './alarms.mjs';
import { STEP_ACTIONS } from './scenarios.mjs';
import { tagsToCsv, csvToTags } from './config.mjs';

const CORS_BASE = { 'access-control-allow-headers': 'content-type, x-sim-token, authorization', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS', vary: 'Origin' };

/*
 * apiSecurity(env): { origins: [allowed origins, or '*'], token: string | null }
 *   SIM_ALLOWED_ORIGINS  comma list of extra origins allowed to call the API from a browser, e.g.
 *                        https://acme.fuuz.app,http://pc-name:8099 . '*' allows any origin (the old, open behaviour).
 *   SIM_API_TOKEN        when set, writes (POST, PUT, DELETE) need it in x-sim-token or Authorization: Bearer <token>.
 */
export function apiSecurity(env = process.env) {
  const origins = (env.SIM_ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
  return { origins, token: env.SIM_API_TOKEN || null };
}

/* is a browser page at `origin` allowed to call this API, reached under the Host header `host`? */
export function originAllowed(origin, host, origins = []) {
  if (!origin) { return true; }                          // not a browser cross-origin call
  if (origins.includes('*') || origins.includes(origin)) { return true; }
  let o;
  try { o = new URL(origin); } catch { return false; }   // includes Origin: null (sandboxed frames, file://)
  const h = String(host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  /* the same machine name, any port (the UI itself, the sims portal). Only for names that cannot be a public site
     pointed at this machine (DNS rebinding): localhost, IP literals, single-label and private-suffix names. */
  return o.hostname.replace(/^\[|\]$/g, '').toLowerCase() === h && privateHost(h);
}
export const privateHost = h => h === 'localhost' || /^[\d.]+$/.test(h) || h.includes(':') || !h.includes('.') || /\.(local|lan|internal|home\.arpa|ts\.net|localhost)$/.test(h);

/*
 * accessCheck(req, security): the same rules as this API, for an app's own HTTP listener (coil-line's control port).
 * → { origin, allowed, deny }: deny is null, or [status, body] for a write from a foreign origin or without the token.
 */
export function accessCheck(req, security = apiSecurity()) {
  const origin = req.headers.origin;
  const allowed = originAllowed(origin, req.headers.host, security.origins);
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  let deny = null;
  if (write && !allowed) { deny = [403, { error: `origin ${origin} may not change this simulator (SIM_ALLOWED_ORIGINS)`, code: 'origin' }]; }
  else if (write && security.token && !sameSecret(tokenOf(req), security.token)) { deny = [401, { error: 'this simulator needs its API token for changes (SIM_API_TOKEN)', code: 'token' }]; }
  return { origin, allowed, deny };
}

const tokenOf = req => req.headers['x-sim-token'] || (/^Bearer\s+(.+)$/i.exec(req.headers.authorization || '') || [])[1] || null;
/* constant-time compare of two secrets. Hashing first gives timingSafeEqual equal-length inputs whatever the caller
   sent: comparing the raw strings threw on a header of the right character count but another byte length. */
const digest = v => crypto.createHash('sha256').update(String(v)).digest();
export const sameSecret = (a, b) => typeof a === 'string' && typeof b === 'string' && crypto.timingSafeEqual(digest(a), digest(b));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.map': 'application/json' };

function send(res, code, obj, type = 'application/json', extra = {}) {
  if (res.headersSent) { return; }
  const body = type === 'application/json' && typeof obj !== 'string' ? JSON.stringify(obj) : obj;
  res.writeHead(code, { 'content-type': type + (type.startsWith('text/') || type === 'application/json' ? '; charset=utf-8' : ''), 'cache-control': 'no-store', ...(res.cors || {}), ...extra });
  res.end(body);
}

async function readBody(req, limit = 8e6) {
  const chunks = [];
  let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) { throw Object.assign(new Error('body too large'), { status: 413 }); } chunks.push(c); }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) { return {}; }
  if ((req.headers['content-type'] || '').startsWith('text/csv')) { return { csv: text }; }
  try { return JSON.parse(text); } catch { throw Object.assign(new Error('bad JSON'), { status: 400 }); }
}

const DEFAULT_UI = fileURLToPath(new URL('../../ui/dist/', import.meta.url));

/*
 * fuuzSetup(env): the "Connect to Fuuz" guide, from the environment the fuuz-sim app starts the simulator with
 * (its descriptor's fuuz block; one simulator, one gateway).
 * Null unless FUUZ_GATEWAY_NAME is set, so a sim run from the repo shows no guide.
 *   FUUZ_GATEWAY_NAME     the name to pair the gateway as (the package's devices expect it)
 *   FUUZ_GATEWAY_URL      the gateway UI as the browser reaches it (http://localhost:<port>)
 *   FUUZ_GATEWAY_PROBE    the same UI as this simulator reaches it, for the status check (default: FUUZ_GATEWAY_URL)
 *   FUUZ_PACKAGE_NAME / FUUZ_PACKAGE_VERSION / FUUZ_PACKAGE_URL   the .fuuz package to install
 *   FUUZ_DASHBOARD_ROUTE  the dashboard's path in the Fuuz app, e.g. /simsLogix/plantSimControlLogixNative
 *   FUUZ_ROLE             the role that grants the dashboard
 *   FUUZ_DEVICES          "id=address,…": the Fuuz devices the package creates and where each reaches this sim
 */
export function fuuzSetup(env = process.env) {
  if (!env.FUUZ_GATEWAY_NAME) { return null; }
  const devices = (env.FUUZ_DEVICES || '').split(',').map(x => x.trim()).filter(Boolean).map(x => { const [id, address = ''] = x.split('='); return { id, address }; });
  return {
    gatewayName: env.FUUZ_GATEWAY_NAME,
    gatewayUrl: env.FUUZ_GATEWAY_URL || null,
    gatewayProbe: env.FUUZ_GATEWAY_PROBE || env.FUUZ_GATEWAY_URL || null,
    packageName: env.FUUZ_PACKAGE_NAME || null,
    packageVersion: env.FUUZ_PACKAGE_VERSION || null,
    packageUrl: env.FUUZ_PACKAGE_URL || null,
    dashboardRoute: env.FUUZ_DASHBOARD_ROUTE || null,
    role: env.FUUZ_ROLE || 'Plant Simulators',
    devices
  };
}

/* where this simulator runs: host name, its IPv4 addresses (in Docker, the container's address on each
   network), and whether it is a container. Clients on the same network reach it at these addresses. */
export function hostInfo() {
  const addresses = Object.entries(os.networkInterfaces()).flatMap(([iface, list]) => (list || [])
    .filter(x => !x.internal && x.family === 'IPv4').map(x => ({ iface, address: x.address, cidr: x.cidr })));
  let container = false;
  try { container = fs.existsSync('/.dockerenv'); } catch { /* unknown */ }
  return { hostname: os.hostname(), addresses, container, platform: os.platform(), node: process.version };
}

/* is the gateway's UI answering? any HTTP response counts; a refused or timed-out connection does not */
async function probeGateway(url, ms = 2500) {
  if (!url) { return { checked: false }; }
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), redirect: 'manual' });
    return { checked: true, up: true, status: r.status };
  } catch (e) {
    return { checked: true, up: false, error: e.cause?.code || e.name || 'unreachable' };
  }
}

/*
 * createApi(sim, { meta, presets, uiDir, fuuz, security })
 *   security: apiSecurity() by default (SIM_ALLOWED_ORIGINS, SIM_API_TOKEN)
 *   meta:    { addressFields, identityFields, endpoints: (sim) => [{ label, url }], notes }
 *   presets: { list(): [{ id, title, description }], load(id): config }
 *   routes:  optional (route, sim) => void, to add the app's own /api/... routes
 */
export function createApi(sim, { meta = {}, presets = null, uiDir = DEFAULT_UI, fuuz = null, routes: appRoutes = null, security = apiSecurity() } = {}) {
  const routes = [];
  const route = (method, pattern, fn) => {
    const keys = [];
    const rx = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    routes.push({ method, rx, keys, fn });
  };

  const metaView = () => ({
    app: sim.app,
    addressFields: meta.addressFields || [],
    identityFields: meta.identityFields || [],
    settingsFields: meta.settingsFields || [],
    endpoints: typeof meta.endpoints === 'function' ? meta.endpoints(sim) : (meta.endpoints || []),
    notes: meta.notes || null,
    postingTopic: typeof meta.postingTopic === 'function' ? meta.postingTopic(sim) : (meta.postingTopic || null),
    dataTypes: Object.keys(DATA_TYPES), qualities: QUALITIES,
    generatorTypes: GENERATOR_TYPES, tagFaults: TAG_FAULTS, deviceFaults: DEVICE_FAULTS,
    limitTypes: LIMIT_TYPES, stepActions: STEP_ACTIONS,
    presets: presets ? presets.list() : [],
    fuuz: fuuz ? { ...fuuz, gatewayProbe: undefined } : null,
    /* the "all simulators" landing page; empty = the UI works it out (sims/portal: :8099 locally, port 80 on the tailnet) */
    portalUrl: process.env.SIM_PORTAL_URL || null,
    host: hostInfo(),
    /* the UI asks for the token when a write is refused; it never learns it from here */
    tokenRequired: !!security.token
  });

  route('GET', '/api/health', () => ({ ok: true, app: sim.app.id, device: sim.cfg.device.name, uptimeS: (Date.now() - sim.startedAt) / 1000, rejectedWrites: sim.writeRejectsView() }));
  route('GET', '/api/writes/rejected', () => sim.writeRejectsView());
  route('GET', '/api/meta', metaView);
  route('GET', '/api/fuuz/status', async () => (fuuz ? { gateway: await probeGateway(fuuz.gatewayProbe), clients: sim.clients.list().length } : [404, { error: 'not installed with a Fuuz gateway' }]));
  route('GET', '/api/snapshot', () => sim.snapshot());

  /* device */
  route('GET', '/api/device', () => sim.deviceView());
  route('PUT', '/api/device', ({ body }) => sim.setDevice(body));
  route('POST', '/api/device/state', ({ body }) => (body.release ? sim.releaseState() : sim.setState(body.state, body.hold !== false)));
  route('GET', '/api/model', () => sim.cfg.model);
  route('PUT', '/api/model', ({ body }) => sim.setModel(body));
  route('GET', '/api/settings', () => sim.cfg.settings);
  route('PUT', '/api/settings', ({ body, q }) => sim.setSettings(body, q.get('replace') === '1'));
  route('GET', '/api/groups', () => sim.cfg.groups);
  route('PUT', '/api/groups', ({ body }) => sim.setGroups(Array.isArray(body) ? body : body.groups));

  /* tags */
  route('GET', '/api/tags', ({ q }) => {
    if (q.get('format') === 'csv') { return [200, tagsToCsv(sim.cfg.tags), 'text/csv', { 'content-disposition': `attachment; filename="${sim.app.id}-tags.csv"` }]; }
    return sim.tagsView();
  });
  route('POST', '/api/tags', ({ body }) => [201, sim.addTag(body)]);
  route('POST', '/api/tags/import', ({ body, q }) => {
    const list = body.csv !== undefined ? csvToTags(body.csv) : (Array.isArray(body) ? body : body.tags);
    return sim.importTags(list, q.get('mode') || body.mode || 'merge');
  });
  route('GET', '/api/tags/:id', ({ params }) => sim.tagView(params.id) ?? [404, { error: 'no tag ' + params.id }]);
  route('PUT', '/api/tags/:id', ({ params, body }) => sim.updateTag(params.id, body));
  route('DELETE', '/api/tags/:id', ({ params }) => sim.removeTag(params.id));
  route('POST', '/api/tags/:id/write', ({ params, body }) => sim.write(params.id, body.value, 'ui'));

  /* faults */
  route('GET', '/api/faults', () => ({ active: sim.faults.list(), random: sim.cfg.randomFaults }));
  route('POST', '/api/faults', ({ body }) => [201, sim.injectFault(body)]);
  route('DELETE', '/api/faults', ({ q }) => sim.clearFaults(q.get('target')));
  route('DELETE', '/api/faults/:id', ({ params }) => sim.clearFault(params.id));
  route('PUT', '/api/faults/random', ({ body }) => sim.setRandomFaults(Array.isArray(body) ? body : body.random));

  /* alarms */
  route('GET', '/api/alarms', () => ({ active: sim.alarms.list(), catalog: sim.cfg.alarms, ackTags: sim.cfg.alarmAck || {} }));
  route('PUT', '/api/alarms/ack-tags', ({ body }) => sim.setAlarmAck(body));
  route('GET', '/api/alarms/history', () => sim.alarms.history);
  route('PUT', '/api/alarms/catalog', ({ body }) => sim.setAlarmCatalog(Array.isArray(body) ? body : body.catalog));
  route('POST', '/api/alarms/ack-all', () => sim.ackAllAlarms());
  route('POST', '/api/alarms/:id/raise', ({ params, body }) => sim.raiseAlarm(decodeURIComponent(params.id), body));
  route('POST', '/api/alarms/:id/clear', ({ params }) => sim.clearAlarm(decodeURIComponent(params.id)));
  route('POST', '/api/alarms/:id/ack', ({ params }) => sim.ackAlarm(decodeURIComponent(params.id)));

  /* production postings */
  route('GET', '/api/postings', () => sim.postingsView());
  route('PUT', '/api/postings', ({ body }) => sim.setPostings(Array.isArray(body) ? body : body.postings));
  route('POST', '/api/postings/:id/post', ({ params }) => [201, sim.postNow(params.id)]);
  route('POST', '/api/postings/:id/ack', ({ params }) => sim.ackPosting(params.id));

  /* scenarios */
  route('GET', '/api/scenarios', () => ({ defined: sim.cfg.scenarios, running: sim.scenarios.list(sim.simT) }));
  route('PUT', '/api/scenarios', ({ body }) => sim.setScenarios(Array.isArray(body) ? body : body.scenarios));
  route('POST', '/api/scenarios/:id/run', ({ params }) => sim.runScenario(params.id));
  route('POST', '/api/scenarios/:id/stop', ({ params }) => sim.stopScenario(params.id));

  /* clients and log */
  route('GET', '/api/clients', () => sim.clients.list());
  route('POST', '/api/clients/:id/kick', ({ params }) => (sim.clients.kick(params.id) ? { kicked: params.id } : [404, { error: 'no client ' + params.id }]));
  route('GET', '/api/log', ({ q }) => sim.log.since(+(q.get('since') || 0)));
  route('DELETE', '/api/log', () => { sim.log.clear(); return { cleared: true }; });
  route('PUT', '/api/log', ({ body }) => { sim.log.on = body.on !== false; return { on: sim.log.on }; });

  /* config */
  route('GET', '/api/config/export', () => [200, JSON.stringify(sim.exportConfig(), null, 2), 'application/json', { 'content-disposition': `attachment; filename="${sim.app.id}-${sim.cfg.device.name}.json"` }]);
  route('POST', '/api/config/import', ({ body }) => sim.importConfig(body));
  route('GET', '/api/presets', () => (presets ? presets.list() : []));
  route('POST', '/api/config/reset', ({ body }) => {
    if (!presets) { return [404, { error: 'no presets' }]; }
    const id = body.preset || sim.cfg.preset;
    const cfg = presets.load(id);
    if (!cfg) { return [404, { error: 'no preset ' + id }]; }
    return sim.importConfig(cfg);
  });

  /* app-specific routes (an app's own object browser etc.): appRoutes(route, sim), paths under /api/ */
  if (typeof appRoutes === 'function') { appRoutes(route, sim); }

  /* ── static UI ── */
  const serveStatic = (req, res, url) => {
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, { error: 'bad path' }); }
    if (rel === '/' || !path.extname(rel)) { rel = '/index.html'; }
    const file = path.normalize(path.join(uiDir, rel));
    if (!file.startsWith(path.normalize(uiDir))) { return send(res, 403, { error: 'forbidden' }); }
    fs.readFile(file, (err, buf) => {
      if (err) {
        if (rel === '/index.html') { return send(res, 200, `<!doctype html><title>${sim.app.title}</title><p>The config UI is not built. Run <code>npm run build</code> in the SDK. The API is at <a href="/api/snapshot">/api/snapshot</a>.</p>`, 'text/html'); }
        return send(res, 404, { error: 'not found' });
      }
      const type = MIME[path.extname(file)] || 'application/octet-stream';
      res.writeHead(200, { 'content-type': type, 'cache-control': rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
      res.end(buf);
    });
  };

  const handle = async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { return send(res, 400, { error: 'bad request' }); }
    const origin = req.headers.origin;
    const allowed = originAllowed(origin, req.headers.host, security.origins);
    if (origin && allowed) { res.cors = { ...CORS_BASE, 'access-control-allow-origin': origin }; }
    if (req.method === 'OPTIONS') { return allowed ? send(res, 204, '') : send(res, 403, { error: 'origin not allowed', code: 'origin' }); }
    const write = !['GET', 'HEAD'].includes(req.method);
    if (write && !allowed) { return send(res, 403, { error: `origin ${origin} may not change this simulator (SIM_ALLOWED_ORIGINS)`, code: 'origin' }); }
    if (write && security.token && url.pathname.startsWith('/api/') && !sameSecret(tokenOf(req), security.token)) {
      return send(res, 401, { error: 'this simulator needs its API token for changes (SIM_API_TOKEN)', code: 'token' });
    }
    if (!url.pathname.startsWith('/api/')) {
      if (req.method === 'GET' || req.method === 'HEAD') { return serveStatic(req, res, url); }
      return send(res, 404, { error: 'not found' });
    }
    for (const r of routes) {
      if (r.method !== req.method) { continue; }
      const m = r.rx.exec(url.pathname);
      if (!m) { continue; }
      try {
        const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req);
        const out = await r.fn({ params, q: url.searchParams, body, req });
        if (Array.isArray(out) && typeof out[0] === 'number' && out.length >= 2 && out.length <= 4 && (out.length > 2 || (out[1] && typeof out[1] === 'object' && !Array.isArray(out[1])))) { return send(res, out[0], out[1], out[2], out[3]); }
        return send(res, 200, out);
      } catch (e) {
        return send(res, e.status || (e instanceof URIError ? 400 : 500), { error: e.message, details: e.details, ...(e.reason ? { reason: e.reason } : {}) });
      }
    }
    return send(res, 404, { error: 'no route ' + req.method + ' ' + url.pathname });
  };
  /* nothing a request does may end the process: an error outside a route's own try answers 500 */
  const server = http.createServer((req, res) => {
    handle(req, res).catch(e => { try { send(res, 500, { error: e?.message || 'internal error' }); } catch { res.destroy(); } });
  });

  /* ── live WebSocket ── */
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, sock, head) => {
    let p = null;
    try { p = new URL(req.url, 'http://x').pathname; } catch { /* bad url */ }
    /* a page on another site could otherwise read the live feed through a visitor's browser */
    if (p !== '/ws' || !originAllowed(req.headers.origin, req.headers.host, security.origins)) { sock.destroy(); return; }
    wss.handleUpgrade(req, sock, head, ws => wss.emit('connection', ws, req));
  });
  const broadcast = msg => { const s = JSON.stringify(msg); for (const c of wss.clients) { if (c.readyState === 1 && c.bufferedAmount < 4e6) { c.send(s); } } };
  wss.on('connection', ws => { ws.send(JSON.stringify({ type: 'hello', meta: metaView(), snapshot: sim.snapshot() })); });

  /* values are coalesced: the last value per tag, flushed every 100 ms */
  let pending = new Map();
  const onValues = batch => { if (wss.clients.size) { for (const v of batch) { pending.set(v.id, v); } } };
  const flush = setInterval(() => {
    if (!pending.size) { return; }
    const out = [];
    for (const v of pending.values()) { const t = sim.tag(v.id); if (t) { out.push({ id: v.id, value: jsonValue(t, v.value), quality: v.quality, ts: v.ts }); } }
    pending = new Map();
    broadcast({ type: 'values', data: out });
  }, 100);
  const deviceTick = setInterval(() => { if (wss.clients.size) { broadcast({ type: 'device', data: sim.deviceView() }); } }, 1000);

  const forward = {
    values: onValues,
    structure: e => broadcast({ type: 'structure', data: { op: e.op, tag: e.tag ? sim.tagView(e.tag.id) ?? e.tag : null }, snapshot: e.op === 'reload' ? sim.snapshot() : undefined }),
    device: e => broadcast({ type: 'device', data: e.device, changed: e.changed }),
    settings: e => broadcast({ type: 'settings', data: e.settings }),
    alarm: e => broadcast({ type: 'alarm', data: e, active: sim.alarms.list() }),
    fault: e => broadcast({ type: 'fault', data: e, active: sim.faults.list() }),
    scenario: e => broadcast({ type: 'scenario', data: e, running: sim.scenarios.list(sim.simT) }),
    posting: e => broadcast({ type: 'posting', data: e, postings: sim.postingsView() }),
    client: e => broadcast({ type: 'client', data: e, clients: sim.clients.list() }),
    log: e => broadcast({ type: 'log', data: e }),
    config: () => broadcast({ type: 'config' })
  };
  for (const [ev, fn] of Object.entries(forward)) { sim.on(ev, fn); }

  const close = () => new Promise(r => {
    clearInterval(flush); clearInterval(deviceTick);
    for (const [ev, fn] of Object.entries(forward)) { sim.off(ev, fn); }
    for (const c of wss.clients) { c.terminate(); }
    wss.close();
    server.close(() => r());
    server.closeAllConnections?.();
  });

  return { server, wss, close };
}
