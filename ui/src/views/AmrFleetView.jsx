/*
 * AmrFleetView.jsx — the mqtt-amr-fleet simulator: the distribution centre floor plan (docks, pallet
 * racking, pack-out, kitting, line-side, parking and chargers on the VDA 5050 path network) with every
 * robot drawn top-down at its live X / Y. The tags carry no heading, so each robot faces the way it last
 * moved; its load is shown from PICKING (loaded) until DROPPING (unloaded).
 *   robot      body by type (pallet mover, cart robot, tugger train), status light ring in the state's
 *              colour, scanner field while driving (red on OBSTACLE), battery bar, charging bolt
 *   roster     a card per robot: state, battery, mission, speed, errors; tap a robot or card to select it
 *   controls   only the writable Sim_* fleet controls: mission demand (DemandPct), request a mission
 *              (Sim_Mission), and for the selected robot e-stop / obstacle / localization loss / drive
 *              fault / low battery; block an aisle, charger fault, clear faults
 * The site map (zones, nodes, edges) is the acme-columbus-dc preset (map COL-DC-L1, 120 x 64 m); the
 * live API does not carry it. Original illustration; no vendor artwork.
 */
import React, { useRef, useState } from 'react';
import { ViewStyles, RealDefs, Led, StackLight, Display, COLORS, fix } from './parts.jsx';
import { Btn } from './panel.jsx';

const W = 1000, H = 650;
const MONO = '"Roboto Mono", ui-monospace, monospace', SANS = 'Roboto, sans-serif';
const K = 6.3, MX = 22, MY = 54;                           // px per metre, map origin
const px = X => MX + X * K, py = Y => MY + Y * K;

/* acme-columbus-dc site layout */
const ZONES = [
  ['receiving', 'Receiving', 12, 0, 34, 6, 'dock'], ['shipping', 'Shipping', 74, 0, 34, 6, 'dock'], ['charging', 'Charging', 0, 16, 5, 32, 'charge'],
  ['kitting', 'Kitting supermarket', 14, 58, 22, 6, 'kit'], ['parking', 'Parking', 37, 58, 46, 6, 'park'], ['assembly', 'Line-side assembly', 84, 58, 32, 6, 'line'],
  ['pack', 'Pack-out', 93, 11, 14, 18, 'pack'],
  ['rack1', 'A', 14, 12, 12, 15, 'rack'], ['rack2', 'B', 34, 12, 12, 15, 'rack'], ['rack3', 'C', 54, 12, 12, 15, 'rack'], ['rack4', 'D', 74, 12, 12, 15, 'rack'],
  ['rack5', 'E', 14, 37, 12, 15, 'rack'], ['rack6', 'F', 34, 37, 12, 15, 'rack'], ['rack7', 'G', 54, 37, 12, 15, 'rack'], ['rack8', 'H', 74, 37, 12, 15, 'rack']
];
const NODES = {};
for (const [row, y] of [['S', 8], ['M', 32], ['N', 56]]) { for (let i = 1; i <= 11; i++) { NODES[`${row}${String(i * 10).padStart(3, '0')}`] = [i * 10, y]; } }
Object.assign(NODES, { W20: [10, 20], W26: [10, 26], W38: [10, 38], W44: [10, 44] });
const STATIONS = {
  'RCV-1': [20, 1], 'RCV-2': [30, 1], 'RCV-3': [40, 1], 'SHP-1': [80, 1], 'SHP-2': [90, 1], 'SHP-3': [100, 1],
  'RK-01': [20, 27], 'RK-02': [40, 27], 'RK-03': [60, 27], 'RK-04': [80, 27], 'RK-05': [20, 37], 'RK-06': [40, 37], 'RK-07': [60, 37], 'RK-08': [80, 37],
  'PACK-1': [100, 13], 'PACK-2': [100, 27], 'KIT-1': [20, 63], 'KIT-2': [30, 63], 'LINE-1': [90, 63], 'LINE-2': [100, 63], 'LINE-3': [110, 63],
  'PARK-1': [40, 63], 'PARK-2': [50, 63], 'PARK-3': [60, 63], 'PARK-4': [70, 63], 'PARK-5': [80, 63], 'PARK-6': [119, 32],
  'CHG-1': [1, 20], 'CHG-2': [1, 26], 'CHG-3': [1, 38], 'CHG-4': [1, 44]
};
Object.assign(NODES, STATIONS);
const EDGES = [];
for (const r of ['S', 'M', 'N']) { for (let i = 1; i < 11; i++) { EDGES.push([`${r}${String(i * 10).padStart(3, '0')}`, `${r}${String((i + 1) * 10).padStart(3, '0')}`]); } }
EDGES.push(...['S010-W20', 'W20-W26', 'M010-W26', 'M010-W38', 'W38-W44', 'N010-W44', 'M030-S030', 'M030-N030', 'M050-S050', 'M050-N050', 'M070-S070', 'M070-N070', 'M090-S090', 'M090-N090', 'M110-S110', 'M110-N110',
  'RCV-1-S020', 'RCV-2-S030', 'RCV-3-S040', 'S080-SHP-1', 'S090-SHP-2', 'S100-SHP-3', 'M020-RK-01', 'M040-RK-02', 'M060-RK-03', 'M080-RK-04', 'M020-RK-05', 'M040-RK-06', 'M060-RK-07', 'M080-RK-08',
  'PACK-1-S100', 'M100-PACK-2', 'KIT-1-N020', 'KIT-2-N030', 'LINE-1-N090', 'LINE-2-N100', 'LINE-3-N110', 'N040-PARK-1', 'N050-PARK-2', 'N060-PARK-3', 'N070-PARK-4', 'N080-PARK-5', 'M110-PARK-6',
  'CHG-1-W20', 'CHG-2-W26', 'CHG-3-W38', 'CHG-4-W44'].map(e => { const ids = Object.keys(NODES).sort((a, b) => b.length - a.length); const a = ids.find(id => e.startsWith(id + '-')); return [a, e.slice(a.length + 1)]; }));

