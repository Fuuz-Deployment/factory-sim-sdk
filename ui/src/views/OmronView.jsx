/*
 * OmronView.jsx — the omron-nx simulator: an NX/NJ-style CPU (or a CP2E-style brick) with I/O on a DIN
 * rail, a tower light, and the flow-wrapper cell it runs (film reel, infeed, sealing jaws, checkweigher).
 * Original line art in the rough form factor of the hardware; every light comes from live sim state.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ViewStyles, RealDefs, Duct, DinRail, Wires, PatchCable, Led, LedRow, StackLight, Rj45, Screw, Vents, Belt, Readout, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { OperatorPanel } from './panel.jsx';

const W = 1000, H = 600;

/* a short pulse whenever a counter goes up (the reject gate firing) */
function usePulse(value, ms = 450) {
  const last = useRef(value);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (value > last.current) { setOn(true); const t = setTimeout(() => setOn(false), ms); last.current = value; return () => clearTimeout(t); }
    last.current = value;
    return undefined;
  }, [value, ms]);
  return on;
}

export default function OmronView({ s, hmi }) {
  const family = String(s.settingsFamily || s.device.identity?.model || '').toUpperCase();
  const cp2e = family.includes('CP2E');
  const heaters = Array.isArray(s.tag('FW_HeaterOutput')) ? s.tag('FW_HeaterOutput') : [0, 0, 0, 0];
  const rejectPulse = usePulse(s.num('CW_RejectUnder') + s.num('CW_RejectOver') + s.num('FW_RejectSeal'));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${s.device.identity?.model || 'Omron controller'} and flow wrapper, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="om-plate" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#d4d8dc" /><stop offset=".6" stopColor="#b9bec3" /><stop offset="1" stopColor="#a7acb1" /></linearGradient>
        <linearGradient id="om-body" x1="0" x2="1"><stop offset="0" stopColor="#45484c" /><stop offset=".08" stopColor="#36393c" /><stop offset=".9" stopColor="#2a2c2f" /><stop offset="1" stopColor="#1c1d1f" /></linearGradient>
        <linearGradient id="om-slice" x1="0" x2="1"><stop offset="0" stopColor="#3f4246" /><stop offset="1" stopColor="#2a2c2f" /></linearGradient>
        <linearGradient id="om-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#24272b" /><stop offset="1" stopColor="#1a1c1f" /></linearGradient>
      </defs>

      {/* control cabinet back plate with a DIN rail and wiring duct */}
      <g filter="url(#rl-shadow)"><rect x={16} y={10} width={590} height={328} rx={4} fill="url(#om-plate)" filter="url(#rl-zinc)" /></g>
      <rect x={16} y={10} width={590} height={328} rx={4} fill="url(#rl-vignette)" />
      <Duct x={28} y={14} w={566} h={22} />
      <DinRail x={28} y={166} w={566} />
      <Duct x={28} y={304} w={566} h={28} />
      {[22, 600].map(x => <Screw key={x} x={x} y={44} r={3.4} />)}
      {[22, 600].map(x => <Screw key={'s' + x} x={x} y={296} r={3.4} />)}

      {cp2e
        ? <g transform="translate(40 50) scale(1.4) translate(-70 -86)"><g filter="url(#rl-shadow)"><Cp2eBrick s={s} /></g></g>
        : <g transform="translate(44 40) scale(1.25) translate(-70 -70)"><NxRack s={s} heaters={heaters} rejectPulse={rejectPulse} /></g>}
      {!cp2e && <PatchCable x={44 + (70 + 116 + 9 - 70) * 1.25} y={40 + (70 + 52 - 70) * 1.25} toX={330} toY={30} />}

      <OperatorPanel s={s} hmi={hmi} x={630} y={14} title={s.device.name}
        estopActive={s.active.some(a => a.id === 'ESTOP')} alarmText={s.tag('FW_AlarmText')}
        lines={[
          { label: s.tag('FW_ProductName') || 'Product', value: `batch ${s.tag('FW_BatchNo') ?? '—'}` },
          { label: 'Pack rate', value: s.num('FW_PackRate'), unit: 'ppm' },
          { label: 'Rate setpoint', value: s.num('SP_PackRate'), unit: 'ppm', tag: 'SP_PackRate', digits: 0 },
          { label: 'Jaw temp setpoint', value: s.num('SP_JawTemp'), unit: '°C', tag: 'SP_JawTemp', digits: 0 },
          { label: 'Target weight', value: s.num('CW_TargetWeight'), unit: 'g', tag: 'CW_TargetWeight', digits: 1 }
        ]} />

      {/* tower light on the cabinet top */}
      <g filter="url(#rl-soft)"><StackLight x={905} y={40} stack={s.stack} w={30} seg={30} /></g>
      <text x={920} y={262} fontSize={9} fill="var(--mes-text-secondary, #888)" textAnchor="middle" fontFamily="Roboto, sans-serif">Tower light</text>

      <Wrapper s={s} heaters={heaters} rejectPulse={rejectPulse} />
    </svg>
  );
}

