/*
 * MqttFactoryView.jsx — the mqtt-factory simulator: a factory floor seen from above-front, with every
 * device drawn from its own tags (grouped by address.device, recognised by its metrics):
 *   injection moulding machines  clamp opens and closes at the live cycle time, barrel bands glow with
 *                                the zone temperature, beacon and screen from MachineStatus
 *   assembly cells               belt and parts move at CurMachSpeed, nutrunner spins, vision lamp
 *                                shows Vision/Pass; tap the speed to change MachSpeed
 *   AGVs                         driven top-down at Position X / Y / Theta, battery and charging;
 *                                tap PAUSE to toggle the writable Paused flag
 *   compressor + energy meter    cooler fan, pressure gauge (tap to change Setpoint), panel meter
 *   edge gateways                one module per Sparkplug edge node; PUB LEDs flicker while its
 *                                MQTT sessions publish (state.clients rate), with UNS / VDA sessions
 * Original illustration; no vendor artwork.
 */
import React from 'react';
import { ViewStyles, RealDefs, Led, StackLight, Rj45, Display, Screw, Vents, Belt, DinRail, PatchCable, COLORS, fix } from './parts.jsx';
import { Btn } from './panel.jsx';

const W = 1000, H = 660;
const MONO = '"Roboto Mono", ui-monospace, monospace', SANS = 'Roboto, sans-serif';

/* device id -> { metric -> tag } from the tags' addresses */
function devices(state) {
  const map = new Map();
  for (const t of state.tags || []) {
    const d = t.address?.device, m = t.address?.metric;
    if (!d || !m) { continue; }
    if (!map.has(d)) { map.set(d, {}); }
    map.get(d)[m] = t;
  }
  const kind = m => m['MachineStatus/Running'] ? 'imm' : m['Screw/Torque'] || m.MachSpeed ? 'asm' : m['Position/X'] ? 'agv'
    : m.DischargePressure ? 'cmp' : m['Voltage/L1N'] || m['Power/ActiveTotal'] ? 'em' : 'other';
  const out = { imm: [], asm: [], agv: [], cmp: [], em: [], other: [] };
  for (const [id, m] of [...map.entries()].sort(([a], [b]) => a.localeCompare(b))) { out[kind(m)].push({ id, m }); }
  return out;
}
const val = (d, metric) => d.m[metric]?.value;
const num = (d, metric) => { const v = val(d, metric); return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : Number(v) || 0; };
const bool = (d, metric) => { const v = val(d, metric); return v === true || v === 1 || v === 'true'; };

/* per edge node: its Sparkplug session, the UNS / VDA sessions of its devices, and the publish rate */
function gateways(state) {
  const clients = state.clients || [];
  const nodes = clients.filter(c => /sparkplug/i.test(c.protocol) && c.info?.edgeNode).map(c => {
    const devs = String(c.info.devices || '').split(/,\s*/).filter(Boolean);
    const mine = clients.filter(x => x !== c && devs.includes(x.info?.device));
    return {
      name: c.info.edgeNode, group: c.info.group, bdSeq: c.info.bdSeq, devs, spb: c,
      uns: mine.filter(x => /uns/i.test(x.protocol)).length, vda: mine.filter(x => /vda/i.test(x.protocol)).length,
      rate: [c, ...mine].reduce((a, x) => a + (x.ratePerS || 0), 0), errors: [c, ...mine].reduce((a, x) => a + (x.errors || 0), 0),
      msgs: [c, ...mine].reduce((a, x) => a + (x.requests || 0), 0)
    };
  });
  return { nodes, broker: clients[0]?.remote || state.settings?.brokerUrl || 'mqtt://broker' };
}

