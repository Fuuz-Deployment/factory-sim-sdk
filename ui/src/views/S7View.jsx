/*
 * S7View.jsx — the s7-siemens simulator: the CPU on its rail in the control cabinet, drawn from the
 * preset's family (settings.family, else the module type name):
 *   1500  load power supply, CPU with its colour display (arrow keys page through it), DI / DQ / AI modules
 *   1200  a compact CPU with on-board DI / DQ / AI LEDs and a signal module beside it
 *   300   PS 307-style supply, CPU with mode selector and SF / BF / DC5V / FRCE / RUN / STOP LEDs, SM modules
 * and the line it runs (mix tank, product pump, rotary filler, capper, labeller, checkweigher, case packer;
 * "Motors".Motor[1..8]), an operator panel (Cmd_Start / Cmd_Stop / Cmd_Reset, recipe setpoints), an
 * AUTO / MAN key switch ("Line".AutoMode) and the beacon driven by the PLC's Beacon_* outputs.
 * Original line art in the rough form factor of the hardware; no vendor marks.
 */
import React, { useState } from 'react';
import { ViewStyles, RealDefs, Duct, DinRail, Wires, PatchCable, Led, LedRow, StackLight, Rj45, Screw, Vents, Belt, Readout, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { OperatorPanel, Btn } from './panel.jsx';

const W = 1000, H = 640;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const F = 'Roboto, sans-serif', MONO = '"Roboto Mono", ui-monospace, monospace';

/* what the motors drive on this line (DB10 "Motors".Motor[n]) */
const MOTORS = { 1: 'Agitator', 2: 'Infeed conv.', 3: 'Filler', 4: 'Product pump', 5: 'Capper', 6: 'Labeller', 7: 'Outfeed conv.', 8: 'Case packer' };

function familyOf(s, settings) {
  const f = String(settings?.family || '');
  if (['1500', '1200', '300'].includes(f)) { return f; }
  const t = `${s.device.identity?.moduleTypeName || ''} ${s.device.identity?.orderNumber || ''}`;
  if (/12\d\dC|6ES7 21\d/i.test(t)) { return '1200'; }
  if (/CPU 3\d\d|6ES7 3\d\d/i.test(t)) { return '300'; }
  return '1500';
}

export default function S7View({ s, hmi, state, settings }) {
  const fam = familyOf(s, settings || state?.settings);
  const id = s.device.identity || {};
  const stack = s.powered
    ? { red: s.bool('BeaconRed') ? (s.alarm === 'new' ? 'blink' : 'on') : s.stack.red, amber: s.bool('BeaconAmber') ? 'on' : s.stack.amber, green: s.bool('BeaconGreen') ? 'on' : 'off', blue: s.stack.blue, horn: s.stack.horn }
    : s.stack;
  const alarmText = s.active.length ? s.active.map(a => a.text || a.id).join(', ') : '';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${id.moduleTypeName || 'S7 CPU'} and the line it runs, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="s7-plate" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#d4d8dc" /><stop offset=".6" stopColor="#b9bec3" /><stop offset="1" stopColor="#a7acb1" /></linearGradient>
        <linearGradient id="s7-body" x1="0" x2="1"><stop offset="0" stopColor="#4a4e53" /><stop offset=".07" stopColor="#3a3d41" /><stop offset=".92" stopColor="#2c2e31" /><stop offset="1" stopColor="#1e1f21" /></linearGradient>
        <linearGradient id="s7-flap" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#55595e" /><stop offset=".5" stopColor="#45494d" /><stop offset="1" stopColor="#3a3d41" /></linearGradient>
        <linearGradient id="s7-light" x1="0" x2="1"><stop offset="0" stopColor="#c9ccc9" /><stop offset=".1" stopColor="#b6b9b6" /><stop offset=".9" stopColor="#a4a7a4" /><stop offset="1" stopColor="#8b8e8b" /></linearGradient>
        <linearGradient id="s7-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#24272b" /><stop offset="1" stopColor="#1a1c1f" /></linearGradient>
        <linearGradient id="s7-sauce" x1="0" x2="1"><stop offset="0" stopColor="#7a1a10" /><stop offset=".35" stopColor="#c83a22" /><stop offset=".6" stopColor="#e0583a" /><stop offset="1" stopColor="#8e2214" /></linearGradient>
        <linearGradient id="s7-cream" x1="0" x2="1"><stop offset="0" stopColor="#9c8452" /><stop offset=".4" stopColor="#e9d8a8" /><stop offset="1" stopColor="#a08a5a" /></linearGradient>
        <linearGradient id="s7-jacket-hot" x1="0" x2="1"><stop offset="0" stopColor="#7a3c1c" /><stop offset=".5" stopColor="#d9783a" /><stop offset="1" stopColor="#7a3c1c" /></linearGradient>
        <linearGradient id="s7-bottle" x1="0" x2="1"><stop offset="0" stopColor="#7a1a10" /><stop offset=".3" stopColor="#d24a2e" /><stop offset=".45" stopColor="#f6b39f" /><stop offset=".6" stopColor="#c03a22" /><stop offset="1" stopColor="#6a160c" /></linearGradient>
        <radialGradient id="s7-cap" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#ffe49a" /><stop offset=".6" stopColor="#d9a520" /><stop offset="1" stopColor="#8a6510" /></radialGradient>
        <linearGradient id="s7-motor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7c8f9e" /><stop offset=".45" stopColor="#4f6170" /><stop offset="1" stopColor="#2f3c47" /></linearGradient>
        <radialGradient id="s7-gauge" cx=".45" cy=".4" r=".8"><stop offset="0" stopColor="#ffffff" /><stop offset=".8" stopColor="#e8eaec" /><stop offset="1" stopColor="#b9bec3" /></radialGradient>
      </defs>
      <style>{`
        .s7-stir { animation: s7-stir var(--v-dur, 1s) linear infinite; transform-box: fill-box; transform-origin: center; }
        @keyframes s7-stir { 0% { transform: scaleX(1) } 50% { transform: scaleX(-1) } 100% { transform: scaleX(1) } }
        .s7-flow { animation: v-belt var(--v-dur, 1s) linear infinite; }
        @media (prefers-reduced-motion: reduce) { .s7-stir, .s7-flow { animation: none } }
      `}</style>

      {/* control cabinet back plate */}
      <g filter="url(#rl-shadow)"><rect x={16} y={10} width={590} height={328} rx={4} fill="url(#s7-plate)" filter="url(#rl-zinc)" /></g>
      <rect x={16} y={10} width={590} height={328} rx={4} fill="url(#rl-vignette)" />
      <Duct x={28} y={14} w={566} h={22} />
      <Duct x={28} y={304} w={566} h={28} />
      {[22, 600].map(x => <Screw key={x} x={x} y={44} r={3.4} />)}
      {[22, 600].map(x => <Screw key={'b' + x} x={x} y={296} r={3.4} />)}
      {fam === '1200' ? <Rack1200 s={s} /> : fam === '300' ? <Rack300 s={s} /> : <Rack1500 s={s} hmi={hmi} />}
      <text x={590} y={292} fontSize={7} fill="#4a4f55" textAnchor="end" fontFamily={F}>{id.asName || ''}</text>

      <OperatorPanel s={s} hmi={hmi} x={630} y={14} title={s.device.name}
        estopActive={s.active.some(a => a.id === 'ESTOP')} alarmText={alarmText}
        lines={[
          { label: `Recipe ${s.num('RecipeNo')}`, value: String(s.tag('RecipeName') || '—').slice(0, 18) },
          { label: 'Line speed setpoint', value: s.num('SpeedSP'), unit: 'ppm', tag: 'SpeedSP', digits: 0 },
          { label: 'Fill target', value: s.num('FillTarget'), unit: 'g', tag: 'FillTarget', digits: 1 },
          { label: 'Fill tolerance', value: s.num('FillTolerance'), unit: 'g', tag: 'FillTolerance', digits: 1 },
          { label: 'Tank temp setpoint', value: s.num('TempSetpoint'), unit: '°C', tag: 'TempSetpoint', digits: 1 }
        ]} />

      {/* beacon on the cabinet top, driven by the PLC's beacon outputs */}
      <g filter="url(#rl-soft)"><StackLight x={905} y={30} stack={stack} w={30} seg={28} /></g>
      <text x={920} y={238} fontSize={9} fill="var(--mes-text-secondary, #888)" textAnchor="middle" fontFamily={F}>Beacon</text>
      <ModeSwitch s={s} hmi={hmi} x={920} y={290} />

      <LineMimic s={s} />
    </svg>
  );
}

