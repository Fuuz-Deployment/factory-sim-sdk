/*
 * CheeseView.jsx — the enip-cheese simulator: a compact 1756-style chassis (power supply, L85E-style CPU
 * with its scrolling display and key switch, Ethernet module, I/O) and the cheese make room it controls:
 *   reception   two tanker bays unloading into four raw-milk silos (level, temperature, agitators)
 *   HTST        plate pack, hold tube and flow diversion valve; the header fills one vat at a time
 *   vats 1-6    enclosed double-O vats: milk, coagulum, curd and whey from the phase, agitators turning at
 *               their RPM, whey drained to the whey silo; HOLD / RESUME buttons per vat (HMI.VatHold / VatResume)
 *   then        cheddaring belt, mill, salting and block former; mozzarella stretcher and brine;
 *               ripening rooms (tap a set temperature to change it) and the packaging line
 * An operator panel drives the program's own HMI bits: START = HMI.StartFills, STOP = HMI.StopFills,
 * RESET = HMI.FaultReset + HMI.AckAll, the E-stop the ESTOP alarm, and its lines are tappable setpoints.
 * Original line art; no vendor marks.
 */
import React from 'react';
import { ViewStyles, RealDefs, Duct, PatchCable, Led, LedRow, StackLight, Rj45, Display, Screw, Vents, Belt, Readout, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { OperatorPanel, Btn } from './panel.jsx';

const W = 1000, H = 720;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const F = 'Roboto, sans-serif', MONO = '"Roboto Mono", ui-monospace, monospace';
const flowCls = on => 'ch-flow' + (on ? '' : ' v-paused');

export default function CheeseView({ s, hmi }) {
  const fills = s.bool('Vats_FillsEnabled');
  /* the panel's START / STOP / RESET drive this program's HMI command bits */
  const panelHmi = {
    ...hmi,
    command: kind => (kind === 'start' ? hmi.write('HMI_StartFills', true, 'START FILLS')
      : kind === 'stop' ? hmi.write('HMI_StopFills', true, 'STOP FILLS')
        : Promise.resolve(hmi.write('HMI_FaultReset', true, 'FAULT RESET')).then(() => hmi.write('HMI_AckAll', true, 'ACK ALL')))
  };
  const panelS = { ...s, state: !s.running ? s.state : fills ? 'Running · fills on' : 'Fills stopped' };
  const plantAlarm = s.tag('Plant_AlarmText') || (s.active[0] && (s.active[0].text || s.active[0].id)) || '';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${s.device.identity?.productName || 'ControlLogix'} and the cheese make room, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="ch-plate" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#d4d8dc" /><stop offset=".6" stopColor="#b9bec3" /><stop offset="1" stopColor="#a7acb1" /></linearGradient>
        <linearGradient id="ch-mod" x1="0" x2="1"><stop offset="0" stopColor="#3f4246" /><stop offset=".55" stopColor="#2d2f32" /><stop offset="1" stopColor="#202224" /></linearGradient>
        <linearGradient id="ch-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#24272b" /><stop offset="1" stopColor="#1a1c1f" /></linearGradient>
        <linearGradient id="ch-milk" x1="0" x2="1"><stop offset="0" stopColor="#d9d4c4" /><stop offset=".4" stopColor="#fbf8ef" /><stop offset="1" stopColor="#cfc9b8" /></linearGradient>
        <linearGradient id="ch-gel" x1="0" x2="1"><stop offset="0" stopColor="#d8cc9a" /><stop offset=".45" stopColor="#f6eec8" /><stop offset="1" stopColor="#cbbf8c" /></linearGradient>
        <linearGradient id="ch-whey" x1="0" x2="1"><stop offset="0" stopColor="#9fae6a" /><stop offset=".45" stopColor="#d6dca0" /><stop offset="1" stopColor="#96a462" /></linearGradient>
        <linearGradient id="ch-water" x1="0" x2="1"><stop offset="0" stopColor="#4d7a99" /><stop offset=".45" stopColor="#a9d4ee" /><stop offset="1" stopColor="#467290" /></linearGradient>
        <linearGradient id="ch-brine" x1="0" x2="1"><stop offset="0" stopColor="#5d7f8e" /><stop offset=".45" stopColor="#c4dde6" /><stop offset="1" stopColor="#557684" /></linearGradient>
        <linearGradient id="ch-curd" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff3c4" /><stop offset=".5" stopColor="#f0d377" /><stop offset="1" stopColor="#c9a443" /></linearGradient>
        <linearGradient id="ch-hot" x1="0" x2="1"><stop offset="0" stopColor="#a33a1c" /><stop offset=".5" stopColor="#e8784a" /><stop offset="1" stopColor="#a33a1c" /></linearGradient>
        <linearGradient id="ch-cold" x1="0" x2="1"><stop offset="0" stopColor="#24557a" /><stop offset=".5" stopColor="#6fb0dc" /><stop offset="1" stopColor="#24557a" /></linearGradient>
        <linearGradient id="ch-room" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#eef1f3" /><stop offset="1" stopColor="#c3c9ce" /></linearGradient>
        <linearGradient id="ch-tank" x1="0" x2="1"><stop offset="0" stopColor="#8d949b" /><stop offset=".18" stopColor="#e6e9ec" /><stop offset=".35" stopColor="#b5bbc1" /><stop offset=".8" stopColor="#8e959c" /><stop offset="1" stopColor="#6f767d" /></linearGradient>
      </defs>
      <style>{`
        .ch-flow { animation: v-belt var(--v-dur, 1s) linear infinite; }
        @media (prefers-reduced-motion: reduce) { .ch-flow { animation: none } }
      `}</style>

      <Chassis s={s} />
      <Reception s={s} />

      <OperatorPanel s={panelS} hmi={panelHmi} x={630} y={10} title={s.device.name}
        estopActive={s.active.some(a => a.id === 'ESTOP')} alarmText={plantAlarm}
        lines={[
          { label: 'Hold tube setpoint', value: s.num('HTST_HoldTempSP'), unit: '°C', tag: 'HTST_HoldTempSP', digits: 1 },
          { label: 'HTST flow setpoint', value: s.num('HTST_FlowSP'), unit: 'L/h', tag: 'HTST_FlowSP', digits: 0 },
          { label: 'Cheddar salt', value: s.num('Ched_SaltPct'), unit: '%', tag: 'Ched_SaltPct', digits: 2 },
          { label: 'Brine salt setpoint', value: s.num('Brine_SaltSP'), unit: '%', tag: 'Brine_SaltSP', digits: 1 },
          { label: 'Packing speed', value: s.num('Pkg_SpeedSP'), unit: 'blk/min', tag: 'Pkg_SpeedSP', digits: 1 }
        ]} />
      <g filter="url(#rl-soft)"><StackLight x={905} y={30} stack={s.stack} w={30} seg={28} /></g>
      <text x={920} y={238} fontSize={9} fill="var(--mes-text-secondary, #888)" textAnchor="middle" fontFamily={F}>Tower light</text>
      <Btn onPress={() => hmi.write('HMI_HTST_CIP', true, 'HTST CIP')} label="Request HTST clean-in-place (HMI.HTST_CIP)">
        <rect x={890} y={262} width={60} height={30} rx={4} fill="url(#rl-steel)" stroke="#6d737a" filter="url(#rl-soft)" />
        <rect x={894} y={266} width={52} height={22} rx={3} fill="#1b3c5c" />
        <text x={920} y={276} fontSize={7} fill="#cfe7ff" textAnchor="middle" fontWeight={700} fontFamily={F}>HTST CIP</text>
        <text x={920} y={285} fontSize={5.6} fill="#8fb4d8" textAnchor="middle" fontFamily={F}>{/cip/i.test(String(s.tag('HTST_StateText'))) ? 'RUNNING' : 'request'}</text>
      </Btn>

      <Htst s={s} />
      {Array.from({ length: 6 }, (_, i) => <Vat key={i} s={s} hmi={hmi} n={i + 1} x={262 + i * 120} y={350} />)}
      {/* HTST forward line to the vat fill header */}
      <Pipe d="M252 434 H258 V374 H938" flowing={s.powered && s.bool('HTST_FDVForward') && s.num('HTST_Flow') > 1} dur=".5s" w={5} />
      {Array.from({ length: 6 }, (_, i) => <circle key={i} cx={262 + i * 120 + 56} cy={378} r={3.4} fill={s.num('HTST_DestVat') === i + 1 ? COLORS.green : '#5c6269'} stroke="#222"><title>{`Vat ${i + 1} fill valve`}</title></circle>)}
      <Downstream s={s} hmi={hmi} />
      {!s.powered && <rect x={16} y={340} width={968} height={372} rx={6} fill="#000" opacity={0.45} />}
    </svg>
  );
}