export default function MqttFactoryView({ s, hmi, state, settings }) {
  const dv = devices(state);
  const gw = gateways(state);
  const live = s.powered && s.running;
  const onBreak = /break/i.test(s.state);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${s.device.name || 'Factory'} floor, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="mf-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5d6670" /><stop offset="1" stopColor="#47505a" /></linearGradient>
        <pattern id="mf-tiles" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M60 0 H0 V60" fill="none" stroke="#000" strokeOpacity=".13" /></pattern>
        <linearGradient id="mf-body" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#eef1f3" /><stop offset=".55" stopColor="#d3d9de" /><stop offset="1" stopColor="#aab2b9" /></linearGradient>
        <linearGradient id="mf-teal" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3e8fa0" /><stop offset="1" stopColor="#245e6b" /></linearGradient>
        <linearGradient id="mf-dark" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#40454c" /><stop offset="1" stopColor="#24282d" /></linearGradient>
        <linearGradient id="mf-tank" x1="0" x2="1"><stop offset="0" stopColor="#7d8791" /><stop offset=".35" stopColor="#e1e6ea" /><stop offset="1" stopColor="#6c757e" /></linearGradient>
        <linearGradient id="mf-orange" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffa04a" /><stop offset="1" stopColor="#d06418" /></linearGradient>
        <linearGradient id="mf-cab" x1="0" x2="1"><stop offset="0" stopColor="#c9ced3" /><stop offset=".5" stopColor="#dfe3e6" /><stop offset="1" stopColor="#b3b9bf" /></linearGradient>
        <linearGradient id="mf-lcd" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#b9d3a8" /><stop offset="1" stopColor="#97b585" /></linearGradient>
        <radialGradient id="mf-gauge" cx=".45" cy=".4" r=".7"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#dfe3e6" /></radialGradient>
        <pattern id="mf-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="#ffd60a" /><rect x="4" width="4" height="8" fill="#1b1b1b" /></pattern>
      </defs>
      <style>{`
        @keyframes mf-clamp { 0%, 100% { transform: translateX(0) } 18%, 62% { transform: translateX(-16px) } }
        @keyframes mf-inject { 0%, 20% { transform: translateX(0) } 30%, 55% { transform: translateX(-9px) } 75%, 100% { transform: translateX(0) } }
        @keyframes mf-drop { 0%, 60% { transform: translateY(0); opacity: 0 } 64% { opacity: 1 } 90% { transform: translateY(26px); opacity: 1 } 100% { transform: translateY(26px); opacity: 0 } }
        @keyframes mf-flash { 0%, 80%, 100% { opacity: 0 } 86% { opacity: .9 } }
        .mf-clamp { animation: mf-clamp var(--v-dur, 30s) ease-in-out infinite; }
        .mf-inject { animation: mf-inject var(--v-dur, 30s) ease-in-out infinite; }
        .mf-drop { animation: mf-drop var(--v-dur, 30s) linear infinite; }
        .mf-flash { animation: mf-flash var(--v-dur, 5s) linear infinite; }
        .mf-agv { transition: transform 1s linear; }
        .v-btn:focus { outline: none } .v-btn:focus-visible rect { stroke: #3b9bff; stroke-width: 2 }
        @media (prefers-reduced-motion: reduce) { .mf-clamp, .mf-inject, .mf-drop, .mf-flash { animation: none } .mf-agv { transition: none } }
      `}</style>

      {/* building: floor, walkways, area markings */}
      <rect x={0} y={0} width={W} height={H} rx={8} fill="#1d2126" />
      <rect x={10} y={40} width={W - 20} height={H - 50} rx={6} fill="url(#mf-floor)" filter="url(#rl-zinc)" />
      <rect x={10} y={40} width={W - 20} height={H - 50} rx={6} fill="url(#mf-tiles)" />
      <rect x={568} y={46} width={4} height={H - 62} fill="#ffd60a" opacity=".8" />
      <rect x={16} y={336} width={548} height={3} fill="#ffd60a" opacity=".8" />
      <rect x={16} y={490} width={548} height={3} fill="#ffd60a" opacity=".8" />
      <Header s={s} hmi={hmi} onBreak={onBreak} settings={settings} />

      <AreaLabel x={22} y={58} text="MOULDING" />
      {dv.imm.slice(0, 4).map((d, i) => <Imm key={d.id} d={d} x={24 + (i % 2) * 272} y={66 + Math.floor(i / 2) * 134} live={live} hmi={hmi} />)}
      <AreaLabel x={22} y={354} text="ASSEMBLY" />
      <AssemblyLine cells={dv.asm.slice(0, 3)} live={live} hmi={hmi} />
      <AreaLabel x={22} y={508} text="LOGISTICS · AGV LANE" />
      <AgvLane agvs={dv.agv.slice(0, 4)} live={live} hmi={hmi} />

      <AreaLabel x={584} y={58} text="UTILITIES" />
      {dv.cmp[0] && <Compressor d={dv.cmp[0]} live={live} hmi={hmi} />}
      {dv.em[0] && <EnergyMeter d={dv.em[0]} live={s.powered} />}
      <Gateways s={s} gw={gw} settings={settings} />

      {onBreak && s.powered && (
        <g pointerEvents="none">
          <rect x={380} y={46} width={170} height={18} rx={4} fill="#000" opacity=".55" />
          <text x={465} y={59} fontSize={13} fill="#ffd60a" textAnchor="middle" fontWeight={700} fontFamily={SANS}>SHIFT BREAK</text>
        </g>
      )}
      {!s.powered && <rect x={0} y={0} width={W} height={H} rx={8} fill="#000" opacity={0.55} pointerEvents="none" />}
    </svg>
  );
}

const AreaLabel = ({ x, y, text }) => (
  <g pointerEvents="none">
    <rect x={x - 4} y={y - 9} width={text.length * 6.4 + 10} height={13} rx={2} fill="#000" opacity=".35" />
    <text x={x} y={y} fontSize={8.5} fill="#e6e9ec" fontWeight={700} letterSpacing={1.2} fontFamily={SANS}>{text}</text>
  </g>
);

function Header({ s, hmi, onBreak }) {
  const alarms = s.active.map(a => `${a.code || a.id} ${a.text || ''}`).join('   ·   ');
  return (
    <g>
      <text x={20} y={25} fontSize={14} fill="#e8eaed" fontWeight={700} fontFamily={SANS}>{s.device.name || 'Factory'}</text>
      <text x={20 + String(s.device.name || 'Factory').length * 8.6 + 10} y={25} fontSize={10} fill="#9aa4ad" fontFamily={SANS}>{s.device.preset || ''} · MQTT publisher</text>
      <rect x={330} y={9} width={92} height={22} rx={11} fill={onBreak ? '#5a4a16' : s.running ? '#1f5f2f' : '#3a3f45'} />
      <text x={376} y={24} fontSize={10} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{String(s.state || '—').toUpperCase()}</text>
      <Display x={432} y={10} w={410} h={20} text={alarms || 'NO ACTIVE ALARMS'} chars={58} color={alarms ? '#ff6a4a' : '#5fd38a'} bg="#0b0d0f" fontSize={9.5} />
      <Btn onPress={hmi.reset} label="Acknowledge and clear alarms">
        <rect x={850} y={10} width={60} height={20} rx={4} fill="url(#mf-orange)" stroke="#7a3a0a" />
        <text x={880} y={24} fontSize={8.5} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={SANS}>ACK</text>
      </Btn>
      <g transform="translate(930 6) scale(.32)"><StackLight x={0} y={0} stack={s.stack} w={30} seg={22} /></g>
      <text x={958} y={22} fontSize={7} fill="#9aa4ad" fontFamily={SANS}>PLANT</text>
    </g>
  );
}