const STATE_COLOR = {
  IDLE: '#aab3bb', MOVING: COLORS.green, WAITING: COLORS.amber, PICKING: COLORS.blue, DROPPING: COLORS.blue, TO_CHARGER: '#4fd1e8', CHARGING: COLORS.yellow,
  PARKING: '#8fa7c9', PAUSED: COLORS.amber, OBSTACLE: COLORS.orange, ESTOP: COLORS.red, LOST: '#ff4fb0', FAULT: COLORS.red
};
const ALERT = /ESTOP|LOST|FAULT|OBSTACLE/;
const MISSIONS = ['putaway', 'outbound', 'replenish', 'milkrun', 'empties'];

/* the robots from the tags (address.robot / field) */
function robots(state) {
  const map = new Map();
  for (const t of state.tags || []) {
    const r = t.address?.robot, f = t.address?.field;
    if (!r || !f) { continue; }
    if (!map.has(r)) { map.set(r, { id: r, model: String(t.description || '').split(':')[0] }); }
    map.get(r)[f] = t.value;
  }
  return [...map.values()].map(r => ({ ...r, kind: /^TUG|tug|VM-T/i.test(`${r.id} ${r.model}`) ? 'tug' : /^CB|cart|CB-/i.test(`${r.id} ${r.model}`) ? 'cart' : 'pallet' }));
}

export default function AmrFleetView({ s, hmi, state }) {
  const fleet = robots(state);
  const mem = useRef({});
  const [sel, setSel] = useState(null);
  const tagOf = id => (state.tags || []).find(x => x.id === id);
  const kpi = id => s.num(`Fleet_${id}`);
  const live = s.powered && s.running;
  /* heading from motion, load from the pick / drop cycle */
  for (const r of fleet) {
    const m = mem.current[r.id] || (mem.current[r.id] = { x: r.X, y: r.Y, deg: 0, loaded: false, last: r.State });
    const dx = r.X - m.x, dy = r.Y - m.y;
    if (Math.hypot(dx, dy) > 0.05) {
      const target = (Math.atan2(dy, dx) * 180) / Math.PI;
      m.deg += ((target - m.deg + 540) % 360) - 180;
      m.x = r.X; m.y = r.Y;
    }
    if (r.State === 'PICKING') { m.loaded = true; }
    if (m.last === 'DROPPING' && r.State !== 'DROPPING') { m.loaded = false; }
    if (/CHARG|PARK|IDLE/.test(r.State)) { m.loaded = false; }
    m.last = r.State;
    r.deg = m.deg; r.loaded = m.loaded;
  }
  const alarmText = id => s.active.find(a => a.id === id)?.text || '';
  const chargerDown = (alarmText('CHARGER_FAULT').match(/CHG-\d+/g) || []);
  const blocked = (alarmText('AISLE_BLOCKED').match(/[A-Z]\d{3}-[A-Z]\d{3}/g) || []).map(e => e.split('-'));
  const selRobot = fleet.find(r => r.id === sel);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${s.device.name || 'AMR fleet'}: floor plan and robots, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="amr-floor" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#9aa1a8" /><stop offset="1" stopColor="#80878e" /></linearGradient>
        <pattern id="amr-slab" width={6 * K} height={6 * K} patternUnits="userSpaceOnUse" x={MX} y={MY}><path d={`M${6 * K} 0 H0 V${6 * K}`} fill="none" stroke="#000" strokeOpacity=".12" /></pattern>
        <pattern id="amr-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="#ffd60a" /><rect x="3" width="3" height="6" fill="#1b1b1b" /></pattern>
        <pattern id="amr-red" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="#ff3b30" /><rect x="3" width="3" height="6" fill="#fff" /></pattern>
        <linearGradient id="amr-pallet" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#c9a46a" /><stop offset="1" stopColor="#9a7744" /></linearGradient>
        <linearGradient id="amr-box" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#d8b98a" /><stop offset="1" stopColor="#b08a58" /></linearGradient>
        <linearGradient id="amr-shell" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#f4f6f7" /><stop offset=".6" stopColor="#d5dade" /><stop offset="1" stopColor="#a9b0b6" /></linearGradient>
        <linearGradient id="amr-dark" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3a4047" /><stop offset="1" stopColor="#1f2327" /></linearGradient>
        <linearGradient id="amr-blue" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#3d7fd0" /><stop offset="1" stopColor="#1f4f8f" /></linearGradient>
      </defs>
      <style>{`
        .amr-move { transition: transform 1s linear; }
        .v-btn:focus { outline: none } .v-btn:focus-visible rect { stroke: #3b9bff; stroke-width: 2 }
        @media (prefers-reduced-motion: reduce) { .amr-move { transition: none } }
      `}</style>
      <rect x={0} y={0} width={W} height={H} rx={8} fill="#1b1f23" />
      <Header s={s} kpi={kpi} />
      <FloorPlan fleet={fleet} live={live} sel={sel} setSel={setSel} chargerDown={chargerDown} blocked={blocked} />
      <Roster fleet={fleet} live={live} sel={sel} setSel={setSel} />
      <FleetPanel s={s} kpi={kpi} hmi={hmi} tagOf={tagOf} sel={selRobot} />
      {!s.powered && <rect x={0} y={0} width={W} height={H} rx={8} fill="#000" opacity={0.55} pointerEvents="none" />}
    </svg>
  );
}

