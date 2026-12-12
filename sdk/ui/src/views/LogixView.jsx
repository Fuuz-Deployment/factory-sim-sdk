/*
 * LogixView.jsx — the enip-logix simulator: a 1756-style chassis (power supply, Logix CPU with its
 * scrolling status display and key switch, Ethernet module, digital and analog I/O with removable
 * terminal blocks, fillers) on a galvanised back plate between wiring ducts, and the packaging line the
 * program runs. Original line art in the rough form factor; lights from live state.
 */
import React from 'react';
import { ViewStyles, RealDefs, Duct, Wires, Led, StackLight, Rj45, Display, Screw, Vents, Belt, Readout, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { OperatorPanel } from './panel.jsx';

const W = 1000, H = 660;
const SLOT = 42, CH_X = 120, CH_Y = 58, CH_H = 250;
const DUCT_TOP = 14, DUCT_BOT = 326, PLATE_Y = 10, PLATE_H = 350;

export default function LogixView({ s, settings, hmi }) {
  const slots = Math.max(4, Math.min(17, +settings.chassisSize || 10));
  const cpuSlot = +settings.slot || 0;
  const id = s.device.identity || {};
  const mods = moduleList(s, slots, cpuSlot);
  const plateW = CH_X + slots * SLOT + 50 - 16;
  const enSlot = mods.findIndex(m => m.kind === 'en');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${id.productName || 'Logix controller'} chassis and packaging line, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="lx-plate" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#d4d8dc" /><stop offset=".6" stopColor="#b9bec3" /><stop offset="1" stopColor="#a7acb1" /></linearGradient>
        <linearGradient id="lx-mod" x1="0" x2="1"><stop offset="0" stopColor="#45484c" /><stop offset=".08" stopColor="#36393c" /><stop offset=".9" stopColor="#2a2c2f" /><stop offset="1" stopColor="#1c1d1f" /></linearGradient>
        <linearGradient id="lx-ps" x1="0" x2="1"><stop offset="0" stopColor="#4d5054" /><stop offset=".1" stopColor="#3b3e42" /><stop offset="1" stopColor="#26282b" /></linearGradient>
        <linearGradient id="lx-rtb" x1="0" x2="1"><stop offset="0" stopColor="#2f3236" /><stop offset=".5" stopColor="#232528" /><stop offset="1" stopColor="#1a1b1d" /></linearGradient>
        <linearGradient id="lx-chassis" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8e949a" /><stop offset=".04" stopColor="#c5cace" /><stop offset=".08" stopColor="#7b8187" /><stop offset=".92" stopColor="#6c7278" /><stop offset=".96" stopColor="#b8bdc2" /><stop offset="1" stopColor="#7b8187" /></linearGradient>
        <linearGradient id="lx-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#262a2e" /><stop offset=".8" stopColor="#1d2023" /><stop offset=".8" stopColor="#363a3f" /><stop offset="1" stopColor="#272a2e" /></linearGradient>
        <linearGradient id="lx-panel" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#1f2327" /><stop offset="1" stopColor="#15181b" /></linearGradient>
      </defs>

      {/* galvanised back plate with wiring ducts top and bottom */}
      <g filter="url(#rl-shadow)"><rect x={16} y={PLATE_Y} width={plateW} height={PLATE_H} rx={4} fill="url(#lx-plate)" filter="url(#rl-zinc)" /></g>
      <rect x={16} y={PLATE_Y} width={plateW} height={PLATE_H} rx={4} fill="url(#rl-vignette)" />
      <Duct x={24} y={DUCT_TOP} w={plateW - 16} h={24} />
      {[22, 16 + plateW - 6].map(x => <Screw key={x} x={x} y={46} r={3.4} />)}
      {[22, 16 + plateW - 6].map(x => <Screw key={'b' + x} x={x} y={318} r={3.4} />)}

      {/* chassis: steel frame and backplane, modules in their slots */}
      <g filter="url(#rl-shadow)">
        <rect x={CH_X - 6} y={CH_Y - 10} width={slots * SLOT + 12} height={CH_H + 20} rx={3} fill="url(#lx-chassis)" stroke="#4d5156" />
      </g>
      <rect x={CH_X - 2} y={CH_Y - 4} width={slots * SLOT + 4} height={CH_H + 8} fill="#1f2124" />
      <PowerSupply s={s} />
      <g filter="url(#rl-shadow)">
        {mods.map((m, i) => <Module key={i} x={CH_X + i * SLOT} m={m} s={s} />)}
      </g>
      {Array.from({ length: slots }, (_, i) => <text key={i} x={CH_X + i * SLOT + SLOT / 2} y={CH_Y + CH_H + 8} fontSize={6} fill="#e8eaed" textAnchor="middle" fontFamily="Roboto, sans-serif">{i}</text>)}
      {/* field wiring from the removable terminal blocks into the bottom duct */}
      {mods.map((m, i) => ['di', 'do', 'ai', 'tc'].includes(m.kind) && (
        <Wires key={'w' + i} points={Array.from({ length: 7 }, (_, k) => [CH_X + i * SLOT + 8 + k * 4.2, CH_Y + 238])} toY={DUCT_BOT + 8} width={1.7} sag={0.35}
          colors={m.kind === 'do' ? ['#1f4ea8', '#1f4ea8', '#c62828', '#1f4ea8'] : m.kind === 'di' ? ['#1f4ea8', '#e0e0e0', '#1f4ea8', '#e0e0e0'] : ['#1b1b1b', '#e0e0e0', '#c62828', '#1b1b1b']} />
      ))}
      <Duct x={24} y={DUCT_BOT} w={plateW - 16} h={28} />
      {/* Ethernet patch cables from the CPU and EN2T ports down the module edge into the bottom duct */}
      {mods.map((m, i) => m.kind === 'cpu' && <PatchCable key={'pc' + i} x={CH_X + i * SLOT + 20} y={CH_Y + 147} toX={CH_X + i * SLOT + 37} toY={DUCT_BOT + 10} color="#1f7fd1" />)}
      {enSlot >= 0 && <PatchCable x={CH_X + enSlot * SLOT + 20} y={CH_Y + 147} toX={CH_X + enSlot * SLOT + 37} toY={DUCT_BOT + 10} color="#f2c200" />}
      {!s.powered && <rect x={CH_X - 6} y={CH_Y - 10} width={slots * SLOT + 12} height={CH_H + 20} fill="#000" opacity={0.28} />}

      <OperatorPanel s={s} hmi={hmi} x={CH_X + slots * SLOT + 70} y={14} title={s.device.name}
        estopActive={s.active.some(a => a.id === 'ESTOP')} alarmText={s.active.length ? s.active.map(a => a.text || a.id).join(', ') : ''}
        lines={[
          { label: 'Recipe', value: s.tag('Recipe_Name') || '—' },
          { label: 'Line speed', value: s.num('Line_Speed'), unit: 'bpm', digits: 0 },
          { label: 'Speed setpoint', value: s.num('Line_SpeedSP'), unit: 'bpm', tag: 'Line_SpeedSP', digits: 0 },
          { label: 'OEE', value: s.num('Line_OEE'), unit: '%' },
          { label: 'Good / rejects', value: `${s.num('Line_GoodCount')} / ${s.num('Line_RejectCount')}` }
        ]} />
      <g filter="url(#rl-soft)"><StackLight x={CH_X + slots * SLOT + 345} y={40} stack={s.stack} w={30} seg={30} /></g>
      <text x={CH_X + slots * SLOT + 360} y={262} fontSize={9} fill="var(--mes-text-secondary, #888)" textAnchor="middle" fontFamily="Roboto, sans-serif">Tower light</text>

      <Line s={s} />
    </svg>
  );
}