function NxRack({ s, heaters, rejectPulse }) {
  const id = s.device.identity || {};
  const x = 70, y = 70, w = 190, h = 210;
  const err = s.fault === 'major' ? 'on' : s.fault === 'minor' ? 'blink' : 'off';
  const act = s.linkUp && s.comm.rate > 0;
  const inputs = [
    ['E-STOP OK', s.bool('Sts_EStopOK')], ['GUARD', s.bool('Sts_GuardClosed')], ['FILM LOW', s.bool('Sts_FilmLow')], ['SPLICE', s.bool('Sts_Splice')],
    ['STARVED', s.bool('Sts_Starved')], ['BLOCKED', s.bool('Sts_Blocked')], ['AT TEMP', s.bool('Sts_HeatersAtTemp')], ['REJ EN', s.bool('Cfg_RejectEnable')]
  ];
  const heat = i => (s.powered && s.running && heaters[i] > 1 ? 'flicker' : 'off');
  const outputs = [
    ['MAIN DRV', led(s.powered && s.bool('Sts_Running'))], ['HTR TOP', heat(0)], ['HTR BOT', heat(1)], ['FIN L', heat(2)],
    ['FIN R', heat(3)], ['REJECT', led(s.powered && rejectPulse)], ['FAULT', led(s.powered && s.bool('Sts_Faulted'))], ['HORN', s.powered && s.alarm === 'new' ? 'blink' : 'off']
  ];
  const slice = (sx, title, items, color) => (
    <g key={title}>
      <rect x={sx} y={y} width={34} height={h} rx={2} fill="url(#om-slice)" stroke="#111" filter="url(#rl-plastic)" />
      <rect x={sx + 3} y={y + 6} width={28} height={10} rx={1} fill="#1c1e20" />
      <text x={sx + 17} y={y + 13.5} fontSize={6} fill="#d0d0d0" textAnchor="middle" fontFamily="Roboto, sans-serif">{title}</text>
      {items.map(([label, mode], i) => (
        <g key={label}>
          <Led x={sx + 9} y={y + 28 + i * 13} r={2.6} color={color} mode={typeof mode === 'string' ? mode : led(s.powered && mode)} title={label} />
          <text x={sx + 14} y={y + 30 + i * 13} fontSize={4.6} fill="#bdbdbd" fontFamily="Roboto, sans-serif">{label}</text>
        </g>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i}><rect x={sx + 5} y={y + 140 + i * 8} width={24} height={6} rx={1} fill="#141516" stroke="#3a3a3a" /><rect x={sx + 7} y={y + 141.5 + i * 8} width={4} height={3} rx={0.5} fill="#ff8a1f" /><circle cx={sx + 22} cy={y + 143 + i * 8} r={2} fill="url(#rl-steel)" /></g>
      ))}
      <Wires points={Array.from({ length: 8 }, (_, i) => [sx + 9 + (i % 2) * 2, y + 143 + i * 8])} toY={y + h + 8} width={1.6} sag={0.35}
        colors={title.startsWith('OUT') ? ['#1f4ea8', '#1f4ea8', '#c62828', '#1f4ea8'] : ['#1f4ea8', '#e0e0e0', '#1f4ea8', '#e0e0e0']} />
    </g>
  );
  return (
    <g filter="url(#rl-shadow)">
      {/* CPU unit */}
      <rect x={x} y={y} width={w} height={h} rx={4} fill="url(#om-body)" stroke="#111" strokeWidth={1.5} filter="url(#rl-plastic)" />
      <rect x={x + 2} y={y + 1} width={w - 4} height={3} rx={1.5} fill="#fff" opacity={0.12} />
      <rect x={x + 8} y={y + 8} width={70} height={92} rx={2} fill="#1d1f21" stroke="#3b3e42" />
      <LedRow x={x + 18} y={y + 20} r={3} gap={13.5} items={[
        { label: 'POWER', color: 'green', mode: led(s.powered) },
        { label: 'RUN', color: 'green', mode: led(s.powered && s.running) },
        { label: 'ERROR', color: 'red', mode: err, title: 'ERROR: lit on a major fault, flashing on a minor fault' },
        { label: 'BUSY', color: 'yellow', mode: s.powered && s.comm.rate > 0 && s.running ? 'flicker' : 'off', title: 'BUSY: controller servicing requests' },
        { label: 'SD PWR', color: 'green', mode: led(s.powered) },
        { label: 'SD BUSY', color: 'yellow', mode: 'off' }
      ]} />
      <rect x={x + 86} y={y + 8} width={96} height={30} rx={2} fill="#e6e6e3" />
      <text x={x + 134} y={y + 20} fontSize={9} fill="#202020" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">{id.model || 'NX102-9000'}</text>
      <text x={x + 134} y={y + 31} fontSize={6} fill="#444" textAnchor="middle" fontFamily="Roboto, sans-serif">Ver. {id.unitVersion || '—'} · {s.device.name}</text>
      {/* ports: EtherCAT and two EtherNet/IP ports */}
      <g>
        <Rj45 x={x + 90} y={y + 52} link={s.powered} act={s.powered && s.running} label="EtherCAT" />
        <Rj45 x={x + 116} y={y + 52} link={s.linkUp} act={act} label="PORT1" />
        <Rj45 x={x + 142} y={y + 52} link={false} label="PORT2" />
        <LedRow x={x + 98} y={y + 90} horizontal gap={22} r={2.4} fontSize={4.8} items={[
          { label: 'NET RUN', color: 'green', mode: led(s.linkUp) },
          { label: 'NET ERR', color: 'red', mode: s.powered && !s.linkUp ? 'blink' : 'off' },
          { label: 'EC RUN', color: 'green', mode: led(s.powered && s.running) }
        ]} />
      </g>
      <rect x={x + 8} y={y + 112} width={174} height={40} rx={2} fill="#232527" stroke="#3b3e42" />
      <text x={x + 14} y={y + 124} fontSize={6} fill="#9aa0a6" fontFamily="Roboto, sans-serif">IP {id.ip || '—'}</text>
      <text x={x + 14} y={y + 134} fontSize={6} fill="#9aa0a6" fontFamily="Roboto, sans-serif">Project {id.project || '—'}</text>
      <text x={x + 14} y={y + 144} fontSize={6} fill="#9aa0a6" fontFamily="Roboto, sans-serif">{s.comm.clients} client{s.comm.clients === 1 ? '' : 's'} · {fix(s.comm.rate, 1)} req/s</text>
      <rect x={x + 8} y={y + 160} width={60} height={8} rx={1} fill="#111" />
      <text x={x + 38} y={y + 178} fontSize={5} fill="#888" textAnchor="middle" fontFamily="Roboto, sans-serif">SD CARD</text>
      <rect x={x + 120} y={y + 160} width={62} height={40} rx={3} fill="#26282b" stroke="#3b3e42" />
      <text x={x + 151} y={y + 184} fontSize={5} fill="#888" textAnchor="middle" fontFamily="Roboto, sans-serif">BATTERY</text>
      <Vents x={x + 10} y={y + 186} w={100} n={4} />
      {/* I/O slices and end cover */}
      {slice(x + w + 4, 'IN 0-7', inputs, 'green')}
      {slice(x + w + 40, 'OUT 0-7', outputs, 'orange')}
      {slice(x + w + 76, 'IN 8-15', [['AIR OK', !s.active.some(a => a.id === 'AIR_LOW')], ['REG EYE', s.running && s.num('FW_RegError') < 1.8], ['JAW HOME', !s.running], ['CW LOAD', s.running], ['DOOR L', s.bool('Sts_GuardClosed')], ['DOOR R', s.bool('Sts_GuardClosed')], ['SPARE', false], ['SPARE', false]], 'green')}
      <rect x={x + w + 112} y={y} width={12} height={h} rx={2} fill="#2a2c2f" stroke="#111" />
      {!s.powered && <rect x={x - 4} y={y - 4} width={w + 132} height={h + 8} fill="#000" opacity={0.25} />}
    </g>
  );
}

