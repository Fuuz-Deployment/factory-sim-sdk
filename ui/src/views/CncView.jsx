/*
 * CncView.jsx — the mtconnect-cnc simulator: the machine (a vertical machining centre, or a lathe for
 * lathe presets) with the spindle and axes moving from live positions, and a stainless operator pendant
 * beside it, in the style of a modern CNC side panel (no vendor marks):
 *   POWER ON / OFF   clears / injects the power-off fault
 *   EMERGENCY STOP   raises the machine's E-stop alarm (ESTOP, EMG or A107); press again to release
 *   CYCLE START      runs the cycle; FEED HOLD holds it (FeedHold)
 *   RESET            acknowledges and clears alarms
 *   FEED / SPINDLE   -10 / 100% / +10 overrides; RAPID 5 / 25 / 50 / 100 %, written to the preset's tags
 * Tag names differ per preset (Haas fdovrd, FANUC Fovr, DMG …), so each value is found by pattern.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ViewStyles, RealDefs, Led, StackLight, Screw, COLORS, fix } from './parts.jsx';
import { Btn } from './panel.jsx';

const W = 1000, H = 640;

/* the first tag whose id matches, preferring writable ones when asked */
function pick(tags, res, writable = false) {
  for (const re of res) {
    const t = tags.find(x => re.test(x.id) && (!writable || x.writable));
    if (t) { return t; }
  }
  return null;
}

function cncTags(state) {
  const t = state.tags;
  const v = x => x?.value;
  const axis = a => {
    const arr = pick(t, [/^xyzact$/i]);
    if (arr && Array.isArray(arr.value)) { const i = 'XYZ'.indexOf(a); return +arr.value[i] || 0; }
    return +v(pick(t, [new RegExp(`^(DMG)?${a}act$`, 'i'), new RegExp(`^${a}pos`, 'i')])) || 0;
  };
  const travels = String(v(pick(t, [/^travels$/i])) || '');
  const trav = a => +(travels.match(new RegExp(`${a}\\s+(\\d+)`)) || [])[1] || ({ X: 600, Y: 400, Z: 500 })[a];
  return {
    feedOvr: pick(t, [/^fdovrd$/i, /^Fovr$/i, /feed.*overr/i], true),
    rapidOvr: pick(t, [/^rovrd$/i, /^Frapidovr$/i, /rapid.*overr/i], true),
    spinOvr: pick(t, [/^ssovrd$/i, /^SspeedOvr$/i, /spindle.*overr/i], true),
    x: axis('X'), y: axis('Y'), z: axis('Z'), trav,
    sspeed: +v(pick(t, [/^sspeed$/i, /^S1speed$/i, /C\d*speed$/i])) || 0,
    feed: +v(pick(t, [/^mfdrate$/i, /path_feedrate/i])) || 0,
    program: v(pick(t, [/^ncprog$/i, /^program$/i, /^DMGprogram1$/i])) || '—',
    comment: v(pick(t, [/program_comment/i])) || '',
    mode: v(pick(t, [/^mode$/i, /^DMGmode1$/i])) || '',
    exec: v(pick(t, [/^execution$/i, /^DMGexecution1$/i, /^rstat$/i])) || '',
    parts: v(pick(t, [/^m30c1$/i, /^part_count$/i, /part_count1$/i])),
    tool: v(pick(t, [/^toolid$/i, /^toolidlathe$/i, /^tool_id$/i, /toolnumber1$/i])),
    cycle: v(pick(t, [/^lcycle$/i])), remain: v(pick(t, [/^cyremtim$/i])),
    alarm: v(pick(t, [/^aalarms$/i])), gcodes: v(pick(t, [/^gcodes$/i])),
    estopId: (state.alarms.catalog || []).find(a => /^(ESTOP|EMG|A107)$/.test(a.id))?.id
  };
}