/* AUTO / MAN key switch: writes "Line".AutoMode */
function ModeSwitch({ s, hmi, x, y }) {
  const auto = s.bool('AutoMode');
  return (
    <Btn onPress={() => hmi.write('AutoMode', !auto, auto ? 'MANUAL mode' : 'AUTO mode')} label={`Mode selector, now ${auto ? 'AUTO' : 'MANUAL'}: click to switch`}>
      <rect x={x - 34} y={y - 36} width={68} height={74} rx={5} fill="#d6d9dc" filter="url(#rl-plastic)" stroke="#9aa0a6" />
      <text x={x} y={y - 24} fontSize={7} fill="#2a2a2a" textAnchor="middle" fontWeight={700} fontFamily={F}>MODE</text>
      <text x={x - 20} y={y - 10} fontSize={6.5} fill={auto ? '#2a2a2a' : '#1b5e20'} textAnchor="middle" fontWeight={700} fontFamily={F}>MAN</text>
      <text x={x + 20} y={y - 10} fontSize={6.5} fill={auto ? '#1b5e20' : '#2a2a2a'} textAnchor="middle" fontWeight={700} fontFamily={F}>AUTO</text>
      <circle cx={x} cy={y + 12} r={19} fill="#000" opacity=".3" />
      <circle cx={x} cy={y + 10} r={18} fill="url(#rl-steel)" stroke="#6d737a" />
      <circle cx={x} cy={y + 10} r={14} fill="#1e2023" />
      <g transform={`rotate(${auto ? 40 : -40} ${x} ${y + 10})`} style={{ transition: 'transform .25s' }}>
        <rect x={x - 3.5} y={y - 3} width={7} height={26} rx={3} fill="url(#rl-steel-v)" stroke="#55595e" />
        <rect x={x - 1} y={y - 1} width={2} height={7} fill="#c62828" />
      </g>
    </Btn>
  );
}

/* ---------- S7-1500 style rail ---------- */

function useIo(s) {
  const raw = Array.isArray(s.tag('RawInputs')) ? s.tag('RawInputs') : [];
  const di = [
    ['E-STOP OK', s.bool('EStopOK')], ['GUARD', s.bool('GuardClosed')], ['PART', s.bool('PartPresent')], ['AIR LOW', s.bool('LowAirSwitch')],
    ...Array.from({ length: 8 }, (_, i) => [`M${i + 1} RDY`, s.bool(`M${i + 1}_Ready`)]),
    ['START', s.bool('Cmd_Start')], ['STOP', s.bool('Cmd_Stop')], ['RESET', s.bool('Cmd_Reset')], ['AUTO', s.bool('AutoMode')]
  ];
  const dq = [
    ...Array.from({ length: 8 }, (_, i) => [`M${i + 1} RUN`, s.bool(`M${i + 1}_Run`)]),
    ['BCN GN', s.bool('BeaconGreen')], ['BCN AM', s.bool('BeaconAmber')], ['BCN RD', s.bool('BeaconRed')], ['CONV', s.bool('ConveyorRun')],
    ['RUNNING', s.bool('Running')], ['FAULT', s.bool('Faulted')], ['STARVED', s.bool('Starved')], ['BLOCKED', s.bool('Blocked')]
  ];
  return { di, dq, raw };
}

function Rack1500({ s, hmi }) {
  const io = useIo(s);
  const y = 52, h = 236;
  const cpuX = 96;
  return (
    <g>
      <rect x={30} y={y + 40} width={560} height={30} rx={2} fill="url(#rl-alu)" filter="url(#rl-soft)" />
      {Array.from({ length: 20 }, (_, i) => <rect key={i} x={40 + i * 28} y={y + 52} width={16} height={5} rx={2.5} fill="#7c838a" />)}
      <g filter="url(#rl-shadow)">
        <Ps1500 s={s} hmi={hmi} x={40} y={y} h={h} />
        <Cpu1500 s={s} x={cpuX} y={y} h={h} />
        <IoModule1500 s={s} x={cpuX + 120} y={y} h={h} title="DI 16x24VDC" items={io.di} color="green" />
        <IoModule1500 s={s} x={cpuX + 166} y={y} h={h} title="DQ 16x24VDC" items={io.dq} color="green" />
        <AiModule1500 s={s} x={cpuX + 212} y={y} h={h} raw={io.raw} />
        <IoModule1500 s={s} x={cpuX + 258} y={y} h={h} title="DI 16x24VDC" items={[['CLK 1Hz', s.bool('Clock_1Hz')], ['CLK 2Hz', s.bool('Clock_2Hz')], ['1ST SCAN', s.bool('FirstScan')], ...Array.from({ length: 8 }, (_, i) => [`M${i + 1} FLT`, s.bool(`M${i + 1}_Fault`)])]} color="green" />
        <rect x={cpuX + 304} y={y + 8} width={10} height={h - 16} rx={2} fill="#2a2c2f" stroke="#111" />
      </g>
      <PatchCable x={cpuX + 22} y={y + h - 22} toX={cpuX + 200} toY={312} color="#2e7d32" />
      {!s.powered && <rect x={36} y={y - 4} width={386} height={h + 8} fill="#000" opacity={0.22} />}
    </g>
  );
}

function Ps1500({ s, hmi, x, y, h }) {
  const w = 52;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
      <rect x={x + 3} y={y + 4} width={w - 6} height={h - 70} rx={2} fill="url(#s7-flap)" />
      <LedRow x={x + 12} y={y + 16} r={2.8} gap={12} fontSize={5.4} items={[
        { label: 'RUN', color: 'green', mode: led(s.powered) },
        { label: 'ERROR', color: 'red', mode: 'off' },
        { label: 'MAINT', color: 'yellow', mode: 'off' }
      ]} />
      <Vents x={x + 8} y={y + 60} w={w - 16} n={9} gap={5} />
      <text x={x + w / 2} y={y + 120} fontSize={6} fill="#d0d0d0" textAnchor="middle" fontWeight={700} fontFamily={F}>PM 70W</text>
      <text x={x + w / 2} y={y + 129} fontSize={4.8} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>120/230VAC</text>
      {/* on / off rocker: power on / off */}
      <Btn onPress={() => hmi.power(!s.powered)} label={s.powered ? 'Power supply switch: click to switch OFF' : 'Power supply switch: click to switch ON'}>
        <rect x={x + 14} y={y + 140} width={24} height={34} rx={3} fill="#151617" stroke="#000" />
        <rect x={x + 17} y={s.powered ? y + 143 : y + 157} width={18} height={14} rx={2} fill={s.powered ? '#e8eaec' : '#6b7076'} stroke="#2a2a2a" style={{ transition: 'y .15s' }} />
        <text x={x + 26} y={y + 182} fontSize={5} fill="#bbb" textAnchor="middle" fontFamily={F}>{s.powered ? 'I' : 'O'}</text>
      </Btn>
      <rect x={x + 6} y={y + h - 54} width={w - 12} height={46} rx={2} fill="#202224" />
      {[0, 1, 2].map(i => <Screw key={i} x={x + 16 + i * 10} y={y + h - 40} r={3} />)}
      <Wires points={[[x + 16, y + h - 34], [x + 26, y + h - 34], [x + 36, y + h - 34]]} toY={y + h + 14} colors={['#5a3e1b', '#1f4ea8', '#2e7d32']} width={2} />
    </g>
  );
}