function Cp2eBrick({ s }) {
  const id = s.device.identity || {};
  const x = 70, y = 86, w = 380, h = 176;
  const err = s.fault === 'major' ? 'on' : s.fault === 'minor' ? 'blink' : 'off';
  const ins = ['Sts_EStopOK', 'Sts_GuardClosed', 'Sts_FilmLow', 'Sts_Splice', 'Sts_Starved', 'Sts_Blocked', 'Sts_HeatersAtTemp', 'Cfg_RejectEnable'];
  const outs = ['Sts_Running', 'Sts_Faulted', 'Sts_Starved', 'Sts_Blocked'];
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={5} fill="#e9e9e4" stroke="#8a8a85" strokeWidth={1.5} />
      <rect x={x + 6} y={y + 6} width={w - 12} height={30} rx={2} fill="#4b4e52" />
      {Array.from({ length: 18 }, (_, i) => <Screw key={i} x={x + 18 + i * 20} y={y + 21} r={4} />)}
      <rect x={x + 6} y={y + h - 36} width={w - 12} height={30} rx={2} fill="#4b4e52" />
      {Array.from({ length: 14 }, (_, i) => <Screw key={'o' + i} x={x + 18 + i * 26} y={y + h - 21} r={4} />)}
      <LedRow x={x + 22} y={y + 54} r={3} gap={14} items={[
        { label: 'PWR', color: 'green', mode: led(s.powered) },
        { label: 'RUN', color: 'green', mode: led(s.powered && s.running) },
        { label: 'ERR/ALM', color: 'red', mode: err },
        { label: 'COMM', color: 'yellow', mode: s.linkUp && s.comm.rate > 0 ? 'flicker' : 'off' }
      ]} />
      <text x={x + 110} y={y + 56} fontSize={6} fill="#555" fontFamily="Roboto, sans-serif">IN</text>
      {ins.map((t, i) => <Led key={t} x={x + 124 + i * 11} y={y + 54} r={2.6} color="green" mode={led(s.powered && s.bool(t))} title={t} />)}
      <text x={x + 110} y={y + 72} fontSize={6} fill="#555" fontFamily="Roboto, sans-serif">OUT</text>
      {outs.map((t, i) => <Led key={t} x={x + 124 + i * 11} y={y + 70} r={2.6} color="orange" mode={led(s.powered && s.bool(t))} title={t} />)}
      <rect x={x + 230} y={y + 46} width={136} height={40} rx={2} fill="#fff" stroke="#bbb" />
      <text x={x + 298} y={y + 62} fontSize={10} fill="#222" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">{id.model || 'CP2E-N30DT-D'}</text>
      <text x={x + 298} y={y + 76} fontSize={6.5} fill="#555" textAnchor="middle" fontFamily="Roboto, sans-serif">Modbus TCP server FB · {s.comm.clients}/3 sockets</text>
      <Rj45 x={x + 236} y={y + 96} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} label="ETH 1" labelColor="#555" />
      <Rj45 x={x + 262} y={y + 96} label="ETH 2" labelColor="#555" />
      {!s.powered && <rect x={x} y={y} width={w} height={h} fill="#000" opacity={0.25} />}
    </g>
  );
}

