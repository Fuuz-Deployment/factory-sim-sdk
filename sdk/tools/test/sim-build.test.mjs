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
  execFileSync(process.execPath, [tool, '--version', '1.2.3', '--repo', 'Fuuz-Deployment/factory-sim-template', '--out', out], { cwd: template });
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
  assert.equal(fs.readFileSync(path.join(out, 'sim.txt'), 'utf8'), `template|Example device (template)|7090|7090 7091||||1.2.3|${sim.compose.sha256}|\n`);
});

test('refuses a version that is not X.Y.Z', () => {
  assert.throws(() => execFileSync(process.execPath, [tool, '--version', 'latest', '--repo', 'a/b', '--out', os.tmpdir() + '/x'], { cwd: template, stdio: 'pipe' }));
});
