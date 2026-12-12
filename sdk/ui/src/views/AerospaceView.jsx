/*
 * AerospaceView.jsx — the opcua-aerospace simulator: an aerostructures plant floor drawn from its tags.
 * Cleanroom with an AFP gantry (LAY01) and a laser-projected hand layup table (LAY02), two autoclaves with
 * pressure gauges and cure phases, two 5-axis trim / drill routers, an ultrasonic NDT squirter, a bridge
 * CMM, two assembly jigs, the work-order / traceability board, utilities, and the OPC UA server rack.
 * Original line art; every motion and light comes from live tags.
 *
 * Interactive (through useHmi only), where the server exposes writable variables:
 *   CNC01 / CNC02   FEED -10 / 100% / +10 write FeedOverride; tap the fixture offset to set it
 *   material        tap the prepreg lot to enter a new lot; tap the out-time to set it
 *   station         PRODUCTION / MAINTENANCE hold the plant state, RESET acknowledges and clears alarms,
 *                   the E-stop raises / clears COMPOSITES_ESTOP
 */
import React from 'react';
import { ViewStyles, RealDefs, Led, LedRow, StackLight, Rj45, Screw, Vents, Readout, Display, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { Btn } from './panel.jsx';

const W = 1000, H = 660;
const MONO = '"Roboto Mono", ui-monospace, monospace';
const SANS = 'Roboto, sans-serif';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : 0));
/* unit state codes: 0 Stopped, 1 Idle, 2 Running, 3 Blocked, 4 Held, 5 Down */
const STATE_COLOR = ['#6b7178', COLORS.blue, COLORS.green, COLORS.amber, COLORS.amber, COLORS.red];
const STATE_NAME = ['STOPPED', 'IDLE', 'RUNNING', 'BLOCKED', 'HELD', 'DOWN'];
const AC_PHASES = ['Idle', 'Load', 'Leak', 'Rebag', 'Press', 'Ramp1', 'Hold', 'Ramp2', 'Dwell', 'Cool', 'Vent', 'Unload'];

function AeStyles() {
  return (
    <style>{`
      .ae-shuttle { animation: ae-shuttle var(--v-dur, 3s) ease-in-out infinite alternate; }
      .ae-shuttle-y { animation: ae-shuttle-y var(--v-dur, 2s) ease-in-out infinite alternate; }
      .ae-jet { animation: v-belt var(--v-dur, .4s) linear infinite; }
      @keyframes ae-shuttle { from { transform: translateX(0) } to { transform: translateX(var(--ae-d, 60px)) } }
      @keyframes ae-shuttle-y { from { transform: translateY(0) } to { transform: translateY(var(--ae-d, 20px)) } }
      .v-btn:focus { outline: none } .v-btn:active { transform: translateY(1px) }
      .ae-hit:hover > .ae-hl { opacity: .16 }
      @media (prefers-reduced-motion: reduce) { .ae-shuttle, .ae-shuttle-y, .ae-jet { animation: none } }
    `}</style>
  );
}

const anim = (cls, on) => cls + (on ? '' : ' v-paused');

/* a unit header: name plate with a status lamp and the state text */
function UnitHead({ x, y, w, name, code, text, s }) {
  const c = STATE_COLOR[code] ?? '#6b7178';
  return (
    <g>
      <rect x={x} y={y} width={w} height={14} rx={2} fill="#101315" stroke="#3a3f45" />
      <Led x={x + 8} y={y + 7} r={3} color={code === 5 ? 'red' : code === 2 ? 'green' : code === 1 ? 'blue' : code === 0 ? 'white' : 'amber'} mode={s.powered && code !== 0 ? (code === 5 ? 'blink' : 'on') : 'off'} title={STATE_NAME[code] || ''} />
      <text x={x + 15} y={y + 10} fontSize={7.5} fill="#e8eaed" fontWeight={700} fontFamily={SANS}>{name}</text>
      <text x={x + w - 4} y={y + 10} fontSize={6} fill={c} textAnchor="end" fontFamily={SANS}>{String(text || STATE_NAME[code] || '').slice(0, Math.floor((w - 50) / 3.2))}</text>
    </g>
  );
}

function Bar({ x, y, w, h = 4, v, color = COLORS.green, bg = '#111' }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={bg} />
      <rect x={x} y={y} width={w * clamp(v)} height={h} rx={h / 2} fill={color} />
    </g>
  );
}

export default function AerospaceView({ s, hmi, state }) {
  const plant = s.powered && s.running && !s.active.some(a => a.id === 'COMPOSITES_ESTOP');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label="Aerostructures plant floor and OPC UA server, live" style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <AeStyles />
      <defs>
        <linearGradient id="ae-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2a2d31" /><stop offset="1" stopColor="#1b1d20" /></linearGradient>
        <linearGradient id="ae-shell" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7d848b" /><stop offset=".22" stopColor="#e1e4e7" /><stop offset=".45" stopColor="#aeb4ba" /><stop offset=".8" stopColor="#80878e" /><stop offset="1" stopColor="#555b61" /></linearGradient>
        <radialGradient id="ae-door" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#e6e9ec" /><stop offset=".6" stopColor="#9da3aa" /><stop offset="1" stopColor="#61676d" /></radialGradient>
        <linearGradient id="ae-paint" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5d7fa3" /><stop offset=".5" stopColor="#3f5f82" /><stop offset="1" stopColor="#2c4560" /></linearGradient>
        <linearGradient id="ae-yellow" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffd84a" /><stop offset="1" stopColor="#c99a00" /></linearGradient>
        <linearGradient id="ae-granite" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4a4d52" /><stop offset="1" stopColor="#25272a" /></linearGradient>
        <linearGradient id="ae-cfrp" x1="0" x2="1"><stop offset="0" stopColor="#1d2024" /><stop offset=".5" stopColor="#3b4047" /><stop offset="1" stopColor="#1a1c1f" /></linearGradient>
        <pattern id="ae-weave" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#23272c" /><path d="M0 0h3v3H0zM3 3h3v3H3z" fill="#2f343a" /></pattern>
        <linearGradient id="ae-glasswall" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#c9e6f5" stopOpacity=".14" /><stop offset=".5" stopColor="#fff" stopOpacity=".05" /><stop offset="1" stopColor="#9fd0ee" stopOpacity=".12" /></linearGradient>
        <linearGradient id="ae-rack" x1="0" x2="1"><stop offset="0" stopColor="#1b1d20" /><stop offset=".5" stopColor="#2a2d31" /><stop offset="1" stopColor="#16181a" /></linearGradient>
        <linearGradient id="ae-bezel" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3d4148" /><stop offset="1" stopColor="#24272b" /></linearGradient>
      </defs>

      <rect x={8} y={8} width={744} height={644} rx={6} fill="url(#ae-floor)" stroke="#33373c" />
      <rect x={8} y={8} width={744} height={644} rx={6} fill="url(#rl-vignette)" />
      {/* floor zone markings */}
      {[268, 458].map(y => <line key={y} x1={14} y1={y} x2={746} y2={y} stroke="#ffd60a" strokeOpacity=".35" strokeDasharray="10 6" strokeWidth={2} />)}
      <text x={20} y={24} fontSize={10} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>{s.device.description || 'Aerostructures plant'} · {s.tag('SITE_PlantState') || s.state}</text>
      <text x={744} y={24} fontSize={8.5} fill="#9aa0a6" textAnchor="end" fontFamily={SANS}>{state.settings?.enterprise || ''} / {state.settings?.site || ''}</text>

      <Cleanroom s={s} hmi={hmi} plant={plant} />
      <Autoclave s={s} n={1} y={36} plant={plant} />
      <Autoclave s={s} n={2} y={150} plant={plant} />
      <Router s={s} hmi={hmi} n={1} x={16} plant={plant} />
      <Router s={s} hmi={hmi} n={2} x={206} plant={plant} />
      <Ndt s={s} x={396} plant={plant} />
      <Cmm s={s} x={574} plant={plant} />
      <Jig s={s} n={1} x={16} plant={plant} />
      <Jig s={s} n={2} x={196} plant={plant} />
      <TraceBoard s={s} x={376} />

      {!s.powered && <rect x={8} y={8} width={744} height={644} rx={6} fill="#000" opacity={0.45} />}
      <ServerRack s={s} settings={state.settings || {}} />
      <Station s={s} hmi={hmi} />
    </svg>
  );
}

