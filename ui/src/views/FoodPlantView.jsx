/*
 * FoodPlantView.jsx — the opcua-food-plant simulator: a fluid-milk plant and the SCADA / OPC UA server
 * rack it is served from.
 *   rack        OPC UA server (drive and status LEDs from client traffic), switch, UPS
 *   reception   tanker, two raw silos with agitators; CIP set (caustic / acid / water) with a phase selector
 *               that writes CIP01.PhaseHold (AUTO or hold phase 1-5)
 *   process     balance tank, booster pump, HTST plate pack and hold tube, flow diversion valve (forward /
 *               divert from the hold tube temperature), separator, homogeniser, finished product tanks, utilities
 *   packaging   filler, capper, checkweigher (empty the reject bin when full), metal detector, case packer,
 *               palletizer, cold store; each PackML machine has a faceplate whose keys write its
 *               CommandRequest (1 Reset, 2 Start, 3 Stop, 4 Hold, 5 Unhold, 9 Clear) and whose speed is tappable
 * The operator panel's START / STOP / RESET command the whole packaging line, its E-stop is PACK_ESTOP, and
 * PRODUCTION / CIP switch the plant mode. Original line art; no vendor marks.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ViewStyles, RealDefs, PatchCable, Led, LedRow, StackLight, Rj45, Screw, Vents, Belt, Readout, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { OperatorPanel, Btn } from './panel.jsx';

const W = 1000, H = 760;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const F = 'Roboto, sans-serif', MONO = '"Roboto Mono", ui-monospace, monospace';
const flowCls = on => 'fp-flow' + (on ? '' : ' v-paused');
const MACHINES = ['Filler', 'Capper', 'CasePacker', 'Palletizer'];
const PACKML = ['Undefined', 'Clearing', 'Stopped', 'Starting', 'Idle', 'Suspended', 'Execute', 'Stopping', 'Aborting', 'Aborted', 'Holding', 'Held', 'Unholding', 'Suspending', 'Unsuspending', 'Resetting', 'Completing', 'Complete'];
const stateColor = st => (st === 6 ? COLORS.green : [10, 11, 12].includes(st) ? COLORS.amber : [5, 13, 14].includes(st) ? COLORS.yellow : [8, 9].includes(st) ? COLORS.red : st === 4 ? COLORS.blue : '#9aa0a6');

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

export default function FoodPlantView({ s, hmi }) {
  const st = m => s.num(`${m}_StateCurrent`);
  const cmd = (m, c, label) => hmi.write(`${m}_CommandRequest`, c, `${m} ${label}`);
  /* the panel's START / STOP / RESET command the whole packaging line through each machine's CommandRequest */
  const panelHmi = {
    ...hmi,
    command: kind => {
      for (const m of MACHINES) {
        const v = st(m);
        if (kind === 'start') {
          if (v === 4) { cmd(m, 2, 'START'); } else if (v === 11) { cmd(m, 5, 'UNHOLD'); } else if (v === 5) { cmd(m, 7, 'UNSUSPEND'); } else if (v === 2 || v === 17) { cmd(m, 1, 'RESET'); } else if (v === 9) { cmd(m, 9, 'CLEAR'); }
        } else if (kind === 'stop') {
          if (![2, 7, 8, 9].includes(v)) { cmd(m, 3, 'STOP'); }
        } else if (v === 9) { cmd(m, 9, 'CLEAR'); } else if (v === 2 || v === 17) { cmd(m, 1, 'RESET'); }
      }
      if (kind === 'reset') { hmi.reset(); }
    },
    estop: pressed => hmi.estop(pressed, 'PACK_ESTOP')
  };
  const allExec = MACHINES.every(m => st(m) === 6);
  const lineText = allExec ? 'Running' : String(s.tag('Filler_StateCurrentText') || PACKML[st('Filler')] || '');
  const panelS = { ...s, state: s.state === 'CIP' ? 'CIP · line stopped' : lineText };
  const alarmText = s.active.length ? s.active.map(a => a.text || a.id).join(', ') : '';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${s.device.name || 'Dairy plant'} SCADA server and plant, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="fp-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#24272b" /><stop offset="1" stopColor="#1a1c1f" /></linearGradient>
        <linearGradient id="fp-rack" x1="0" x2="1"><stop offset="0" stopColor="#2a2c2f" /><stop offset=".5" stopColor="#1d1f21" /><stop offset="1" stopColor="#141516" /></linearGradient>
        <linearGradient id="fp-unit" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4a4e53" /><stop offset=".15" stopColor="#3a3d41" /><stop offset="1" stopColor="#2a2c2f" /></linearGradient>
        <linearGradient id="fp-tank" x1="0" x2="1"><stop offset="0" stopColor="#8d949b" /><stop offset=".18" stopColor="#e6e9ec" /><stop offset=".35" stopColor="#b5bbc1" /><stop offset=".8" stopColor="#8e959c" /><stop offset="1" stopColor="#6f767d" /></linearGradient>
        <linearGradient id="fp-milk" x1="0" x2="1"><stop offset="0" stopColor="#d9d4c4" /><stop offset=".4" stopColor="#fdfbf4" /><stop offset="1" stopColor="#cfc9b8" /></linearGradient>
        <linearGradient id="fp-straw" x1="0" x2="1"><stop offset="0" stopColor="#c97a86" /><stop offset=".4" stopColor="#f6c6cf" /><stop offset="1" stopColor="#bf6f7b" /></linearGradient>
        <linearGradient id="fp-choc" x1="0" x2="1"><stop offset="0" stopColor="#4e2f1d" /><stop offset=".4" stopColor="#9a6845" /><stop offset="1" stopColor="#4a2c1b" /></linearGradient>
        <linearGradient id="fp-caustic" x1="0" x2="1"><stop offset="0" stopColor="#6c6a2a" /><stop offset=".4" stopColor="#e0dc8a" /><stop offset="1" stopColor="#66642a" /></linearGradient>
        <linearGradient id="fp-acid" x1="0" x2="1"><stop offset="0" stopColor="#7a3d22" /><stop offset=".4" stopColor="#f0a77c" /><stop offset="1" stopColor="#733a20" /></linearGradient>
        <linearGradient id="fp-water" x1="0" x2="1"><stop offset="0" stopColor="#3f6c8c" /><stop offset=".4" stopColor="#a9d4ee" /><stop offset="1" stopColor="#3a6584" /></linearGradient>
        <linearGradient id="fp-hot" x1="0" x2="1"><stop offset="0" stopColor="#a33a1c" /><stop offset=".5" stopColor="#e8784a" /><stop offset="1" stopColor="#a33a1c" /></linearGradient>
        <linearGradient id="fp-cold" x1="0" x2="1"><stop offset="0" stopColor="#24557a" /><stop offset=".5" stopColor="#6fb0dc" /><stop offset="1" stopColor="#24557a" /></linearGradient>
        <linearGradient id="fp-jug" x1="0" x2="1"><stop offset="0" stopColor="#c9cbc4" /><stop offset=".35" stopColor="#ffffff" /><stop offset=".7" stopColor="#e9eae4" /><stop offset="1" stopColor="#b3b5ae" /></linearGradient>
        <linearGradient id="fp-case" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#d1a66e" /><stop offset="1" stopColor="#a87d47" /></linearGradient>
        <radialGradient id="fp-flame" cx=".5" cy=".7" r=".7"><stop offset="0" stopColor="#fff6c0" /><stop offset=".4" stopColor="#ffb020" /><stop offset="1" stopColor="#ff5a1f" stopOpacity="0" /></radialGradient>
      </defs>
      <style>{`
        .fp-flow { animation: v-belt var(--v-dur, 1s) linear infinite; }
        .fp-stir { animation: fp-stir var(--v-dur, 1s) linear infinite; transform-box: fill-box; transform-origin: center; }
        .fp-piston { animation: fp-piston var(--v-dur, .5s) ease-in-out infinite; }
        @keyframes fp-stir { 0% { transform: scaleX(1) } 50% { transform: scaleX(-1) } 100% { transform: scaleX(1) } }
        @keyframes fp-piston { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(9px) } }
        @media (prefers-reduced-motion: reduce) { .fp-flow, .fp-stir, .fp-piston { animation: none } }
      `}</style>

      <ServerRack s={s} />
      <Reception s={s} hmi={hmi} />

      <OperatorPanel s={panelS} hmi={panelHmi} x={630} y={10} title={`${s.device.name} · line`}
        estopActive={s.active.some(a => a.id === 'PACK_ESTOP')} alarmText={alarmText}
        lines={[
          { label: 'Filler speed', value: s.num('Filler_MachSpeed'), unit: 'bpm', tag: 'Filler_MachSpeed', digits: 0 },
          { label: 'Capper speed', value: s.num('Capper_MachSpeed'), unit: 'bpm', tag: 'Capper_MachSpeed', digits: 0 },
          { label: 'Case packer speed', value: s.num('CasePacker_MachSpeed'), unit: 'cpm', tag: 'CasePacker_MachSpeed', digits: 1 },
          { label: 'Palletizer speed', value: s.num('Palletizer_MachSpeed'), unit: 'ppm', tag: 'Palletizer_MachSpeed', digits: 2 },
          { label: 'Hold tube (cut-in)', value: `${fix(s.num('HTST_HoldTubeTemp'), 2)} (${fix(s.num('HTST_CutInSetpoint'), 1)})`, unit: '°C' }
        ]} />
      <g filter="url(#rl-soft)"><StackLight x={905} y={30} stack={s.stack} w={30} seg={28} /></g>
      <text x={920} y={238} fontSize={9} fill="var(--mes-text-secondary, #888)" textAnchor="middle" fontFamily={F}>Tower light</text>
      <ModeKeys s={s} hmi={hmi} x={886} y={252} />

      <Process s={s} />
      <Packaging s={s} hmi={hmi} cmd={cmd} />
      {!s.powered && <rect x={16} y={344} width={968} height={410} rx={6} fill="#000" opacity={0.45} />}
    </svg>
  );
}