function Header({ s, kpi }) {
  const alarms = s.active.map(a => `${a.code || a.id} ${a.text || ''}`).join('   ·   ');
  return (
    <g fontFamily={SANS}>
      <text x={20} y={25} fontSize={14} fill="#eef0f2" fontWeight={700}>{s.device.name || 'AMR fleet'}</text>
      <text x={20} y={38} fontSize={7.5} fill="#9aa4ad">{s.device.identity?.model || 'Fleet manager'} {s.device.identity?.softwareVersion || ''} · VDA 5050 · map COL-DC-L1</text>
      <rect x={300} y={10} width={86} height={22} rx={11} fill={s.running ? '#1f5f2f' : '#3a3f45'} />
      <text x={343} y={25} fontSize={9.5} fill="#fff" textAnchor="middle" fontWeight={700}>{String(s.state || '—').toUpperCase()}</text>
      <Display x={396} y={11} w={480} h={20} text={alarms || 'NO ACTIVE ALARMS'} chars={68} color={alarms ? '#ff6a4a' : '#5fd38a'} bg="#0b0d0f" fontSize={9.5} />
      <g transform="translate(902 8) scale(.3)"><StackLight x={0} y={0} stack={s.stack} w={30} seg={22} /></g>
      <text x={928} y={20} fontSize={7} fill="#9aa4ad">FLEET</text>
      <text x={928} y={30} fontSize={7} fill="#cfd5da" fontFamily={MONO}>{fix(kpi('available'), 0)} avail</text>
    </g>
  );
}

/* ── floor plan ─────────────────────────────────────────────────────────────── */
function FloorPlan({ fleet, live, sel, setSel, chargerDown, blocked }) {
  const w = 120 * K, h = 64 * K;
  return (
    <g>
      <rect x={MX - 6} y={MY - 6} width={w + 12} height={h + 12} rx={3} fill="#3a3f45" />
      <rect x={MX} y={MY} width={w} height={h} fill="url(#amr-floor)" filter="url(#rl-zinc)" />
      <rect x={MX} y={MY} width={w} height={h} fill="url(#amr-slab)" />
      {/* column grid */}
      {Array.from({ length: 5 }, (_, i) => Array.from({ length: 3 }, (_, j) => <rect key={`${i}${j}`} x={px(30 + i * 20) - 2} y={py(4 + j * 24) - 2} width={4} height={4} fill="#5d646b" />))}
      {ZONES.map(z => <Zone key={z[0]} z={z} chargerDown={chargerDown} />)}
      {/* VDA 5050 path network */}
      <g fill="none" strokeLinecap="round">
        {EDGES.map(([a, b]) => {
          const A = NODES[a], B = NODES[b];
          if (!A || !B) { return null; }
          const shut = blocked.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
          return (
            <g key={`${a}-${b}`}>
              <line x1={px(A[0])} y1={py(A[1])} x2={px(B[0])} y2={py(B[1])} stroke={shut ? COLORS.red : '#f2d64b'} strokeWidth={shut ? 3 : 1.4} strokeDasharray={shut ? '4 3' : '6 5'} opacity={shut ? 0.95 : 0.6} className={shut ? 'v-blink' : undefined} />
              {shut && <rect x={(px(A[0]) + px(B[0])) / 2 - 9} y={(py(A[1]) + py(B[1])) / 2 - 4} width={18} height={8} fill="url(#amr-red)" stroke="#7a1010" />}
            </g>
          );
        })}
        {Object.entries(NODES).filter(([id]) => !STATIONS[id]).map(([id, [x, y]]) => <circle key={id} cx={px(x)} cy={py(y)} r={1.6} fill="#f2d64b" opacity=".75" />)}
      </g>
      {/* aisle names */}
      {[['SOUTH CROSS AISLE', 8], ['MAIN AISLE', 32], ['NORTH CROSS AISLE', 56]].map(([l, y]) => <text key={l} x={px(60)} y={py(y) - 3} fontSize={5.5} fill="#2b3035" textAnchor="middle" letterSpacing={2} fontFamily={SANS} opacity=".7">{l}</text>)}
      {fleet.map(r => <Robot key={r.id} r={r} live={live} selected={sel === r.id} onPress={() => setSel(sel === r.id ? null : r.id)} />)}
      {/* outer walls */}
      <rect x={MX} y={MY} width={w} height={h} fill="none" stroke="#2b3035" strokeWidth={3} />
    </g>
  );
}