/* an injection moulding machine, side on: clamp (left), mould, injection unit with hopper (right) */
function Imm({ d, x, y, live, hmi }) {
  const run = live && bool(d, 'MachineStatus/Running');
  const alarm = bool(d, 'MachineStatus/Alarm');
  const mode = String(val(d, 'MachineStatus/MachineMode') ?? '—');
  const ct = Math.max(4, num(d, 'Cycle/CycleTime') || 30);
  const barrel = num(d, 'InjectionUnit_1/TemperatureZone_1/Actual');
  const heat = Math.max(0, Math.min(1, (barrel - 60) / 220));
  const dur = { '--v-dur': `${ct}s` };
  const paused = run ? '' : ' v-paused';
  const good = d.m['Job/GoodParts'], bad = d.m['Job/BadParts'];
  const w = 256;
  return (
    <g>
      <title>{`${d.id}: ${mode}, cycle ${fix(ct, 2)} s, barrel ${fix(barrel, 1)} °C`}</title>
      <ellipse cx={x + w / 2} cy={y + 104} rx={w / 2 + 4} ry={7} fill="#000" opacity=".35" />
      {/* base frame and feet */}
      <rect x={x} y={y + 74} width={w} height={26} rx={3} fill="url(#mf-dark)" filter="url(#rl-plastic)" />
      {[x + 8, x + w - 22].map(fx => <rect key={fx} x={fx} y={y + 98} width={14} height={5} rx={1} fill="#1b1d20" />)}
      <Vents x={x + 150} y={y + 80} w={60} n={4} gap={4} color="#15171a" />
      {/* clamp unit: fixed rear platen, tie bars, moving platen, fixed platen with mould */}
      <rect x={x + 6} y={y + 28} width={18} height={46} rx={2} fill="url(#rl-steel-v)" />
      {[y + 34, y + 66].map(ty => <rect key={ty} x={x + 20} y={ty} width={96} height={4} rx={2} fill="url(#rl-steel)" />)}
      <g className={'mf-clamp' + paused} style={dur}>
        <rect x={x + 26} y={y + 44} width={34} height={8} fill="#7c838b" />
        <rect x={x + 58} y={y + 26} width={16} height={50} rx={2} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" />
        <rect x={x + 73} y={y + 36} width={10} height={30} fill="#6b7a8a" />
      </g>
      <rect x={x + 83} y={y + 36} width={10} height={30} fill="#5e6d7c" />
      <rect x={x + 92} y={y + 24} width={18} height={54} rx={2} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" />
      {/* safety guard with window over the clamp */}
      <rect x={x + 2} y={y + 18} width={114} height={58} rx={3} fill="url(#mf-body)" opacity=".42" stroke="#9aa3ab" />
      <rect x={x + 14} y={y + 24} width={70} height={38} rx={2} fill="url(#rl-glass)" opacity=".28" />
      <rect x={x + 2} y={y + 18} width={114} height={8} rx={3} fill="url(#mf-teal)" />
      {/* parts chute and bin */}
      <rect x={x + 76} y={y + 78} width={14} height={4} fill="#55595e" />
      <rect x={x + 70} y={y + 104} width={38} height={18} rx={2} fill="#2f6fb0" stroke="#1d4a78" />
      <g className={'mf-drop' + paused} style={dur}><rect x={x + 79} y={y + 80} width={8} height={6} rx={1} fill="#e7e2d6" stroke="#9c968a" strokeWidth={0.6} /></g>
      <text x={x + 89} y={y + 117} fontSize={7} fill="#fff" textAnchor="middle" fontFamily={MONO}>{good?.value ?? '—'}</text>
      {/* injection unit: barrel with heater bands, nozzle, hopper, drive */}
      <rect x={x + 108} y={y + 44} width={6} height={10} fill="#8a9097" />
      <g className={'mf-inject' + paused} style={dur}>
        <rect x={x + 112} y={y + 42} width={88} height={14} rx={3} fill="url(#rl-steel)" />
        {[0, 1, 2, 3, 4].map(i => (
          <g key={i}>
            <rect x={x + 118 + i * 16} y={y + 40} width={11} height={18} rx={2} fill="#3a2a22" />
            <rect x={x + 118 + i * 16} y={y + 40} width={11} height={18} rx={2} fill={`rgb(${255},${110 + 60 * (1 - heat)},${40})`} opacity={0.25 + 0.6 * heat * (live ? 1 : 0.4)} />
          </g>
        ))}
        {heat > 0.5 && live && <rect x={x + 116} y={y + 36} width={80} height={26} rx={8} fill="#ff7a2a" opacity={0.18 * heat} filter="url(#rl-glow)" />}
        <path d={`M${x + 162} ${y + 40} l-8 -22 h28 l-8 22 z`} fill="url(#mf-tank)" stroke="#66707a" />
        <rect x={x + 152} y={y + 12} width={32} height={7} rx={2} fill="#d8dde1" stroke="#77808a" />
        <rect x={x + 198} y={y + 34} width={48} height={30} rx={3} fill="url(#mf-teal)" filter="url(#rl-plastic)" />
        <circle cx={x + 222} cy={y + 49} r={9} fill="url(#rl-steel)" stroke="#2f3a40" />
        <g className={'v-spin' + paused} style={{ '--v-dur': '1.2s' }}><path d={`M${x + 222} ${y + 41} v16 M${x + 214} ${y + 49} h16`} stroke="#2f3a40" strokeWidth={2} /></g>
      </g>
      {/* control screen and beacon */}
      <rect x={x + 120} y={y + 66} width={2} height={8} fill="#555" />
      <rect x={x + 206} y={y + 68} width={46} height={30} rx={2} fill="#111" stroke="#000" />
      <rect x={x + 208} y={y + 70} width={42} height={8} fill={alarm ? '#8e1b1b' : run ? '#1f5f2f' : '#4a4f55'} />
      <text x={x + 229} y={y + 76.5} fontSize={5.5} fill="#fff" textAnchor="middle" fontFamily={SANS} fontWeight={700}>{mode.slice(0, 11)}</text>
      <text x={x + 210} y={y + 86} fontSize={5.5} fill="#9fe3b0" fontFamily={MONO}>CT {fix(ct, 1)}s</text>
      <text x={x + 210} y={y + 94} fontSize={5.5} fill="#cfd8dc" fontFamily={MONO}>{fix(barrel, 0)}°C</text>
      <rect x={x + 236} y={y + 2} width={3} height={14} fill="#55595e" />
      <Led x={x + 237.5} y={y + 4} r={3} color="red" mode={alarm ? 'blink' : 'off'} />
      <Led x={x + 237.5} y={y + 11} r={3} color="green" mode={run ? 'on' : 'off'} />
      {/* name plate and counters (counters writable: tap to set) */}
      <rect x={x} y={y - 2} width={86} height={16} rx={2} fill="#0f1113" opacity=".8" />
      <text x={x + 5} y={y + 9.5} fontSize={9} fill="#fff" fontWeight={700} fontFamily={SANS}>{d.id}</text>
      <text x={x + 52} y={y + 9.5} fontSize={6.5} fill="#9aa4ad" fontFamily={MONO}>#{val(d, 'Machine/MachineCycleCounter') ?? '—'}</text>
      {good && <Count x={x + 116} y={y + 106} label="GOOD" t={good} hmi={hmi} color="#7be495" />}
      {bad && <Count x={x + 174} y={y + 106} label="BAD" t={bad} hmi={hmi} color="#ff8a80" />}
    </g>
  );
}