/* PRODUCTION / CIP plant mode */
function ModeKeys({ s, hmi, x, y }) {
  const cip = /cip/i.test(s.state);
  const key = (ky, label, lit, color, fn, title) => (
    <Btn onPress={fn} label={title}>
      <rect x={x} y={ky} width={68} height={24} rx={4} fill="url(#rl-steel)" stroke="#6d737a" filter="url(#rl-soft)" />
      <rect x={x + 3} y={ky + 3} width={62} height={18} rx={3} fill={lit ? color : '#2a2d31'} />
      <rect x={x + 4} y={ky + 4} width={60} height={5} rx={2} fill="#fff" opacity=".15" />
      <text x={x + 34} y={ky + 15.5} fontSize={7.4} fill={lit ? '#111' : '#d0d0d0'} textAnchor="middle" fontWeight={700} fontFamily={F}>{label}</text>
    </Btn>
  );
  return (
    <g>
      <text x={x + 34} y={y - 2} fontSize={6.5} fill="var(--mes-text-secondary, #888)" textAnchor="middle" fontFamily={F}>PLANT MODE</text>
      {key(y + 2, 'PRODUCTION', s.powered && !cip, COLORS.green, () => hmi.cycleStart(), 'Plant mode PRODUCTION: release the plant to its own cycle')}
      {key(y + 30, 'CIP', s.powered && cip, '#6fb0dc', () => hmi.hold('CIP'), 'Plant mode CIP: stop the line and clean')}
    </g>
  );
}

/* ---------- SCADA / OPC UA server rack ---------- */

function ServerRack({ s }) {
  const id = s.device.identity || {};
  const x = 16, y = 10, w = 192, h = 328;
  const act = s.powered && s.comm.rate > 0;
  const unit = (uy, uh) => <rect x={x + 16} y={uy} width={w - 32} height={uh} rx={1.5} fill="url(#fp-unit)" stroke="#111" filter="url(#rl-plastic)" />;
  const ears = uy => [x + 18, x + w - 22].map(ex => <Screw key={ex} x={ex + 2} y={uy + 5} r={2} />);
  const load = clamp(s.num('PWR_PlantDemand') / 1200);
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={4} fill="url(#fp-rack)" /></g>
      <rect x={x + 10} y={y + 10} width={6} height={h - 20} fill="#3a3d41" />
      <rect x={x + w - 16} y={y + 10} width={6} height={h - 20} fill="#3a3d41" />
      {Array.from({ length: 40 }, (_, i) => <rect key={i} x={x + 11.5} y={y + 14 + i * 7.6} width={3} height={2} fill="#111" />)}
      {/* switch */}
      {unit(y + 22, 16)}{ears(y + 25)}
      {Array.from({ length: 16 }, (_, i) => (
        <g key={i}>
          <rect x={x + 30 + i * 8} y={y + 26} width={6.5} height={6} rx={0.6} fill="#0b0b0b" />
          <rect x={x + 30 + i * 8} y={y + 33.5} width={2.6} height={1.6} fill={s.powered && i < 6 ? COLORS.green : '#1d3b25'} />
          <rect x={x + 34 + i * 8} y={y + 33.5} width={2.6} height={1.6} fill={s.powered && i < 6 && act ? COLORS.amber : '#3d3016'} className={act && i < 6 ? 'v-flicker' : undefined} />
        </g>
      ))}
      {/* OPC UA server, 2U */}
      {unit(y + 46, 34)}{ears(y + 50)}
      {Array.from({ length: 6 }, (_, i) => (
        <g key={i}>
          <rect x={x + 26 + i * 17} y={y + 50} width={15} height={26} rx={1} fill="#1e2023" stroke="#000" />
          <Vents x={x + 28 + i * 17} y={y + 53} w={11} n={4} gap={3} color="#0f1011" />
          <Led x={x + 30 + i * 17} y={y + 71} r={1.3} color="green" mode={s.powered ? (act && i < 4 ? 'flicker' : 'on') : 'off'} />
        </g>
      ))}
      <LedRow x={x + 134} y={y + 54} r={2} gap={8} fontSize={4.6} items={[
        { label: 'PWR', color: 'green', mode: led(s.powered) },
        { label: 'NET', color: 'green', mode: s.linkUp ? (act ? 'flicker' : 'on') : 'off' },
        { label: 'HLTH', color: s.fault ? 'amber' : 'green', mode: s.powered ? (s.fault ? 'blink' : 'on') : 'off' }
      ]} />
      {/* historian, 1U */}
      {unit(y + 84, 16)}{ears(y + 87)}
      <Vents x={x + 30} y={y + 88} w={90} n={3} gap={3} color="#16181a" />
      <Led x={x + 160} y={y + 92} r={2} color="green" mode={led(s.powered)} title="Historian" />
      {/* server info panel: what the endpoint serves */}
      <rect x={x + 16} y={y + 108} width={w - 32} height={96} rx={2} fill="#0b1016" stroke="#000" />
      {s.powered && (
        <g fontFamily={MONO} fontSize={6} fill="#bcd2e6">
          <text x={x + 22} y={y + 120} fill="#e8f1f8" fontWeight={700} fontFamily={F} fontSize={7}>OPC UA server · {s.device.name}</text>
          <text x={x + 22} y={y + 131}>{String(id.manufacturerName || '').slice(0, 26)}</text>
          <text x={x + 22} y={y + 141}>{String(id.productUri || '').slice(0, 28)}</text>
          <text x={x + 22} y={y + 151}>v{id.softwareVersion || '—'} build {id.buildNumber || '—'}</text>
          <text x={x + 22} y={y + 161}>{s.comm.clients} session{s.comm.clients === 1 ? '' : 's'} · {fix(s.comm.rate, 1)} req/s</text>
          <text x={x + 22} y={y + 171}>{s.state} · {s.active.length} active alarm{s.active.length === 1 ? '' : 's'}</text>
          <text x={x + 22} y={y + 181} fill={s.linkUp ? '#7fdc9a' : '#ff8a80'}>{s.linkUp ? 'endpoint up' : 'endpoint DOWN'}</text>
          <text x={x + 22} y={y + 195} fill="#6f8496">{String(id.applicationUri || '').slice(0, 30)}</text>
        </g>
      )}
      <Rj45 x={x + 150} y={y + 180} link={s.linkUp} act={act} label="" />
      {/* UPS */}
      {unit(y + 232, 60)}{ears(y + 236)}
      <rect x={x + 28} y={y + 242} width={52} height={22} rx={2} fill="#0d1a10" />
      <text x={x + 54} y={y + 257} fontSize={9} fill={COLORS.green} textAnchor="middle" fontFamily={MONO} fontWeight={600}>{s.powered ? `${fix(load * 100, 0)}%` : ''}</text>
      <text x={x + 54} y={y + 272} fontSize={5} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>UPS load</text>
      <LedRow x={x + 92} y={y + 248} horizontal gap={14} r={2.4} fontSize={4.6} items={[
        { label: 'LINE', color: 'green', mode: led(s.powered) }, { label: 'BATT', color: 'amber', mode: s.powered ? 'off' : 'on' }, { label: 'FAULT', color: 'red', mode: 'off' }
      ]} />
      <Vents x={x + 92} y={y + 268} w={70} n={4} gap={4} color="#16181a" />
      {/* glass door */}
      <rect x={x + 4} y={y + 4} width={w - 8} height={h - 8} rx={3} fill="url(#rl-glass)" opacity=".1" pointerEvents="none" />
      <path d={`M${x + 4} ${y + 4} h60 l-50 ${h - 8} h-10 z`} fill="#fff" opacity=".05" pointerEvents="none" />
      <rect x={x + w - 12} y={y + h / 2 - 30} width={5} height={60} rx={2.5} fill="url(#rl-steel-v)" />
      <PatchCable x={x + 158} y={y + 196} toX={x + 172} toY={y + 226} color="#1f6fd1" />
    </g>
  );
}