/* the cleanroom: AFP gantry and the laser-projected layup table, with the prepreg material status */
function Cleanroom({ s, hmi, plant }) {
  const x = 16, y = 36, w = 290, h = 226;
  const l1 = s.num('LAY1_State'), l2 = s.num('LAY2_State');
  const r1 = plant && l1 === 2, r2 = plant && l2 === 2;
  const jam = s.active.some(a => a.id === 'LAY1_TOW_JAM');
  const projFault = s.active.some(a => a.id === 'LAY2_PROJECTOR_FAULT');
  const p1 = clamp(s.num('LAY1_PlyCount') / Math.max(1, s.num('LAY1_PlyTotal')));
  const p2 = clamp(s.num('LAY2_PlyCount') / Math.max(1, s.num('LAY2_PlyTotal')));
  const tows = Math.round(clamp(s.num('LAY1_TowsActive'), 0, 16));
  const lifeLeft = s.num('PREPREG_OutLifeRemainingH'), lifeLim = s.num('PREPREG_OutLifeLimitH') || 720;
  const editLot = async () => {
    const v = await hmi.ask({ title: 'Prepreg material lot', label: 'New lot', value: String(s.tag('PREPREG_MaterialLot') || ''), submitLabel: 'Write', mono: true });
    if (v && v.trim()) { hmi.write('PREPREG_MaterialLot', v.trim(), 'Material lot'); }
  };
  return (
    <g>
      {/* glass-walled room */}
      <rect x={x} y={y} width={w} height={h} rx={4} fill="#262b30" stroke="#5d6670" strokeWidth={2} />
      <rect x={x} y={y} width={w} height={h} rx={4} fill="url(#ae-glasswall)" />
      {Array.from({ length: 6 }, (_, i) => <rect key={i} x={x + 8 + i * 48} y={y + 2} width={40} height={6} rx={1} fill="#e8eef2" opacity=".55" />)}
      <text x={x + 6} y={y + 18} fontSize={7} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>CLEANROOM</text>
      <text x={x + w - 6} y={y + 18} fontSize={6.2} fill="#9aa0a6" textAnchor="end" fontFamily={MONO}>{fix(s.num('CR_Temp'), 1)}°C {fix(s.num('CR_RH'), 0)}%RH {fix(s.num('CR_Particles05') / 1000, 0)}k/m³ +{fix(s.num('CR_DiffPressure'), 1)}Pa</text>

      {/* LAY01 automated fibre placement gantry */}
      <UnitHead x={x + 6} y={y + 24} w={136} name="LAY01 AFP" code={l1} text={s.tag('LAY1_PhaseText')} s={s} />
      <g filter="url(#rl-shadow)">
        <rect x={x + 10} y={y + 150} width={128} height={12} rx={2} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
        <rect x={x + 10} y={y + 58} width={10} height={104} fill="url(#ae-yellow)" />
        <rect x={x + 128} y={y + 58} width={10} height={104} fill="url(#ae-yellow)" />
        <rect x={x + 6} y={y + 54} width={136} height={12} rx={2} fill="url(#ae-yellow)" />
      </g>
      {/* layup tool with plies building up */}
      <rect x={x + 24} y={y + 144 - 10 * p1} width={100} height={6 + 10 * p1} rx={1} fill="url(#ae-weave)" stroke="#111" />
      <rect x={x + 24} y={y + 144 - 10 * p1} width={100} height={1.5} fill="#fff" opacity=".15" />
      <g className={anim('ae-shuttle', r1 && !jam)} style={{ '--v-dur': '2.6s', '--ae-d': '70px' }}>
        <rect x={x + 26} y={y + 64} width={26} height={22} rx={3} fill="url(#rl-alu)" stroke="#555" />
        <rect x={x + 32} y={y + 86} width={14} height={26 + 10 * (1 - p1)} fill="#4b5157" />
        <path d={`M${x + 32} ${y + 112 + 10 * (1 - p1)} h14 l-3 8 h-8 z`} fill={jam ? COLORS.red : '#2a2d31'} className={jam ? 'v-blink' : undefined} />
        {r1 && Array.from({ length: Math.min(8, tows) }, (_, i) => <line key={i} x1={x + 34 + i * 1.4} y1={y + 70} x2={x + 34 + i * 1.4} y2={y + 112} stroke="#1a1a1a" strokeWidth={0.8} />)}
        <circle cx={x + 39} cy={y + 122 + 10 * (1 - p1)} r={4} fill={s.num('LAY1_HeadTemp') > 30 ? '#ff8a1f' : '#555'} opacity=".9" />
      </g>
      <text x={x + 74} y={y + 176} fontSize={6.5} fill="#cfd5da" textAnchor="middle" fontFamily={MONO}>ply {s.num('LAY1_PlyCount')}/{s.num('LAY1_PlyTotal')} · {fix(s.num('LAY1_LayupRate'), 1)} kg/h</text>
      <text x={x + 74} y={y + 185} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>{s.tag('LAY1_PartSerial') || '—'} · {fix(s.num('LAY1_CompactionForce'), 0)} N · {tows} tows</text>

      {/* LAY02 hand layup table with a laser projector */}
      <UnitHead x={x + 148} y={y + 24} w={136} name="LAY02 HAND" code={l2} text={s.tag('LAY2_PhaseText')} s={s} />
      <g filter="url(#rl-soft)">
        <rect x={x + 200} y={y + 42} width={32} height={14} rx={2} fill={projFault ? '#7a2a22' : '#2b2f33'} />
        <circle cx={x + 216} cy={y + 56} r={3} fill={projFault ? '#333' : COLORS.green} opacity={r2 && !projFault ? 1 : 0.3} />
      </g>
      {r2 && !projFault && (
        <g className="v-flicker" opacity=".75">
          <path d={`M${x + 216} ${y + 56} L${x + 162} ${y + 136} M${x + 216} ${y + 56} L${x + 270} ${y + 136} M${x + 216} ${y + 56} L${x + 196} ${y + 140}`} stroke={COLORS.green} strokeWidth={0.7} />
          <path d={`M${x + 164} ${y + 138} L${x + 268} ${y + 138}`} stroke={COLORS.green} strokeWidth={1.2} />
        </g>
      )}
      <g filter="url(#rl-shadow)">
        <rect x={x + 156} y={y + 144} width={120} height={10} rx={2} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
        {[x + 162, x + 266].map(lx => <rect key={lx} x={lx} y={y + 154} width={6} height={10} fill="url(#rl-steel-v)" />)}
      </g>
      <rect x={x + 166} y={y + 140 - 6 * p2} width={100} height={4 + 6 * p2} rx={1} fill="url(#ae-weave)" stroke="#111" />
      {s.num('LAY2_DebulkVacuum') > 1 && <path d={`M${x + 162} ${y + 144} Q ${x + 216} ${y + 126 - 6 * p2} ${x + 270} ${y + 144}`} fill="#e9f7ff" opacity=".22" stroke="#cfe" strokeWidth={0.6} />}
      <text x={x + 216} y={y + 176} fontSize={6.5} fill="#cfd5da" textAnchor="middle" fontFamily={MONO}>ply {s.num('LAY2_PlyCount')}/{s.num('LAY2_PlyTotal')} · {fix(s.num('LAY2_DebulkVacuum'), 1)} inHg</text>
      <text x={x + 216} y={y + 185} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>{s.tag('LAY2_PartSerial') || '—'} · {s.num('LAY2_PartsCompleted')} done</text>

      {/* prepreg material: lot and out-life (writable) */}
      <rect x={x + 6} y={y + 192} width={w - 12} height={30} rx={3} fill="#0f1113" stroke="#3a3f45" />
      <Btn onPress={editLot} label="Enter a new prepreg material lot">
        <g className="ae-hit">
          <text x={x + 12} y={y + 203} fontSize={6.5} fill="#9aa0a6" fontFamily={SANS}>Prepreg lot</text>
          <text x={x + 12} y={y + 215} fontSize={8} fill="#80d8ff" fontFamily={MONO}>{s.tag('PREPREG_MaterialLot') || '—'} ✎</text>
          <rect className="ae-hl" x={x + 8} y={y + 194} width={96} height={26} rx={2} fill="#fff" opacity={0} />
        </g>
      </Btn>
      <Btn onPress={() => hmi.setpoint('PREPREG_OutTimeH')} label="Set prepreg out-time">
        <g className="ae-hit">
          <text x={x + 112} y={y + 203} fontSize={6.5} fill="#9aa0a6" fontFamily={SANS}>Out time · {String(s.tag('PREPREG_MaterialType') || '').slice(0, 20)}</text>
          <text x={x + 112} y={y + 215} fontSize={8} fill="#80d8ff" fontFamily={MONO}>{fix(s.num('PREPREG_OutTimeH'), 1)} h ✎</text>
          <rect className="ae-hl" x={x + 108} y={y + 194} width={110} height={26} rx={2} fill="#fff" opacity={0} />
        </g>
      </Btn>
      <Bar x={x + 182} y={y + 210} w={90} h={5} v={lifeLeft / lifeLim} color={lifeLeft / lifeLim < 0.15 ? COLORS.red : lifeLeft / lifeLim < 0.3 ? COLORS.amber : COLORS.green} />
      <text x={x + 278} y={y + 216} fontSize={5.5} fill="#9aa0a6" textAnchor="end" fontFamily={MONO}>{fix(lifeLeft, 0)}h</text>
    </g>
  );
}