const Count = ({ x, y, label, t, hmi, color }) => {
  const body = (
    <g>
      <rect x={x} y={y} width={54} height={16} rx={3} fill="#0f1113" stroke="#3a3f45" />
      <text x={x + 4} y={y + 11} fontSize={6} fill="#9aa4ad" fontFamily={SANS}>{label}</text>
      <text x={x + 50} y={y + 11.5} fontSize={8} fill={color} textAnchor="end" fontFamily={MONO}>{t.value}{t.writable ? ' ✎' : ''}</text>
    </g>
  );
  return t.writable ? <Btn onPress={() => hmi.setpoint(t.id)} label={`Set ${t.name || t.id}`}>{body}</Btn> : body;
};

/* the assembly line: a belt through the cells; parts flow at the live rate */
function AssemblyLine({ cells, live, hmi }) {
  const x0 = 28, y0 = 430, len = 524;
  const anyRun = cells.some(c => live && bool(c, 'Running'));
  const rate = cells.reduce((a, c) => Math.max(a, num(c, 'CurMachSpeed')), 0);
  const pitch = 44;
  const dur = `${Math.max(1.2, Math.min(20, 60 / Math.max(0.5, rate)))}s`;
  return (
    <g>
      <rect x={x0} y={y0 + 12} width={len} height={10} fill="#2b3035" />
      {[0, 1, 2, 3, 4, 5, 6].map(i => <rect key={i} x={x0 + 10 + i * 84} y={y0 + 20} width={6} height={22} fill="url(#rl-steel-v)" />)}
      <Belt x={x0} y={y0} w={len} h={14} running={anyRun} speed={Math.min(1, rate / 30)} />
      <clipPath id="mf-belt-clip"><rect x={x0 + 8} y={y0 - 24} width={len - 16} height={30} /></clipPath>
      <g clipPath="url(#mf-belt-clip)">
        <g className={'v-slide' + (anyRun ? '' : ' v-paused')} style={{ '--v-dur': dur, '--v-step': `${pitch}px` }}>
          {Array.from({ length: Math.ceil(len / pitch) + 1 }, (_, i) => (
            <g key={i} transform={`translate(${x0 - pitch + i * pitch} ${y0 - 12})`}>
              <rect x={0} y={6} width={26} height={6} rx={1} fill="#6b5a3a" />
              <rect x={3} y={-2} width={20} height={9} rx={2} fill="#dfe4e8" stroke="#7d868f" strokeWidth={0.7} />
              <circle cx={13} cy={2.5} r={2} fill="#9aa3ab" />
            </g>
          ))}
        </g>
      </g>
      {cells.map((c, i) => <AsmCell key={c.id} d={c} x={x0 + 20 + i * 256} y={y0 - 70} live={live} hmi={hmi} />)}
      <text x={x0 + len} y={y0 + 54} fontSize={7.5} fill="#cfd5da" textAnchor="end" fontFamily={MONO}>line rate {fix(rate, 2)} parts/min</text>
    </g>
  );
}