/* ---------- vessels and pipes ---------- */

function Pipe({ d, flowing, color = '#fdfbf4', w = 6, dur = '1s' }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke="#4d535a" strokeWidth={w + 2} />
      <path d={d} stroke="url(#rl-steel)" strokeWidth={w} />
      <path d={d} stroke={color} strokeWidth={Math.max(1.4, w * 0.35)} strokeDasharray="5 9" className={flowCls(flowing)} style={{ '--v-dur': dur }} opacity={flowing ? 0.95 : 0} />
    </g>
  );
}

function Tank({ id, x, y, w, h, level, fill, agitate, label, sub, sub2, dark = false }) {
  const lvl = clamp(level / 100);
  const inner = { x: x + 6, y: y + 14, w: w - 12, h: h - 26 };
  const ly = inner.y + inner.h * (1 - lvl);
  return (
    <g>
      <g filter="url(#rl-shadow)">
        <path d={`M${x} ${y + 12} q${w / 2} -16 ${w} 0 v${h - 24} q-${w / 2} 16 -${w} 0 z`} fill="url(#fp-tank)" filter="url(#rl-brushed)" />
      </g>
      <clipPath id={id}><rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} rx={6} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <rect x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill="#1a1f24" />
        <rect x={inner.x} y={ly} width={inner.w} height={inner.h * lvl + 2} fill={fill} style={{ transition: 'y .8s, height .8s' }} />
        <g className={'v-slide' + (agitate ? '' : ' v-paused')} style={{ '--v-dur': '1.6s', '--v-step': '16px' }}>
          <path d={`M${inner.x - 16} ${ly} ${Array.from({ length: Math.ceil(inner.w / 16) + 2 }, (_, i) => `q4 ${i % 2 ? 2 : -2} 8 0 q4 ${i % 2 ? -2 : 2} 8 0`).join(' ')} v4 H${inner.x - 16} z`} fill="#fff" opacity=".22" />
        </g>
        {agitate !== undefined && (
          <g>
            <rect x={x + w / 2 - 1.2} y={y + 4} width={2.4} height={h - 24} fill="url(#rl-steel-v)" />
            <g className={'fp-stir' + (agitate ? '' : ' v-paused')} style={{ '--v-dur': '1s' }}>
              <rect x={x + w / 2 - w * 0.3} y={y + h - 26} width={w * 0.6} height={4} rx={2} fill="url(#rl-steel)" />
            </g>
          </g>
        )}
        <rect x={inner.x} y={inner.y} width={6} height={inner.h} fill="#fff" opacity=".07" />
      </g>
      {agitate !== undefined && (
        <g>
          <rect x={x + w / 2 - 7} y={y - 10} width={14} height={11} rx={2} fill="#4f6170" />
          <Led x={x + w / 2} y={y - 14} r={1.8} color="green" mode={led(agitate)} title="Agitator" />
        </g>
      )}
      <text x={x + w / 2} y={y + h / 2 - 2} fontSize={8} fill={dark ? '#e8e8e8' : '#1f2328'} textAnchor="middle" fontWeight={700} fontFamily={F} style={{ paintOrder: 'stroke' }} stroke={dark ? '#000' : '#fff'} strokeWidth={2} strokeOpacity=".5">{label}</text>
      <text x={x + w / 2} y={y + h / 2 + 9} fontSize={7} fill={dark ? '#e8e8e8' : '#1f2328'} textAnchor="middle" fontFamily={MONO} style={{ paintOrder: 'stroke' }} stroke={dark ? '#000' : '#fff'} strokeWidth={2} strokeOpacity=".5">{fix(level, 0)}%</text>
      {sub && <text x={x + w / 2} y={y + h + 10} fontSize={6.4} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{sub}</text>}
      {sub2 && <text x={x + w / 2} y={y + h + 19} fontSize={6} fill="#7c848c" textAnchor="middle" fontFamily={F}>{sub2}</text>}
    </g>
  );
}

function Pump({ cx, cy, run, r = 10, dur = '.35s', title }) {
  return (
    <g>
      {title && <title>{title}</title>}
      <circle cx={cx} cy={cy + 1} r={r + 1} fill="#000" opacity=".35" />
      <circle cx={cx} cy={cy} r={r} fill="url(#rl-steel)" stroke="#55595e" />
      <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': dur }}>
        {[0, 60, 120].map(a => <rect key={a} x={cx - 1} y={cy - r + 2} width={2} height={2 * r - 4} fill="#5c6269" transform={`rotate(${a} ${cx} ${cy})`} />)}
      </g>
      <circle cx={cx} cy={cy} r={2.4} fill="#3a3f45" />
      <Led x={cx + r - 1} y={cy - r + 1} r={1.6} color="green" mode={led(run)} />
    </g>
  );
}

/* ---------- reception, silos and CIP set ---------- */

