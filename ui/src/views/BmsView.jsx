/*
 * BmsView.jsx — the bms-building simulator: a two-floor office and light-assembly building in section.
 * Sky and weather, the roof with AHU-1, AHU-2 and the cooling tower, eight zones coloured by their space
 * temperature (with people, lights and VAV airflow), the plant room (chiller, pumps, boiler), and the
 * building automation controller with its meters. Original line art; everything comes from live tags.
 *
 * Interactive (through useHmi only):
 *   zone setpoint          tap to write Z<n>_SP (range-checked by the sim)
 *   zone OVR button        toggles the Z<n>_Override coil (occupied for overrideMin outside the schedule)
 *   AUTO / OCC / UNOCC     release to the schedule, or hold the building Occupied / Unoccupied
 *   ACK                    pulses CMD_AlarmAck; RESET acknowledges and clears alarms whose cause has gone
 *   AHU / chiller / boiler tap to open its main setpoint (supply air, chilled water, hot water reset)
 */
import React from 'react';
import { ViewStyles, RealDefs, Led, LedRow, StackLight, Rj45, Screw, Vents, Readout, Display, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { Btn } from './panel.jsx';

const W = 1000, H = 640;
const MONO = '"Roboto Mono", ui-monospace, monospace';
const SANS = 'Roboto, sans-serif';
const ZONES = [
  ['Z101', 'Office North'], ['Z102', 'Office South'], ['Z103', 'Office Core'], ['Z104', 'Conference'],
  ['Z201', 'Assembly East'], ['Z202', 'Assembly West'], ['Z203', 'QA Lab'], ['Z204', 'Break Room']
];
const LIGHT = { Z101: 'LT101', Z102: 'LT102', Z103: 'LT103', Z104: 'LT104', Z201: 'LT201', Z202: 'LT202', Z203: 'LT203', Z204: 'LT204' };
const MODES = ['UNOCCUPIED', 'OCCUPIED', 'WARMUP', 'COOLDOWN', 'STOPPED', 'FIRE SHUTDOWN'];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : 0));

/* space temperature → colour: blue (cold) · green (in band) · amber · red (hot) */
function tempColor(t, lo, hi) {
  if (!Number.isFinite(t)) { return '#555'; }
  if (t < lo - 3) { return '#2f6fb8'; }
  if (t < lo - 0.5) { return '#4f9bd1'; }
  if (t <= hi + 0.5) { return '#3f9c5a'; }
  if (t <= hi + 3) { return '#d99a2b'; }
  return '#c8423a';
}

function Fan({ x, y, r = 14, run, speed = 100 }) {
  const dur = run ? `${clamp(1.6 - speed / 80, 0.25, 1.6)}s` : '1s';
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill="#22272c" stroke="#6d737a" strokeWidth={1.5} />
      <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': dur }}>
        {[0, 90, 180, 270].map(a => <path key={a} d={`M${x} ${y} L${x + r * 0.85} ${y - r * 0.28} A${r * 0.85} ${r * 0.85} 0 0 1 ${x + r * 0.6} ${y + r * 0.45} Z`} fill="#9aa3ab" transform={`rotate(${a} ${x} ${y})`} />)}
      </g>
      <circle cx={x} cy={y} r={r * 0.18} fill="#444" />
    </g>
  );
}

function Pump({ x, y, run, fault, label }) {
  return (
    <g>
      <rect x={x - 20} y={y - 6} width={18} height={12} rx={3} fill={fault ? '#8e2a22' : '#2f5f8a'} />
      <circle cx={x} cy={y} r={8} fill="url(#rl-steel)" stroke="#555" />
      <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': '.6s' }}>
        <path d={`M${x} ${y - 5} L${x + 1.5} ${y} L${x} ${y + 5} L${x - 1.5} ${y} Z M${x - 5} ${y} L${x} ${y + 1.5} L${x + 5} ${y} L${x} ${y - 1.5} Z`} fill="#4b5157" />
      </g>
      <text x={x - 6} y={y + 18} fontSize={6.5} fill="#cfd5da" textAnchor="middle" fontFamily={SANS}>{label}</text>
      <circle cx={x + 12} cy={y - 8} r={2.5} fill={run ? COLORS.green : '#333'} />
    </g>
  );
}

