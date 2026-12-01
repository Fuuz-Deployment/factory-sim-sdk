/*
 * I3xView.jsx — the i3x-packaging simulator: a bottling line (filler, capper, inspector, labeller,
 * case packer, palletiser) whose data an edge server publishes through the CESMII i3X API.
 * Top: the edge server on its plate, the compressed-air header and the line's andon board; bottom: the
 * line itself, bottles and cases moving at each machine's live speed and pausing when it stops.
 * Original line art in the rough form factor of the equipment; every value comes from live sim state.
 *
 *   line        LineState, LineSku, LineOrder, LineActualRate / LinePlannedRate, LineOee + A/P/Q, LineGood / LineTotal
 *   machines    <M>State, <M>Speed, <M>DriveRunning, counts; FillerBowlLevel, FillerFillVolume, CapperTorque,
 *               CapperChuteLow, InspectorFillHeight, LabelerRollRemaining, LabelerGlueTemp, CasePackerRate,
 *               PalletizerLayer, PalletizerPallets, PalletizerFilm; AirPressure, AirFlow
 * Interactive (through hmi): Filler speed setpoint (the one writable tag) on the andon board, the filler
 * and the operator panel; START / STOP / RESET / E-stop on the operator panel.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ViewStyles, RealDefs, Duct, DinRail, Led, LedRow, Rj45, Display, Screw, Vents, Belt, Readout, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { OperatorPanel, Btn } from './panel.jsx';

const W = 1000, H = 640;
const MONO = '"Roboto Mono", ui-monospace, monospace';
const SANS = 'Roboto, sans-serif';
const Y0 = 346;          /* top of the line band */
const BELT = Y0 + 206;   /* top of the bottle conveyor */
const FLOOR = Y0 + 252;  /* floor line under the machines */

/* a short pulse whenever a counter goes up */
function usePulse(value, ms = 500) {
  const last = useRef(value);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (value > last.current) { setOn(true); const t = setTimeout(() => setOn(false), ms); last.current = value; return () => clearTimeout(t); }
    last.current = value;
    return undefined;
  }, [value, ms]);
  return on;
}

const dur = rate => `${Math.max(0.3, Math.min(3, 180 / Math.max(rate, 1)))}s`;

/* a machine's condition from its state string and drive */
function machine(s, key, alarmIds = []) {
  const st = String(s.tag(`${key}State`) || '');
  const speed = Math.max(0, s.num(`${key}Speed`));
  const alarm = s.active.some(a => alarmIds.includes(a.id));
  const fault = alarm || /fault|jam|error|abort/i.test(st);
  const drive = s.tag(`${key}DriveRunning`);
  const running = /run|execute/i.test(st);   /* PackML: Execute is producing */
  const run = s.powered && s.running && (drive === undefined ? running : !!drive) && speed >= 1;
  const color = fault ? 'red' : running ? 'green' : /stop|idle|off|complete/i.test(st) ? 'blue' : 'amber';
  const mode = !s.powered ? 'off' : fault ? 'blink' : 'on';
  return { st, speed, run, fault, color, mode };
}

export default function I3xView({ s, hmi }) {
  const id = s.device.identity || {};
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${s.device.description || 'Packaging line'} and its i3X edge server, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="i3-plate" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#d4d8dc" /><stop offset=".6" stopColor="#b9bec3" /><stop offset="1" stopColor="#a7acb1" /></linearGradient>
        <linearGradient id="i3-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#262a2e" /><stop offset=".78" stopColor="#1d2023" /><stop offset=".78" stopColor="#3a3e43" /><stop offset="1" stopColor="#2a2d31" /></linearGradient>
        <linearGradient id="i3-fins" x1="0" x2="1"><stop offset="0" stopColor="#9aa1a8" /><stop offset=".5" stopColor="#d8dce0" /><stop offset="1" stopColor="#8a9198" /></linearGradient>
        <linearGradient id="i3-front" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3b3f44" /><stop offset="1" stopColor="#24272b" /></linearGradient>
        <linearGradient id="i3-case" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#d9b47a" /><stop offset=".5" stopColor="#c49a5c" /><stop offset="1" stopColor="#9c7640" /></linearGradient>
        <linearGradient id="i3-wood" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#c8a26a" /><stop offset="1" stopColor="#8f6b3a" /></linearGradient>
        <linearGradient id="i3-tank" x1="0" x2="1"><stop offset="0" stopColor="#8d949b" /><stop offset=".35" stopColor="#e3e7ea" /><stop offset=".6" stopColor="#b0b7bd" /><stop offset="1" stopColor="#7a8188" /></linearGradient>
        <linearGradient id="i3-board" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#0c1218" /><stop offset="1" stopColor="#06090c" /></linearGradient>
        <linearGradient id="i3-film" x1="0" x2="1"><stop offset="0" stopColor="#9fb2c2" /><stop offset=".4" stopColor="#eef4f8" /><stop offset="1" stopColor="#8fa3b4" /></linearGradient>
        <linearGradient id="i3-pipe" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7fb2e8" /><stop offset=".45" stopColor="#2f6fb7" /><stop offset="1" stopColor="#1d4a7f" /></linearGradient>
      </defs>
      <style>{`
        .i3-bob { animation: i3-bob var(--v-dur, 3s) ease-in-out infinite; }
        @keyframes i3-bob { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(34px) } }
        .i3-scan { animation: i3-scan .9s ease-in-out infinite alternate; }
        @keyframes i3-scan { from { transform: translateY(0) } to { transform: translateY(26px) } }
        .i3-line:hover rect { fill: #1b2a33 }
        @media (prefers-reduced-motion: reduce) { .i3-bob, .i3-scan { animation: none } }
      `}</style>

      <EdgeServer s={s} id={id} />
      <AirHeader s={s} />
      <Andon s={s} hmi={hmi} />
      <OperatorPanel s={s} hmi={hmi} x={732} y={14} title={s.device.name}
        estopActive={s.active.some(a => a.id === 'ESTOP')} alarmText={s.active.length ? s.active.map(a => a.text || a.id).join(', ') : ''}
        lines={[
          { label: 'SKU', value: s.tag('LineSku') || '—' },
          { label: 'Line rate', value: Math.max(0, s.num('LineActualRate')), unit: 'bpm', digits: 0 },
          { label: 'Filler speed setpoint', value: s.num('FillerSpeedSP'), unit: 'bpm', tag: 'FillerSpeedSP', digits: 0 },
          { label: 'OEE', value: s.num('LineOee'), unit: '%' },
          { label: 'Good / total', value: `${s.num('LineGood')} / ${s.num('LineTotal')}` }
        ]} />

      <Line s={s} hmi={hmi} />
      {!s.powered && <rect x={8} y={6} width={984} height={628} rx={8} fill="#000" opacity={0.3} pointerEvents="none" />}
    </svg>
  );
}

