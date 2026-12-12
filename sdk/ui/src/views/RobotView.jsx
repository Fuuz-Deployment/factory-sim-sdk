/*
 * RobotView.jsx — the modbus-fanuc-robot simulator: the robot controller cabinet, the arm in its cell
 * (drawn side-on from the live joint angles), and a teach pendant you can use:
 *   +% / -%   step the general override (1-5 %, then 5 % steps to 100 %), written to the Override tag
 *   HOLD      pauses the program (Paused); FWD / cabinet CYCLE START resumes it
 *   RESET     acknowledges and clears alarms
 *   E-stops   the pendant's raises SRVO-002, the cabinet's SRVO-001; press again to release
 * Original illustration; no vendor artwork.
 */
import React from 'react';
import { ViewStyles, RealDefs, Led, LedRow, StackLight, Screw, Vents, COLORS, fix } from './parts.jsx';
import { Btn } from './panel.jsx';
import RobotArm from './RobotArm.jsx';
import { led } from './signals.js';

const W = 1000, H = 620;
const STEPS = [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];

export default function RobotView({ s, hmi, state }) {
  const ov = s.num('Override') || 100;
  const step = dir => {
    const i = STEPS.findIndex(v => v >= ov);
    const next = STEPS[Math.max(0, Math.min(STEPS.length - 1, (i < 0 ? STEPS.length - 1 : i) + dir))];
    hmi.write('Override', next, 'Override %');
  };
  const tpEstop = s.active.some(a => a.id === 'SRVO_002');
  const cabEstop = s.active.some(a => a.id === 'SRVO_001');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label="Robot controller, robot cell and teach pendant, live" style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="rb-yellow" x1="0" x2="1"><stop offset="0" stopColor="#ffd84a" /><stop offset=".5" stopColor="#f2c200" /><stop offset="1" stopColor="#b58f00" /></linearGradient>
        <linearGradient id="rb-cab" x1="0" x2="1"><stop offset="0" stopColor="#5a5f66" /><stop offset=".5" stopColor="#474b51" /><stop offset="1" stopColor="#33363b" /></linearGradient>
        <linearGradient id="rb-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2a2e33" /><stop offset="1" stopColor="#1b1e22" /></linearGradient>
        <linearGradient id="rb-tp" x1="0" x2="1"><stop offset="0" stopColor="#e9eaec" /><stop offset=".5" stopColor="#d4d6d9" /><stop offset="1" stopColor="#b9bcc0" /></linearGradient>
      </defs>
      <Cabinet s={s} hmi={hmi} estop={cabEstop} />
      <Cell s={s} />
      <Pendant s={s} hmi={hmi} ov={ov} step={step} estop={tpEstop} state={state} />
    </svg>
  );
}