export default function CncView({ s, hmi, state }) {
  const c = cncTags(state);
  const id = s.device.identity || {};
  const lathe = /lathe/i.test(`${id.machineType || ''} ${id.model || ''} ${s.device.preset || ''}`) || (/^X Z$/.test(String(s.tag('active_axes') || '')));
  const estop = !!c.estopId && s.active.some(a => a.id === c.estopId);
  const running = s.powered && s.running && /run/i.test(s.state);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${id.manufacturer || ''} ${id.model || 'CNC'} and its operator pendant, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="cn-sheet" x1="0" x2="1"><stop offset="0" stopColor="#e4e6e8" /><stop offset=".5" stopColor="#d2d5d8" /><stop offset="1" stopColor="#b9bdc1" /></linearGradient>
        <linearGradient id="cn-dark" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3b3f45" /><stop offset="1" stopColor="#24272b" /></linearGradient>
        <linearGradient id="cn-window" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#1c2a33" /><stop offset="1" stopColor="#0e151a" /></linearGradient>
        <linearGradient id="cn-key" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5d636a" /><stop offset="1" stopColor="#3a3f45" /></linearGradient>
        <linearGradient id="cn-key-o" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff9a5a" /><stop offset="1" stopColor="#e0601f" /></linearGradient>
        <linearGradient id="cn-key-t" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5fd3e0" /><stop offset="1" stopColor="#1f9aa8" /></linearGradient>
        <radialGradient id="cn-handle" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#ffffff" /><stop offset=".45" stopColor="#c9ced3" /><stop offset="1" stopColor="#7d848b" /></radialGradient>
      </defs>
      <Machine s={s} c={c} lathe={lathe} running={running} />
      <Pendant s={s} c={c} hmi={hmi} estop={estop} running={running} />
    </svg>
  );
}

function Machine({ s, c, lathe, running }) {
  const x0 = 16, y0 = 16, w = 590, h = 560;
  const coolant = running && /M0?8/.test(String(s.tag('dhmtcodes') || 'M08'));
  const spin = running && c.sspeed > 0;
  const dur = `${Math.max(0.08, 60 / Math.max(1, c.sspeed) * 8)}s`;
  return (
    <g>
      {/* enclosure */}
      <g filter="url(#rl-shadow)">
        <rect x={x0} y={y0} width={w} height={h} rx={10} fill="url(#cn-sheet)" filter="url(#rl-plastic)" />
      </g>
      <rect x={x0} y={y0 + h - 70} width={w} height={70} rx={8} fill="url(#cn-dark)" />
      <rect x={x0 + 30} y={y0 + 40} width={w - 60} height={h - 140} rx={6} fill="#9ea3a8" />
      {/* door window */}
      <clipPath id="cn-win"><rect x={x0 + 44} y={y0 + 54} width={w - 88} height={h - 168} rx={4} /></clipPath>
      <rect x={x0 + 44} y={y0 + 54} width={w - 88} height={h - 168} rx={4} fill="url(#cn-window)" />
      <g clipPath="url(#cn-win)">
        <rect x={x0 + 44} y={y0 + 54} width={w - 88} height={h - 168} fill="#1a2329" />
        {Array.from({ length: 14 }, (_, i) => <rect key={i} x={x0 + 60} y={y0 + 300 + i * 6} width={w - 120} height={2} fill="#2b343b" />)}
        {lathe ? <LatheInside s={s} c={c} spin={spin} dur={dur} coolant={coolant} x0={x0} y0={y0} w={w} /> : <MillInside s={s} c={c} spin={spin} dur={dur} coolant={coolant} x0={x0} y0={y0} w={w} />}
        {/* glass reflections */}
        <path d={`M${x0 + 44} ${y0 + 54} h200 l-160 ${h - 168} h-40 z`} fill="#fff" opacity=".06" />
        <path d={`M${x0 + 300} ${y0 + 54} h40 l-160 ${h - 168} h-40 z`} fill="#fff" opacity=".04" />
      </g>
      <rect x={x0 + 44} y={y0 + 54} width={w - 88} height={h - 168} rx={4} fill="none" stroke="#2b2f34" strokeWidth={3} />
      {/* door handle */}
      <rect x={x0 + w / 2 - 8} y={y0 + 140} width={16} height={200} rx={8} fill="url(#rl-steel-v)" stroke="#6d737a" filter="url(#rl-soft)" />
      <text x={x0 + 30} y={y0 + 28} fontSize={11} fill="#3a3a3a" fontWeight={700} fontFamily="Roboto, sans-serif">{s.device.identity?.model || 'CNC'}</text>
      <text x={x0 + w - 30} y={y0 + 28} fontSize={9} fill="#555" textAnchor="end" fontFamily="Roboto, sans-serif">{c.program} · {s.state}</text>
      <StackLight x={x0 + w - 44} y={y0 + 48} stack={s.stack} w={18} seg={18} />
      {!s.powered && <rect x={x0} y={y0} width={w} height={h} rx={10} fill="#000" opacity={0.4} />}
    </g>
  );
}

