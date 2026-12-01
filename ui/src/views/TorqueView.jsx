/*
 * TorqueView.jsx — the openprotocol-torque simulator: a fastening station. A wall-mounted tightening
 * controller (colour display with the last result, torque/angle trace in its limit window, batch
 * counter, membrane keypad), a pistol-grip nutrunner hanging from a spring balancer with its ring LED,
 * and the wheel hub whose bolt circle fills as the batch progresses.
 * Original line art in the rough form factor of the equipment; everything is driven by live sim state.
 *
 *   result     TighteningId (a new one = a rundown), LastTorque, LastAngle, TighteningStatus, TorqueStatus, AngleStatus
 *   batch      BatchCounter / BatchSize, BatchStatus; Pset, JobId, VIN
 *   limits     TorqueMin / Target / Max, AngleMin / Target / Max (the window on the trace)
 *   tool       ToolEnabled, state ToolFault, CycleTimeS
 * Interactive (through hmi): Pset − / +, Job, Batch size, Torque target, Angle target, Cycle time,
 * NOK rate, tap the torque / angle limits on the screen, Tool enable, Start / Stop / Reset, mains switch.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ViewStyles, RealDefs, Led, StackLight, Rj45, Screw, Vents, Readout, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { Btn } from './panel.jsx';

const W = 1000, H = 620;
const MONO = '"Roboto Mono", ui-monospace, monospace';
const SANS = 'Roboto, sans-serif';

/* a new TighteningId means one rundown: 'run' (socket spinning) then 'result' (ring LED flashing) */
function useTightenings(s) {
  const id = s.num('TighteningId');
  const last = useRef(null);
  const [phase, setPhase] = useState('idle');
  const [hist, setHist] = useState([]);
  const [bolts, setBolts] = useState({});
  useEffect(() => {
    if (last.current === null) { last.current = id; return undefined; }
    if (id === last.current) { return undefined; }
    last.current = id;
    const ok = String(s.tag('TighteningStatus')) === 'OK';
    const c = s.num('BatchCounter');
    setHist(h => [{ id, torque: s.num('LastTorque'), angle: s.num('LastAngle'), ok, pos: c }, ...h].slice(0, 14));
    setBolts(b => ({ ...(c <= 1 ? {} : b), [c - 1]: ok ? 'ok' : 'nok' }));
    setPhase('run');
    const t1 = setTimeout(() => setPhase('result'), 1100);
    const t2 = setTimeout(() => setPhase('idle'), 4300);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return { phase, hist, bolts };
}

export default function TorqueView({ s, hmi }) {
  const t = useTightenings(s);
  const enabled = s.bool('ToolEnabled');
  const toolFault = /fault/i.test(s.state) || s.active.some(a => ['TOOL_FAULT', 'TRANSDUCER', 'CABLE'].includes(a.id));
  const live = s.powered && s.running;
  const id = s.device.identity || {};
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${id.controllerName || s.device.name || 'Tightening'} fastening station, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="tq-wall" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2b2f34" /><stop offset=".75" stopColor="#23262a" /><stop offset="1" stopColor="#1b1d20" /></linearGradient>
        <linearGradient id="tq-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3a3e43" /><stop offset="1" stopColor="#1d2023" /></linearGradient>
        <linearGradient id="tq-enc" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#e4e7ea" /><stop offset=".55" stopColor="#c9cdd1" /><stop offset="1" stopColor="#aeb3b8" /></linearGradient>
        <linearGradient id="tq-screen" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#0d1b26" /><stop offset="1" stopColor="#060d13" /></linearGradient>
        <linearGradient id="tq-key" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4b5057" /><stop offset="1" stopColor="#2c3035" /></linearGradient>
        <linearGradient id="tq-body" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5a5f66" /><stop offset=".3" stopColor="#30343a" /><stop offset=".75" stopColor="#1e2125" /><stop offset="1" stopColor="#141619" /></linearGradient>
        <linearGradient id="tq-accent" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffb547" /><stop offset=".5" stopColor="#e38a12" /><stop offset="1" stopColor="#a65f06" /></linearGradient>
        <radialGradient id="tq-disc" cx=".45" cy=".4" r=".7"><stop offset="0" stopColor="#c9ced3" /><stop offset=".6" stopColor="#9aa1a8" /><stop offset=".92" stopColor="#737a82" /><stop offset="1" stopColor="#5b6168" /></radialGradient>
        <radialGradient id="tq-hub" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#7d848c" /><stop offset=".7" stopColor="#4c5258" /><stop offset="1" stopColor="#33383d" /></radialGradient>
        <radialGradient id="tq-nut" cx=".38" cy=".32" r=".8"><stop offset="0" stopColor="#f2f4f6" /><stop offset=".55" stopColor="#a9b0b7" /><stop offset="1" stopColor="#6a7179" /></radialGradient>
      </defs>
      <style>{`
        .tq-draw { stroke-dasharray: 400; animation: tq-draw 1.05s ease-out forwards; }
        @keyframes tq-draw { from { stroke-dashoffset: 400 } to { stroke-dashoffset: 0 } }
        .tq-key:hover rect.tq-cap { fill: #5a6068 }
        .tq-shake { animation: tq-shake .09s linear infinite; }
        @keyframes tq-shake { 0% { transform: translate(0, 0) } 50% { transform: translate(.6px, -.4px) } 100% { transform: translate(0, 0) } }
        @media (prefers-reduced-motion: reduce) { .tq-draw, .tq-shake { animation: none; stroke-dasharray: none } }
      `}</style>

      {/* station backdrop and floor */}
      <rect x={8} y={6} width={984} height={608} rx={8} fill="url(#tq-wall)" />
      <rect x={8} y={470} width={984} height={144} rx={6} fill="url(#tq-floor)" />
      <path d="M8 470 h984" stroke="#4a4f55" />
      {Array.from({ length: 22 }, (_, i) => <path key={i} d={`M${20 + i * 46} 470 l-26 144`} stroke="#000" strokeOpacity=".12" />)}
      <path d="M8 590 h984" stroke="#f2c200" strokeWidth={6} strokeDasharray="22 14" opacity=".55" />

      <Balancer s={s} />
      <ToolCable />
      <Controller s={s} hmi={hmi} t={t} enabled={enabled} toolFault={toolFault} />
      <Nutrunner s={s} t={t} enabled={enabled} toolFault={toolFault} live={live} />
      <Hub s={s} t={t} />
      <g filter="url(#rl-soft)"><StackLight x={950} y={34} stack={s.stack} w={22} seg={22} /></g>

      <Strip s={s} t={t} />
      {!s.powered && <rect x={8} y={6} width={984} height={608} rx={8} fill="#000" opacity={0.32} pointerEvents="none" />}
    </svg>
  );
}

/* ---- the tightening controller ---------------------------------------------------------------- */

function Controller({ s, hmi, t, enabled, toolFault }) {
  const x = 24, y = 24, w = 300, h = 420;
  const id = s.device.identity || {};
  const pset = s.num('Pset'), job = s.num('JobId');
  const okNow = String(s.tag('TighteningStatus')) === 'OK';
  const key = (kx, ky, label, sub, onPress, lit) => (
    <Btn key={label} onPress={onPress} label={sub ? `${label}: ${sub}` : label}>
      <g className="tq-key">
        <rect x={kx} y={ky + 1.5} width={58} height={30} rx={4} fill="#000" opacity=".35" />
        <rect className="tq-cap" x={kx} y={ky} width={58} height={30} rx={4} fill="url(#tq-key)" stroke="#1b1d20" />
        <rect x={kx + 2} y={ky + 1.5} width={54} height={6} rx={3} fill="#fff" opacity=".1" />
        {lit && <rect x={kx + 22} y={ky + 3} width={14} height={3} rx={1.5} fill={COLORS[lit]} />}
        <text x={kx + 29} y={ky + 17} fontSize={9} fill="#eef1f3" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{label}</text>
        {sub && <text x={kx + 29} y={ky + 26} fontSize={6} fill="#aab2ba" textAnchor="middle" fontFamily={MONO}>{sub}</text>}
      </g>
    </Btn>
  );
  return (
    <g>
      {/* enclosure on its wall brackets */}
      <rect x={x + 30} y={y - 8} width={20} height={h + 16} fill="#4a4f55" />
      <rect x={x + w - 50} y={y - 8} width={20} height={h + 16} fill="#4a4f55" />
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={10} fill="url(#tq-enc)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={8} fill="none" stroke="#fff" strokeOpacity=".55" />
      <rect x={x} y={y + h - 18} width={w} height={18} rx={8} fill="#000" opacity=".08" />
      <rect x={x + 6} y={y + 6} width={w - 12} height={4} rx={2} fill="url(#tq-accent)" />

      {/* display */}
      <rect x={x + 14} y={y + 20} width={272} height={196} rx={8} fill="#1d2024" filter="url(#rl-plastic)" />
      <rect x={x + 20} y={y + 26} width={260} height={184} rx={3} fill="url(#tq-screen)" stroke="#000" strokeWidth={1.5} />
      {s.powered && <Screen s={s} hmi={hmi} t={t} x={x + 22} y={y + 28} enabled={enabled} toolFault={toolFault} />}
      <path d={`M${x + 20} ${y + 26} h130 l-80 184 h-50 z`} fill="#fff" opacity=".045" pointerEvents="none" />

      {/* status LEDs */}
      <g>
        {[['POWER', 'green', led(s.powered)], ['READY', 'green', led(s.powered && enabled && !toolFault && s.running)],
          ['RUN', 'blue', s.powered && t.phase === 'run' ? 'fast' : 'off'],
          ['OK', 'green', s.powered && t.phase === 'result' && okNow ? 'on' : 'off'],
          ['NOK', 'red', s.powered && t.phase === 'result' && !okNow ? 'blink' : 'off'],
          ['ALARM', 'amber', !s.powered ? 'off' : s.alarm === 'new' ? 'blink' : s.alarm ? 'on' : 'off']].map(([l, c, mode], i) => (
          <g key={l}>
            <Led x={x + 34 + i * 46} y={y + 230} r={3.6} color={c} mode={mode} title={l} />
            <text x={x + 34 + i * 46} y={y + 244} fontSize={6.5} fill="#3a3f45" textAnchor="middle" fontWeight={600} fontFamily={SANS}>{l}</text>
          </g>
        ))}
      </g>

      {/* membrane keypad */}
      <rect x={x + 14} y={y + 252} width={272} height={112} rx={6} fill="#2a2d31" filter="url(#rl-plastic)" />
      {key(x + 20, y + 258, 'PSET −', `P${pset}`, () => hmi.write('Pset', Math.max(1, pset - 1), 'Pset'))}
      {key(x + 86, y + 258, 'PSET +', `P${pset}`, () => hmi.write('Pset', Math.min(250, pset + 1), 'Pset'))}
      {key(x + 152, y + 258, 'JOB', `J${job}`, () => hmi.setpoint('JobId'))}
      {key(x + 218, y + 258, 'BATCH', `size ${s.num('BatchSize')}`, () => hmi.setpoint('BatchSize'))}
      {key(x + 20, y + 294, 'TORQUE', `${fix(s.num('TorqueTarget'), 1)} Nm`, () => hmi.setpoint('TorqueTarget'))}
      {key(x + 86, y + 294, 'ANGLE', `${s.num('AngleTarget')}°`, () => hmi.setpoint('AngleTarget'))}
      {key(x + 152, y + 294, 'CYCLE', `${fix(s.num('CycleTimeS'), 1)} s`, () => hmi.setpoint('CycleTimeS'))}
      {key(x + 218, y + 294, 'NOK %', fix(s.num('NokRate') * 100, 1), () => hmi.setpoint('NokRate'))}
      {key(x + 20, y + 330, 'START', 'station', () => hmi.cycleStart(), s.powered && s.running && /run/i.test(s.state) ? 'green' : null)}
      {key(x + 86, y + 330, 'STOP', 'to idle', () => hmi.hold('Idle'), s.powered && /idle/i.test(s.state) ? 'red' : null)}
      {key(x + 152, y + 330, 'RESET', s.active.length ? `${s.active.length} alarm` : 'alarms', () => hmi.reset(), s.powered && s.alarm ? 'amber' : null)}
      {key(x + 218, y + 330, 'TOOL', enabled ? 'enabled' : 'disabled', () => hmi.write('ToolEnabled', !enabled, 'Tool enabled'), s.powered ? (enabled ? 'green' : 'amber') : null)}

      {/* rating plate and mains switch */}
      <rect x={x + 16} y={y + 374} width={176} height={36} rx={2} fill="#f3f3f0" stroke="#9a9a96" />
      <text x={x + 22} y={y + 386} fontSize={7.5} fill="#222" fontWeight={700} fontFamily={SANS}>{id.model || 'Tightening controller'}</text>
      <text x={x + 22} y={y + 396} fontSize={6} fill="#555" fontFamily={MONO}>{id.controllerName || s.device.name} · S/N {id.serial || '—'}</text>
      <text x={x + 22} y={y + 405} fontSize={6} fill="#555" fontFamily={MONO}>{id.firmware || ''} · {s.comm.clients} client{s.comm.clients === 1 ? '' : 's'} · {fix(s.comm.rate, 1)} msg/s</text>
      <Btn onPress={() => hmi.power(!s.powered)} label={s.powered ? 'Mains switch: turn off' : 'Mains switch: turn on'}>
        <circle cx={x + 252} cy={y + 392} r={24} fill="#000" opacity=".25" />
        <circle cx={x + 252} cy={y + 390} r={23} fill="#f5c400" stroke="#a8890a" filter="url(#rl-plastic)" />
        <text x={x + 252} y={y + 372} fontSize={5.5} fill="#5a4a00" textAnchor="middle" fontWeight={700} fontFamily={SANS}>I</text>
        <text x={x + 230} y={y + 393} fontSize={5.5} fill="#5a4a00" textAnchor="middle" fontWeight={700} fontFamily={SANS}>O</text>
        <g transform={`rotate(${s.powered ? 0 : -90} ${x + 252} ${y + 390})`} style={{ transition: 'transform .25s' }}>
          <rect x={x + 246} y={y + 374} width={12} height={32} rx={5} fill="#d32f2f" stroke="#7f1212" />
          <rect x={x + 249} y={y + 377} width={3} height={22} rx={1.5} fill="#fff" opacity=".35" />
        </g>
      </Btn>

      {/* gland plate underneath: tool cable connector and the Ethernet port */}
      <rect x={x + 40} y={y + h} width={220} height={10} rx={2} fill="#7b8188" />
      <rect x={x + 214} y={y + h + 2} width={24} height={14} rx={3} fill="url(#rl-steel)" stroke="#555" />
      <g transform={`translate(${x + 60} ${y + h - 2})`}><Rj45 x={0} y={0} w={16} h={14} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} /></g>
      <path d={`M${x + 68} ${y + h + 12} C ${x + 68} ${y + h + 40}, ${x + 20} ${y + h + 30}, ${x + 8} ${y + h + 60}`} stroke="#1f5fbf" strokeWidth={4} fill="none" strokeLinecap="round" />
      {[x + 14, x + w - 14].map(sx => <Screw key={sx} x={sx} y={y + 14} r={3} />)}
    </g>
  );
}

