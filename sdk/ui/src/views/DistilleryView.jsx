/*
 * DistilleryView.jsx — the modbus-distillery simulator: a bourbon distillery run by a Productivity-style
 * PLC. Mill and mash cooker with its agitator, six fermenters, the beer well and copper beer column, the
 * doubler with its worm tub and spirit safe, the spirit receiver and barrel filling, the bottling line,
 * the PLC cabinet and a touch HMI. Original line art; every level, flow and light comes from live tags.
 *
 * Interactive (through useHmi only):
 *   HMI setpoint lines      tap to write SP_* holding registers (range-checked by the sim)
 *   HMI area buttons        toggle the CMD_* coils (cook auto, beer still, doubler auto, filling, bottling)
 *   ACK / SHIFT RESET       pulse CMD_AlarmAck / CMD_ShiftReset; RESET also acknowledges and clears alarms
 *   PRODUCTION / STANDBY    hold the plant in that device state
 *   E-STOP                  raises / clears PLANT_ESTOP
 *   equipment               tapping the cooker, beer column or spirit safe opens its main setpoint
 */
import React from 'react';
import { ViewStyles, RealDefs, Duct, DinRail, Wires, PatchCable, Led, LedRow, StackLight, Rj45, Screw, Vents, Belt, Readout, Display, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { Btn } from './panel.jsx';

const W = 1000, H = 660;
const MONO = '"Roboto Mono", ui-monospace, monospace';
const SANS = 'Roboto, sans-serif';
const LIQ = { mash: '#d2b27a', beer: '#c99a4a', wort: '#b8873e', lowwines: '#e8d9a8', spirit: '#f1e9cf', heads: '#f3c77a', tails: '#c9b98a', water: '#6fb4d8' };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : 0));

function DsStyles() {
  return (
    <style>{`
      .ds-rise { animation: ds-rise var(--v-dur, 2s) linear infinite; }
      .ds-stir { animation: ds-stir var(--v-dur, 1s) ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
      .ds-drip { animation: ds-drip var(--v-dur, .8s) linear infinite; }
      @keyframes ds-rise { 0% { transform: translateY(0); opacity: 0 } 15% { opacity: .9 } 100% { transform: translateY(var(--ds-h, -40px)); opacity: 0 } }
      @keyframes ds-stir { 0%, 100% { transform: scaleX(1) } 50% { transform: scaleX(-1) } }
      @keyframes ds-drip { 0% { transform: translateY(0); opacity: 1 } 100% { transform: translateY(var(--ds-h, 12px)); opacity: .2 } }
      .ds-hit:hover > .ds-hl { opacity: .18 }
      .v-btn:focus { outline: none } .v-btn:active { transform: translateY(1px) } .v-hmi-line:hover rect { fill: #24323a }
      @media (prefers-reduced-motion: reduce) { .ds-rise, .ds-stir, .ds-drip { animation: none } }
    `}</style>
  );
}

/* a process pipe: a shaded tube, and a moving dashed stream on top when it flows */
function Pipe({ d, flow, color = '#e8d9a8', w = 5, copper = false, dur = '1.2s' }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke="#000" strokeOpacity=".45" strokeWidth={w + 2} />
      <path d={d} stroke={copper ? '#9a5a2c' : '#7f868d'} strokeWidth={w} />
      <path d={d} stroke={copper ? '#f2b27c' : '#d3d7db'} strokeOpacity=".55" strokeWidth={w * 0.28} transform="translate(-0.6 -0.8)" />
      {flow && <path d={d} stroke={color} strokeWidth={w * 0.5} strokeDasharray="6 14" className="v-belt" style={{ '--v-dur': dur }} opacity=".95" />}
    </g>
  );
}

/* a stainless (or copper) vertical vessel with a sight window showing the level */
function Vessel({ id, x, y, w, h, level, liquid, copper = false, foam = false, bubbles = 0, run, jacket, label, sub }) {
  const rx = Math.min(w / 2, 12);
  const lv = clamp(level);
  const wx = x + w * 0.3, ww = w * 0.4, wy = y + 14, wh = h - 28;
  const top = wy + wh * (1 - lv);
  const n = Math.round(clamp(bubbles, 0, 8));
  return (
    <g>
      <g filter="url(#rl-shadow)">
        <rect x={x} y={y} width={w} height={h} rx={rx} fill={copper ? 'url(#ds-copper)' : 'url(#ds-ss)'} filter={copper ? undefined : 'url(#rl-brushed)'} />
      </g>
      {jacket && Array.from({ length: 3 }, (_, i) => (
        <rect key={i} x={x - 1.5} y={y + h * (0.32 + i * 0.18)} width={w + 3} height={h * 0.1} rx={2} fill={jacket === 'on' ? '#3f7fa8' : '#8d949b'} opacity={jacket === 'on' ? 0.85 : 0.6} stroke="#000" strokeOpacity=".25" />
      ))}
      <clipPath id={`ds-c-${id}`}><rect x={wx} y={wy} width={ww} height={wh} rx={3} /></clipPath>
      <rect x={wx - 1.5} y={wy - 1.5} width={ww + 3} height={wh + 3} rx={4} fill="#2b2f33" />
      <g clipPath={`url(#ds-c-${id})`}>
        <rect x={wx} y={wy} width={ww} height={wh} fill="#1b2328" />
        <rect x={wx} y={top} width={ww} height={wh} fill={liquid} />
        <rect x={wx} y={top} width={ww} height={wh} fill="url(#ds-depth)" />
        {foam && lv > 0.02 && <rect x={wx} y={top - 4} width={ww} height={6} fill="#f5ead2" opacity=".9" />}
        {lv > 0.04 && Array.from({ length: n }, (_, i) => (
          <circle key={i} cx={wx + 3 + ((i * 7) % Math.max(4, ww - 6))} cy={y + h - 18 - (i % 3) * 6} r={1.4 + (i % 2) * 0.6} fill="#fff" opacity=".75"
            className={'ds-rise' + (run ? '' : ' v-paused')} style={{ '--v-dur': `${1.2 + (i % 4) * 0.35}s`, '--ds-h': `${-(y + h - 18 - top)}px`, animationDelay: `${i * 0.23}s` }} />
        ))}
        <rect x={wx + 1} y={wy} width={ww * 0.25} height={wh} fill="#fff" opacity=".18" />
      </g>
      <rect x={x} y={y} width={w} height={h} rx={rx} fill="url(#ds-cyl)" pointerEvents="none" />
      {[y + 8, y + h - 8].map(yy => <rect key={yy} x={x + 2} y={yy - 1} width={w - 4} height={2} fill="#000" opacity=".18" />)}
      {label && <text x={x + w / 2} y={y - 5} fontSize={8} fill="#cfd5da" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{label}</text>}
      {sub && <text x={x + w / 2} y={y + h + 10} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>{sub}</text>}
    </g>
  );
}

/* a centrifugal pump: housing, motor and an impeller that turns while it runs */
function Pump({ x, y, run, fault }) {
  return (
    <g filter="url(#rl-soft)">
      <rect x={x - 22} y={y - 6} width={20} height={12} rx={3} fill={fault ? '#8e2a22' : '#2f5f8a'} />
      <Vents x={x - 20} y={y - 4} w={16} n={4} gap={2.4} color="#16324a" />
      <circle cx={x} cy={y} r={8} fill="url(#rl-steel)" stroke="#555" />
      <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': '.6s' }}>
        <path d={`M${x} ${y - 5} L${x + 1.5} ${y} L${x} ${y + 5} L${x - 1.5} ${y} Z M${x - 5} ${y} L${x} ${y + 1.5} L${x + 5} ${y} L${x} ${y - 1.5} Z`} fill="#4b5157" />
      </g>
      <rect x={x - 10} y={y + 8} width={20} height={3} fill="#555" />
    </g>
  );
}

