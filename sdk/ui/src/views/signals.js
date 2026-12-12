/*
 * signals.js — what a device view lights up, derived from the live simulator state (lib/live.js).
 *
 *   powered    the device has power (link.powered)
 *   running    the program runs (RUN mode, no major fault)
 *   fault      'major' | 'minor' | null: a majorFault / minorFault catalog alarm is active, or a device fault
 *   alarm      'new' (an unacknowledged active alarm) | 'acked' | null
 *   comm       client traffic: { clients, rate } — rate > 0 makes the port LEDs flicker
 *   linkUp     the network side accepts connections (link.up)
 *   stack      the tower light: { red, amber, green, blue } each 'off' | 'on' | 'blink', and horn
 *   tag(id)    a tag's live value; num(id) as a number (0 when missing)
 */
const STOPPED = /stop|idle|off/i;
const WAITING = /starv|block|wait|splice|change|setup|held/i;
const FAULTED = /fault|jam|error|alarm|estop|trip/i;

export function signals(state) {
  const d = state.device || {};
  const link = d.link || {};
  const tags = new Map(state.tags.map(t => [t.id, t.value]));
  const catalog = new Map((state.alarms.catalog || []).map(a => [a.id, a]));
  const active = (state.alarms.active || []).filter(a => a.active);
  const cat = a => (catalog.get(a.id)?.category || a.category || '').toLowerCase();
  const deviceFaults = (state.faults.active || []).filter(f => f.target === 'device');

  const powered = link.powered !== false && !deviceFaults.some(f => f.type === 'powerOff');
  const major = active.some(a => cat(a) === 'majorfault') || deviceFaults.some(f => f.type === 'notRunning' && /major/i.test(f.params?.reason || ''));
  const minor = active.some(a => cat(a) === 'minorfault') || deviceFaults.some(f => ['protocolError', 'latency'].includes(f.type));
  const fault = !powered ? null : major ? 'major' : minor ? 'minor' : null;
  const running = powered && !!d.running && !major;
  const unacked = active.some(a => !a.acked);
  const alarm = !active.length ? null : unacked ? 'new' : 'acked';

  const live = (state.clients || []).filter(c => !/^mqtts?:\/\//.test(c.remote || ''));
  const rate = live.reduce((a, c) => a + (c.ratePerS || 0), 0);
  const comm = { clients: live.length, rate, publisher: (state.clients || []).some(c => /^mqtts?:\/\//.test(c.remote || '')) };
  const linkUp = powered && link.up !== false && !deviceFaults.some(f => ['commLoss', 'flap', 'refuse'].includes(f.type));

  const st = String(d.state || '');
  const stack = { red: 'off', amber: 'off', green: 'off', blue: 'off', horn: false };
  if (powered) {
    if (major || active.some(a => ['safety', 'equipment'].includes(cat(a))) || FAULTED.test(st)) { stack.red = unacked ? 'blink' : 'on'; }
    else if (active.length) { stack.amber = unacked ? 'blink' : 'on'; }
    if (running && !STOPPED.test(st) && !WAITING.test(st) && !FAULTED.test(st)) { stack.green = 'on'; }
    if (running && WAITING.test(st)) { stack.amber = stack.amber === 'off' ? 'on' : stack.amber; }
    if (!running || STOPPED.test(st)) { stack.blue = 'on'; }
    stack.horn = unacked && stack.red !== 'off';
  }

  return {
    powered, running, fault, alarm, comm, linkUp, stack, state: st, device: d, active,
    tag: id => tags.get(id),
    num: id => { const v = tags.get(id); return typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : Number(v) || 0; },
    bool: id => { const v = tags.get(id); return v === true || v === 1 || v === 'true'; }
  };
}

/* an LED's mode from a boolean and an optional blink condition */
export const led = (on, blink = false) => (blink ? 'blink' : on ? 'on' : 'off');