function Screen({ s, hmi, t, x, y, enabled, toolFault }) {
  const tq = s.num('LastTorque'), ang = s.num('LastAngle');
  const tMin = s.num('TorqueMin'), tMax = s.num('TorqueMax'), aMin = s.num('AngleMin'), aMax = s.num('AngleMax');
  const tSt = String(s.tag('TorqueStatus') || ''), aSt = String(s.tag('AngleStatus') || '');
  const ok = String(s.tag('TighteningStatus')) === 'OK';
  const size = Math.max(0, s.num('BatchSize')), count = s.num('BatchCounter');
  const header = toolFault ? '#7a1d1a' : !enabled ? '#6b5212' : s.running && /run/i.test(s.state) ? '#1d5a33' : '#2b3e52';
  const vc = st => (st === 'OK' ? '#7df59a' : '#ff6b62');
  /* trace axes */
  const gx = x + 136, gy = y + 22, gw = 118, gh = 96;
  const aTop = Math.max(aMax * 1.2, ang * 1.1, 10), tTop = Math.max(tMax * 1.2, tq * 1.1, 1);
  const px = a => gx + (a / aTop) * gw, py = v => gy + gh - (v / tTop) * gh;
  const snug = ang * 0.3;
  const trace = `M${px(0)} ${py(0)} C ${px(snug * 0.5)} ${py(tq * 0.02)}, ${px(snug * 0.8)} ${py(tq * 0.06)}, ${px(snug)} ${py(tq * 0.12)} S ${px(ang * 0.85)} ${py(tq * 0.8)}, ${px(ang)} ${py(tq)} L ${px(ang + aTop * 0.02)} ${py(tq * 0.35)}`;
  const banner = t.phase === 'run' ? ['RUNDOWN', '#2b6cb0'] : toolFault ? ['TOOL FAULT', '#a32b25'] : !enabled ? ['TOOL DISABLED', '#8a6a10'] : ok ? ['OK', '#1f8a43'] : ['NOK', '#b3261e'];
  const lim = (lx, ly, label, tag, value, unit) => (
    <Btn onPress={() => hmi.setpoint(tag)} label={`Set ${label}`}>
      <rect x={lx - 2} y={ly - 7} width={56} height={10} rx={2} fill="#132430" />
      <text x={lx} y={ly} fontSize={6.5} fill="#80d8ff" fontFamily={MONO}>{label} {value}{unit} ✎</text>
    </Btn>
  );
  return (
    <g fontFamily={SANS}>
      <rect x={x} y={y} width={256} height={15} fill={header} />
      <text x={x + 5} y={y + 11} fontSize={8.5} fill="#fff" fontWeight={700}>P{s.num('Pset')} · JOB {s.num('JobId')}</text>
      <text x={x + 251} y={y + 11} fontSize={8} fill="#fff" textAnchor="end">{String(s.state).toUpperCase()} · #{s.num('TighteningId')}</text>
      {/* values */}
      <text x={x + 6} y={y + 28} fontSize={7} fill="#8fa3b3">TORQUE</text>
      <text x={x + 6} y={y + 54} fontSize={25} fill={vc(tSt)} fontWeight={700} fontFamily={MONO}>{fix(tq, 2)}</text>
      <text x={x + 108} y={y + 54} fontSize={8} fill="#8fa3b3">Nm</text>
      {lim(x + 6, y + 66, 'MIN', 'TorqueMin', fix(tMin, 1), '')}
      {lim(x + 66, y + 66, 'MAX', 'TorqueMax', fix(tMax, 1), '')}
      <text x={x + 6} y={y + 82} fontSize={7} fill="#8fa3b3">ANGLE</text>
      <text x={x + 6} y={y + 104} fontSize={20} fill={vc(aSt)} fontWeight={700} fontFamily={MONO}>{ang}°</text>
      {lim(x + 6, y + 116, 'MIN', 'AngleMin', aMin, '°')}
      {lim(x + 66, y + 116, 'MAX', 'AngleMax', aMax, '°')}
      {/* torque / angle trace with the limit window */}
      <rect x={gx} y={gy} width={gw} height={gh} fill="#08131b" stroke="#22394a" />
      {[0.25, 0.5, 0.75].map(f => <g key={f}><path d={`M${gx} ${gy + gh * f} h${gw}`} stroke="#15293a" /><path d={`M${gx + gw * f} ${gy} v${gh}`} stroke="#15293a" /></g>)}
      <rect x={px(aMin)} y={py(tMax)} width={px(aMax) - px(aMin)} height={py(tMin) - py(tMax)} fill="#3ddc67" fillOpacity=".1" stroke="#3ddc67" strokeOpacity=".7" strokeDasharray="3 2" />
      <path d={`M${gx} ${py(s.num('TorqueTarget'))} h${gw}`} stroke="#ffd60a" strokeOpacity=".45" strokeDasharray="2 3" />
      <path key={s.num('TighteningId')} d={trace} fill="none" stroke={t.phase === 'run' ? '#7cc4ff' : ok ? '#7df59a' : '#ff6b62'} strokeWidth={1.8} className="tq-draw" />
      <circle cx={px(ang)} cy={py(tq)} r={2.6} fill="#fff" />
      <text x={gx + 2} y={gy + 8} fontSize={5.5} fill="#5d7486">Nm</text>
      <text x={gx + gw - 2} y={gy + gh - 2} fontSize={5.5} fill="#5d7486" textAnchor="end">deg</text>
      {/* batch */}
      <text x={gx} y={y + 131} fontSize={7} fill="#8fa3b3">BATCH {count} / {size || '—'} · {String(s.tag('BatchStatus') || '')}</text>
      {Array.from({ length: Math.min(size, 16) }, (_, i) => {
        const st = i < count ? (t.bolts[i] || 'done') : 'open';
        const c = st === 'nok' ? '#ff6b62' : st === 'open' ? '#1b2c38' : '#3ddc67';
        return <rect key={i} x={gx + i * (gw / Math.min(size, 16))} y={y + 135} width={gw / Math.min(size, 16) - 2} height={6} rx={1} fill={c} />;
      })}
      {/* result banner */}
      <rect x={x + 4} y={y + 148} width={248} height={30} rx={3} fill={banner[1]} className={t.phase === 'result' && !ok ? 'v-blink' : undefined} />
      <text x={x + 14} y={y + 169} fontSize={17} fill="#fff" fontWeight={800} letterSpacing={1}>{banner[0]}</text>
      <text x={x + 246} y={y + 160} fontSize={7} fill="#fff" textAnchor="end" opacity=".9">VIN {String(s.tag('VIN') || '—')}</text>
      <text x={x + 246} y={y + 172} fontSize={7} fill="#fff" textAnchor="end" opacity=".9">{String(s.tag('LastResultAt') || '')}</text>
    </g>
  );
}