/* a rooftop air handler: louvre (outside air damper), filter, coils, supply fan */
function Ahu({ s, hmi, n, x, y }) {
  const p = `AHU${n}_`;
  const run = s.bool(p + 'FanStatus'), failed = s.num(p + 'FanState') === 3;
  const oa = s.num(p + 'OADamper'), dp = s.num(p + 'FilterDP'), dirty = s.bool(p + 'FilterDirty');
  const cv = s.num(p + 'CoolValve'), hv = s.num(p + 'HeatValve');
  return (
    <g>
      <rect x={x} y={y} width={230} height={66} rx={4} fill="url(#rl-alu)" stroke="#5b6168" filter="url(#rl-shadow)" />
      <text x={x + 6} y={y - 4} fontSize={9} fill="#e6e9ec" fontWeight={700} fontFamily={SANS}>AHU-{n} · {s.tag(p + 'ModeText') || ''}</text>
      {/* outside air louvre: blades tilt open with the damper */}
      <g>
        <rect x={x + 6} y={y + 8} width={30} height={50} fill="#1c2024" />
        {Array.from({ length: 6 }, (_, i) => (
          <rect key={i} x={x + 8} y={y + 12 + i * 8} width={26} height={Math.max(1, 6 - 5 * oa / 100)} fill="#aab0b6" />
        ))}
        <text x={x + 21} y={y + 64} fontSize={6} fill="#1d2125" textAnchor="middle" fontFamily={MONO}>OA {fix(oa, 0)}%</text>
      </g>
      {/* filter bank */}
      <rect x={x + 44} y={y + 8} width={14} height={50} fill={dirty ? '#7a5a2a' : '#d9d2b8'} stroke="#555" />
      {Array.from({ length: 8 }, (_, i) => <line key={i} x1={x + 44} x2={x + 58} y1={y + 12 + i * 6} y2={y + 15 + i * 6} stroke="#8a8070" strokeWidth={0.8} />)}
      <text x={x + 51} y={y + 64} fontSize={6} fill={dirty ? '#8e2a22' : '#1d2125'} textAnchor="middle" fontFamily={MONO}>{fix(dp, 2)}"</text>
      {/* heating and cooling coils */}
      <rect x={x + 66} y={y + 8} width={12} height={50} fill="#5a2f2a" opacity={0.3 + 0.7 * hv / 100} />
      <rect x={x + 82} y={y + 8} width={12} height={50} fill="#2a4f7a" opacity={0.3 + 0.7 * cv / 100} />
      <text x={x + 80} y={y + 64} fontSize={6} fill="#1d2125" textAnchor="middle" fontFamily={MONO}>H{fix(hv, 0)} C{fix(cv, 0)}</text>
      <Fan x={x + 122} y={y + 33} r={20} run={run} speed={s.num(p + 'FanSpeed')} />
      {failed && <text x={x + 122} y={y + 64} fontSize={7} fill="#c8423a" textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>FAN FAIL</text>}
      <Btn onPress={() => hmi.setpoint(p + 'SATSP')} label={`Set AHU-${n} supply air setpoint`}>
        <g className="v-hmi-line">
          <rect x={x + 150} y={y + 6} width={76} height={54} rx={3} fill="#0f1113" stroke="#3a3f45" />
          <text x={x + 155} y={y + 17} fontSize={7} fill="#9aa0a6" fontFamily={SANS}>SAT / SP</text>
          <text x={x + 155} y={y + 28} fontSize={9} fill="#e8eaed" fontFamily={MONO}>{fix(s.num(p + 'SAT'), 1)}<tspan fill="#80d8ff"> /{fix(s.num(p + 'SATSPActive'), 0)}✎</tspan></text>
          <text x={x + 155} y={y + 40} fontSize={7} fill="#9aa0a6" fontFamily={MONO}>RAT {fix(s.num(p + 'RAT'), 1)}</text>
          <text x={x + 155} y={y + 50} fontSize={7} fill="#9aa0a6" fontFamily={MONO}>fan {fix(s.num(p + 'FanSpeed'), 0)}% {fix(s.num(p + 'FanKW'), 1)}kW</text>
          <text x={x + 155} y={y + 58} fontSize={6.5} fill="#9aa0a6" fontFamily={MONO}>{fix(s.num(p + 'SupplyCFM'), 0)} cfm</text>
        </g>
      </Btn>
      {/* supply duct down into the building */}
      <rect x={x + 112} y={y + 66} width={20} height={24} fill="url(#rl-duct)" />
      {run && <path d={`M${x + 122} ${y + 68} v20`} stroke="#9fd0ee" strokeWidth={4} strokeDasharray="4 6" className="v-belt" style={{ '--v-dur': '1s' }} />}
    </g>
  );
}