/* ---- top band ----------------------------------------------------------------------------------- */

function EdgeServer({ s, id }) {
  const x = 40, y = 44, w = 210, h = 112;
  const act = s.linkUp && s.comm.rate > 0;
  const text = !s.powered ? '' : !s.linkUp ? 'LINK DOWN' : `i3X /v1 ${s.comm.clients} CLIENT${s.comm.clients === 1 ? '' : 'S'} ${fix(s.comm.rate, 1)} REQ/S`;
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={16} y={10} width={258} height={180} rx={4} fill="url(#i3-plate)" filter="url(#rl-zinc)" /></g>
      <rect x={16} y={10} width={258} height={180} rx={4} fill="url(#rl-vignette)" />
      <Duct x={24} y={14} w={242} h={20} />
      <DinRail x={24} y={96} w={242} />
      <Duct x={24} y={164} w={242} h={22} />
      {[22, 268].map(sx => <Screw key={sx} x={sx} y={44} r={3} />)}
      {/* fanless industrial PC: finned aluminium top, dark front */}
      <g filter="url(#rl-shadow)">
        <rect x={x} y={y} width={w} height={h} rx={5} fill="url(#i3-front)" filter="url(#rl-plastic)" />
        <rect x={x} y={y} width={w} height={38} rx={5} fill="url(#rl-alu)" filter="url(#rl-brushed)" />
      </g>
      {Array.from({ length: 26 }, (_, i) => <rect key={i} x={x + 6 + i * 7.8} y={y + 3} width={3.4} height={32} rx={1} fill="url(#i3-fins)" stroke="#6d737a" strokeWidth={0.4} />)}
      <rect x={x} y={y + 36} width={w} height={3} fill="#000" opacity=".3" />
      <rect x={x + 8} y={y + 46} width={120} height={16} rx={2} fill="#090b0d" />
      <Display x={x + 10} y={y + 47} w={116} h={14} text={text} chars={16} fontSize={8} color="#5ff2ff" bg="#05090b" />
      <LedRow x={x + 140} y={y + 50} horizontal gap={16} r={2.6} fontSize={5} labelColor="#aab2ba" items={[
        { label: 'PWR', color: 'green', mode: led(s.powered) },
        { label: 'SSD', color: 'amber', mode: s.powered && s.running ? 'flicker' : 'off' },
        { label: 'API', color: s.linkUp ? 'green' : 'red', mode: !s.powered ? 'off' : s.linkUp ? (s.comm.clients ? 'on' : 'blink') : 'blink', title: 'i3X API: lit with clients, flashing while nobody is connected' },
        { label: 'ALM', color: 'red', mode: !s.powered ? 'off' : s.alarm === 'new' ? 'blink' : s.alarm ? 'on' : 'off' }
      ]} />
      <Rj45 x={x + 10} y={y + 72} link={s.linkUp} act={act} label="LAN1" labelColor="#aab2ba" />
      <Rj45 x={x + 34} y={y + 72} link={s.powered} act={s.powered && s.running} label="LAN2" labelColor="#aab2ba" />
      {[0, 1].map(i => <rect key={i} x={x + 62 + i * 14} y={y + 76} width={10} height={6} rx={1} fill="#0a0a0a" stroke="#555" />)}
      <text x={x + 69} y={y + 97} fontSize={5} fill="#aab2ba" textAnchor="middle" fontFamily={SANS}>USB</text>
      <text x={x + 96} y={y + 80} fontSize={7} fill="#e6e9ec" fontWeight={700} fontFamily={SANS}>{String(id.serverName || s.device.name).slice(0, 26)}</text>
      <text x={x + 96} y={y + 90} fontSize={5.6} fill="#aab2ba" fontFamily={SANS}>{String(id.product || 'Edge server').slice(0, 34)} · v{id.serverVersion || '—'}</text>
      <text x={x + 96} y={y + 100} fontSize={5.6} fill="#aab2ba" fontFamily={MONO}>{s.device.name}</text>
      <Vents x={x + 8} y={y + 104} w={w - 16} n={2} gap={3} color="#16181b" />
      <DownCable x={x + 19} y={y + 86} toX={x + 30} toY={172} color="#1f7fd1" />
      <DownCable x={x + 43} y={y + 86} toX={x + 64} toY={172} color="#f2c200" />
      {/* the mains feed from the top duct */}
      <path d={`M${x + w - 12} 30 V${y + 4}`} stroke="#1b1b1b" strokeWidth={4} />
      <path d={`M${x + w - 12} 30 V${y + 4}`} stroke="#fff" strokeOpacity=".2" strokeWidth={1} transform="translate(-1 0)" />
    </g>
  );
}