function Cpu1500({ s, x, y, h }) {
  const [page, setPage] = useState(0);
  const id = s.device.identity || {};
  const w = 112;
  const stopped = s.powered && (!s.running || s.device.run !== 'run');
  const err = s.fault === 'major' ? 'on' : s.fault ? 'blink' : 'off';
  const maint = s.active.some(a => /BATTERY|maintenance/i.test(`${a.id} ${a.category}`));
  const pages = [
    { t: 'Overview', l: [`${id.moduleTypeName || 'CPU'}`, s.device.run === 'run' && s.running ? 'RUN' : 'STOP', `Cycle ${fix(s.num('ScanTime'), 2)} ms`, `${s.comm.clients} conn · ${fix(s.comm.rate, 1)}/s`] },
    { t: 'Diagnostics', l: s.active.length ? s.active.slice(0, 4).map(a => String(a.text || a.id).slice(0, 22)) : ['No messages'] },
    { t: 'Module', l: [String(id.orderNumber || '—'), `FW ${id.firmware || '—'}`, `SN ${id.serial || '—'}`, `MC ${id.memoryCardSerial || '—'}`] },
    { t: 'Line', l: [String(s.tag('LineName') || '').slice(0, 22), `${s.state} · ${fix(s.num('Speed'), 0)} ppm`, `Batch ${s.tag('BatchId') || '—'}`, `Shift ${s.num('ShiftNo')}`] }
  ];
  const pg = pages[page % pages.length];
  const hdr = !s.powered ? '#000' : s.fault === 'major' ? '#b3261e' : stopped ? '#c77700' : '#2e7d32';
  const key = (kx, ky, label, fn) => (
    <Btn key={label} onPress={fn} label={`Display key ${label}`}>
      <rect x={kx} y={ky} width={14} height={10} rx={2} fill="#2a2c2f" stroke="#111" />
      <rect x={kx + 1} y={ky + 1} width={12} height={3} rx={1.5} fill="#fff" opacity=".12" />
      <text x={kx + 7} y={ky + 7.6} fontSize={6} fill="#ddd" textAnchor="middle" fontFamily={F}>{label}</text>
    </Btn>
  );
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
      <rect x={x + 1} y={y + 1} width={w - 2} height={3} rx={1.5} fill="#fff" opacity=".12" />
      {/* status LEDs along the top */}
      {[['RUN/STOP', stopped ? 'yellow' : 'green', led(s.powered)], ['ERROR', 'red', err], ['MAINT', 'yellow', led(s.powered && maint)]].map(([l, c, m], i) => (
        <g key={l}>
          <rect x={x + 8 + i * 34} y={y + 7} width={26} height={6} rx={1} fill="#111" />
          <Led x={x + 21 + i * 34} y={y + 10} r={2.4} color={c} mode={m} title={l} />
          <text x={x + 21 + i * 34} y={y + 21} fontSize={4.6} fill="#bdbdbd" textAnchor="middle" fontFamily={F}>{l}</text>
        </g>
      ))}
      {/* colour display */}
      <rect x={x + 10} y={y + 28} width={w - 20} height={70} rx={3} fill="#0a0b0c" stroke="#000" />
      <rect x={x + 14} y={y + 32} width={w - 28} height={56} fill={s.powered ? '#0c1722' : '#050505'} />
      {s.powered && (
        <g fontFamily={F}>
          <rect x={x + 14} y={y + 32} width={w - 28} height={11} fill={hdr} />
          <text x={x + 17} y={y + 40} fontSize={6.4} fill="#fff" fontWeight={700}>{pg.t}</text>
          <text x={x + w - 17} y={y + 40} fontSize={5.4} fill="#fff" textAnchor="end">{page % pages.length + 1}/{pages.length}</text>
          {pg.l.map((t, i) => <text key={i} x={x + 17} y={y + 52 + i * 9} fontSize={5.6} fill="#d6e4f0" fontFamily={MONO}>{t}</text>)}
        </g>
      )}
      <path d={`M${x + 14} ${y + 32} h40 l-26 56 h-14 z`} fill="#fff" opacity=".05" pointerEvents="none" />
      {key(x + 16, y + 102, '◀', () => setPage(p => (p + pages.length - 1) % pages.length))}
      {key(x + 34, y + 102, '▶', () => setPage(p => (p + 1) % pages.length))}
      {key(x + 62, y + 102, 'ESC', () => setPage(0))}
      {key(x + 80, y + 102, 'OK', () => setPage(p => (p + 1) % pages.length))}
      {/* nameplate and mode selector */}
      <rect x={x + 10} y={y + 120} width={w - 20} height={24} rx={1.5} fill="#e6e6e3" />
      <text x={x + w / 2} y={y + 131} fontSize={7} fill="#202020" textAnchor="middle" fontWeight={700} fontFamily={F}>{String(id.moduleTypeName || 'CPU 1516-3 PN/DP').replace(/^CPU /, 'CPU ')}</text>
      <text x={x + w / 2} y={y + 140} fontSize={4.8} fill="#555" textAnchor="middle" fontFamily={MONO}>{id.orderNumber || ''} · {id.firmware || ''}</text>
      <rect x={x + 10} y={y + 150} width={44} height={14} rx={2} fill="#151617" />
      <rect x={s.device.run === 'run' ? x + 13 : x + 33} y={y + 152} width={18} height={10} rx={2} fill="url(#rl-steel)" style={{ transition: 'x .2s' }} />
      <text x={x + 14} y={y + 171} fontSize={4.4} fill="#aaa" fontFamily={F}>RUN</text>
      <text x={x + 52} y={y + 171} fontSize={4.4} fill="#aaa" textAnchor="end" fontFamily={F}>STOP</text>
      <rect x={x + 62} y={y + 150} width={40} height={14} rx={1.5} fill="#111" stroke="#444" />
      <rect x={x + 66} y={y + 154} width={22} height={6} rx={1} fill="#1f4ea8" />
      <text x={x + 82} y={y + 171} fontSize={4.4} fill="#aaa" textAnchor="middle" fontFamily={F}>SIMATIC MC</text>
      {/* PROFINET ports */}
      <Rj45 x={x + 12} y={y + h - 34} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} label="X1 P1" />
      <Rj45 x={x + 34} y={y + h - 34} link={s.powered} act={s.powered && s.running} label="X1 P2" />
      <Rj45 x={x + 62} y={y + h - 34} link={false} label="X2 P1" />
      <rect x={x + 84} y={y + h - 34} width={18} height={16} rx={2} fill="#1a1b1c" stroke="#444" />
      <text x={x + 93} y={y + h - 11} fontSize={5} fill="#bdbdbd" textAnchor="middle" fontFamily={F}>X3 DP</text>
      <Vents x={x + 10} y={y + 182} w={w - 20} n={3} gap={5} />
    </g>
  );
}