/* ---- the balancer, the tool cable and the nutrunner --------------------------------------------- */

const TX = 470, TY = 250; /* the nutrunner's suspension point */

function Balancer({ s }) {
  return (
    <g>
      {/* overhead aluminium rail and trolley */}
      <g filter="url(#rl-soft)">
        <rect x={340} y={16} width={300} height={16} rx={2} fill="url(#rl-alu)" />
        <rect x={340} y={22} width={300} height={3} fill="#6d737a" opacity=".6" />
        {[360, 620].map(x => <rect key={x} x={x - 5} y={6} width={10} height={12} fill="url(#rl-steel-v)" />)}
        <rect x={TX - 22} y={28} width={44} height={14} rx={3} fill="#3a3f45" />
        {[TX - 13, TX + 13].map(x => <circle key={x} cx={x} cy={30} r={5} fill="url(#rl-steel)" stroke="#444" />)}
      </g>
      {/* spring balancer */}
      <path d={`M${TX} 42 v8`} stroke="#9aa0a6" strokeWidth={3} />
      <g filter="url(#rl-shadow)">
        <rect x={TX - 26} y={50} width={52} height={62} rx={14} fill="url(#tq-accent)" filter="url(#rl-plastic)" />
      </g>
      <circle cx={TX} cy={80} r={15} fill="#2a2d31" />
      <circle cx={TX} cy={80} r={11} fill="url(#rl-steel)" />
      <g className={'v-spin' + (s.powered && s.running ? '' : ' v-paused')} style={{ '--v-dur': '9s' }}>
        <path d={`M${TX - 9} 80 h18 M${TX} 71 v18`} stroke="#55595e" strokeWidth={2} />
      </g>
      <rect x={TX - 18} y={100} width={36} height={8} rx={2} fill="#1d2023" />
      <text x={TX} y={106} fontSize={5} fill="#f5c400" textAnchor="middle" fontFamily={SANS}>2–4 kg</text>
      {/* wire rope down to the tool bail */}
      <path d={`M${TX} 112 V${TY - 12}`} stroke="#c0c6cc" strokeWidth={1.8} />
      <path d={`M${TX} 112 V${TY - 12}`} stroke="#5d636a" strokeWidth={0.6} strokeDasharray="1.2 1.6" />
      <circle cx={TX} cy={TY - 14} r={4} fill="none" stroke="#9aa0a6" strokeWidth={2} />
    </g>
  );
}