/* an Ethernet patch cable: the plug in the jack, then down the module's edge into the duct below */
function PatchCable({ x, y, toX, toY, color }) {
  const d = `M${x} ${y} C ${x} ${y + 26}, ${toX} ${y + 14}, ${toX} ${y + 44} L ${toX} ${toY - 20} C ${toX} ${toY - 8}, ${toX - 4} ${toY - 4}, ${toX - 4} ${toY}`;
  return (
    <g fill="none" strokeLinecap="round">
      <rect x={x - 6} y={y - 4} width={12} height={8} rx={2} fill={color} stroke="#000" strokeOpacity=".4" />
      <path d={d} stroke="#000" strokeOpacity=".4" strokeWidth={6} />
      <path d={d} stroke={color} strokeWidth={4.4} />
      <path d={d} stroke="#fff" strokeOpacity=".35" strokeWidth={1.2} transform="translate(-1 0)" />
    </g>
  );
}

/* what sits in each slot: CPU in its slot, Ethernet module next, then DI, DO, analog, thermocouple, fillers */
function moduleList(s, slots, cpuSlot) {
  const order = ['en', 'di', 'do', 'ai', 'tc'];
  const out = [];
  let k = 0;
  for (let i = 0; i < slots; i++) { out.push(i === cpuSlot ? { kind: 'cpu' } : { kind: order[k++] || 'blank' }); }
  return out;
}