function IoModule1500({ s, x, y, h, title, items, color }) {
  const w = 44;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
      <LedRow x={x + 8} y={y + 10} horizontal gap={14} r={2.2} fontSize={3.8} items={[
        { label: 'RUN', color: 'green', mode: led(s.powered) }, { label: 'ERR', color: 'red', mode: 'off' }, { label: 'PWR', color: 'green', mode: led(s.powered) }
      ]} />
      <rect x={x + 3} y={y + 24} width={w - 6} height={h - 84} rx={2} fill="url(#s7-flap)" />
      <rect x={x + 5} y={y + 27} width={w - 10} height={8} rx={1} fill="#1b1c1e" />
      <text x={x + w / 2} y={y + 33} fontSize={4.4} fill="#e0e0e0" textAnchor="middle" fontFamily={F}>{title}</text>
      {items.slice(0, 16).map(([label, on], i) => {
        const col = i < 8 ? 0 : 1, row = i % 8;
        return (
          <g key={label + i}>
            <Led x={x + 8 + col * 21} y={y + 44 + row * 12} r={2} color={color} mode={led(s.powered && on)} title={`${title} ch${i} ${label}`} />
            <text x={x + 11.5 + col * 21} y={y + 45.6 + row * 12} fontSize={3.4} fill="#c4c4c4" fontFamily={F}>{label}</text>
          </g>
        );
      })}
      <rect x={x + 4} y={y + h - 58} width={w - 8} height={50} rx={2} fill="#1d1f21" stroke="#3a3d41" />
      {Array.from({ length: 5 }, (_, i) => <rect key={i} x={x + 8} y={y + h - 54 + i * 9} width={w - 16} height={5} rx={1} fill="#2a2c2e" />)}
      <Wires points={Array.from({ length: 6 }, (_, i) => [x + 9 + i * 5.4, y + h - 10])} toY={y + h + 16} width={1.5} sag={0.4}
        colors={title.startsWith('DQ') ? ['#1f4ea8', '#c62828', '#1f4ea8'] : ['#1f4ea8', '#e0e0e0', '#1f4ea8']} />
    </g>
  );
}

function AiModule1500({ s, x, y, h, raw }) {
  const w = 44;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={3} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
      <LedRow x={x + 8} y={y + 10} horizontal gap={14} r={2.2} fontSize={3.8} items={[
        { label: 'RUN', color: 'green', mode: led(s.powered) }, { label: 'ERR', color: 'red', mode: 'off' }, { label: 'PWR', color: 'green', mode: led(s.powered) }
      ]} />
      <rect x={x + 3} y={y + 24} width={w - 6} height={h - 84} rx={2} fill="url(#s7-flap)" />
      <rect x={x + 5} y={y + 27} width={w - 10} height={8} rx={1} fill="#1b1c1e" />
      <text x={x + w / 2} y={y + 33} fontSize={4.4} fill="#e0e0e0" textAnchor="middle" fontFamily={F}>AI 8xU/I</text>
      {Array.from({ length: 8 }, (_, i) => {
        const v = clamp((+raw[i] || 0) / 27648);
        return (
          <g key={i}>
            <title>{`AI ch${i}: ${raw[i] ?? '—'} of 27648`}</title>
            <Led x={x + 8} y={y + 44 + i * 12} r={2} color="green" mode={led(s.powered && v > 0.02)} />
            <rect x={x + 13} y={y + 42 + i * 12} width={24} height={4} rx={1} fill="#111" />
            <rect x={x + 13} y={y + 42 + i * 12} width={s.powered ? 24 * v : 0} height={4} rx={1} fill="#3ddc67" opacity=".8" style={{ transition: 'width .4s' }} />
          </g>
        );
      })}
      <rect x={x + 4} y={y + h - 58} width={w - 8} height={50} rx={2} fill="#1d1f21" stroke="#3a3d41" />
      {Array.from({ length: 5 }, (_, i) => <rect key={i} x={x + 8} y={y + h - 54 + i * 9} width={w - 16} height={5} rx={1} fill="#2a2c2e" />)}
      <Wires points={Array.from({ length: 4 }, (_, i) => [x + 10 + i * 8, y + h - 10])} toY={y + h + 16} width={1.8} sag={0.4} colors={['#8a8a8a', '#222']} />
    </g>
  );
}

/* ---------- S7-1200 style compact CPU ---------- */

function Rack1200({ s }) {
  const io = useIo(s);
  const id = s.device.identity || {};
  const x = 60, y = 78, w = 230, h = 170;
  const stopped = s.powered && (!s.running || s.device.run !== 'run');
  const err = s.fault === 'major' ? 'on' : s.fault ? 'blink' : 'off';
  const maint = s.active.some(a => /BATTERY|maintenance/i.test(`${a.id} ${a.category}`));
  const raw = io.raw;
  return (
    <g>
      <DinRail x={30} y={y + 70} w={560} />
      <g filter="url(#rl-shadow)">
        <rect x={x} y={y} width={w} height={h} rx={4} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
        {/* top terminal cover and DI LEDs */}
        <rect x={x + 4} y={y + 4} width={w - 8} height={26} rx={2} fill="url(#s7-flap)" />
        {Array.from({ length: 18 }, (_, i) => <Screw key={i} x={x + 14 + i * 11.5} y={y + 17} r={3.2} />)}
        <rect x={x + 4} y={y + 34} width={w - 8} height={22} rx={1.5} fill="#1c1e20" />
        {io.di.slice(0, 14).map(([label, on], i) => (
          <g key={label}>
            <Led x={x + 64 + i * 11} y={y + 41} r={2} color="green" mode={led(s.powered && on)} title={`DI ${i < 8 ? 'a' : 'b'}.${i % 8} ${label}`} />
            <text x={x + 64 + i * 11} y={y + 51} fontSize={3.6} fill="#aaa" textAnchor="middle" fontFamily={F}>{i < 8 ? 'a' : 'b'}.{i % 8}</text>
          </g>
        ))}
        <text x={x + 10} y={y + 44} fontSize={5} fill="#ccc" fontFamily={F}>DI a / b</text>
        {/* status LEDs, nameplate, signal board */}
        <LedRow x={x + 14} y={y + 68} r={2.8} gap={12} fontSize={5} items={[
          { label: 'RUN/STOP', color: stopped ? 'yellow' : 'green', mode: led(s.powered) },
          { label: 'ERROR', color: 'red', mode: err },
          { label: 'MAINT', color: 'yellow', mode: led(s.powered && maint) }
        ]} />
        <rect x={x + 74} y={y + 62} width={86} height={38} rx={2} fill="#e6e6e3" />
        <text x={x + 117} y={y + 76} fontSize={8} fill="#202020" textAnchor="middle" fontWeight={700} fontFamily={F}>{String(id.moduleTypeName || 'CPU 1215C').replace(/ DC.*$/, '')}</text>
        <text x={x + 117} y={y + 86} fontSize={4.6} fill="#555" textAnchor="middle" fontFamily={F}>DC/DC/DC · {id.firmware || ''}</text>
        <text x={x + 117} y={y + 95} fontSize={4.4} fill="#555" textAnchor="middle" fontFamily={MONO}>{id.orderNumber || ''}</text>
        <rect x={x + 168} y={y + 62} width={52} height={38} rx={2} fill="#2a2c2f" stroke="#111" />
        <text x={x + 194} y={y + 78} fontSize={4.8} fill="#aaa" textAnchor="middle" fontFamily={F}>SIGNAL BOARD</text>
        <text x={x + 194} y={y + 88} fontSize={4.4} fill="#777" textAnchor="middle" fontFamily={F}>AQ 1x12bit</text>
        {/* DQ LEDs and analog */}
        <rect x={x + 4} y={y + 106} width={w - 8} height={20} rx={1.5} fill="#1c1e20" />
        <text x={x + 10} y={y + 118} fontSize={5} fill="#ccc" fontFamily={F}>DQ a / b</text>
        {io.dq.slice(0, 10).map(([label, on], i) => (
          <g key={label}>
            <Led x={x + 64 + i * 11} y={y + 112} r={2} color="green" mode={led(s.powered && on)} title={`DQ ${i < 8 ? 'a' : 'b'}.${i % 8} ${label}`} />
            <text x={x + 64 + i * 11} y={y + 122} fontSize={3.6} fill="#aaa" textAnchor="middle" fontFamily={F}>{i < 8 ? 'a' : 'b'}.{i % 8}</text>
          </g>
        ))}
        {[0, 1].map(i => (
          <g key={i}>
            <title>{`AI ${i}: ${raw[i] ?? '—'}`}</title>
            <rect x={x + 180} y={y + 110 + i * 7} width={36} height={4} rx={1} fill="#111" />
            <rect x={x + 180} y={y + 110 + i * 7} width={s.powered ? 36 * clamp((+raw[i] || 0) / 27648) : 0} height={4} rx={1} fill="#3ddc67" opacity=".8" />
          </g>
        ))}
        {/* bottom: terminals and PROFINET */}
        <rect x={x + 4} y={y + 130} width={w - 8} height={36} rx={2} fill="url(#s7-flap)" />
        {Array.from({ length: 12 }, (_, i) => <Screw key={'q' + i} x={x + 14 + i * 11.5} y={y + 148} r={3.2} />)}
        <Rj45 x={x + 158} y={y + 136} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} label="X1 P1" />
        <Rj45 x={x + 182} y={y + 136} link={false} label="X1 P2" />
        <Wires points={Array.from({ length: 8 }, (_, i) => [x + 14 + i * 11.5, y + 2])} toY={34} width={1.6} sag={0.3} colors={['#1f4ea8', '#e0e0e0']} />
        {/* signal module beside it */}
        <rect x={x + w + 4} y={y} width={70} height={h} rx={4} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
        <rect x={x + w + 8} y={y + 4} width={62} height={26} rx={2} fill="url(#s7-flap)" />
        {Array.from({ length: 5 }, (_, i) => <Screw key={i} x={x + w + 16 + i * 11.5} y={y + 17} r={3.2} />)}
        <rect x={x + w + 8} y={y + 34} width={62} height={92} rx={1.5} fill="#1c1e20" />
        <text x={x + w + 39} y={y + 44} fontSize={5} fill="#ccc" textAnchor="middle" fontFamily={F}>SM 1223 DI/DQ</text>
        <Led x={x + w + 16} y={y + 54} r={2.4} color="green" mode={led(s.powered)} title="DIAG" />
        {io.dq.slice(10, 16).concat(io.di.slice(14, 16)).map(([label, on], i) => (
          <g key={label}>
            <Led x={x + w + 16 + (i % 2) * 28} y={y + 68 + Math.floor(i / 2) * 13} r={2} color="green" mode={led(s.powered && on)} title={label} />
            <text x={x + w + 20 + (i % 2) * 28} y={y + 70 + Math.floor(i / 2) * 13} fontSize={3.6} fill="#aaa" fontFamily={F}>{label}</text>
          </g>
        ))}
        <rect x={x + w + 8} y={y + 130} width={62} height={36} rx={2} fill="url(#s7-flap)" />
        {Array.from({ length: 5 }, (_, i) => <Screw key={'z' + i} x={x + w + 16 + i * 11.5} y={y + 148} r={3.2} />)}
        <Wires points={Array.from({ length: 10 }, (_, i) => [x + 14 + i * 11.5, y + h - 4])} toY={312} width={1.6} sag={0.4} colors={['#1f4ea8', '#c62828', '#1f4ea8']} />
      </g>
      <PatchCable x={x + 167} y={y + h - 4} toX={x + 300} toY={314} color="#2e7d32" />
      {!s.powered && <rect x={x - 2} y={y - 2} width={w + 78} height={h + 4} fill="#000" opacity={0.22} />}
    </g>
  );
}