export default function DistilleryView({ s, hmi, state }) {
  const settings = state.settings || {};
  const id = s.device.identity || {};
  const estop = s.active.some(a => a.id === 'PLANT_ESTOP');
  const plantRun = s.powered && s.running && s.bool('PL_Running') && !estop;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${id.model || 'PLC'} distillery process, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <DsStyles />
      <defs>
        <linearGradient id="ds-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2a2d31" /><stop offset="1" stopColor="#1a1c1f" /></linearGradient>
        <linearGradient id="ds-ss" x1="0" x2="1"><stop offset="0" stopColor="#7c838a" /><stop offset=".18" stopColor="#d9dde1" /><stop offset=".42" stopColor="#aab0b6" /><stop offset=".75" stopColor="#8a9198" /><stop offset="1" stopColor="#5d646b" /></linearGradient>
        <linearGradient id="ds-copper" x1="0" x2="1"><stop offset="0" stopColor="#6e3517" /><stop offset=".2" stopColor="#e39a5e" /><stop offset=".38" stopColor="#f6c08f" /><stop offset=".6" stopColor="#b86a35" /><stop offset="1" stopColor="#5a2a12" /></linearGradient>
        <linearGradient id="ds-brass" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f3d98a" /><stop offset=".5" stopColor="#c9a03e" /><stop offset="1" stopColor="#8a6a1e" /></linearGradient>
        <linearGradient id="ds-cyl" x1="0" x2="1"><stop offset="0" stopColor="#000" stopOpacity=".25" /><stop offset=".2" stopColor="#fff" stopOpacity=".12" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".3" /></linearGradient>
        <linearGradient id="ds-depth" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".15" /><stop offset="1" stopColor="#000" stopOpacity=".45" /></linearGradient>
        <linearGradient id="ds-oak" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8a5a32" /><stop offset=".45" stopColor="#c08454" /><stop offset="1" stopColor="#5e3a1c" /></linearGradient>
        <linearGradient id="ds-amber" x1="0" x2="1"><stop offset="0" stopColor="#5a2c08" /><stop offset=".35" stopColor="#c26a1c" /><stop offset=".5" stopColor="#f0a24c" /><stop offset="1" stopColor="#4a2206" /></linearGradient>
        <linearGradient id="ds-cab" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#d4d8dc" /><stop offset=".6" stopColor="#b9bec3" /><stop offset="1" stopColor="#a7acb1" /></linearGradient>
        <linearGradient id="ds-mod" x1="0" x2="1"><stop offset="0" stopColor="#4a4e53" /><stop offset=".1" stopColor="#3a3d41" /><stop offset=".9" stopColor="#2c2f32" /><stop offset="1" stopColor="#1e2022" /></linearGradient>
        <linearGradient id="ds-steam" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity=".5" /></linearGradient>
      </defs>

      {/* plant floor */}
      <rect x={8} y={8} width={696} height={644} rx={6} fill="url(#ds-floor)" stroke="#33373c" />
      <rect x={8} y={8} width={696} height={644} rx={6} fill="url(#rl-vignette)" />
      <text x={20} y={24} fontSize={10} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>{s.device.description || 'Distillery'}</text>
      <text x={692} y={24} fontSize={9} fill="#9aa0a6" textAnchor="end" fontFamily={SANS}>{s.tag('SP_ProductCode') || ''} · {s.tag('PL_StateText') || s.state}</text>

      <CookHouse s={s} hmi={hmi} plantRun={plantRun} />
      <Fermenters s={s} settings={settings} plantRun={plantRun} />
      <StillHouse s={s} hmi={hmi} settings={settings} plantRun={plantRun} />
      <Warehouse s={s} plantRun={plantRun} settings={settings} />
      <Bottling s={s} plantRun={plantRun} />

      {!s.powered && <rect x={8} y={8} width={696} height={644} rx={6} fill="#000" opacity={0.45} />}

      <Cabinet s={s} />
      <Hmi s={s} hmi={hmi} estop={estop} />
    </svg>
  );
}

/* hammer mill and mash cooker */
function CookHouse({ s, hmi, plantRun }) {
  const millRun = plantRun && s.bool('MILL_Running');
  const cookRun = plantRun && s.bool('COOK_Running');
  const agit = plantRun && s.bool('COOK_AgitatorRun');
  const trip = s.active.some(a => a.id === 'COOK_AGITATOR_TRIP');
  const choke = s.active.some(a => a.id === 'MILL_CHOKE');
  const hopper = clamp(s.num('MILL_HopperKg') / 20000);
  const vol = s.num('COOK_Volume');
  const lvl = clamp(vol / 45000);
  const steam = plantRun && s.num('COOK_SteamFlow') > 0;
  const x = 98, y = 72, w = 82, h = 176;
  return (
    <g>
      {/* meal hopper and hammer mill */}
      <text x={52} y={46} fontSize={8} fill="#cfd5da" textAnchor="middle" fontWeight={700} fontFamily={SANS}>MILL</text>
      <g filter="url(#rl-shadow)">
        <path d="M24 52 h56 l-16 52 h-24 z" fill="url(#ds-ss)" filter="url(#rl-brushed)" />
      </g>
      <clipPath id="ds-c-hop"><path d="M28 56 h48 l-14 45 h-20 z" /></clipPath>
      <g clipPath="url(#ds-c-hop)">
        <rect x={20} y={56} width={64} height={48} fill="#1b2328" />
        <rect x={20} y={56 + 45 * (1 - hopper)} width={64} height={48} fill="#e3c57e" />
        {Array.from({ length: 12 }, (_, i) => <circle key={i} cx={30 + (i * 13) % 46} cy={60 + 45 * (1 - hopper) + (i % 3) * 5} r={1.2} fill="#a98a44" />)}
      </g>
      <path d="M24 52 h56 l-16 52 h-24 z" fill="url(#ds-cyl)" />
      <g filter="url(#rl-soft)">
        <rect x={34} y={106} width={36} height={30} rx={4} fill={choke ? '#7a2a22' : '#3d5a80'} filter="url(#rl-plastic)" />
        <circle cx={52} cy={121} r={11} fill="#22262b" stroke="#6d737a" />
        <g className={'v-spin' + (millRun && !choke ? '' : ' v-paused')} style={{ '--v-dur': '.25s' }}>
          {[0, 60, 120].map(a => <rect key={a} x={50.5} y={111} width={3} height={20} rx={1} fill="#b9bec3" transform={`rotate(${a} 52 121)`} />)}
        </g>
      </g>
      <text x={52} y={148} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>{fix(s.num('MILL_Rate'), 0)} kg/h · {fix(s.num('MILL_MotorAmps'), 0)} A</text>
      <text x={52} y={157} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>hopper {fix(s.num('MILL_HopperKg') / 1000, 1)} t</text>
      <Pipe d={`M70 121 C 84 121, 86 96, ${x + 14} 66`} flow={millRun} color="#e3c57e" w={4} />

      {/* cooker: stainless vessel, steam jacket, top-mounted agitator */}
      <Btn onPress={() => hmi.setpoint('SP_CookGrainKg')} label="Mash cooker: set grain per cook">
        <g className="ds-hit">
          <Vessel id="cook" x={x} y={y} w={w} h={h} level={lvl} liquid={LIQ.mash} bubbles={steam ? 5 : 0} run={cookRun} jacket={steam ? 'on' : 'off'} />
          <rect className="ds-hl" x={x} y={y} width={w} height={h} rx={12} fill="#fff" opacity={0} />
        </g>
      </Btn>
      <text x={x + w / 2} y={y - 36} fontSize={8} fill="#cfd5da" textAnchor="middle" fontWeight={700} fontFamily={SANS}>MASH COOKER</text>
      {/* agitator motor, gearbox, shaft and paddles seen through the window */}
      <g filter="url(#rl-soft)">
        <rect x={x + w / 2 - 12} y={y - 30} width={24} height={20} rx={3} fill={trip ? '#8e2a22' : '#2f5f8a'} filter="url(#rl-plastic)" />
        <Vents x={x + w / 2 - 9} y={y - 26} w={18} n={5} gap={3} color="#16324a" />
        <rect x={x + w / 2 - 8} y={y - 10} width={16} height={10} rx={2} fill="url(#rl-steel)" />
      </g>
      <clipPath id="ds-c-agit"><rect x={x + w * 0.3} y={y + 14} width={w * 0.4} height={h - 28} rx={3} /></clipPath>
      <g clipPath="url(#ds-c-agit)">
        <rect x={x + w / 2 - 1.5} y={y} width={3} height={h - 24} fill="#c4c9ce" />
        {[0.55, 0.82].map(f => (
          <g key={f} className={'ds-stir' + (agit && !trip ? '' : ' v-paused')} style={{ '--v-dur': '.9s' }}>
            <rect x={x + w / 2 - 14} y={y + h * f} width={28} height={4} rx={1.5} fill="#d8dce0" stroke="#666" strokeWidth={0.5} />
          </g>
        ))}
      </g>
      {/* steam wisps off the vent */}
      {steam && Array.from({ length: 3 }, (_, i) => (
        <ellipse key={i} cx={x + w - 10 + i * 3} cy={y - 4} rx={4} ry={6} fill="url(#ds-steam)" className="ds-rise" style={{ '--v-dur': `${1.8 + i * 0.4}s`, '--ds-h': '-26px', animationDelay: `${i * 0.5}s` }} />
      ))}
      <Display x={x + 4} y={y + h + 6} w={w - 8} h={13} text={`${s.tag('COOK_StateText') || ''} ${s.tag('COOK_BatchText') || ''}`} chars={11} color="#7cf29a" bg="#071a0d" fontSize={8} />
      <text x={x + w / 2} y={y + h + 30} fontSize={7} fill="#cfd5da" textAnchor="middle" fontFamily={MONO}>{fix(s.num('COOK_MashTemp'), 1)} °C / {fix(s.num('COOK_TempSP'), 0)}</text>
      <text x={x + w / 2} y={y + h + 40} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>{fix(vol / 1000, 1)} kL · agit {fix(s.num('COOK_AgitatorAmps'), 0)} A · pH {fix(s.num('COOK_pH'), 1)}</text>
      {trip && <text x={x + w / 2} y={y - 46} fontSize={7} fill={COLORS.red} textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>AGITATOR TRIP</text>}
    </g>
  );
}

