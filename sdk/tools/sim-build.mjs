#!/usr/bin/env node
/*
 * fuuz-sim-build: makes one simulator's release files, run from the root of its factory-sim-<name> repo.
 *
 *   npx fuuz-sim-build [--version 1.2.0] [--repo Fuuz-Deployment/factory-sim-distillery] [--out dist]
 *
 * Reads
 *   install/sim.json               the descriptor (sim.schema.json): id, title, ports, the environment it runs with,
 *                                  and its Fuuz package
 *   <Package Name>@<version>.fuuz  the Fuuz package, committed at the repo root (the marketplace reads it there), named
 *                                  by the descriptor's fuuz.package and fuuz.packageVersion. Optional: without it the
 *                                  release has no package (and the marketplace can't list the repo).
 * Writes to dist/
 *   <package>.fuuz                 the package, under a URL-safe name
 *   sim.json                       what the fuuz-sim installer and dashboard read: the descriptor plus version, commit,
 *                                  release URL and the package's URL and SHA-256
 *
 * The simulators run on the user's computer under the fuuz-sim app (no containers). The app starts each one with
 * the descriptor's env, on the descriptor's ports, and offers its Fuuz package. The Fuuz gateway runs in Docker and
 * reaches the simulators on the host (host.docker.internal), so a package's devices must name host addresses.
 *
 * Environment: SIM_VERSION (default: --version, then package.json), SIM_REPO (default: --repo, then GITHUB_REPOSITORY),
 * SIM_COMMIT or --commit (default GITHUB_SHA: written to sim.json, so a release can be matched to the commit the
 * marketplace approved).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function fail(m) { console.error(`fuuz-sim-build: ${m}`); process.exit(1); }

/* the descriptor, checked as the fuuz-sim app expects it */
const KEYS = new Set(['$schema', 'id', 'title', 'ui', 'ports', 'short', 'needs', 'bundles', 'health', 'open', 'env', 'fuuz']);
const FUUZ_KEYS = new Set(['package', 'packageVersion', 'dashboardRoute', 'role', 'devices']);
export function readDescriptor(file) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bad = m => fail(`${file}: ${m} (sim.schema.json)`);
  for (const k of Object.keys(d)) { if (!KEYS.has(k)) { bad(`unknown field ${k}`); } }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.id || '')) { bad('id: lowercase letters, digits and -'); }
  if (typeof d.title !== 'string' || !d.title || d.title.length > 80 || /[|'"\\$`]/.test(d.title)) { bad("title: up to 80 characters, no | ' \" \\ $ or `"); }
  const port = x => Number.isInteger(x) && x > 0 && x < 65536;
  if (!port(d.ui) || !Array.isArray(d.ports) || !d.ports.length || !d.ports.every(port) || !d.ports.includes(d.ui)) { bad('ui and ports: host ports, ports including ui'); }
  if (!/^[A-Za-z0-9]+$/.test(d.short || '')) { bad('short: letters and digits'); }
  if (d.needs && (!Array.isArray(d.needs) || d.needs.some(n => n !== 'broker'))) { bad('needs: only "broker"'); }
  if (d.bundles && (!Array.isArray(d.bundles) || d.bundles.some(b => !/^[a-z0-9-]+$/.test(b)))) { bad('bundles: a list of bundle ids'); }
  if ((d.health === undefined) !== (d.open === undefined)) { bad('health and open go together'); }
  for (const k of ['health', 'open']) { if (d[k] !== undefined && (typeof d[k] !== 'string' || !d[k].startsWith('/') || /[|'"\\`\s]/.test(d[k]))) { bad(`${k}: a path`); } }
  const env = d.env ?? {};
  if (typeof env !== 'object' || Array.isArray(env) || Object.entries(env).some(([k, v]) => !/^[A-Z][A-Z0-9_]*$/.test(k) || typeof v !== 'string')) { bad('env: { "NAME": "value" } with upper-case names and string values'); }
  for (const k of ['UI_PORT', 'STATE_FILE']) { if (k in env) { bad(`env: ${k} is set by the app (ui port, data folder)`); } }
  const fz = d.fuuz ?? null;
  if (fz !== null) {
    if (typeof fz !== 'object' || Array.isArray(fz)) { bad('fuuz: an object'); }
    for (const k of Object.keys(fz)) { if (!FUUZ_KEYS.has(k)) { bad(`fuuz: unknown field ${k}`); } }
    if ((fz.package === undefined) !== (fz.packageVersion === undefined)) { bad('fuuz.package and fuuz.packageVersion go together'); }
    if (fz.package !== undefined && (typeof fz.package !== 'string' || !fz.package || /[\\/:*?"<>|@]/.test(fz.package))) { bad('fuuz.package: the package name, as in its .fuuz file name'); }
    if (fz.packageVersion !== undefined && !/^\d+\.\d+\.\d+$/.test(fz.packageVersion)) { bad('fuuz.packageVersion: X.Y.Z'); }
    for (const k of ['dashboardRoute', 'role']) { if (fz[k] !== undefined && (typeof fz[k] !== 'string' || !fz[k])) { bad(`fuuz.${k}: a string`); } }
    if (fz.dashboardRoute !== undefined && !fz.dashboardRoute.startsWith('/')) { bad('fuuz.dashboardRoute: a path'); }
    if (fz.devices !== undefined && (!Array.isArray(fz.devices) || fz.devices.some(x => typeof x !== 'string' || !/^[A-Za-z0-9_-]+(=[^,\s]+)?$/.test(x)))) { bad('fuuz.devices: device ids, each optionally id=address'); }
  }
  return {
    id: d.id, title: d.title, ui: d.ui, ports: d.ports, short: d.short, needs: d.needs || [], bundles: d.bundles || [],
    health: d.health || '', open: d.open || '', env: { ...env },
    fuuz: fz ? { gateway: 'sims-gateway', role: 'Plant Simulators', devices: [], ...fz } : null
  };
}

const GATEWAY_IDS_ELSEWHERE = ['plant-sim-gateway', 'sims-logix-gateway', 'bootcamp-gw'];

function main() {
  const arg = name => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const root = process.cwd();
  const out = path.resolve(root, arg('out') || 'dist');
  const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const version = (process.env.SIM_VERSION || arg('version') || pkgJson.version || '').replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) { fail(`version ${version || '(none)'}: give X.Y.Z (the release tag is vX.Y.Z)`); }
  const repo = process.env.SIM_REPO || arg('repo') || process.env.GITHUB_REPOSITORY;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) { fail('which repo? set SIM_REPO or --repo owner/name'); }
  const base = `https://github.com/${repo}/releases/download/v${version}`;

  const s = readDescriptor(path.join(root, 'install', 'sim.json'));
  for (const f of ['install/docker-compose.yml', 'docker-compose.yml', 'Dockerfile']) {
    if (fs.existsSync(path.join(root, f))) { fail(`${f}: the simulators no longer run in Docker; delete it and put the environment in install/sim.json env`); }
  }
  /* the commit the release is built from: the marketplace approves a version at a commit, and the fuuz-sim app only
     takes a sim.json that names that commit */
  const commit = (process.env.SIM_COMMIT || arg('commit') || process.env.GITHUB_SHA || '').toLowerCase();
  if (commit && !/^[0-9a-f]{40}$/.test(commit)) { fail(`commit ${commit}: give the 40-hex commit SHA`); }

  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  /* the Fuuz package the Connect page offers */
  let pkg = null;
  const packageName = s.fuuz?.package || null, packageVersion = s.fuuz?.packageVersion || null;
  const src = packageName ? path.join(root, `${packageName}@${packageVersion}.fuuz`) : null;
  /* a simulator whose package isn't exported yet still releases, just without the link */
  if (src && !fs.existsSync(src)) { console.warn(`fuuz-sim-build: no "${path.basename(src)}" at the repo root: releasing without a Fuuz package`); }
  if (src && fs.existsSync(src)) {
    const raw = fs.readFileSync(src);
    const body = zlib.gunzipSync(raw).toString('utf8');   /* a gzipped tar of JSON files */
    const inside = body.match(/"packageDefinitionVersion":\s*\{[^}]*?"version":\s*"([^"]+)"/)?.[1];
    if (inside !== packageVersion) { fail(`${src}: the package inside is version ${inside}, not ${packageVersion}`); }
    const bindings = body.replace(/"description":\s*"(?:[^"\\]|\\.)*"/g, '');
    const elsewhere = GATEWAY_IDS_ELSEWHERE.filter(g => bindings.includes(g));
    if (elsewhere.length || !body.includes('sims-gateway')) { fail(`${src}: built for ${elsewhere.join(', ') || 'no gateway'}, not sims-gateway`); }
    const floor = body.match(/172\.30\.0\.\d+/);
    if (floor) { fail(`${src}: a device names the plant-floor address ${floor[0]}; the simulator runs on the host (node sdk/tools/package-retarget.mjs)`); }
    const file = `${packageName}-${packageVersion}`.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '') + '.fuuz';
    fs.copyFileSync(src, path.join(out, file));
    pkg = { name: packageName, version: packageVersion, file, url: `${base}/${file}`, sha256: crypto.createHash('sha256').update(raw).digest('hex') };
  }

  const sim = {
    schemaVersion: 2, ...s, health: s.health || null, open: s.open || null,
    version, commit: commit || null, repo: `https://github.com/${repo}`, base, package: pkg
  };
  fs.writeFileSync(path.join(out, 'sim.json'), JSON.stringify(sim, null, 1) + '\n');
  console.log(`${s.id} ${version}: sim.json${pkg ? `, ${pkg.file}` : ''} -> ${path.relative(root, out) || '.'}/`);
}

if (process.argv[1] && /sim-build(\.mjs)?$/.test(process.argv[1])) { main(); }