function Cabinet({ s, hmi, estop }) {
  const x = 20, y = 30, w = 200, h = 470;
  const id = s.device.identity || {};
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={6} fill="url(#rb-cab)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 8} y={y + 8} width={w - 16} height={h - 16} rx={4} fill="none" stroke="#000" strokeOpacity=".35" />
      <rect x={x + 20} y={y + 20} width={w - 40} height={150} rx={4} fill="#d8dadd" filter="url(#rl-plastic)" />
      <text x={x + w / 2} y={y + 36} fontSize={9} fill="#333" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">{id.controller || 'Robot controller'}</text>
      <text x={x + w / 2} y={y + 47} fontSize={7} fill="#555" textAnchor="middle" fontFamily="Roboto, sans-serif">{id.robotModel || ''} · {id.software || ''}</text>
      <Btn onPress={() => hmi.estop(estop, 'SRVO_001')} label={estop ? 'Cabinet E-stop pressed: click to release' : 'Cabinet emergency stop'}>
        <circle cx={x + 58} cy={y + 92} r={24} fill="url(#pn-collar-r)" stroke="#a8890a" />
        <circle cx={x + 58} cy={y + 94} r={estop ? 13 : 16} fill="#d32f2f" stroke="#6f0f0f" className={estop ? 'v-blink' : undefined} />
        <text x={x + 58} y={y + 128} fontSize={6.5} fill="#333" textAnchor="middle" fontFamily="Roboto, sans-serif">EMERGENCY STOP</text>
      </Btn>
      <Btn onPress={hmi.cycleStart} label="Cycle start">
        <circle cx={x + 140} cy={y + 80} r={14} fill="url(#rl-steel)" stroke="#555" />
        <Led x={x + 140} y={y + 80} r={10} color="green" mode={s.powered && s.running && /run/i.test(s.state) ? 'on' : 'off'} />
        <text x={x + 140} y={y + 104} fontSize={6.5} fill="#333" textAnchor="middle" fontFamily="Roboto, sans-serif">CYCLE START</text>
      </Btn>
      <LedRow x={x + 120} y={y + 122} r={3} gap={12} fontSize={6.5} labelColor="#333" items={[
        { label: 'FAULT', color: 'red', mode: s.fault || /fault/i.test(s.state) ? 'blink' : 'off' },
        { label: 'POWER', color: 'white', mode: led(s.powered) }
      ]} />
      {/* mode switch: AUTO */}
      <circle cx={x + 58} cy={y + 150} r={9} fill="#222" stroke="#888" /><rect x={x + 56} y={y + 141} width={4} height={10} fill="#c9a227" transform={`rotate(40 ${x + 58} ${y + 150})`} />
      <text x={x + 76} y={y + 153} fontSize={6} fill="#333" fontFamily="Roboto, sans-serif">AUTO</text>
      {/* main breaker */}
      <rect x={x + 70} y={y + 200} width={60} height={90} rx={6} fill="#26292d" stroke="#000" />
      <rect x={x + 92} y={y + (s.powered ? 210 : 250)} width={16} height={34} rx={3} fill="url(#rb-yellow)" style={{ transition: 'y .3s' }} />
      <text x={x + 100} y={y + 304} fontSize={7} fill="#ddd" textAnchor="middle" fontFamily="Roboto, sans-serif">{s.powered ? 'ON' : 'OFF'}</text>
      <Vents x={x + 30} y={y + 330} w={w - 60} n={18} gap={6} color="#2a2d31" />
      <radialGradient id="pn-collar-r" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#ffe866" /><stop offset=".7" stopColor="#f5c400" /><stop offset="1" stopColor="#b38f00" /></radialGradient>
    </g>
  );
}