const FV_STATE = ['Empty', 'Filling', 'Pitched', 'Fermenting', 'Complete', 'Dropping', 'CIP'];

function Fermenters({ s, settings, plantRun }) {
  const cap = settings.fermenterCapacityL || 60000;
  const dest = s.num('COOK_DestFV');
  const transfer = plantRun && s.num('COOK_State') === 8;
  const coolFail = s.active.some(a => a.id === 'FV_COOLING_FAIL');
  const x0 = 206, gap = 52, y = 84, h = 150, w = 42;
  return (
    <g>
      <text x={x0 + gap * 3 - 5} y={46} fontSize={8} fill="#cfd5da" textAnchor="middle" fontWeight={700} fontFamily={SANS}>FERMENTERS · lead FV{s.num('FV_Lead')} · {s.num('FV_ActiveCount')} active · {s.num('FV_ReadyCount')} ready</text>
      {/* transfer header above the vessels */}
      <Pipe d={`M180 64 H ${x0 + gap * 5 + w - 7}`} flow={transfer} color={LIQ.mash} w={4} />
      {Array.from({ length: 6 }, (_, i) => {
        const n = i + 1, x = x0 + i * gap;
        const st = s.num(`FV${n}_State`);
        const vol = s.num(`FV${n}_Volume`);
        const co2 = s.num(`FV${n}_CO2`);
        const cool = s.bool(`FV${n}_CoolingOn`);
        const fermenting = st === 2 || st === 3;
        const liquid = st <= 2 ? LIQ.mash : st === 3 ? LIQ.wort : LIQ.beer;
        const temp = s.num(`FV${n}_Temp`);
        const hot = temp > s.num('SP_FVCoolTemp') + 1.5;
        return (
          <g key={n}>
            <Pipe d={`M${x + w - 7} 64 V ${y + 4}`} flow={transfer && dest === n} color={LIQ.mash} w={3.5} />
            <Vessel id={`fv${n}`} x={x} y={y} w={w} h={h} level={vol / cap} liquid={liquid} foam={st === 3 && co2 > 5} bubbles={co2 / 18} run={plantRun && fermenting}
              jacket={cool ? (coolFail ? 'off' : 'on') : 'off'} label={`FV${n}`} />
            {/* CO2 vent */}
            {plantRun && co2 > 2 && <circle cx={x + w / 2} cy={y - 14} r={3} fill="#fff" opacity=".35" className="ds-rise" style={{ '--v-dur': `${Math.max(0.6, 3 - co2 / 60)}s`, '--ds-h': '-14px' }} />}
            <rect x={x + 6} y={y + h} width={4} height={10} fill="url(#rl-steel-v)" />
            <rect x={x + w - 10} y={y + h} width={4} height={10} fill="url(#rl-steel-v)" />
            <rect x={x + 1} y={y + h + 14} width={w - 2} height={44} rx={2} fill="#0f1113" stroke="#3a3f45" />
            <text x={x + w / 2} y={y + h + 23} fontSize={6} fill={st === 6 ? COLORS.blue : st === 4 ? COLORS.green : '#cfd5da'} textAnchor="middle" fontFamily={SANS}>{String(s.tag(`FV${n}_StateText`) || FV_STATE[st] || '').slice(0, 10)}</text>
            <text x={x + w / 2} y={y + h + 33} fontSize={7} fill={hot ? COLORS.amber : '#e8e8e8'} textAnchor="middle" fontFamily={MONO}>{fix(temp, 1)}°</text>
            <text x={x + w / 2} y={y + h + 42} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(s.num(`FV${n}_ABV`), 1)}% {fix(s.num(`FV${n}_Hours`), 0)}h</text>
            <text x={x + w / 2} y={y + h + 51} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(vol / 1000, 1)} kL</text>
          </g>
        );
      })}
    </g>
  );
}

