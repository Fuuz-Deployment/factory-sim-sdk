import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { tar, untar, retarget, parseMap } from '../package-retarget.mjs';

const tool = fileURLToPath(new URL('../sim-build.mjs', import.meta.url));
const retargetTool = fileURLToPath(new URL('../package-retarget.mjs', import.meta.url));
const template = fileURLToPath(new URL('../../../template/', import.meta.url));
const copy = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-build-'));
  fs.cpSync(template, dir, { recursive: true, filter: f => !f.includes('node_modules') });
  return dir;
};
const build = (cwd, extra = [], env = {}) => execFileSync(process.execPath, [tool, '--version', '1.2.3', '--repo', 'Fuuz-Deployment/factory-sim-template', '--out', path.join(cwd, 'dist'), ...extra],
  { cwd, stdio: 'pipe', encoding: 'utf8', env: { ...process.env, GITHUB_SHA: '', SIM_COMMIT: '', ...env } });

/* a minimal package: one Modbus device on a container name, the gateway binding, the version in three places */
function fakePackage(dir, name, version, host = 'template', port = 7000) {
  const pdv = `simsX_pdv_${version.replace(/\./g, '_')}`;
  const files = [
    { name: 'definition.json', data: Buffer.from(JSON.stringify({ packageDefinition: { id: 'simsX' }, packageDefinitionVersion: { id: pdv, version, packageDefinitionId: 'simsX' }, packageDefinitionSelections: [{ packageDefinitionVersionId: pdv }] })) },
    { name: 'manifest.json', data: Buffer.from(JSON.stringify({ name, version })) },
    { name: 'package-data.json', data: Buffer.from(JSON.stringify({ data: [{ modelName: 'Device', records: [{ id: 'simsX', deviceDriverId: 'modbusTCP', configuration: { host, port } }, { id: 'sims-gateway.simsX', endpoint: `opc.tcp://${host}:${port}/UA` }] }] })) }
  ];
  const file = path.join(dir, `${name}@${version}.fuuz`);
  fs.writeFileSync(file, zlib.gzipSync(tar(files)));
  return file;
}
const readPackage = file => Object.fromEntries(untar(zlib.gunzipSync(fs.readFileSync(file))).map(f => [f.name, JSON.parse(f.data.toString('utf8'))]));

test('builds the template: sim.json with the env and no container fields', () => {
  const dir = copy();
  build(dir);
  const sim = JSON.parse(fs.readFileSync(path.join(dir, 'dist', 'sim.json'), 'utf8'));
  assert.equal(sim.schemaVersion, 2);
  assert.equal(sim.id, 'template');
  assert.equal(sim.version, '1.2.3');
  assert.deepEqual(sim.env, { PRESET: 'example-device', PROTOCOL_PORT: '7091', ADVERTISE_HOST: 'localhost' });
  assert.equal(sim.fuuz.gateway, 'sims-gateway');
  assert.equal(sim.base, 'https://github.com/Fuuz-Deployment/factory-sim-template/releases/download/v1.2.3');
  assert.equal(sim.package, null);
  assert.equal(sim.commit, null);
  for (const k of ['image', 'compose', 'upstream']) { assert.equal(k in sim, false, k); }
  assert.deepEqual(fs.readdirSync(path.join(dir, 'dist')), ['sim.json']);
});

test('records the commit; refuses a version that is not X.Y.Z', () => {
  const dir = copy();
  const commit = 'c0ffee'.padEnd(40, '0');
  build(dir, [], { GITHUB_SHA: commit });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'dist', 'sim.json'), 'utf8')).commit, commit);
  assert.throws(() => execFileSync(process.execPath, [tool, '--version', 'latest', '--repo', 'a/b', '--out', path.join(dir, 'x')], { cwd: dir, stdio: 'pipe' }));
});

test('refuses a repo that still has Docker files', () => {
  const dir = copy();
  fs.writeFileSync(path.join(dir, 'Dockerfile'), 'FROM node:22-alpine\n');
  assert.throws(() => build(dir), /Dockerfile: the simulators no longer run in Docker/);
});

