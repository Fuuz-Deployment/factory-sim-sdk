#!/usr/bin/env node
/*
 * fuuz-sim-build: makes one simulator's release files, run from the root of its factory-sim-<name> repo.
 *
 *   npx fuuz-sim-build [--version 1.2.0] [--repo Fuuz-Deployment/factory-sim-distillery] [--out dist]
 *
 * Reads
 *   install/sim.json             the descriptor (sim.schema.json): id, title, ports, bundles, ...
 *   install/docker-compose.yml   what the installer runs; its image is ${SIM_IMAGE:-<registry>/plant-sim-<id>:<tag>}
 *   <Package Name>@<version>.fuuz  the Fuuz package, committed at the repo root (the marketplace reads it there), named
 *                                by the compose's FUUZ_PACKAGE_NAME / FUUZ_PACKAGE_VERSION. Optional: without it
 *                                the release has no package (and the marketplace can't list the repo).
 * Writes to dist/
 *   <id>.compose.yml             the compose with the image pinned to this version and FUUZ_PACKAGE_URL set
 *   <package>.fuuz               the package, under a URL-safe name
 *   sim.json                     what the installers and the launch panel read: the descriptor plus version, image,
 *                                where the panel reaches the UI (upstream), the package URL and the compose's SHA-256
 *   sim.txt                      the same for install.sh, which has no JSON parser on a stock Mac, as one line:
 *                                id|title|ui|ports|needs|health|open|version|compose sha256|bundles|commit
 *
 * The suite's installers and launch panel find a simulator through its approved Fuuz Marketplace listing (the listing
 * id is the repo name, its latest approved tag the version), then download
 *   https://github.com/<repo>/releases/download/v<version>/sim.json
 * and the compose it names, check the SHA-256 and start it. So a new simulator, or a new version of one, needs no new
 * suite release.
 *
 * Environment: SIM_VERSION (default: --version, then package.json), SIM_REPO (default: --repo, then GITHUB_REPOSITORY),
 * SIMS_IMAGE_REGISTRY (default: the compose's registry), SIMS_IMAGE_DIGEST or --image-digest (sha256:..., the pushed
 * image's digest: the compose then pins tag@digest), SIM_COMMIT or --commit (default GITHUB_SHA: written to sim.json
 * and sim.txt, so a release can be matched to the commit the marketplace approved).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const arg = name => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const root = process.cwd();
const out = path.resolve(root, arg('out') || 'dist');
const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = (process.env.SIM_VERSION || arg('version') || pkgJson.version || '').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(version)) { fail(`version ${version || '(none)'}: give X.Y.Z (the release tag is vX.Y.Z)`); }
const repo = process.env.SIM_REPO || arg('repo') || process.env.GITHUB_REPOSITORY;
if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '')) { fail('which repo? set SIM_REPO or --repo owner/name'); }
const base = `https://github.com/${repo}/releases/download/v${version}`;

function fail(m) { console.error(`fuuz-sim-build: ${m}`); process.exit(1); }

/* the descriptor, checked as the suite's installers expect it */
const KEYS = new Set(['$schema', 'id', 'title', 'ui', 'ports', 'short', 'needs', 'bundles', 'health', 'open']);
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
  return { id: d.id, title: d.title, ui: d.ui, ports: d.ports, short: d.short, needs: d.needs || [], bundles: d.bundles || [], health: d.health || '', open: d.open || '' };
}

/* where the launch panel reaches the UI from its own container: the UI service's plant-floor address and container port */
export function uiUpstream(text, ui) {
  for (const block of text.split(/^(?=  [a-z0-9-]+:\n)/m)) {
    const m = block.match(new RegExp(`^\\s+- "\\$\\{SIMS_BIND:-127\\.0\\.0\\.1\\}:\\$\\{[A-Z0-9_]+:-${ui}\\}:(\\d+)(?:/tcp)?"`, 'm'));
    const ip = block.match(/ipv4_address: (172\.30\.0\.\d+)/)?.[1];
    if (m && ip) { return `${ip}:${m[1]}`; }
  }
  return null;
}

const GATEWAY_IDS_ELSEWHERE = ['plant-sim-gateway', 'sims-logix-gateway', 'bootcamp-gw'];
const IMAGE = /(\$\{SIM_IMAGE:-)([\w.-]+(?:\/[\w.-]+)*)\/plant-sim-([a-z0-9-]+):([\w.-]+)\}/;