/* beer well → beer column → low wines → doubler → worm tub → spirit safe → receiver */
function StillHouse({ s, hmi, settings, plantRun }) {
  const bsRun = plantRun && s.bool('BS_Running');
  const bsTrip = s.active.some(a => a.id === 'BS_FEED_PUMP_TRIP') || s.num('BS_State') === 3;
  const cut = s.num('DBL_Cut');
  const dblRun = plantRun && cut >= 2 && cut <= 5;
  const onCut = plantRun && cut >= 3 && cut <= 5;
  const hearts = onCut && cut === 4;
  const cutColor = cut === 3 ? COLORS.amber : cut === 4 ? COLORS.green : cut === 5 ? COLORS.blue : '#6b7178';
  const bw = clamp(s.num('BW_Level') / 100);
  const lw = clamp(s.num('LW_Volume') / 6000);
  const pot = clamp(s.num('DBL_PotVolume') / ((settings.doublerChargeL || 4000) + (settings.doublerWaterL || 1500)));
  const sr = clamp(s.num('SR_Volume') / 2000);
  const feed = s.num('BS_FeedRate');
  const feedDur = `${Math.max(0.3, 2.4 - feed / 60)}s`;
  const colX = 600, colY = 60, colW = 40, colH = 244;
  return (
    <g>
      {/* beer well */}
      <Vessel id="bw" x={530} y={92} w={46} h={142} level={bw} liquid={LIQ.beer} label="BEER WELL" run={bsRun} />
      <text x={553} y={310} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(s.num('BW_Volume') / 1000, 1)} kL · {fix(s.num('BW_ABV'), 1)}%</text>
      {/* drops from fermenters to the beer well */}
      <Pipe d="M 227 298 H 518 V 226 H 530" flow={plantRun && [1, 2, 3, 4, 5, 6].some(n => s.num(`FV${n}_State`) === 5)} color={LIQ.beer} w={4} />
      {/* feed pump into the column */}
      <Pipe d="M 553 234 V 290 H 572" flow={bsRun && feed > 0} color={LIQ.beer} w={4} dur={feedDur} />
      <Pipe d={`M 580 282 V 92 H ${colX}`} flow={bsRun && feed > 0} color={LIQ.beer} w={4} dur={feedDur} />
      <Pump x={580} y={290} run={bsRun && feed > 0} fault={bsTrip} />

      {/* the beer column: copper with portholes on the trays */}
      <Btn onPress={() => hmi.setpoint('SP_BeerFeedLpm')} label="Beer column: set beer feed">
        <g className="ds-hit">
          <g filter="url(#rl-shadow)">
            <rect x={colX} y={colY} width={colW} height={colH} rx={8} fill="url(#ds-copper)" />
          </g>
          {Array.from({ length: 8 }, (_, i) => <rect key={i} x={colX - 2} y={colY + 20 + i * 28} width={colW + 4} height={3} rx={1.5} fill="#7a3e1a" opacity=".85" />)}
          {Array.from({ length: 5 }, (_, i) => {
            const cy = colY + 40 + i * 44;
            return (
              <g key={i}>
                <circle cx={colX + colW / 2} cy={cy} r={8} fill="url(#ds-brass)" stroke="#5a3a10" />
                <circle cx={colX + colW / 2} cy={cy} r={5.5} fill={bsRun ? '#d9b46a' : '#3a2f22'} />
                {bsRun && <circle cx={colX + colW / 2 - 1} cy={cy + 2} r={1.3} fill="#fff" className="ds-rise" style={{ '--v-dur': `${0.6 + i * 0.1}s`, '--ds-h': '-5px' }} />}
                <circle cx={colX + colW / 2 - 2} cy={cy - 2} r={1.8} fill="#fff" opacity=".5" />
              </g>
            );
          })}
          <rect className="ds-hl" x={colX} y={colY} width={colW} height={colH} rx={8} fill="#fff" opacity={0} />
        </g>
      </Btn>
      <text x={colX + colW / 2} y={colY + colH + 12} fontSize={8} fill="#cfd5da" textAnchor="middle" fontWeight={700} fontFamily={SANS}>BEER STILL</text>
      <text x={colX + colW / 2} y={colY + colH + 22} fontSize={6.5} fill={bsTrip ? COLORS.red : '#9aa0a6'} textAnchor="middle" fontFamily={SANS}>{s.tag('BS_StateText') || ''}</text>
      {/* steam into the base */}
      <Pipe d={`M 690 300 H ${colX + colW}`} flow={bsRun && s.num('BS_SteamFlow') > 0} color="#ffffff" w={4} dur=".6s" />
      <text x={698} y={292} fontSize={6} fill="#9aa0a6" textAnchor="end" fontFamily={MONO}>steam {fix(s.num('BS_SteamFlow'), 0)} kg/h</text>
      <Readout x={646} y={130} label="Top" value={fix(s.num('BS_TopTemp'), 1)} unit="°C" w={52} />
      <Readout x={646} y={164} label="Base" value={fix(s.num('BS_BaseTemp'), 1)} unit="°C" w={52} />
      <Readout x={646} y={198} label="ΔP" value={fix(s.num('BS_ColumnDP'), 1)} unit="kPa" w={52} tone={s.num('BS_ColumnDP') > 25 ? 'warn' : undefined} />
      <Readout x={646} y={232} label="Feed" value={fix(feed, 0)} unit="L/m" w={52} />
      {/* vapour to the condenser at the top, low wines down to the tank */}
      <Pipe d={`M ${colX + colW / 2} ${colY} V 49 H 664`} flow={bsRun} copper color="#ffffff" w={6} dur=".8s" />
      <g filter="url(#rl-soft)">
        <rect x={660} y={40} width={38} height={18} rx={8} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
        {[668, 678, 688].map(cx => <rect key={cx} x={cx - 1} y={40} width={2} height={18} fill="#6d737a" />)}
      </g>
      <text x={679} y={68} fontSize={6} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>condenser</text>
      <Pipe d="M 698 49 H 702 V 336 H 90 V 370 H 82" flow={bsRun && s.num('BS_LowWinesFlow') > 0} color={LIQ.lowwines} w={3.5} />

      {/* low wines tank and doubler */}
      <Vessel id="lw" x={30} y={352} w={52} h={108} level={lw} liquid={LIQ.lowwines} label="LOW WINES" sub={`${fix(s.num('LW_Volume'), 0)} L · ${fix(s.num('LW_ABV'), 1)}%`} />
      <Pipe d="M 82 440 H 104" flow={plantRun && cut === 1} color={LIQ.lowwines} w={4} />
      <g>
        <text x={100} y={362} fontSize={8} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>DOUBLER</text>
        <g filter="url(#rl-shadow)">
          <path d="M104 470 C 96 410, 112 372, 152 370 C 192 372, 208 410, 200 470 Z" fill="url(#ds-copper)" />
          <path d="M136 372 C 136 358, 168 358, 168 372 Z" fill="url(#ds-copper)" />
        </g>
        <clipPath id="ds-c-pot"><rect x={140} y={400} width={24} height={64} rx={3} /></clipPath>
        <rect x={138.5} y={398.5} width={27} height={67} rx={4} fill="url(#ds-brass)" />
        <g clipPath="url(#ds-c-pot)">
          <rect x={140} y={400} width={24} height={64} fill="#1b2328" />
          <rect x={140} y={400 + 64 * (1 - pot)} width={24} height={64} fill={LIQ.lowwines} />
          {dblRun && Array.from({ length: 4 }, (_, i) => <circle key={i} cx={144 + i * 5} cy={460} r={1.5} fill="#fff" className="ds-rise" style={{ '--v-dur': `${0.7 + i * 0.2}s`, '--ds-h': `${-60 * pot}px`, animationDelay: `${i * 0.2}s` }} />)}
        </g>
        <rect x={104} y={470} width={96} height={8} rx={2} fill="#3a3d41" />
        <text x={152} y={490} fontSize={7} fill="#cfd5da" textAnchor="middle" fontFamily={MONO}>{fix(s.num('DBL_PotTemp'), 1)} °C · {fix(s.num('DBL_SteamPressure'), 2)} bar</text>
        <text x={152} y={499} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>run {s.num('DBL_RunNumber')} · {fix(s.num('DBL_RunMinutes'), 0)} min · {fix(s.num('DBL_PotVolume'), 0)} L</text>
      </g>
      {/* lyne arm to the worm tub */}
      <Pipe d="M 152 360 C 152 336, 200 334, 236 350" flow={dblRun} copper color="#ffffff" w={6} dur=".8s" />
      <g filter="url(#rl-shadow)"><rect x={224} y={348} width={56} height={112} rx={6} fill="url(#ds-oak)" /></g>
      {[360, 390, 420, 450].map(yy => <rect key={yy} x={222} y={yy} width={60} height={4} rx={1} fill="#3a3d41" />)}
      <rect x={232} y={356} width={40} height={98} rx={3} fill={LIQ.water} opacity=".35" />
      <path d="M236 352 c 30 4, 30 12, 0 16 c -0 0, 30 4, 0 16 c 30 4, 30 12, 0 16 c 30 4, 30 12, 0 16 c 30 4, 30 12, 0 16 c 30 4, 30 12, 4 16" stroke="#c77a3e" strokeWidth={3} fill="none" />
      <text x={252} y={472} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>worm tub</text>
      <Pipe d="M 272 440 H 300 V 420 H 312" flow={onCut} color={hearts ? LIQ.spirit : LIQ.heads} w={3.5} />

      {/* spirit safe: brass frame, glass, hydrometer jar */}
      <Btn onPress={() => hmi.setpoint('SP_HeartsCutABV')} label="Spirit safe: set hearts cut">
        <g className="ds-hit">
          <g filter="url(#rl-shadow)"><rect x={312} y={384} width={96} height={72} rx={4} fill="url(#ds-brass)" /></g>
          <rect x={318} y={390} width={84} height={52} rx={2} fill="url(#rl-glass)" opacity=".55" />
          <rect x={340} y={396} width={18} height={42} rx={3} fill="#e9f7ff" opacity=".5" stroke="#8aa" />
          <rect x={340} y={396 + 42 * 0.3} width={18} height={42 * 0.7} rx={2} fill={hearts ? LIQ.spirit : LIQ.heads} opacity=".85" />
          <rect x={347} y={398} width={4} height={30} rx={2} fill="#fff" stroke="#999" strokeWidth={0.5} />
          <circle cx={349} cy={430} r={4} fill="#fff" stroke="#999" strokeWidth={0.5} />
          {onCut && <circle cx={330} cy={398} r={1.6} fill={hearts ? LIQ.spirit : LIQ.heads} className="ds-drip" style={{ '--v-dur': `${Math.max(0.25, 1.2 - s.num('DBL_SafeFlow') / 30)}s`, '--ds-h': '36px' }} />}
          <rect x={366} y={398} width={30} height={14} rx={1} fill="#071a0d" />
          <text x={381} y={408} fontSize={7} fill="#7cf29a" textAnchor="middle" fontFamily={MONO}>{fix(s.num('DBL_SafeProof'), 0)}°</text>
          <rect x={366} y={416} width={30} height={12} rx={1} fill="#111" />
          <text x={381} y={425} fontSize={6.5} fill={cutColor} textAnchor="middle" fontWeight={700} fontFamily={SANS}>{String(s.tag('DBL_CutText') || '').slice(0, 7)}</text>
          <Screw x={318} y={450} r={2.4} /><Screw x={402} y={450} r={2.4} />
          <rect className="ds-hl" x={312} y={384} width={96} height={72} rx={4} fill="#fff" opacity={0} />
        </g>
      </Btn>
      <text x={360} y={378} fontSize={8} fill="#cfd5da" textAnchor="middle" fontWeight={700} fontFamily={SANS}>SPIRIT SAFE</text>
      <text x={360} y={492} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={MONO}>{fix(s.num('DBL_SafeABV'), 1)}% · {fix(s.num('DBL_SafeFlow'), 1)} L/min · {fix(s.num('DBL_SafeTemp'), 1)}°C</text>
      <text x={360} y={501} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>cuts {fix(s.num('SP_HeadsCutABV'), 0)} / {fix(s.num('SP_HeartsCutABV'), 0)} / {fix(s.num('SP_TailsEndABV'), 0)} % · hearts {fix(s.num('DBL_HeartsLPA'), 0)} LPA</text>
      {/* hearts to the receiver; heads and tails back to low wines */}
      <Pipe d="M 408 420 H 430" flow={hearts} color={LIQ.spirit} w={3.5} />
      <Pipe d="M 312 448 H 296 V 482 H 90 V 460" flow={onCut && !hearts} color={LIQ.tails} w={3} />
      <Vessel id="sr" x={430} y={372} w={44} h={92} level={sr} liquid={LIQ.spirit} label="RECEIVER" sub={`${fix(s.num('SR_Volume'), 0)} L · ${fix(s.num('SR_Proof'), 1)}°`} />
    </g>
  );
}