function Reception({ s, hmi }) {
  const truckVol = clamp(s.num('RCV_TruckVolume') / 30000);
  const rcvFlow = s.num('RCV_FlowRate');
  const receiving = s.powered && rcvFlow > 10;
  const cipOn = /cip/i.test(s.state);
  const phase = s.num('CIP_Phase'), hold = s.num('CIP_PhaseHold');
  const cipNames = ['Idle', 'Pre-rinse', 'Caustic', 'Rinse', 'Acid', 'Final rinse'];
  const supplyColor = phase === 2 ? '#e0dc8a' : phase === 4 ? '#f0a77c' : '#a9d4ee';
  return (
    <g>
      <rect x={214} y={10} width={408} height={328} rx={6} fill="var(--mes-surface-2, #e9ecef)" opacity=".5" stroke="#aeb4ba" />
      <text x={224} y={26} fontSize={9} fill="var(--mes-text-secondary, #555)" fontWeight={700} fontFamily={F}>Raw milk reception · {s.tag('RCV_TruckId') || '—'}</text>
      {/* tanker */}
      <g filter="url(#rl-soft)">
        <rect x={222} y={46} width={92} height={30} rx={14} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
        <rect x={224} y={50} width={88} height={3} rx={1.5} fill="#fff" opacity=".35" />
        <rect x={230} y={66} width={50} height={4} rx={2} fill="#2a2e33" />
        <rect x={230} y={66} width={50 * truckVol} height={4} rx={2} fill="#fdfbf4" style={{ transition: 'width .8s' }} />
        <path d="M316 80 v-26 h15 l8 12 v14 z" fill="#c9ced3" stroke="#6d737a" />
        <path d="M319 66 v-8 h10 l6 8 z" fill="url(#rl-glass)" />
        {[238, 252, 300, 326].map(wx => <g key={wx}><circle cx={wx} cy={82} r={5.4} fill="#1b1d20" /><circle cx={wx} cy={82} r={2.2} fill="url(#rl-steel)" /></g>)}
      </g>
      <text x={224} y={156} fontSize={6.4} fill="var(--mes-text-secondary, #555)" fontFamily={MONO}>{s.num('RCV_TruckVolume')} L · {fix(s.num('RCV_MilkTemp'), 1)} °C</text>
      <Pump cx={270} cy={122} run={receiving} title={`Receiving pump ${fix(rcvFlow, 0)} L/h`} />
      <Pipe d="M268 80 V112 M280 122 H300 V46 H421 M367 46 V58 M421 46 V58" flowing={receiving} w={4} dur=".6s" />
      <text x={224} y={146} fontSize={6.4} fill="var(--mes-text-secondary, #555)" fontFamily={MONO}>{fix(rcvFlow / 1000, 1)} m³/h · test {s.tag('RCV_AntibioticTest') || '—'}</text>
      {/* raw silos */}
      {[1, 2].map(n => (
        <Tank key={n} id={`fp-silo${n}`} x={344 + (n - 1) * 54} y={62} w={46} h={188} level={s.num(`SILO${n}_Level`)} fill="url(#fp-milk)" agitate={s.powered && s.bool(`SILO${n}_AgitatorRun`)}
          label={`SILO ${n}`} sub={`${fix(s.num(`SILO${n}_Temp`), 1)} °C`} sub2={s.tag(`SILO${n}_Product`) || ''} />
      ))}
      <Pipe d="M367 276 V300 M421 276 V300 H330 V336" flowing={s.powered && s.bool('HTST_BoosterPumpRun')} w={4} dur=".7s" />
      <text x={336} y={318} fontSize={6.2} fill="var(--mes-text-secondary, #555)" fontFamily={F}>to balance tank ↓</text>
      {/* CIP set */}
      <text x={452} y={26} fontSize={9} fill="var(--mes-text-secondary, #555)" fontWeight={700} fontFamily={F}>CIP · {cipOn ? cipNames[phase] || phase : 'idle'} · {s.tag('CIP_CircuitId') || ''}</text>
      {[['CAUSTIC', 'CIP_CausticTankLevel', 'url(#fp-caustic)'], ['ACID', 'CIP_AcidTankLevel', 'url(#fp-acid)'], ['WATER', 'CIP_WaterTankLevel', 'url(#fp-water)']].map(([l, t, f], i) => (
        <Tank key={l} id={`fp-cip${i}`} x={456 + i * 54} y={44} w={44} h={110} level={s.num(t)} fill={f} label={l} />
      ))}
      <Pump cx={470} cy={180} run={s.powered && s.bool('CIP_SupplyPumpRun')} title="CIP supply pump" />
      <Pump cx={590} cy={180} run={s.powered && s.bool('CIP_ReturnPumpRun')} title="CIP return pump" />
      <Pipe d="M480 180 H580" flowing={s.powered && s.bool('CIP_SupplyPumpRun')} color={supplyColor} w={4} dur=".5s" />
      <g fontFamily={MONO} fontSize={6.4} fill="var(--mes-text-secondary, #555)">
        <text x={456} y={206}>supply {fix(s.num('CIP_SupplyTemp'), 1)} °C · {fix(s.num('CIP_SupplyFlow'), 1)} m³/h</text>
        <text x={456} y={216} fill={s.bool('CIP_ReturnTempLow') ? COLORS.red : undefined}>return {fix(s.num('CIP_ReturnTemp'), 1)} °C</text>
        <text x={456} y={226} fill={s.bool('CIP_ConductivityLow') ? COLORS.red : undefined}>cond. {fix(s.num('CIP_ReturnConductivity'), 1)} mS/cm</text>
        <text x={456} y={236}>{cipOn ? `${Math.floor(s.num('CIP_PhaseTimeRemaining') / 60)}:${String(s.num('CIP_PhaseTimeRemaining') % 60).padStart(2, '0')} left` : `NaOH ${fix(s.num('CIP_CausticConc'), 2)}% · acid ${fix(s.num('CIP_AcidConc'), 2)}%`} · cycle {s.num('CIP_CycleCount')}</text>
      </g>
      {/* phase selector: AUTO or hold a phase */}
      <text x={456} y={254} fontSize={6.5} fill="var(--mes-text-secondary, #555)" fontWeight={700} fontFamily={F}>PHASE HOLD</text>
      {['AUTO', 'P-RINSE', 'CAUSTIC', 'RINSE', 'ACID', 'F-RINSE'].map((l, k) => {
        const bx = 456 + (k % 3) * 54, by = 260 + Math.floor(k / 3) * 26;
        const lit = hold === k;
        const running = cipOn && phase === k && k > 0;
        return (
          <Btn key={l} onPress={() => hmi.write('CIP_PhaseHold', k, k ? `CIP hold ${l}` : 'CIP phase AUTO')} label={k ? `Hold CIP phase ${k} ${l}` : 'CIP phases automatic'}>
            <rect x={bx} y={by} width={50} height={22} rx={3} fill="url(#rl-steel)" stroke="#6d737a" />
            <rect x={bx + 2} y={by + 2} width={46} height={18} rx={2} fill={lit ? (k ? COLORS.amber : COLORS.green) : '#2a2d31'} />
            <text x={bx + 25} y={by + 13.5} fontSize={6.6} fill={lit ? '#111' : '#d0d0d0'} textAnchor="middle" fontWeight={700} fontFamily={F}>{l}</text>
            {running && <circle cx={bx + 44} cy={by + 6} r={2} fill={COLORS.blue} className="v-blink" />}
          </Btn>
        );
      })}
    </g>
  );
}

/* ---------- HTST, separator, homogeniser, finished tanks, utilities ---------- */