/* a horizontal autoclave with a cutaway, a dished door with its locking ring, a pressure gauge and phases */
function Autoclave({ s, n, y, plant }) {
  const p = `AC${n}_`;
  const code = s.num(p + 'State'), phase = s.num(p + 'Phase');
  const run = plant && code === 2;
  const temp = s.num(p + 'AirTemp'), press = s.num(p + 'Pressure');
  const heat = clamp((temp - 25) / 170);
  const heaterFault = s.active.some(a => a.id === `AC${n}_HEATER_FAULT`);
  const bagLeak = s.active.some(a => a.id === `AC${n}_BAG_LEAK` || a.id === `AC${n}_LEAK_CHECK_FAIL`);
  const dev = s.bool(p + 'CureDeviation') || s.bool(p + 'OutOfSpec');
  const parts = Math.round(clamp(s.num(p + 'PartCount'), 0, 6));
  const x = 316, w = 286, hh = 72;
  const cy = y + 18 + hh / 2;
  const glow = `rgb(${Math.round(40 + 215 * heat)}, ${Math.round(40 + 90 * heat)}, ${Math.round(40 - 10 * heat)})`;
  const gx = 636, gy = y + 44;
  const ang = -225 + 270 * clamp(press / 150);
  return (
    <g>
      <UnitHead x={x} y={y} w={w + 130} name={`AC0${n} AUTOCLAVE`} code={code} text={s.tag(p + 'StateText')} s={s} />
      {/* supports */}
      {[x + 50, x + 150, x + 250].map(lx => <path key={lx} d={`M${lx - 12} ${cy + hh / 2 + 8} l8 -12 h8 l8 12 z`} fill="#3a3d41" />)}
      <g filter="url(#rl-shadow)">
        <rect x={x + 16} y={y + 18} width={w - 16} height={hh} rx={hh / 2} fill="url(#ae-shell)" />
      </g>
      {[x + 70, x + 130, x + 190, x + 250].map(bx => <rect key={bx} x={bx} y={y + 18} width={5} height={hh} fill="#000" opacity=".12" />)}
      {/* cutaway into the vessel: heated air, the tool cart with bagged parts, the circulation fan */}
      <clipPath id={`ae-cut-${n}`}><rect x={x + 60} y={y + 30} width={170} height={hh - 24} rx={10} /></clipPath>
      <rect x={x + 58} y={y + 28} width={174} height={hh - 20} rx={11} fill="#2b2f33" />
      <g clipPath={`url(#ae-cut-${n})`}>
        <rect x={x + 60} y={y + 30} width={170} height={hh - 24} fill="#14171a" />
        <rect x={x + 60} y={y + 30} width={170} height={hh - 24} fill={glow} opacity={0.15 + 0.55 * heat} />
        {heat > 0.3 && Array.from({ length: 6 }, (_, i) => <path key={i} d={`M${x + 64 + i * 28} ${y + 38} q 6 6 0 12 q -6 6 0 12`} stroke="#ffb070" strokeOpacity={0.3 * heat} fill="none" className={anim('v-flicker', run)} />)}
        <rect x={x + 76} y={y + hh - 4} width={130} height={6} fill="#5d636a" />
        {Array.from({ length: parts }, (_, i) => (
          <g key={i}>
            <rect x={x + 80 + i * 32} y={y + hh - 14} width={28} height={10} rx={1} fill="url(#ae-weave)" />
            <path d={`M${x + 79 + i * 32} ${y + hh - 4} Q ${x + 94 + i * 32} ${y + hh - (bagLeak ? 14 : 18)} ${x + 109 + i * 32} ${y + hh - 4}`} fill="#d6c27a" opacity={bagLeak ? 0.25 : 0.45} />
          </g>
        ))}
        <circle cx={x + 214} cy={cy} r={13} fill="#2a2d31" />
        <g className={anim('v-spin', run)} style={{ '--v-dur': `${Math.max(0.15, 1.2 - press / 150)}s` }}>
          {[0, 72, 144, 216, 288].map(a => <path key={a} d={`M${x + 214} ${cy} l3 -11 h-6 z`} fill="#9aa0a6" transform={`rotate(${a} ${x + 214} ${cy})`} />)}
        </g>
      </g>
      <rect x={x + 58} y={y + 28} width={174} height={hh - 20} rx={11} fill="none" stroke="#1a1c1f" strokeWidth={2} />
      {/* door: dished head and bayonet locking ring */}
      <ellipse cx={x + 18} cy={cy} rx={20} ry={hh / 2 + 4} fill="url(#ae-door)" stroke="#4a4f55" strokeWidth={1.5} filter="url(#rl-soft)" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * 2 * Math.PI;
        return <rect key={i} x={x + 18 + Math.cos(a) * 18 - 2} y={cy + Math.sin(a) * (hh / 2) - 2} width={4} height={4} fill="#555" />;
      })}
      <circle cx={x + 18} cy={cy} r={6} fill={s.bool(p + 'DoorLocked') ? COLORS.red : COLORS.green} opacity=".85">
        <title>{s.bool(p + 'DoorLocked') ? 'Door locked' : 'Door unlocked'}</title>
      </circle>
      {/* pressure gauge */}
      <g filter="url(#rl-soft)">
        <circle cx={gx} cy={gy} r={26} fill="url(#rl-steel)" stroke="#555" />
        <circle cx={gx} cy={gy} r={22} fill="#f4f4f0" />
        {Array.from({ length: 11 }, (_, i) => {
          const a = ((-225 + i * 27) * Math.PI) / 180;
          return <line key={i} x1={gx + Math.cos(a) * 17} y1={gy + Math.sin(a) * 17} x2={gx + Math.cos(a) * 21} y2={gy + Math.sin(a) * 21} stroke={i >= 9 ? COLORS.red : '#333'} strokeWidth={i % 5 ? 0.7 : 1.3} />;
        })}
        <text x={gx} y={gy + 12} fontSize={5} fill="#333" textAnchor="middle" fontFamily={SANS}>psig</text>
        <g transform={`rotate(${ang} ${gx} ${gy})`} style={{ transition: 'transform .8s' }}>
          <line x1={gx} y1={gy} x2={gx + 18} y2={gy} stroke="#c62828" strokeWidth={1.4} />
        </g>
        <circle cx={gx} cy={gy} r={2.5} fill="#333" />
        <circle cx={gx - 8} cy={gy - 10} r={9} fill="#fff" opacity=".18" />
      </g>
      <text x={gx} y={gy + 35} fontSize={7} fill="#e8e8e8" textAnchor="middle" fontFamily={MONO}>{fix(press, 1)} / {fix(s.num(p + 'PressureSP'), 0)}</text>
      {/* temperatures and vacuum */}
      <g fontFamily={MONO}>
        <text x={672} y={y + 28} fontSize={6} fill="#9aa0a6">AIR</text>
        <text x={672} y={y + 39} fontSize={9} fill={heaterFault ? COLORS.red : '#ffb070'}>{fix(temp, 1)}°</text>
        <text x={712} y={y + 39} fontSize={6} fill="#9aa0a6">/{fix(s.num(p + 'AirTempSP'), 0)}</text>
        <text x={672} y={y + 51} fontSize={6} fill="#9aa0a6">LEAD/LAG TC</text>
        <text x={672} y={y + 61} fontSize={7.5} fill={dev ? COLORS.amber : '#e8e8e8'}>{fix(s.num(p + 'LeadTC'), 1)}/{fix(s.num(p + 'LagTC'), 1)}</text>
        <text x={672} y={y + 73} fontSize={6} fill="#9aa0a6">BAG VAC</text>
        <text x={672} y={y + 83} fontSize={7.5} fill={bagLeak ? COLORS.red : '#e8e8e8'}>{fix(s.num(p + 'BagVacuum'), 1)} inHg</text>
        <text x={672} y={y + 94} fontSize={6} fill="#9aa0a6">{fix(s.num(p + 'HeaterPower'), 0)} kW · {fix(s.num(p + 'HeatRate'), 1)}°/m</text>
      </g>
      {/* phase strip */}
      {AC_PHASES.map((ph, i) => (
        <g key={ph}>
          <rect x={x + 16 + i * 23.5} y={y + hh + 30} width={22} height={9} rx={1.5} fill={i === phase ? (dev ? '#7a5a14' : '#1f5f2f') : i < phase ? '#26323a' : '#15181b'} stroke={i === phase ? (dev ? COLORS.amber : COLORS.green) : '#2c3136'} />
          <text x={x + 27 + i * 23.5} y={y + hh + 36.6} fontSize={4.6} fill={i === phase ? '#fff' : '#7a848c'} textAnchor="middle" fontFamily={SANS}>{ph}</text>
        </g>
      ))}
      <text x={x + 302} y={y + hh + 37} fontSize={6} fill={dev ? COLORS.amber : '#9aa0a6'} fontFamily={SANS}>
        {dev ? String(s.tag(p + 'DeviationText') || 'cure deviation').slice(0, 40) : `${s.tag(p + 'LoadId') || ''} · ${s.tag(p + 'RecipeId') || ''} · dwell ${fix(s.num(p + 'DwellElapsedMin'), 0)}m`}
      </text>
    </g>
  );
}