test('ships the package named in the descriptor, with its checksum; a missing one releases without', () => {
  const dir = copy();
  const d = path.join(dir, 'install', 'sim.json');
  const desc = JSON.parse(fs.readFileSync(d, 'utf8'));
  desc.fuuz = { ...desc.fuuz, package: 'Plant Sim Example', packageVersion: '0.1.0' };
  fs.writeFileSync(d, JSON.stringify(desc));
  build(dir);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'dist', 'sim.json'), 'utf8')).package, null);

  const src = fakePackage(dir, 'Plant Sim Example', '0.1.0', 'host.docker.internal', 7091);
  build(dir);
  const sim = JSON.parse(fs.readFileSync(path.join(dir, 'dist', 'sim.json'), 'utf8'));
  assert.equal(sim.package.file, 'plant-sim-example-0.1.0.fuuz');
  assert.equal(sim.package.url, `${sim.base}/plant-sim-example-0.1.0.fuuz`);
  assert.equal(sim.package.sha256, crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex'));
});

test('refuses a package that names a plant-floor container address', () => {
  const dir = copy();
  const d = path.join(dir, 'install', 'sim.json');
  const desc = JSON.parse(fs.readFileSync(d, 'utf8'));
  desc.fuuz = { ...desc.fuuz, package: 'Plant Sim Example', packageVersion: '0.1.0' };
  fs.writeFileSync(d, JSON.stringify(desc));
  fakePackage(dir, 'Plant Sim Example', '0.1.0', '172.30.0.250', 7000);
  assert.throws(() => build(dir), /plant-floor address 172\.30\.0\.250/);
});

test('package-retarget: moves the devices to the host and bumps the version everywhere', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retarget-'));
  const src = fakePackage(dir, 'Plant Sim Example', '1.1.2');
  const out = execFileSync(process.execPath, [retargetTool, '--in', src, '--version', '1.1.3', '--map', 'template:7000=host.docker.internal:7091'], { encoding: 'utf8' });
  assert.match(out, /template:7000 → host\.docker\.internal:7091 \(2\)/);
  const p = readPackage(path.join(dir, 'Plant Sim Example@1.1.3.fuuz'));
  assert.equal(p['manifest.json'].version, '1.1.3');
  assert.equal(p['definition.json'].packageDefinitionVersion.version, '1.1.3');
  assert.equal(p['definition.json'].packageDefinitionVersion.id, 'simsX_pdv_1_1_3');
  assert.equal(p['definition.json'].packageDefinitionSelections[0].packageDefinitionVersionId, 'simsX_pdv_1_1_3');
  const [dev, link] = p['package-data.json'].data[0].records;
  assert.deepEqual(dev.configuration, { host: 'host.docker.internal', port: 7091 });
  assert.equal(link.endpoint, 'opc.tcp://host.docker.internal:7091/UA');
  assert.throws(() => execFileSync(process.execPath, [retargetTool, '--in', src, '--version', '1.1.4', '--map', 'nothere:1=host.docker.internal:2'], { stdio: 'pipe' }), /matched nothing/);
});

test('package-retarget: whole host:port only', () => {
  const doc = { a: 'opc.tcp://foodplant:4840/x', b: 'opc.tcp://my-foodplant:4840', c: 'foodplant:48401' };
  assert.deepEqual(retarget(doc, [parseMap('foodplant:4840=host.docker.internal:5840')]), [1]);
  assert.deepEqual(doc, { a: 'opc.tcp://host.docker.internal:5840/x', b: 'opc.tcp://my-foodplant:4840', c: 'foodplant:48401' });
});

test('package-retarget: an ip field and bare addresses in text', () => {
  const doc = { configuration: { ip: '172.30.0.31' }, label: 'L83E at 172.30.0.31', other: '172.30.0.310', url: 'http://172.30.0.31:44818/x' };
  assert.deepEqual(retarget(doc, [parseMap('172.30.0.31=host.docker.internal')]), [3]);
  assert.deepEqual(doc, { configuration: { ip: 'host.docker.internal' }, label: 'L83E at host.docker.internal', other: '172.30.0.310', url: 'http://host.docker.internal:44818/x' });
});