function MillInside({ s, c, spin, dur, coolant, x0, y0, w }) {
  const nx = Math.max(-1, Math.min(1, (c.x / c.trav('X')) * 2 - 0.0));
  const nz = Math.max(0, Math.min(1, -c.z / c.trav('Z')));
  const tableX = x0 + w / 2 + nx * 120;
  const headY = y0 + 120 + nz * 120;
  const cx = x0 + w / 2 + 40;
  return (
    <g>
      {/* column and head */}
      <rect x={cx - 70} y={y0 + 54} width={140} height={headY - y0 - 40} fill="url(#cn-dark)" />
      <rect x={cx - 55} y={headY - 60} width={110} height={80} rx={6} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      <rect x={cx - 20} y={headY + 20} width={40} height={30} fill="#5c6269" />
      <g className={'v-spin' + (spin ? '' : ' v-paused')} style={{ '--v-dur': dur }}>
        <rect x={cx - 12} y={headY + 50} width={24} height={26} fill="url(#rl-steel-v)" />
        <path d={`M${cx - 12} ${headY + 56} h24 M${cx - 12} ${headY + 64} h24 M${cx - 12} ${headY + 72} h24`} stroke="#555" />
      </g>
      <rect x={cx - 5} y={headY + 76} width={10} height={36} rx={2} fill="url(#rl-steel-v)" />
      {spin && <g opacity=".12"><rect x={cx - 7} y={headY + 76} width={14} height={36} fill="#fff" className="v-flicker" /></g>}
      {coolant && Array.from({ length: 5 }, (_, i) => (
        <path key={i} d={`M${cx + 40 + i * 4} ${headY + 40} Q ${cx + 20} ${headY + 80}, ${cx + 6} ${headY + 112}`} stroke="#7fd3ff" strokeWidth={1.4} fill="none" strokeDasharray="3 5" className="v-belt" style={{ '--v-dur': '.5s' }} opacity=".8" />
      ))}
      {/* table and vice with part */}
      <rect x={tableX - 150} y={y0 + 300} width={300} height={24} rx={2} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      {Array.from({ length: 5 }, (_, i) => <rect key={i} x={tableX - 140 + i * 60} y={y0 + 304} width={40} height={4} fill="#666" />)}
      <rect x={tableX - 40} y={y0 + 262} width={80} height={38} rx={2} fill="#3d5a80" />
      <rect x={tableX - 26} y={y0 + 240} width={52} height={24} fill="url(#rl-alu)" />
      <rect x={x0 + 70} y={y0 + 324} width={w - 140} height={40} fill="url(#cn-dark)" />
      <text x={x0 + 64} y={y0 + 400} fontSize={9} fill="#9aa0a6" fontFamily='"Roboto Mono", monospace'>X {fix(c.x, 3)}  Y {fix(c.y, 3)}  Z {fix(c.z, 3)}  S {fix(c.sspeed, 0)}</text>
    </g>
  );
}