/* ---------- controller chassis ---------- */

function Chassis({ s }) {
  const id = s.device.identity || {};
  const y = 48, h = 236, SL = 28, x0 = 74;
  const major = s.fault === 'major';
  const prog = s.device.run !== 'run';
  const text = !s.powered ? '' : major ? 'Major Fault T04:C20' : prog ? 'PROG' : `Rem Run ${s.device.name || ''}`;
  const io = {
    di: [s.num('Bay1_Flow') > 1, s.num('Bay2_Flow') > 1, s.bool('Silo1_Agitator'), s.bool('Silo2_Agitator'), s.bool('Silo3_Agitator'), s.bool('Silo4_Agitator'), s.bool('HTST_FDVForward'), s.bool('Vats_FillsEnabled'),
      s.bool('Brine_ChillerOn'), s.bool('Brine_SaltDosing'), s.bool('Room1_RefrigOn'), s.bool('Room2_RefrigOn'), s.bool('Room3_RefrigOn'), !s.active.some(a => a.id === 'ESTOP'), s.num('Pkg_Rate') > 0, s.num('Ched_MillRate') > 0],
    dq: Array.from({ length: 6 }, (_, i) => s.num(`Vat${i + 1}_RPM`) > 0).concat(Array.from({ length: 6 }, (_, i) => s.bool(`Vat${i + 1}_Held`)), [s.num('HTST_Flow') > 0, !s.bool('HTST_FDVForward') && s.num('HTST_Flow') > 0, s.num('Mozz_LoafRate') > 0, s.alarm === 'new']),
    ai: [s.num('HTST_HoldTemp') / 95, s.num('HTST_Flow') / 50000, s.num('Silo1_Level') / 100, s.num('Silo2_Level') / 100, s.num('Silo3_Level') / 100, s.num('Silo4_Level') / 100, s.num('Brine_Level') / 100, s.num('Plant_WheyTankLevel') / 100]
  };
  const mod = (i, children, plate) => (
    <g key={i}>
      <rect x={x0 + i * SL} y={y} width={SL - 2} height={h} rx={2} fill="url(#ch-mod)" stroke="#111" filter="url(#rl-plastic)" />
      {children}
      {plate && (
        <g>
          <rect x={x0 + i * SL + 2} y={y + h - 34} width={SL - 6} height={28} rx={1} fill="#e6e6e3" />
          <text x={x0 + i * SL + SL / 2 - 1} y={y + h - 22} fontSize={5.2} fill="#222" textAnchor="middle" fontWeight={700} fontFamily={F}>{plate[0]}</text>
          <text x={x0 + i * SL + SL / 2 - 1} y={y + h - 13} fontSize={3.8} fill="#555" textAnchor="middle" fontFamily={F}>{plate[1]}</text>
        </g>
      )}
    </g>
  );
  const ledCol = (i, vals, color) => vals.map((on, k) => (
    <Led key={k} x={x0 + i * SL + 7 + (k % 2) * 12} y={y + 22 + Math.floor(k / 2) * 10} r={2.1} color={color} mode={led(s.powered && on)} title={`ch ${k}`} />
  ));
  const cx = x0 + SL;
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={16} y={10} width={234} height={328} rx={4} fill="url(#ch-plate)" filter="url(#rl-zinc)" /></g>
      <rect x={16} y={10} width={234} height={328} rx={4} fill="url(#rl-vignette)" />
      <Duct x={24} y={14} w={218} h={20} />
      <Duct x={24} y={306} w={218} h={26} />
      <rect x={24} y={y - 8} width={x0 + 6 * SL - 18} height={h + 16} rx={3} fill="#6f747a" stroke="#4d5156" filter="url(#rl-soft)" />
      {/* power supply */}
      <rect x={28} y={y} width={42} height={h} rx={2} fill="url(#ch-mod)" stroke="#111" filter="url(#rl-plastic)" />
      <Vents x={34} y={y + 10} w={30} n={10} gap={5} />
      <Led x={49} y={y + 72} r={3.2} color="green" mode={led(s.powered)} title="POWER" />
      <text x={49} y={y + 84} fontSize={5.4} fill="#ccc" textAnchor="middle" fontFamily={F}>POWER</text>
      <rect x={32} y={y + 96} width={34} height={22} rx={1} fill="#e6e6e3" />
      <text x={49} y={y + 108} fontSize={5.4} fill="#222" textAnchor="middle" fontWeight={700} fontFamily={F}>PA75</text>
      <text x={49} y={y + 115} fontSize={3.8} fill="#555" textAnchor="middle" fontFamily={F}>85-265VAC</text>
      {[0, 1, 2].map(k => <Screw key={k} x={49} y={y + 150 + k * 16} r={3.6} />)}
      <Vents x={34} y={y + h - 28} w={30} n={4} gap={5} />
      {/* CPU */}
      {mod(0, (
        <g>
          <Display x={x0 + 2} y={y + 6} w={SL - 6} h={14} text={text} chars={3} fontSize={8} />
          {[['RUN', 'green', led(s.powered && s.running)], ['FORCE', 'amber', 'off'], ['SD', 'green', s.powered && s.comm.rate > 2 ? 'flicker' : 'off'], ['OK', major ? 'red' : 'green', !s.powered ? 'off' : major ? 'blink' : 'on']].map(([l, c, m], k) => (
            <g key={l}><Led x={x0 + 6} y={y + 30 + k * 11} r={2.2} color={c} mode={m} title={l} /><text x={x0 + 10} y={y + 32 + k * 11} fontSize={4.2} fill="#ccc" fontFamily={F}>{l}</text></g>
          ))}
          <circle cx={x0 + 13} cy={y + 92} r={8} fill="#1b1c1e" stroke="#555" />
          <rect x={x0 + 11.5} y={y + 85} width={3} height={14} rx={1.2} fill="#c9a227" transform={`rotate(${prog ? -35 : 0} ${x0 + 13} ${y + 92})`} style={{ transition: 'transform .3s' }} />
          <text x={x0 + 13} y={y + 109} fontSize={3.8} fill="#aaa" textAnchor="middle" fontFamily={F}>PROG RUN REM</text>
          <Rj45 x={x0 + 4} y={y + 120} w={18} h={14} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} label="ENET" labelColor="#bbb" />
          <rect x={x0 + 6} y={y + 148} width={14} height={5} rx={1} fill="#111" stroke="#444" />
          <text x={x0 + 13} y={y + 160} fontSize={3.8} fill="#aaa" textAnchor="middle" fontFamily={F}>USB</text>
        </g>
      ), [String(id.productName || '1756-L85E').replace(/\/.*$/, '').replace(/^1756-/, ''), `rev ${id.revision || '—'}`])}
      {/* Ethernet */}
      {mod(1, (
        <g>
          <Display x={cx + 2} y={y + 6} w={SL - 6} h={14} text={s.powered ? (s.linkUp ? `${s.comm.clients} CONN ${fix(s.comm.rate, 0)}/S` : 'LINK DOWN') : ''} chars={3} fontSize={8} />
          {[['OK', 'green', led(s.powered)], ['NET', s.linkUp ? 'green' : 'red', !s.powered ? 'off' : s.linkUp ? (s.comm.clients ? 'on' : 'blink') : 'blink'], ['LINK', 'green', s.linkUp && s.comm.rate > 0 ? 'flicker' : led(s.linkUp)]].map(([l, c, m], k) => (
            <g key={l}><Led x={cx + 6} y={y + 30 + k * 11} r={2.2} color={c} mode={m} title={l} /><text x={cx + 10} y={y + 32 + k * 11} fontSize={4.2} fill="#ccc" fontFamily={F}>{l}</text></g>
          ))}
          <Rj45 x={cx + 4} y={y + 120} w={18} h={14} link={s.linkUp} act={s.linkUp && s.comm.rate > 0} label="1Gb" labelColor="#bbb" />
        </g>
      ), ['EN2T', 'EtherNet/IP'])}
      {mod(2, <g><rect x={x0 + 2 * SL + 2} y={y + 6} width={SL - 6} height={90} rx={1} fill="#151618" /><text x={x0 + 2 * SL + 13} y={y + 14} fontSize={4.2} fill="#ddd" textAnchor="middle" fontFamily={F}>DC IN</text>{ledCol(2, io.di, 'green')}</g>, ['IB16', '24VDC in'])}
      {mod(3, <g><rect x={x0 + 3 * SL + 2} y={y + 6} width={SL - 6} height={90} rx={1} fill="#151618" /><text x={x0 + 3 * SL + 13} y={y + 14} fontSize={4.2} fill="#ddd" textAnchor="middle" fontFamily={F}>DC OUT</text>{ledCol(3, io.dq, 'amber')}</g>, ['OB16', '24VDC out'])}
      {mod(4, (
        <g>
          <rect x={x0 + 4 * SL + 2} y={y + 6} width={SL - 6} height={90} rx={1} fill="#151618" />
          <text x={x0 + 4 * SL + 13} y={y + 14} fontSize={4.2} fill="#ddd" textAnchor="middle" fontFamily={F}>ANALOG</text>
          {io.ai.map((v, k) => (
            <g key={k}><rect x={x0 + 4 * SL + 5} y={y + 20 + k * 9} width={16} height={4} rx={1} fill="#000" /><rect x={x0 + 4 * SL + 5} y={y + 20 + k * 9} width={s.powered ? 16 * clamp(v) : 0} height={4} rx={1} fill="#3ddc67" opacity=".85" style={{ transition: 'width .5s' }} /></g>
          ))}
        </g>
      ), ['IF8', 'analog in'])}
      {mod(5, <Vents x={x0 + 5 * SL + 4} y={y + 12} w={SL - 10} n={28} gap={7} color="#45494e" />, null)}
      {Array.from({ length: 5 }, (_, i) => Array.from({ length: 6 }, (_, k) => <rect key={`${i}-${k}`} x={x0 + (i) * SL + 4} y={y + 168 + k * 7} width={SL - 10} height={4} rx={1} fill="#191a1c" stroke="#3a3a3a" strokeWidth={0.5} />))}
      <PatchCable x={cx + 13} y={y + 134} toX={180} toY={318} color="#1f6fd1" />
      {!s.powered && <rect x={24} y={y - 8} width={x0 + 6 * SL - 18} height={h + 16} fill="#000" opacity={0.28} />}
      <text x={133} y={y + h + 14} fontSize={6} fill="#3a3f45" textAnchor="middle" fontFamily={F}>{s.comm.clients} client{s.comm.clients === 1 ? '' : 's'} · {fix(s.comm.rate, 1)} req/s · scan {fix(s.num('Main_ScanTime') / 1000, 2)} ms</text>
    </g>
  );
}