/* a 5-axis gantry router (trim and drill) with its feed override keys */
function Router({ s, hmi, n, x, plant }) {
  const p = `CNC${n}_`;
  const y = 276, w = 182;
  const code = s.num(p + 'State');
  const run = plant && code === 2;
  const spin = run && s.bool(p + 'SpindleIsRotating');
  const rpm = s.num(p + 'SpindleSpeed');
  const load = s.num(p + 'SpindleLoad');
  const ovr = s.num(p + 'FeedOverride');
  const toolBreak = s.active.some(a => a.id === `CNC${n}_TOOL_BREAK`);
  const spFault = s.active.some(a => a.id === `CNC${n}_SPINDLE_FAULT`);
  const toolOver = s.num(p + 'ToolLife') > s.num(p + 'ToolLifeLimit');
  const dustLow = s.bool(p + 'DustExtractionLow');
  const feedDur = `${Math.max(0.8, 4 * 100 / Math.max(10, ovr))}s`;
  const key = (kx, label, v) => (
    <Btn key={label} onPress={() => hmi.write(p + 'FeedOverride', v, `CNC0${n} feed override`)} label={`CNC0${n} feed override ${label}`}>
      <rect x={kx} y={y + 148} width={30} height={14} rx={2} fill="#000" opacity=".4" transform="translate(0 1)" />
      <rect x={kx} y={y + 148} width={30} height={14} rx={2} fill={label === '100%' ? '#1d3b5c' : '#3a3f45'} stroke="#23272b" />
      <text x={kx + 15} y={y + 157.5} fontSize={6} fill="#f2f2f2" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{label}</text>
    </Btn>
  );
  return (
    <g>
      <UnitHead x={x} y={y} w={w} name={`CNC0${n} 5-AXIS`} code={code} text={s.tag(p + 'ProgramStateText')} s={s} />
      {/* bed with the skin panel and vacuum fixture */}
      <g filter="url(#rl-shadow)">
        <rect x={x + 4} y={y + 98} width={w - 8} height={16} rx={2} fill="url(#ae-paint)" />
        <rect x={x + 10} y={y + 114} width={10} height={14} fill="#2c4560" />
        <rect x={x + w - 20} y={y + 114} width={10} height={14} fill="#2c4560" />
      </g>
      <rect x={x + 18} y={y + 92} width={w - 36} height={6} rx={1} fill="url(#ae-cfrp)" />
      {/* gantry moving along the bed, the spindle head plunging */}
      <g className={anim('ae-shuttle', run && !toolBreak)} style={{ '--v-dur': feedDur, '--ae-d': `${w - 70}px` }}>
        <rect x={x + 8} y={y + 22} width={34} height={12} rx={2} fill="url(#ae-paint)" />
        <rect x={x + 8} y={y + 34} width={8} height={64} fill="url(#ae-paint)" opacity=".9" />
        <rect x={x + 18} y={y + 36} width={16} height={22} rx={2} fill="url(#rl-alu)" stroke="#555" />
        <g className={anim('ae-shuttle-y', run)} style={{ '--v-dur': '.9s', '--ae-d': '6px' }}>
          <rect x={x + 21} y={y + 58} width={10} height={16} fill="url(#rl-steel-v)" />
          <g className={anim('v-spin', spin && !toolBreak)} style={{ '--v-dur': `${Math.max(0.04, 300 / Math.max(1, rpm))}s` }}>
            <rect x={x + 24} y={y + 74} width={4} height={12} fill={toolBreak ? '#7a2a22' : '#d4af37'} />
            <rect x={x + 24} y={y + 77} width={4} height={1.4} fill="#555" />
            <rect x={x + 24} y={y + 81} width={4} height={1.4} fill="#555" />
          </g>
          {spin && !toolBreak && <g opacity=".12"><circle cx={x + 26} cy={y + 88} r={5} fill="#fff" className="v-flicker" /></g>}
        </g>
      </g>
      {/* dust extraction duct */}
      <path d={`M${x + w - 12} ${y + 18} V ${y + 28} Q ${x + w - 12} ${y + 40} ${x + w - 30} ${y + 40}`} stroke="#8d949b" strokeWidth={7} fill="none" />
      <path d={`M${x + w - 12} ${y + 18} V ${y + 28} Q ${x + w - 12} ${y + 40} ${x + w - 30} ${y + 40}`} stroke={dustLow ? COLORS.amber : '#c4c9ce'} strokeWidth={2} strokeDasharray="3 5" fill="none" className={anim('v-belt', run && !dustLow)} style={{ '--v-dur': '.6s' }} />
      {/* readouts */}
      <g fontFamily={MONO}>
        <text x={x + 4} y={y + 138} fontSize={6.5} fill="#cfd5da">{fix(rpm, 0)} rpm · T{s.num(p + 'ToolNumber')}</text>
        <text x={x + w - 4} y={y + 138} fontSize={6.5} fill={toolOver ? COLORS.amber : '#9aa0a6'} textAnchor="end">life {fix(s.num(p + 'ToolLife'), 0)}/{fix(s.num(p + 'ToolLifeLimit'), 0)}m</text>
        <Bar x={x + 4} y={y + 141} w={w - 8} h={3} v={load / 120} color={load > 90 || spFault ? COLORS.red : load > 70 ? COLORS.amber : COLORS.green} />
        <text x={x + 4} y={y + 126} fontSize={6} fill="#9aa0a6">{String(s.tag(p + 'ActiveProgram') || '').slice(0, 22)}</text>
        <text x={x + w - 4} y={y + 126} fontSize={6} fill="#9aa0a6" textAnchor="end">OEE {fix(s.num(p + 'OEE'), 0)}%</text>
      </g>
      <text x={x + 4} y={y + 158} fontSize={6} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>FEED {fix(ovr, 0)}%</text>
      {key(x + 48, '-10', Math.max(0, ovr - 10))}
      {key(x + 80, '100%', 100)}
      {key(x + 112, '+10', Math.min(120, ovr + 10))}
      <Btn onPress={() => hmi.setpoint(p + 'FixtureOffset')} label={`Set CNC0${n} fixture offset`}>
        <rect x={x + 146} y={y + 148} width={34} height={14} rx={2} fill="#1b252b" stroke="#2c3a42" />
        <text x={x + 163} y={y + 157.5} fontSize={5.6} fill="#80d8ff" textAnchor="middle" fontFamily={MONO}>{fix(s.num(p + 'FixtureOffset'), 2)}✎</text>
      </Btn>
      <text x={x + 4} y={y + 174} fontSize={6} fill="#9aa0a6" fontFamily={SANS}>{s.tag(p + 'PartSerial') || '—'} · {s.num(p + 'PartsProduced')} made · {fix(s.num(p + 'CycleTimeMin'), 1)} min · dust {fix(s.num(p + 'DustExtractionFlow'), 0)} m³/h</text>
    </g>
  );
}