const s = readDescriptor(path.join(root, 'install', 'sim.json'));
const composeFile = path.join(root, 'install', 'docker-compose.yml');
if (!fs.existsSync(composeFile)) { fail('missing install/docker-compose.yml'); }
let text = fs.readFileSync(composeFile, 'utf8').replace(/\r\n/g, '\n');
const open = text.match(/^\s+- "?\$\{[A-Z0-9_]+:-\d+\}:\d+[^\n]*/m);
if (open) { fail(`publishes a port without the bind address: ${open[0].trim()} (write "\${SIMS_BIND:-127.0.0.1}:\${…}:…")`); }
if (!new RegExp(`^name: fuuz-sim-${s.id}$`, 'm').test(text)) { fail(`install/docker-compose.yml: the project must be "name: fuuz-sim-${s.id}"`); }
if (/^\s+gateway:/m.test(text) || (!s.open && !text.includes('FUUZ_GATEWAY_NAME: sims-gateway'))) { fail('the compose must join the shared gateway (FUUZ_GATEWAY_NAME: sims-gateway, no gateway service)'); }
if (s.needs.includes('broker') && /^\s+mqtt-broker:/m.test(text)) { fail('uses the shared broker, so it must not run its own mqtt-broker'); }
const upstream = uiUpstream(text, s.ui);
if (!upstream) { fail(`the compose publishes no port ${s.ui} (as "\${SIMS_BIND:-127.0.0.1}:\${X:-${s.ui}}:<port>", on a service with a plant-floor ipv4_address)`); }
const img = text.match(IMAGE);
if (!img || img[3] !== s.id) { fail(`the compose image must be \${SIM_IMAGE:-<registry>/plant-sim-${s.id}:<tag>}`); }
/* the image as pushed: tag@digest when the release workflow passes the digest, so the compose (and its checksum)
   names exactly one image, even if the tag is pushed again later */
const digest = process.env.SIMS_IMAGE_DIGEST || arg('image-digest') || '';
if (digest && !/^sha256:[0-9a-f]{64}$/.test(digest)) { fail(`image digest ${digest}: give sha256:<64 hex>`); }
const image = `${process.env.SIMS_IMAGE_REGISTRY || img[2]}/plant-sim-${s.id}:${version}${digest ? '@' + digest : ''}`;
/* the commit the release is built from: the marketplace approves a version at a commit, and the installers and the
   launch panel only take a sim.json that names that commit */
const commit = (process.env.SIM_COMMIT || arg('commit') || process.env.GITHUB_SHA || '').toLowerCase();
if (commit && !/^[0-9a-f]{40}$/.test(commit)) { fail(`commit ${commit}: give the 40-hex commit SHA`); }
text = text.replace(new RegExp(IMAGE.source, 'g'), `$1${image}}`);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

/* the Fuuz package the Connect page offers */
let pkg = null;
const packageName = text.match(/FUUZ_PACKAGE_NAME: "?([^"\n]*?)"?\s*$/m)?.[1] || null;
const packageVersion = text.match(/FUUZ_PACKAGE_VERSION: \$\{FUUZ_PACKAGE_VERSION:-([^}]*)\}/)?.[1] || null;
const src = packageName && packageVersion ? path.join(root, `${packageName}@${packageVersion}.fuuz`) : null;
/* like the suite's own build: a simulator whose package isn't exported yet still releases, just without the link */
if (src && !fs.existsSync(src)) { console.warn(`fuuz-sim-build: no "${path.basename(src)}" at the repo root: releasing without a Fuuz package`); }
if (src && fs.existsSync(src)) {
  const body = zlib.gunzipSync(fs.readFileSync(src)).toString('utf8');   /* a gzipped tar of JSON files */
  const inside = body.match(/"packageDefinitionVersion":\s*\{[^}]*?"version":\s*"([^"]+)"/)?.[1];
  if (inside !== packageVersion) { fail(`${src}: the package inside is version ${inside}, not ${packageVersion}`); }
  const bindings = body.replace(/"description":\s*"(?:[^"\\]|\\.)*"/g, '');
  const elsewhere = GATEWAY_IDS_ELSEWHERE.filter(g => bindings.includes(g));
  if (elsewhere.length || !body.includes('sims-gateway')) { fail(`${src}: built for ${elsewhere.join(', ') || 'no gateway'}, not sims-gateway`); }
  pkg = `${packageName}-${packageVersion}`.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '') + '.fuuz';
  fs.copyFileSync(src, path.join(out, pkg));
  text = text.replace('FUUZ_PACKAGE_URL: ${FUUZ_PACKAGE_URL:-}', `FUUZ_PACKAGE_URL: \${FUUZ_PACKAGE_URL:-${base}/${pkg}}`);
}

const composeName = `${s.id}.compose.yml`;
fs.writeFileSync(path.join(out, composeName), text);
const sha256 = crypto.createHash('sha256').update(text).digest('hex');
const sim = {
  schemaVersion: 1, ...s, health: s.health || null, open: s.open || null,
  version, commit: commit || null, repo: `https://github.com/${repo}`, base, upstream, image,
  compose: { file: composeName, sha256 },
  package: pkg ? `${base}/${pkg}` : null, packageName
};
fs.writeFileSync(path.join(out, 'sim.json'), JSON.stringify(sim, null, 1) + '\n');
fs.writeFileSync(path.join(out, 'sim.txt'), [s.id, s.title, s.ui, s.ports.join(' '), s.needs.join(' '), s.health, s.open, version, sha256, s.bundles.join(' '), commit].join('|') + '\n');
console.log(`${s.id} ${version}: ${image}, ${composeName}${pkg ? `, ${pkg}` : ''} -> ${path.relative(root, out) || '.'}/`);