function PowerSupply({ s }) {
  const x = 32, y = CH_Y - 6, w = 78, h = CH_H + 12;
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={3} fill="url(#lx-ps)" stroke="#111" filter="url(#rl-plastic)" /></g>
      <rect x={x + 2} y={y + 1} width={w - 4} height={3} rx={1.5} fill="#fff" opacity={0.12} />
      <Vents x={x + 10} y={y + 14} w={w - 20} n={10} gap={5} color="#16171a" />
      <Led x={x + w / 2} y={y + 80} r={4} color="green" mode={led(s.powered)} title="POWER" />
      <text x={x + w / 2} y={y + 94} fontSize={6.5} fill="#ccc" textAnchor="middle" fontFamily="Roboto, sans-serif">POWER</text>
      <rect x={x + 14} y={y + 106} width={w - 28} height={34} rx={2} fill="#e6e6e3" />
      <text x={x + w / 2} y={y + 120} fontSize={7} fill="#222" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">PS 120/240</text>
      <text x={x + w / 2} y={y + 132} fontSize={5.5} fill="#555" textAnchor="middle" fontFamily="Roboto, sans-serif">VAC power supply</text>
      {/* terminal cover and mains terminals */}
      <rect x={x + 8} y={y + 150} width={w - 16} height={60} rx={2} fill="url(#lx-rtb)" stroke="#000" />
      {Array.from({ length: 3 }, (_, i) => (
        <g key={i}>
          <rect x={x + 14 + i * 18} y={y + 162} width={14} height={22} rx={1} fill="#141516" stroke="#3a3a3a" />
          <Screw x={x + 21 + i * 18} y={y + 170} r={3.6} />
          <text x={x + 21 + i * 18} y={y + 192} fontSize={5} fill="#bbb" textAnchor="middle" fontFamily="Roboto, sans-serif">{['L1', 'N', 'PE'][i]}</text>
        </g>
      ))}
      <Wires points={[[x + 21, y + 178], [x + 39, y + 178], [x + 57, y + 178]]} toY={DUCT_BOT + 8} width={2.4} sag={0.4} colors={['#6d4c2f', '#1f4ea8', '#4caf50']} />
      <Vents x={x + 10} y={y + 230} w={w - 20} n={4} gap={5} color="#16171a" />
    </g>
  );
}

