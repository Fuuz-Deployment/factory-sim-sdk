#!/usr/bin/env node
/*
 * fuuz-sim-package-retarget: a new version of a simulator's Fuuz package (.fuuz) whose devices reach the simulator
 * somewhere else, e.g. on the host instead of a container address.
 *
 *   node package-retarget.mjs --in "<Name>@1.1.2.fuuz" --version 1.1.3 --map modbus-distillery:502=host.docker.internal:5593 [--map …] [--out <dir>]
 *
 * --map <from>=<to>, each side host or host:port. Every device whose configuration has host (or ip) <from> (and port
 * <from port>, when given) gets the new host and port, and every string naming <from host>:<from port> (an OPC UA
 * endpoint opc.tcp://foodplant:4840/…, a URL) is rewritten. A map without a from port also rewrites the bare host in
 * strings (a label "PLC at 172.30.0.31"). A map that matches nothing stops the run.
 * --version: the package's new version. The manifest, the package definition version and its id (<id>_pdv_1_1_2)
 * change everywhere; nothing else does, so the new version installs as an upgrade of the same package.
 * Writes <out>/<Name>@<version>.fuuz (default: next to --in) and refuses a package that still names a plant-floor
 * address (172.30.0.x), the Docker network the simulators used to run on.
 *
 * A .fuuz file is a gzipped tar of definition.json, manifest.json and package-data.json; this reads and writes it
 * itself (GNU tar takes the `@` in the file name for a remote host).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/* the regular files of a tar archive: [{ name, data }] */