/* ---------- pipes and vessels ---------- */

function Pipe({ d, flowing, color = '#f6f2e6', w = 6, dur = '1s' }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke="#4d535a" strokeWidth={w + 2} />
      <path d={d} stroke="url(#rl-steel)" strokeWidth={w} />
      <path d={d} stroke={color} strokeWidth={Math.max(1.4, w * 0.35)} strokeDasharray="5 9" className={flowCls(flowing)} style={{ '--v-dur': dur }} opacity={flowing ? 0.95 : 0} />
    </g>
  );
}

function Silo({ s, n, x, y, w = 40, h = 196 }) {
  const lvl = clamp(s.num(`Silo${n}_Level`) / 100);
  const mode = s.num(`Silo${n}_Mode`);
  const agit = s.powered && s.bool(`Silo${n}_Agitator`);
  const inner = h - 34;
  return (
    <g>
      <title>{`Silo ${n}: ${fix(lvl * 100, 1)} % · ${s.num(`Silo${n}_Volume`)} L · ${fix(s.num(`Silo${n}_Temp`), 1)} °C${mode & 1 ? ' · receiving' : ''}${mode & 2 ? ' · feeding HTST' : ''}`}</title>
      <g filter="url(#rl-shadow)">
        <path d={`M${x} ${y + 12} q${w / 2} -18 ${w} 0 v${h - 24} l-${w / 2 - 4} 14 h-8 l-${w / 2 - 4} -14 z`} fill="url(#ch-tank)" filter="url(#rl-brushed)" />
      </g>
      {Array.from({ length: 4 }, (_, i) => <rect key={i} x={x} y={y + 30 + i * 42} width={w} height={1.2} fill="#5d646b" opacity=".6" />)}
      {/* level gauge strip */}
      <rect x={x + w - 9} y={y + 18} width={5} height={inner} rx={2.5} fill="url(#rl-glass)" stroke="#55595e" strokeWidth={0.6} />
      <rect x={x + w - 8} y={y + 18 + inner * (1 - lvl)} width={3} height={inner * lvl} rx={1.5} fill="#fbf8ef" style={{ transition: 'y .8s, height .8s' }} />
      {/* agitator motor on the roof */}
      <rect x={x + w / 2 - 6} y={y - 8} width={12} height={10} rx={2} fill="#4f6170" />
      <g className={'v-spin' + (agit ? '' : ' v-paused')} style={{ '--v-dur': '1.2s' }}><rect x={x + w / 2 - 5} y={y - 4.5} width={10} height={2} fill="#9fb0bf" /></g>
      <Led x={x + 8} y={y + 22} r={2} color="green" mode={led(agit)} title="Agitator" />
      <text x={x + w / 2 - 3} y={y + 60} fontSize={8} fill="#2a2e33" textAnchor="middle" fontWeight={700} fontFamily={F}>S{n}</text>
      <text x={x + w / 2 - 3} y={y + 74} fontSize={7} fill="#2a2e33" textAnchor="middle" fontFamily={MONO}>{fix(lvl * 100, 0)}%</text>
      <text x={x + w / 2 - 3} y={y + 86} fontSize={6} fill="#3d4349" textAnchor="middle" fontFamily={MONO}>{fix(s.num(`Silo${n}_Temp`), 1)}°</text>
      {(mode & 1) > 0 && <path d={`M${x + 6} ${y + 4} l4 -8 l4 8 z`} fill={COLORS.green} className="v-blink" />}
      {/* legs */}
      <rect x={x + 3} y={y + h - 12} width={4} height={18} fill="url(#rl-steel-v)" />
      <rect x={x + w - 7} y={y + h - 12} width={4} height={18} fill="url(#rl-steel-v)" />
    </g>
  );
}