/* ---------- S7-300 style rail ---------- */

function Rack300({ s }) {
  const io = useIo(s);
  const id = s.device.identity || {};
  const y = 56, h = 228;
  const stopped = s.powered && (!s.running || s.device.run !== 'run');
  const sf = s.fault === 'major' || s.active.some(a => a.category === 'equipment' || a.category === 'safety');
  const bf = s.powered && !s.linkUp;
  const sm = (x, title, items, part) => (
    <g key={title + x}>
      <rect x={x} y={y} width={44} height={h} rx={2} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
      <rect x={x + 3} y={y + 6} width={38} height={h - 12} rx={2} fill="url(#s7-flap)" />
      <rect x={x + 6} y={y + 10} width={7} height={h - 20} rx={1} fill="#1a1b1c" />
      {items.slice(0, 16).map(([label, on], i) => (
        <g key={label + i}>
          <Led x={x + 9.5} y={y + 18 + i * 12.4} r={2} color="green" mode={led(s.powered && on)} title={`${title} ${i} ${label}`} />
          <text x={x + 16} y={y + 19.6 + i * 12.4} fontSize={3.6} fill="#d0d0d0" fontFamily={F}>{label}</text>
        </g>
      ))}
      <rect x={x + 6} y={y + h - 30} width={32} height={18} rx={1} fill="#e6e6e3" />
      <text x={x + 22} y={y + h - 22} fontSize={4.6} fill="#222" textAnchor="middle" fontWeight={700} fontFamily={F}>{part}</text>
      <text x={x + 22} y={y + h - 15} fontSize={3.6} fill="#555" textAnchor="middle" fontFamily={F}>{title}</text>
    </g>
  );
  return (
    <g>
      <rect x={30} y={y + 20} width={560} height={h - 40} rx={2} fill="url(#rl-alu)" filter="url(#rl-soft)" />
      {[0, 1].map(i => <rect key={i} x={30} y={y + 30 + i * (h - 70)} width={560} height={5} fill="#8e959c" />)}
      <g filter="url(#rl-shadow)">
        {/* PS 307 */}
        <rect x={40} y={y} width={60} height={h} rx={2} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
        <Vents x={48} y={y + 12} w={44} n={8} gap={5} />
        <Led x={70} y={y + 62} r={3} color="green" mode={led(s.powered)} title="DC24V" />
        <text x={70} y={y + 74} fontSize={5} fill="#ccc" textAnchor="middle" fontFamily={F}>DC24V</text>
        <rect x={58} y={y + 84} width={24} height={30} rx={2} fill="#151617" />
        <rect x={61} y={s.powered ? y + 87 : y + 99} width={18} height={12} rx={2} fill="#c9ccd0" />
        <text x={70} y={y + 124} fontSize={5} fill="#aaa" textAnchor="middle" fontFamily={F}>I / O</text>
        <rect x={46} y={y + 136} width={48} height={22} rx={1} fill="#e6e6e3" />
        <text x={70} y={y + 147} fontSize={6} fill="#222" textAnchor="middle" fontWeight={700} fontFamily={F}>PS 307</text>
        <text x={70} y={y + 154} fontSize={4.4} fill="#555" textAnchor="middle" fontFamily={F}>5A</text>
        {[0, 1, 2, 3].map(i => <Screw key={i} x={56 + (i % 2) * 28} y={y + 180 + Math.floor(i / 2) * 18} r={3.4} />)}
        <Wires points={[[56, y + h - 4], [70, y + h - 4], [84, y + h - 4]]} toY={y + h + 22} colors={['#5a3e1b', '#1f4ea8', '#c62828']} width={2.2} />
        {/* CPU */}
        <rect x={106} y={y} width={84} height={h} rx={2} fill="url(#s7-body)" stroke="#111" filter="url(#rl-plastic)" />
        <rect x={110} y={y + 6} width={76} height={92} rx={2} fill="url(#s7-flap)" />
        <LedRow x={118} y={y + 16} r={2.6} gap={11.5} fontSize={5} items={[
          { label: 'SF', color: 'red', mode: led(s.powered && sf), title: 'SF: group fault' },
          { label: 'BF', color: 'red', mode: bf ? 'blink' : 'off', title: 'BF: bus fault' },
          { label: 'DC5V', color: 'green', mode: led(s.powered) },
          { label: 'FRCE', color: 'yellow', mode: 'off' },
          { label: 'RUN', color: 'green', mode: led(s.powered && !stopped) },
          { label: 'STOP', color: 'yellow', mode: led(stopped) }
        ]} />
        {/* mode selector RUN / STOP / MRES */}
        <circle cx={166} cy={y + 40} r={11} fill="#151617" stroke="#555" />
        <rect x={164} y={y + 30} width={4} height={14} rx={1.5} fill="url(#rl-steel-v)" transform={`rotate(${s.device.run === 'run' ? -30 : 15} 166 ${y + 40})`} style={{ transition: 'transform .3s' }} />
        <text x={150} y={y + 28} fontSize={4.4} fill="#aaa" fontFamily={F}>RUN</text>
        <text x={172} y={y + 28} fontSize={4.4} fill="#aaa" fontFamily={F}>STOP</text>
        <text x={166} y={y + 60} fontSize={4.4} fill="#aaa" textAnchor="middle" fontFamily={F}>MRES</text>
        <rect x={150} y={y + 70} width={32} height={8} rx={1} fill="#111" />
        <text x={166} y={y + 88} fontSize={4.4} fill="#aaa" textAnchor="middle" fontFamily={F}>MMC</text>
        {/* MPI/DP and PN */}
        <path d={`M120 ${y + 112} h30 l-3 14 h-24 z`} fill="#111" stroke="#666" />
        {Array.from({ length: 5 }, (_, i) => <circle key={i} cx={125 + i * 5} cy={y + 117} r={1} fill="#c9a227" />)}
        {Array.from({ length: 4 }, (_, i) => <circle key={'b' + i} cx={127.5 + i * 5} cy={y + 122} r={1} fill="#c9a227" />)}
        <text x={135} y={y + 135} fontSize={4.6} fill="#bbb" textAnchor="middle" fontFamily={F}>X1 MPI/DP</text>
        <Rj45 x={156} y={y + 112} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} label="X2 PN" />
        <rect x={112} y={y + 150} width={72} height={28} rx={1} fill="#e6e6e3" />
        <text x={148} y={y + 162} fontSize={6.4} fill="#222" textAnchor="middle" fontWeight={700} fontFamily={F}>{String(id.moduleTypeName || 'CPU 315-2 DP')}</text>
        <text x={148} y={y + 172} fontSize={4.4} fill="#555" textAnchor="middle" fontFamily={MONO}>{id.orderNumber || ''}</text>
        <Vents x={114} y={y + 190} w={68} n={5} gap={5} />
        {sm(196, 'DI32', io.di, 'SM 321')}
        {sm(244, 'DO32', io.dq, 'SM 322')}
        {sm(292, 'DI32', [['CLK 1Hz', s.bool('Clock_1Hz')], ['CLK 2Hz', s.bool('Clock_2Hz')], ...Array.from({ length: 8 }, (_, i) => [`M${i + 1} FLT`, s.bool(`M${i + 1}_Fault`)])], 'SM 321')}
        {sm(340, 'AI8', (io.raw || []).slice(0, 8).map((v, i) => [`AI${i} ${Math.round((+v || 0) / 276.48)}%`, (+v || 0) > 500]), 'SM 331')}
      </g>
      <Wires points={Array.from({ length: 12 }, (_, i) => [204 + i * 14, y + h - 2])} toY={314} width={1.6} sag={0.4} colors={['#1f4ea8', '#e0e0e0', '#1f4ea8', '#c62828']} />
      <PatchCable x={165} y={y + 128} toX={420} toY={318} color="#2e7d32" />
      {!s.powered && <rect x={36} y={y - 4} width={352} height={h + 8} fill="#000" opacity={0.22} />}
    </g>
  );
}