function Zone({ z, chargerDown }) {
  const [id, name, x, y, w, h, kind] = z;
  const X = px(x), Y = py(y), Wd = w * K, Hd = h * K;
  if (kind === 'rack') {
    /* two back-to-back runs of selective racking with a pick aisle between, pallets in the bays */
    const runs = [Y + 2, Y + Hd / 2 + 3];
    return (
      <g>
        <rect x={X + 2} y={Y + 3} width={Wd} height={Hd} fill="#000" opacity=".18" />
        <rect x={X} y={Y} width={Wd} height={Hd} fill="#7b838a" opacity=".35" />
        {runs.map((ry, ri) => (
          <g key={ri}>
            <rect x={X} y={ry} width={Wd} height={Hd / 2 - 5} fill="#2b3a52" />
            {Array.from({ length: 6 }, (_, b) => {
              const bx = X + 2 + b * ((Wd - 4) / 6), bw = (Wd - 4) / 6 - 2;
              const full = (b * 7 + ri * 3 + id.length) % 5 !== 0;
              return (
                <g key={b}>
                  {full && <rect x={bx + 1} y={ry + 2} width={bw - 1} height={Hd / 2 - 9} rx={1} fill="url(#amr-box)" stroke="#7a5a30" strokeWidth={0.5} />}
                  {full && <path d={`M${bx + 1} ${ry + Hd / 4 - 2} h${bw - 1}`} stroke="#7a5a30" strokeWidth={0.5} />}
                </g>
              );
            })}
            {Array.from({ length: 7 }, (_, b) => <rect key={b} x={X + b * ((Wd - 4) / 6) + 0.5} y={ry} width={2} height={Hd / 2 - 5} fill="#2f6fd0" />)}
            <rect x={X} y={ry} width={Wd} height={2} fill="#ff7a1a" />
            <rect x={X} y={ry + Hd / 2 - 7} width={Wd} height={2} fill="#ff7a1a" />
          </g>
        ))}
        <rect x={X + Wd / 2 - 9} y={Y + Hd / 2 - 6} width={18} height={11} rx={2} fill="#15181b" opacity=".85" />
        <text x={X + Wd / 2} y={Y + Hd / 2 + 2.5} fontSize={8} fill="#ffd84a" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{name}</text>
      </g>
    );
  }
  if (kind === 'dock') {
    const doors = 3;
    return (
      <g>
        <rect x={X} y={Y} width={Wd} height={Hd} fill="#6e767d" opacity=".55" />
        {Array.from({ length: doors }, (_, i) => {
          const dx = X + Wd * ((i + 0.5) / doors) - 4 * K / 2 + (kind === 'dock' ? 0 : 0);
          return (
            <g key={i}>
              <rect x={dx} y={Y - 5} width={4 * K} height={7} fill="url(#amr-dark)" />
              <rect x={dx - 2} y={Y - 5} width={2} height={9} fill="#1b1b1b" /><rect x={dx + 4 * K} y={Y - 5} width={2} height={9} fill="#1b1b1b" />
              <rect x={dx + 1} y={Y + 2} width={4 * K - 2} height={6} fill="url(#amr-hatch)" opacity=".85" />
              {[0, 1].map(p => <rect key={p} x={dx + 3 + p * 12} y={Y + 12} width={10} height={9} rx={1} fill="url(#amr-pallet)" stroke="#6a4f2a" strokeWidth={0.5} />)}
            </g>
          );
        })}
        <text x={X + Wd / 2} y={Y + Hd - 2} fontSize={6} fill="#1f2327" textAnchor="middle" fontWeight={700} letterSpacing={1} fontFamily={SANS}>{name.toUpperCase()}</text>
      </g>
    );
  }
  if (kind === 'charge') {
    return (
      <g>
        <rect x={X} y={Y} width={Wd} height={Hd} fill="#2f4a5a" opacity=".35" />
        {['CHG-1', 'CHG-2', 'CHG-3', 'CHG-4'].map(c => {
          const [cx, cy] = STATIONS[c];
          const down = chargerDown.includes(c);
          return (
            <g key={c}>
              <title>{`${c}${down ? ': out of service' : ''}`}</title>
              <rect x={px(cx) - 6} y={py(cy) - 9} width={8} height={18} rx={2} fill="url(#amr-dark)" stroke={down ? COLORS.red : '#55606a'} />
              <path d={`M${px(cx) - 1} ${py(cy) - 5} l-3 5 h3 l-2 5 l5 -6 h-3 l2 -4 z`} fill={down ? COLORS.red : COLORS.yellow} className={down ? 'v-blink' : undefined} />
              <rect x={px(cx) + 2} y={py(cy) - 6} width={8} height={12} fill={down ? 'url(#amr-red)' : 'url(#amr-hatch)'} opacity=".55" />
              <text x={px(cx) + 14} y={py(cy) + 2} fontSize={5} fill="#e6e9ec" fontFamily={MONO}>{c.replace('CHG-', 'C')}</text>
            </g>
          );
        })}
      </g>
    );
  }
  if (kind === 'pack') {
    return (
      <g>
        <rect x={X} y={Y} width={Wd} height={Hd} fill="#6e767d" opacity=".4" />
        <rect x={X + Wd - 16} y={Y + 4} width={10} height={Hd - 8} fill="url(#rl-steel-v)" />
        {Array.from({ length: Math.floor((Hd - 8) / 6) }, (_, i) => <rect key={i} x={X + Wd - 16} y={Y + 5 + i * 6} width={10} height={1.2} fill="#5d646b" />)}
        {[0, 1, 2].map(i => <rect key={i} x={X + Wd - 34} y={Y + 10 + i * 34} width={14} height={22} rx={1} fill="#c9ced3" stroke="#7d868f" />)}
        <text x={X + 6} y={Y + Hd / 2} fontSize={6} fill="#1f2327" fontWeight={700} fontFamily={SANS} transform={`rotate(-90 ${X + 8} ${Y + Hd / 2})`}>PACK-OUT</text>
      </g>
    );
  }
  const tint = { kit: '#7c6a9a', park: '#5d6f80', line: '#6a8a5a' }[kind] || '#6e767d';
  return (
    <g>
      <rect x={X} y={Y} width={Wd} height={Hd} fill={tint} opacity=".35" />
      {kind === 'park' && Array.from({ length: Math.floor(w / 10) + 1 }, (_, i) => <rect key={i} x={X + i * 10 * K - 0.5} y={Y + 2} width={1} height={Hd - 4} fill="#fff" opacity=".7" />)}
      {kind === 'kit' && [0, 1, 2].map(i => <rect key={i} x={X + 4 + i * 44} y={Y + Hd - 12} width={36} height={10} fill="url(#rl-alu)" stroke="#6d737a" />)}
      {kind === 'line' && [0, 1, 2].map(i => <rect key={i} x={X + 10 + i * 64} y={Y + Hd - 14} width={44} height={12} rx={2} fill="#3d5a80" stroke="#22344d" />)}
      <text x={X + 4} y={Y + 8} fontSize={5.5} fill="#eef0f2" fontWeight={700} letterSpacing={0.8} fontFamily={SANS}>{name.toUpperCase()}</text>
    </g>
  );
}