function AsmCell({ d, x, y, live, hmi }) {
  const run = live && bool(d, 'Running');
  const st = String(val(d, 'State') ?? '—');
  const blocked = bool(d, 'Blocked');
  const pass = bool(d, 'Vision/Pass');
  const sp = d.m.MachSpeed;
  const ct = Math.max(1, num(d, 'StationCycleTime') || 5);
  const w = 184, h = 86;
  const stc = /exec|run/i.test(st) && run ? '#1f5f2f' : /held|block|starv|susp/i.test(st) || blocked ? '#6b5a16' : /abort|stop|fault/i.test(st) ? '#6b1d1a' : '#3a3f45';
  return (
    <g>
      <title>{`${d.id}: ${st}, ${fix(num(d, 'CurMachSpeed'), 2)} parts/min, torque ${fix(num(d, 'Screw/Torque'), 2)} Nm`}</title>
      <rect x={x + 4} y={y + h + 2} width={w} height={6} fill="#000" opacity=".3" />
      {/* aluminium profile frame with polycarbonate guarding */}
      <rect x={x} y={y} width={w} height={h} fill="url(#rl-glass)" opacity=".16" />
      {[x, x + w - 6].map(px => <rect key={px} x={px} y={y} width={6} height={h + 8} fill="url(#rl-alu)" />)}
      <rect x={x} y={y} width={w} height={8} fill="url(#rl-alu)" />
      <rect x={x + 6} y={y + 8} width={w - 12} height={2} fill="#000" opacity=".25" />
      {/* nutrunner on a slide */}
      <rect x={x + 40} y={y + 10} width={6} height={30} fill="url(#rl-steel-v)" />
      <rect x={x + 30} y={y + 30} width={26} height={16} rx={3} fill="url(#mf-dark)" />
      <rect x={x + 38} y={y + 46} width={10} height={8} fill="url(#rl-steel-v)" />
      <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': '.35s' }}>
        <rect x={x + 41} y={y + 54} width={4} height={6} fill="#c9ced3" />
      </g>
      <text x={x + 43} y={y + 27} fontSize={5.5} fill="#e6e9ec" textAnchor="middle" fontFamily={MONO}>{fix(num(d, 'Screw/Torque'), 2)}Nm</text>
      {/* vision camera with ring light */}
      <rect x={x + 128} y={y + 10} width={5} height={14} fill="#55595e" />
      <rect x={x + 120} y={y + 22} width={22} height={14} rx={2} fill="url(#mf-dark)" />
      <ellipse cx={x + 131} cy={y + 38} rx={9} ry={3} fill="#cfd8dc" />
      {run && <ellipse cx={x + 131} cy={y + 52} rx={16} ry={9} fill="#e8f6ff" className="mf-flash" style={{ '--v-dur': `${ct}s` }} />}
      <Led x={x + 150} y={y + 28} r={3} color={pass ? 'green' : 'red'} mode={live ? (pass ? 'on' : 'blink') : 'off'} title={pass ? 'Vision pass' : 'Vision fail'} />
      {/* station HMI on the post */}
      <rect x={x + w - 2} y={y + 18} width={60} height={50} rx={3} fill="#2a2d31" filter="url(#rl-soft)" />
      <rect x={x + w + 2} y={y + 22} width={52} height={42} fill="#0d1013" />
      <rect x={x + w + 2} y={y + 22} width={52} height={10} fill={stc} />
      <text x={x + w + 28} y={y + 29.5} fontSize={6} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{d.id} {st.toUpperCase().slice(0, 9)}</text>
      <text x={x + w + 5} y={y + 41} fontSize={6} fill="#cfd8dc" fontFamily={MONO}>OK {val(d, 'ProdProcessedCount') ?? '—'}</text>
      <text x={x + w + 5} y={y + 50} fontSize={6} fill="#ff8a80" fontFamily={MONO}>NG {val(d, 'ProdDefectiveCount') ?? '—'}</text>
      <text x={x + w + 5} y={y + 59} fontSize={6} fill="#9fe3b0" fontFamily={MONO}>CT {fix(ct, 2)}s</text>
      {blocked && <text x={x + 100} y={y + 6} fontSize={7} fill={COLORS.amber} textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>BLOCKED</text>}
      {sp && (
        <Btn onPress={() => hmi.setpoint(sp.id)} label={`Set ${d.id} machine speed`}>
          <rect x={x + 60} y={y - 16} width={88} height={14} rx={3} fill="#1b252b" stroke="#3a4a55" />
          <text x={x + 64} y={y - 6} fontSize={6.5} fill="#cfd8dc" fontFamily={SANS}>SPEED SP</text>
          <text x={x + 144} y={y - 6} fontSize={7} fill="#80d8ff" textAnchor="end" fontFamily={MONO}>{fix(sp.value, 0)}/min ✎</text>
        </Btn>
      )}
    </g>
  );
}

/* the AGV lane: a marked floor strip; each AGV at its live position and heading */
function AgvLane({ agvs, live, hmi }) {
  const x0 = 26, y0 = 516, w = 532, h = 128;
  const pts = agvs.map(a => [num(a, 'Position/X'), num(a, 'Position/Y')]);
  const maxX = Math.max(60, ...pts.map(p => p[0] + 2)), minY = Math.min(-2, ...pts.map(p => p[1] - 2)), maxY = Math.max(12, ...pts.map(p => p[1] + 2));
  const sx = (w - 40) / maxX, sy = (h - 30) / (maxY - minY);
  const px = X => x0 + 20 + X * sx, py = Y => y0 + 15 + (maxY - Y) * sy;
  return (
    <g>
      <rect x={x0} y={y0} width={w} height={h} rx={4} fill="#3e464f" opacity=".55" />
      <rect x={x0} y={y0} width={w} height={4} fill="url(#mf-hatch)" opacity=".8" />
      <rect x={x0} y={y0 + h - 4} width={w} height={4} fill="url(#mf-hatch)" opacity=".8" />
      {/* guide path and charging dock */}
      <path d={`M${px(0)} ${py(0)} H${px(maxX - 2)} M${px(0)} ${py(maxY - 3)} H${px(maxX - 2)}`} stroke="#e7d35a" strokeWidth={2} strokeDasharray="10 6" opacity=".55" />
      <rect x={x0 + 2} y={y0 + h / 2 - 16} width={14} height={32} rx={2} fill="url(#mf-dark)" />
      <path d={`M${x0 + 10} ${y0 + h / 2 - 8} l-4 8 h4 l-3 8 l7 -10 h-4 l3 -6 z`} fill={COLORS.yellow} />
      {[10, 20, 30, 40, 50].filter(m => m < maxX).map(m => <text key={m} x={px(m)} y={y0 + h - 7} fontSize={6} fill="#aab3bb" textAnchor="middle" fontFamily={MONO}>{m} m</text>)}
      {agvs.map((a, i) => <Agv key={a.id} d={a} x={px(pts[i][0])} y={py(pts[i][1])} live={live} hmi={hmi} />)}
    </g>
  );
}