function ToolCable() {
  const d = `M${TX - 51} ${TY + 158} C ${TX - 51} ${TY + 225}, 300 ${TY + 255}, 250 ${TY + 205} S 250 ${TY + 200}, 250 ${TY + 196}`;
  return (
    <g fill="none" strokeLinecap="round">
      <path d={d} stroke="#000" strokeOpacity=".45" strokeWidth={9} />
      <path d={d} stroke="#26292d" strokeWidth={7} />
      <path d={d} stroke="#fff" strokeOpacity=".16" strokeWidth={2} transform="translate(-1 -1)" />
    </g>
  );
}

function Nutrunner({ s, t, enabled, toolFault, live }) {
  const ok = String(s.tag('TighteningStatus')) === 'OK';
  const running = t.phase === 'run';
  /* the ring LED: spinning blue during a rundown, green / red flashing on the result, amber when disabled, red on a fault */
  const ring = !s.powered ? null : running ? '#7cc4ff' : t.phase === 'result' ? (ok ? COLORS.green : COLORS.red)
    : toolFault ? COLORS.red : !enabled ? COLORS.amber : null;
  const ringCls = t.phase === 'result' ? (ok ? 'v-blink' : 'v-fast') : undefined;
  return (
    <g transform={`translate(${TX} ${TY})`}>
      <g className={running ? 'tq-shake' : undefined}>
        <g filter="url(#rl-shadow)">
          {/* suspension bail */}
          <path d="M-18 12 C -18 -14, 18 -14, 18 12" fill="none" stroke="url(#rl-steel-v)" strokeWidth={4} />
          {/* pistol grip handle with rubber overmould */}
          <path d="M-58 48 L-74 146 Q-74 156 -64 156 L-36 156 Q-28 156 -28 148 L-16 52 Z" fill="url(#tq-body)" filter="url(#rl-plastic)" />
          <path d="M-60 66 L-70 142 Q-70 150 -62 150 L-40 150 Q-33 150 -32 143 L-24 66 Z" fill="url(#rl-rubber)" />
          {Array.from({ length: 7 }, (_, i) => <path key={i} d={`M${-66 + i * 0.4} ${78 + i * 10} h${30 - i * 0.6}`} stroke="#000" strokeOpacity=".35" strokeWidth={1.2} />)}
          {/* trigger */}
          <path d={running ? 'M-14 60 q8 10 2 26 l-6 -2 q2 -12 -2 -22 z' : 'M-14 60 q14 10 8 28 l-6 -2 q2 -14 -8 -24 z'} fill="url(#tq-accent)" />
          {/* motor housing */}
          <rect x={-80} y={8} width={146} height={46} rx={14} fill="url(#tq-body)" filter="url(#rl-plastic)" />
          <rect x={-74} y={12} width={128} height={7} rx={3.5} fill="#fff" opacity=".12" />
          <Vents x={-70} y={24} w={30} n={5} gap={5} color="#0b0c0e" />
          <rect x={-30} y={22} width={46} height={18} rx={3} fill="url(#tq-accent)" />
          <text x={-7} y={34} fontSize={7} fill="#3a2600" textAnchor="middle" fontWeight={800} fontFamily={SANS}>DC·TQ</text>
          {/* ring LED band */}
          <rect x={24} y={7} width={10} height={48} rx={3} fill="#1a1c1f" />
          {ring && (
            <g className={ringCls}>
              <rect x={20} y={2} width={18} height={58} rx={6} fill={ring} opacity=".35" filter="url(#rl-glow)" />
              <rect x={24} y={7} width={10} height={48} rx={3} fill={ring} />
            </g>
          )}
          {running && <path d="M29 9 V53" stroke="#fff" strokeWidth={6} strokeDasharray="6 10" className="v-belt" style={{ '--v-dur': '.35s' }} opacity=".7" />}
          <rect x={25.5} y={9} width={2} height={44} rx={1} fill="#fff" opacity=".35" />
          {/* gear head and output */}
          <path d="M66 14 L104 20 L104 42 L66 48 Z" fill="url(#rl-alu)" filter="url(#rl-brushed)" />
          <path d="M66 14 L104 20 L104 24 L66 20 Z" fill="#fff" opacity=".25" />
          <rect x={104} y={24} width={10} height={14} fill="url(#rl-steel)" />
          {/* socket: the flats stream past while it spins */}
          <rect x={114} y={20} width={30} height={22} rx={2} fill="url(#rl-steel)" stroke="#5b6168" />
          <clipPath id="tq-socket"><rect x={114} y={20} width={30} height={22} rx={2} /></clipPath>
          <g clipPath="url(#tq-socket)">
            <path d="M129 16 V46" stroke="#4b5157" strokeWidth={30} strokeDasharray="3 5" className={'v-belt' + (running ? '' : ' v-paused')} style={{ '--v-dur': '.25s' }} opacity=".35" />
            <rect x={114} y={20} width={30} height={5} fill="#fff" opacity=".35" />
          </g>
          {running && [0, 1, 2].map(i => <path key={i} d={`M${148 + i * 4} ${18 - i * 2} q6 13 0 26`} fill="none" stroke="#cfe8ff" strokeOpacity={0.6 - i * 0.18} strokeWidth={1.4} />)}
          {/* forward / reverse rocker */}
          <rect x={-22} y={50} width={12} height={6} rx={2} fill="#1b1d20" />
          <rect x={-22} y={50} width={6} height={6} rx={2} fill="#777" />
        </g>
      </g>
      <text x={10} y={92} fontSize={8} fill="#9aa0a6" fontFamily={SANS}>Nutrunner · {enabled ? (live ? 'ready' : 'idle') : 'disabled'}</text>
    </g>
  );
}