/* a robot, top down, at its live position; faces the way it last moved */
function Robot({ r, live, selected, onPress }) {
  const c = STATE_COLOR[r.State] || '#aab3bb';
  const alert = ALERT.test(r.State || '');
  const driving = live && r.Speed > 0.05 && /MOVING|TO_CHARGER|PARKING/.test(r.State);
  const bat = Math.max(0, Math.min(100, +r.Battery || 0));
  const lx = Math.max(0, MX + 18 - px(+r.X || 0));   // keep the name inside the map at the west wall
  const L = r.kind === 'pallet' ? 26 : r.kind === 'cart' ? 22 : 20, Wd = r.kind === 'pallet' ? 18 : r.kind === 'cart' ? 16 : 13;
  return (
    <Btn onPress={onPress} label={`${r.id} ${r.State}: select`}>
      <g className="amr-move" style={{ transform: `translate(${px(+r.X || 0)}px, ${py(+r.Y || 0)}px)` }}>
        {selected && <circle r={24} fill="none" stroke="#3b9bff" strokeWidth={2} strokeDasharray="4 3" className="v-spin" style={{ '--v-dur': '6s' }} />}
        <g className="amr-move" style={{ transform: `rotate(${r.deg}deg)` }}>
          {/* safety scanner field */}
          {(driving || r.State === 'OBSTACLE') && <path d={`M${L / 2} -${Wd / 2} L${L / 2 + 26} -${Wd / 2 + 12} A30 30 0 0 1 ${L / 2 + 26} ${Wd / 2 + 12} L${L / 2} ${Wd / 2} Z`} fill={r.State === 'OBSTACLE' ? COLORS.red : COLORS.green} opacity={r.State === 'OBSTACLE' ? 0.3 : 0.13} className={r.State === 'OBSTACLE' ? 'v-blink' : undefined} />}
          {r.kind === 'tug' && (
            <g>
              {[1, 2].map(i => (
                <g key={i}>
                  <line x1={-L / 2 - (i - 1) * 20} y1={0} x2={-L / 2 - (i - 1) * 20 - 4} y2={0} stroke="#333" strokeWidth={1.5} />
                  <rect x={-L / 2 - i * 20} y={-6.5} width={16} height={13} rx={1.5} fill="#000" opacity=".3" transform="translate(1.5 2)" />
                  <rect x={-L / 2 - i * 20} y={-6.5} width={16} height={13} rx={1.5} fill="url(#rl-alu)" stroke="#6d737a" strokeWidth={0.6} />
                  {(r.loaded || /PICK|DROP/.test(r.State)) && <rect x={-L / 2 - i * 20 + 2} y={-4.5} width={12} height={9} rx={1} fill="url(#amr-box)" stroke="#7a5a30" strokeWidth={0.4} />}
                </g>
              ))}
            </g>
          )}
          <rect x={-L / 2} y={-Wd / 2} width={L} height={Wd} rx={4} fill="#000" opacity=".4" transform="translate(2 3)" />
          {[[-L / 2 + 3, -Wd / 2 - 1.5], [L / 2 - 9, -Wd / 2 - 1.5], [-L / 2 + 3, Wd / 2 - 1.5], [L / 2 - 9, Wd / 2 - 1.5]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width={6} height={3} rx={1} fill="#141618" />)}
          <rect x={-L / 2} y={-Wd / 2} width={L} height={Wd} rx={4} fill={r.kind === 'tug' ? 'url(#amr-blue)' : 'url(#amr-shell)'} filter="url(#rl-plastic)" />
          {/* status light strip around the body */}
          <rect x={-L / 2 + 0.8} y={-Wd / 2 + 0.8} width={L - 1.6} height={Wd - 1.6} rx={3.4} fill="none" stroke={c} strokeWidth={1.4} opacity={live ? 1 : 0.35} className={alert ? 'v-fast' : r.State === 'CHARGING' ? 'v-blink' : undefined} />
          {r.kind === 'pallet' && (r.loaded
            ? <g><rect x={-L / 2 + 2} y={-Wd / 2 - 2} width={L - 6} height={Wd + 4} rx={1} fill="url(#amr-pallet)" stroke="#6a4f2a" strokeWidth={0.6} />
              <rect x={-L / 2 + 4} y={-Wd / 2} width={L - 10} height={Wd} rx={1} fill="url(#amr-box)" stroke="#7a5a30" strokeWidth={0.5} />
              <path d={`M${-L / 2 + 4} 0 h${L - 10} M${-1} ${-Wd / 2} v${Wd}`} stroke="#7a5a30" strokeWidth={0.5} /></g>
            : <rect x={-L / 2 + 4} y={-Wd / 2 + 3} width={L - 10} height={Wd - 6} rx={1.5} fill="url(#rl-steel)" filter="url(#rl-brushed)" />)}
          {r.kind === 'cart' && (r.loaded
            ? <g><rect x={-L / 2 + 1} y={-Wd / 2 - 1} width={L - 5} height={Wd + 2} rx={1} fill="url(#rl-alu)" stroke="#6d737a" strokeWidth={0.6} />
              {[0, 1].map(i => <rect key={i} x={-L / 2 + 3 + i * 8} y={-Wd / 2 + 1} width={7} height={Wd - 2} rx={0.8} fill="#3b6fb0" stroke="#22446e" strokeWidth={0.4} />)}</g>
            : <rect x={-L / 2 + 3} y={-Wd / 2 + 3} width={L - 8} height={Wd - 6} rx={2} fill="url(#amr-dark)" />)}
          {r.kind === 'tug' && <rect x={-L / 2 + 3} y={-Wd / 2 + 2.5} width={8} height={Wd - 5} rx={1.5} fill="url(#amr-dark)" />}
          {/* front scanner and lights */}
          <rect x={L / 2 - 4} y={-3} width={4} height={6} rx={1} fill="#15181b" />
          <circle cx={L / 2 - 2} cy={0} r={1.3} fill="#ffd84a" opacity={live ? 0.9 : 0.3} />
          {[-Wd / 2 + 2, Wd / 2 - 2].map(y => <rect key={y} x={L / 2 - 1.2} y={y - 1} width={1.6} height={2} fill="#fff" opacity={live ? 0.9 : 0.3} />)}
        </g>
        {/* label, battery */}
        <rect x={lx - 17} y={-Wd / 2 - 17} width={34} height={10} rx={2} fill="#15181b" opacity=".85" />
        <text x={lx} y={-Wd / 2 - 9.5} fontSize={6.5} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{r.id}</text>
        <rect x={-12} y={Wd / 2 + 6} width={24} height={5} rx={1} fill="#111" stroke="#555" strokeWidth={0.5} />
        <rect x={-11.5} y={Wd / 2 + 6.5} width={23 * bat / 100} height={4} rx={0.8} fill={bat < 20 ? COLORS.red : bat < 40 ? COLORS.amber : COLORS.green} />
        {r.Charging && <path d={`M14 ${Wd / 2 + 4} l-3 4 h3 l-2 4 l5 -5 h-3 l2 -3 z`} fill={COLORS.yellow} className="v-blink" />}
        {alert && <text x={0} y={Wd / 2 + 20} fontSize={6} fill={c} textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>{r.State}</text>}
      </g>
    </Btn>
  );
}

