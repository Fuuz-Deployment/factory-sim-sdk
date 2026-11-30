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
  const gws = clients.filter(c => c.gateway);
  const name = c => (c.host || c.remote || '').replace(/\.plant-floor$/, '');
  if (!gws.length) {
    const expected = meta?.fuuz?.gatewayName;
    return expected
      ? { tone: 'error', label: 'not connected', short: 'Gateway: none', detail: `${expected} has not connected to this simulator yet.`, gateways: [] }
      : { tone: 'offline', label: 'none connected', short: 'No gateway', detail: 'No Fuuz gateway is connected to this simulator.', gateways: [] };
  }
  const last = Math.max(...gws.map(c => c.lastRequestAt || c.connectedAt || 0));
  const quietS = Math.max(0, (now - last) / 1000);
  const rate = gws.reduce((a, c) => a + (c.ratePerS || 0), 0);
  const tone = quietS < 5 ? 'ok' : quietS < 30 ? 'warning' : 'error';
  const label = tone === 'ok' ? `polling ${rate.toFixed(rate < 10 ? 1 : 0)}/s` : `quiet ${Math.round(quietS)} s`;
  const who = gws.map(name).join(', ');
  return { tone, label, short: tone === 'ok' ? `Gateway ${rate.toFixed(rate < 10 ? 1 : 0)}/s` : `Gateway quiet ${Math.round(quietS)} s`, detail: `${who}: last request ${quietS < 1 ? 'just now' : Math.round(quietS) + ' s ago'}, ${rate.toFixed(1)} requests/s`, gateways: gws, quietS, rate };
}