/* ---------- reception: tanker bays and raw milk silos ---------- */

function Reception({ s }) {
  const bay = (n, y) => {
    const text = String(s.tag(`Bay${n}_StateText`) || '');
    const flow = s.num(`Bay${n}_Flow`);
    const present = !/idle|empty|rins|clean|^$/i.test(text);
    const warm = s.num(`Bay${n}_MilkTemp`) > 7;
    const load = clamp(s.num(`Bay${n}_LoadVolume`) / 24500);
    return (
      <g key={n}>
        <rect x={262} y={y + 58} width={168} height={6} rx={2} fill="#3a3f45" />
        {present && (
          <g filter="url(#rl-soft)">
            {/* trailer barrel */}
            <rect x={268} y={y + 14} width={118} height={36} rx={17} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
            <rect x={270} y={y + 18} width={114} height={4} rx={2} fill="#fff" opacity=".35" />
            <rect x={300} y={y + 8} width={14} height={7} rx={2} fill="#8e959c" />
            {/* load gauge on the barrel */}
            <rect x={278} y={y + 40} width={60} height={4} rx={2} fill="#2a2e33" />
            <rect x={278} y={y + 40} width={60 * load} height={4} rx={2} fill="#fbf8ef" style={{ transition: 'width .8s' }} />
            {/* cab */}
            <path d={`M388 ${y + 52} v-30 h18 l10 14 v16 z`} fill="#c9ced3" stroke="#6d737a" />
            <path d={`M392 ${y + 36} v-10 h12 l7 10 z`} fill="url(#rl-glass)" />
            {[286, 300, 370, 400].map(wx => <g key={wx}><circle cx={wx} cy={y + 56} r={6} fill="#1b1d20" /><circle cx={wx} cy={y + 56} r={2.6} fill="url(#rl-steel)" /></g>)}
          </g>
        )}
        <text x={268} y={y + 8} fontSize={7} fill="var(--mes-text-secondary, #555)" fontFamily={F}>Bay {n} · {text || '—'}{present ? ` · ${s.tag(`Bay${n}_TankerID`) || ''}` : ''}</text>
        <text x={268} y={y + 76} fontSize={6.5} fill={warm ? COLORS.amber : 'var(--mes-text-secondary, #666)'} fontFamily={MONO}>{fix(flow, 0)} L/min · {fix(s.num(`Bay${n}_MilkTemp`), 1)} °C · {s.num(`Bay${n}_Antibiotic`) === 2 ? 'POS' : 'neg'} · {s.num(`Bay${n}_LoadsToday`)} loads</text>
        <Pipe d={`M330 ${y + 50} v12 H444`} flowing={s.powered && flow > 1} dur={`${Math.max(0.3, 400 / Math.max(flow, 1))}s`} w={5} />
      </g>
    );
  };
  return (
    <g>
      <rect x={256} y={10} width={366} height={328} rx={6} fill="var(--mes-surface-2, #e9ecef)" opacity=".5" stroke="#aeb4ba" />
      <text x={266} y={26} fontSize={9} fill="var(--mes-text-secondary, #555)" fontWeight={700} fontFamily={F}>Milk reception · {s.num('Rcv_TankersWaiting')} waiting</text>
      {bay(1, 40)}
      {bay(2, 148)}
      {/* receiving header over the silo roofs, with a drop into each silo */}
      <Pipe d={`M444 210 V40 H${452 + 3 * 42 + 17} ${[0, 1, 2, 3].map(i => `M${452 + i * 42 + 17} 40 V52`).join(' ')}`} flowing={s.powered && (s.num('Bay1_Flow') > 1 || s.num('Bay2_Flow') > 1)} w={5} />
      {[1, 2, 3, 4].map(n => <Silo key={n} s={s} n={n} x={452 + (n - 1) * 42} y={64} />)}
      {/* silo outlet header to the HTST */}
      <Pipe d={`${[0, 1, 2, 3].map(i => `M${452 + i * 42 + 20} 270 V292`).join(' ')} M${452 + 3 * 42 + 20} 292 H262 V336`} flowing={s.powered && s.num('HTST_Flow') > 1} dur=".7s" w={5} />
      <text x={268} y={318} fontSize={6.5} fill="var(--mes-text-secondary, #555)" fontFamily={F}>raw milk to HTST ↓</text>
      <text x={266} y={262} fontSize={7} fill="var(--mes-text-secondary, #555)" fontFamily={F}>Raw milk {fix(s.num('Rcv_RawMilk') / 1000, 1)} m³ in silos</text>
      <text x={266} y={274} fontSize={7} fill="var(--mes-text-secondary, #555)" fontFamily={F}>Received today {fix(s.num('Rcv_Received') / 1000, 1)} m³</text>
    </g>
  );
}

/* ---------- HTST pasteurizer ---------- */