/* an Ethernet patch cable plugged into a jack, dropping into the duct below */
function DownCable({ x, y, toX, toY, color }) {
  const d = `M${x} ${y} C ${x} ${y + 22}, ${toX} ${toY - 24}, ${toX} ${toY}`;
  return (
    <g fill="none" strokeLinecap="round">
      <rect x={x - 6} y={y - 6} width={12} height={8} rx={2} fill={color} stroke="#000" strokeOpacity=".4" />
      <path d={d} stroke="#000" strokeOpacity=".4" strokeWidth={6} />
      <path d={d} stroke={color} strokeWidth={4.4} />
      <path d={d} stroke="#fff" strokeOpacity=".35" strokeWidth={1.2} transform="translate(-1 0)" />
    </g>
  );
}

function AirHeader({ s }) {
  const p = s.num('AirPressure');
  const a = -120 + Math.max(0, Math.min(10, p)) / 10 * 240;
  const cx = 92, cy = 262;
  return (
    <g>
      <text x={20} y={210} fontSize={9} fill="var(--mes-text-secondary, #9aa0a6)" fontFamily={SANS}>Compressed air header B</text>
      {/* pipe run with a drop to the gauge */}
      <g filter="url(#rl-soft)">
        <rect x={16} y={300} width={258} height={14} rx={3} fill="url(#i3-pipe)" />
        {[60, 160, 240].map(px => <rect key={px} x={px - 4} y={298} width={8} height={18} rx={1} fill="#1d4a7f" />)}
        <rect x={cx - 4} y={cy + 36} width={8} height={6} fill="url(#rl-steel-v)" />
      </g>
      <g filter="url(#rl-shadow)"><circle cx={cx} cy={cy} r={36} fill="url(#rl-steel)" /></g>
      <circle cx={cx} cy={cy} r={31} fill="#f6f6f3" stroke="#555" />
      {Array.from({ length: 11 }, (_, i) => {
        const t = (-120 + i * 24 - 90) * Math.PI / 180;
        return <g key={i}><path d={`M${cx + Math.cos(t) * 25} ${cy + Math.sin(t) * 25} L${cx + Math.cos(t) * 29} ${cy + Math.sin(t) * 29}`} stroke="#222" strokeWidth={i % 5 ? 0.8 : 1.6} />
          {i % 2 === 0 && <text x={cx + Math.cos(t) * 19} y={cy + Math.sin(t) * 19 + 2.5} fontSize={6} fill="#333" textAnchor="middle" fontFamily={SANS}>{i}</text>}</g>;
      })}
      <path d={describeArc(cx, cy, 27, 72, 120)} stroke={COLORS.red} strokeWidth={3} fill="none" />
      <text x={cx} y={cy + 16} fontSize={6} fill="#555" textAnchor="middle" fontFamily={SANS}>bar</text>
      <g transform={`rotate(${a} ${cx} ${cy})`} style={{ transition: 'transform .8s' }}>
        <path d={`M${cx - 1.6} ${cy + 6} L${cx} ${cy - 27} L${cx + 1.6} ${cy + 6} Z`} fill="#c62828" />
      </g>
      <circle cx={cx} cy={cy} r={3.5} fill="#333" />
      <path d={`M${cx - 26} ${cy - 14} a31 31 0 0 1 36 -16`} stroke="#fff" strokeWidth={4} fill="none" opacity=".5" />
      <Readout x={142} y={226} label="Pressure" value={fix(p, 2)} unit="bar" w={118} tone={p < 6 ? 'warn' : undefined} />
      <Readout x={142} y={262} label="Flow" value={fix(s.num('AirFlow'), 0)} unit="Nm³/h" w={118} />
    </g>
  );
}