function Process({ s }) {
  const x0 = 16, y = 346;
  const run = s.powered && s.bool('HTST_BoosterPumpRun');
  const flow = s.num('HTST_TimingPumpFlow');
  const fwd = s.bool('HTST_ForwardFlow');
  const divert = s.bool('HTST_Divert');
  const hold = s.num('HTST_HoldTubeTemp'), cutIn = s.num('HTST_CutInSetpoint');
  const dur = `${Math.max(0.25, 6000 / Math.max(flow, 1))}s`;
  const sepRun = s.powered && s.num('SEP_BowlSpeed') > 100;
  const homRun = s.powered && s.bool('HOM_Running');
  const cip = /cip/i.test(s.state);
  const prodFill = r => (/STRAW/i.test(r) ? 'url(#fp-straw)' : /CHOC/i.test(r) ? 'url(#fp-choc)' : 'url(#fp-milk)');
  const plates = (px, n, grad) => Array.from({ length: n }, (_, i) => <rect key={i} x={px + i * 4} y={y + 70} width={3} height={80} rx={1} fill={grad} stroke="#2a2e33" strokeWidth={0.4} />);
  const gauge = (cx, cy, v, max, label) => {
    const a = -135 + 270 * clamp(v / max);
    return (
      <g>
        <title>{`${label}: ${fix(v, 1)} bar`}</title>
        <circle cx={cx} cy={cy} r={12} fill="url(#rl-steel)" stroke="#55595e" />
        <circle cx={cx} cy={cy} r={9.5} fill="#f4f5f6" />
        <g transform={`rotate(${a} ${cx} ${cy})`} style={{ transition: 'transform .6s' }}><path d={`M${cx - 1} ${cy} L${cx} ${cy - 8} L${cx + 1} ${cy} z`} fill="#c62828" /></g>
        <circle cx={cx} cy={cy} r={1.4} fill="#333" />
        <text x={cx} y={cy + 20} fontSize={5.6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(v, 0)} bar</text>
      </g>
    );
  };
  return (
    <g>
      <rect x={x0} y={y - 2} width={968} height={218} rx={6} fill="url(#fp-floor)" stroke="#33373c" />
      <text x={x0 + 12} y={y + 14} fontSize={9} fill="#9aa0a6" fontWeight={700} fontFamily={F}>Processing · {s.state}{cip ? ' (cleaning)' : ''} · product {s.tag('HTST_ProductCode') || '—'} · lot {s.tag('HTST_LotId') || '—'}</text>
      {/* balance tank and booster pump */}
      <Tank id="fp-bal" x={x0 + 12} y={y + 60} w={40} h={90} level={s.num('HTST_BalanceTankLevel')} fill={cip ? 'url(#fp-water)' : 'url(#fp-milk)'} label="BAL" />
      <Pump cx={x0 + 74} cy={y + 170} run={run} title="Booster pump" />
      <Pipe d={`M${x0 + 32} ${y + 152} V${y + 170} H${x0 + 64} M${x0 + 84} ${y + 170} H${x0 + 96} V${y + 156}`} flowing={run} dur={dur} w={4} />
      {/* plate pack */}
      <g filter="url(#rl-shadow)">
        <rect x={x0 + 90} y={y + 60} width={8} height={98} rx={2} fill="url(#rl-steel-v)" />
        <rect x={x0 + 222} y={y + 60} width={8} height={98} rx={2} fill="url(#rl-steel-v)" />
        <rect x={x0 + 86} y={y + 56} width={148} height={6} rx={2} fill="url(#rl-steel)" />
        <rect x={x0 + 86} y={y + 156} width={148} height={6} rx={2} fill="url(#rl-steel)" />
      </g>
      {plates(x0 + 100, 12, 'url(#rl-steel-v)')}
      {plates(x0 + 150, 9, 'url(#fp-hot)')}
      {plates(x0 + 188, 8, 'url(#fp-cold)')}
      <text x={x0 + 124} y={y + 172} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>REGEN Δp {fix(s.num('HTST_RegenDiffPressure'), 2)}</text>
      <text x={x0 + 160} y={y + 182} fontSize={6} fill="#e8784a" textAnchor="middle" fontFamily={F}>HEAT {fix(s.num('HTST_HeatingMediaTemp'), 1)}°</text>
      <text x={x0 + 206} y={y + 192} fontSize={6} fill="#6fb0dc" textAnchor="middle" fontFamily={F}>COOL {fix(s.num('HTST_CoolingOutTemp'), 1)}°</text>
      {/* hold tube */}
      <Pipe d={`M${x0 + 170} ${y + 56} V${y + 30} H${x0 + 310} V${y + 44} H${x0 + 250} V${y + 58} H${x0 + 310} V${y + 72} H${x0 + 250} V${y + 86} H${x0 + 296}`} flowing={run} dur={dur} w={5} />
      {/* flow diversion valve */}
      <g filter="url(#rl-soft)">
        <rect x={x0 + 292} y={y + 80} width={14} height={22} rx={3} fill="url(#rl-steel-v)" />
        <rect x={x0 + 288} y={y + 74} width={22} height={6} rx={2} fill="#5c6269" />
        <circle cx={x0 + 299} cy={y + 68} r={5} fill={divert ? COLORS.red : fwd ? COLORS.green : '#666'} opacity={s.powered ? 1 : 0.3} className={divert ? 'v-blink' : undefined} />
      </g>
      <text x={x0 + 299} y={y + 112} fontSize={6.4} fill={divert ? COLORS.red : COLORS.green} textAnchor="middle" fontWeight={700} fontFamily={F}>{divert ? 'DIVERT' : 'FORWARD'}</text>
      <Pipe d={`M${x0 + 292} ${y + 98} H${x0 + 270} V${y + 200} H${x0 + 32} V${y + 160}`} flowing={run && divert} color="#ffb3a6" dur={dur} w={3.5} />
      <Readout x={x0 + 232} y={y + 120} label="Hold tube" value={fix(hold, 2)} unit={`°C ≥ ${fix(cutIn, 1)}`} w={96} tone={divert ? 'bad' : undefined} />
      <g><title>{`Recorder ${fix(s.num('HTST_RecorderTemp'), 2)} °C · indicating ${fix(s.num('HTST_IndicatingTemp'), 2)} °C · ${fix(s.num('HTST_HoldTubeTempF'), 1)} °F`}</title><rect x={x0 + 232} y={y + 120} width={96} height={30} fill="transparent" /></g>
      <text x={x0 + 276} y={y + 162} fontSize={5.6} fill="#9aa0a6" fontFamily={MONO}>{fix(flow, 0)} L/h · div {s.num('HTST_DivertSeconds')}s</text>
      {/* forward → separator */}
      <Pipe d={`M${x0 + 306} ${y + 92} H${x0 + 352} V${y + 70}`} flowing={run && fwd} dur={dur} w={4} />
      {/* separator: bowl on a frame */}
      <g filter="url(#rl-shadow)">
        <path d={`M${x0 + 340} ${y + 70} h52 l-10 34 h-32 z`} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" />
        <rect x={x0 + 348} y={y + 104} width={36} height={46} rx={3} fill="#4f6170" />
      </g>
      <g className={'fp-stir' + (sepRun ? '' : ' v-paused')} style={{ '--v-dur': '.25s' }}>
        {Array.from({ length: 5 }, (_, i) => <path key={i} d={`M${x0 + 348 + i * 1.5} ${y + 78 + i * 5} h${36 - i * 3}`} stroke="#d6dade" strokeWidth={1.2} />)}
      </g>
      {sepRun && <g opacity=".1"><rect x={x0 + 346} y={y + 74} width={40} height={26} fill="#fff" className="v-flicker" /></g>}
      <text x={x0 + 366} y={y + 162} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(s.num('SEP_BowlSpeed'), 0)} rpm</text>
      <text x={x0 + 366} y={y + 172} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>cream {fix(s.num('SEP_CreamFat'), 1)}%</text>
      <text x={x0 + 366} y={y + 182} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>skim {fix(s.num('SEP_SkimFat'), 3)}%</text>
      <text x={x0 + 366} y={y + 60} fontSize={7} fill="#e0e3e6" textAnchor="middle" fontWeight={700} fontFamily={F}>Separator</text>
      <Pipe d={`M${x0 + 392} ${y + 80} H${x0 + 420} V${y + 96}`} flowing={run && fwd && sepRun} dur={dur} w={4} />
      {/* homogeniser: crankcase with three pistons */}
      <g filter="url(#rl-shadow)">
        <rect x={x0 + 410} y={y + 96} width={78} height={54} rx={4} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
        <rect x={x0 + 410} y={y + 140} width={78} height={14} rx={3} fill="#4f6170" />
      </g>
      {[0, 1, 2].map(k => (
        <g key={k} className={'fp-piston' + (homRun ? '' : ' v-paused')} style={{ '--v-dur': '.45s', animationDelay: `${-k * 0.15}s` }}>
          <rect x={x0 + 420 + k * 22} y={y + 76} width={14} height={22} rx={2} fill="url(#rl-steel-v)" stroke="#55595e" />
        </g>
      ))}
      {gauge(x0 + 432, y + 52, s.num('HOM_Stage1Pressure'), 250, 'Stage 1')}
      {gauge(x0 + 470, y + 52, s.num('HOM_Stage2Pressure'), 60, 'Stage 2')}
      <text x={x0 + 449} y={y + 172} fontSize={7} fill="#e0e3e6" textAnchor="middle" fontWeight={700} fontFamily={F}>Homogeniser</text>
      <text x={x0 + 449} y={y + 182} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(s.num('HOM_MotorCurrent'), 0)} A</text>
      {/* to finished product tanks */}
      <Pipe d={`M${x0 + 488} ${y + 120} H${x0 + 508} V${y + 40} H${x0 + 640} M${x0 + 542} ${y + 40} V${y + 56} M${x0 + 612} ${y + 40} V${y + 56}`} flowing={run && fwd && homRun} dur={dur} w={4} />
      {[1, 2].map(n => {
        const r = String(s.tag(`TANK${n}_Recipe`) || '');
        return <Tank key={n} id={`fp-tank${n}`} x={x0 + 520 + (n - 1) * 70} y={y + 64} w={46} h={98} level={s.num(`TANK${n}_Level`)} fill={prodFill(r)} agitate={s.powered && s.bool(`TANK${n}_AgitatorRun`)} dark={/CHOC/i.test(r)}
          label={`TANK ${n}`} sub={`${fix(s.num(`TANK${n}_Temp`), 1)} °C`} sub2={r} />;
      })}
      <Pipe d={`M${x0 + 543} ${y + 190} V${y + 206} H${x0 + 613} V${y + 190} M${x0 + 578} ${y + 206} V${y + 216}`} flowing={s.powered && s.num('Filler_CurMachSpeed') > 0} dur=".6s" w={4} />
      <Utilities s={s} x={x0 + 680} y={y + 24} />
    </g>
  );
}