/* ultrasonic NDT: squirter towers each side of the part, scanning while it runs */
function Ndt({ s, x, plant }) {
  const y = 276, w = 170;
  const code = s.num('UT1_State');
  const run = plant && code === 2;
  const prog = clamp(s.num('UT1_ScanProgress') / 100);
  const fault = s.active.some(a => a.id === 'UT1_SQUIRTER_FAULT');
  const scanning = run && s.num('UT1_ScanSpeed') > 0 && !fault;
  const has = !!s.tag('UT1_PartSerial');
  return (
    <g>
      <UnitHead x={x} y={y} w={w} name="UT01 NDT" code={code} text={s.tag('UT1_PhaseText')} s={s} />
      <rect x={x + 4} y={y + 18} width={w - 8} height={98} rx={3} fill="#1a2329" stroke="#3a4650" />
      <rect x={x + 4} y={y + 100} width={w - 8} height={16} fill="#3f7fa8" opacity=".35" />
      {/* the part hanging in the cell, with the scanned region */}
      {has && <rect x={x + 60} y={y + 34} width={50} height={64} rx={2} fill="url(#ae-weave)" stroke="#111" />}
      {has && <rect x={x + 60} y={y + 34} width={50} height={64 * prog} fill={COLORS.green} opacity=".18" />}
      {[x + 22, x + w - 30].map((tx, k) => (
        <g key={tx}>
          <rect x={tx} y={y + 22} width={8} height={90} fill="url(#ae-yellow)" filter="url(#rl-soft)" />
          <g className={anim('ae-shuttle-y', scanning)} style={{ '--v-dur': '1.4s', '--ae-d': '56px' }}>
            <rect x={tx - 4} y={y + 34} width={16} height={10} rx={2} fill="url(#rl-alu)" stroke="#555" />
            {scanning && <line x1={k ? tx - 4 : tx + 12} y1={y + 39} x2={k ? x + 110 : x + 60} y2={y + 39} stroke="#7fd3ff" strokeWidth={2} strokeDasharray="3 3" className="ae-jet" style={{ '--v-dur': '.3s' }} />}
          </g>
        </g>
      ))}
      <Bar x={x + 6} y={y + 120} w={w - 12} h={4} v={prog} color={COLORS.blue} />
      <g fontFamily={MONO}>
        <text x={x + 4} y={y + 134} fontSize={6.5} fill="#cfd5da">{s.tag('UT1_PartSerial') || 'no part'} · {fix(prog * 100, 0)}%</text>
        <text x={x + 4} y={y + 144} fontSize={6} fill="#9aa0a6">gain {fix(s.num('UT1_Gain'), 0)} dB · {fix(s.num('UT1_ScanSpeed'), 0)} mm/s · {fix(s.num('UT1_WaterTemp'), 1)}°C</text>
        <text x={x + 4} y={y + 154} fontSize={6} fill={s.num('UT1_Indications') > 0 ? COLORS.amber : '#9aa0a6'}>{s.num('UT1_Indications')} indications · {s.tag('UT1_ResultText') || '—'}</text>
        <text x={x + 4} y={y + 164} fontSize={6} fill="#9aa0a6">{s.num('UT1_Inspected')} inspected · {s.num('UT1_Rejected')} rejected</text>
      </g>
      {fault && <text x={x + w / 2} y={y + 70} fontSize={8} fill={COLORS.red} textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>SQUIRTER FAULT</text>}
    </g>
  );
}

/* bridge CMM on a granite table */
function Cmm({ s, x, plant }) {
  const y = 276, w = 172;
  const code = s.num('CMM1_State');
  const run = plant && code === 2;
  const crash = s.active.some(a => a.id === 'CMM1_PROBE_CRASH');
  const total = s.num('CMM1_FeaturesTotal');
  const prog = total > 0 ? clamp(s.num('CMM1_FeaturesMeasured') / total) : 0;
  const has = !!s.tag('CMM1_PartSerial');
  return (
    <g>
      <UnitHead x={x} y={y} w={w} name="CMM01" code={code} text={s.tag('CMM1_PhaseText')} s={s} />
      <g filter="url(#rl-shadow)">
        <rect x={x + 8} y={y + 92} width={w - 16} height={20} rx={2} fill="url(#ae-granite)" />
        <rect x={x + 18} y={y + 112} width={w - 36} height={14} fill="#2c2f33" />
      </g>
      {has && <rect x={x + 54} y={y + 82} width={64} height={10} rx={1} fill="url(#ae-weave)" stroke="#111" />}
      <g className={anim('ae-shuttle', run && !crash)} style={{ '--v-dur': '3.2s', '--ae-d': '84px' }}>
        <rect x={x + 18} y={y + 26} width={10} height={66} fill="url(#rl-alu)" stroke="#777" />
        <rect x={x + 10} y={y + 22} width={44} height={10} rx={2} fill="url(#rl-alu)" stroke="#777" />
        <rect x={x + 34} y={y + 32} width={12} height={12} rx={1} fill="#e6e6e3" stroke="#888" />
        <g className={anim('ae-shuttle-y', run && !crash)} style={{ '--v-dur': '.8s', '--ae-d': '14px' }}>
          <rect x={x + 37} y={y + 44} width={6} height={20} fill="url(#rl-steel-v)" />
          <line x1={x + 40} y1={y + 64} x2={x + 40} y2={y + 70} stroke="#aaa" />
          <circle cx={x + 40} cy={y + 71} r={2} fill={crash ? COLORS.red : '#d32f2f'} />
        </g>
      </g>
      <Bar x={x + 6} y={y + 120 + 10} w={w - 12} h={4} v={prog} color={COLORS.blue} />
      <g fontFamily={MONO}>
        <text x={x + 4} y={y + 144} fontSize={6.5} fill="#cfd5da">{s.tag('CMM1_PartSerial') || 'no part'}{s.bool('CMM1_FAIPart') ? ' · FAI' : ''} · {s.num('CMM1_FeaturesMeasured')}/{total}</text>
        <text x={x + 4} y={y + 154} fontSize={6} fill={s.num('CMM1_OOTCount') > 0 ? COLORS.amber : '#9aa0a6'}>{s.num('CMM1_OOTCount')} OOT · KC07 {fix(s.num('CMM1_KCValue'), 3)} mm · Cpk {fix(s.num('CMM1_KCCpk'), 2)}</text>
        <text x={x + 4} y={y + 164} fontSize={6} fill="#9aa0a6">{s.num('CMM1_Inspected')} insp · {s.num('CMM1_Failed')} failed · room {fix(s.num('CMM1_RoomTemp'), 2)}°C</text>
      </g>
      {crash && <text x={x + w / 2} y={y + 60} fontSize={8} fill={COLORS.red} textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>PROBE CRASH</text>}
    </g>
  );
}