/* barrel filling and rickhouse summary */
function Warehouse({ s, plantRun, settings }) {
  const filling = plantRun && s.bool('FILL_Filling');
  const pct = clamp(s.num('FILL_FillPct') / 100);
  const scaleFault = s.active.some(a => a.id === 'FILL_SCALE_FAULT');
  const bx = 500, by = 388;
  return (
    <g>
      <Pipe d="M 474 440 H 488 V 352 H 552 V 364" flow={filling} color={LIQ.spirit} w={3.5} />
      <text x={566} y={346} fontSize={8} fill="#cfd5da" textAnchor="middle" fontWeight={700} fontFamily={SANS}>BARREL FILL</text>
      {/* fill head */}
      <rect x={546} y={362 + (filling ? 6 : 0)} width={12} height={16} rx={2} fill="url(#rl-steel-v)" />
      {filling && <rect x={550.5} y={378} width={3} height={10} fill={LIQ.spirit} className="v-flicker" />}
      {/* the barrel on its side, bung up */}
      <g filter="url(#rl-shadow)">
        <path d={`M${bx} ${by + 6} C ${bx + 30} ${by - 6}, ${bx + 102} ${by - 6}, ${bx + 132} ${by + 6} L ${bx + 132} ${by + 54} C ${bx + 102} ${by + 66}, ${bx + 30} ${by + 66}, ${bx} ${by + 54} Z`} fill="url(#ds-oak)" />
      </g>
      {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M${bx} ${by + 12 + i * 8} C ${bx + 30} ${by + 4 + i * 8 + (i > 2 ? 4 : 0)}, ${bx + 102} ${by + 4 + i * 8 + (i > 2 ? 4 : 0)}, ${bx + 132} ${by + 12 + i * 8}`} stroke="#4a2c12" strokeOpacity=".35" fill="none" />)}
      {[bx + 14, bx + 40, bx + 92, bx + 118].map(hx => <rect key={hx} x={hx} y={by - 1} width={4} height={62} rx={1} fill="#3a3d41" />)}
      <circle cx={bx + 66} cy={by - 1} r={4} fill="#2a1a0c" />
      <rect x={bx} y={by + 64} width={132} height={6} rx={2} fill={scaleFault ? '#7a2a22' : '#3a3d41'} className={scaleFault ? 'v-blink' : undefined} />
      <rect x={bx} y={by + 74} width={132} height={4} rx={2} fill="#111" />
      <rect x={bx} y={by + 74} width={132 * pct} height={4} rx={2} fill={COLORS.amber} />
      <text x={bx + 66} y={by + 88} fontSize={6.5} fill="#9aa0a6" textAnchor="middle" fontFamily={SANS}>{s.tag('FILL_StateText') || ''} · {fix(s.num('FILL_FlowLpm'), 0)} L/min · {fix(s.num('FILL_EntryProof'), 0)}° entry · {settings.barrelGal || 53} gal</text>
      <text x={bx + 66} y={by + 97} fontSize={6.5} fill={scaleFault ? COLORS.red : '#9aa0a6'} textAnchor="middle" fontFamily={SANS}>net {fix(s.num('FILL_FillWeightKg'), 1)} kg · last {s.tag('FILL_LastBarrel') ?? '—'} · {s.num('WH_BarrelsFilledToday')} today</text>
      <Readout x={650} y={346} label="In bond" value={fix(s.num('WH_BarrelsInBond'), 0)} unit="bbl" w={50} />
      <Readout x={650} y={380} label="Rickhouse" value={fix(s.num('WH_RickhouseTemp'), 1)} unit="°C" w={50} />
      <Readout x={650} y={414} label="Avg age" value={fix(s.num('WH_AvgAgeYears'), 1)} unit="y" w={50} />
      <Readout x={650} y={448} label="PG today" value={fix(s.num('SR_PGToday'), 0)} w={50} />
    </g>
  );
}

/* bottling line: filler carousel, capper, labeler, case packer on a conveyor */
function Bottling({ s, plantRun }) {
  const bt = s.num('BT_State');
  const run = plantRun && s.bool('BT_Running') && bt === 1;
  const labJam = s.active.some(a => a.id === 'BT_LABELER_JAM');
  const capFault = s.active.some(a => a.id === 'BT_CAPPER_FAULT');
  const bpm = s.num('BT_BPM');
  const speed = clamp(bpm / 120);
  const y = 598;
  const station = (x, w, label, fault, children) => (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y - 64} width={w} height={60} rx={4} fill="url(#rl-steel)" filter="url(#rl-brushed)" /></g>
      <rect x={x + 4} y={y - 60} width={w - 8} height={30} rx={2} fill="url(#rl-glass)" opacity=".35" />
      {children}
      <rect x={x} y={y - 64} width={w} height={60} rx={4} fill="none" stroke={fault ? COLORS.red : '#4a5058'} strokeWidth={fault ? 2.5 : 1} className={fault ? 'v-blink' : undefined} />
      <text x={x + w / 2} y={y - 69} fontSize={7} fill={fault ? COLORS.red : '#cfd5da'} textAnchor="middle" fontWeight={700} fontFamily={SANS}>{label}</text>
    </g>
  );
  return (
    <g>
      <line x1={16} y1={506} x2={696} y2={506} stroke="#3a3f45" />
      <text x={20} y={518} fontSize={8} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>BOTTLING · {s.tag('BT_SKU') || ''} · shift {s.num('BT_Shift')} · {s.tag('BT_StateText') || ''}</text>
      {station(70, 90, 'FILLER', false, (
        <g>
          <circle cx={115} cy={y - 38} r={18} fill="#22262b" stroke="#6d737a" />
          <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.8, 6 - 5 * speed)}s` }}>
            {Array.from({ length: 8 }, (_, i) => <rect key={i} x={113.5} y={y - 56} width={3} height={8} rx={1} fill="#c4c9ce" transform={`rotate(${i * 45} 115 ${y - 38})`} />)}
            <circle cx={115} cy={y - 38} r={6} fill="url(#rl-steel)" />
          </g>
        </g>
      ))}
      {station(190, 70, 'CAPPER', capFault, (
        <g>
          <rect x={215} y={y - 58 + (run ? 0 : 6)} width={20} height={18} rx={2} fill="#3a3f45" />
          <g className={'v-spin' + (run && !capFault ? '' : ' v-paused')} style={{ '--v-dur': '.4s' }}><circle cx={225} cy={y - 34} r={5} fill="url(#rl-steel)" stroke="#555" /><rect x={224} y={y - 39} width={2} height={10} fill="#555" /></g>
        </g>
      ))}
      {station(290, 90, 'LABELER', labJam, (
        <g>
          <g className={'v-spin' + (run && !labJam ? '' : ' v-paused')} style={{ '--v-dur': '1.4s' }}>
            <circle cx={312} cy={y - 42} r={12} fill="#f1e9cf" stroke="#8a7a50" />
            <circle cx={312} cy={y - 42} r={4} fill="#3a3f45" />
            <rect x={311} y={y - 54} width={2} height={6} fill="#8a1d1d" />
          </g>
          <rect x={336} y={y - 50} width={34} height={16} rx={2} fill="#2b2f33" />
          <text x={353} y={y - 39} fontSize={6} fill="#cfd5da" textAnchor="middle" fontFamily={MONO}>{s.num('BT_LabelRejects')} rej</text>
        </g>
      ))}
      {station(560, 110, 'CASE PACKER', false, (
        <g>
          {Array.from({ length: 3 }, (_, i) => <rect key={i} x={572 + i * 30} y={y - 52} width={26} height={20} rx={1} fill="#b58b52" stroke="#6e5424" />)}
          <text x={615} y={y - 24} fontSize={7} fill="#2a2a2a" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{s.num('BT_Cases')} cases</text>
        </g>
      ))}
      <Belt x={30} y={y} w={650} h={12} running={run} speed={speed} jam={labJam || capFault} />
      <clipPath id="ds-c-belt"><rect x={30} y={y - 30} width={650} height={32} /></clipPath>
      <g clipPath="url(#ds-c-belt)">
        <g className={'v-slide' + (run ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.3, 1.6 - 1.3 * speed)}s`, '--v-step': '30px' }}>
          {Array.from({ length: 23 }, (_, i) => {
            const bx = 4 + i * 30;
            const capped = bx > 230, labeled = bx > 380;
            return (
              <g key={i}>
                <rect x={bx} y={y - 22} width={12} height={22} rx={3} fill="url(#ds-amber)" />
                <rect x={bx + 3.5} y={y - 29} width={5} height={8} rx={1} fill="url(#ds-amber)" />
                {capped && <rect x={bx + 3} y={y - 31} width={6} height={4} rx={1} fill="#1b1b1b" />}
                {labeled && <rect x={bx + 1} y={y - 15} width={10} height={9} fill="#f1e9cf" />}
                {labeled && <rect x={bx + 1} y={y - 12} width={10} height={2} fill="#8a1d1d" />}
                <rect x={bx + 2} y={y - 21} width={2} height={18} rx={1} fill="#fff" opacity=".35" />
              </g>
            );
          })}
        </g>
      </g>
      <Readout x={24} y={618} label="Speed" value={fix(bpm, 0)} unit={`/ ${fix(s.num('SP_BottlingBPM'), 0)} bpm`} w={96} />
      <Readout x={126} y={618} label="OEE" value={fix(s.num('BT_OEE'), 1)} unit="%" w={60} tone={s.num('BT_OEE') < 65 ? 'warn' : undefined} />
      <Readout x={192} y={618} label="A / P / Q" value={`${fix(s.num('BT_Availability'), 0)}/${fix(s.num('BT_Performance'), 0)}/${fix(s.num('BT_Quality'), 0)}`} w={88} />
      <Readout x={286} y={618} label="Good / rejects" value={s.num('BT_GoodBottles')} unit={`/ ${s.num('BT_RejectBottles')}`} w={96} />
      <Readout x={388} y={618} label="Fill" value={fix(s.num('BT_FillVolume'), 1)} unit="mL" w={70} />
      <Readout x={464} y={618} label="ABV" value={fix(s.num('BT_ABV'), 2)} unit="%" w={60} />
      <Readout x={530} y={618} label="Steam header" value={fix(s.num('BLR_SteamPressure'), 1)} unit="bar" w={80} tone={s.bool('BLR_SteamOK') ? undefined : 'bad'} />
      <Readout x={616} y={618} label="Cooling water" value={fix(s.num('UT_CoolingWaterTemp'), 1)} unit="°C" w={80} />
    </g>
  );
}

/* PLC cabinet: power supply, CPU and I/O modules on a base, with the tower light on top */
function Cabinet({ s }) {
  const id = s.device.identity || {};
  const x = 716, y = 12, w = 272, h = 262;
  const act = s.linkUp && s.comm.rate > 0;
  const di = [
    ['PLANT', 'PL_Running'], ['COOK', 'COOK_Running'], ['MILL', 'MILL_Running'], ['BEER', 'BS_Running'],
    ['HEARTS', 'DBL_OnHearts'], ['FILL', 'FILL_Filling'], ['BOTTLE', 'BT_Running'], ['ALARM', 'PL_AlarmActive'],
    ['STEAM', 'BLR_SteamOK'], ['AGIT', 'COOK_AgitatorRun'], ['FV1 CW', 'FV1_CoolingOn'], ['FV2 CW', 'FV2_CoolingOn'],
    ['FV3 CW', 'FV3_CoolingOn'], ['FV4 CW', 'FV4_CoolingOn'], ['FV5 CW', 'FV5_CoolingOn'], ['FV6 CW', 'FV6_CoolingOn']
  ];
  const dq = [['COOK', 'CMD_CookAuto'], ['STILL', 'CMD_BeerStillRun'], ['DBLR', 'CMD_DoublerAuto'], ['FILL', 'CMD_FillAuto'], ['BTL', 'CMD_BottlingRun'], ['ACK', 'CMD_AlarmAck'], ['SHIFT', 'CMD_ShiftReset']];
  const bx = x + 20, by = y + 60;
  const mod = (mx, title, body) => (
    <g key={title}>
      <rect x={mx} y={by} width={34} height={128} rx={2} fill="url(#ds-mod)" stroke="#111" filter="url(#rl-plastic)" />
      <rect x={mx + 3} y={by + 4} width={28} height={9} rx={1} fill="#1c1e20" />
      <text x={mx + 17} y={by + 10.5} fontSize={5} fill="#d0d0d0" textAnchor="middle" fontFamily={SANS}>{title}</text>
      {body}
    </g>
  );
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={4} fill="url(#ds-cab)" filter="url(#rl-zinc)" /></g>
      <rect x={x} y={y} width={w} height={h} rx={4} fill="url(#rl-vignette)" />
      <Duct x={x + 10} y={y + 26} w={w - 20} h={18} />
      <Duct x={x + 10} y={y + h - 30} w={w - 20} h={22} />
      {[[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]].map(([a, b]) => <Screw key={a + ' ' + b} x={a} y={b} r={2.6} />)}
      <text x={x + 10} y={y + 18} fontSize={8} fill="#2a2a2a" fontWeight={700} fontFamily={SANS}>{s.device.name} · {id.model || 'PLC'}</text>
      {/* base */}
      <rect x={bx - 6} y={by - 4} width={238} height={136} rx={3} fill="#1e2124" filter="url(#rl-soft)" />
      {/* power supply */}
      {mod(bx, 'PWR', (
        <g>
          <Led x={bx + 10} y={by + 24} r={2.6} color="green" mode={led(s.powered)} title="Power" />
          <text x={bx + 15} y={by + 26} fontSize={4.6} fill="#bdbdbd" fontFamily={SANS}>PWR</text>
          <Vents x={bx + 5} y={by + 40} w={24} n={10} gap={4} />
          {Array.from({ length: 4 }, (_, i) => <circle key={i} cx={bx + 17} cy={by + 92 + i * 9} r={2.6} fill="url(#rl-steel)" stroke="#444" />)}
        </g>
      ))}
      {/* CPU */}
      <g>
        <rect x={bx + 38} y={by} width={60} height={128} rx={2} fill="url(#ds-mod)" stroke="#111" filter="url(#rl-plastic)" />
        <rect x={bx + 42} y={by + 4} width={52} height={14} rx={1} fill="#e6e6e3" />
        <text x={bx + 68} y={by + 13.5} fontSize={6} fill="#202020" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{String(id.model || 'CPU').split(' ').pop()}</text>
        <LedRow x={bx + 46} y={by + 28} r={2.6} gap={10} fontSize={4.8} items={[
          { label: 'RUN', color: 'green', mode: led(s.powered && s.running) },
          { label: 'CPU', color: 'red', mode: s.fault === 'major' ? 'on' : s.fault === 'minor' ? 'blink' : 'off', title: 'CPU fault' },
          { label: 'TX', color: 'yellow', mode: act ? 'flicker' : 'off' },
          { label: 'RX', color: 'yellow', mode: act ? 'flicker' : 'off' }
        ]} />
        <rect x={bx + 76} y={by + 26} width={16} height={22} rx={2} fill="#1a1a1a" stroke="#444" />
        <rect x={bx + 79} y={by + 29 + (s.running ? 0 : 10)} width={10} height={6} rx={1} fill="#9aa0a6" />
        <text x={bx + 84} y={by + 55} fontSize={4.4} fill="#aaa" textAnchor="middle" fontFamily={SANS}>RUN/STOP</text>
        <Rj45 x={bx + 44} y={by + 70} link={s.linkUp} act={act} label="ETH" />
        <Rj45 x={bx + 70} y={by + 70} label="RS-232" />
        <rect x={bx + 44} y={by + 100} width={46} height={6} rx={1} fill="#111" />
        <text x={bx + 67} y={by + 115} fontSize={4.4} fill="#888" textAnchor="middle" fontFamily={SANS}>USB · SD</text>
      </g>
      {/* 16-point DC input card mapped to the discrete inputs */}
      {mod(bx + 102, 'IN 16', (
        <g>
          {di.map(([label, tag], i) => (
            <g key={tag}>
              <Led x={bx + 108 + (i % 2) * 15} y={by + 21 + Math.floor(i / 2) * 9} r={2} color="green" mode={led(s.powered && s.bool(tag))} title={`${label} (${tag})`} />
            </g>
          ))}
          {Array.from({ length: 8 }, (_, i) => <rect key={i} x={bx + 106} y={by + 96 + i * 3.6} width={22} height={2.6} fill="#141516" />)}
        </g>
      ))}
      {/* relay output card mapped to the command coils */}
      {mod(bx + 140, 'OUT 8', (
        <g>
          {dq.map(([label, tag], i) => (
            <g key={tag}>
              <Led x={bx + 147} y={by + 21 + i * 10} r={2.2} color="orange" mode={led(s.powered && s.bool(tag))} title={`${label} (${tag})`} />
              <text x={bx + 152} y={by + 23 + i * 10} fontSize={4.2} fill="#bdbdbd" fontFamily={SANS}>{label}</text>
            </g>
          ))}
        </g>
      ))}
      {/* analog input card: no LEDs, just a status */}
      {mod(bx + 178, 'AI 8', (
        <g>
          <Led x={bx + 186} y={by + 22} r={2.2} color="green" mode={led(s.powered && s.running)} title="Analog card OK" />
          <text x={bx + 191} y={by + 24} fontSize={4.2} fill="#bdbdbd" fontFamily={SANS}>OK</text>
          {Array.from({ length: 10 }, (_, i) => <rect key={i} x={bx + 182} y={by + 40 + i * 8} width={26} height={6} rx={1} fill="#141516" stroke="#3a3a3a" />)}
        </g>
      ))}
      <Wires points={Array.from({ length: 10 }, (_, i) => [bx + 110 + i * 10, by + 128])} toY={y + h - 26} width={1.5} sag={0.4} />
      <PatchCable x={bx + 53} y={by + 86} toX={bx + 30} toY={y + h - 26} />
      <text x={x + 10} y={y + 54} fontSize={6} fill="#444" fontFamily={SANS}>Modbus TCP · {s.comm.clients} client{s.comm.clients === 1 ? '' : 's'} · {fix(s.comm.rate, 0)} req/s · fw {id.firmware || '—'}</text>
      {!s.powered && <rect x={bx - 6} y={by - 4} width={238} height={136} fill="#000" opacity={0.3} />}
    </g>
  );
}

/* the touch HMI: area commands, setpoints, alarm line; push buttons and E-stop below */
function Hmi({ s, hmi, estop }) {
  const x = 716, y = 284, w = 272, h = 368;
  const sx = x + 14, sy = y + 14, sw = w - 28, sh = 236;
  const header = s.fault || s.alarm === 'new' ? '#6b1d1a' : s.running && /prod/i.test(s.state) ? '#1f5f2f' : '#5a4a16';
  const cmds = [['COOK', 'CMD_CookAuto'], ['STILL', 'CMD_BeerStillRun'], ['DOUBLER', 'CMD_DoublerAuto'], ['FILL', 'CMD_FillAuto'], ['BOTTLE', 'CMD_BottlingRun']];
  const sps = [
    ['Grain / cook', 'SP_CookGrainKg', 'kg', 0], ['Corn cook', 'SP_CornCookTemp', '°C', 0], ['Pitch temp', 'SP_PitchTemp', '°C', 0],
    ['FV cooling', 'SP_FVCoolTemp', '°C', 0], ['Ferment time', 'SP_FermentHours', 'h', 0], ['Beer feed', 'SP_BeerFeedLpm', 'L/min', 0],
    ['Heads cut', 'SP_HeadsCutABV', '%', 0], ['Hearts cut', 'SP_HeartsCutABV', '%', 0], ['Tails end', 'SP_TailsEndABV', '%', 0],
    ['Entry proof', 'SP_EntryProof', '°', 0], ['Bottling proof', 'SP_BottlingProof', '°', 0], ['Bottling speed', 'SP_BottlingBPM', 'bpm', 0]
  ];
  const alarm = s.tag('PL_AlarmText');
  const anyAlarm = s.active.length > 0;
  const push = (cx, cy, color, label, onPress, lit) => (
    <Btn onPress={onPress} label={label}>
      <circle cx={cx} cy={cy + 1.5} r={15} fill="#000" opacity=".3" />
      <circle cx={cx} cy={cy} r={14.5} fill="url(#rl-steel)" stroke="#6d737a" />
      <circle cx={cx} cy={cy} r={11.5} fill="#1a1a1a" />
      <Led x={cx} y={cy} r={9.5} color={color} mode={s.powered ? lit : 'off'} title={label} />
      <text x={cx} y={cy + 25} fontSize={6.5} fill="#2a2a2a" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{label}</text>
    </Btn>
  );
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={8} fill="#d6d9dc" filter="url(#rl-plastic)" /></g>
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={6} fill="none" stroke="#fff" strokeOpacity=".5" />
      <rect x={sx - 6} y={sy - 6} width={sw + 12} height={sh + 12} rx={6} fill="#2a2d31" filter="url(#rl-plastic)" />
      <rect x={sx} y={sy} width={sw} height={sh} rx={2} fill={s.powered ? '#0d1013' : '#050505'} stroke="#000" />
      {s.powered && (
        <g fontFamily={SANS}>
          <rect x={sx + 4} y={sy + 4} width={sw - 8} height={16} fill={header} />
          <text x={sx + 9} y={sy + 15.5} fontSize={8.5} fill="#fff" fontWeight={700}>{s.device.name} · {String(s.tag('PL_StateText') || s.state).toUpperCase()}</text>
          <text x={sx + sw - 8} y={sy + 15.5} fontSize={7} fill="#fff" textAnchor="end" fontFamily={MONO}>HB {s.num('PL_Heartbeat') % 10000}</text>
          {/* area command toggles */}
          {cmds.map(([label, tag], i) => {
            const on = s.bool(tag);
            const bx = sx + 6 + i * 47;
            return (
              <Btn key={tag} onPress={() => hmi.write(tag, !on, `${tag} (${on ? 'off' : 'on'})`)} label={`${label} ${on ? 'auto on: tap to stop' : 'off: tap to start'}`}>
                <rect x={bx} y={sy + 25} width={43} height={22} rx={3} fill={on ? '#1f5f2f' : '#2a2f35'} stroke={on ? '#3ddc67' : '#4a5058'} />
                <text x={bx + 21.5} y={sy + 34} fontSize={6} fill="#e8eaed" textAnchor="middle" fontWeight={700}>{label}</text>
                <text x={bx + 21.5} y={sy + 43} fontSize={5.5} fill={on ? '#9ff5b6' : '#9aa0a6'} textAnchor="middle">{on ? 'AUTO' : 'OFF'}</text>
              </Btn>
            );
          })}
          {/* setpoints, two columns */}
          {sps.map(([label, tag, unit, d], i) => {
            const col = i % 2, row = Math.floor(i / 2);
            const lx = sx + 4 + col * (sw / 2), ly = sy + 53 + row * 17;
            return (
              <Btn key={tag} onPress={() => hmi.setpoint(tag)} label={`Set ${label}`}>
                <g className="v-hmi-line">
                  <rect x={lx} y={ly} width={sw / 2 - 6} height={15} rx={2} fill="#1b252b" />
                  <text x={lx + 3} y={ly + 6.2} fontSize={5.2} fill="#9fb3c0">{label}</text>
                  <text x={lx + sw / 2 - 10} y={ly + 12.5} fontSize={7.5} fill="#80d8ff" textAnchor="end" fontFamily={MONO}>{fix(s.num(tag), d)} {unit} ✎</text>
                </g>
              </Btn>
            );
          })}
          {/* plant mode */}
          {[['PRODUCTION', 'Production'], ['STANDBY', 'Standby']].map(([label, st], i) => {
            const on = s.state === st;
            return (
              <Btn key={st} onPress={() => hmi.hold(st)} label={`Plant mode ${label}`}>
                <rect x={sx + 6 + i * 74} y={sy + 158} width={70} height={18} rx={3} fill={on ? '#1d3b5c' : '#2a2f35'} stroke={on ? '#3b9bff' : '#4a5058'} />
                <text x={sx + 41 + i * 74} y={sy + 170} fontSize={6.5} fill="#e8eaed" textAnchor="middle" fontWeight={700}>{label}</text>
              </Btn>
            );
          })}
          <Btn onPress={() => hmi.write('CMD_ShiftReset', true, 'Shift counter reset')} label="Reset bottling shift counters">
            <rect x={sx + 154} y={sy + 158} width={80} height={18} rx={3} fill="#2a2f35" stroke="#4a5058" />
            <text x={sx + 194} y={sy + 170} fontSize={6.5} fill="#e8eaed" textAnchor="middle" fontWeight={700}>SHIFT RESET</text>
          </Btn>
          <text x={sx + 6} y={sy + 190} fontSize={6.5} fill="#9aa0a6">Mash bill {fix(s.num('SP_CornPct'), 0)} / {fix(s.num('SP_RyePct'), 0)} / {fix(s.num('SP_MaltPct'), 0)} % · {s.tag('SP_ProductCode') || ''}</text>
          <text x={sx + 6} y={sy + 201} fontSize={6.5} fill="#9aa0a6">Steam {fix(s.num('BLR_SteamFlow'), 0)} kg/h · {fix(s.num('SR_PGTotal') / 1e6, 2)} M PG produced · {s.num('WH_BarrelsDumpedToday')} dumped</text>
          <rect x={sx + 4} y={sy + 208} width={sw - 8} height={22} rx={2} fill={anyAlarm ? '#3d1a18' : '#13201a'} stroke={anyAlarm ? COLORS.red : '#2a4a34'} className={s.alarm === 'new' ? 'v-blink' : undefined} />
          <text x={sx + 9} y={sy + 218} fontSize={7} fill={anyAlarm ? '#ffb3b1' : '#8fd6a5'}>{anyAlarm ? `${s.active.length} alarm${s.active.length === 1 ? '' : 's'}: ${s.active.map(a => a.id).join(', ')}`.slice(0, 58) : 'No active alarms'}</text>
          <text x={sx + 9} y={sy + 227} fontSize={6} fill="#cfa3a1">{anyAlarm && alarm && !/no active/i.test(alarm) ? String(alarm).slice(0, 60) : anyAlarm ? 'tap ACK to acknowledge' : 'tap a blue value to change it'}</text>
        </g>
      )}
      <path d={`M${sx} ${sy} h110 l-60 ${sh} h-50 z`} fill="#fff" opacity=".045" pointerEvents="none" />
      {/* push buttons */}
      {push(x + 40, y + 290, 'amber', 'ACK', () => hmi.write('CMD_AlarmAck', true, 'Alarm acknowledge'), s.alarm === 'new' ? 'blink' : 'off')}
      {push(x + 90, y + 290, 'blue', 'RESET', hmi.reset, s.fault || s.alarm ? 'on' : 'off')}
      <g transform={`translate(${x + 133} ${y + 250}) scale(.8)`} filter="url(#rl-soft)"><StackLight x={0} y={14} stack={s.stack} w={16} seg={12} /></g>
      <Btn onPress={() => hmi.estop(estop, 'PLANT_ESTOP')} label={estop ? 'Plant E-stop pressed: click to release' : 'Plant emergency stop: click to press'}>
        <rect x={x + 176} y={y + 254} width={80} height={80} rx={6} fill="#ffd60a" stroke="#a8890a" />
        <text x={x + 216} y={y + 264} fontSize={5.6} fill="#4a3d00" textAnchor="middle" fontWeight={700} fontFamily={SANS}>EMERGENCY STOP</text>
        <circle cx={x + 216} cy={y + 298} r={27} fill="#c9a40a" stroke="#a8890a" />
        <circle cx={x + 216} cy={y + 300} r={estop ? 17 : 21} fill="#000" opacity=".35" />
        <circle cx={x + 216} cy={y + 297} r={estop ? 17 : 21} fill={estop ? '#a31f1f' : '#d32f2f'} stroke="#6f0f0f" strokeWidth={1.5} />
        <circle cx={x + 209} cy={y + 290} r={estop ? 4 : 6} fill="#fff" opacity=".28" />
        {estop && <text x={x + 216} y={y + 330} fontSize={6} fill="#7f1212" textAnchor="middle" fontWeight={700} fontFamily={SANS} className="v-blink">PRESSED</text>}
      </Btn>
      <text x={x + 14} y={y + h - 12} fontSize={6} fill="#444" fontFamily={SANS}>Tap cooker, column or safe to set</text>
    </g>
  );
}