export function untar(buf) {
  const files = [];
  for (let off = 0; off + 512 <= buf.length;) {
    const h = buf.subarray(off, off + 512);
    if (h.every(b => b === 0)) { break; }
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(h[156] || 48);
    const name = [str(345, 500), str(0, 100)].filter(Boolean).join('/').replace(/^\.\//, '');
    if (type === '0' || type === '\0') { files.push({ name, data: buf.subarray(off + 512, off + 512 + size) }); }
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/* a ustar archive of [{ name, data }] */
export function tar(files) {
  const parts = [];
  for (const { name, data } of files) {
    const h = Buffer.alloc(512);
    const put = (s, a, len) => h.write(s, a, len, 'utf8');
    const oct = (n, len) => n.toString(8).padStart(len - 1, '0') + '\0';
    put(name, 0, 100); put(oct(0o600, 8), 100, 8); put(oct(0, 8), 108, 8); put(oct(0, 8), 116, 8);
    put(oct(data.length, 12), 124, 12); put(oct(Math.floor(Date.now() / 1000), 12), 136, 12);
    h.fill(0x20, 148, 156); h[156] = 0x30; put('ustar\0', 257, 6); put('00', 263, 2);
    let sum = 0; for (const b of h) { sum += b; }
    put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
    parts.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

const HOST = /^[A-Za-z0-9.-]+$/;
export function parseMap(s) {
  const [from, to] = String(s).split('=');
  const side = x => { const [host, port] = (x || '').split(':'); return { host, port: port === undefined ? null : Number(port) }; };
  const m = { from: side(from), to: side(to) };
  for (const x of [m.from, m.to]) {
    if (!HOST.test(x.host || '') || (x.port !== null && !(Number.isInteger(x.port) && x.port > 0 && x.port < 65536))) { throw new Error(`--map ${s}: give host[:port]=host[:port]`); }
  }
  return m;
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* apply the maps to one parsed JSON document; returns how many places each map changed */
export function retarget(doc, maps) {
  const hits = maps.map(() => 0);
  const visit = o => {
    if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { o[i] = visitValue(o[i]); } return o; }
    if (o && typeof o === 'object') {
      maps.forEach((m, i) => {
        const key = typeof o.host === 'string' ? 'host' : typeof o.ip === 'string' ? 'ip' : null;
        if (key && o[key] === m.from.host && (m.from.port === null || Number(o.port) === m.from.port)) {
          o[key] = m.to.host;
          if (m.to.port !== null) { o.port = typeof o.port === 'string' ? String(m.to.port) : m.to.port; }
          hits[i]++;
        }
      });
      for (const k of Object.keys(o)) { o[k] = visitValue(o[k]); }
      return o;
    }
    return o;
  };
  const visitValue = v => {
    if (typeof v !== 'string') { return visit(v); }
    let s = v;
    maps.forEach((m, i) => {
      if (m.from.port === null) {
        /* the bare host as a whole word (its port, if any, stays) */
        const re = new RegExp(`(?<![A-Za-z0-9.-])${esc(m.from.host)}(?![A-Za-z0-9-]|\\.[A-Za-z0-9])`, 'g');
        s = s.replace(re, () => { hits[i]++; return m.to.port === null ? m.to.host : `${m.to.host}:${m.to.port}`; });
        return;
      }
      /* host:port as a whole word, e.g. opc.tcp://foodplant:4840/… or "foodplant:4840" */
      const re = new RegExp(`(?<![A-Za-z0-9.-])${esc(m.from.host)}:${m.from.port}(?![0-9])`, 'g');
      s = s.replace(re, () => { hits[i]++; return `${m.to.host}:${m.to.port ?? m.from.port}`; });
    });
    return s;
  };
  visit(doc);
  return hits;
}

function main(argv) {
  const opt = f => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : null);
  const all = f => argv.flatMap((a, i) => (a === f ? [argv[i + 1]] : []));
  const input = opt('--in'), version = opt('--version');
  if (!input || !/^\d+\.\d+\.\d+$/.test(version || '')) { throw new Error('usage: package-retarget.mjs --in <file.fuuz> --version X.Y.Z --map from=to [--map …] [--out dir]'); }
  const maps = all('--map').map(parseMap);
  const entries = untar(zlib.gunzipSync(fs.readFileSync(input)));
  const get = name => { const f = entries.find(x => x.name === name); if (!f) { throw new Error(`${input}: no ${name}, not a .fuuz package`); } return f; };
  const manifest = JSON.parse(get('manifest.json').data.toString('utf8'));
  const old = manifest.version;
  if (!/^\d+\.\d+\.\d+$/.test(old || '')) { throw new Error(`${input}: manifest has no X.Y.Z version`); }
  const pdvOld = `_pdv_${old.replace(/\./g, '_')}`, pdvNew = `_pdv_${version.replace(/\./g, '_')}`;
  const total = maps.map(() => 0);
  for (const f of entries) {
    if (!f.name.endsWith('.json')) { continue; }
    const doc = JSON.parse(f.data.toString('utf8').split(pdvOld).join(pdvNew));
    if (f.name === 'manifest.json') { doc.version = version; }
    if (f.name === 'definition.json' && doc.packageDefinitionVersion) { doc.packageDefinitionVersion.version = version; }
    retarget(doc, maps).forEach((n, i) => { total[i] += n; });
    const text = JSON.stringify(doc, null, 2);
    if (/172\.30\.0\.\d+/.test(text)) { throw new Error(`${input}: ${f.name} still names a plant-floor address (${text.match(/172\.30\.0\.\d+/)[0]}); add a --map for it`); }
    f.data = Buffer.from(text, 'utf8');
  }
  maps.forEach((m, i) => { if (!total[i]) { throw new Error(`--map ${m.from.host}${m.from.port === null ? '' : ':' + m.from.port}: matched nothing in ${path.basename(input)}`); } });
  const name = `${manifest.name}@${version}.fuuz`;
  const out = path.resolve(opt('--out') || path.dirname(input), name);
  fs.writeFileSync(out, zlib.gzipSync(tar(entries)));
  console.log(`${path.basename(input)} -> ${name}: ${maps.map((m, i) => `${m.from.host}${m.from.port === null ? '' : ':' + m.from.port} → ${m.to.host}${m.to.port === null ? '' : ':' + m.to.port} (${total[i]})`).join(', ') || 'version only'}`);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('package-retarget.mjs')) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`fuuz-sim-package-retarget: ${e.message}`); process.exit(1); }
}