/* ---------- the line ---------- */

function Motor({ s, n, x, y, w = 34 }) {
  const run = s.powered && s.bool(`M${n}_Run`), flt = s.bool(`M${n}_Fault`);
  const rpm = s.num(`M${n}_Speed`);
  return (
    <g>
      <title>{`M${n} ${MOTORS[n]}: ${run ? 'running' : 'stopped'}${flt ? ', FAULT' : ''} · ${fix(rpm, 0)} rpm · ${fix(s.num(`M${n}_Current`), 1)} A · ${fix(s.num(`M${n}_Temp`), 1)} °C · ${s.num(`M${n}_Hours`)} h`}</title>
      <g filter="url(#rl-soft)">
        <rect x={x} y={y} width={w} height={16} rx={3} fill="url(#s7-motor)" stroke={flt ? COLORS.red : '#1f2830'} strokeWidth={flt ? 2 : 1} />
        {Array.from({ length: Math.floor(w / 5) - 1 }, (_, i) => <rect key={i} x={x + 4 + i * 5} y={y + 1.5} width={2} height={13} rx={1} fill="#000" opacity=".22" />)}
        <rect x={x + w} y={y + 2} width={7} height={12} rx={2} fill="#3a4651" />
        <rect x={x - 5} y={y + 6} width={5} height={4} fill="url(#rl-steel)" />
        <rect x={x + 6} y={y - 5} width={10} height={6} rx={1} fill="#34414c" />
      </g>
      {run && <g opacity=".18"><rect x={x + w + 1} y={y + 3} width={5} height={10} rx={1} fill="#fff" className="v-flicker" /></g>}
      <Led x={x + 11} y={y - 2} r={1.8} color={flt ? 'red' : 'green'} mode={flt ? 'blink' : led(run)} />
      <text x={x + w / 2} y={y + 26} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>M{n} {fix(rpm, 0)}</text>
    </g>
  );
}

function Gauge({ cx, cy, r = 17, value, max, unit, label }) {
  const a = -135 + 270 * clamp(value / max);
  return (
    <g>
      <title>{`${label}: ${fix(value, 2)} ${unit}`}</title>
      <circle cx={cx} cy={cy + 1.5} r={r + 3} fill="#000" opacity=".35" />
      <circle cx={cx} cy={cy} r={r + 3} fill="url(#rl-steel)" stroke="#55595e" />
      <circle cx={cx} cy={cy} r={r} fill="url(#s7-gauge)" />
      {Array.from({ length: 9 }, (_, i) => {
        const t = ((-135 + i * 33.75 - 90) * Math.PI) / 180;
        return <line key={i} x1={cx + Math.cos(t) * (r - 4)} y1={cy + Math.sin(t) * (r - 4)} x2={cx + Math.cos(t) * (r - 1)} y2={cy + Math.sin(t) * (r - 1)} stroke="#333" strokeWidth={i % 2 ? 0.5 : 1} />;
      })}
      {(() => {
        const p = deg => [cx + Math.sin((deg * Math.PI) / 180) * (r - 2), cy - Math.cos((deg * Math.PI) / 180) * (r - 2)];
        const [ax, ay] = p(81), [bx, by] = p(135);
        return <path d={`M${ax} ${ay} A ${r - 2} ${r - 2} 0 0 1 ${bx} ${by}`} stroke={COLORS.red} strokeWidth={1.5} fill="none" />;
      })()}
      <text x={cx} y={cy + r - 5} fontSize={4.6} fill="#333" textAnchor="middle" fontFamily={F}>{unit}</text>
      <g transform={`rotate(${a} ${cx} ${cy})`} style={{ transition: 'transform .6s' }}>
        <path d={`M${cx - 1.2} ${cy} L${cx} ${cy - r + 3} L${cx + 1.2} ${cy} z`} fill="#c62828" />
      </g>
      <circle cx={cx} cy={cy} r={2} fill="#333" />
      <path d={`M${cx - r} ${cy} a ${r} ${r} 0 0 1 ${r * 1.4} ${-r * 0.7}`} stroke="#fff" strokeOpacity=".5" strokeWidth={2} fill="none" />
    </g>
  );
}

function Bottle({ x, y, filled = true, capped = true, labelled = false }) {
  return (
    <g>
      <path d={`M${x - 5} ${y} v-18 q0 -4 3 -6 v-5 h4 v5 q3 2 3 6 v18 z`} fill={filled ? 'url(#s7-bottle)' : '#c9dbe6'} opacity={filled ? 1 : 0.55} stroke="#2a0a05" strokeOpacity=".5" strokeWidth={0.6} />
      {labelled && <rect x={x - 5} y={y - 14} width={10} height={7} fill="#f2efe6" />}
      {labelled && <rect x={x - 5} y={y - 12} width={10} height={1.6} fill="#2e7d32" />}
      {capped && <rect x={x - 2.6} y={y - 31} width={5.2} height={3.4} rx={0.8} fill="url(#s7-cap)" />}
      <rect x={x - 3.6} y={y - 17} width={1.4} height={14} rx={0.7} fill="#fff" opacity=".35" />
    </g>
  );
}