function describeArc(cx, cy, r, a0, a1) {
  const p = a => [cx + r * Math.cos((a - 90) * Math.PI / 180), cy + r * Math.sin((a - 90) * Math.PI / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0} ${y0} A${r} ${r} 0 0 1 ${x1} ${y1}`;
}

/* the line's andon board: state, SKU, order, rate, OEE and its parts */
function Andon({ s, hmi }) {
  const x = 290, y = 14, w = 426, h = 318;
  const st = String(s.tag('LineState') || s.state);
  const tone = /run/i.test(st) ? '#1d6b37' : /fault|stop/i.test(st) ? '#8a1f1a' : '#7a5a10';
  const rate = Math.max(0, s.num('LineActualRate')), plan = s.num('LinePlannedRate') || 1;
  const bar = (by, label, v, c) => (
    <g key={label}>
      <text x={x + 236} y={by + 8} fontSize={8} fill="#9fb0bd" fontFamily={SANS}>{label}</text>
      <rect x={x + 322} y={by} width={80} height={9} rx={2} fill="#17222b" />
      <rect x={x + 322} y={by} width={Math.max(0, Math.min(100, v)) * 0.8} height={9} rx={2} fill={c} />
      <text x={x + 318} y={by + 8} fontSize={8} fill="#e8edf0" textAnchor="end" fontFamily={MONO}>{fix(v, 1)}</text>
    </g>
  );
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={8} fill="#2b2e33" filter="url(#rl-plastic)" /></g>
      <rect x={x + 10} y={y + 10} width={w - 20} height={h - 20} rx={3} fill="url(#i3-board)" stroke="#000" strokeWidth={1.5} />
      {s.powered && (
        <g fontFamily={SANS}>
          <rect x={x + 14} y={y + 14} width={w - 28} height={30} fill={tone} className={/fault/i.test(st) ? 'v-blink' : undefined} />
          <text x={x + 24} y={y + 35} fontSize={16} fill="#fff" fontWeight={800} letterSpacing={1}>LINE 3 · {st.toUpperCase()}</text>
          <text x={x + w - 24} y={y + 34} fontSize={9} fill="#fff" textAnchor="end" opacity=".85">{s.device.name}</text>
          <text x={x + 24} y={y + 62} fontSize={8} fill="#7d8e9b">SKU</text>
          <text x={x + 24} y={y + 82} fontSize={18} fill="#ffd166" fontWeight={700} fontFamily={MONO}>{String(s.tag('LineSku') || '—')}</text>
          <text x={x + 236} y={y + 62} fontSize={8} fill="#7d8e9b">ORDER</text>
          <text x={x + 236} y={y + 82} fontSize={14} fill="#e8edf0" fontWeight={600} fontFamily={MONO}>{String(s.tag('LineOrder') || '—')}</text>
          {/* rate */}
          <text x={x + 24} y={y + 108} fontSize={8} fill="#7d8e9b">RATE · bottles/min</text>
          <text x={x + 24} y={y + 146} fontSize={38} fill={rate >= plan * 0.9 ? '#7df59a' : rate > 1 ? '#ffd166' : '#ff6b62'} fontWeight={700} fontFamily={MONO}>{fix(rate, 0)}</text>
          <text x={x + 140} y={y + 146} fontSize={12} fill="#9fb0bd" fontFamily={MONO}>/ {fix(plan, 0)}</text>
          <rect x={x + 24} y={y + 154} width={190} height={6} rx={3} fill="#17222b" />
          <rect x={x + 24} y={y + 154} width={Math.max(0, Math.min(190, 190 * rate / plan))} height={6} rx={3} fill="#3ddc67" />
          {/* OEE */}
          <text x={x + 236} y={y + 108} fontSize={8} fill="#7d8e9b">OEE</text>
          <text x={x + 236} y={y + 146} fontSize={38} fill={s.num('LineOee') >= 60 ? '#7df59a' : '#ff6b62'} fontWeight={700} fontFamily={MONO}>{fix(s.num('LineOee'), 1)}<tspan fontSize={14} fill="#9fb0bd">%</tspan></text>
          {bar(y + 160, 'Availability', s.num('LineAvailability'), '#3b9bff')}
          {bar(y + 174, 'Performance', s.num('LinePerformance'), '#ffb020')}
          {bar(y + 188, 'Quality', s.num('LineQuality'), '#3ddc67')}
          {/* counts and the writable setpoint */}
          <text x={x + 24} y={y + 182} fontSize={8} fill="#7d8e9b">GOOD / TOTAL</text>
          <text x={x + 24} y={y + 198} fontSize={12} fill="#e8edf0" fontFamily={MONO}>{s.num('LineGood')} / {s.num('LineTotal')}</text>
          <Btn onPress={() => hmi.setpoint('FillerSpeedSP')} label="Set the filler speed setpoint">
            <g className="i3-line">
              <rect x={x + 22} y={y + 208} width={w - 44} height={20} rx={3} fill="#12202a" stroke="#24465c" />
              <text x={x + 30} y={y + 222} fontSize={9} fill="#cfd8dc">Filler FL-301 speed setpoint</text>
              <text x={x + w - 30} y={y + 222} fontSize={10} fill="#80d8ff" textAnchor="end" fontFamily={MONO}>{fix(s.num('FillerSpeedSP'), 0)} bpm ✎</text>
            </g>
          </Btn>
          {/* alarms */}
          {(s.active.length ? s.active.slice(0, 4) : [null]).map((a, i) => (
            <text key={i} x={x + 24} y={y + 246 + i * 13} fontSize={8.5} fill={a ? (a.acked ? '#ffcc80' : '#ff8a80') : '#6f818d'} className={a && !a.acked ? 'v-blink' : undefined}>
              {a ? `! ${a.code || a.id} · ${String(a.text || '').slice(0, 54)}` : 'No active alarms'}
            </text>
          ))}
          {s.active.length > 4 && <text x={x + w - 24} y={y + 298} fontSize={8} fill="#9fb0bd" textAnchor="end">+{s.active.length - 4} more</text>}
        </g>
      )}
      <path d={`M${x + 10} ${y + 10} h180 l-110 ${h - 20} h-70 z`} fill="#fff" opacity=".035" pointerEvents="none" />
    </g>
  );
}

/* ---- the line ----------------------------------------------------------------------------------- */

/* a PET bottle standing on the belt at (bx, BELT); stage 0 empty, 1 filled, 2 capped, 3 labelled */
function Bottle({ bx, stage, fill = 1 }) {
  const by = BELT;
  return (
    <g>
      <path d={`M${bx} ${by - 2} v-22 q0 -6 4 -9 v-4 h4 v4 q4 3 4 9 v22 q0 2 -2 2 h-8 q-2 0 -2 -2 z`} fill="url(#rl-glass)" opacity=".75" stroke="#9fc6de" strokeWidth={0.5} />
      {stage >= 1 && <rect x={bx + 1.4} y={by - 23 + 21 * (1 - fill)} width={9.2} height={21 * fill} rx={1.5} fill="#e08a1e" opacity=".82" />}
      {stage >= 1 && <rect x={bx + 2} y={by - 23 + 21 * (1 - fill)} width={2.2} height={21 * fill} fill="#fff" opacity=".25" />}
      {stage >= 2 && <rect x={bx + 3.4} y={by - 39} width={5.2} height={4} rx={1} fill="#c62828" />}
      {stage >= 3 && <g><rect x={bx} y={by - 19} width={12} height={10} fill="#f4f1e8" /><rect x={bx} y={by - 16} width={12} height={3.5} fill="#1f6fb2" /></g>}
    </g>
  );
}

/* bottles in one stretch of conveyor, sliding one pitch at the machine's speed */
function Stretch({ id, x0, x1, stage, run, speed }) {
  const pitch = 24;
  const n = Math.ceil((x1 - x0) / pitch) + 2;
  return (
    <g>
      <clipPath id={`i3-clip-${id}`}><rect x={x0} y={BELT - 44} width={x1 - x0} height={46} /></clipPath>
      <g clipPath={`url(#i3-clip-${id})`}>
        <g className={'v-slide' + (run ? '' : ' v-paused')} style={{ '--v-dur': dur(speed), '--v-step': `${pitch}px` }}>
          {Array.from({ length: n }, (_, i) => <Bottle key={i} bx={x0 - pitch + i * pitch + 6} stage={stage} />)}
        </g>
      </g>
    </g>
  );
}

/* a machine guard: stainless frame, glass panels, a status beacon and a name plate */
function Guard({ x, w, top, m, name, sub, children }) {
  return (
    <g>
      <g filter="url(#rl-shadow)">
        <rect x={x} y={BELT + 12} width={w} height={FLOOR - BELT - 12} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
        <rect x={x} y={top} width={w} height={BELT - top + 12} rx={3} fill="none" stroke="url(#rl-steel-v)" strokeWidth={5} />
      </g>
      <rect x={x + 3} y={top + 3} width={w - 6} height={BELT - top + 6} fill="url(#rl-glass)" opacity=".12" />
      {children}
      <path d={`M${x + 6} ${top + 6} l${Math.min(40, w / 3)} 0 l-${Math.min(30, w / 4)} ${BELT - top} h-10 z`} fill="#fff" opacity=".06" pointerEvents="none" />
      <rect x={x} y={top} width={w} height={BELT - top + 12} rx={3} fill="none" stroke={m.fault ? COLORS.red : 'none'} strokeWidth={3} className={m.fault ? 'v-blink' : undefined} />
      <rect x={x + w / 2 - 6} y={top - 12} width={12} height={12} rx={2} fill="#2c2f33" />
      <Led x={x + w / 2} y={top - 16} r={5} color={m.color} mode={m.mode} title={`${name}: ${m.st}`} />
      {[x + 6, x + w - 12].map(lx => <rect key={lx} x={lx} y={FLOOR - 4} width={6} height={8} fill="url(#rl-steel-v)" />)}
      <g>
        <rect x={x + 2} y={FLOOR + 8} width={w - 4} height={26} rx={3} fill="#0f1113" stroke="#3a3f45" />
        <text x={x + 6} y={FLOOR + 18} fontSize={7} fill="#e8eaed" fontWeight={700} fontFamily={SANS}>{name}</text>
        <text x={x + w - 6} y={FLOOR + 18} fontSize={6.5} fill={m.fault ? '#ff8a80' : '#9aa0a6'} textAnchor="end" fontFamily={SANS}>{m.st}</text>
        <text x={x + 6} y={FLOOR + 29} fontSize={6.5} fill="#9aa0a6" fontFamily={MONO}>{sub}</text>
      </g>
    </g>
  );
}

function Line({ s, hmi }) {
  const fl = machine(s, 'Filler', ['FILLER_VALVE_FAULT']);
  const cp = machine(s, 'Capper', ['CAPPER_JAM']);
  const ins = machine(s, 'Inspector');
  const lb = machine(s, 'Labeler', ['LABEL_SPLICE']);
  const cs = machine(s, 'CasePacker');
  const pz = machine(s, 'Palletizer', ['PALLETIZER_BLOCKED']);
  const starved = s.active.some(a => a.id === 'PREFORM_STARVED');
  const rejectPulse = usePulse(s.num('InspectorReject'));
  const roll = Math.max(8, Math.min(30, 8 + s.num('LabelerRollRemaining') * 0.22));
  const layers = Math.max(0, Math.min(6, s.num('PalletizerLayer')));
  const caseRate = Math.max(0, s.num('CasePackerRate'));
  const sku = String(s.tag('LineSku') || '');
  const bowl = Math.max(0, Math.min(100, s.num('FillerBowlLevel')));
  return (
    <g>
      <rect x={8} y={Y0} width={984} height={H - Y0 - 6} rx={6} fill="url(#i3-floor)" stroke="#33373c" />
      <text x={22} y={Y0 + 16} fontSize={10} fill="#9aa0a6" fontFamily={SANS}>{s.device.description || 'Packaging line'} · {sku} · order {s.tag('LineOrder') || '—'}</text>

      {/* bottle conveyor, infeed to the case packer */}
      <Belt x={20} y={BELT} w={578} h={12} running={fl.run} speed={Math.min(1, fl.speed / 650)} jam={cp.fault && /jam/i.test(cp.st)} />
      {[60, 200, 340, 480].map(lx => <rect key={lx} x={lx} y={BELT + 12} width={6} height={FLOOR - BELT - 8} fill="url(#rl-steel-v)" />)}
      {/* infeed */}
      <text x={24} y={BELT - 54} fontSize={7} fill={starved ? COLORS.amber : '#9aa0a6'} className={starved ? 'v-blink' : undefined} fontFamily={SANS}>{starved ? 'STARVED' : 'from blow molder'}</text>
      <path d={`M24 ${BELT - 50} h40 l-6 -4 m6 4 l-6 4`} stroke="#9aa0a6" fill="none" />
      {!starved && <Stretch id="a" x0={20} x1={98} stage={0} run={fl.run} speed={fl.speed} />}

      {/* filler: product bowl over a carousel of fill valves */}
      <Guard x={98} w={160} top={Y0 + 46} m={fl} name="FL-301 Filler" sub={`${fix(fl.speed, 0)} bpm · ${fix(s.num('FillerFillVolume'), 1)} mL`}>
        <rect x={118} y={Y0 + 54} width={120} height={36} rx={14} fill="url(#i3-tank)" filter="url(#rl-brushed)" />
        <rect x={226} y={Y0 + 58} width={6} height={28} rx={2} fill="#1b2a33" />
        <rect x={227} y={Y0 + 58 + 28 * (1 - bowl / 100)} width={4} height={28 * bowl / 100} fill="#e08a1e" />
        <text x={176} y={Y0 + 76} fontSize={7} fill="#2a2d31" textAnchor="middle" fontWeight={700} fontFamily={SANS}>BOWL {fix(bowl, 0)} % · {fix(s.num('FillerProductTemp'), 1)} °C</text>
        <rect x={110} y={Y0 + 92} width={136} height={10} rx={2} fill="url(#rl-steel)" />
        <clipPath id="i3-valves"><rect x={110} y={Y0 + 102} width={136} height={BELT - Y0 - 140} /></clipPath>
        <g clipPath="url(#i3-valves)">
          <g className={'v-slide' + (fl.run ? '' : ' v-paused')} style={{ '--v-dur': dur(fl.speed), '--v-step': '24px' }}>
            {Array.from({ length: 8 }, (_, i) => (
              <g key={i}>
                <rect x={92 + i * 24} y={Y0 + 102} width={8} height={40} fill="url(#rl-steel-v)" />
                <rect x={90 + i * 24} y={Y0 + 120} width={12} height={8} rx={2} fill="#4b5157" />
                <path d={`M${94 + i * 24} ${Y0 + 142} h4 l-1 8 h-2 z`} fill="#9aa0a6" />
              </g>
            ))}
          </g>
        </g>
        <Stretch id="b" x0={98} x1={258} stage={1} run={fl.run} speed={fl.speed} />
        <Btn onPress={() => hmi.setpoint('FillerSpeedSP')} label="Set the filler speed setpoint">
          <rect x={196} y={Y0 + 30} width={64} height={13} rx={2} fill="#0f1113" stroke="#24465c" />
          <text x={228} y={Y0 + 39.5} fontSize={6.5} fill="#80d8ff" textAnchor="middle" fontFamily={MONO}>SP {fix(s.num('FillerSpeedSP'), 0)} ✎</text>
        </Btn>
      </Guard>

      {/* capper: cap hopper, chute and a turret of spinning chucks */}
      <Guard x={262} w={96} top={Y0 + 46} m={cp} name="CP-301 Capper" sub={`${fix(cp.speed, 0)} bpm · ${fix(s.num('CapperTorque'), 2)} N·m`}>
        <rect x={290} y={Y0 + 50} width={44} height={26} rx={3} fill="url(#rl-steel)" stroke={s.bool('CapperChuteLow') ? COLORS.amber : '#555'} strokeWidth={s.bool('CapperChuteLow') ? 2 : 1} />
        {Array.from({ length: s.bool('CapperChuteLow') ? 2 : 7 }, (_, i) => <rect key={i} x={294 + (i % 4) * 9} y={Y0 + 64 - Math.floor(i / 4) * 6} width={7} height={4} rx={1} fill="#c62828" />)}
        <path d={`M300 ${Y0 + 76} L282 ${Y0 + 118}`} stroke="url(#rl-steel-v)" strokeWidth={7} />
        <rect x={276} y={Y0 + 124} width={74} height={14} rx={3} fill="url(#rl-steel)" />
        {[290, 312, 334].map(cx => (
          <g key={cx}>
            <rect x={cx - 3} y={Y0 + 138} width={6} height={10} fill="#6d737a" />
            <g className={'v-spin' + (cp.run ? '' : ' v-paused')} style={{ '--v-dur': '.5s' }}>
              <rect x={cx - 6} y={Y0 + 148} width={12} height={6} rx={2} fill="#3a3f45" />
              <rect x={cx - 1} y={Y0 + 148} width={2} height={6} fill="#c9ced3" />
            </g>
          </g>
        ))}
        <Stretch id="c" x0={262} x1={358} stage={2} run={cp.run} speed={cp.speed} />
        {s.bool('CapperChuteLow') && <text x={312} y={Y0 + 46 + 2} fontSize={6} fill={COLORS.amber} textAnchor="middle" fontFamily={SANS}>CHUTE LOW</text>}
      </Guard>

      {/* inspector: a light tunnel with a scanning line and a reject pusher */}
      <Guard x={362} w={66} top={Y0 + 110} m={ins} name="IN-301" sub={`rej ${s.num('InspectorReject')}`}>
        <rect x={368} y={Y0 + 116} width={54} height={18} rx={3} fill="#22262b" />
        <text x={395} y={Y0 + 128} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(s.num('InspectorFillHeight'), 1)} mm</text>
        <g className={'i3-scan' + (ins.run ? '' : ' v-paused')}><rect x={368} y={BELT - 38} width={54} height={2} fill="#7df9ff" opacity=".8" filter="url(#rl-soft)" /></g>
        <Stretch id="d" x0={362} x1={428} stage={2} run={ins.run || cp.run} speed={Math.max(ins.speed, cp.speed)} />
        <rect x={rejectPulse ? 404 : 418} y={BELT - 16} width={18} height={8} rx={2} fill={rejectPulse ? COLORS.orange : '#6b7178'} style={{ transition: 'x .12s' }} />
      </Guard>

      {/* labeller: label reel, vacuum drum, glue */}
      <Guard x={432} w={132} top={Y0 + 46} m={lb} name="LB-301 Labeller" sub={`${fix(lb.speed, 0)} bpm · glue ${fix(s.num('LabelerGlueTemp'), 0)} °C`}>
        <circle cx={466} cy={Y0 + 92} r={roll} fill="#f4f1e8" stroke="#bdb6a2" />
        <circle cx={466} cy={Y0 + 92} r={roll * 0.6} fill="none" stroke="#1f6fb2" strokeWidth={roll * 0.25} opacity=".4" />
        <g className={'v-spin' + (lb.run ? '' : ' v-paused')} style={{ '--v-dur': '2.4s' }}>
          <circle cx={466} cy={Y0 + 92} r={7} fill="#6d737a" />
          <rect x={465} y={Y0 + 85} width={2} height={14} fill="#c9ced3" />
        </g>
        <path d={`M${466 + roll} ${Y0 + 92} C 520 ${Y0 + 100}, 520 ${Y0 + 140}, 520 ${BELT - 40}`} stroke="#f4f1e8" strokeWidth={2} fill="none" opacity=".8" />
        <g className={'v-spin' + (lb.run ? '' : ' v-paused')} style={{ '--v-dur': dur(lb.speed * 0.25) }}>
          <circle cx={520} cy={Y0 + 150} r={20} fill="url(#rl-steel)" stroke="#555" />
          {Array.from({ length: 6 }, (_, i) => { const t = i * Math.PI / 3; return <rect key={i} x={520 + Math.cos(t) * 14 - 3} y={Y0 + 150 + Math.sin(t) * 14 - 3} width={6} height={6} rx={1} fill="#2a2d31" />; })}
        </g>
        <text x={466} y={Y0 + 92 + roll + 10} fontSize={6} fill="#cfd8dc" textAnchor="middle" fontFamily={SANS}>roll {fix(s.num('LabelerRollRemaining'), 0)} %</text>
        <Stretch id="e" x0={432} x1={564} stage={3} run={lb.run} speed={lb.speed} />
      </Guard>
      <Stretch id="f" x0={564} x1={598} stage={3} run={lb.run} speed={lb.speed} />

      {/* case packer: bottles in, sealed cases out */}
      <Guard x={598} w={130} top={Y0 + 40} m={cs} name="CS-301 Case packer" sub={`${fix(caseRate, 1)} cs/min · ${s.num('CasePackerCases')} cs`}>
        <rect x={612} y={Y0 + 50} width={102} height={24} rx={3} fill="#22262b" />
        <text x={663} y={Y0 + 60} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>hot melt</text>
        <text x={663} y={Y0 + 70} fontSize={8} fill={s.num('CasePackerHotMelt') > 160 ? '#ffb74d' : '#9aa0a6'} textAnchor="middle" fontFamily={MONO}>{fix(s.num('CasePackerHotMelt'), 1)} °C</text>
        <g className={'i3-bob' + (cs.run ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(1, Math.min(6, 60 / Math.max(caseRate, 1)))}s` }}>
          <rect x={630} y={Y0 + 84} width={66} height={10} rx={2} fill="url(#rl-steel)" />
          {[0, 1, 2, 3, 4, 5].map(i => <rect key={i} x={634 + i * 10.5} y={Y0 + 94} width={6} height={12} rx={2} fill="#3a3f45" />)}
        </g>
        <rect x={622} y={BELT - 30} width={84} height={30} fill="url(#i3-case)" stroke="#7a5a2a" />
        <rect x={622} y={BELT - 30} width={84} height={6} fill="#000" opacity=".15" />
        <text x={664} y={BELT - 12} fontSize={6.5} fill="#3d2a10" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{sku.slice(0, 16)}</text>
      </Guard>

      {/* case conveyor to the palletiser */}
      <Belt x={728} y={BELT} w={110} h={12} running={cs.run} speed={Math.min(1, caseRate / 40)} />
      <clipPath id="i3-cases"><rect x={728} y={BELT - 26} width={110} height={28} /></clipPath>
      <g clipPath="url(#i3-cases)">
        <g className={'v-slide' + (cs.run ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.6, Math.min(4, 60 / Math.max(caseRate, 1)))}s`, '--v-step': '46px' }}>
          {[0, 1, 2, 3].map(i => (
            <g key={i}><rect x={690 + i * 46} y={BELT - 22} width={36} height={22} fill="url(#i3-case)" stroke="#7a5a2a" /><rect x={690 + i * 46} y={BELT - 22} width={36} height={4} fill="#000" opacity=".15" /><rect x={704 + i * 46} y={BELT - 22} width={8} height={22} fill="#d8c8a8" opacity=".55" /></g>
          ))}
        </g>
      </g>

      {/* palletiser: gantry with a layer head over a growing pallet, stretch film beside it */}
      <Palletiser s={s} m={pz} layers={layers} sku={sku} />
      {!s.powered && <rect x={8} y={Y0} width={984} height={H - Y0 - 6} rx={6} fill="#000" opacity={0.4} />}
    </g>
  );
}