function Module({ x, m, s }) {
  const y = CH_Y, w = SLOT - 2, h = CH_H;
  const body = (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={2} fill="url(#lx-mod)" stroke="#111" filter="url(#rl-plastic)" />
      <rect x={x + 2} y={y + 1} width={w - 4} height={3} rx={1.5} fill="#fff" opacity={0.12} />
      <rect x={x + w / 2 - 6} y={y - 6} width={12} height={6} rx={1} fill="#2a2c2f" />
    </g>
  );
  const nameplate = (top, bottom, ny = y + h - 40) => (
    <g>
      <rect x={x + 3} y={ny} width={w - 6} height={28} rx={1} fill="#e6e6e3" />
      <rect x={x + 3} y={ny} width={w - 6} height={4} fill="#c62828" opacity=".85" />
      <text x={x + w / 2} y={ny + 15} fontSize={String(top).length > 7 ? 4.6 : 6} fill="#222" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">{top}</text>
      <text x={x + w / 2} y={ny + 24} fontSize={4.6} fill="#555" textAnchor="middle" fontFamily="Roboto, sans-serif">{bottom}</text>
    </g>
  );
  if (m.kind === 'blank') {
    return <g><rect x={x} y={y} width={w} height={h} rx={2} fill="#55595e" stroke="#2f3236" filter="url(#rl-plastic)" /><Vents x={x + 8} y={y + 20} w={w - 16} n={30} gap={7} color="#45494e" /></g>;
  }
  if (m.kind === 'cpu') {
    const id = s.device.identity || {};
    const major = s.fault === 'major';
    const prog = s.device.run !== 'run';
    const text = !s.powered ? '' : major ? (s.active.find(a => /major/i.test(a.category || '') || /MAJOR/.test(a.id))?.id?.replace(/^MAJOR_FAULT_/, 'Major Fault ').replace(/_/g, ':') || 'Major Fault') : prog ? 'PROG' : `RUN ${s.device.name || ''}`;
    const key = prog ? -35 : 0;
    return (
      <g>
        {body}
        <Display x={x + 3} y={y + 8} w={w - 6} h={16} text={text} chars={4} fontSize={10} />
        {[['RUN', 'green', led(s.powered && s.running)], ['FORCE', 'amber', 'off'], ['SD', 'green', s.powered && s.comm.rate > 2 ? 'flicker' : 'off'],
          ['OK', major ? 'red' : 'green', !s.powered ? 'off' : major ? 'blink' : 'on']].map(([l, c, mode], i) => (
          <g key={l}><Led x={x + 9} y={y + 36 + i * 12} r={2.6} color={c} mode={mode} title={l} /><text x={x + 15} y={y + 38 + i * 12} fontSize={5} fill="#ccc" fontFamily="Roboto, sans-serif">{l}</text></g>
        ))}
        {/* key switch */}
        <circle cx={x + w / 2} cy={y + 104} r={10} fill="url(#rl-steel)" stroke="#555" />
        <circle cx={x + w / 2} cy={y + 104} r={7.5} fill="#1b1c1e" />
        <rect x={x + w / 2 - 2} y={y + 95} width={4} height={18} rx={1.5} fill="#c9a227" stroke="#7a6010" strokeWidth={0.5} transform={`rotate(${key} ${x + w / 2} ${y + 104})`} style={{ transition: 'transform .3s' }} />
        <text x={x + 5} y={y + 124} fontSize={4.6} fill="#aaa" fontFamily="Roboto, sans-serif">PROG</text>
        <text x={x + w / 2} y={y + 90} fontSize={4.6} fill="#aaa" textAnchor="middle" fontFamily="Roboto, sans-serif">RUN</text>
        <text x={x + w - 5} y={y + 124} fontSize={4.6} fill="#aaa" textAnchor="end" fontFamily="Roboto, sans-serif">REM</text>
        <Rj45 x={x + 11} y={y + 136} w={18} h={15} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} label="ENET" labelColor="#bbb" />
        <rect x={x + 13} y={y + 166} width={14} height={6} rx={1} fill="#111" stroke="#444" />
        <text x={x + w / 2} y={y + 180} fontSize={4.6} fill="#aaa" textAnchor="middle" fontFamily="Roboto, sans-serif">USB</text>
        {nameplate(String(id.productName || '1756-L83E').replace(/\/.*$/, '').replace(/^1756-/, ''), `rev ${id.revision || '—'}`)}
      </g>
    );
  }
  if (m.kind === 'en') {
    return (
      <g>
        {body}
        <Display x={x + 3} y={y + 8} w={w - 6} h={16} text={s.powered ? (s.linkUp ? `${s.comm.clients} CONN ${fix(s.comm.rate, 0)}/S` : 'LINK DOWN') : ''} chars={4} fontSize={10} color="#ff5a2a" />
        {[['OK', 'green', led(s.powered)], ['NET', s.linkUp ? 'green' : 'red', !s.powered ? 'off' : s.linkUp ? (s.comm.clients ? 'on' : 'blink') : 'blink'], ['LINK', 'green', s.linkUp && s.comm.rate > 0 ? 'flicker' : led(s.linkUp)]].map(([l, c, mode], i) => (
          <g key={l}><Led x={x + 9} y={y + 36 + i * 12} r={2.6} color={c} mode={mode} title={l} /><text x={x + 15} y={y + 38 + i * 12} fontSize={5} fill="#ccc" fontFamily="Roboto, sans-serif">{l}</text></g>
        ))}
        <Rj45 x={x + 11} y={y + 136} w={18} h={15} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} label="10/100" labelColor="#bbb" />
        {nameplate('EN2T', 'EtherNet/IP')}
      </g>
    );
  }
  const io = ioPoints(s, m.kind);
  const tall = io.leds.length > 8;
  return (
    <g>
      {body}
      <rect x={x + 3} y={y + 6} width={w - 6} height={tall ? 112 : 70} rx={1} fill="#151618" />
      <text x={x + w / 2} y={y + 15} fontSize={5} fill="#ddd" textAnchor="middle" fontFamily="Roboto, sans-serif">{io.title}</text>
      {io.leds.map((p, i) => (
        <g key={i}>
          <Led x={x + 10 + (i % 2) * 18} y={y + 24 + Math.floor(i / 2) * 11} r={2.4} color={io.color} mode={!s.powered ? 'off' : p.mode} title={p.label} />
          <text x={x + 14 + (i % 2) * 18} y={y + 26 + Math.floor(i / 2) * 11} fontSize={4} fill="#aaa" fontFamily="Roboto, sans-serif">{i}</text>
        </g>
      ))}
      <g><Led x={x + 10} y={y + (tall ? 128 : 86)} r={2.6} color="green" mode={led(s.powered)} title="OK" /><text x={x + 16} y={y + (tall ? 130 : 88)} fontSize={5} fill="#ccc" fontFamily="Roboto, sans-serif">OK</text></g>
      {nameplate(io.part, io.desc, y + 136)}
      {/* removable terminal block: a hinged cover over two rows of screw terminals */}
      <g filter="url(#rl-soft)">
        <rect x={x + 2} y={y + 168} width={w - 4} height={76} rx={2} fill="url(#lx-rtb)" stroke="#000" />
        <rect x={x + 2} y={y + 168} width={w - 4} height={5} rx={1} fill="#3d4146" />
      </g>
      {Array.from({ length: 7 }, (_, k) => (
        <g key={k}>
          <rect x={x + 5} y={y + 177 + k * 8.4} width={w - 10} height={7} rx={1} fill="#141516" stroke="#34373b" strokeWidth={0.6} />
          <circle cx={x + 11} cy={y + 180.5 + k * 8.4} r={2.2} fill="url(#rl-steel)" />
          <circle cx={x + w - 11} cy={y + 180.5 + k * 8.4} r={2.2} fill="url(#rl-steel)" />
        </g>
      ))}
    </g>
  );
}

