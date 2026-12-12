import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tool = fileURLToPath(new URL('../sim-build.mjs', import.meta.url));
const template = fileURLToPath(new URL('../../../template/', import.meta.url));

test('builds the template: pinned image, sim.json with the compose checksum', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-build-'));
  execFileSync(process.execPath, [tool, '--version', '1.2.3', '--repo', 'Fuuz-Deployment/factory-sim-template', '--out', out], { cwd: template, env: { ...process.env, GITHUB_SHA: '', SIM_COMMIT: '', SIMS_IMAGE_DIGEST: '' } });
  const sim = JSON.parse(fs.readFileSync(path.join(out, 'sim.json'), 'utf8'));
  assert.equal(sim.id, 'template');
  assert.equal(sim.version, '1.2.3');
  assert.equal(sim.image, 'ghcr.io/fuuz-deployment/plant-sim-template:1.2.3');
  assert.equal(sim.upstream, '172.30.0.250:8080');
  assert.equal(sim.base, 'https://github.com/Fuuz-Deployment/factory-sim-template/releases/download/v1.2.3');
  const compose = fs.readFileSync(path.join(out, sim.compose.file), 'utf8');
  assert.match(compose, /\$\{SIM_IMAGE:-ghcr\.io\/fuuz-deployment\/plant-sim-template:1\.2\.3\}/);
  assert.equal(crypto.createHash('sha256').update(compose).digest('hex'), sim.compose.sha256);
  assert.equal(sim.package, null);
  assert.equal(sim.commit, null);
  assert.equal(fs.readFileSync(path.join(out, 'sim.txt'), 'utf8'), `template|Example device (template)|7090|7090 7091||||1.2.3|${sim.compose.sha256}||\n`);
});

test('pins the pushed image by digest and records the commit', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-build-'));
  const digest = 'sha256:' + 'ab'.repeat(32), commit = 'c0ffee'.padEnd(40, '0');
  execFileSync(process.execPath, [tool, '--version', '1.2.3', '--repo', 'Fuuz-Deployment/factory-sim-template', '--out', out],
    { cwd: template, env: { ...process.env, SIMS_IMAGE_DIGEST: digest, GITHUB_SHA: commit, SIM_COMMIT: '' } });
  const sim = JSON.parse(fs.readFileSync(path.join(out, 'sim.json'), 'utf8'));
  assert.equal(sim.image, `ghcr.io/fuuz-deployment/plant-sim-template:1.2.3@${digest}`);
  assert.equal(sim.commit, commit);
  const compose = fs.readFileSync(path.join(out, sim.compose.file), 'utf8');
  assert.ok(compose.includes(`plant-sim-template:1.2.3@${digest}}`));
  assert.equal(crypto.createHash('sha256').update(compose).digest('hex'), sim.compose.sha256);
  assert.ok(fs.readFileSync(path.join(out, 'sim.txt'), 'utf8').trimEnd().endsWith(`|${commit}`));
  assert.throws(() => execFileSync(process.execPath, [tool, '--version', '1.2.3', '--repo', 'a/b', '--out', out],
    { cwd: template, stdio: 'pipe', env: { ...process.env, SIMS_IMAGE_DIGEST: 'latest' } }));
});

test('refuses a version that is not X.Y.Z', () => {
  assert.throws(() => execFileSync(process.execPath, [tool, '--version', 'latest', '--repo', 'a/b', '--out', os.tmpdir() + '/x'], { cwd: template, stdio: 'pipe' }));
});

test('a compose naming a package that is not committed releases without one, as the suite does', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-build-pkg-'));
  fs.cpSync(template, dir, { recursive: true, filter: f => !f.includes('node_modules') });
  const c = path.join(dir, 'install', 'docker-compose.yml');
  fs.writeFileSync(c, fs.readFileSync(c, 'utf8').replace(/^(\s*)SIM_ALLOWED_ORIGINS:/m,
    '$1FUUZ_PACKAGE_NAME: "Plant Sim Example"\n$1FUUZ_PACKAGE_VERSION: ${FUUZ_PACKAGE_VERSION:-0.1.0}\n$1FUUZ_PACKAGE_URL: ${FUUZ_PACKAGE_URL:-}\n$1SIM_ALLOWED_ORIGINS:'));
  const out = path.join(dir, 'dist');
  execFileSync(process.execPath, [tool, '--version', '1.0.0', '--repo', 'a/factory-sim-x', '--out', out], { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
  const sim = JSON.parse(fs.readFileSync(path.join(out, 'sim.json'), 'utf8'));
  assert.equal(sim.package, null);
  assert.equal(sim.packageName, 'Plant Sim Example');
  assert.match(fs.readFileSync(path.join(out, sim.compose.file), 'utf8'), /FUUZ_PACKAGE_URL: \$\{FUUZ_PACKAGE_URL:-\}/);
});