/* an assembly jig: frame, skin panel, a hole pattern filling in as holes are drilled and fastened */
function Jig({ s, n, x, plant }) {
  const p = `JIG${n}_`;
  const y = 466, w = 172;
  const code = s.num(p + 'State');
  const run = plant && code === 2;
  const fault = s.active.some(a => a.id === `JIG${n}_DRILL_FAULT`);
  const hTot = s.num(p + 'HolesTotal'), fTot = s.num(p + 'FastenersTotal');
  const drilled = hTot > 0 ? s.num(p + 'HolesDrilled') / hTot : 0;
  const fast = fTot > 0 ? s.num(p + 'FastenersInstalled') / fTot : 0;
  const has = !!s.tag(p + 'PartSerial');
  const clamped = s.num(p + 'ClampPressure') > 0.5;
  const cols = 14, rows = 4, N = cols * rows;
  return (
    <g>
      <UnitHead x={x} y={y} w={w} name={`JIG0${n} ASSY`} code={code} text={s.tag(p + 'JigStatusText')} s={s} />
      <g filter="url(#rl-shadow)">
        <rect x={x + 6} y={y + 22} width={10} height={112} fill="url(#ae-paint)" />
        <rect x={x + w - 16} y={y + 22} width={10} height={112} fill="url(#ae-paint)" />
        <rect x={x + 2} y={y + 20} width={w - 4} height={10} rx={2} fill="url(#ae-paint)" />
        <rect x={x + 2} y={y + 110} width={w - 4} height={10} rx={2} fill="url(#ae-paint)" />
      </g>
      {has ? (
        <g>
          <rect x={x + 22} y={y + 38} width={w - 44} height={64} rx={3} fill="url(#rl-alu)" stroke="#6d737a" />
          {Array.from({ length: N }, (_, i) => {
            const cx = x + 30 + (i % cols) * ((w - 60) / (cols - 1)), cy = y + 48 + Math.floor(i / cols) * 15;
            const f = i / N;
            return f < fast ? <circle key={i} cx={cx} cy={cy} r={2.2} fill="url(#rl-steel)" stroke="#555" strokeWidth={0.5} />
              : f < drilled ? <circle key={i} cx={cx} cy={cy} r={1.6} fill="#1a1a1a" />
                : <circle key={i} cx={cx} cy={cy} r={1} fill="none" stroke="#7d848b" strokeWidth={0.5} />;
          })}
        </g>
      ) : <text x={x + w / 2} y={y + 74} fontSize={7} fill="#6b7178" textAnchor="middle" fontFamily={SANS}>empty · waiting for parts</text>}
      {/* clamps */}
      {[x + 40, x + 86, x + 132].map(cx => <rect key={cx} x={cx - 5} y={y + 30 + (clamped ? 4 : 0)} width={10} height={6} rx={1} fill={clamped ? COLORS.orange : '#555'} />)}
      {/* drilling end effector on the frame */}
      <g className={anim('ae-shuttle', run && has && !fault)} style={{ '--v-dur': '3s', '--ae-d': `${w - 60}px` }}>
        <rect x={x + 18} y={y + 102} width={22} height={14} rx={2} fill={fault ? '#7a2a22' : '#e6e6e3'} stroke="#777" />
        <rect x={x + 27} y={y + 96} width={4} height={6} fill="#d4af37" />
      </g>
      <g fontFamily={MONO}>
        <text x={x + 4} y={y + 134 + 12} fontSize={6.5} fill="#cfd5da">holes {s.num(p + 'HolesDrilled')}/{hTot} · fast {s.num(p + 'FastenersInstalled')}/{fTot}</text>
        <text x={x + 4} y={y + 156} fontSize={6} fill={s.num(p + 'TorqueOOTCount') > 0 ? COLORS.amber : '#9aa0a6'}>torque {fix(s.num(p + 'LastTorque'), 2)} N·m · {s.num(p + 'TorqueOOTCount')} OOT</text>
        <text x={x + 4} y={y + 166} fontSize={6} fill="#9aa0a6">{s.tag(p + 'PartSerial') || '—'} · {s.num(p + 'Completed')} completed</text>
      </g>
    </g>
  );
}

/* work order and traceability board on the floor, with queues and utilities */
function TraceBoard({ s, x }) {
  const y = 466, w = 370, h = 180;
  const qty = s.num('TRACE_WOQty'), started = s.num('TRACE_WOStarted');
  const queues = [['CURE', 'TRACE_QueueCure'], ['MACH', 'TRACE_QueueMachining'], ['NDT', 'TRACE_QueueNDT'], ['CMM', 'TRACE_QueueCMM'], ['ASSY', 'TRACE_QueueAssembly']];
  const fai = String(s.tag('TRACE_FAIStatus') || '');
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={5} fill="#16191c" stroke="#3a3f45" /></g>
      <rect x={x + 6} y={y + 6} width={w - 12} height={h - 12} rx={3} fill="#0b0e10" />
      <g fontFamily={SANS}>
        <text x={x + 14} y={y + 20} fontSize={7} fill="#7fa7c9" fontWeight={700}>WORK ORDER</text>
        <text x={x + 14} y={y + 34} fontSize={12} fill="#fff" fontWeight={700} fontFamily={MONO}>{s.tag('TRACE_WorkOrder') || '—'}</text>
        <text x={x + 112} y={y + 26} fontSize={7.5} fill="#e8eaed" fontFamily={MONO}>{s.tag('TRACE_PartNumber') || ''}</text>
        <text x={x + 112} y={y + 36} fontSize={6.5} fill="#9aa0a6">{String(s.tag('TRACE_PartDescription') || '').slice(0, 34)}</text>
        <text x={x + w - 14} y={y + 20} fontSize={6.5} fill="#9aa0a6" textAnchor="end">started / qty</text>
        <text x={x + w - 14} y={y + 34} fontSize={11} fill="#e8eaed" textAnchor="end" fontFamily={MONO}>{started} / {qty}</text>
        <Bar x={x + 14} y={y + 42} w={w - 28} h={5} v={qty ? started / qty : 0} color={COLORS.blue} bg="#1d2328" />
        <Bar x={x + 14} y={y + 42} w={w - 28} h={5} v={qty ? s.num('TRACE_ShippedCount') / qty : 0} color={COLORS.green} bg="transparent" />
        {/* KPI tiles */}
        {[
          ['FPY', `${fix(s.num('TRACE_FPY'), 0)}%`, s.num('TRACE_FPY') < 90 ? COLORS.amber : COLORS.green],
          ['WIP', s.num('TRACE_WIPCount'), '#e8eaed'], ['SHIPPED', s.num('TRACE_ShippedCount'), '#e8eaed'],
          ['NCR OPEN', `${s.num('TRACE_NCROpen')}/${s.num('TRACE_NCRTotal')}`, s.num('TRACE_NCROpen') ? COLORS.amber : '#e8eaed'],
          ['MRB', s.num('TRACE_MRBHold'), s.num('TRACE_MRBHold') ? COLORS.amber : '#e8eaed'], ['SCRAP', s.num('TRACE_ScrapCount'), s.num('TRACE_ScrapCount') ? COLORS.red : '#e8eaed'],
          ['FAI', fai || '—', /open/i.test(fai) ? COLORS.amber : /pass|closed|accept/i.test(fai) ? COLORS.green : '#e8eaed']
        ].map(([k, v, c], i) => (
          <g key={k}>
            <rect x={x + 14 + i * 49.5} y={y + 54} width={46} height={28} rx={2} fill="#151b20" stroke="#26313a" />
            <text x={x + 18 + i * 49.5} y={y + 63} fontSize={5.4} fill="#7a8a96">{k}</text>
            <text x={x + 18 + i * 49.5} y={y + 77} fontSize={10} fill={c} fontWeight={700} fontFamily={MONO}>{v}</text>
          </g>
        ))}
        {/* queues */}
        <text x={x + 14} y={y + 94} fontSize={6} fill="#7fa7c9" fontWeight={700}>QUEUES</text>
        {queues.map(([k, t], i) => {
          const q = s.num(t);
          return (
            <g key={k}>
              <text x={x + 14 + i * 42} y={y + 104} fontSize={5.6} fill="#9aa0a6">{k} {q}</text>
              {Array.from({ length: 6 }, (_, j) => <rect key={j} x={x + 14 + i * 42 + j * 6} y={y + 107} width={5} height={6} rx={1} fill={j < q ? (q >= 5 ? COLORS.amber : COLORS.blue) : '#1d2328'} />)}
            </g>
          );
        })}
        <text x={x + 230} y={y + 94} fontSize={6} fill="#7fa7c9" fontWeight={700}>UTILITIES</text>
        <g fontFamily={MONO} fontSize={6}>
          <text x={x + 230} y={y + 104} fill="#cfd5da">N2 {fix(s.num('UTIL_N2TankLevel'), 0)}% {fix(s.num('UTIL_N2SupplyPressure'), 0)} psig</text>
          <text x={x + 230} y={y + 113} fill="#cfd5da">air {fix(s.num('UTIL_AirHeaderPressure'), 2)} bar · CHW {fix(s.num('UTIL_ChilledWaterTemp'), 1)}°</text>
          <text x={x + 300} y={y + 94} fill="#cfd5da">{fix(s.num('UTIL_PlantDemand'), 0)} kW</text>
        </g>
        <Bar x={x + 230} y={y + 116} w={126} h={3} v={s.num('UTIL_N2TankLevel') / 100} color={s.num('UTIL_N2TankLevel') < 20 ? COLORS.red : '#7fd3ff'} bg="#1d2328" />
        <text x={x + 14} y={y + 130} fontSize={6} fill="#7fa7c9" fontWeight={700}>LAST EVENT</text>
        <Display x={x + 14} y={y + 133} w={w - 28} h={13} text={s.tag('TRACE_LastEvent') || ''} chars={58} color="#ffd27a" bg="#141007" fontSize={7} />
        <text x={x + 14} y={y + 158} fontSize={6} fill="#7fa7c9" fontWeight={700}>LAST NCR</text>
        <Display x={x + 14} y={y + 160} w={w - 28} h={12} text={s.tag('TRACE_LastNCR') || 'none'} chars={62} color="#ff9e9a" bg="#170909" fontSize={6.4} />
      </g>
    </g>
  );
}