function ioPoints(s, kind) {
  const not = id => !s.active.some(a => a.id === id);
  if (kind === 'di') {
    const pts = [
      ...[0, 1, 2, 3].map(i => ({ label: `CV${i} photo-eye`, on: s.bool(`CV${i}_PhotoEye`) })),
      ...[0, 1, 2, 3].map(i => ({ label: `CV${i} jam switch`, on: s.bool(`CV${i}_Jam`) })),
      { label: 'HMI start', on: s.bool('HMI_Start') }, { label: 'HMI stop', on: s.bool('HMI_Stop') }, { label: 'HMI reset', on: s.bool('HMI_Reset') },
      { label: 'E-stop OK', on: not('ESTOP') }, { label: 'Guards closed', on: not('GUARD_OPEN') }, { label: 'Air OK', on: not('LOW_AIR') },
      { label: 'Labels OK', on: not('LABEL_LOW') }, { label: 'Reject bin OK', on: not('REJECT_FULL') }
    ];
    return { title: 'DC INPUT', part: 'IB16', desc: '16 pt 24 V DC in', color: 'amber', leds: pts.map(p => ({ label: p.label, mode: led(p.on) })) };
  }
  if (kind === 'do') {
    const pts = [
      ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => ({ label: `${s.tag(`M${i}_Name`) || 'Motor ' + i} run`, on: s.bool(`M${i}_Run`) })),
      ...[0, 1, 2, 3].map(i => ({ label: `CV${i} run`, on: s.bool(`CV${i}_Run`) })),
      { label: 'Line running lamp', on: s.bool('Line_Running') }, { label: 'Line fault lamp', on: s.bool('Line_Faulted') },
      { label: 'Horn', mode: s.alarm === 'new' ? 'blink' : 'off' }, { label: 'Reject solenoid', mode: s.running && s.num('Line_RejectCount') > 0 && /run/i.test(s.state) ? 'flicker' : 'off' }
    ];
    return { title: 'DC OUTPUT', part: 'OB16', desc: '16 pt 24 V DC out', color: 'amber', leds: pts.map(p => ({ label: p.label, mode: p.mode || led(p.on) })) };
  }
  if (kind === 'ai') { return { title: 'ANALOG IN', part: 'IF8', desc: '8 ch analog in', color: 'green', leds: [] }; }
  return { title: 'THERMOCPL', part: 'IT6I', desc: '6 ch thermocouple', color: 'green', leds: [] };
}