/* ---- the workpiece: a wheel hub with its bolt circle ------------------------------------------- */

function Hub({ s, t }) {
  const cx = 795, cy = 228;
  const size = Math.max(1, Math.min(12, s.num('BatchSize') || 1));
  const count = s.num('BatchCounter');
  const next = count >= size ? 0 : count;
  const running = t.phase === 'run';
  return (
    <g>
      {/* fixture stand */}
      <g filter="url(#rl-shadow)">
        <rect x={cx - 22} y={cy + 100} width={44} height={128} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" />
        <rect x={cx - 90} y={cy + 222} width={180} height={16} rx={3} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
        <rect x={cx - 140} y={cy - 140} width={280} height={250} rx={10} fill="#3b4046" />
      </g>
      <rect x={cx - 136} y={cy - 136} width={272} height={242} rx={8} fill="none" stroke="#596068" />
      {[[-126, -126], [126, -126], [-126, 96], [126, 96]].map(([dx, dy]) => <Screw key={dx + ':' + dy} x={cx + dx} y={cy + dy} r={3.4} />)}
      {/* brake disc and hub */}
      <circle cx={cx + 4} cy={cy + 6} r={118} fill="#000" opacity=".35" filter="url(#rl-glow)" />
      <circle cx={cx} cy={cy} r={116} fill="url(#tq-disc)" filter="url(#rl-brushed)" />
      {Array.from({ length: 4 }, (_, i) => <circle key={i} cx={cx} cy={cy} r={100 - i * 4} fill="none" stroke="#fff" strokeOpacity=".08" />)}
      {Array.from({ length: 18 }, (_, i) => {
        const a = (i / 18) * Math.PI * 2;
        return <circle key={i} cx={cx + Math.cos(a) * 104} cy={cy + Math.sin(a) * 104} r={3} fill="#4b5157" />;
      })}
      <circle cx={cx} cy={cy} r={88} fill="url(#tq-hub)" stroke="#2a2e33" strokeWidth={2} />
      <circle cx={cx} cy={cy} r={84} fill="none" stroke="#fff" strokeOpacity=".12" />
      <circle cx={cx} cy={cy} r={30} fill="url(#rl-steel)" stroke="#3a3f45" strokeWidth={2} />
      <circle cx={cx} cy={cy} r={20} fill="#2a2e33" />
      <circle cx={cx - 6} cy={cy - 6} r={7} fill="#fff" opacity=".12" />
      {/* bolts */}
      {Array.from({ length: size }, (_, i) => {
        const a = -Math.PI / 2 + (i / size) * Math.PI * 2;
        const bx = cx + Math.cos(a) * 60, by = cy + Math.sin(a) * 60;
        const beingRun = running && i === count - 1;
        const st = beingRun ? 'run' : i < count ? (t.bolts[i] || 'done') : 'open';
        return <Bolt key={i} x={bx} y={by} st={st} isNext={!running && i === next && s.powered && s.running} n={i + 1} />;
      })}
      <text x={cx} y={cy - 150} fontSize={9} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>Wheel hub · {count} of {s.num('BatchSize')} tightened</text>
      {/* VIN plate on the fixture */}
      <rect x={cx - 82} y={cy + 118} width={164} height={22} rx={2} fill="#f3f3f0" stroke="#9a9a96" />
      <text x={cx} y={cy + 128} fontSize={6} fill="#555" textAnchor="middle" fontFamily={SANS}>VIN · Pset {s.num('Pset')} · Job {s.num('JobId')}</text>
      <text x={cx} y={cy + 137} fontSize={8} fill="#111" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{String(s.tag('VIN') || '—')}</text>
    </g>
  );
}