/* ── roster ─────────────────────────────────────────────────────────────────── */
function Roster({ fleet, live, sel, setSel }) {
  const y0 = 470, cw = 150, ch = 84;
  return (
    <g>
      {fleet.slice(0, 10).map((r, i) => {
        const x = 16 + (i % 5) * (cw + 4), y = y0 + Math.floor(i / 5) * (ch + 4);
        const c = STATE_COLOR[r.State] || '#aab3bb';
        const bat = Math.max(0, Math.min(100, +r.Battery || 0));
        const on = sel === r.id;
        return (
          <Btn key={r.id} onPress={() => setSel(on ? null : r.id)} label={`${r.id}: ${r.State}, select`}>
            <rect x={x} y={y} width={cw} height={ch} rx={4} fill="#22272c" stroke={on ? '#3b9bff' : '#3a3f45'} strokeWidth={on ? 2 : 1} />
            <rect x={x} y={y} width={5} height={ch} rx={2} fill={c} className={ALERT.test(r.State) ? 'v-fast' : undefined} />
            {/* a small side elevation of the robot type */}
            <g transform={`translate(${x + 14} ${y + 26})`}>
              <rect x={0} y={4} width={34} height={12} rx={3} fill={r.kind === 'tug' ? 'url(#amr-blue)' : 'url(#amr-shell)'} filter="url(#rl-plastic)" />
              <rect x={1} y={13} width={32} height={2} fill={c} opacity={live ? 1 : 0.3} />
              {[6, 28].map(cx => <circle key={cx} cx={cx} cy={17} r={2.6} fill="#141618" />)}
              {r.kind === 'pallet' && r.loaded && <g><rect x={1} y={0} width={30} height={4} fill="url(#amr-pallet)" /><rect x={3} y={-12} width={26} height={12} fill="url(#amr-box)" stroke="#7a5a30" strokeWidth={0.5} /></g>}
              {r.kind === 'cart' && r.loaded && <g><rect x={0} y={-14} width={30} height={18} fill="none" stroke="url(#rl-alu)" strokeWidth={1.6} /><rect x={3} y={-11} width={10} height={8} fill="#3b6fb0" /><rect x={16} y={-11} width={10} height={8} fill="#3b6fb0" /></g>}
              {r.kind === 'tug' && <rect x={30} y={-2} width={4} height={6} fill="#15181b" />}
            </g>
            <text x={x + 12} y={y + 14} fontSize={9} fill="#eef0f2" fontWeight={700} fontFamily={SANS}>{r.id}</text>
            <text x={x + 12} y={y + 22} fontSize={5.5} fill="#8f99a2" fontFamily={SANS}>{String(r.model).replace(/^[^ ]+ /, '')}</text>
            <rect x={x + 58} y={y + 5} width={86} height={12} rx={6} fill={c} opacity=".9" />
            <text x={x + 101} y={y + 13.5} fontSize={6.8} fill="#111" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{r.State}</text>
            <g fontFamily={MONO} fontSize={6.5} fill="#cfd5da">
              <text x={x + 58} y={y + 30}>{r.Mission || 'no mission'}</text>
              <text x={x + 58} y={y + 40}>{fix(r.Speed, 1)} m/s</text>
              <text x={x + 58} y={y + 50} fill="#9aa4ad">{fix(r.X, 1)}, {fix(r.Y, 1)} m</text>
              {r.Errors ? <text x={x + 12} y={y + 64} fill="#ff8a80" className="v-blink">{String(r.Errors).slice(0, 30)}</text> : <text x={x + 12} y={y + 64} fill="#5f6a73">no errors</text>}
            </g>
            <rect x={x + 12} y={y + 70} width={110} height={7} rx={1.5} fill="#111" stroke="#444" strokeWidth={0.5} />
            <rect x={x + 13} y={y + 71} width={108 * bat / 100} height={5} rx={1} fill={bat < 20 ? COLORS.red : bat < 40 ? COLORS.amber : COLORS.green} style={{ transition: 'width 1s' }} />
            <text x={x + cw - 6} y={y + 77} fontSize={6.5} fill="#e8eaed" textAnchor="end" fontFamily={MONO}>{fix(bat, 0)}%</text>
            {r.Charging && <path d={`M${x + 120} ${y + 69} l-3 4 h3 l-2 4 l5 -5 h-3 l2 -3 z`} fill={COLORS.yellow} className="v-blink" />}
          </Btn>
        );
      })}
    </g>
  );
}