function Agv({ d, x, y, live, hmi }) {
  const theta = num(d, 'Position/Theta');
  const bat = num(d, 'Battery/Charge'), charging = bool(d, 'Battery/Charging');
  const paused = bool(d, 'Paused'), driving = live && bool(d, 'Driving');
  const err = num(d, 'Error/Code');
  const ring = err ? COLORS.red : paused ? COLORS.amber : charging ? COLORS.blue : driving ? COLORS.green : '#c9ced3';
  const pt = d.m.Paused;
  const deg = (-theta * 180) / Math.PI;
  return (
    <g>
      <title>{`${d.id}: ${driving ? 'driving' : 'stopped'} ${fix(num(d, 'Velocity'), 2)} m/s, order ${val(d, 'OrderId') || '—'}, node ${val(d, 'LastNodeId') || '—'}, battery ${fix(bat, 0)} %`}</title>
      <g className="mf-agv" style={{ transform: `translate(${x}px, ${y}px)` }}>
        <g style={{ transform: `rotate(${deg}deg)`, transition: 'transform 1s linear' }}>
          <rect x={-20} y={-13} width={44} height={26} rx={5} fill="#000" opacity=".35" transform="translate(2 3)" />
          {[[-14, -15], [8, -15], [-14, 11], [8, 11]].map(([wx, wy]) => <rect key={`${wx}${wy}`} x={wx} y={wy} width={10} height={4} rx={1.5} fill="#1b1d20" />)}
          <rect x={-20} y={-12} width={42} height={24} rx={5} fill="url(#mf-orange)" filter="url(#rl-plastic)" />
          <rect x={-16} y={-8} width={30} height={16} rx={2} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
          <rect x={-20} y={-12} width={42} height={24} rx={5} fill="none" stroke={ring} strokeWidth={1.6} opacity={live ? 1 : 0.4} className={err ? 'v-blink' : undefined} />
          <circle cx={18} cy={0} r={4} fill="#1b1d20" />
          <circle cx={18} cy={0} r={2} fill="#3b9bff" opacity=".7" />
          {driving && <path d="M23 -8 L40 -15 A20 20 0 0 1 40 15 L23 8 z" fill={COLORS.green} opacity=".12" />}
        </g>
        <text x={0} y={-18} fontSize={7} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{d.id}</text>
        <rect x={-14} y={17} width={28} height={6} rx={1.5} fill="#111" stroke="#555" strokeWidth={0.6} />
        <rect x={-13} y={18} width={26 * Math.max(0, Math.min(1, bat / 100))} height={4} rx={1} fill={bat < 25 ? COLORS.red : bat < 50 ? COLORS.amber : COLORS.green} />
        {charging && <path d="M17 16 l-3 4 h3 l-2 4 l5 -5 h-3 l2 -3 z" fill={COLORS.yellow} className="v-blink" />}
        {pt?.writable && (
          <Btn onPress={() => hmi.write(pt.id, !paused, `${d.id} paused`)} label={paused ? `Resume ${d.id}` : `Pause ${d.id}`}>
            <rect x={-18} y={27} width={36} height={12} rx={3} fill={paused ? '#6b5a16' : '#1b252b'} stroke="#3a4a55" />
            <text x={0} y={35.5} fontSize={6.5} fill={paused ? '#ffe082' : '#80d8ff'} textAnchor="middle" fontWeight={700} fontFamily={SANS}>{paused ? 'RESUME' : 'PAUSE'}</text>
          </Btn>
        )}
      </g>
    </g>
  );
}

/* rotary screw compressor package with cooler fan, air receiver and pressure gauge */
function Compressor({ d, live, hmi }) {
  const x = 584, y = 70;
  const run = live && bool(d, 'Running'), loaded = run && bool(d, 'Loaded');
  const p = num(d, 'DischargePressure'), spT = d.m.Setpoint, sp = num(d, 'Setpoint');
  const ang = v => -225 + (Math.max(0, Math.min(10, v)) / 10) * 270;
  const gx = x + 248, gy = y + 52;
  const needle = ang(p) * Math.PI / 180, spA = ang(sp) * Math.PI / 180;
  return (
    <g>
      <title>{`${d.id}: ${run ? (loaded ? 'loaded' : 'unloaded') : 'stopped'}, ${fix(p, 2)} bar, ${fix(num(d, 'Power'), 1)} kW`}</title>
      {/* air receiver */}
      <ellipse cx={x + 330} cy={y + 168} rx={28} ry={6} fill="#000" opacity=".35" />
      <rect x={x + 304} y={y + 30} width={52} height={136} rx={24} fill="url(#mf-tank)" />
      <rect x={x + 326} y={y + 18} width={8} height={14} fill="url(#rl-steel-v)" />
      <text x={x + 330} y={y + 104} fontSize={6.5} fill="#33383d" textAnchor="middle" fontFamily={SANS} transform={`rotate(-90 ${x + 330} ${y + 104})`}>AIR RECEIVER</text>
      <path d={`M${x + 160} ${y + 40} H${x + 190} V${y + 22} H${x + 330}`} stroke="url(#rl-steel)" strokeWidth={6} fill="none" />
      {/* package enclosure */}
      <ellipse cx={x + 82} cy={y + 168} rx={88} ry={7} fill="#000" opacity=".35" />
      <g filter="url(#rl-shadow)"><rect x={x} y={y + 30} width={164} height={136} rx={4} fill="url(#mf-body)" filter="url(#rl-plastic)" /></g>
      <rect x={x} y={y + 150} width={164} height={16} rx={2} fill="url(#mf-teal)" />
      <Vents x={x + 12} y={y + 92} w={60} n={11} gap={5} color="#8a939b" />
      <Vents x={x + 92} y={y + 92} w={60} n={11} gap={5} color="#8a939b" />
      {/* cooler fan on top */}
      <rect x={x + 30} y={y + 22} width={104} height={10} rx={2} fill="url(#mf-dark)" />
      <ellipse cx={x + 82} cy={y + 26} rx={40} ry={6} fill="#15171a" />
      <g transform={`translate(${x + 82} ${y + 26}) scale(1 .16)`}>
        <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': loaded ? '.25s' : '.6s' }}>
          {[0, 72, 144, 216, 288].map(a => <path key={a} d="M0 0 L36 -8 L36 8 z" fill="#5d646b" transform={`rotate(${a})`} />)}
          <circle r={6} fill="#9aa3ab" />
        </g>
      </g>
      {/* controller panel */}
      <rect x={x + 12} y={y + 40} width={70} height={42} rx={3} fill="#2a2d31" />
      <rect x={x + 16} y={y + 44} width={62} height={20} fill="url(#mf-lcd)" />
      <text x={x + 19} y={y + 52} fontSize={6} fill="#1d2a14" fontFamily={MONO}>{fix(p, 2)} bar</text>
      <text x={x + 19} y={y + 61} fontSize={6} fill="#1d2a14" fontFamily={MONO}>{fix(num(d, 'DischargeTemperature'), 0)}°C {fix(num(d, 'Power'), 0)}kW</text>
      <Led x={x + 22} y={y + 73} r={2.6} color="green" mode={run ? 'on' : 'off'} title="Running" />
      <Led x={x + 40} y={y + 73} r={2.6} color="amber" mode={loaded ? 'on' : 'off'} title="Loaded" />
      <text x={x + 26} y={y + 75} fontSize={5} fill="#cfd8dc" fontFamily={SANS}>RUN</text>
      <text x={x + 44} y={y + 75} fontSize={5} fill="#cfd8dc" fontFamily={SANS}>LOAD</text>
      <text x={x + 100} y={y + 52} fontSize={10} fill="#33383d" fontWeight={700} fontFamily={SANS}>{d.id}</text>
      <text x={x + 100} y={y + 64} fontSize={6.5} fill="#4a5259" fontFamily={MONO}>{fix(num(d, 'FlowRate'), 1)} m³/min</text>
      <text x={x + 100} y={y + 74} fontSize={6.5} fill="#4a5259" fontFamily={MONO}>{fix(num(d, 'MotorCurrent'), 0)} A</text>
      <text x={x + 100} y={y + 84} fontSize={6} fill="#6a7279" fontFamily={MONO}>{val(d, 'RunHours') ?? '—'} h run</text>
      {/* pressure gauge: tap to change the setpoint */}
      <Btn onPress={() => spT?.writable && hmi.setpoint(spT.id)} label={`Pressure setpoint ${fix(sp, 1)} bar: tap to change`}>
        <circle cx={gx} cy={gy + 1.5} r={30} fill="#000" opacity=".3" />
        <circle cx={gx} cy={gy} r={30} fill="url(#rl-steel)" stroke="#5d636a" />
        <circle cx={gx} cy={gy} r={25} fill="url(#mf-gauge)" />
        {Array.from({ length: 11 }, (_, i) => {
          const a = ang(i) * Math.PI / 180;
          return (
            <g key={i}>
              <line x1={gx + Math.cos(a) * 19} y1={gy + Math.sin(a) * 19} x2={gx + Math.cos(a) * 23} y2={gy + Math.sin(a) * 23} stroke="#222" strokeWidth={1} />
              {i % 2 === 0 && <text x={gx + Math.cos(a) * 14} y={gy + Math.sin(a) * 14 + 2} fontSize={5} fill="#333" textAnchor="middle" fontFamily={SANS}>{i}</text>}
            </g>
          );
        })}
        <line x1={gx} y1={gy} x2={gx + Math.cos(spA) * 24} y2={gy + Math.sin(spA) * 24} stroke={COLORS.red} strokeWidth={1.4} opacity=".75" />
        <line x1={gx} y1={gy} x2={gx + Math.cos(needle) * 21} y2={gy + Math.sin(needle) * 21} stroke="#111" strokeWidth={1.8} strokeLinecap="round" style={{ transition: 'all 1s' }} />
        <circle cx={gx} cy={gy} r={3} fill="#333" />
        <text x={gx} y={gy + 13} fontSize={5} fill="#555" textAnchor="middle" fontFamily={SANS}>bar</text>
        <rect x={gx - 30} y={gy + 34} width={60} height={13} rx={3} fill="#1b252b" stroke="#3a4a55" />
        <text x={gx} y={gy + 43} fontSize={6.5} fill="#80d8ff" textAnchor="middle" fontFamily={MONO}>SP {fix(sp, 1)} ✎</text>
      </Btn>
    </g>
  );
}