/* the cell: fence, concrete floor, fixture, and the arm (RobotArm) driven by the live joints */
function Cell({ s }) {
  const x0 = 240, y0 = 30, w = 400, h = 470;
  const base = [x0 + 120, y0 + 372];
  const line = s.num('Prg_Line');
  const grip = line >= 4 && line < 7;
  const busy = s.bool('UO_BUSY');
  const faulted = s.bool('UO_FAULT') || /fault/i.test(s.state);
  return (
    <g>
      <defs>
        <linearGradient id="rc-wall" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3a4048" /><stop offset="1" stopColor="#2a2f35" /></linearGradient>
        <linearGradient id="rc-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#6b6e70" /><stop offset="1" stopColor="#4a4d50" /></linearGradient>
        <pattern id="rc-mesh" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 0 L10 10 M10 0 L0 10" stroke="#8a9098" strokeWidth=".6" opacity=".5" /></pattern>
      </defs>
      <clipPath id="rc-clip"><rect x={x0} y={y0} width={w} height={h} rx={6} /></clipPath>
      <g clipPath="url(#rc-clip)">
        <rect x={x0} y={y0} width={w} height={h} fill="url(#rc-wall)" />
        {/* fence panels: posts and mesh */}
        {[0, 1, 2, 3].map(i => (
          <g key={i}>
            <rect x={x0 + 8 + i * 98} y={y0 + 40} width={92} height={300} fill="url(#rc-mesh)" />
            <rect x={x0 + 8 + i * 98} y={y0 + 40} width={92} height={300} fill="none" stroke="#c9a400" strokeWidth={3} />
          </g>
        ))}
        {/* concrete floor with a perspective edge and hazard border */}
        <path d={`M${x0} ${y0 + 340} L${x0 + w} ${y0 + 340} L${x0 + w} ${y0 + h} L${x0} ${y0 + h} Z`} fill="url(#rc-floor)" filter="url(#rl-zinc)" />
        <rect x={x0} y={y0 + 340} width={w} height={3} fill="#000" opacity=".35" />
        {Array.from({ length: 24 }, (_, i) => <path key={i} d={`M${x0 + i * 18} ${y0 + h - 4} l12 -12 h8 l-12 12 z`} fill="#ffd60a" opacity=".85" />)}
        <rect x={x0} y={y0 + h - 16} width={w} height={2} fill="#1b1b1b" opacity=".4" />
        {/* fixture with part (part shown when the gripper is open = waiting for pick) */}
        <g filter="url(#rl-shadow)">
          <rect x={x0 + 280} y={y0 + 300} width={100} height={70} rx={3} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
          <rect x={x0 + 286} y={y0 + 370} width={8} height={30} fill="url(#rl-steel-v)" /><rect x={x0 + 366} y={y0 + 370} width={8} height={30} fill="url(#rl-steel-v)" />
        </g>
        {!grip && <rect x={x0 + 300} y={y0 + 286} width={60} height={14} rx={2} fill="#7d8b99" stroke="#4a5561" />}
        <RobotArm s={s} base={base} grip={grip} carrying={grip} />
        <StackLight x={x0 + w - 36} y={y0 + 48} stack={s.stack} w={20} seg={20} />
      </g>
      <rect x={x0} y={y0} width={w} height={h} rx={6} fill="none" stroke="#33373c" />
      <text x={x0 + 12} y={y0 + 20} fontSize={9} fill="#d0d4d8" fontFamily="Roboto, sans-serif">{s.device.description || 'Robot cell'} · {s.state} · {s.tag('Prg_Name') || ''}</text>
      {faulted && <text x={x0 + 12} y={y0 + 36} fontSize={11} fill={COLORS.red} fontFamily="Roboto, sans-serif" className="v-blink">{s.tag('Alm_Active') || 'FAULT'}</text>}
      {!faulted && busy && <text x={x0 + 12} y={y0 + 36} fontSize={9} fill="#d0d4d8" fontFamily="Roboto, sans-serif">Moving at {fix(s.num('Override'), 0)} % override</text>}
      {!s.powered && <rect x={x0} y={y0} width={w} height={h} rx={6} fill="#000" opacity={0.45} />}
    </g>
  );
}