function Utilities({ s, x, y }) {
  const firing = s.powered && s.bool('BLR_Firing');
  const nh3 = s.powered && s.bool('NH3_CompressorRun');
  return (
    <g>
      <text x={x} y={y} fontSize={8} fill="#e0e3e6" fontWeight={700} fontFamily={F}>Utilities</text>
      {/* boiler */}
      <g filter="url(#rl-shadow)"><rect x={x} y={y + 10} width={78} height={44} rx={20} fill="url(#fp-hot)" opacity=".9" /></g>
      <rect x={x + 8} y={y + 22} width={24} height={20} rx={4} fill="#1b1d20" />
      {firing && <ellipse cx={x + 20} cy={y + 32} rx={9} ry={7} fill="url(#fp-flame)" className="v-flicker" />}
      <rect x={x + 66} y={y - 4} width={8} height={16} fill="#5c6269" />
      <text x={x + 52} y={y + 30} fontSize={6.6} fill="#fff" textAnchor="middle" fontFamily={MONO}>{fix(s.num('BLR_SteamPressure'), 1)} bar</text>
      <text x={x + 52} y={y + 40} fontSize={5.6} fill="#ffe0d0" textAnchor="middle" fontFamily={MONO}>{fix(s.num('BLR_GasFlow'), 0)} m³/h</text>
      <text x={x + 39} y={y + 64} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>Boiler · stack {fix(s.num('BLR_StackTemp'), 0)}°</text>
      {/* NH3 compressor */}
      <g filter="url(#rl-shadow)"><rect x={x + 96} y={y + 16} width={60} height={34} rx={4} fill="#4f6170" /></g>
      <circle cx={x + 112} cy={y + 33} r={13} fill="url(#rl-steel)" stroke="#55595e" />
      <g className={'v-spin' + (nh3 ? '' : ' v-paused')} style={{ '--v-dur': '.3s' }}>{[0, 72, 144, 216, 288].map(a => <rect key={a} x={x + 111} y={y + 21} width={2} height={12} fill="#5c6269" transform={`rotate(${a} ${x + 112} ${y + 33})`} />)}</g>
      <Led x={x + 150} y={y + 22} r={2} color="green" mode={led(nh3)} title="Compressor running" />
      <text x={x + 126} y={y + 64} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>NH3 {fix(s.num('NH3_SuctionPressure'), 1)}/{fix(s.num('NH3_DischargePressure'), 1)} bar</text>
      <text x={x + 126} y={y + 73} fontSize={6} fill={s.num('NH3_LeakPpm') > 25 ? COLORS.red : '#9aa0a6'} textAnchor="middle" fontFamily={MONO}>leak {fix(s.num('NH3_LeakPpm'), 1)} ppm</text>
      {/* readouts */}
      <Readout x={x + 176} y={y + 10} label="Plant demand" value={fix(s.num('PWR_PlantDemand'), 0)} unit="kW" w={100} />
      <Readout x={x + 176} y={y + 46} label="Air header" value={fix(s.num('AIR_HeaderPressure'), 2)} unit={`bar · ${fix(s.num('AIR_DewPoint'), 0)}°`} w={100} />
      <Readout x={x} y={y + 84} label="Water mains" value={fix(s.num('WTR_MainsFlow'), 1)} unit="m³/h" w={84} />
      <Readout x={x + 92} y={y + 84} label="Energy" value={fix(s.num('PWR_EnergyTotal'), 0)} unit="kWh" w={92} />
      <Readout x={x + 192} y={y + 84} label="Cold room" value={fix(s.num('COLD_RoomTemp'), 1)} unit={`°C · ${s.num('COLD_PalletCount')} plt`} w={84} tone={s.num('COLD_RoomTemp') > 5 ? 'warn' : undefined} />
      <text x={x} y={y + 134} fontSize={6} fill="#7c848c" fontFamily={MONO}>feedwater {fix(s.num('BLR_FeedwaterLevel'), 0)}% · NH3 oil {fix(s.num('NH3_OilPressure'), 1)} bar · {fix(s.num('NH3_MotorCurrent'), 0)} A</text>
    </g>
  );
}

/* ---------- packaging line ---------- */

function Jug({ x, y, capped = true, labelled = false }) {
  return (
    <g>
      <path d={`M${x - 6} ${y} v-16 q0 -4 3 -6 v-3 h6 v3 q3 2 3 6 v16 z`} fill="url(#fp-jug)" stroke="#8d8f88" strokeWidth={0.6} />
      <path d={`M${x + 3} ${y - 21} q5 2 4 9`} stroke="#c9cbc4" strokeWidth={1.4} fill="none" />
      {labelled && <rect x={x - 6} y={y - 12} width={12} height={7} fill="#1f6fd1" opacity=".85" />}
      {capped && <rect x={x - 3} y={y - 28} width={6} height={3} rx={0.8} fill="#e53935" />}
    </g>
  );
}