/* a DIN-mount 3-phase energy meter on a small wall enclosure */
function EnergyMeter({ d, live }) {
  const x = 584, y = 252;
  const ph = [1, 2, 3].map(i => [num(d, `Voltage/L${i}N`), num(d, `Current/L${i}`)]);
  const maxA = Math.max(1, ...ph.map(p => p[1])) * 1.25;
  return (
    <g>
      <title>{`${d.id}: ${fix(num(d, 'Power/ActiveTotal'), 1)} kW, PF ${fix(num(d, 'PowerFactor/Total'), 3)}`}</title>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={392} height={58} rx={4} fill="url(#mf-cab)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 8} y={y + 8} width={120} height={42} rx={3} fill="#2a2d31" />
      <rect x={x + 12} y={y + 12} width={112} height={34} fill={live ? 'url(#mf-lcd)' : '#2f3a2a'} />
      {live && (
        <g fontFamily={MONO} fill="#1d2a14">
          <text x={x + 16} y={y + 24} fontSize={10} fontWeight={700}>{fix(num(d, 'Power/ActiveTotal'), 1)} kW</text>
          <text x={x + 16} y={y + 34} fontSize={6}>PF {fix(num(d, 'PowerFactor/Total'), 3)}  {fix(num(d, 'Frequency'), 2)} Hz</text>
          <text x={x + 16} y={y + 42} fontSize={6}>{val(d, 'Energy/ActiveImport') ?? '—'} kWh</text>
        </g>
      )}
      {ph.map(([v, a], i) => (
        <g key={i} fontFamily={MONO}>
          <text x={x + 140} y={y + 18 + i * 13} fontSize={6.5} fill="#33383d">L{i + 1} {fix(v, 1)} V</text>
          <rect x={x + 196} y={y + 12 + i * 13} width={130} height={7} rx={1.5} fill="#1b1d20" />
          <rect x={x + 197} y={y + 13 + i * 13} width={128 * (a / maxA)} height={5} rx={1} fill={['#8d6e63', '#212121', '#9e9e9e'][i]} stroke="#ffffff" strokeOpacity=".3" strokeWidth={0.5} style={{ transition: 'width 1s' }} />
          <text x={x + 384} y={y + 18 + i * 13} fontSize={6.5} fill="#33383d" textAnchor="end">{fix(a, 0)} A</text>
        </g>
      ))}
      <text x={x + 140} y={y + 54} fontSize={6.5} fill="#4a5259" fontWeight={700} fontFamily={SANS}>{d.id} · incomer</text>
    </g>
  );
}