function Htst({ s }) {
  const x = 16, y = 344, w = 238, h = 214;
  const flow = s.num('HTST_Flow');
  const on = s.powered && flow > 1;
  const fwd = s.bool('HTST_FDVForward');
  const hold = s.num('HTST_HoldTemp'), cut = s.num('HTST_CutInTemp') || 72;
  const text = String(s.tag('HTST_StateText') || '');
  const dur = `${Math.max(0.25, 20000 / Math.max(flow, 1))}s`;
  const plates = (px, n, grad) => Array.from({ length: n }, (_, i) => <rect key={i} x={px + i * 4} y={y + 62} width={3} height={84} rx={1} fill={grad} stroke="#2a2e33" strokeWidth={0.4} />);
  return (
    <g>
      <rect x={x} y={y - 4} width={w} height={h + 4} rx={6} fill="url(#ch-floor)" stroke="#33373c" />
      <text x={x + 10} y={y + 12} fontSize={9} fill="#9aa0a6" fontWeight={700} fontFamily={F}>HTST · {text}</text>
      {/* plate heat exchanger: frame, regen, heating, cooling sections */}
      <g filter="url(#rl-shadow)">
        <rect x={x + 16} y={y + 50} width={8} height={108} rx={2} fill="url(#rl-steel-v)" />
        <rect x={x + 148} y={y + 50} width={8} height={108} rx={2} fill="url(#rl-steel-v)" />
        <rect x={x + 12} y={y + 46} width={148} height={6} rx={2} fill="url(#rl-steel)" />
        <rect x={x + 12} y={y + 156} width={148} height={6} rx={2} fill="url(#rl-steel)" />
      </g>
      {plates(x + 26, 12, 'url(#rl-steel-v)')}
      {plates(x + 76, 9, 'url(#ch-hot)')}
      {plates(x + 114, 8, 'url(#ch-cold)')}
      <text x={x + 50} y={y + 172} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>REGEN</text>
      <text x={x + 94} y={y + 172} fontSize={6} fill="#e8784a" textAnchor="middle" fontFamily={F}>HEAT</text>
      <text x={x + 130} y={y + 172} fontSize={6} fill="#6fb0dc" textAnchor="middle" fontFamily={F}>COOL</text>
      {/* hold tube serpentine */}
      <Pipe d={`M${x + 100} ${y + 46} V${y + 26} H${x + 214} V${y + 40} H${x + 172} V${y + 54} H${x + 214} V${y + 68} H${x + 172} V${y + 82} H${x + 206}`} flowing={on} color="#fff6dc" dur={dur} w={5} />
      {/* flow diversion valve */}
      <g filter="url(#rl-soft)">
        <rect x={x + 200} y={y + 76} width={14} height={20} rx={3} fill="url(#rl-steel-v)" />
        <rect x={x + 196} y={y + 70} width={22} height={6} rx={2} fill="#5c6269" />
        <circle cx={x + 207} cy={y + 64} r={5} fill={fwd ? COLORS.green : COLORS.red} opacity={s.powered ? 1 : 0.3} />
      </g>
      <text x={x + 207} y={y + 106} fontSize={6} fill={fwd ? COLORS.green : on ? COLORS.red : '#9aa0a6'} textAnchor="middle" fontWeight={700} fontFamily={F}>{fwd ? 'FWD' : 'DIVERT'}</text>
      {/* forward to vat header, divert back to the plates (balance tank) */}
      <Pipe d={`M${x + 214} ${y + 90} H${x + 236}`} flowing={on && fwd} color="#fff6dc" dur={dur} w={5} />
      <Pipe d={`M${x + 200} ${y + 92} H${x + 170} V${y + 160}`} flowing={on && !fwd} color="#ffb3a6" dur={dur} w={4} />
      {/* booster / timing pump */}
      <circle cx={x + 40} cy={y + 186} r={11} fill="url(#rl-steel)" stroke="#55595e" />
      <g className={'v-spin' + (on ? '' : ' v-paused')} style={{ '--v-dur': '.35s' }}>{[0, 60, 120].map(a => <rect key={a} x={x + 39} y={y + 177} width={2} height={18} fill="#5c6269" transform={`rotate(${a} ${x + 40} ${y + 186})`} />)}</g>
      <Pipe d={`M${x + 4} ${y + 186} H${x + 29} M${x + 51} ${y + 186} H${x + 60} V${y + 156}`} flowing={on} dur={dur} w={4} />
      <text x={x + 40} y={y + 206} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>timing pump</text>
      {/* readouts */}
      <Readout x={x + 72} y={y + 176} label="Hold tube" value={fix(hold, 2)} unit={`°C ≥ ${fix(cut, 1)}`} w={84} tone={on && hold < cut ? 'bad' : undefined} />
      <Readout x={x + 160} y={y + 120} label="Flow" value={fix(flow / 1000, 1)} unit="m³/h" w={72} />
      <Readout x={x + 160} y={y + 154} label="Hold time" value={fix(s.num('HTST_HoldTime'), 1)} unit="s" w={72} />
      <text x={x + 160} y={y + 200} fontSize={6} fill="#9aa0a6" fontFamily={MONO}>raw {fix(s.num('HTST_RawInTemp'), 1)}° · hw {fix(s.num('HTST_HotWaterTemp'), 1)}°</text>
      <text x={x + 160} y={y + 208} fontSize={6} fill="#9aa0a6" fontFamily={MONO}>out {fix(s.num('HTST_CoolOutTemp'), 1)}° · div {s.num('HTST_DivertCount')}</text>
    </g>
  );
}

/* ---------- cheese vats ---------- */

const CURDS = Array.from({ length: 34 }, (_, i) => [((i * 37) % 100) / 100, ((i * 61 + 13) % 100) / 100, 2 + (i % 3)]);