function Zone({ s, hmi, id, name, x, y, w, h }) {
  const p = id + '_';
  const t = s.num(p + 'Temp'), lo = s.num(p + 'HeatSP'), hi = s.num(p + 'CoolSP');
  const people = s.num(p + 'People'), lvl = s.num(LIGHT[id] + '_Level');
  const ov = s.bool(p + 'Override');
  const alarm = s.active.some(a => a.id === id + '_HI_TEMP' || a.id === id + '_LO_TEMP');
  const mode = ['no air', 'deadband', 'cooling', 'heating'][s.num(p + 'Mode')] || '';
  const sp = s.num(p + 'SP');
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={tempColor(t, lo, hi)} opacity={0.42} />
      <rect x={x} y={y} width={w} height={h} fill="none" stroke={alarm ? '#ff3b30' : '#2a2e33'} strokeWidth={alarm ? 2.5 : 1} className={alarm ? 'v-blink' : undefined} />
      {/* ceiling lights */}
      {Array.from({ length: 4 }, (_, i) => (
        <g key={i}>
          <rect x={x + w * (0.12 + i * 0.22)} y={y + 3} width={w * 0.12} height={3} fill={lvl > 0 ? '#fff6c8' : '#555'} />
          {lvl > 0 && <path d={`M${x + w * (0.12 + i * 0.22)} ${y + 6} l-6 18 h${w * 0.12 + 12} l-6 -18 z`} fill="#fff6c8" opacity={0.12 * lvl / 100} />}
        </g>
      ))}
      <text x={x + 6} y={y + 20} fontSize={8.5} fill="#fff" fontWeight={700} fontFamily={SANS}>{id} {name}</text>
      <text x={x + 6} y={y + 40} fontSize={16} fill="#fff" fontFamily={MONO} fontWeight={600}>{fix(t, 1)}°</text>
      <Btn onPress={() => hmi.setpoint(p + 'SP')} label={`Set ${id} setpoint`}>
        <g className="v-hmi-line"><rect x={x + 64} y={y + 27} width={56} height={15} rx={2} fill="#1b252b" /><text x={x + 68} y={y + 38} fontSize={8.5} fill="#80d8ff" fontFamily={MONO}>SP {fix(sp, 1)} ✎</text></g>
      </Btn>
      <text x={x + 6} y={y + 54} fontSize={7} fill="#e6e9ec" fontFamily={MONO}>{fix(s.num(p + 'CFM'), 0)} cfm · {mode}{s.num(p + 'Reheat') > 1 ? ` · RH ${fix(s.num(p + 'Reheat'), 0)}%` : ''}</text>
      <text x={x + 6} y={y + 65} fontSize={7} fill="#e6e9ec" fontFamily={MONO}>CO₂ {fix(s.num(p + 'CO2'), 0)} · {lo ? `${fix(lo, 0)}–${fix(hi, 0)}°` : ''}</text>
      {/* people */}
      {Array.from({ length: Math.min(12, Math.ceil(people / 3)) }, (_, i) => (
        <g key={i} transform={`translate(${x + 8 + i * 10} ${y + h - 18})`}>
          <circle cx={3} cy={2} r={2.3} fill="#f1e2c6" /><rect x={0.5} y={5} width={5} height={8} rx={2} fill="#33495c" />
        </g>
      ))}
      <text x={x + w - 6} y={y + h - 6} fontSize={7} fill="#fff" textAnchor="end" fontFamily={MONO}>{people} ppl</text>
      <Btn onPress={() => hmi.write(p + 'Override', !ov, `${id} override`)} label={`${ov ? 'Cancel' : 'Start'} ${id} occupancy override`}>
        <rect x={x + w - 34} y={y + 8} width={28} height={13} rx={3} fill={ov ? '#ffb020' : '#2a2e33'} stroke="#111" />
        <text x={x + w - 20} y={y + 17.5} fontSize={7} fill={ov ? '#111' : '#cfd5da'} textAnchor="middle" fontWeight={700} fontFamily={SANS}>OVR</text>
      </Btn>
    </g>
  );
}