/* the edge gateway enclosure: a module per Sparkplug edge node, a switch, the uplink to the broker */
function Gateways({ s, gw, settings }) {
  const x = 584, y = 322, w = 392, h = 322;
  const up = s.powered && s.linkUp;
  const pub = up && s.running;
  const total = gw.nodes.reduce((a, n) => a + n.rate, 0);
  const n = Math.max(1, gw.nodes.length);
  const mw = Math.min(86, (w - 40) / n - 8);
  const group = gw.nodes[0]?.group || settings.groupId || s.device.name;
  const topic = gw.nodes.map(g => `spBv1.0/${group}/DDATA/${g.name}/${g.devs[0] || ''}`).join('   ') + `   ${settings.unsPrefix || ''}/…`;
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={6} fill="url(#mf-cab)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 10} y={y + 26} width={w - 20} height={h - 36} rx={3} fill="#c7ccd1" filter="url(#rl-zinc)" />
      {[[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + h - 8], [x + w - 8, y + h - 8]].map(([a, b]) => <Screw key={`${a}${b}`} x={a} y={b} r={3} />)}
      <text x={x + 18} y={y + 19} fontSize={9} fill="#2a2e33" fontWeight={700} fontFamily={SANS}>EDGE GATEWAYS · MQTT</text>
      <text x={x + w - 18} y={y + 19} fontSize={7} fill="#4a5259" textAnchor="end" fontFamily={MONO}>{gw.broker}</text>
      <DinRail x={x + 18} y={y + 76} w={w - 36} />
      {gw.nodes.map((g, i) => {
        const mx = x + 22 + i * (mw + 8), my = y + 36;
        const act = pub && g.rate > 0;
        return (
          <g key={g.name}>
            <title>{`${g.name}: ${g.devs.join(', ')} · bdSeq ${g.bdSeq} · ${g.uns} UNS, ${g.vda} VDA 5050 sessions · ${fix(g.rate, 1)} msg/s`}</title>
            <rect x={mx} y={my} width={mw} height={110} rx={3} fill="#3b4046" filter="url(#rl-plastic)" />
            <rect x={mx} y={my} width={mw} height={110} rx={3} fill="none" stroke="#000" strokeOpacity=".4" />
            <rect x={mx + 4} y={my + 4} width={mw - 8} height={14} rx={1} fill="#e6e9ec" />
            <text x={mx + mw / 2} y={my + 13.5} fontSize={6.5} fill="#1b1d20" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{g.name}</text>
            {[['PWR', 'green', s.powered ? 'on' : 'off'], ['MQTT', 'green', up ? 'on' : 'blink'], ['PUB', 'yellow', act ? 'flicker' : 'off'], ['ERR', 'red', g.errors && up ? 'on' : 'off']].map(([l, c, m], j) => (
              <g key={l}>
                <Led x={mx + 9} y={my + 28 + j * 11} r={2.6} color={c} mode={m} />
                <text x={mx + 15} y={my + 30.2 + j * 11} fontSize={5.5} fill="#d6dade" fontFamily={SANS}>{l}</text>
              </g>
            ))}
            <text x={mx + mw - 4} y={my + 30} fontSize={5.5} fill="#9aa4ad" textAnchor="end" fontFamily={MONO}>SpB</text>
            <text x={mx + mw - 4} y={my + 41} fontSize={5.5} fill="#9aa4ad" textAnchor="end" fontFamily={MONO}>UNS {g.uns}</text>
            {g.vda > 0 && <text x={mx + mw - 4} y={my + 52} fontSize={5.5} fill="#9aa4ad" textAnchor="end" fontFamily={MONO}>VDA {g.vda}</text>}
            <text x={mx + 5} y={my + 82} fontSize={5.5} fill="#cfd8dc" fontFamily={MONO}>{fix(g.rate, 1)} msg/s</text>
            <text x={mx + 5} y={my + 90} fontSize={5} fill="#8f99a2" fontFamily={MONO}>{g.devs.join(' ').slice(0, Math.floor(mw / 3))}</text>
            <Rj45 x={mx + mw / 2 - 9} y={my + 92} w={18} h={14} link={up} act={act} />
            <PatchCable x={mx + mw / 2} y={my + 108} toX={x + 40 + i * 30} toY={y + 214} color={['#f2c200', '#2b7bd6', '#2e9d5a', '#d6452b', '#8e44ad'][i % 5]} />
          </g>
        );
      })}
      {/* switch and uplink */}
      <rect x={x + 22} y={y + 210} width={w - 44} height={40} rx={3} fill="#2c3035" filter="url(#rl-plastic)" />
      <text x={x + 30} y={y + 222} fontSize={6.5} fill="#e6e9ec" fontWeight={700} fontFamily={SANS}>INDUSTRIAL SWITCH</text>
      {Array.from({ length: 8 }, (_, i) => <Rj45 key={i} x={x + 30 + i * 30} y={y + 228} w={18} h={14} link={up && i <= gw.nodes.length} act={pub && i <= gw.nodes.length && total > 0} />)}
      <text x={x + w - 30} y={y + 222} fontSize={6} fill="#9aa4ad" textAnchor="end" fontFamily={SANS}>UPLINK → BROKER</text>
      <Led x={x + w - 36} y={y + 236} r={3} color="green" mode={up ? (pub ? 'flicker' : 'on') : 'off'} title="Broker uplink" />
      {/* topic monitor */}
      <rect x={x + 22} y={y + 260} width={w - 44} height={50} rx={3} fill="#0d1013" />
      <Display x={x + 26} y={y + 264} w={w - 52} h={16} text={pub ? topic : 'NO SESSIONS'} chars={62} color="#5fd38a" bg="#0b0d0f" fontSize={8} />
      <text x={x + 28} y={y + 293} fontSize={7} fill="#cfd8dc" fontFamily={MONO}>{gw.nodes.length} edge nodes · {gw.nodes.reduce((a, g) => a + g.uns, 0)} UNS · {gw.nodes.reduce((a, g) => a + g.vda, 0)} VDA</text>
      <text x={x + 28} y={y + 304} fontSize={7} fill="#cfd8dc" fontFamily={MONO}>{fix(total, 1)} msg/s · every {fix((settings.publishIntervalMs || 10000) / 1000, 0)} s · {settings.publishMode || 'all'}</text>
      <text x={x + w - 28} y={y + 304} fontSize={7} fill={up ? '#7be495' : COLORS.red} textAnchor="end" fontFamily={MONO}>{up ? 'ONLINE' : 'OFFLINE'}</text>
    </g>
  );
}