function LatheInside({ s, c, spin, dur, coolant, x0, y0, w }) {
  const nz = Math.max(0, Math.min(1, -c.z / c.trav('Z')));
  const nx = Math.max(0, Math.min(1, c.x / c.trav('X')));
  const chuckX = x0 + 110, axisY = y0 + 220;
  const toolX = chuckX + 120 + (1 - nz) * 240, toolY = axisY + 26 + nx * 80;
  return (
    <g>
      <rect x={x0 + 60} y={axisY - 90} width={70} height={180} rx={6} fill="url(#cn-dark)" />
      <g className={'v-spin' + (spin ? '' : ' v-paused')} style={{ '--v-dur': dur }}>
        <circle cx={chuckX + 30} cy={axisY} r={70} fill="url(#rl-steel)" stroke="#555" />
        {[0, 120, 240].map(a => <rect key={a} x={chuckX + 24} y={axisY - 66} width={12} height={34} rx={2} fill="#555" transform={`rotate(${a} ${chuckX + 30} ${axisY})`} />)}
        <circle cx={chuckX + 30} cy={axisY} r={14} fill="#444" />
      </g>
      <rect x={chuckX + 30} y={axisY - 18} width={300} height={36} rx={3} fill="url(#rl-steel)" />
      {spin && <g opacity=".1"><rect x={chuckX + 30} y={axisY - 18} width={300} height={36} fill="#fff" className="v-flicker" /></g>}
      {/* turret and tool */}
      <circle cx={toolX + 40} cy={toolY + 60} r={44} fill="url(#cn-dark)" stroke="#555" />
      <rect x={toolX - 6} y={toolY} width={40} height={14} rx={2} fill="url(#rl-steel-v)" />
      <path d={`M${toolX - 6} ${toolY} l-8 -6 v10 z`} fill="#d4af37" />
      {coolant && Array.from({ length: 4 }, (_, i) => (
        <path key={i} d={`M${toolX + 30 + i * 4} ${toolY - 30} Q ${toolX + 10} ${toolY - 20}, ${toolX - 8} ${toolY - 4}`} stroke="#7fd3ff" strokeWidth={1.4} fill="none" strokeDasharray="3 5" className="v-belt" style={{ '--v-dur': '.5s' }} opacity=".8" />
      ))}
      <rect x={x0 + 70} y={y0 + 340} width={w - 140} height={30} fill="url(#cn-dark)" />
      <text x={x0 + 64} y={y0 + 400} fontSize={9} fill="#9aa0a6" fontFamily='"Roboto Mono", monospace'>X {fix(c.x, 3)}  Z {fix(c.z, 3)}  S {fix(c.sspeed, 0)}</text>
    </g>
  );
}

/*
 * The handle jog (MPG): turns continuously while the machine runs, one turn per second at 1000 mm/min of
 * feed (faster with more feed, scaled by the feed override), and can be grabbed and turned by hand.
 */