/* the teach pendant: screen, override keys, HOLD / FWD / RESET, E-stop and enable switch */
function Pendant({ s, hmi, ov, step, estop }) {
  const x = 660, y = 14, w = 324, h = 590;
  const status = ['ABORTED', 'PAUSED', 'RUNNING'][s.num('Prg_Status')] || String(s.state).toUpperCase();
  const key = (kx, ky, label, onPress, opts = {}) => {
    const body = (
      <g>
        <rect x={kx} y={ky + 1.5} width={opts.w || 44} height={opts.h || 24} rx={4} fill="#000" opacity=".3" />
        <rect x={kx} y={ky} width={opts.w || 44} height={opts.h || 24} rx={4} fill={opts.fill || 'url(#pt-key)'} stroke="#6b7076" />
        <rect x={kx + 2} y={ky + 2} width={(opts.w || 44) - 4} height={6} rx={3} fill="#fff" opacity=".35" />
        <text x={kx + (opts.w || 44) / 2} y={ky + (opts.h || 24) / 2 + 3} fontSize={opts.fs || 7.5} fill={opts.ink || '#1b1b1b'} textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">{label}</text>
      </g>
    );
    return onPress ? <Btn key={label + kx + ky} onPress={onPress} label={opts.title || label}>{body}</Btn> : <g key={label + kx + ky} opacity=".85">{body}</g>;
  };
  const pos = ['X', 'Y', 'Z', 'W', 'P', 'R'].map(a => [a, s.num('Pos_' + a)]);
  const jnt = [1, 2, 3, 4, 5, 6].map(j => ['J' + j, s.num('Pos_J' + j)]);
  const prog = String(s.tag('Prg_Name') || 'PNS0001');
  const line = s.num('Prg_Line');
  const listing = ['J PR[1:HOME] 100% FINE', 'L P[1] 1500mm/sec CNT50', 'L P[2] 800mm/sec FINE', 'CALL GRIP_CLOSE', 'L P[3] 1500mm/sec CNT100', 'L P[4] 500mm/sec FINE', 'CALL GRIP_OPEN', 'J PR[1:HOME] 100% FINE'];
  return (
    <g>
      <defs>
        <linearGradient id="pt-key" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f6f6f6" /><stop offset="1" stopColor="#c9ccd0" /></linearGradient>
        <linearGradient id="pt-key-y" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffe066" /><stop offset="1" stopColor="#e0a800" /></linearGradient>
        <linearGradient id="pt-key-b" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#6fb3ff" /><stop offset="1" stopColor="#1f6fd1" /></linearGradient>
      </defs>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={26} fill="url(#rb-tp)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 6} y={y + 6} width={w - 12} height={h - 12} rx={22} fill="none" stroke="#fff" strokeOpacity=".6" />
      {/* enable switch and E-stop on the top edge */}
      <rect x={x + 26} y={y + 16} width={50} height={20} rx={10} fill="#2d3035" />
      <circle cx={x + (s.bool('UO_TPENBL') ? 64 : 38)} cy={y + 26} r={8} fill="url(#rl-steel)" />
      <text x={x + 51} y={y + 46} fontSize={6.5} fill="#333" textAnchor="middle" fontFamily="Roboto, sans-serif">{s.bool('UO_TPENBL') ? 'ON' : 'OFF'}</text>
      <Btn onPress={() => hmi.estop(estop, 'SRVO_002')} label={estop ? 'Pendant E-stop pressed: click to release' : 'Pendant emergency stop'}>
        <circle cx={x + w - 46} cy={y + 32} r={22} fill="#ffd60a" stroke="#a8890a" />
        <circle cx={x + w - 46} cy={y + 34} r={estop ? 12 : 15} fill="#d32f2f" stroke="#6f0f0f" className={estop ? 'v-blink' : undefined} />
      </Btn>
      {/* screen */}
      <rect x={x + 20} y={y + 60} width={w - 40} height={230} rx={4} fill="#111" />
      <rect x={x + 26} y={y + 66} width={w - 52} height={218} fill={s.powered ? '#f4f6f8' : '#0b0c0d'} />
      {s.powered && (
        <g fontFamily="Roboto, sans-serif">
          <rect x={x + 26} y={y + 66} width={w - 52} height={18} fill={s.fault || /fault/i.test(s.state) ? '#c62828' : '#1e5aa8'} />
          <text x={x + 30} y={y + 79} fontSize={9} fill="#fff" fontWeight={700}>{prog} LINE {line}</text>
          <text x={x + w - 30} y={y + 79} fontSize={9} fill="#fff" textAnchor="end" fontWeight={700}>AUTO {status} {fix(ov, 0)}%</text>
          {s.tag('Alm_Active')
            ? <text x={x + 30} y={y + 96} fontSize={8} fill="#c62828" className="v-blink">{String(s.tag('Alm_Active')).slice(0, 44)}</text>
            : <text x={x + 30} y={y + 96} fontSize={8} fill="#555">{prog}</text>}
          {listing.map((l, i) => (
            <g key={i}>
              {i + 1 === line && <rect x={x + 28} y={y + 101 + i * 12} width={w - 56} height={11} fill="#ffe082" />}
              <text x={x + 32} y={y + 110 + i * 12} fontSize={8} fill="#222" fontFamily='"Roboto Mono", monospace'>{String(i + 1).padStart(2, ' ')}: {l}</text>
            </g>
          ))}
          <line x1={x + 28} y1={y + 202} x2={x + w - 28} y2={y + 202} stroke="#ccc" />
          {pos.map(([a, v], i) => <text key={a} x={x + 32 + (i % 3) * 88} y={y + 216 + Math.floor(i / 3) * 12} fontSize={8} fill="#222" fontFamily='"Roboto Mono", monospace'>{a} {fix(v, 1).padStart(8, ' ')}</text>)}
          {jnt.map(([a, v], i) => <text key={a} x={x + 32 + (i % 3) * 88} y={y + 244 + Math.floor(i / 3) * 12} fontSize={8} fill="#555" fontFamily='"Roboto Mono", monospace'>{a} {fix(v, 1).padStart(7, ' ')}</text>)}
          <rect x={x + 28} y={y + 266} width={w - 56} height={14} fill="#e3e7eb" />
          {['[ TYPE ]', 'POINT', 'TOUCHUP', '>'].map((f, i) => <text key={f} x={x + 46 + i * 66} y={y + 276} fontSize={7.5} fill="#333" textAnchor="middle">{f}</text>)}
        </g>
      )}
      {/* keys */}
      {['SELECT', 'EDIT', 'DATA', 'FCTN'].map((k, i) => key(x + 24 + i * 70, y + 304, k, null, { w: 60 }))}
      {key(x + 24, y + 336, 'RESET', hmi.reset, { w: 60, fill: 'url(#pt-key-y)', title: 'RESET: acknowledge and clear alarms' })}
      {key(x + 94, y + 336, 'BACK', null, { w: 60 })}
      {key(x + 164, y + 336, 'ITEM', null, { w: 60 })}
      {key(x + 234, y + 336, 'ENTER', null, { w: 60 })}
      {key(x + 24, y + 368, 'SHIFT', null, { w: 60, fill: 'url(#pt-key-b)', ink: '#fff' })}
      {key(x + 94, y + 368, 'HOLD', () => hmi.hold('Paused'), { w: 60, fill: 'url(#pt-key-y)', title: 'HOLD: pause the program' })}
      {key(x + 164, y + 368, 'STEP', null, { w: 60 })}
      {key(x + 234, y + 368, 'FWD', hmi.cycleStart, { w: 60, fill: 'url(#pt-key-y)', title: 'FWD: resume the program' })}
      {/* override */}
      <rect x={x + 22} y={y + 404} width={w - 44} height={54} rx={8} fill="#2d3035" />
      {key(x + 32, y + 414, '-%', () => step(-1), { w: 70, h: 34, fs: 13, fill: 'url(#pt-key-b)', ink: '#fff', title: 'Override down' })}
      <text x={x + w / 2} y={y + 433} fontSize={18} fill="#ffe082" textAnchor="middle" fontWeight={700} fontFamily='"Roboto Mono", monospace'>{fix(ov, 0)}%</text>
      <text x={x + w / 2} y={y + 448} fontSize={7} fill="#bbb" textAnchor="middle" fontFamily="Roboto, sans-serif">OVERRIDE</text>
      {key(x + w - 102, y + 414, '+%', () => step(1), { w: 70, h: 34, fs: 13, fill: 'url(#pt-key-b)', ink: '#fff', title: 'Override up' })}
      {/* jog keys (shown) */}
      {['-X', '+X', '-Y', '+Y', '-Z', '+Z', '-W', '+W', '-P', '+P', '-R', '+R'].map((k, i) => key(x + 24 + (i % 4) * 70, y + 470 + Math.floor(i / 4) * 32, k, null, { w: 60 }))}
      {!s.powered && <rect x={x + 26} y={y + 66} width={w - 52} height={218} fill="#000" />}
    </g>
  );
}