function Bolt({ x, y, st, isNext, n }) {
  const hex = r => Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 6 + i * Math.PI / 3; return `${x + Math.cos(a) * r},${y + Math.sin(a) * r}`; }).join(' ');
  const mark = st === 'ok' ? COLORS.green : st === 'nok' ? COLORS.red : st === 'done' ? '#c8ccd0' : null;
  return (
    <g>
      <title>{`Bolt ${n}: ${{ open: 'not tightened', run: 'tightening', ok: 'OK', nok: 'NOK', done: 'tightened' }[st]}`}</title>
      {st === 'open' && (
        <g>
          <circle cx={x} cy={y} r={9.5} fill="#2a2e33" />
          <circle cx={x} cy={y} r={7} fill="url(#rl-steel)" />
          {[2, 4, 6].map(r => <circle key={r} cx={x} cy={y} r={r} fill="none" stroke="#5b6168" strokeWidth={0.8} />)}
        </g>
      )}
      {st !== 'open' && st !== 'run' && (
        <g filter="url(#rl-soft)">
          <circle cx={x} cy={y} r={14} fill="url(#rl-steel)" stroke="#555" />
          <polygon points={hex(11.5)} fill="url(#tq-nut)" stroke="#4b5157" />
          <circle cx={x} cy={y} r={4} fill="#5b6168" />
          <path d={`M${x + 3} ${y - 11} l4 7`} stroke={mark} strokeWidth={3} strokeLinecap="round" />
          {st === 'nok' && <path d={`M${x - 5} ${y - 5} l10 10 M${x + 5} ${y - 5} l-10 10`} stroke={COLORS.red} strokeWidth={2.4} strokeLinecap="round" />}
        </g>
      )}
      {st === 'run' && (
        <g>
          <circle cx={x} cy={y} r={19} fill="#7cc4ff" opacity=".35" filter="url(#rl-glow)" />
          <circle cx={x} cy={y} r={16} fill="url(#rl-steel)" stroke="#3a3f45" strokeWidth={2} />
          <g className="v-spin" style={{ '--v-dur': '.3s' }}>
            <polygon points={hex(11)} fill="#2a2e33" />
            <path d={`M${x - 10} ${y} h20`} stroke="#9aa0a6" strokeWidth={2} />
          </g>
        </g>
      )}
      {isNext && (
        <g className="v-spin" style={{ '--v-dur': '6s' }}>
          <circle cx={x} cy={y} r={17} fill="none" stroke={COLORS.amber} strokeWidth={2} strokeDasharray="5 4" />
        </g>
      )}
    </g>
  );
}