function Vat({ s, hmi, n, x, y }) {
  const p = `Vat${n}_`;
  const phase = String(s.tag(p + 'PhaseText') || 'Idle');
  const held = s.bool(p + 'Held') || /held/i.test(phase);
  const vol = s.num(p + 'Volume');
  const lvl = clamp(vol / 20000);
  const rpm = s.num(p + 'RPM');
  const turning = s.powered && rpm > 0 && !held;
  const dest = s.num('HTST_DestVat') === n;
  const filling = /fill/i.test(phase);
  const draining = /drain/i.test(phase);
  const cip = /cip/i.test(phase);
  const curd = /cut|cook|stir|drain/i.test(phase);
  const fill = cip ? 'url(#ch-water)' : /setting/i.test(phase) ? 'url(#ch-gel)' : curd ? 'url(#ch-whey)' : 'url(#ch-milk)';
  const r = 26, c1 = x + 30, c2 = x + 82, cy = y + 66;
  const top = cy - r, bot = cy + r;
  const ly = bot - 2 * r * (cip ? 0.15 : lvl);
  const dur = `${Math.max(1.2, 60 / Math.max(rpm, 1))}s`;
  const firm = s.num(p + 'Firmness');
  const id = `ch-vat${n}`;
  const btn = (bx, label, lit, fn, color) => (
    <Btn onPress={fn} label={`${label} vat ${n}`}>
      <rect x={bx} y={y + 192} width={50} height={16} rx={3} fill="url(#rl-steel)" stroke="#6d737a" />
      <rect x={bx + 2} y={y + 194} width={46} height={12} rx={2} fill={lit ? color : '#2a2d31'} />
      <text x={bx + 25} y={y + 203} fontSize={6.6} fill={lit ? '#111' : '#d0d0d0'} textAnchor="middle" fontWeight={700} fontFamily={F}>{label}</text>
    </Btn>
  );
  return (
    <g>
      <rect x={x - 4} y={y - 6} width={116} height={218} rx={6} fill="url(#ch-floor)" stroke={held ? COLORS.amber : '#33373c'} strokeWidth={held ? 2 : 1} />
      <text x={x + 2} y={y + 8} fontSize={8.5} fill="#e0e3e6" fontWeight={700} fontFamily={F}>Vat {n}</text>
      <text x={x + 106} y={y + 8} fontSize={7} fill={held ? COLORS.amber : '#9fdca8'} textAnchor="end" fontWeight={700} fontFamily={F} className={held ? 'v-blink' : undefined}>{phase.toUpperCase()}</text>
      <text x={x + 2} y={y + 18} fontSize={5.8} fill="#9aa0a6" fontFamily={MONO}>{s.tag(p + 'BatchID') || ''}</text>
      {/* fill valve off the HTST header */}
      <Pipe d={`M${x + 56} ${y + 22} V${top - 6}`} flowing={s.powered && dest && filling && s.num('HTST_Flow') > 1} dur=".5s" w={4} />
      {/* double-O shell */}
      <g filter="url(#rl-shadow)">
        <circle cx={c1} cy={cy} r={r + 5} fill="url(#ch-tank)" />
        <circle cx={c2} cy={cy} r={r + 5} fill="url(#ch-tank)" />
        <rect x={c1} y={cy - r - 5} width={c2 - c1} height={2 * r + 10} fill="url(#ch-tank)" />
      </g>
      <clipPath id={id}><circle cx={c1} cy={cy} r={r} /><circle cx={c2} cy={cy} r={r} /><rect x={c1} y={cy - r + 4} width={c2 - c1} height={2 * r - 8} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <rect x={x} y={top - 4} width={112} height={2 * r + 8} fill="#1a1f24" />
        <rect x={x} y={ly} width={112} height={bot - ly + 4} fill={fill} style={{ transition: 'y 1s' }} />
        {lvl > 0.02 && (
          <g className={'v-slide' + (turning ? '' : ' v-paused')} style={{ '--v-dur': '2s', '--v-step': '16px' }}>
            <path d={`M${x - 16} ${ly} ${Array.from({ length: 9 }, (_, i) => `q4 ${i % 2 ? 2 : -2} 8 0 q4 ${i % 2 ? -2 : 2} 8 0`).join(' ')} v4 h-150 z`} fill="#fff" opacity=".2" />
          </g>
        )}
        {[c1, c2].map((cx, k) => (
          <g key={k} className={'v-spin' + (turning ? '' : ' v-paused')} style={{ '--v-dur': dur, animationDirection: k ? 'reverse' : 'normal' }}>
            {curd && lvl > 0.05 && CURDS.map(([a, b, sz], i) => {
              const ang = a * Math.PI * 2, rr = 6 + b * (r - 9);
              const py = cy + Math.sin(ang) * rr;
              return py > ly + 2 ? <rect key={i} x={cx + Math.cos(ang) * rr} y={py} width={sz} height={sz} rx={0.6} fill="url(#ch-curd)" /> : null;
            })}
            {/* agitator frame with knives */}
            <rect x={cx - 1.6} y={cy - r + 3} width={3.2} height={2 * r - 6} rx={1} fill="url(#rl-steel-v)" opacity=".9" />
            <rect x={cx - r + 3} y={cy - 1.6} width={2 * r - 6} height={3.2} rx={1} fill="url(#rl-steel)" opacity=".9" />
            {[-1, 1].map(sg => <rect key={sg} x={cx + sg * 12 - 1} y={cy - 12} width={2} height={24} fill="#c9ced3" opacity=".75" />)}
            <circle cx={cx} cy={cy} r={4} fill="#5c6269" stroke="#2a2e33" />
          </g>
        ))}
        {cip && Array.from({ length: 6 }, (_, i) => <path key={i} d={`M${x + 56} ${top + 4} l${(i - 2.5) * 12} 26`} stroke="#bfe4ff" strokeWidth={1.2} strokeDasharray="2 4" className={flowCls(s.powered)} style={{ '--v-dur': '.4s' }} />)}
        <path d={`M${c1 - r} ${top + 6} h40 l-30 ${2 * r} h-12 z`} fill="#fff" opacity=".07" />
      </g>
      {/* drain outlet and whey stream */}
      <rect x={x + 52} y={bot + 4} width={8} height={10} fill="url(#rl-steel-v)" />
      <Pipe d={`M${x + 56} ${bot + 14} V${bot + 20} H${x + 109} V${y + 214}`} flowing={s.powered && draining} color="#d6dca0" dur=".5s" w={4} />
      {/* readouts under the vat */}
      <g fontFamily={MONO} fontSize={6.6} fill="#cfd8dc">
        <text x={x + 2} y={y + 116}>{fix(s.num(p + 'Temp'), 1)}° / {fix(s.num(p + 'TempSP'), 1)}°C</text>
        <text x={x + 2} y={y + 127}>pH {fix(s.num(p + 'pH'), 2)} · {fix(rpm, 0)} rpm</text>
        <text x={x + 2} y={y + 138}>{fix(vol / 1000, 1)} m³ · {fix(s.num(p + 'PhaseTime'), 0)} min</text>
        <text x={x + 2} y={y + 149} fill="#9aa0a6">{s.tag(p + 'Recipe') || ''}</text>
      </g>
      <text x={x + 2} y={y + 162} fontSize={5.6} fill="#9aa0a6" fontFamily={F}>firmness</text>
      <rect x={x + 30} y={y + 157} width={74} height={5} rx={2.5} fill="#111" />
      <rect x={x + 30} y={y + 157} width={74 * clamp(firm / 100)} height={5} rx={2.5} fill={firm >= 90 ? COLORS.green : '#f0d377'} style={{ transition: 'width .6s' }} />
      <Led x={x + 8} y={y + 176} r={2.4} color="green" mode={led(turning)} title="Agitator running" />
      <text x={x + 14} y={y + 178} fontSize={5.6} fill="#9aa0a6" fontFamily={F}>agitator</text>
      <Led x={x + 58} y={y + 176} r={2.4} color="amber" mode={held ? 'blink' : 'off'} title="Held" />
      <text x={x + 64} y={y + 178} fontSize={5.6} fill="#9aa0a6" fontFamily={F}>held</text>
      {btn(x + 2, 'HOLD', false, () => hmi.write('HMI_VatHold', n, `HOLD vat ${n}`), COLORS.amber)}
      {btn(x + 56, 'RESUME', held, () => hmi.write('HMI_VatResume', n, `RESUME vat ${n}`), COLORS.green)}
    </g>
  );
}

/* ---------- whey, cheddaring, mozzarella / brine, ripening, packaging ---------- */