function HandleJog({ cx, cy, running, feed, ovr }) {
  const [drag, setDrag] = useState(0);
  const ref = useRef(null), from = useRef(null);
  const angle = e => {
    const svg = ref.current?.ownerSVGElement; if (!svg) { return 0; }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI;
  };
  const down = e => { e.currentTarget.setPointerCapture(e.pointerId); from.current = angle(e) - drag; };
  const move = e => { if (from.current !== null) { setDrag(angle(e) - from.current); } };
  const up = () => { from.current = null; };
  const rate = Math.max(50, (+feed || 0) * ((+ovr || 100) / 100));
  const dur = `${Math.max(0.25, Math.min(6, 1000 / rate))}s`;
  return (
    <g ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ cursor: 'grab', touchAction: 'none' }}>
      <title>Handle jog: turns with the feed while running; drag to turn it</title>
      <circle cx={cx} cy={cy + 2} r={29} fill="#000" opacity=".3" />
      <circle cx={cx} cy={cy} r={29} fill="url(#rl-steel)" stroke="#5d636a" />
      <g transform={`rotate(${drag} ${cx} ${cy})`}>
        <g className={'v-spin' + (running ? '' : ' v-paused')} style={{ '--v-dur': dur }}>
          <circle cx={cx} cy={cy} r={25} fill="url(#cn-handle)" stroke="#6d737a" />
          {Array.from({ length: 50 }, (_, i) => {
            const a = (i / 50) * 2 * Math.PI, r1 = i % 5 ? 21.5 : 19.5;
            return <line key={i} x1={cx + Math.cos(a) * r1} y1={cy + Math.sin(a) * r1} x2={cx + Math.cos(a) * 24} y2={cy + Math.sin(a) * 24} stroke="#4a4f55" strokeWidth={i % 5 ? 0.6 : 1.1} />;
          })}
          <circle cx={cx} cy={cy} r={11} fill="url(#rl-steel)" stroke="#6d737a" />
          <circle cx={cx + 13} cy={cy - 8} r={5} fill="#2d3035" stroke="#111" />
          <circle cx={cx + 12} cy={cy - 9.5} r={1.8} fill="#fff" opacity=".35" />
        </g>
      </g>
      <path d={`M${cx} ${cy - 31} l-3 -5 h6 z`} fill="#c62828" />
    </g>
  );
}

