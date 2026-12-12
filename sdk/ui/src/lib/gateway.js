/*
 * The Fuuz gateway's heartbeat, seen from the simulator: the core reverse-resolves every protocol client's
 * address and flags the ones whose name says "gateway" (clients.mjs). A gateway that keeps polling is alive
 * and reaching this device; one that has gone quiet, or never connected, is the first thing to check when
 * Fuuz shows no data.
 *   ok       a gateway is connected and asked for something in the last 5 s
 *   warning  connected but quiet for 5–30 s
 *   error    connected but quiet for more than 30 s, or installed with a gateway that has not connected
 *   offline  no gateway client (a sim run without Fuuz)
 */
export function gatewayLink(clients = [], meta = null, now = Date.now()) {
  /* a publisher (MQTT): its clients are its own broker sessions; the Fuuz gateway subscribes at the broker, so report the broker link */
  if (clients.length && clients.every(c => /^mqtts?:\/\//.test(c.remote || ''))) {
    const lastP = Math.max(...clients.map(c => c.lastRequestAt || c.connectedAt || 0));
    const qS = Math.max(0, (now - lastP) / 1000);
    const r = clients.reduce((a, c) => a + (c.ratePerS || 0), 0);
    const t = qS < 30 ? 'ok' : qS < 120 ? 'warning' : 'error';
    const broker = String(clients[0].remote).replace(/^mqtts?:\/\//, '');
    return { tone: t, publisher: true, label: t === 'ok' ? `publishing ${r.toFixed(1)}/s` : `broker quiet ${Math.round(qS)} s`, short: t === 'ok' ? `Broker ${r.toFixed(r < 10 ? 1 : 0)}/s` : `Broker quiet ${Math.round(qS)} s`,
      detail: `${clients.length} session${clients.length === 1 ? '' : 's'} publishing to ${broker}, ${r.toFixed(1)} messages/s. The Fuuz gateway subscribes at the broker, so it does not connect here.`, gateways: [], quietS: qS, rate: r };
  }
  const gws = clients.filter(c => c.gateway);
  const name = c => (c.host || c.remote || '').replace(/\.plant-floor$/, '');
  if (!gws.length) {
    const expected = meta?.fuuz?.gatewayName;
    return expected
      ? { tone: 'error', label: 'not connected', short: 'Gateway: none', detail: `${expected} has not connected to this simulator yet.`, gateways: [] }
      : { tone: 'offline', label: 'none connected', short: 'No gateway', detail: 'No Fuuz gateway is connected to this simulator.', gateways: [] };
  }
  /* the gateway the installer set up (its host name holds the ID, e.g. fuuz-sims-gateway-gateway-1 for sims-gateway)
     is the heartbeat; any other gateway polling this device (a second one on the same computer) is named apart */
  const expected = meta?.fuuz?.gatewayName;
  const ours = expected ? gws.filter(c => name(c).includes(expected)) : [];
  const main = ours.length ? ours : gws;
  const others = ours.length ? gws.filter(c => !ours.includes(c)) : [];
  const last = Math.max(...main.map(c => c.lastRequestAt || c.connectedAt || 0));
  const quietS = Math.max(0, (now - last) / 1000);
  const rate = main.reduce((a, c) => a + (c.ratePerS || 0), 0);
  const tone = quietS < 5 ? 'ok' : quietS < 30 ? 'warning' : 'error';
  const label = tone === 'ok' ? `polling ${rate.toFixed(rate < 10 ? 1 : 0)}/s` : `quiet ${Math.round(quietS)} s`;
  const names = list => [...new Set(list.map(name))].join(', ');
  const who = ours.length ? expected : names(main);
  const also = others.length ? `. Another gateway also polls this simulator: ${names(others)}` : '';
  return { tone, label, short: tone === 'ok' ? `Gateway ${rate.toFixed(rate < 10 ? 1 : 0)}/s` : `Gateway quiet ${Math.round(quietS)} s`, detail: `${who}: last request ${quietS < 1 ? 'just now' : Math.round(quietS) + ' s ago'}, ${rate.toFixed(1)} requests/s${also}`, gateways: gws, others, quietS, rate };
}

/* clients grouped by host and protocol (one gateway often holds several sessions): [{ key, first, sessions, rate, lastRequestAt, gateway }] */
export function byHost(clients = []) {
  const m = new Map();
  for (const c of clients) {
    const key = (c.host || c.ip || c.remote || c.id) + '|' + (c.protocol || '');
    const g = m.get(key) || { key, first: c, sessions: 0, rate: 0, requests: 0, lastRequestAt: 0, connectedAt: c.connectedAt || 0, gateway: false };
    g.sessions += 1; g.rate += c.ratePerS || 0; g.requests += c.requests || 0;
    g.lastRequestAt = Math.max(g.lastRequestAt, c.lastRequestAt || 0);
    g.connectedAt = Math.min(g.connectedAt || Infinity, c.connectedAt || Infinity);
    g.gateway = g.gateway || !!c.gateway;
    m.set(key, g);
  }
  return [...m.values()];
}