/* the cell: film reel → infeed belt with bars → rotary jaws → outfeed → checkweigher with reject gate */
function Wrapper({ s, heaters, rejectPulse }) {
  const y0 = 350, run = s.powered && s.running && /run/i.test(s.state);
  const rate = s.num('FW_PackRate'), sp = s.num('SP_PackRate') || 120;
  const speed = Math.min(1, rate / 150);
  const reel = Math.max(14, Math.min(46, s.num('FW_RollDiameter') / 9));
  const jawT = s.num('FW_JawTempTop');
  const jawLow = s.active.some(a => a.id === 'JAW_TEMP_LOW');
  const jam = s.active.some(a => /JAM/.test(a.id)) || /jam/i.test(s.state);
  const spinDur = `${Math.max(0.3, 60 / Math.max(rate, 1))}s`;
  const weight = s.num('CW_LastWeight'), lo = s.num('CW_LowLimit'), hi = s.num('CW_HighLimit');
  return (
    <g>
      <rect x={16} y={y0} width={968} height={236} rx={6} fill="url(#om-floor)" stroke="#33373c" />
      {/* stainless machine frame under the conveyors and jaws */}
      <g filter="url(#rl-shadow)">
        <rect x={150} y={y0 + 176} width={560} height={30} rx={3} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
        {[170, 400, 560, 690].map(lx => <rect key={lx} x={lx} y={y0 + 206} width={12} height={22} fill="url(#rl-steel-v)" />)}
        <rect x={700} y={y0 + 132} width={130} height={74} rx={4} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      </g>
      <text x={30} y={y0 + 18} fontSize={10} fill="#9aa0a6" fontFamily="Roboto, sans-serif">{s.device.description || 'Flow wrapper'} · {s.tag('FW_ProductName') || ''} · {s.state}</text>
      {/* film reel and web */}
      <radialGradient id="om-film" cx=".4" cy=".35" r=".75"><stop offset="0" stopColor="#f3f7fb" /><stop offset=".55" stopColor="#bcc8d4" /><stop offset=".9" stopColor="#8d9aa8" /><stop offset="1" stopColor="#6d7986" /></radialGradient>
      <circle cx={112} cy={y0 + 84} r={reel} fill="#000" opacity=".35" filter="url(#rl-glow)" />
      <circle cx={110} cy={y0 + 80} r={reel} fill="url(#om-film)" stroke="#6d7986" strokeWidth={1.5} />
      {Array.from({ length: 5 }, (_, i) => <circle key={i} cx={110} cy={y0 + 80} r={10 + (reel - 10) * (i + 1) / 6} fill="none" stroke="#fff" strokeOpacity=".18" />)}
      <circle cx={110} cy={y0 + 80} r={8} fill="#3a3f45" />
      <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': '3s' }}><rect x={106} y={y0 + 80 - reel + 3} width={8} height={reel * 2 - 6} fill="#9aa6b2" opacity={0.6} /></g>
      <path d={`M${110 + reel} ${y0 + 80} C 200 ${y0 + 70}, 230 ${y0 + 120}, 300 ${y0 + 150}`} stroke="#c8d3de" strokeWidth={3} fill="none" opacity={0.8} />
      <text x={110} y={y0 + 140} fontSize={8} fill="#9aa0a6" textAnchor="middle" fontFamily="Roboto, sans-serif">Film reel {fix(s.num('FW_RollDiameter'), 0)} mm</text>
      {/* infeed with product bars */}
      <Belt x={160} y={y0 + 160} w={240} h={12} running={run} speed={speed} jam={jam} />
      <linearGradient id="om-bar" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f0d79a" /><stop offset=".5" stopColor="#c9a45c" /><stop offset="1" stopColor="#8d6c31" /></linearGradient>
      <clipPath id="om-infeed"><rect x={160} y={y0 + 140} width={240} height={22} /></clipPath>
      <g clipPath="url(#om-infeed)">
        <g className={'v-slide' + (run && !jam ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.3, 1.6 - 1.3 * speed)}s`, '--v-step': '38px' }}>
          {Array.from({ length: 8 }, (_, i) => <g key={i}><rect x={132 + i * 38} y={y0 + 148} width={22} height={11} rx={3} fill="url(#om-bar)" stroke="#6e5424" /><rect x={134 + i * 38} y={y0 + 149.5} width={18} height={2.5} rx={1} fill="#fff" opacity=".55" /></g>)}
        </g>
      </g>
      {/* sealing jaws */}
      <g filter="url(#rl-shadow)"><rect x={410} y={y0 + 108} width={80} height={90} rx={6} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
      <rect x={414} y={y0 + 112} width={72} height={82} rx={4} fill="#1c1f23" stroke={jawLow ? COLORS.amber : '#4a5058'} strokeWidth={jawLow ? 2.5 : 1} />
      {[[y0 + 132, heaters[0]], [y0 + 178, heaters[1]]].map(([cy, out], k) => (
        <g key={k} className={'v-spin' + (run && !jam ? '' : ' v-paused')} style={{ '--v-dur': spinDur, animationDirection: k ? 'reverse' : 'normal' }}>
          <circle cx={450} cy={cy} r={20} fill="url(#rl-steel)" stroke="#55595e" />
          <rect x={446} y={cy - 22} width={8} height={10} rx={2} fill={out > 1 && s.powered ? '#e0642f' : '#666'} />
          <rect x={446} y={cy + 12} width={8} height={10} rx={2} fill={out > 1 && s.powered ? '#e0642f' : '#666'} />
          <circle cx={450} cy={cy} r={4} fill="#9aa0a6" />
        </g>
      ))}
      <text x={450} y={y0 + 214} fontSize={8} fill="#9aa0a6" textAnchor="middle" fontFamily="Roboto, sans-serif">Jaws {fix(jawT, 1)} °C</text>
      {/* outfeed and checkweigher */}
      <Belt x={500} y={y0 + 160} w={200} h={12} running={run} speed={speed} jam={jam} />
      <rect x={710} y={y0 + 140} width={110} height={44} rx={4} fill="#22262b" stroke="#4a5058" />
      <rect x={720} y={y0 + 148} width={90} height={18} rx={2} fill="#0d1a10" />
      <text x={765} y={y0 + 161} fontSize={11} fill={weight < lo || weight > hi ? COLORS.red : COLORS.green} textAnchor="middle" fontFamily='"Roboto Mono", monospace' fontWeight={600}>{fix(weight, 2)} g</text>
      <text x={765} y={y0 + 178} fontSize={7} fill="#9aa0a6" textAnchor="middle" fontFamily="Roboto, sans-serif">Checkweigher {fix(lo, 1)}–{fix(hi, 1)} g</text>
      <g transform={`rotate(${rejectPulse ? 35 : 0} 830 ${y0 + 166})`} style={{ transition: 'transform .15s' }}>
        <rect x={830} y={y0 + 162} width={50} height={8} rx={2} fill={rejectPulse ? COLORS.orange : '#6b7178'} />
      </g>
      <rect x={890} y={y0 + 176} width={60} height={30} rx={3} fill="#24272b" stroke="#4a5058" />
      <text x={920} y={y0 + 195} fontSize={7} fill="#9aa0a6" textAnchor="middle" fontFamily="Roboto, sans-serif">Reject bin</text>
      {/* readouts */}
      <Readout x={560} y={y0 + 30} label="Pack rate" value={fix(rate, 1)} unit={`/ ${fix(sp, 0)} ppm`} w={110} />
      <Readout x={678} y={y0 + 30} label="OEE" value={fix(s.num('FW_OEE'), 1)} unit="%" w={80} />
      <Readout x={766} y={y0 + 30} label="Good / total" value={`${s.num('FW_GoodCount')}`} unit={`/ ${s.num('FW_TotalCount')}`} w={120} />
      <Readout x={894} y={y0 + 30} label="Rejects" value={s.num('CW_RejectUnder') + s.num('CW_RejectOver') + s.num('FW_RejectSeal')} w={80} tone={s.num('FW_ConsecRejects') >= 3 ? 'warn' : undefined} />
      {s.tag('FW_AlarmText') && (
        <g>
          <rect x={560} y={y0 + 72} width={414} height={22} rx={3} fill="#3d1a18" stroke={COLORS.red} className={s.alarm === 'new' ? 'v-blink' : undefined} />
          <text x={570} y={y0 + 87} fontSize={9} fill="#ffb3b1" fontFamily="Roboto, sans-serif">Alarm {s.num('FW_AlarmCode')}: {s.tag('FW_AlarmText')}</text>
        </g>
      )}
      {!s.powered && <rect x={16} y={y0} width={968} height={236} rx={6} fill="#000" opacity={0.45} />}
    </g>
  );
}