function Pendant({ s, c, hmi, estop, running }) {
  const x = 622, y = 16, w = 362, h = 608;
  const ovr = (t, dir) => () => {
    if (!t) { return; }
    const cur = +t.value || 100;
    const v = dir === 0 ? 100 : Math.max(10, Math.min(200, cur + dir * 10));
    hmi.write(t.id, v, t.id);
  };
  const rapid = p => () => c.rapidOvr && hmi.write(c.rapidOvr.id, p, c.rapidOvr.id);
  const key = (kx, ky, label, onPress, opts = {}) => {
    const kw = opts.w || 26, kh = opts.h || 18;
    const body = (
      <g>
        <rect x={kx} y={ky + 1.2} width={kw} height={kh} rx={2.5} fill="#000" opacity=".45" />
        <rect x={kx} y={ky} width={kw} height={kh} rx={2.5} fill={opts.fill || 'url(#cn-key)'} stroke="#23272b" />
        <rect x={kx + 1.5} y={ky + 1.5} width={kw - 3} height={4} rx={2} fill="#fff" opacity=".16" />
        {label && <text x={kx + kw / 2} y={ky + kh / 2 + 2.4} fontSize={opts.fs || 5.6} fill={opts.ink || '#f2f2f2'} textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">{label}</text>}
      </g>
    );
    return onPress ? <Btn key={`${label}${kx}${ky}`} onPress={onPress} label={opts.title || label}>{body}</Btn> : <g key={`${label}${kx}${ky}`}>{body}</g>;
  };
  const round = (cx, cy, color, label, onPress, lit) => (
    <Btn onPress={onPress} label={label}>
      <circle cx={cx} cy={cy + 1.5} r={13} fill="#000" opacity=".35" />
      <circle cx={cx} cy={cy} r={13} fill="url(#rl-steel)" stroke="#5d636a" />
      <Led x={cx} y={cy} r={9.5} color={color} mode={lit ? 'on' : 'off'} />
      <text x={cx} y={cy - 18} fontSize={6} fill="#2a2a2a" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">{label}</text>
    </Btn>
  );
  const v = t => (t ? `${fix(t.value, 0)}%` : '—');
  return (
    <g>
      {/* brushed stainless pendant */}
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={6} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={5} fill="none" stroke="#fff" strokeOpacity=".5" />
      {[[x + 10, y + 10], [x + w - 10, y + 10], [x + 10, y + h - 10], [x + w - 10, y + h - 10]].map(([a, b]) => <Screw key={a + '' + b} x={a} y={b} r={3} />)}
      {/* left column: power, E-stop, handle, cycle start / feed hold */}
      {round(x + 28, y + 64, 'green', 'POWER ON', () => hmi.power(true), s.powered)}
      {round(x + 72, y + 64, 'red', 'POWER OFF', () => hmi.power(false), !s.powered)}
      <Btn onPress={() => c.estopId && hmi.estop(estop, c.estopId)} label={estop ? 'Emergency stop pressed: click to release' : 'Emergency stop'}>
        <rect x={x + 22} y={y + 96} width={56} height={60} rx={4} fill="#ffd60a" stroke="#a8890a" />
        <text x={x + 50} y={y + 106} fontSize={5.4} fill="#4a3d00" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">EMERGENCY STOP</text>
        <circle cx={x + 50} cy={y + 134} r={estop ? 15 : 19} fill={estop ? '#a31f1f' : '#d32f2f'} stroke="#6f0f0f" strokeWidth={1.5} className={estop ? 'v-blink' : undefined} />
        <circle cx={x + 45} cy={y + 128} r={5} fill="#fff" opacity=".3" />
      </Btn>
      <text x={x + 50} y={y + 178} fontSize={6} fill="#2a2a2a" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">HANDLE JOG</text>
      <HandleJog cx={x + 50} cy={y + 214} running={running} feed={c.feed} ovr={c.feedOvr?.value} />
      {round(x + 28, y + 276, 'green', 'CYCLE START', hmi.cycleStart, running)}
      {round(x + 72, y + 276, 'red', 'FEED HOLD', () => hmi.hold('FeedHold'), s.powered && /hold/i.test(s.state))}

      {/* screen */}
      <rect x={x + 104} y={y + 20} width={244} height={176} rx={3} fill="#0a0a0a" />
      <rect x={x + 110} y={y + 26} width={232} height={164} fill={s.powered ? '#0f1720' : '#050505'} />
      {s.powered && (
        <g fontFamily='"Roboto Mono", monospace'>
          <rect x={x + 110} y={y + 26} width={232} height={14} fill={s.fault || s.alarm === 'new' ? '#8e1b1b' : '#1d3b5c'} />
          <text x={x + 114} y={y + 36} fontSize={7.5} fill="#fff" fontWeight={700}>{String(c.mode).toUpperCase()} · {String(c.exec || s.state).toUpperCase()}</text>
          <text x={x + 338} y={y + 36} fontSize={7.5} fill="#fff" textAnchor="end">{String(c.program).slice(0, 22)}</text>
          {c.comment && <text x={x + 114} y={y + 50} fontSize={7} fill="#9fb3c8">{String(c.comment).slice(0, 40)}</text>}
          <text x={x + 114} y={y + 66} fontSize={7} fill="#7fa7c9">WORK POSITION</text>
          {[['X', c.x], ['Y', c.y], ['Z', c.z]].map(([a, val], i) => (
            <text key={a} x={x + 114} y={y + 82 + i * 15} fontSize={12} fill="#e8f1f8" fontWeight={600}>{a} {fix(val, 4).padStart(10, ' ')}</text>
          ))}
          <text x={x + 250} y={y + 66} fontSize={7} fill="#7fa7c9">OVERRIDES</text>
          <text x={x + 250} y={y + 80} fontSize={8} fill="#e8f1f8">FEED   {v(c.feedOvr)}</text>
          <text x={x + 250} y={y + 92} fontSize={8} fill="#e8f1f8">SPNDL  {v(c.spinOvr)}</text>
          <text x={x + 250} y={y + 104} fontSize={8} fill="#e8f1f8">RAPID  {v(c.rapidOvr)}</text>
          <line x1={x + 112} y1={y + 132} x2={x + 340} y2={y + 132} stroke="#2a3a4a" />
          <text x={x + 114} y={y + 144} fontSize={8} fill="#cfe0ee">S {fix(c.sspeed, 0)} RPM   F {fix(c.feed, 0)}</text>
          <text x={x + 114} y={y + 156} fontSize={8} fill="#cfe0ee">T{c.tool ?? '—'}   PARTS {c.parts ?? '—'}</text>
          <text x={x + 114} y={y + 168} fontSize={7} fill="#8fa3b5">{String(c.gcodes || '').slice(0, 40)}</text>
          {s.active.length
            ? <text x={x + 114} y={y + 184} fontSize={7.5} fill="#ff8a80" className={s.alarm === 'new' ? 'v-blink' : undefined}>ALARM {s.active.map(a => a.id).join(' ').slice(0, 34)}</text>
            : <text x={x + 114} y={y + 184} fontSize={7.5} fill="#6f8496">NO ALARMS</text>}
        </g>
      )}
      {/* keypad: function rows, override block, cursor pad, alpha grid */}
      {['RESET', 'POWER UP', 'RECOVER'].map((k, i) => key(x + 104 + i * 30, y + 210, k, k === 'RESET' ? hmi.reset : null, { w: 28, fill: k === 'RESET' ? 'url(#cn-key-o)' : undefined, fs: 4.8, title: k === 'RESET' ? 'RESET: acknowledge and clear alarms' : k }))}
      {['F1', 'F2', 'F3', 'F4'].map((k, i) => key(x + 200 + i * 30, y + 210, k, null, { w: 28, fill: 'url(#cn-key-t)' }))}
      <rect x={x + 102} y={y + 236} width={130} height={92} rx={4} fill="#000" opacity=".12" />
      <text x={x + 106} y={y + 246} fontSize={5.5} fill="#2a2a2a" fontWeight={700} fontFamily="Roboto, sans-serif">OVERRIDES</text>
      {key(x + 106, y + 250, '-10 FEED', ovr(c.feedOvr, -1), { w: 38 })}
      {key(x + 148, y + 250, '100% FEED', ovr(c.feedOvr, 0), { w: 38 })}
      {key(x + 190, y + 250, '+10 FEED', ovr(c.feedOvr, 1), { w: 38 })}
      {key(x + 106, y + 272, '-10 SPIN', ovr(c.spinOvr, -1), { w: 38 })}
      {key(x + 148, y + 272, '100% SPIN', ovr(c.spinOvr, 0), { w: 38 })}
      {key(x + 190, y + 272, '+10 SPIN', ovr(c.spinOvr, 1), { w: 38 })}
      {[5, 25, 50, 100].map((p, i) => key(x + 106 + i * 31, y + 300, `${p}% RAP`, rapid(p), { w: 29, fs: 5, title: `Rapid ${p}%` }))}
      {/* cursor pad */}
      {key(x + 268, y + 238, '▲', null, { w: 22 })}
      {key(x + 244, y + 260, '◀', null, { w: 22 })}
      {key(x + 268, y + 260, 'PG', null, { w: 22 })}
      {key(x + 292, y + 260, '▶', null, { w: 22 })}
      {key(x + 268, y + 282, '▼', null, { w: 22 })}
      {key(x + 318, y + 238, 'HOME', null, { w: 26, fs: 4.8 })}
      {key(x + 318, y + 282, 'END', null, { w: 26, fs: 4.8 })}
      {/* mode keys and alpha / number grid (shown) */}
      {['EDIT', 'MEM', 'MDI', 'HAND', 'ZERO', 'LIST'].map((k, i) => key(x + 104 + i * 41, y + 338, k, null, { w: 38, fill: i === 1 ? 'url(#cn-key-t)' : undefined }))}
      {Array.from({ length: 36 }, (_, i) => key(x + 104 + (i % 9) * 27.5, y + 364 + Math.floor(i / 9) * 22, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[i], null, { w: 25 }))}
      {/* drawer */}
      <rect x={x + 14} y={y + 462} width={w - 28} height={130} rx={4} fill="url(#rl-steel)" filter="url(#rl-brushed)" stroke="#8d9399" />
      <rect x={x + w / 2 - 50} y={y + 476} width={100} height={8} rx={4} fill="url(#rl-steel-v)" stroke="#6d737a" />
      {!s.powered && <rect x={x + 110} y={y + 26} width={232} height={164} fill="#000" />}
    </g>
  );
}