export default function BmsView({ s, hmi }) {
  const id = s.device.identity || {};
  const solar = s.num('WX_Solar');
  const day = clamp(solar / 600);
  const mode = s.num('BLD_Mode');
  const chState = s.num('CH1_State'), blrState = s.num('BLR1_State');
  const sky = `rgb(${Math.round(20 + 90 * day)},${Math.round(30 + 120 * day)},${Math.round(55 + 150 * day)})`;
  const minute = s.num('BLD_MinuteOfDay');
  const clock = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][s.num('BLD_DayOfWeek')] || '';
  const alarmText = s.tag('BLD_AlarmText');
  const held = s.device.stateHeld;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${id.model || 'BAS'} building, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <style>{'.v-btn:focus { outline: none } .v-btn:active { transform: translateY(1px) } .v-hmi-line:hover rect { fill: #24323a }'}</style>

      {/* sky and weather */}
      <rect x={8} y={8} width={700} height={150} rx={6} fill={sky} />
      {day > 0.02
        ? <circle cx={80 + 540 * clamp((minute - 360) / 840)} cy={70 - 40 * day} r={14} fill="#ffd95a" opacity={0.9} />
        : <circle cx={600} cy={40} r={9} fill="#e8eaed" opacity={0.8} />}
      <text x={20} y={26} fontSize={10} fill="#fff" fontWeight={700} fontFamily={SANS}>{s.device.description || 'Building'}</text>
      <text x={20} y={40} fontSize={9} fill="#e8eaed" fontFamily={MONO}>{dow} {clock} · OAT {fix(s.num('WX_OAT'), 1)}°F · RH {fix(s.num('WX_OARH'), 0)}% · WB {fix(s.num('WX_WetBulb'), 1)}° · {fix(solar, 0)} W/m²</text>

      {/* roof */}
      <rect x={30} y={150} width={660} height={8} fill="#4a4f55" />
      <Ahu s={s} hmi={hmi} n={1} x={50} y={64} />
      <Ahu s={s} hmi={hmi} n={2} x={300} y={64} />
      {/* cooling tower */}
      <g>
        <rect x={560} y={74} width={110} height={74} rx={3} fill="url(#rl-steel-v)" stroke="#5b6168" filter="url(#rl-shadow)" />
        <Vents x={566} y={110} w={98} n={6} gap={5} color="#4b5157" />
        <Fan x={615} y={86} r={18} run={s.bool('CT1_FanRunning')} speed={s.num('CT1_FanSpeed')} />
        {s.bool('CWP1_Running') && Array.from({ length: 4 }, (_, i) => <circle key={i} cx={590 + i * 16} cy={70} r={4} fill="#fff" opacity={0.35} className="v-pulse" style={{ animationDelay: `${i * 0.2}s` }} />)}
        <text x={615} y={142} fontSize={7} fill="#1d2125" textAnchor="middle" fontFamily={MONO}>CWS {fix(s.num('CT1_CWS'), 1)} fan {fix(s.num('CT1_FanSpeed'), 0)}%</text>
        {s.active.some(a => a.id === 'CT1_FAN_FAIL') && <text x={615} y={132} fontSize={7} fill="#c8423a" textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>VFD FAULT</text>}
      </g>

      {/* building section: floor 2 (AHU-1) and floor 1 (AHU-2) */}
      <rect x={30} y={158} width={660} height={330} fill="#1b1f23" stroke="#3a3f45" />
      {ZONES.slice(0, 4).map(([zid, name], i) => <Zone key={zid} s={s} hmi={hmi} id={zid} name={name} x={34 + i * 164} y={162} w={160} h={156} />)}
      <rect x={30} y={320} width={660} height={6} fill="#4a4f55" />
      {ZONES.slice(4).map(([zid, name], i) => <Zone key={zid} s={s} hmi={hmi} id={zid} name={name} x={34 + i * 164} y={328} w={160} h={156} />)}

      {/* plant room */}
      <rect x={30} y={492} width={660} height={140} rx={4} fill="#22262b" stroke="#3a3f45" />
      <text x={40} y={506} fontSize={9} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>Central plant</text>
      <Btn onPress={() => hmi.setpoint('SP_CHWS')} label="Set chilled water supply setpoint">
        <rect x={44} y={514} width={180} height={70} rx={8} fill={chState === 3 ? '#6b1d1a' : '#2f5f8a'} filter="url(#rl-shadow)" />
        <rect x={52} y={522} width={164} height={8} rx={3} fill="#fff" opacity=".12" />
        <text x={52} y={544} fontSize={9} fill="#fff" fontWeight={700} fontFamily={SANS}>CHILLER-1 · {s.tag('CH1_StateText') || ''}</text>
        <text x={52} y={558} fontSize={8} fill="#e8eaed" fontFamily={MONO}>CHWS {fix(s.num('CH1_CHWS'), 1)} <tspan fill="#80d8ff">SP {fix(s.num('SP_CHWS'), 0)}✎</tspan> R {fix(s.num('CH1_CHWR'), 1)}</text>
        <text x={52} y={572} fontSize={8} fill="#e8eaed" fontFamily={MONO}>{fix(s.num('CH1_Tons'), 0)} t · {fix(s.num('CH1_KW'), 0)} kW · {fix(s.num('CH1_KWPerTon'), 2)} kW/t</text>
      </Btn>
      <Pump x={258} y={530} run={s.bool('CHWP1_Running')} fault={s.active.some(a => a.id === 'CHWP1_FAIL')} label={`CHWP ${fix(s.num('CHWP1_Speed'), 0)}%`} />
      <Pump x={258} y={572} run={s.bool('CWP1_Running')} label="CWP" />
      <Btn onPress={() => hmi.setpoint('SP_HWSMax')} label="Set hot water reset maximum">
        <rect x={300} y={514} width={170} height={70} rx={8} fill={blrState === 3 ? '#6b1d1a' : '#7a3b22'} filter="url(#rl-shadow)" />
        <text x={308} y={530} fontSize={9} fill="#fff" fontWeight={700} fontFamily={SANS}>BOILER-1 · {s.tag('BLR1_StateText') || ''}</text>
        <text x={308} y={544} fontSize={8} fill="#e8eaed" fontFamily={MONO}>HWS {fix(s.num('BLR1_HWS'), 0)} <tspan fill="#80d8ff">SP {fix(s.num('BLR1_HWSSP'), 0)}✎</tspan></text>
        <text x={308} y={558} fontSize={8} fill="#e8eaed" fontFamily={MONO}>fire {fix(s.num('BLR1_FiringRate'), 0)}% · {fix(s.num('BLR1_GasCFH'), 0)} cfh</text>
        {s.bool('BLR1_Firing') && [0, 1, 2].map(i => <path key={i} d={`M${420 + i * 12} 580 q4 -14 0 -20 q-4 6 0 20`} fill="#ffb020" className="v-flicker" style={{ animationDelay: `${i * 0.08}s` }} />)}
      </Btn>
      <Pump x={500} y={540} run={s.bool('HWP1_Running')} label="HWP" />
      <Readout x={530} y={514} w={150} label="Cooling / heating load" value={`${fix(s.num('CH1_Tons') || (s.num('AHU1_CoolingTons') + s.num('AHU2_CoolingTons')), 0)} t · ${fix(s.num('BLR1_LoadMBH'), 0)}`} unit="MBH" />
      <Readout x={530} y={550} w={150} label="Tower makeup" value={fix(s.num('CT1_MakeupGPM'), 1)} unit="gpm" />
      <Readout x={44} y={592} w={200} label="Chilled water flow" value={fix(s.num('CHW_GPM'), 0)} unit="gpm" />
      <Readout x={300} y={592} w={170} label="Hot water flow" value={fix(s.num('HW_GPM'), 0)} unit="gpm" />

      {/* controller cabinet */}
      <g>
        <rect x={716} y={8} width={276} height={624} rx={6} fill="#d6d9dc" filter="url(#rl-plastic)" stroke="#9aa0a6" />
        {[[724, 16], [984, 16], [724, 624], [984, 624]].map(([sx, sy]) => <Screw key={sx + '-' + sy} x={sx} y={sy} />)}
        <text x={730} y={34} fontSize={10} fill="#1d2125" fontWeight={700} fontFamily={SANS}>{id.model || 'Building controller'}</text>
        <text x={730} y={46} fontSize={7.5} fill="#3a3f45" fontFamily={MONO}>{s.device.name} · fw {id.firmware || ''}</text>
        <LedRow x={736} y={62} horizontal gap={44} items={[
          { label: 'PWR', color: 'green', mode: led(s.powered) },
          { label: 'RUN', color: 'green', mode: led(s.running) },
          { label: 'COMM', color: 'yellow', mode: s.comm.rate > 0 ? 'flicker' : led(s.comm.clients > 0) },
          { label: 'ALARM', color: 'red', mode: s.alarm === 'new' ? 'blink' : led(!!s.alarm) },
          { label: 'FAULT', color: 'red', mode: led(!!s.fault) }
        ]} labelColor="#1d2125" />
        <Rj45 x={736} y={84} link={s.linkUp} act={s.comm.rate > 0} label="ETH1 502/4840" labelColor="#1d2125" />
        <Rj45 x={790} y={84} link={false} label="ETH2" labelColor="#1d2125" />
        <StackLight x={956} y={18} stack={s.stack} w={18} seg={16} />
        <Display x={730} y={112} w={190} h={20} text={MODES[mode] || ''} chars={16} color={mode === 5 ? '#ff5a2a' : '#7dff9a'} bg="#06140a" fontSize={11} />
        <text x={730} y={146} fontSize={8} fill="#1d2125" fontFamily={SANS}>{held ? `Held: ${s.state}` : 'Schedule (auto)'} · occ {fix(s.num('SP_OccStartMin') / 60, 1)}–{fix(s.num('SP_OccEndMin') / 60, 1)} h</text>
        {[['AUTO', () => hmi.command('start'), !held], ['OCC', () => hmi.hold('Occupied'), held && s.state === 'Occupied'], ['UNOCC', () => hmi.hold('Unoccupied'), held && s.state === 'Unoccupied'], ['ACK', () => hmi.write('CMD_AlarmAck', true, 'Alarm acknowledge'), false], ['RESET', () => hmi.reset(), false]].map(([label, fn, on], i) => (
          <Btn key={label} onPress={fn} label={label === 'AUTO' ? 'Release to the schedule' : label === 'OCC' ? 'Hold occupied' : label === 'UNOCC' ? 'Hold unoccupied' : label === 'ACK' ? 'Acknowledge alarms' : 'Reset alarms'}>
            <rect x={730 + i * 42} y={154} width={38} height={20} rx={4} fill={on ? '#3f9c5a' : '#3a3f45'} stroke="#111" />
            <text x={749 + i * 42} y={167} fontSize={8} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{label}</text>
          </Btn>
        ))}
        <rect x={730} y={184} width={250} height={22} rx={3} fill="#0d1013" />
        <text x={736} y={199} fontSize={8} fill={s.alarm ? '#ff8a80' : '#7a8a90'} className={s.alarm === 'new' ? 'v-blink' : undefined} fontFamily={SANS}>{s.alarm ? `! ${String(alarmText || '').slice(0, 44)}` : 'No active alarms'}</text>

        <text x={730} y={226} fontSize={9} fill="#1d2125" fontWeight={700} fontFamily={SANS}>Metering</text>
        <Readout x={730} y={232} w={120} label="Electric demand" value={fix(s.num('EM_KW'), 0)} unit="kW" />
        <Readout x={858} y={232} w={120} label="15-min / peak today" value={`${fix(s.num('EM_DemandKW'), 0)}/${fix(s.num('EM_PeakKW'), 0)}`} unit="kW" />
        <Readout x={730} y={268} w={120} label="Energy today" value={fix(s.num('EM_KWhToday'), 0)} unit="kWh" />
        <Readout x={858} y={268} w={120} label="Main meter" value={String(s.num('EM_KWh'))} unit="kWh" />
        <Readout x={730} y={304} w={120} label="HVAC / lights / plug" value={`${fix(s.num('EM_HVACKW'), 0)}/${fix(s.num('EM_LightingKW'), 0)}/${fix(s.num('EM_PlugKW'), 0)}`} />
        <Readout x={858} y={304} w={120} label="PF · current" value={`${fix(s.num('EM_PF'), 2)} · ${fix(s.num('EM_Amps'), 0)}`} unit="A" />
        <Readout x={730} y={340} w={120} label="Domestic water" value={fix(s.num('WM_DomGPM'), 1)} unit="gpm" />
        <Readout x={858} y={340} w={120} label="Water today" value={fix(s.num('WM_GalToday'), 0)} unit="gal" />
        <Readout x={730} y={376} w={120} label="Gas" value={fix(s.num('GM_CFH'), 0)} unit="cfh" />
        <Readout x={858} y={376} w={120} label="Gas today" value={fix(s.num('GM_ThermsToday'), 1)} unit="therm" />

        <text x={730} y={428} fontSize={9} fill="#1d2125" fontWeight={700} fontFamily={SANS}>Building</text>
        <Readout x={730} y={434} w={120} label="Avg zone temp" value={fix(s.num('BLD_AvgZoneTemp'), 1)} unit="°F" />
        <Readout x={858} y={434} w={120} label="People · zones occ." value={`${s.num('BLD_People')} · ${s.num('BLD_OccupiedZones')}`} />
        <Readout x={730} y={470} w={120} label="AHU-1 static" value={fix(s.num('AHU1_DuctStatic'), 2)} unit="inWC" />
        <Readout x={858} y={470} w={120} label="AHU-2 static" value={fix(s.num('AHU2_DuctStatic'), 2)} unit="inWC" />
        <Readout x={730} y={506} w={120} label="Exterior lights" value={s.bool('LTEXT_On') ? `${fix(s.num('LTEXT_Level'), 0)}%` : 'OFF'} tone={s.bool('LTEXT_On') ? undefined : 'warn'} />
        <Readout x={858} y={506} w={120} label="Economizer 1 · 2" value={`${s.bool('AHU1_Economizer') ? 'ON' : 'off'} · ${s.bool('AHU2_Economizer') ? 'ON' : 'off'}`} />
        <text x={730} y={562} fontSize={7} fill="#3a3f45" fontFamily={SANS}>Zone colours: blue below the heating setpoint,</text>
        <text x={730} y={572} fontSize={7} fill="#3a3f45" fontFamily={SANS}>green in band, amber / red above cooling.</text>
        <text x={730} y={582} fontSize={7} fill="#3a3f45" fontFamily={SANS}>Tap a blue value to change it; OVR = override.</text>
        <Led x={736} y={604} color="green" mode={led(s.bool('BLD_Occupied'))} title="Occupied" />
        <text x={744} y={607} fontSize={7} fill="#1d2125" fontFamily={SANS}>Occupied</text>
        <Led x={806} y={604} color="red" mode={led(s.bool('BLD_FireAlarm'), s.bool('BLD_FireAlarm'))} title="Fire alarm input" />
        <text x={814} y={607} fontSize={7} fill="#1d2125" fontFamily={SANS}>Fire alarm</text>
      </g>
      {!s.powered && <rect x={8} y={8} width={984} height={624} fill="#000" opacity={0.55} />}
    </svg>
  );
}