/* a glass bottle with product and a red crown cap, standing on the belt at (bx, by) */
function Bottle({ bx, by }) {
  return (
    <g>
      <path d={`M${bx} ${by} v-15 q0 -4 3 -6 v-5 h6 v5 q3 2 3 6 v15 q0 2 -2 2 h-8 q-2 0 -2 -2 z`} fill="url(#rl-glass)" stroke="#6fa6c8" strokeWidth={0.5} />
      <rect x={bx + 1.4} y={by - 14} width={9.2} height={14} rx={1.5} fill="#5a2a12" opacity=".8" />
      <rect x={bx + 2.2} y={by - 14} width={2} height={14} fill="#fff" opacity=".3" />
      <rect x={bx + 2.6} y={by - 29} width={6.8} height={4} rx={1} fill="#d32f2f" />
      <rect x={bx} y={by - 11} width={12} height={6} fill="#f4f1e8" opacity=".9" />
    </g>
  );
}

/* the packaging line: stainless stations along one conveyor, glass bottles moving while it runs */
function Line({ s }) {
  const y0 = 372, run = s.powered && s.running && /run/i.test(s.state);
  const speed = s.num('Line_Speed'), sp = s.num('Line_SpeedSP') || 240;
  const jam = [0, 1, 2, 3].some(i => s.bool(`CV${i}_Jam`));
  const st = [0, 1, 2, 3, 4, 5, 6, 7];
  const sw = 108, sx = 36;
  const beltY = y0 + 136;
  return (
    <g>
      <rect x={16} y={y0} width={968} height={276} rx={6} fill="url(#lx-floor)" stroke="#33373c" />
      <text x={30} y={y0 + 18} fontSize={10} fill="#9aa0a6" fontFamily="Roboto, sans-serif">{s.device.description || 'Packaging line'} · recipe {s.tag('Recipe_Name') || '—'} · {s.tag('Line_StateText') || s.state}</text>
      {st.map(i => {
        const on = s.bool(`M${i}_Run`), f = s.bool(`M${i}_Fault`);
        const x = sx + i * (sw + 3);
        return (
          <g key={i}>
            {/* stainless station guard with a dark inset panel */}
            <g filter="url(#rl-shadow)"><rect x={x} y={y0 + 28} width={sw} height={84} rx={5} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
            <rect x={x + 1} y={y0 + 29} width={sw - 2} height={3} rx={1.5} fill="#fff" opacity=".35" />
            <rect x={x + 4} y={y0 + 34} width={sw - 8} height={74} rx={3} fill="url(#lx-panel)" stroke={f ? COLORS.red : on && s.powered ? COLORS.green : '#0b0c0e'} strokeWidth={f || on ? 1.6 : 1} className={f ? 'v-blink' : undefined} />
            <rect x={x + 4} y={y0 + 34} width={sw - 8} height={74} rx={3} fill="url(#rl-glass)" opacity=".06" />
            <text x={x + 9} y={y0 + 46} fontSize={8} fill="#e0e0e0" fontFamily="Roboto, sans-serif">{s.tag(`M${i}_Name`) || 'Motor ' + i}</text>
            <Led x={x + sw - 12} y={y0 + 43} r={3.4} color={f ? 'red' : 'green'} mode={!s.powered ? 'off' : f ? 'blink' : led(on)} />
            {/* motor with a spinning fan cowl */}
            <circle cx={x + 24} cy={y0 + 80} r={15} fill="url(#rl-steel)" stroke="#55595e" />
            <g className={'v-spin' + (on && run ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.4, 60 / Math.max(1, s.num(`M${i}_Speed`)))}s` }}>
              <circle cx={x + 24} cy={y0 + 80} r={11} fill="#2a2d31" />
              {[0, 60, 120].map(a => <rect key={a} x={x + 23} y={y0 + 70} width={2} height={20} rx={1} fill="#9aa0a6" transform={`rotate(${a} ${x + 24} ${y0 + 80})`} />)}
            </g>
            <circle cx={x + 24} cy={y0 + 80} r={3} fill="#c9ced3" />
            <text x={x + 44} y={y0 + 70} fontSize={7} fill="#9aa0a6" fontFamily='"Roboto Mono", monospace'>{fix(s.num(`M${i}_Speed`), 1)} Hz</text>
            <text x={x + 44} y={y0 + 81} fontSize={7} fill="#9aa0a6" fontFamily='"Roboto Mono", monospace'>{fix(s.num(`M${i}_Amps`), 1)} A</text>
            <text x={x + 44} y={y0 + 92} fontSize={7} fill={s.num(`M${i}_Temp`) > 70 ? COLORS.amber : '#9aa0a6'} fontFamily='"Roboto Mono", monospace'>{fix(s.num(`M${i}_Temp`), 0)} °C</text>
          </g>
        );
      })}
      {/* stainless conveyor frame, rubber top chain, legs */}
      <g filter="url(#rl-shadow)">
        {[60, 280, 500, 720, 940].map(lx => <rect key={lx} x={lx} y={beltY + 14} width={8} height={36} fill="url(#rl-steel-v)" />)}
        {[60, 280, 500, 720, 940].map(lx => <rect key={'f' + lx} x={lx - 6} y={beltY + 48} width={20} height={4} rx={1} fill="#6d737a" />)}
      </g>
      <Belt x={30} y={beltY} w={940} h={14} running={run} speed={speed / 300} jam={jam} />
      <rect x={30} y={beltY - 4} width={940} height={3} rx={1.5} fill="url(#rl-steel)" opacity=".9" />
      <clipPath id="lx-belt"><rect x={36} y={beltY - 34} width={928} height={36} /></clipPath>
      <g clipPath="url(#lx-belt)">
        <g className={'v-slide' + (run && !jam ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.25, 1.4 - speed / 300)}s`, '--v-step': '32px' }}>
          {Array.from({ length: 31 }, (_, i) => <Bottle key={i} bx={4 + i * 32} by={beltY - 1} />)}
        </g>
      </g>
      <rect x={30} y={beltY - 7} width={940} height={2.5} rx={1} fill="url(#rl-steel)" opacity=".75" />
      {[0, 1, 2, 3].map(i => {
        const x = 150 + i * 230, eye = s.bool(`CV${i}_PhotoEye`), j = s.bool(`CV${i}_Jam`);
        return (
          <g key={i}>
            <rect x={x - 1} y={beltY + 14} width={10} height={14} rx={1.5} fill="#2b2e33" stroke="#555" />
            <Led x={x + 4} y={beltY + 19} r={1.8} color="amber" mode={!s.powered ? 'off' : led(eye)} title={`CV${i} photo-eye`} />
            <line x1={x + 4} y1={beltY - 2} x2={x + 4} y2={beltY - 30} stroke={eye && s.powered ? COLORS.red : '#552222'} strokeWidth={1.2} strokeDasharray="2 2" opacity={eye ? 0.9 : 0.4} />
            <text x={x + 14} y={beltY + 26} fontSize={7} fill={j ? COLORS.red : '#9aa0a6'} fontFamily="Roboto, sans-serif">CV{i} {j ? 'JAM' : `${s.num(`CV${i}_Count`)}`}</text>
          </g>
        );
      })}
      <Readout x={36} y={y0 + 196} label="Line speed" value={fix(speed, 0)} unit={`/ ${fix(sp, 0)} bpm`} w={124} />
      <Readout x={168} y={y0 + 196} label="OEE" value={fix(s.num('Line_OEE'), 1)} unit="%" w={80} />
      <Readout x={256} y={y0 + 196} label="Good" value={s.num('Line_GoodCount')} w={100} />
      <Readout x={364} y={y0 + 196} label="Rejects" value={s.num('Line_RejectCount')} w={90} />
      <Readout x={462} y={y0 + 196} label="Air" value={fix(s.num('AI_InfeedAir'), 2)} unit="bar" w={84} tone={s.num('AI_InfeedAir') < 5 ? 'warn' : undefined} />
      <Readout x={554} y={y0 + 196} label="Product temp" value={fix(s.num('AI_ProductTemp'), 1)} unit="°C" w={96} />
      <Readout x={658} y={y0 + 196} label="Energy" value={fix(s.num('Line_EnergyKWh'), 0)} unit="kWh" w={96} />
      <Readout x={762} y={y0 + 196} label="Cycle" value={s.num('Line_CycleTime_ms')} unit="ms" w={84} />
      {s.active.length > 0 && (
        <g>
          <rect x={36} y={y0 + 234} width={928} height={22} rx={3} fill="#3d1a18" stroke={COLORS.red} className={s.alarm === 'new' ? 'v-blink' : undefined} />
          <text x={46} y={y0 + 249} fontSize={9} fill="#ffb3b1" fontFamily="Roboto, sans-serif">{s.active.length} active alarm{s.active.length > 1 ? 's' : ''}: {s.active.map(a => a.id).join(', ')}{s.alarm === 'new' ? ' (unacknowledged)' : ''}</text>
        </g>
      )}
      {!s.powered && <rect x={16} y={y0} width={968} height={276} rx={6} fill="#000" opacity={0.45} />}
    </g>
  );
}