/* ---- readouts and the recent results ------------------------------------------------------------ */

function Strip({ s, t }) {
  const y = 492;
  const okN = s.num('OkCount'), nokN = s.num('NokCount');
  const fpy = okN + nokN ? (okN / (okN + nokN)) * 100 : 0;
  const tSt = String(s.tag('TorqueStatus') || ''), aSt = String(s.tag('AngleStatus') || '');
  const alarm = s.active[0];
  return (
    <g>
      <Readout x={340} y={y} label="Last torque" value={fix(s.num('LastTorque'), 2)} unit={`Nm · ${tSt}`} w={112} tone={tSt && tSt !== 'OK' ? 'bad' : undefined} />
      <Readout x={458} y={y} label="Last angle" value={s.num('LastAngle')} unit={`° · ${aSt}`} w={92} tone={aSt && aSt !== 'OK' ? 'bad' : undefined} />
      <Readout x={556} y={y} label="OK / NOK" value={okN} unit={`/ ${nokN}`} w={110} />
      <Readout x={672} y={y} label="First-pass yield" value={fix(fpy, 1)} unit="%" w={92} tone={fpy < 95 ? 'warn' : undefined} />
      <Readout x={770} y={y} label="Cycle" value={fix(s.num('CycleTimeS'), 1)} unit="s" w={70} />
      <Readout x={846} y={y} label="Tightening id" value={s.num('TighteningId')} w={96} />
      {/* last results, newest first, from this page's session */}
      <text x={340} y={y + 46} fontSize={7.5} fill="#9aa0a6" fontFamily={SANS}>Recent tightenings{t.hist.length ? '' : ' · waiting for the next rundown'}</text>
      {t.hist.map((r, i) => (
        <g key={r.id} transform={`translate(${340 + i * 43} ${y + 51})`}>
          <title>{`#${r.id} bolt ${r.pos}: ${r.ok ? 'OK' : 'NOK'} ${fix(r.torque, 2)} Nm ${r.angle}°`}</title>
          <rect width={40} height={24} rx={3} fill={r.ok ? '#123d22' : '#4a1512'} stroke={r.ok ? '#2e8a4c' : COLORS.red} />
          <text x={20} y={10} fontSize={7.5} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{fix(r.torque, 1)}</text>
          <text x={20} y={19} fontSize={6} fill="#cfd8dc" textAnchor="middle" fontFamily={MONO}>{r.angle}° · B{r.pos}</text>
        </g>
      ))}
      {alarm && (
        <g>
          <rect x={24} y={y + 86} width={316} height={20} rx={3} fill="#3d1a18" stroke={COLORS.red} className={s.alarm === 'new' ? 'v-blink' : undefined} />
          <text x={32} y={y + 99} fontSize={8.5} fill="#ffb3b1" fontFamily={SANS}>{alarm.code || alarm.id}: {String(alarm.text || '').slice(0, 44)}{s.active.length > 1 ? ` (+${s.active.length - 1})` : ''}</text>
        </g>
      )}
    </g>
  );
}