function LineMimic({ s }) {
  const y0 = 352;
  const run = s.powered && s.running && s.bool('Running') && /run/i.test(s.state);
  const speed = s.num('Speed'), sp = Math.max(1, s.num('SpeedSP'));
  const conv = s.powered && s.bool('ConveyorRun') && run;
  const step = 28;
  const slideDur = `${Math.max(0.2, (60 / Math.max(speed, 1)))}s`;
  const lvl = clamp(s.num('TankLevel') / 100);
  const tomato = /TOMATO|SAUCE|KETCH/i.test(String(s.tag('RecipeName') || ''));
  const liquid = tomato ? 'url(#s7-sauce)' : 'url(#s7-cream)';
  const tT = s.num('TankTemp'), tSp = s.num('TempSetpoint');
  const heating = s.powered && tT < tSp - 0.3;
  const m = n => s.powered && s.bool(`M${n}_Run`);
  const dur = (n, base) => `${Math.max(0.15, base * 1450 / Math.max(200, s.num(`M${n}_Speed`)))}s`;
  const flow = s.num('Flow');
  const jam = s.bool('Blocked') || /block/i.test(s.state);
  const starved = s.bool('Starved') || /starv/i.test(s.state);
  const tx = 46, ty = y0 + 50, tw = 100, th = 136;
  const fx = 400, fy = y0 + 168;
  return (
    <g>
      <rect x={16} y={y0} width={968} height={276} rx={6} fill="url(#s7-floor)" stroke="#33373c" />
      <text x={30} y={y0 + 18} fontSize={10} fill="#9aa0a6" fontFamily={F}>{s.device.description || 'Filling line'} · {s.tag('LineName') || ''} · {s.tag('ProductCode') || ''} · batch {s.tag('BatchId') || '—'} · {s.state}{s.bool('AutoMode') ? ' · AUTO' : ' · MANUAL'}</text>

      {/* jacketed mix tank with agitator (M1) */}
      <g filter="url(#rl-shadow)">
        <rect x={tx - 6} y={ty + 10} width={tw + 12} height={th - 6} rx={14} fill={heating ? 'url(#s7-jacket-hot)' : 'url(#rl-steel-v)'} filter="url(#rl-brushed)" style={{ transition: 'fill .6s' }} />
        <rect x={tx} y={ty} width={tw} height={th} rx={16} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" />
      </g>
      <clipPath id="s7-tank-clip"><rect x={tx + 8} y={ty + 18} width={tw - 16} height={th - 30} rx={8} /></clipPath>
      <rect x={tx + 8} y={ty + 18} width={tw - 16} height={th - 30} rx={8} fill="#1d2226" />
      <g clipPath="url(#s7-tank-clip)">
        <rect x={tx + 8} y={ty + 18 + (th - 30) * (1 - lvl)} width={tw - 16} height={(th - 30) * lvl + 2} fill={liquid} style={{ transition: 'y .8s, height .8s' }} />
        <g className={'v-slide' + (m(1) ? '' : ' v-paused')} style={{ '--v-dur': '1.4s', '--v-step': '20px' }}>
          <path d={`M${tx - 12} ${ty + 18 + (th - 30) * (1 - lvl)} ${Array.from({ length: 8 }, (_, i) => `q5 ${i % 2 ? 2.5 : -2.5} 10 0`).join(' ')} v6 h-80 z`} fill="#fff" opacity=".18" />
        </g>
        {/* agitator shaft and impeller */}
        <rect x={tx + tw / 2 - 1.5} y={ty + 10} width={3} height={th - 34} fill="url(#rl-steel-v)" />
        <g className={'s7-stir' + (m(1) ? '' : ' v-paused')} style={{ '--v-dur': dur(1, 0.8) }}>
          <rect x={tx + tw / 2 - 26} y={ty + th - 34} width={52} height={5} rx={2} fill="url(#rl-steel)" />
          <rect x={tx + tw / 2 - 20} y={ty + th - 64} width={40} height={4} rx={2} fill="url(#rl-steel)" />
        </g>
      </g>
      <rect x={tx + 8} y={ty + 18} width={8} height={th - 30} fill="#fff" opacity=".06" />
      {/* sight glass */}
      <rect x={tx + tw - 4} y={ty + 24} width={6} height={th - 44} rx={3} fill="url(#rl-glass)" stroke="#55595e" />
      <rect x={tx + tw - 3} y={ty + 24 + (th - 44) * (1 - lvl)} width={4} height={(th - 44) * lvl} fill={tomato ? '#c83a22' : '#e9d8a8'} opacity=".85" />
      {/* drive on top */}
      <Motor s={s} n={1} x={tx + tw / 2 - 17} y={ty - 22} />
      <text x={tx + tw / 2} y={ty + th + 34} fontSize={8} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>Mix tank {fix(lvl * 100, 0)} %</text>
      <text x={tx + tw / 2} y={ty + th + 44} fontSize={8} fill={heating ? COLORS.amber : '#9aa0a6'} textAnchor="middle" fontFamily={F}>{fix(tT, 1)} / {fix(tSp, 1)} °C{heating ? ' heating' : ''}</text>

      {/* product line: tank → pump (M4) → filler bowl */}
      {(() => {
        const d = `M${tx + tw / 2} ${ty + th} v14 h${190 - tx - tw / 2} M226 ${ty + th + 14} h18 V${y0 + 86} H${fx - 30}`;
        const flowing = m(4) && flow > 1;
        return (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d={d} stroke="#5b6168" strokeWidth={9} />
            <path d={d} stroke="url(#rl-steel)" strokeWidth={7} />
            <path d={d} stroke={tomato ? '#e0583a' : '#f0e2b8'} strokeWidth={2.4} strokeDasharray="6 10" className={'s7-flow' + (flowing ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.25, 30 / Math.max(flow, 1))}s` }} opacity={flowing ? 0.9 : 0.25} />
          </g>
        );
      })()}
      <g filter="url(#rl-soft)">
        <circle cx={208} cy={ty + th + 14} r={16} fill="url(#rl-steel)" stroke="#55595e" />
        <g className={'v-spin' + (m(4) ? '' : ' v-paused')} style={{ '--v-dur': dur(4, 0.25) }}>
          {[0, 60, 120].map(a => <rect key={a} x={206.5} y={ty + th + 2} width={3} height={24} rx={1.5} fill="#6d737a" transform={`rotate(${a} 208 ${ty + th + 14})`} />)}
        </g>
        <circle cx={208} cy={ty + th + 14} r={4} fill="#3a3f45" />
      </g>
      <Motor s={s} n={4} x={160} y={ty + th + 36} />
      <Gauge cx={270} cy={y0 + 222} value={s.num('Pressure')} max={4} unit="bar" label="Product pressure" />
      <text x={270} y={y0 + 252} fontSize={7} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>{fix(s.num('Pressure'), 2)} bar · {fix(flow, 1)} l/min</text>

      {/* infeed conveyor (M2) with empty bottles */}
      <Belt x={290} y={fy} w={96} h={10} running={run && m(2) && !starved} speed={speed / 200} jam={jam} />
      <clipPath id="s7-infeed"><rect x={290} y={fy - 34} width={96} height={36} /></clipPath>
      <g clipPath="url(#s7-infeed)">
        <g className={'v-slide' + (run && m(2) && !starved ? '' : ' v-paused')} style={{ '--v-dur': slideDur, '--v-step': `${step}px` }}>
          {Array.from({ length: 5 }, (_, i) => <Bottle key={i} x={270 + i * step} y={fy} filled={false} capped={false} />)}
        </g>
      </g>
      <Motor s={s} n={2} x={316} y={fy + 22} />

      {/* rotary filler (M3): bowl and turret seen from above-front */}
      <g filter="url(#rl-shadow)">
        <rect x={fx - 36} y={y0 + 70} width={112} height={fy - y0 - 60} rx={6} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" />
      </g>
      <ellipse cx={fx + 20} cy={y0 + 76} rx={44} ry={12} fill="url(#rl-steel)" stroke="#6d737a" />
      <ellipse cx={fx + 20} cy={y0 + 74} rx={30} ry={7} fill={tomato ? '#b8321c' : '#e9d8a8'} opacity=".9" />
      <rect x={fx + 15} y={y0 + 40} width={10} height={34} fill="url(#rl-steel-v)" />
      <rect x={fx - 30} y={y0 + 100} width={100} height={40} rx={3} fill="url(#rl-glass)" opacity=".35" />
      <g transform={`translate(${fx + 20} ${fy - 30}) scale(1 .32)`}>
        <circle r={46} fill="#3a3f45" stroke="#6d737a" strokeWidth={3} />
        <g className={'v-spin' + (run && m(3) ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(1.2, 12 * 120 / Math.max(speed, 1))}s` }}>
          <circle r={40} fill="url(#rl-steel)" />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return <circle key={i} cx={Math.cos(a) * 33} cy={Math.sin(a) * 33} r={6} fill={tomato ? '#c03a22' : '#e9d8a8'} stroke="#1d1f21" strokeWidth={2} />;
          })}
        </g>
      </g>
      {Array.from({ length: 5 }, (_, i) => <rect key={i} x={fx - 14 + i * 17} y={y0 + 88} width={4} height={fy - y0 - 128} fill="url(#rl-steel-v)" opacity=".7" />)}
      <Motor s={s} n={3} x={fx + 3} y={fy + 22} />
      <text x={fx + 20} y={y0 + 34} fontSize={8} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>Filler {fix(s.num('FillTarget'), 0)} ± {fix(s.num('FillTolerance'), 1)} g</text>

      {/* outfeed conveyor (M7) through capper (M5), labeller (M6), checkweigher */}
      <Belt x={470} y={fy} w={400} h={10} running={conv && m(7) && !jam} speed={speed / 200} jam={jam} />
      <clipPath id="s7-outfeed"><rect x={470} y={fy - 40} width={400} height={42} /></clipPath>
      <g clipPath="url(#s7-outfeed)">
        <g className={'v-slide' + (conv && m(7) && !jam ? '' : ' v-paused')} style={{ '--v-dur': slideDur, '--v-step': `${step}px` }}>
          {Array.from({ length: 16 }, (_, i) => { const bx = 446 + i * step; return <Bottle key={i} x={bx} y={fy} capped={bx > 560} labelled={bx > 660} />; })}
        </g>
      </g>
      {/* capper */}
      <g filter="url(#rl-shadow)">
        <rect x={535} y={y0 + 56} width={14} height={fy - y0 - 66} fill="url(#rl-steel-v)" />
        <rect x={548} y={y0 + 66} width={46} height={30} rx={4} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      </g>
      <rect x={566} y={y0 + 96} width={10} height={16} fill="#5c6269" />
      <g className={'s7-stir' + (run && m(5) ? '' : ' v-paused')} style={{ '--v-dur': dur(5, 0.18) }}>
        <rect x={563} y={y0 + 112} width={16} height={12} rx={2} fill="url(#rl-steel-v)" />
        <rect x={566} y={y0 + 112} width={3} height={12} fill="#444" />
      </g>
      <path d={`M560 ${y0 + 66} q-12 -20 -26 -26`} stroke="#d9a520" strokeWidth={5} fill="none" opacity=".7" />
      <Motor s={s} n={5} x={548} y={fy + 22} />
      {/* labeller */}
      <g filter="url(#rl-shadow)"><rect x={630} y={y0 + 74} width={70} height={58} rx={5} fill="url(#rl-steel)" filter="url(#rl-brushed)" /></g>
      <g className={'v-spin' + (run && m(6) ? '' : ' v-paused')} style={{ '--v-dur': dur(6, 1.6) }}>
        <circle cx={654} cy={y0 + 103} r={18} fill="#f2efe6" stroke="#9a968c" />
        <circle cx={654} cy={y0 + 103} r={6} fill="#5c6269" />
        <rect x={652} y={y0 + 86} width={4} height={10} fill="#2e7d32" />
      </g>
      <circle cx={684} cy={y0 + 103} r={7} fill="url(#rl-steel)" stroke="#55595e" />
      <Motor s={s} n={6} x={640} y={fy + 22} />
      {/* checkweigher with photo eye */}
      <rect x={740} y={fy + 10} width={70} height={22} rx={3} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      <rect x={748} y={y0 + 96} width={56} height={30} rx={3} fill="#22262b" stroke="#4a5058" />
      <rect x={752} y={y0 + 100} width={48} height={14} rx={2} fill="#0d1a10" />
      <text x={776} y={y0 + 111} fontSize={9} fill={COLORS.green} textAnchor="middle" fontFamily={MONO} fontWeight={600}>{s.powered ? fix(s.num('FillTarget') + (s.num('Vibration') - 1.9) * 2, 1) : ''}</text>
      <text x={776} y={y0 + 122} fontSize={5.5} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>g · checkweigher</text>
      <rect x={730} y={fy - 30} width={5} height={24} fill="#22262b" />
      <rect x={818} y={fy - 30} width={5} height={24} fill="#22262b" />
      {s.powered && <line x1={735} y1={fy - 14} x2={818} y2={fy - 14} stroke={COLORS.red} strokeWidth={1} opacity={s.bool('PartPresent') ? 0.25 : 0.8} strokeDasharray={s.bool('PartPresent') ? '2 3' : undefined} />}
      <Led x={732} y={fy - 34} r={2} color="yellow" mode={led(s.powered && s.bool('PartPresent'))} title="Part present photo eye" />
      <Motor s={s} n={7} x={790} y={fy + 22} />
      {/* case packer (M8) */}
      <g filter="url(#rl-shadow)"><rect x={880} y={y0 + 60} width={92} height={fy - y0 - 40} rx={5} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
      <rect x={888} y={y0 + 70} width={76} height={70} rx={3} fill="url(#rl-glass)" opacity=".35" />
      <path d={`M896 ${fy - 2} v-30 h60 v30 z`} fill="#b48a52" stroke="#6e5424" />
      <path d={`M896 ${fy - 32} l10 -10 h60 l-10 10 z`} fill="#c9a06a" stroke="#6e5424" />
      <Motor s={s} n={8} x={908} y={fy + 22} />

      {/* readouts */}
      <Readout x={160} y={y0 + 30} label="Line speed" value={fix(speed, 1)} unit={`/ ${fix(sp, 0)} ppm`} w={112} tone={starved || jam ? 'warn' : undefined} />
      <Readout x={636} y={y0 + 30} label="OEE (A·P·Q)" value={fix(s.num('OEE'), 1)} unit={`% ${fix(s.num('Availability'), 0)}·${fix(s.num('Performance'), 0)}·${fix(s.num('Quality'), 0)}`} w={138} />
      <Readout x={780} y={y0 + 30} label="Good / reject" value={s.num('GoodCount')} unit={`/ ${s.num('RejectCount')}`} w={110} />
      <Readout x={896} y={y0 + 30} label="Cycle" value={fix(s.num('CycleTime'), 0)} unit="ms" w={78} />
      <text x={30} y={y0 + 268} fontSize={7.5} fill="#6f7780" fontFamily={F}>Power {fix(s.num('Power'), 1)} kW · {fix(s.num('Voltage'), 0)} V · air {fix(s.num('AirPressure'), 2)} bar · vibration {fix(s.num('Vibration'), 2)} mm/s · ambient {fix(s.num('AmbientTemp'), 0)} °C / {fix(s.num('Humidity'), 0)} %RH · energy {fix(s.num('EnergyTotal'), 0)} kWh · last stop reason {s.num('LastStopReason')}</text>
      {!s.powered && <rect x={16} y={y0} width={968} height={276} rx={6} fill="#000" opacity={0.45} />}
    </g>
  );
}