/* the OPC UA server: a 19-inch rack with a switch, the server, storage and a UPS */
function ServerRack({ s, settings }) {
  const id = s.device.identity || {};
  const x = 762, y = 8, w = 228, h = 404;
  const act = s.linkUp && s.comm.rate > 0;
  const on = s.powered;
  const unit = (uy, uh, children) => (
    <g>
      <rect x={x + 18} y={uy} width={w - 36} height={uh} rx={2} fill="url(#ae-bezel)" stroke="#0c0d0e" filter="url(#rl-plastic)" />
      {children}
    </g>
  );
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={5} fill="url(#ae-rack)" /></g>
      {[x + 8, x + w - 14].map(rx => (
        <g key={rx}>
          <rect x={rx} y={y + 12} width={6} height={h - 24} fill="#6d737a" />
          {Array.from({ length: 30 }, (_, i) => <rect key={i} x={rx + 1.5} y={y + 16 + i * 12.6} width={3} height={3} fill="#222" />)}
        </g>
      ))}
      <text x={x + w / 2} y={y + 9} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>OPC UA SERVER RACK</text>
      {/* patch panel */}
      {unit(y + 16, 18, Array.from({ length: 12 }, (_, i) => <rect key={i} x={x + 26 + i * 15} y={y + 21} width={10} height={8} rx={1} fill="#0a0a0a" stroke="#444" />))}
      {/* switch */}
      {unit(y + 38, 24, (
        <g>
          {Array.from({ length: 10 }, (_, i) => (
            <Rj45 key={i} x={x + 24 + i * 15} y={y + 42} w={12} h={11} link={on && (i < 2 + s.comm.clients || i === 9)} act={on && (i === 0 || i === 9 ? act : i < 2 + s.comm.clients && act)} />
          ))}
          <Led x={x + w - 30} y={y + 50} r={2.4} color="green" mode={led(on)} title="Switch power" />
        </g>
      ))}
      <PatchLines x={x} y={y} n={Math.min(4, 1 + s.comm.clients)} />
      {/* the 2U server */}
      {unit(y + 74, 52, (
        <g>
          <rect x={x + 24} y={y + 78} width={w - 48} height={44} rx={2} fill="#1c1f23" />
          {Array.from({ length: 8 }, (_, i) => (
            <g key={i}>
              <rect x={x + 28 + i * 14} y={y + 81} width={12} height={38} rx={1.5} fill="#2b2f34" stroke="#111" />
              <Vents x={x + 30 + i * 14} y={y + 86} w={8} n={5} gap={3} color="#111" />
              <Led x={x + 31 + i * 14} y={y + 114} r={1.3} color="green" mode={led(on)} />
              <Led x={x + 37 + i * 14} y={y + 114} r={1.3} color="blue" mode={on && act && i < 4 ? 'flicker' : 'off'} />
            </g>
          ))}
          <LedRow x={x + 150} y={y + 84} r={2.3} gap={9} fontSize={4.6} items={[
            { label: 'PWR', color: 'green', mode: led(on) },
            { label: 'HEALTH', color: s.fault ? 'red' : 'green', mode: on ? (s.fault === 'major' ? 'blink' : 'on') : 'off' },
            { label: 'NIC1', color: 'green', mode: s.linkUp ? (act ? 'flicker' : 'on') : 'off' },
            { label: 'UID', color: 'blue', mode: s.alarm === 'new' ? 'blink' : 'off' }
          ]} />
        </g>
      ))}
      <text x={x + 24} y={y + 136} fontSize={7} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>{s.device.name}</text>
      <text x={x + 24} y={y + 146} fontSize={6} fill="#9aa0a6" fontFamily={SANS}>{id.manufacturerName || ''} · v{id.softwareVersion || '—'} build {id.buildNumber || '—'}</text>
      <text x={x + 24} y={y + 155} fontSize={5.6} fill="#9aa0a6" fontFamily={MONO}>{String(id.productUri || '').slice(0, 42)}</text>
      {/* status LCD */}
      <rect x={x + 22} y={y + 162} width={w - 44} height={58} rx={3} fill="#0a1a12" stroke="#000" />
      {on && (
        <g fontFamily={MONO} fontSize={6.4} fill="#7cf29a">
          <text x={x + 28} y={y + 173}>STATE    {String(s.state).toUpperCase()}</text>
          <text x={x + 28} y={y + 183}>SESSIONS {s.comm.clients}   {fix(s.comm.rate, 1)} req/s</text>
          <text x={x + 28} y={y + 193}>SECURITY {settings.security || 'none'} · {settings.allowAnonymous ? 'anon' : 'user'}</text>
          <text x={x + 28} y={y + 203} fill={s.active.length ? '#ffb020' : '#7cf29a'}>ALARMS   {s.active.length} active · {s.num('SITE_ActiveAlarmCount')} summary</text>
          <text x={x + 28} y={y + 213} fill={act ? '#7cf29a' : '#3d6b4a'}>{act ? '▮▮▮▯ publishing' : '▯▯▯▯ idle'}</text>
        </g>
      )}
      {/* storage shelf */}
      {unit(y + 228, 40, Array.from({ length: 12 }, (_, i) => (
        <g key={i}>
          <rect x={x + 24 + i * 15} y={y + 232} width={13} height={32} rx={1} fill="#2b2f34" stroke="#111" />
          <Led x={x + 30.5 + i * 15} y={y + 259} r={1.3} color="green" mode={on ? (act && i % 3 === 0 ? 'flicker' : 'on') : 'off'} />
        </g>
      )))}
      {/* blanks */}
      {unit(y + 272, 14, null)}
      {unit(y + 290, 14, null)}
      {/* UPS */}
      {unit(y + 308, 56, (
        <g>
          <rect x={x + 30} y={y + 316} width={70} height={26} rx={2} fill="#0a1a12" />
          <text x={x + 65} y={y + 327} fontSize={6} fill="#7cf29a" textAnchor="middle" fontFamily={MONO}>{on ? 'ONLINE' : 'OFF'}</text>
          <text x={x + 65} y={y + 337} fontSize={6} fill="#7cf29a" textAnchor="middle" fontFamily={MONO}>{on ? `load ${fix(22 + Math.min(30, s.comm.rate * 2), 0)}%` : ''}</text>
          <Vents x={x + 110} y={y + 316} w={80} n={8} gap={4} color="#111" />
          <LedRow x={x + 32} y={y + 352} horizontal gap={22} r={2} fontSize={4.4} items={[
            { label: 'AC', color: 'green', mode: led(on) }, { label: 'BATT', color: 'amber', mode: 'off' }, { label: 'FAULT', color: 'red', mode: 'off' }
          ]} />
        </g>
      ))}
      {[x + 12, x + w - 12].map(sx => [y + 20, y + h - 20].map(sy => <Screw key={sx + ' ' + sy} x={sx} y={sy} r={2.2} />))}
      {!on && <rect x={x} y={y} width={w} height={h} rx={5} fill="#000" opacity={0.35} />}
    </g>
  );
}