function Packaging({ s, hmi, cmd }) {
  const y = 572;
  const ex = m => s.powered && s.num(`${m}_StateCurrent`) === 6;
  const speed = s.num('Filler_CurMachSpeed');
  const step = 26;
  const slide = `${Math.max(0.12, 60 / Math.max(speed, 1) * 1)}s`;
  const rejPulse = usePulse(s.num('CW_RejectCount'));
  const binFull = s.bool('CW_RejectBinFull');
  const wt = s.num('CW_ActualWeight'), t1 = s.num('CW_T1Limit'), up = s.num('CW_UpperLimit');
  const fillerRun = ex('Filler'), capRun = ex('Capper'), cwRun = s.powered && s.num('CW_Throughput') > 0;
  const bowl = clamp(s.num('Filler_BowlLevel') / 100);
  const mdLvl = clamp(s.num('MD_SignalLevel') / 100);
  const pallets = (s.num('Palletizer_ProdProcessedCount') % 1) + (s.num('CasePacker_ProdProcessedCount') % 60) / 60;
  return (
    <g>
      <rect x={16} y={y - 6} width={968} height={188} rx={6} fill="url(#fp-floor)" stroke="#33373c" />
      <text x={28} y={y + 8} fontSize={9} fill="#9aa0a6" fontWeight={700} fontFamily={F}>Filling line · {s.tag('MD_ProductProfile') || ''}</text>

      {/* rotary filler with bowl */}
      <g filter="url(#rl-shadow)"><rect x={40} y={y + 30} width={112} height={58} rx={6} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
      <ellipse cx={96} cy={y + 30} rx={44} ry={10} fill="url(#rl-steel)" stroke="#6d737a" />
      <rect x={76} y={y + 14} width={40} height={14} rx={3} fill="url(#rl-glass)" opacity=".5" />
      <rect x={78} y={y + 16 + 10 * (1 - bowl)} width={36} height={10 * bowl} fill="#fdfbf4" opacity=".9" />
      <text x={96} y={y + 110} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>bowl {fix(bowl * 100, 0)}% · {fix(s.num('Filler_ProductTemp'), 1)}°</text>
      <g transform={`translate(96 ${y + 58}) scale(1 .3)`}>
        <circle r={46} fill="#3a3f45" stroke="#6d737a" strokeWidth={3} />
        <g className={'v-spin' + (fillerRun ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(1, 20 * 60 / Math.max(speed, 1))}s` }}>
          <circle r={40} fill="url(#rl-steel)" />
          {Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return <circle key={i} cx={Math.cos(a) * 34} cy={Math.sin(a) * 34} r={5} fill="#fdfbf4" stroke="#1d1f21" strokeWidth={2} />; })}
        </g>
      </g>
      <text x={96} y={y + 100} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(s.num('Filler_FillVolume'), 1)} mL</text>

      {/* conveyor */}
      <Belt x={152} y={y + 80} w={460} h={10} running={fillerRun} speed={speed / 320} jam={s.bool('Filler_EquipmentBlocked')} />
      <clipPath id="fp-conv"><rect x={152} y={y + 46} width={460} height={36} /></clipPath>
      <g clipPath="url(#fp-conv)">
        <g className={'v-slide' + (fillerRun && capRun ? '' : ' v-paused')} style={{ '--v-dur': slide, '--v-step': `${step}px` }}>
          {Array.from({ length: 19 }, (_, i) => { const bx = 130 + i * step; return <Jug key={i} x={bx} y={y + 80} capped={bx > 220} labelled={bx > 250} />; })}
        </g>
      </g>
      {/* capper */}
      <g filter="url(#rl-shadow)">
        <rect x={196} y={y + 14} width={12} height={56} fill="url(#rl-steel-v)" />
        <rect x={206} y={y + 18} width={40} height={24} rx={4} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      </g>
      <g className={'fp-stir' + (capRun ? '' : ' v-paused')} style={{ '--v-dur': '.25s' }}><rect x={220} y={y + 42} width={12} height={10} rx={2} fill="url(#rl-steel-v)" /><rect x={223} y={y + 42} width={2.4} height={10} fill="#444" /></g>
      <path d={`M240 ${y + 18} q10 -12 22 -10`} stroke="#e53935" strokeWidth={4} fill="none" opacity=".75" />
      {/* checkweigher with reject pusher and bin */}
      <rect x={292} y={y + 90} width={80} height={12} rx={3} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      <rect x={300} y={y + 16} width={62} height={30} rx={3} fill="#22262b" stroke="#4a5058" />
      <rect x={304} y={y + 20} width={54} height={14} rx={2} fill="#0d1a10" />
      <text x={331} y={y + 31} fontSize={9} fill={wt < t1 || wt > up ? COLORS.red : COLORS.green} textAnchor="middle" fontFamily={MONO} fontWeight={600}>{s.powered ? fix(wt, 1) : ''}</text>
      <text x={331} y={y + 42} fontSize={5.4} fill="#9aa0a6" textAnchor="middle" fontFamily={F}>g · {fix(t1, 0)}–{fix(up, 0)}</text>
      <g transform={`translate(${rejPulse ? 0 : -10} 0)`} style={{ transition: 'transform .12s' }}>
        <rect x={372} y={y + 64} width={16} height={8} rx={2} fill={rejPulse ? COLORS.orange : '#6b7178'} />
      </g>
      <Btn onPress={() => binFull && hmi.write('CW_RejectBinFull', false, 'Reject bin emptied')} label={binFull ? 'Checkweigher reject bin FULL: click to empty it' : 'Checkweigher reject bin'}>
        <rect x={364} y={y + 104} width={34} height={22} rx={2} fill={binFull ? '#3d1a18' : '#24272b'} stroke={binFull ? COLORS.red : '#4a5058'} className={binFull ? 'v-blink' : undefined} />
        <text x={381} y={y + 118} fontSize={5.6} fill={binFull ? '#ffb3b1' : '#9aa0a6'} textAnchor="middle" fontWeight={700} fontFamily={F}>{binFull ? 'FULL ✎' : 'REJECT'}</text>
      </Btn>
      {/* metal detector */}
      <rect x={420} y={y + 30} width={46} height={60} rx={4} fill="none" stroke="#b9bec3" strokeWidth={6} filter="url(#rl-soft)" />
      <rect x={472} y={y + 30} width={6} height={50} rx={2} fill="#111" />
      <rect x={473} y={y + 30 + 50 * (1 - mdLvl)} width={4} height={50 * mdLvl} rx={1} fill={mdLvl > 0.5 ? COLORS.red : COLORS.green} />
      <Led x={443} y={y + 22} r={2.2} color={s.bool('MD_Fault') ? 'red' : 'green'} mode={s.bool('MD_Fault') ? 'blink' : led(s.powered && s.bool('MD_BeltRunning'))} title="Metal detector" />
      <text x={443} y={y + 104} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>MD test {s.tag('MD_LastTestResult') || '—'}{s.bool('MD_TestDue') ? ' DUE' : ''}</text>
      {/* case packer */}
      <g filter="url(#rl-shadow)"><rect x={520} y={y + 16} width={92} height={74} rx={5} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" /></g>
      <rect x={528} y={y + 24} width={76} height={40} rx={3} fill="url(#rl-glass)" opacity=".3" />
      <g className={'v-slide' + (ex('CasePacker') ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.6, 60 / Math.max(s.num('CasePacker_CurMachSpeed'), 1))}s`, '--v-step': '0px' }}>
        <rect x={546} y={y + 66} width={40} height={20} fill="url(#fp-case)" stroke="#6e5424" />
      </g>
      <Belt x={612} y={y + 80} w={110} h={10} running={ex('CasePacker')} speed={0.3} />
      <clipPath id="fp-cases"><rect x={612} y={y + 50} width={110} height={32} /></clipPath>
      <g clipPath="url(#fp-cases)">
        <g className={'v-slide' + (ex('CasePacker') ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.6, 60 / Math.max(s.num('CasePacker_CurMachSpeed'), 1))}s`, '--v-step': '36px' }}>
          {Array.from({ length: 5 }, (_, i) => <g key={i}><rect x={584 + i * 36} y={y + 62} width={28} height={18} fill="url(#fp-case)" stroke="#6e5424" /><rect x={584 + i * 36} y={y + 62} width={28} height={3} fill="#e0bf8a" /></g>)}
        </g>
      </g>
      {/* palletizer: column, layer head, growing stack */}
      <g filter="url(#rl-shadow)">
        <rect x={728} y={y + 6} width={10} height={98} fill="url(#rl-steel-v)" />
        <rect x={728} y={y + 6} width={90} height={8} rx={2} fill="url(#rl-steel)" />
      </g>
      <g className={'v-slide' + (ex('Palletizer') ? '' : ' v-paused')} style={{ '--v-dur': '2.4s', '--v-step': '40px' }}>
        <rect x={740} y={y + 14} width={18} height={14} rx={2} fill="#4f6170" />
      </g>
      <rect x={748} y={y + 98} width={64} height={8} fill="#8a6a3e" />
      {Array.from({ length: Math.max(1, Math.ceil(pallets * 6)) }, (_, i) => <rect key={i} x={750} y={y + 86 - i * 12} width={60} height={11} fill="url(#fp-case)" stroke="#6e5424" strokeWidth={0.6} />)}
      {/* cold store */}
      <g filter="url(#rl-shadow)"><rect x={836} y={y + 6} width={138} height={100} rx={4} fill="#e9edf0" /></g>
      {Array.from({ length: 6 }, (_, i) => <rect key={i} x={836} y={y + 6 + i * 16.6} width={138} height={0.8} fill="#a7adb3" />)}
      <rect x={846} y={y + 26} width={46} height={80} rx={2} fill={s.bool('COLD_DoorOpen') ? '#1a1f24' : '#cfd5da'} stroke="#8d9399" />
      {s.bool('COLD_DoorOpen') && <rect x={846} y={y + 26} width={46} height={80} fill={COLORS.amber} opacity=".2" className="v-blink" />}
      <text x={930} y={y + 30} fontSize={7} fill="#2a2e33" textAnchor="middle" fontWeight={700} fontFamily={F}>Cold store</text>
      <text x={930} y={y + 46} fontSize={10} fill="#1b3c5c" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{fix(s.num('COLD_RoomTemp'), 1)}°C</text>
      <text x={930} y={y + 60} fontSize={6.4} fill="#3d4349" textAnchor="middle" fontFamily={MONO}>{fix(s.num('COLD_Humidity'), 0)} %RH</text>
      <text x={930} y={y + 72} fontSize={6.4} fill="#3d4349" textAnchor="middle" fontFamily={MONO}>{s.num('COLD_PalletCount')} pallets</text>

      {/* PackML faceplates */}
      {MACHINES.map((m, i) => <Faceplate key={m} s={s} hmi={hmi} cmd={cmd} m={m} x={28 + i * 200} y={y + 132} />)}
      <text x={830} y={y + 144} fontSize={6.2} fill="#9aa0a6" fontFamily={MONO}>CW {fix(s.num('CW_Throughput'), 0)}/min · mean {fix(s.num('CW_MeanWeight'), 1)} g</text>
      <text x={830} y={y + 154} fontSize={6.2} fill="#9aa0a6" fontFamily={MONO}>σ {fix(s.num('CW_StdDev'), 2)} · give-away {fix(s.num('CW_Giveaway'), 2)} g</text>
      <text x={830} y={y + 164} fontSize={6.2} fill="#9aa0a6" fontFamily={MONO}>reject {s.num('CW_RejectCount')} · MD {s.num('MD_RejectCount')}</text>
    </g>
  );
}

function Faceplate({ s, hmi, cmd, m, x, y }) {
  const st = s.num(`${m}_StateCurrent`);
  const text = String(s.tag(`${m}_StateCurrentText`) || PACKML[st] || st);
  const c = stateColor(st);
  const held = st === 11 || st === 10;
  const w = 192;
  const key = (kx, label, code, enabled, color) => (
    <Btn key={label} onPress={() => cmd(m, code, label)} label={`${m} ${label} (CommandRequest ${code})`}>
      <rect x={kx} y={y + 22} width={34} height={16} rx={3} fill="url(#rl-steel)" stroke="#6d737a" />
      <rect x={kx + 2} y={y + 24} width={30} height={12} rx={2} fill={enabled ? color : '#2a2d31'} opacity={enabled ? 0.95 : 1} />
      <text x={kx + 17} y={y + 33} fontSize={6} fill={enabled ? '#111' : '#8d949b'} textAnchor="middle" fontWeight={700} fontFamily={F}>{label}</text>
    </Btn>
  );
  const unit = m === 'CasePacker' ? 'cpm' : m === 'Palletizer' ? 'ppm' : 'bpm';
  return (
    <g>
      <rect x={x} y={y} width={w} height={44} rx={4} fill="#121518" stroke={c} strokeOpacity=".6" />
      <circle cx={x + 9} cy={y + 9} r={4} fill={s.powered ? c : '#333'} className={s.powered && [8, 10, 12, 15, 3, 7].includes(st) ? 'v-blink' : undefined} />
      <text x={x + 17} y={y + 12} fontSize={7.4} fill="#e8eaed" fontWeight={700} fontFamily={F}>{m.replace('CasePacker', 'Case packer')}</text>
      <text x={x + 82} y={y + 12} fontSize={7} fill={c} fontWeight={700} fontFamily={F}>{text.toUpperCase()}</text>
      <Btn onPress={() => hmi.setpoint(`${m}_MachSpeed`)} label={`Set ${m} speed`}>
        <rect x={x + 130} y={y + 3} width={58} height={13} rx={2} fill="#1b252b" />
        <text x={x + 185} y={y + 12.5} fontSize={6.4} fill="#80d8ff" textAnchor="end" fontFamily={MONO}>{fix(s.num(`${m}_CurMachSpeed`), m === 'Palletizer' ? 2 : 0)}/{fix(s.num(`${m}_MachSpeed`), m === 'Palletizer' ? 1 : 0)}✎</text>
      </Btn>
      {key(x + 4, st === 9 ? 'CLEAR' : 'RESET', st === 9 ? 9 : 1, [2, 9, 17].includes(st), COLORS.blue)}
      {key(x + 42, 'START', 2, st === 4, COLORS.green)}
      {key(x + 80, 'STOP', 3, ![2, 7, 8, 9].includes(st), COLORS.red)}
      {key(x + 118, held ? 'UNHOLD' : 'HOLD', held ? 5 : 4, held || st === 6, COLORS.amber)}
      <text x={x + 156} y={y + 28} fontSize={5.4} fill="#9aa0a6" fontFamily={MONO}>{unit}</text>
      <text x={x + 156} y={y + 36} fontSize={5.4} fill="#9aa0a6" fontFamily={MONO}>{s.num(`${m}_ProdProcessedCount`)}</text>
      {s.tag(`${m}_StopReasonMessage`) && <text x={x + 4} y={y + 52} fontSize={5.8} fill="#ff8a80" fontFamily={F}>{String(s.tag(`${m}_StopReasonMessage`)).slice(0, 44)}</text>}
    </g>
  );
}