function Downstream({ s, hmi }) {
  const y = 572;
  const run = s.powered && s.running;
  const ched = String(s.tag('Ched_StateText') || '');
  const milling = run && /mill/i.test(ched) && s.num('Ched_MillRate') > 0;
  const onBelt = run && s.num('Ched_CurdOnBelt') > 0;
  const mozzOn = run && s.num('Mozz_CurdKg') > 0;
  const pkgOn = run && s.num('Pkg_Rate') > 0;
  const whey = clamp(s.num('Plant_WheyTankLevel') / 100);
  const draining = Array.from({ length: 6 }, (_, i) => /drain/i.test(String(s.tag(`Vat${i + 1}_PhaseText`)))).some(Boolean);
  const room = (k, rx) => {
    const p = `Room${k}_`;
    const inv = clamp(s.num(p + 'Inventory') / Math.max(1, s.num(p + 'Capacity')));
    const refrig = s.powered && s.bool(p + 'RefrigOn');
    const warm = s.num(p + 'Temp') > s.num(p + 'TempSP') + 2;
    return (
      <g key={k}>
        <rect x={rx} y={y + 30} width={54} height={96} rx={3} fill="url(#ch-room)" stroke={warm ? COLORS.red : '#8d9399'} strokeWidth={warm ? 2 : 1} filter="url(#rl-soft)" />
        {Array.from({ length: 6 }, (_, i) => <rect key={i} x={rx} y={y + 30 + i * 16} width={54} height={0.8} fill="#9aa0a6" />)}
        {/* evaporator fan */}
        <circle cx={rx + 27} cy={y + 44} r={8} fill="#2a2e33" />
        <g className={'v-spin' + (refrig ? '' : ' v-paused')} style={{ '--v-dur': '.5s' }}>{[0, 90].map(a => <rect key={a} x={rx + 26} y={y + 37} width={2} height={14} fill="#9fb0bf" transform={`rotate(${a} ${rx + 27} ${y + 44})`} />)}</g>
        {/* racks: inventory */}
        <rect x={rx + 6} y={y + 58} width={42} height={36} fill="#3a3f45" />
        <rect x={rx + 6} y={y + 58 + 36 * (1 - inv)} width={42} height={36 * inv} fill="#e8c35a" opacity=".85" style={{ transition: 'y .8s, height .8s' }} />
        {Array.from({ length: 3 }, (_, i) => <rect key={i} x={rx + 6} y={y + 68 + i * 10} width={42} height={1} fill="#5c6269" />)}
        <Btn onPress={() => hmi.setpoint(p + 'TempSP')} label={`Set ripening room ${k} temperature`}>
          <rect x={rx + 3} y={y + 98} width={48} height={14} rx={2} fill="#1b252b" />
          <text x={rx + 27} y={y + 108} fontSize={7} fill={warm ? '#ff8a80' : '#80d8ff'} textAnchor="middle" fontFamily={MONO}>{fix(s.num(p + 'Temp'), 1)}/{fix(s.num(p + 'TempSP'), 0)}✎</text>
        </Btn>
        <text x={rx + 27} y={y + 122} fontSize={5.6} fill="#555" textAnchor="middle" fontFamily={F}>{fix(s.num(p + 'RH'), 0)}% · {fix(s.num(p + 'AvgAge'), 0)} d</text>
        <text x={rx + 27} y={y + 26} fontSize={6.6} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>Room {k}</text>
      </g>
    );
  };
  return (
    <g>
      <rect x={16} y={y - 6} width={968} height={146} rx={6} fill="url(#ch-floor)" stroke="#33373c" />
      {/* whey header from the vat drains into the whey silo */}
      <Pipe d={`M970 ${y - 2} H40 V${y + 20}`} flowing={s.powered && draining} color="#d6dca0" dur=".6s" w={5} />
      <g filter="url(#rl-shadow)"><rect x={24} y={y + 20} width={40} height={100} rx={8} fill="url(#ch-tank)" filter="url(#rl-brushed)" /></g>
      <rect x={30} y={y + 28} width={28} height={84} rx={4} fill="#1a1f24" />
      <rect x={30} y={y + 28 + 84 * (1 - whey)} width={28} height={84 * whey} rx={2} fill="url(#ch-whey)" style={{ transition: 'y .8s, height .8s' }} />
      <text x={44} y={y + 72} fontSize={7} fill="#1a1f24" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{fix(whey * 100, 0)}%</text>
      <text x={44} y={y + 132} fontSize={6.4} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>Whey silo</text>

      {/* cheddaring belt, mill, salting, block former */}
      <text x={80} y={y + 14} fontSize={8} fill="#e0e3e6" fontWeight={700} fontFamily={F}>Cheddaring · {ched}</text>
      <text x={80} y={y + 24} fontSize={6} fill="#9aa0a6" fontFamily={MONO}>{s.tag('Ched_LotID') || ''} · pH {fix(s.num('Ched_InfeedpH'), 2)} → {fix(s.num('Ched_MillpH'), 2)}</text>
      <Belt x={80} y={y + 80} w={170} h={10} running={onBelt} speed={0.25} jam={s.active.some(a => a.id === 'CHED_MILL_JAM')} />
      <clipPath id="ch-mat"><rect x={80} y={y + 60} width={170} height={22} /></clipPath>
      <g clipPath="url(#ch-mat)">
        {onBelt && (
          <g className={'v-slide' + (milling ? '' : ' v-paused')} style={{ '--v-dur': '3s', '--v-step': '40px' }}>
            {Array.from({ length: 6 }, (_, i) => <rect key={i} x={46 + i * 40} y={y + 68} width={36} height={12} rx={3} fill="url(#ch-curd)" stroke="#a8853a" strokeWidth={0.6} />)}
          </g>
        )}
      </g>
      <text x={165} y={y + 104} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(s.num('Ched_CurdOnBelt'), 0)} kg on belt</text>
      {/* mill */}
      <g filter="url(#rl-soft)"><rect x={252} y={y + 54} width={34} height={36} rx={4} fill="url(#rl-steel)" filter="url(#rl-brushed)" /></g>
      <circle cx={269} cy={y + 72} r={11} fill="#2a2e33" />
      <g className={'v-spin' + (milling ? '' : ' v-paused')} style={{ '--v-dur': '.4s' }}>{[0, 45, 90, 135].map(a => <rect key={a} x={268} y={y + 62} width={2} height={20} fill="#c9ced3" transform={`rotate(${a} 269 ${y + 72})`} />)}</g>
      <text x={269} y={y + 100} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>mill {fix(s.num('Ched_MillRate'), 0)} kg/h</text>
      {/* salt hopper (tap to set the salt %) */}
      <Btn onPress={() => hmi.setpoint('Ched_SaltPct')} label="Set cheddar salt percentage">
        <path d={`M250 ${y + 30} h40 l-12 18 h-16 z`} fill="url(#rl-steel)" stroke="#6d737a" />
        <text x={270} y={y + 41} fontSize={6.4} fill="#1b3c5c" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{fix(s.num('Ched_SaltPct'), 1)}%✎</text>
      </Btn>
      {milling && Array.from({ length: 4 }, (_, i) => <circle key={i} cx={266 + i * 3} cy={y + 52} r={0.9} fill="#fff" className="v-flicker" />)}
      {/* block former tower */}
      <g filter="url(#rl-shadow)"><rect x={300} y={y + 6} width={30} height={110} rx={4} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
      <rect x={306} y={y + 14} width={18} height={70} rx={2} fill="url(#rl-glass)" opacity=".4" />
      <rect x={306} y={y + 40} width={18} height={44} fill="url(#ch-curd)" opacity=".85" />
      <rect x={302} y={y + 98} width={26} height={14} rx={2} fill="#e8c35a" stroke="#a8853a" />
      <text x={315} y={y + 132} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{s.num('Ched_BlocksFormed')} blk · {fix(s.num('Ched_TowerVacuum'), 0)} kPa</text>

      {/* mozzarella stretcher and brine */}
      <text x={350} y={y + 14} fontSize={8} fill="#e0e3e6" fontWeight={700} fontFamily={F}>Mozzarella · {s.tag('Mozz_StateText') || ''}</text>
      <g filter="url(#rl-soft)"><rect x={350} y={y + 30} width={80} height={26} rx={12} fill="url(#rl-steel)" filter="url(#rl-brushed)" /></g>
      <path d={`M356 ${y + 43} ${Array.from({ length: 4 }, () => 'q4 -9 8 0 q4 9 8 0').join(' ')}`} stroke="#6d737a" strokeWidth={2} fill="none" strokeDasharray="6 4" className={flowCls(mozzOn)} style={{ '--v-dur': '.8s' }} />
      <text x={390} y={y + 68} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>water {fix(s.num('Mozz_WaterTemp'), 0)}° · {fix(s.num('Mozz_LoafRate'), 1)}/min</text>
      {/* brine tank */}
      {(() => {
        const bl = clamp(s.num('Brine_Level') / 100);
        const chill = s.powered && s.bool('Brine_ChillerOn');
        return (
          <g>
            <g filter="url(#rl-shadow)"><rect x={350} y={y + 76} width={110} height={50} rx={4} fill="url(#ch-tank)" /></g>
            <clipPath id="ch-brine-clip"><rect x={354} y={y + 80} width={102} height={42} rx={2} /></clipPath>
            <g clipPath="url(#ch-brine-clip)">
              <rect x={354} y={y + 80} width={102} height={42} fill="#1a1f24" />
              <rect x={354} y={y + 80 + 42 * (1 - bl)} width={102} height={42 * bl} fill="url(#ch-brine)" />
              <g className={'v-slide' + (run ? '' : ' v-paused')} style={{ '--v-dur': '6s', '--v-step': '20px' }}>
                {Array.from({ length: 7 }, (_, i) => <rect key={i} x={336 + i * 20} y={y + 80 + 42 * (1 - bl) - 3} width={14} height={8} rx={3} fill="#fbf8ef" stroke="#cfc9b8" strokeWidth={0.6} />)}
              </g>
            </g>
            <Led x={448} y={y + 88} r={2.4} color="blue" mode={led(chill)} title="Brine chiller" />
            <Btn onPress={() => hmi.setpoint('Brine_TempSP')} label="Set brine temperature">
              <rect x={466} y={y + 80} width={56} height={14} rx={2} fill="#1b252b" />
              <text x={494} y={y + 90} fontSize={6.6} fill="#80d8ff" textAnchor="middle" fontFamily={MONO}>{fix(s.num('Brine_Temp'), 1)}/{fix(s.num('Brine_TempSP'), 0)}°✎</text>
            </Btn>
            <text x={466} y={y + 106} fontSize={6} fill="#9aa0a6" fontFamily={MONO}>salt {fix(s.num('Brine_SaltPct'), 1)}%</text>
            <text x={466} y={y + 116} fontSize={6} fill="#9aa0a6" fontFamily={MONO}>{s.num('Brine_LoavesInBrine')} loaves</text>
            <text x={405} y={y + 136} fontSize={6.4} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>Brine {fix(bl * 100, 0)}%{s.bool('Brine_SaltDosing') ? ' · dosing salt' : ''}</text>
          </g>
        );
      })()}

      {/* ripening rooms */}
      <text x={540} y={y + 14} fontSize={8} fill="#e0e3e6" fontWeight={700} fontFamily={F}>Ripening</text>
      {[1, 2, 3].map(k => room(k, 540 + (k - 1) * 60))}

      {/* packaging */}
      <text x={726} y={y + 14} fontSize={8} fill="#e0e3e6" fontWeight={700} fontFamily={F}>Packaging · {s.tag('Pkg_StateText') || ''}</text>
      <g filter="url(#rl-shadow)"><rect x={726} y={y + 30} width={60} height={50} rx={4} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
      <rect x={732} y={y + 36} width={48} height={24} rx={2} fill="url(#rl-glass)" opacity=".4" />
      <rect x={740} y={y + 64} width={32} height={8} rx={2} fill={s.num('Pkg_SealTemp') > 150 && s.powered ? '#e0642f' : '#666'} />
      <text x={756} y={y + 90} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>seal {fix(s.num('Pkg_SealTemp'), 0)}°</text>
      <Belt x={726} y={y + 104} w={240} h={10} running={pkgOn} speed={s.num('Pkg_Rate') / 4.5} />
      <clipPath id="ch-pkg"><rect x={726} y={y + 88} width={240} height={18} /></clipPath>
      <g clipPath="url(#ch-pkg)">
        <g className={'v-slide' + (pkgOn ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.5, 60 / Math.max(s.num('Pkg_Rate'), 0.1) / 4)}s`, '--v-step': '40px' }}>
          {Array.from({ length: 8 }, (_, i) => <rect key={i} x={700 + i * 40} y={y + 94} width={24} height={11} rx={2} fill="#e8c35a" stroke="#8d6c31" strokeWidth={0.6} />)}
        </g>
      </g>
      <rect x={800} y={y + 40} width={62} height={28} rx={3} fill="#22262b" stroke="#4a5058" />
      <rect x={804} y={y + 44} width={54} height={13} rx={2} fill="#0d1a10" />
      <text x={831} y={y + 54} fontSize={8} fill={s.num('Pkg_LastWeight') < 18.14 ? COLORS.red : COLORS.green} textAnchor="middle" fontFamily={MONO} fontWeight={600}>{fix(s.num('Pkg_LastWeight'), 2)} kg</text>
      <text x={831} y={y + 64} fontSize={5.4} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>checkweigher</text>
      <rect x={870} y={y + 74} width={26} height={44} rx={3} fill="none" stroke="#9aa0a6" strokeWidth={3} />
      <text x={883} y={y + 70} fontSize={5.4} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>metal det.</text>
      <Readout x={906} y={y + 22} label="OEE" value={fix(s.num('Pkg_OEE'), 1)} unit="%" w={70} />
      <Readout x={906} y={y + 56} label="Good" value={s.num('Pkg_GoodCount')} unit="" w={70} />
      <text x={800} y={y + 132} fontSize={6.2} fill="#9aa0a6" fontFamily={MONO}>{fix(s.num('Pkg_Rate'), 2)}/{fix(s.num('Pkg_SpeedSP'), 1)} blk/min · rej wt {s.num('Pkg_RejectWeight')} · metal {s.num('Pkg_RejectMetal')}</text>
      <text x={540} y={y + 136} fontSize={6.2} fill="#9aa0a6" fontFamily={MONO}>yield {fix(s.num('Plant_YieldPct'), 2)}% · {fix(s.num('Plant_CheeseMade') / 1000, 1)} t cheese · {s.num('Plant_BatchesToday')} batches</text>
    </g>
  );
}