/* ── fleet KPIs and the writable fleet controls ─────────────────────────────── */
function FleetPanel({ s, kpi, hmi, tagOf, sel }) {
  const x = 790, y = 48, w = 196;
  const avail = kpi('availabilityPct'), util = kpi('utilizationPct');
  const arc = (cx, cy, r, pct, color) => {
    const a = Math.PI * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r * Math.cos(a)} ${cy - r * Math.sin(a)}`} stroke={color} strokeWidth={6} fill="none" strokeLinecap="round" style={{ transition: 'all 1s' }} />;
  };
  const can = id => !!tagOf(id)?.writable;
  const btn = (bx, by, bw, label, onPress, opts = {}) => (
    <Btn key={label + bx + by} onPress={onPress} label={opts.title || label}>
      <rect x={bx} y={by + 1} width={bw} height={16} rx={3} fill="#000" opacity=".35" />
      <rect x={bx} y={by} width={bw} height={16} rx={3} fill={opts.fill || '#2c3238'} stroke={opts.stroke || '#4a5259'} opacity={opts.dim ? 0.45 : 1} />
      <text x={bx + bw / 2} y={by + 11} fontSize={6.6} fill={opts.ink || '#e8eaed'} textAnchor="middle" fontWeight={700} fontFamily={SANS} opacity={opts.dim ? 0.6 : 1}>{label}</text>
    </Btn>
  );
  const robotAct = (id, label) => () => { if (sel) { hmi.write(id, sel.id, `${label} ${sel.id}`); } };
  const demand = tagOf('Sim_DemandPct');
  const stat = (sx, sy, label, value, unit) => (
    <g key={label}>
      <text x={sx} y={sy} fontSize={6} fill="#8f99a2" fontFamily={SANS}>{label}</text>
      <text x={sx} y={sy + 11} fontSize={10} fill="#eef0f2" fontWeight={600} fontFamily={MONO}>{value}<tspan fontSize={6.5} fill="#9aa4ad">{unit ? ' ' + unit : ''}</tspan></text>
    </g>
  );
  return (
    <g>
      <rect x={x} y={y} width={w} height={H - y - 8} rx={5} fill="#22272c" stroke="#3a3f45" />
      <text x={x + 10} y={y + 15} fontSize={9} fill="#eef0f2" fontWeight={700} letterSpacing={1} fontFamily={SANS}>FLEET</text>
      {/* availability / utilization gauges */}
      {[[x + 52, 'AVAILABILITY', avail, COLORS.green], [x + 144, 'UTILIZATION', util, COLORS.blue]].map(([cx, l, v, col]) => (
        <g key={l}>
          <path d={`M${cx - 32} ${y + 62} A32 32 0 0 1 ${cx + 32} ${y + 62}`} stroke="#14171a" strokeWidth={6} fill="none" strokeLinecap="round" />
          {arc(cx, y + 62, 32, v, col)}
          <text x={cx} y={y + 58} fontSize={12} fill="#eef0f2" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{fix(v, 0)}%</text>
          <text x={cx} y={y + 72} fontSize={5.8} fill="#8f99a2" textAnchor="middle" fontFamily={SANS}>{l}</text>
        </g>
      ))}
      {stat(x + 12, y + 88, 'MISSIONS / H', fix(kpi('missionsPerHour'), 1))}
      {stat(x + 104, y + 88, 'ON TIME', fix(kpi('onTimePct'), 1), '%')}
      {stat(x + 12, y + 114, 'QUEUE / ACTIVE', `${fix(kpi('queueLength'), 0)} / ${fix(kpi('activeMissions'), 0)}`)}
      {stat(x + 104, y + 114, 'AVG MISSION', fix(kpi('avgMissionTimeS'), 0), 's')}
      {stat(x + 12, y + 140, 'BUSY / CHARGING', `${fix(kpi('busy'), 0)} / ${fix(kpi('charging'), 0)}`)}
      {stat(x + 104, y + 140, 'AVG BATTERY', fix(kpi('avgBatteryPct'), 0), '%')}
      {stat(x + 12, y + 166, 'SHIFT', `${fix(kpi('missionsCompletedShift'), 0)}`, 'missions')}
      {stat(x + 104, y + 166, 'DISTANCE', fix(kpi('distanceKmShift'), 1), 'km')}
      <text x={x + 12} y={y + 196} fontSize={6} fill="#8f99a2" fontFamily={MONO}>traffic waits {fix(kpi('trafficWaitsPerHour'), 1)}/h</text>
      {/* active alarms */}
      <rect x={x + 8} y={y + 202} width={w - 16} height={52} rx={3} fill="#14171a" />
      {s.active.length
        ? s.active.slice(0, 4).map((a, i) => (
          <g key={a.id + i}>
            <Led x={x + 16} y={y + 211 + i * 12} r={2.6} color={a.severity >= 800 ? 'red' : 'amber'} mode={a.acked ? 'on' : 'blink'} />
            <text x={x + 23} y={y + 213.5 + i * 12} fontSize={6} fill="#e8eaed" fontFamily={SANS}>{String(a.text || a.id).slice(0, 38)}</text>
          </g>
        ))
        : <text x={x + 14} y={y + 216} fontSize={6.5} fill="#5fd38a" fontFamily={SANS}>No active alarms</text>}
      {s.active.length > 0 && btn(x + w - 52, y + 236, 40, 'ACK', hmi.reset, { fill: '#e07a2a', stroke: '#7a3a0a', title: 'Acknowledge and clear alarms' })}

      {/* writable fleet controls */}
      <text x={x + 10} y={y + 272} fontSize={8} fill="#eef0f2" fontWeight={700} letterSpacing={1} fontFamily={SANS}>FLEET CONTROLS</text>
      {demand?.writable && (
        <Btn onPress={() => hmi.setpoint(demand.id)} label="Set mission demand percent">
          <rect x={x + 10} y={y + 278} width={w - 20} height={16} rx={3} fill="#1b252b" stroke="#3a4a55" />
          <text x={x + 15} y={y + 289} fontSize={6.8} fill="#cfd8dc" fontFamily={SANS}>MISSION DEMAND</text>
          <text x={x + w - 15} y={y + 289.5} fontSize={7.5} fill="#80d8ff" textAnchor="end" fontFamily={MONO}>{fix(demand.value, 0)} % ✎</text>
        </Btn>
      )}
      {can('Sim_Mission') && (
        <g>
          <text x={x + 10} y={y + 306} fontSize={6} fill="#8f99a2" fontFamily={SANS}>REQUEST A MISSION</text>
          {MISSIONS.map((m, i) => btn(x + 10 + (i % 3) * 60, y + 310 + Math.floor(i / 3) * 20, 56, m.toUpperCase(), () => hmi.write('Sim_Mission', m, `Mission request ${m}`), { fill: '#1f3d5c', stroke: '#2e5a85' }))}
        </g>
      )}
      <text x={x + 10} y={y + 362} fontSize={6} fill={sel ? '#80d8ff' : '#8f99a2'} fontFamily={SANS}>{sel ? `SELECTED ${sel.id} · ${sel.State}` : 'SELECT A ROBOT ON THE MAP OR ROSTER'}</text>
      {[['Sim_EStop', 'E-STOP', '#8e1b1b'], ['Sim_Obstacle', 'OBSTACLE', '#6b4a16'], ['Sim_LocalizationLoss', 'LOC LOSS', '#6b1d50'], ['Sim_DriveFault', 'DRIVE FAULT', '#6b1d1a'], ['Sim_LowBattery', 'LOW BATTERY', '#5a4a16']]
        .filter(([id]) => can(id))
        .map(([id, label, fill], i) => btn(x + 10 + (i % 3) * 60, y + 366 + Math.floor(i / 3) * 20, 56, label, robotAct(id, label), { fill, dim: !sel, title: sel ? `${label}: ${sel.id}` : `${label}: select a robot first` }))}
      <text x={x + 10} y={y + 418} fontSize={6} fill="#8f99a2" fontFamily={SANS}>SITE</text>
      {can('Sim_BlockAisle') && btn(x + 10, y + 422, w - 20, 'BLOCK A RANDOM AISLE', () => hmi.write('Sim_BlockAisle', 'random', 'Block an aisle'), { fill: '#5a4a16' })}
      {can('Sim_ChargerFault') && ['CHG-1', 'CHG-2', 'CHG-3', 'CHG-4'].map((c, i) => btn(x + 10 + i * 44, y + 442, 40, `${c} FLT`, () => hmi.write('Sim_ChargerFault', c, `Charger fault ${c}`), { fill: '#5a4a16', title: `Put charger ${c} out of service` }))}
      {can('Sim_ClearFaults') && btn(x + 10, y + 462, w - 20, 'CLEAR ALL FAULTS', () => hmi.write('Sim_ClearFaults', 1, 'Clear faults'), { fill: '#1f5f2f', stroke: '#2f8f4a' })}
      <text x={x + 10} y={y + 492} fontSize={5.6} fill="#6f7a83" fontFamily={SANS}>Controls write the simulator's Sim_* fleet tags.</text>
    </g>
  );
}