function Palletiser({ s, m, layers, sku }) {
  const x = 842, w = 140, top = Y0 + 34;
  const film = Math.max(0, Math.min(100, s.num('PalletizerFilm')));
  return (
    <g>
      <g filter="url(#rl-shadow)">
        {[x, x + w - 8].map(px => <rect key={px} x={px} y={top} width={8} height={FLOOR - top} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" />)}
        <rect x={x} y={top} width={w} height={10} rx={2} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      </g>
      <rect x={x + 8} y={top + 10} width={w - 16} height={FLOOR - top - 10} fill="url(#rl-glass)" opacity=".08" />
      {/* layer head */}
      <g className={'i3-bob' + (m.run ? '' : ' v-paused')} style={{ '--v-dur': '3.2s' }}>
        <rect x={x + 66} y={top + 10} width={6} height={30} fill="#6d737a" />
        <rect x={x + 30} y={top + 40} width={78} height={12} rx={2} fill="#ffb020" filter="url(#rl-plastic)" />
        <rect x={x + 34} y={top + 52} width={70} height={4} fill="#3a3f45" />
      </g>
      {/* pallet and layers */}
      <rect x={x + 22} y={FLOOR - 10} width={96} height={10} fill="url(#i3-wood)" stroke="#6b4e24" />
      {[0, 1, 2].map(i => <rect key={i} x={x + 26 + i * 40} y={FLOOR - 6} width={10} height={6} fill="#3a2a14" />)}
      {Array.from({ length: layers }, (_, i) => (
        <g key={i}>
          {[0, 1, 2].map(j => <rect key={j} x={x + 24 + j * 31} y={FLOOR - 10 - (i + 1) * 15} width={30} height={15} fill="url(#i3-case)" stroke="#7a5a2a" strokeWidth={0.8} />)}
          {i === 0 && <text x={x + 70} y={FLOOR - 15} fontSize={5} fill="#3d2a10" textAnchor="middle" fontFamily={MONO}>{sku.slice(0, 16)}</text>}
        </g>
      ))}
      {/* stretch film roll */}
      <rect x={x + w - 22} y={FLOOR - 70} width={8} height={60} rx={4} fill="url(#i3-film)" />
      <rect x={x + w - 22 - film * 0.06} y={FLOOR - 66} width={8 + film * 0.12} height={52} rx={4} fill="url(#i3-film)" opacity=".85" />
      <rect x={x} y={top} width={w} height={FLOOR - top} rx={3} fill="none" stroke={m.fault ? COLORS.red : 'none'} strokeWidth={3} className={m.fault ? 'v-blink' : undefined} />
      <rect x={x + w / 2 - 6} y={top - 12} width={12} height={12} rx={2} fill="#2c2f33" />
      <Led x={x + w / 2} y={top - 16} r={5} color={m.color} mode={m.mode} title={`Palletiser: ${m.st}`} />
      <rect x={x + 2} y={FLOOR + 8} width={w - 4} height={26} rx={3} fill="#0f1113" stroke="#3a3f45" />
      <text x={x + 6} y={FLOOR + 18} fontSize={7} fill="#e8eaed" fontWeight={700} fontFamily={SANS}>PZ-301 Palletiser</text>
      <text x={x + w - 6} y={FLOOR + 18} fontSize={6.5} fill={m.fault ? '#ff8a80' : '#9aa0a6'} textAnchor="end" fontFamily={SANS}>{m.st}</text>
      <text x={x + 6} y={FLOOR + 29} fontSize={6.5} fill="#9aa0a6" fontFamily={MONO}>layer {s.num('PalletizerLayer')} · {s.num('PalletizerPallets')} pal · film {fix(film, 0)}%</text>
    </g>
  );
}