function PatchLines({ x, y, n }) {
  const colors = ['#2f7de1', '#f2c200', '#2e9e4f', '#e05a2a'];
  return (
    <g fill="none" strokeLinecap="round">
      {Array.from({ length: n }, (_, i) => {
        const x1 = x + 30 + i * 15, x2 = x + 30 + i * 15;
        const d = `M${x1} ${y + 30} C ${x1 - 6} ${y + 36}, ${x2 - 6} ${y + 38}, ${x2} ${y + 46}`;
        return (
          <g key={i}>
            <path d={d} stroke="#000" strokeOpacity=".4" strokeWidth={3.6} />
            <path d={d} stroke={colors[i]} strokeWidth={2.4} />
          </g>
        );
      })}
    </g>
  );
}

/* operator station: plant alarm summary, plant mode, RESET, composites E-stop */
function Station({ s, hmi }) {
  const x = 762, y = 420, w = 228, h = 232;
  const estop = s.active.some(a => a.id === 'COMPOSITES_ESTOP');
  const sev = s.num('SITE_ActiveAlarmSeverity');
  const txt = s.tag('SITE_ActiveAlarmText');
  const anyAlarm = s.active.length > 0;
  const mode = (bx, label, st) => {
    const onState = s.state === st;
    return (
      <Btn onPress={() => hmi.hold(st)} label={`Plant mode ${label}`}>
        <rect x={bx} y={y + 96} width={70} height={18} rx={3} fill="#000" opacity=".3" transform="translate(0 1.2)" />
        <rect x={bx} y={y + 96} width={70} height={18} rx={3} fill={onState ? '#1d3b5c' : '#3a3f45'} stroke={onState ? '#3b9bff' : '#23272b'} />
        <text x={bx + 35} y={y + 108} fontSize={6.5} fill="#f2f2f2" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{label}</text>
      </Btn>
    );
  };
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={6} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={5} fill="none" stroke="#fff" strokeOpacity=".45" />
      {[[x + 9, y + 9], [x + w - 9, y + 9], [x + 9, y + h - 9], [x + w - 9, y + h - 9]].map(([a, b]) => <Screw key={a + ' ' + b} x={a} y={b} r={2.4} />)}
      <rect x={x + 14} y={y + 16} width={w - 28} height={72} rx={3} fill="#0d1013" stroke="#000" />
      {s.powered && (
        <g fontFamily={SANS}>
          <rect x={x + 16} y={y + 18} width={w - 32} height={13} fill={anyAlarm ? '#6b1d1a' : '#1f5f2f'} />
          <text x={x + 20} y={y + 27.5} fontSize={7} fill="#fff" fontWeight={700}>PLANT {String(s.tag('SITE_PlantState') || s.state).toUpperCase()} · {s.active.length} ALARM{s.active.length === 1 ? '' : 'S'}</text>
          {anyAlarm ? (
            <g>
              <text x={x + 20} y={y + 42} fontSize={7} fill="#ffb3b1" className={s.alarm === 'new' ? 'v-blink' : undefined}>{s.tag('SITE_ActiveAlarmCode') || ''} · sev {sev}</text>
              <text x={x + 20} y={y + 52} fontSize={6.3} fill="#ffb3b1">{String(txt || '').slice(0, 44)}</text>
              <text x={x + 20} y={y + 62} fontSize={6.3} fill="#ffb3b1">{String(txt || '').slice(44, 88)}</text>
              <text x={x + 20} y={y + 78} fontSize={5.8} fill="#cf9a98">{s.active.map(a => a.id).join(' ').slice(0, 52)}</text>
            </g>
          ) : <text x={x + 20} y={y + 46} fontSize={7} fill="#8fd6a5">No active alarms</text>}
        </g>
      )}
      {mode(x + 16, 'PRODUCTION', 'Production')}
      {mode(x + 92, 'MAINTENANCE', 'Maintenance')}
      <g transform={`translate(${x + 186} ${y + 98}) scale(.55)`} filter="url(#rl-soft)"><StackLight x={0} y={14} stack={s.stack} w={30} seg={22} /></g>
      <Btn onPress={hmi.reset} label="RESET: acknowledge and clear alarms">
        <circle cx={x + 44} cy={y + 162} r={17} fill="#000" opacity=".3" />
        <circle cx={x + 44} cy={y + 160} r={16.5} fill="url(#rl-steel)" stroke="#6d737a" />
        <circle cx={x + 44} cy={y + 160} r={13} fill="#1a1a1a" />
        <Led x={x + 44} y={y + 160} r={11} color="blue" mode={s.powered && (s.fault || s.alarm === 'new') ? 'blink' : 'off'} title="RESET" />
        <text x={x + 44} y={y + 189} fontSize={7} fill="#2a2a2a" textAnchor="middle" fontWeight={700} fontFamily={SANS}>RESET</text>
      </Btn>
      <Btn onPress={() => hmi.estop(estop, 'COMPOSITES_ESTOP')} label={estop ? 'Composites E-stop pressed: click to release' : 'Composites emergency stop: click to press'}>
        <rect x={x + 84} y={y + 124} width={84} height={84} rx={6} fill="#ffd60a" stroke="#a8890a" />
        <text x={x + 126} y={y + 134} fontSize={5.4} fill="#4a3d00" textAnchor="middle" fontWeight={700} fontFamily={SANS}>COMPOSITES E-STOP</text>
        <circle cx={x + 126} cy={y + 168} r={28} fill="#c9a40a" stroke="#a8890a" />
        <circle cx={x + 126} cy={y + 171} r={estop ? 17 : 22} fill="#000" opacity=".35" />
        <circle cx={x + 126} cy={y + 168} r={estop ? 17 : 22} fill={estop ? '#a31f1f' : '#d32f2f'} stroke="#6f0f0f" strokeWidth={1.5} />
        <circle cx={x + 119} cy={y + 161} r={estop ? 4 : 6} fill="#fff" opacity=".28" />
        {estop && <text x={x + 126} y={y + 204} fontSize={6} fill="#7f1212" textAnchor="middle" fontWeight={700} fontFamily={SANS} className="v-blink">PRESSED</text>}
      </Btn>
      <text x={x + 14} y={y + h - 12} fontSize={5.8} fill="#2a2a2a" fontFamily={SANS}>CNC feed keys, fixture offsets, prepreg lot / out-time are live writes</text>
    </g>
  );
}
