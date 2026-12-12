/*
 * clients.mjs — who is connected, and the protocol trace.
 *
 * A protocol server registers each client:
 *   const c = sim.clients.add({ protocol: 'S7comm', remote: '172.30.0.5:50122', info: { rack: 0, slot: 1 }, kick: () => socket.destroy() });
 *   c.request();            // count one request (rate is computed from these)
 *   c.error('bad TSAP');    // last error
 *   c.update({ info });     // anything else worth showing (sessions, subscriptions)
 *   c.close();              // gone
 * and writes the decoded trace:
 *   if (sim.log.on) sim.log.add({ dir: 'in', client: c.id, summary: 'Read Var DB1.DBD4 x1', detail: hex });
 *
 * Each client's address is reverse-resolved once (Docker's DNS names containers on a user network, e.g.
 * fuuz-sim-enip-logix-gateway-1.plant-floor). A client whose name says "gateway", or matches
 * FUUZ_GATEWAY_HOSTS (comma list of name fragments), is flagged gateway: the UI shows its polling as the
 * Fuuz gateway's heartbeat, seen from the simulator's side.
 */
import dns from 'node:dns';

const names = new Map();     /* ip -> Promise<string|null> */
function reverse(ip) {
  if (!ip) { return Promise.resolve(null); }
  if (!names.has(ip)) {
    names.set(ip, dns.promises.reverse(ip).then(n => n[0] || null, () => null));
    setTimeout(() => names.delete(ip), 10 * 60e3).unref?.();
  }
  return names.get(ip);
}
const ipOf = remote => { const m = String(remote || '').match(/^\[?([0-9a-fA-F:.]+?)\]?(?::\d+)?$/); return m ? m[1].replace(/^::ffff:/, '') : null; };
const gatewayHints = () => (process.env.FUUZ_GATEWAY_HOSTS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
  .concat(process.env.FUUZ_GATEWAY_NAME ? [process.env.FUUZ_GATEWAY_NAME.toLowerCase()] : []);
export const isGatewayHost = host => !!host && (/gateway/i.test(host) || gatewayHints().some(h => host.toLowerCase().includes(h)));

export class Clients {
  constructor(emit) {
    this.map = new Map();
    this.seq = 0;
    this.emit = emit;
  }

  add({ protocol, remote, info = {}, kick = null }) {
    const id = 'C' + (++this.seq);
    const rec = { id, protocol, remote, ip: ipOf(remote), host: null, gateway: false, info, connectedAt: Date.now(), requests: 0, errors: 0, lastError: null, lastRequestAt: null, _win: [] };
    this.map.set(id, { rec, kick });
    this.emit('client', { op: 'connected', client: this.view(rec) });
    const self = this;
    reverse(rec.ip).then(host => {
      if (!host || !this.map.has(id)) { return; }
      rec.host = host.replace(/\.$/, ''); rec.gateway = isGatewayHost(rec.host);
      this.emit('client', { op: 'updated', client: this.view(rec) });
    });
    return {
      id,
      request(n = 1) { const t = Date.now(); rec.requests += n; rec.lastRequestAt = t; rec._win.push(t); if (rec._win.length > 2000) { rec._win.splice(0, 1000); } },
      error(msg) { rec.errors++; rec.lastError = { at: Date.now(), message: String(msg) }; self.emit('client', { op: 'updated', client: self.view(rec) }); },
      update(patch = {}) { if (patch.info) { rec.info = { ...rec.info, ...patch.info }; } self.emit('client', { op: 'updated', client: self.view(rec) }); },
      close() { if (self.map.delete(id)) { self.emit('client', { op: 'disconnected', client: self.view(rec) }); } }
    };
  }

  view(rec) {
    const cut = Date.now() - 10000;
    const recent = rec._win.filter(t => t >= cut).length;
    const { _win, ...rest } = rec;
    return { ...rest, ratePerS: recent / 10 };
  }

  list() { return [...this.map.values()].map(x => this.view(x.rec)); }

  kick(id) {
    const e = this.map.get(id);
    if (!e) { return false; }
    try { e.kick?.(); } finally { this.map.delete(id); this.emit('client', { op: 'disconnected', client: this.view(e.rec) }); }
    return true;
  }

  kickAll() { for (const id of [...this.map.keys()]) { this.kick(id); } }
}

export class ProtocolLog {
  constructor(emit, size = 1000) { this.entries = []; this.size = size; this.seq = 0; this.emit = emit; this.on = true; }
  add({ dir = 'info', client = null, summary, detail = null }) {
    if (!this.on) { return; }
    const e = { seq: ++this.seq, at: Date.now(), dir, client, summary: String(summary), detail: detail === null ? null : String(detail).slice(0, 4000) };
    this.entries.push(e);
    if (this.entries.length > this.size) { this.entries.splice(0, this.entries.length - this.size); }
    this.emit('log', e);
  }
  since(seq = 0) { return this.entries.filter(e => e.seq > seq); }
  clear() { this.entries = []; }
}
