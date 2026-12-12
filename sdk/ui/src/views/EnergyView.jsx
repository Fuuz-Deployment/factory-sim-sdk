/*
 * EnergyView.jsx — the modbus-energy simulator, drawn by preset (original line art, no vendor marks):
 *
 *   gateway preset (Link150 + PM5560 meters)  an LV switchboard lineup: the incomer section with its air circuit
 *     breaker (trip-unit LCD with the live phase currents) and the main meter, feeder sections with moulded-case
 *     breakers and panel meters, and the metering / comms compartment with the DIN-rail gateway, 24 V supply and
 *     VT fuses. Each meter's backlit LCD cycles Volts / Amps / Power / Energy / Demand from its live tags; its keys
 *     page by hand (local), and RST PK writes the peak demand back to the present demand. The 24 V MCB switches
 *     the gateway (hmi.power).
 *   drive preset (ACS880 + FENA-21)           a drive cabinet with its door keypad and disconnect, the control
 *     panel enlarged (live speed, current, torque, status), and the motor whose fan turns at the live speed.
 *     START / STOP / RESET write the control word (0x047F / 0x047E, reset = bit 7 rising edge 0x04FE → 0x047E);
 *     the arrow keys trim speed reference REF1 (20000 = speed scaling 46.01); the disconnect is hmi.power.
 */
import React, { useEffect, useState } from 'react';
import { ViewStyles, RealDefs, Led, Rj45, Screw, Vents, DinRail, Duct, Wires, PatchCable, Readout, fix } from './parts.jsx';
import { led } from './signals.js';
import { Btn } from './panel.jsx';

const W = 1000;
const FONT = 'Roboto, sans-serif', MONO = '"Roboto Mono", ui-monospace, monospace';

function useTick(ms) {
  const [t, setT] = useState(0);
  useEffect(() => { const iv = setInterval(() => setT(v => v + 1), ms); return () => clearInterval(iv); }, [ms]);
  return t;
}
const n = v => (Number.isFinite(+v) ? +v : 0);
const big = (v, d = 0) => (Number.isFinite(+v) ? (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');

export default function EnergyView({ s, hmi, state }) {
  const tags = state.tags || [];
  const drive = tags.some(t => t.id === 'DriveCw') || /acs|fena|drive/i.test(s.device.preset || '');
  return drive ? <DriveScene s={s} hmi={hmi} state={state} /> : <Switchboard s={s} hmi={hmi} state={state} />;
}

function Svg({ h, label, children }) {
  return (
    <svg viewBox={`0 0 ${W} ${h}`} width="100%" role="group" aria-label={label} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="en-sheet" x1="0" x2="1"><stop offset="0" stopColor="#dfe1e3" /><stop offset=".55" stopColor="#d1d4d7" /><stop offset="1" stopColor="#bcc0c4" /></linearGradient>
        <linearGradient id="en-sheet-d" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#c9ccd0" /><stop offset="1" stopColor="#aeb2b6" /></linearGradient>
        <linearGradient id="en-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5b6066" /><stop offset="1" stopColor="#3a3e43" /></linearGradient>
        <linearGradient id="en-black" x1="0" x2="1"><stop offset="0" stopColor="#3e4247" /><stop offset=".1" stopColor="#2d3034" /><stop offset=".9" stopColor="#24272a" /><stop offset="1" stopColor="#17191b" /></linearGradient>
        <linearGradient id="en-bezel" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3a3d42" /><stop offset="1" stopColor="#1f2124" /></linearGradient>
        <linearGradient id="en-lcd" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#e4f4e6" /><stop offset=".6" stopColor="#c7e3cf" /><stop offset="1" stopColor="#a9cdb5" /></linearGradient>
        <linearGradient id="en-lcd-b" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#f4f8fb" /><stop offset=".7" stopColor="#dfe8ef" /><stop offset="1" stopColor="#c6d3dd" /></linearGradient>
        <linearGradient id="en-key" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#6b7076" /><stop offset="1" stopColor="#40444a" /></linearGradient>
        <linearGradient id="en-copper" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f0b48a" /><stop offset=".5" stopColor="#c47a4a" /><stop offset="1" stopColor="#8e5330" /></linearGradient>
        <linearGradient id="en-cable" x1="0" x2="1"><stop offset="0" stopColor="#111" /><stop offset=".35" stopColor="#4a4d52" /><stop offset="1" stopColor="#0c0c0c" /></linearGradient>
        <linearGradient id="en-motor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#9aa7b4" /><stop offset=".25" stopColor="#d6dee6" /><stop offset=".55" stopColor="#7d8c9b" /><stop offset="1" stopColor="#4c5866" /></linearGradient>
        <linearGradient id="en-motor-d" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#6e7b88" /><stop offset=".3" stopColor="#a9b5c1" /><stop offset="1" stopColor="#3c4652" /></linearGradient>
        <radialGradient id="en-cowl" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#c3ccd5" /><stop offset=".7" stopColor="#7c8996" /><stop offset="1" stopColor="#4a5561" /></radialGradient>
        <radialGradient id="en-knob" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#ff8a80" /><stop offset=".45" stopColor="#d32f2f" /><stop offset="1" stopColor="#7f1414" /></radialGradient>
        <radialGradient id="en-yellow" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#fff176" /><stop offset=".7" stopColor="#f5c400" /><stop offset="1" stopColor="#b38f00" /></radialGradient>
        <pattern id="en-mesh" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#1a1c1f" /><circle cx="2.5" cy="2.5" r="1.5" fill="#55595e" /></pattern>
        <pattern id="en-louver" width="8" height="5" patternUnits="userSpaceOnUse"><rect width="8" height="5" fill="#a9adb2" /><rect y="1" width="8" height="2" fill="#3b3f44" /></pattern>
      </defs>
      {children}
    </svg>
  );
}

/* ───────────────────────────── switchboard (Link150 + PM5560) ───────────────────────────── */

function meterList(state) {
  const by = new Map(state.tags.map(t => [t.id, t]));
  const out = [];
  for (const t of state.tags) {
    const m = /^(.+)Kw$/.exec(t.id);
    if (!m || !by.has(m[1] + 'Pf') || !by.has(m[1] + 'Vll')) { continue; }
    const p = m[1];
    out.push({ p, unit: t.address?.unit, name: String(by.get(p + 'Name')?.value || p), max: t.range?.max || 0 });
  }
  return { list: out.sort((a, b) => (a.unit ?? 99) - (b.unit ?? 99)), by };
}

const PAGES = [
  { key: 'V', title: 'Voltage L-L', rows: [['Vab', 'Vab', 'V', 1], ['Vbc', 'Vbc', 'V', 1], ['Vca', 'Vca', 'V', 1], ['Avg', 'Vll', 'V', 1]] },
  { key: 'A', title: 'Current', rows: [['Ia', 'Ia', 'A', 1], ['Ib', 'Ib', 'A', 1], ['Ic', 'Ic', 'A', 1], ['In', 'In', 'A', 1]] },
  { key: 'P', title: 'Power', rows: [['P', 'Kw', 'kW', 1], ['Q', 'Kvar', 'kVAR', 1], ['S', 'Kva', 'kVA', 1], ['PF', 'Pf', 'lag', 3]] },
  { key: 'E', title: 'Energy delivered', rows: [['kWh', 'KwhDel', '', 0], ['kVARh', 'KvarhDel', '', 0], ['kVAh', 'KvahDel', '', 0], ['f', 'Hz', 'Hz', 2]] },
  { key: 'D', title: 'Demand / THD', rows: [['Dmd', 'KwDem', 'kW', 1], ['Peak', 'KwDemPeak', 'kW', 1], ['THD I', 'ThdIa', '%', 1], ['THD V', 'ThdVan', '%', 2]] }
];

function Switchboard({ s, hmi, state }) {
  const { list, by } = meterList(state);
  const v = (p, k) => by.get(p + k)?.value;
  const tick = useTick(4000);
  const [manual, setManual] = useState({});
  const units = state.settings?.units || [];
  const present = u => units.find(x => x.unit === u)?.present !== false;
  const comm = s.powered && s.linkUp && s.comm.rate > 0;
  const uv = s.active.some(a => a.id === 'UNDERVOLTAGE');
  const dmd = s.active.some(a => a.id === 'DEMAND_PEAK');
  const main = list[0];
  const feeders = list.slice(1);
  const pageOf = (m, i) => manual[m.p] ?? (tick + i) % PAGES.length;
  const keys = (m, i) => ({
    prev: () => setManual(o => ({ ...o, [m.p]: (pageOf(m, i) + PAGES.length - 1) % PAGES.length })),
    next: () => setManual(o => ({ ...o, [m.p]: (pageOf(m, i) + 1) % PAGES.length })),
    auto: () => setManual(o => { const c = { ...o }; delete c[m.p]; return c; }),
    rst: () => {
      const t = by.get(m.p + 'KwDemPeak');
      if (t?.writable) { hmi.write(t.id, Math.round(n(v(m.p, 'KwDem')) * 100) / 100, `${m.name} peak demand reset`); }
    }
  });
  const meter = (m, i, x, y, sc) => (
    <PmMeter key={m.p} x={x} y={y} sc={sc} m={m} val={k => v(m.p, k)} page={pageOf(m, i)} auto={manual[m.p] === undefined} k={keys(m, i)}
      powered={s.powered && n(v(m.p, 'Vll')) > 20} present={present(m.unit)} comm={comm && present(m.unit)}
      alarm={(uv || (dmd && i === 0)) ? (s.alarm === 'new' ? 'blink' : 'on') : 'off'} />
  );
  const sec = [{ x: 20, w: 250 }, { x: 274, w: 228 }, { x: 506, w: 228 }, { x: 738, w: 242 }];
  const closed = main ? n(v(main.p, 'Vll')) > 50 : s.powered;
  const H = 640;
  return (
    <Svg h={H} label={`${s.device.name || 'Switchboard'}: LV switchboard with ${list.length} panel meters and the Modbus gateway, live`}>
      {/* floor and incoming supply cables */}
      <rect x={0} y={596} width={W} height={44} fill="url(#en-floor)" />
      <rect x={0} y={596} width={W} height={3} fill="#000" opacity=".25" />
      {[70, 120, 170, 220].map((cx, i) => (
        <g key={cx}>
          <rect x={cx - 9} y={0} width={18} height={34} fill="url(#en-cable)" />
          <rect x={cx - 12} y={26} width={24} height={8} rx={2} fill="#2a2c2f" />
          <text x={cx} y={14} fontSize={6} fill="#ddd" textAnchor="middle" fontFamily={FONT}>{['L1', 'L2', 'L3', 'N'][i]}</text>
        </g>
      ))}
      {/* the lineup */}
      {sec.map((c, i) => <Section key={i} {...c} />)}
      {/* section 1: incomer */}
      <NamePlate x={sec[0].x + sec[0].w / 2} y={92} text="MSB-1 · MAIN INCOMER" />
      {main && meter(main, 0, sec[0].x + 65, 104, 1)}
      {main && ['Van', 'Vbn', 'Vcn'].map((k, i) => {
        const on = s.powered && n(v(main.p, k)) > 100;
        return (
          <g key={k}>
            <circle cx={sec[0].x + 85 + i * 40} cy={252} r={10} fill="url(#rl-steel)" stroke="#6d737a" />
            <Led x={sec[0].x + 85 + i * 40} y={252} r={7} color="white" mode={on ? 'on' : 'off'} title={`${['L1', 'L2', 'L3'][i]} ${fix(v(main.p, k), 1)} V`} />
            <text x={sec[0].x + 85 + i * 40} y={273} fontSize={6.5} fill="#333" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{['L1', 'L2', 'L3'][i]}</text>
          </g>
        );
      })}
      <Acb x={sec[0].x + 30} y={300} closed={closed} cur={main ? [v(main.p, 'Ia'), v(main.p, 'Ib'), v(main.p, 'Ic'), v(main.p, 'In')] : []}
        kw={main ? v(main.p, 'Kw') : 0} powered={s.powered} alarm={uv} />

      {/* sections 2, 3: feeders, two cells each */}
      {[0, 1, 2, 3].map(ci => {
        const c = sec[1 + Math.floor(ci / 2)];
        const y0 = 84 + (ci % 2) * 254;
        const m = feeders[ci];
        const cx = c.x + c.w / 2;
        return (
          <g key={ci}>
            {ci % 2 === 1 && <rect x={c.x + 12} y={y0 - 4} width={c.w - 24} height={2} fill="#8b9096" />}
            {m ? meter(m, ci + 1, cx - 51, y0 + 8, 0.85) : <BlankMeter x={cx - 51} y={y0 + 8} />}
            <NamePlate x={cx} y={y0 + 124} text={m ? m.name : 'SPARE'} />
            <Mccb x={cx - 40} y={y0 + 136} on={!!m && s.powered && n(v(m.p, 'Vll')) > 50} rating={m ? (m.max > 300 ? '630 A' : m.max > 150 ? '400 A' : '250 A') : '250 A'}
              kw={m ? v(m.p, 'Kw') : null} />
          </g>
        );
      })}

      {/* section 4: metering and comms compartment (door removed) */}
      <CommsBay x={sec[3].x} w={sec[3].w} s={s} hmi={hmi} comm={comm} list={list} present={present} alarm={uv || dmd} />
    </Svg>
  );
}

function Section({ x, w }) {
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={30} width={w} height={566} rx={2} fill="url(#en-sheet)" filter="url(#rl-plastic)" /></g>
      {/* roof cover with louvres, plinth */}
      <rect x={x} y={30} width={w} height={44} fill="url(#en-sheet-d)" stroke="#8f9499" />
      <rect x={x + 20} y={40} width={w - 40} height={24} rx={2} fill="url(#en-louver)" opacity=".85" />
      <rect x={x} y={582} width={w} height={14} fill="#2b2e32" />
      <rect x={x} y={582} width={w} height={2} fill="#fff" opacity=".15" />
      {/* door */}
      <rect x={x + 6} y={78} width={w - 12} height={500} rx={2} fill="none" stroke="#8b9096" strokeWidth={1.4} />
      <rect x={x + 7} y={79} width={w - 14} height={2} fill="#fff" opacity=".55" />
      {[130, 520].map(y => <rect key={y} x={x + 3} y={y} width={6} height={26} rx={2} fill="url(#rl-steel-v)" stroke="#6d737a" />)}
      <g>
        <circle cx={x + w - 18} cy={330} r={7} fill="#2f3236" />
        <rect x={x + w - 20} y={321} width={4} height={18} rx={1.5} fill="#55595e" />
      </g>
      <rect x={x} y={30} width={w} height={566} fill="url(#rl-vignette)" opacity=".5" />
    </g>
  );
}

function NamePlate({ x, y, text }) {
  const w = Math.max(70, String(text).length * 5.2 + 14);
  return (
    <g filter="url(#rl-soft)">
      <rect x={x - w / 2} y={y - 8} width={w} height={13} rx={1.5} fill="#1b1d20" />
      <text x={x} y={y + 1.5} fontSize={7} fill="#f2f2f2" textAnchor="middle" fontWeight={700} letterSpacing={0.4} fontFamily={FONT}>{String(text).toUpperCase()}</text>
    </g>
  );
}

/* a 96 × 96 panel meter, drawn on a 120-unit grid and scaled */
function PmMeter({ x, y, sc, m, val, page, auto, k, powered, present, comm, alarm }) {
  const pg = PAGES[page];
  const kw = n(val('Kw'));
  const pct = m.max ? Math.max(0, Math.min(1, kw / m.max)) : 0;
  const key = (cx, label, fn, title) => (
    <Btn onPress={fn} label={title}>
      <rect x={cx - 9} y={88} width={18} height={9} rx={2} fill="#000" opacity=".5" transform="translate(0 0.8)" />
      <rect x={cx - 9} y={88} width={18} height={9} rx={2} fill="url(#en-key)" stroke="#191b1d" />
      <rect x={cx - 7.5} y={89} width={15} height={2.5} rx={1.2} fill="#fff" opacity=".18" />
      <text x={cx} y={94.6} fontSize={4} fill="#e6e6e6" textAnchor="middle" fontFamily={FONT}>{label}</text>
    </Btn>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${sc})`}>
      <title>{`${m.name} (unit ${m.unit ?? '—'}): ${pg.title}${auto ? ', pages cycle' : ', held'}`}</title>
      <g filter="url(#rl-shadow)"><rect x={0} y={0} width={120} height={120} rx={5} fill="url(#en-bezel)" filter="url(#rl-plastic)" /></g>
      <rect x={1.5} y={1.5} width={117} height={117} rx={4} fill="none" stroke="#fff" strokeOpacity=".12" />
      <rect x={10} y={10} width={100} height={72} rx={2} fill="#0b0c0d" />
      <rect x={13} y={13} width={94} height={66} rx={1} fill={powered ? 'url(#en-lcd)' : '#4e5651'} />
      {powered && (
        <g fontFamily={FONT}>
          <rect x={13} y={13} width={94} height={10} fill="#1d3426" opacity=".88" />
          <text x={16} y={20.5} fontSize={5.6} fill="#dff3e4" fontWeight={700}>{pg.title}</text>
          <text x={104} y={20.5} fontSize={4.2} fill="#a9d1b6" textAnchor="end">{m.name.slice(0, 16)}</text>
          {pg.rows.map(([label, tk, unit, d], i) => (
            <g key={label}>
              <text x={16} y={32 + i * 11} fontSize={5.8} fill="#2a4433" fontWeight={600}>{label}</text>
              <text x={93} y={33 + i * 11} fontSize={8.6} fill="#10231a" textAnchor="end" fontFamily={MONO} fontWeight={700}>{d === 0 ? big(val(tk), 0) : fix(val(tk), d)}</text>
              <text x={95} y={33 + i * 11} fontSize={4} fill="#2a4433">{unit}</text>
            </g>
          ))}
          <rect x={16} y={72.5} width={88} height={2.6} fill="#9fbfaa" />
          <rect x={16} y={72.5} width={88 * pct} height={2.6} fill="#1d3426" />
          {!present && <text x={60} y={69} fontSize={4.6} fill="#8e1b1b" textAnchor="middle" fontWeight={700}>RS-485 · NO POLL</text>}
          {!auto && <text x={104} y={69} fontSize={4} fill="#2a4433" textAnchor="end">HOLD</text>}
        </g>
      )}
      <path d="M13 13 h40 l-22 66 h-18 z" fill="#fff" opacity=".07" pointerEvents="none" />
      {key(27, '◀', k.prev, `${m.name}: previous page`)}
      {key(49, '▶', k.next, `${m.name}: next page`)}
      {key(71, auto ? 'AUTO' : 'HOLD', k.auto, `${m.name}: resume page cycling`)}
      {key(93, 'RST PK', k.rst, `${m.name}: reset peak demand (writes ${m.p}KwDemPeak)`)}
      <Led x={14} y={107} r={2.4} color="green" mode={powered && comm ? 'flicker' : 'off'} title="Communication (RS-485)" />
      <text x={19} y={109} fontSize={4} fill="#9aa0a6" fontFamily={FONT}>COM</text>
      <Led x={106} y={107} r={2.4} color="amber" mode={powered ? alarm : 'off'} title="Alarm" />
      <text x={101} y={109} fontSize={4} fill="#9aa0a6" textAnchor="end" fontFamily={FONT}>ALARM</text>
      <text x={60} y={110} fontSize={5} fill="#8b9096" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{String(val('Model') || 'PM5560')}</text>
    </g>
  );
}

function BlankMeter({ x, y }) {
  return (
    <g transform={`translate(${x} ${y}) scale(0.85)`}>
      <rect x={0} y={0} width={120} height={120} rx={4} fill="url(#en-sheet-d)" stroke="#8b9096" />
      {[[10, 10], [110, 10], [10, 110], [110, 110]].map(([a, b]) => <Screw key={a + '' + b} x={a} y={b} r={3} />)}
      <text x={60} y={63} fontSize={8} fill="#6d737a" textAnchor="middle" fontFamily={FONT}>blanking plate</text>
    </g>
  );
}

/* air circuit breaker, withdrawable, with its trip unit */
function Acb({ x, y, closed, cur, kw, powered, alarm }) {
  const w = 190, h = 262;
  return (
    <g>
      <rect x={x - 6} y={y - 6} width={w + 12} height={h + 12} rx={3} fill="#9ea3a8" stroke="#6d737a" />
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={4} fill="url(#en-black)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 14} y={y + 12} width={w - 28} height={h - 46} rx={3} fill="#34373b" stroke="#1b1d1f" />
      {/* trip unit */}
      <rect x={x + 22} y={y + 20} width={92} height={74} rx={3} fill="#e7e8e9" stroke="#8b9096" />
      <rect x={x + 28} y={y + 26} width={80} height={40} rx={1} fill="#0b0c0d" />
      <rect x={x + 30} y={y + 28} width={76} height={36} fill={powered && closed ? 'url(#en-lcd-b)' : '#5a6168'} />
      {powered && closed && (
        <g fontFamily={MONO}>
          {['I1', 'I2', 'I3', 'IN'].map((p, i) => (
            <g key={p}>
              <text x={x + 33} y={y + 36 + i * 8} fontSize={5.6} fill="#1b2a38" fontWeight={700} fontFamily={FONT}>{p}</text>
              <text x={x + 92} y={y + 36 + i * 8} fontSize={6.4} fill="#0e1a24" textAnchor="end" fontWeight={700}>{fix(cur[i], 0)}</text>
              <text x={x + 94} y={y + 36 + i * 8} fontSize={4.4} fill="#1b2a38">A</text>
            </g>
          ))}
        </g>
      )}
      {['Ir', 'tr', 'Isd', 'Ii'].map((t, i) => (
        <g key={t}>
          <circle cx={x + 36 + i * 20} cy={y + 76} r={5.5} fill="url(#rl-steel)" stroke="#6d737a" />
          <line x1={x + 36 + i * 20} y1={y + 76} x2={x + 36 + i * 20 + 3} y2={y + 72} stroke="#333" strokeWidth={1.2} />
          <text x={x + 36 + i * 20} y={y + 89} fontSize={4.6} fill="#333" textAnchor="middle" fontFamily={FONT}>{t}</text>
        </g>
      ))}
      <Led x={x + 104} y={y + 74} r={2.4} color="amber" mode={powered && alarm ? 'blink' : 'off'} title="Trip unit pre-alarm" />
      <Led x={x + 104} y={y + 84} r={2.4} color="green" mode={powered && closed ? 'blink' : 'off'} title="Trip unit ready" />
      {/* ON / OFF push buttons and indicators */}
      {[['O', 'PUSH OFF', '#c62828', x + 136, y + 34], ['I', 'PUSH ON', '#2e7d32', x + 136, y + 74]].map(([g, t, c, cx, cy]) => (
        <g key={g}>
          <title>{`${t}: local control (the simulator has no breaker point)`}</title>
          <circle cx={cx + 12} cy={cy + 1.5} r={13} fill="#000" opacity=".4" />
          <circle cx={cx + 12} cy={cy} r={13} fill="#1d1f21" stroke="#55595e" />
          <circle cx={cx + 12} cy={cy} r={10} fill={c} />
          <text x={cx + 12} y={cy + 4} fontSize={11} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{g}</text>
          <text x={cx + 12} y={cy + 21} fontSize={4.6} fill="#cfcfcf" textAnchor="middle" fontFamily={FONT}>{t}</text>
        </g>
      ))}
      {/* position windows */}
      <rect x={x + 26} y={y + 106} width={56} height={22} rx={2} fill="#141516" />
      <rect x={x + 29} y={y + 109} width={50} height={16} fill={closed ? '#c62828' : '#2e7d32'} />
      <text x={x + 54} y={y + 120} fontSize={7} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{closed ? 'I  CLOSED' : 'O  OPEN'}</text>
      <rect x={x + 92} y={y + 106} width={56} height={22} rx={2} fill="#141516" />
      <rect x={x + 95} y={y + 109} width={50} height={16} fill="#f5c400" />
      <text x={x + 120} y={y + 120} fontSize={6.4} fill="#222" textAnchor="middle" fontWeight={700} fontFamily={FONT}>CHARGED</text>
      {/* charging lever, rating label */}
      <rect x={x + 78} y={y + 140} width={30} height={64} rx={4} fill="#1d1f21" stroke="#4a4f55" />
      <rect x={x + 84} y={y + 146} width={18} height={50} rx={3} fill="url(#en-key)" />
      <rect x={x + 26} y={y + 140} width={44} height={64} rx={2} fill="#d9dbdd" />
      {['Iu 4000 A', 'Ue 480 V', 'Icu 65 kA', '50/60 Hz', 'IEC 60947-2'].map((t, i) => <text key={t} x={x + 29} y={y + 151 + i * 11} fontSize={5.4} fill="#333" fontFamily={FONT}>{t}</text>)}
      <rect x={x + 116} y={y + 140} width={38} height={64} rx={2} fill="#2a2c2f" />
      <text x={x + 135} y={y + 156} fontSize={5} fill="#cfcfcf" textAnchor="middle" fontFamily={FONT}>LOAD</text>
      <text x={x + 135} y={y + 172} fontSize={9} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{fix(kw, 0)}</text>
      <text x={x + 135} y={y + 184} fontSize={5} fill="#cfcfcf" textAnchor="middle" fontFamily={FONT}>kW</text>
      {/* racking: connected / test / disconnected */}
      <rect x={x + 14} y={y + h - 28} width={w - 28} height={18} rx={2} fill="#1a1b1d" />
      <circle cx={x + 32} cy={y + h - 19} r={6} fill="#0b0b0b" stroke="#55595e" />
      {['CONN', 'TEST', 'DISC'].map((t, i) => (
        <g key={t}>
          <rect x={x + 54 + i * 40} y={y + h - 25} width={34} height={12} rx={1} fill={i === 0 ? '#e7e8e9' : '#3a3d41'} />
          <text x={x + 71 + i * 40} y={y + h - 16.5} fontSize={5.6} fill={i === 0 ? '#1b1d1f' : '#8b9096'} textAnchor="middle" fontWeight={700} fontFamily={FONT}>{t}</text>
        </g>
      ))}
    </g>
  );
}

/* moulded-case feeder breaker with a toggle handle */
function Mccb({ x, y, on, rating, kw }) {
  const w = 80, h = 102;
  return (
    <g>
      <rect x={x - 10} y={y - 2} width={w + 20} height={h + 4} rx={2} fill="#bfc3c7" stroke="#8b9096" />
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={4} fill="url(#en-black)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 6} y={y + 6} width={w - 12} height={16} rx={2} fill="#3a3d41" />
      <text x={x + w / 2} y={y + 17} fontSize={6.5} fill="#e6e6e6" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{rating}</text>
      <rect x={x + w / 2 - 11} y={y + 30} width={22} height={44} rx={3} fill="#111" stroke="#3a3d41" />
      <g>
        <rect x={x + w / 2 - 8} y={on ? y + 32 : y + 52} width={16} height={20} rx={2} fill="url(#en-key)" stroke="#111" />
        <rect x={x + w / 2 - 6} y={(on ? y + 33 : y + 53)} width={12} height={4} rx={1} fill="#fff" opacity=".2" />
      </g>
      <text x={x + w / 2 + 16} y={y + 36} fontSize={6} fill="#cfcfcf" fontFamily={FONT}>I</text>
      <text x={x + w / 2 + 16} y={y + 72} fontSize={6} fill="#cfcfcf" fontFamily={FONT}>O</text>
      <rect x={x + 6} y={y + 80} width={w - 12} height={16} rx={1} fill={on ? '#c62828' : '#2e7d32'} opacity=".9" />
      <text x={x + w / 2} y={y + 91} fontSize={6} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{on ? `ON · ${fix(kw, 0)} kW` : 'OFF'}</text>
    </g>
  );
}

function CommsBay({ x, w, s, hmi, comm, list, present, alarm }) {
  const px = x + 12, py = 82, pw = w - 24, ph = 492;
  const gwX = px + 104, gwY = 132;
  const pwr = s.powered;
  return (
    <g>
      <NamePlate x={x + w / 2} y={92} text="METERING & COMMS" />
      <g filter="url(#rl-shadow)"><rect x={px} y={py + 14} width={pw} height={ph - 14} rx={2} fill="#c3c7cb" filter="url(#rl-zinc)" /></g>
      <rect x={px} y={py + 14} width={pw} height={ph - 14} fill="url(#rl-vignette)" />
      <Duct x={px + 6} y={py + 18} w={pw - 12} h={18} />
      <DinRail x={px + 6} y={178} w={pw - 12} />
      <DinRail x={px + 6} y={366} w={pw - 12} />
      <Duct x={px + 6} y={py + ph - 32} w={pw - 12} h={24} />

      {/* 24 V supply and its MCB (the MCB is the gateway's power) */}
      <g filter="url(#rl-soft)">
        <rect x={px + 10} y={132} width={48} height={110} rx={3} fill="#e8e9ea" filter="url(#rl-plastic)" stroke="#9ea3a8" />
        <Vents x={px + 16} y={140} w={36} n={6} gap={4} color="#9ea3a8" />
        <text x={px + 34} y={176} fontSize={6.4} fill="#333" textAnchor="middle" fontWeight={700} fontFamily={FONT}>24 V DC</text>
        <text x={px + 34} y={185} fontSize={5} fill="#555" textAnchor="middle" fontFamily={FONT}>2.5 A</text>
        <Led x={px + 22} y={200} r={2.4} color="green" mode={led(pwr)} title="DC OK" />
        <text x={px + 27} y={202} fontSize={4.6} fill="#333" fontFamily={FONT}>DC OK</text>
        {[0, 1, 2, 3].map(i => <circle key={i} cx={px + 18 + i * 10} cy={228} r={3} fill="url(#rl-steel)" stroke="#555" />)}
      </g>
      <Btn onPress={() => hmi.power(!pwr)} label={pwr ? 'Q24 gateway supply MCB: switch OFF (gateway power off)' : 'Q24 gateway supply MCB: switch ON'}>
        <g filter="url(#rl-soft)">
          <rect x={px + 64} y={140} width={28} height={96} rx={2} fill="#eceded" filter="url(#rl-plastic)" stroke="#9ea3a8" />
          <rect x={px + 70} y={170} width={16} height={34} rx={2} fill="#2a2c2f" />
          <rect x={px + 71} y={pwr ? 171 : 187} width={14} height={16} rx={2} fill={pwr ? '#c62828' : '#55595e'} />
          <text x={px + 78} y={154} fontSize={6} fill="#333" textAnchor="middle" fontWeight={700} fontFamily={FONT}>Q24</text>
          <text x={px + 78} y={162} fontSize={4.6} fill="#555" textAnchor="middle" fontFamily={FONT}>C2</text>
          <text x={px + 78} y={218} fontSize={5.6} fill={pwr ? '#c62828' : '#2e7d32'} textAnchor="middle" fontWeight={700} fontFamily={FONT}>{pwr ? 'I ON' : 'O OFF'}</text>
        </g>
      </Btn>

      {/* the gateway */}
      <g filter="url(#rl-shadow)">
        <rect x={gwX} y={gwY} width={56} height={118} rx={4} fill="url(#en-black)" filter="url(#rl-plastic)" />
      </g>
      <rect x={gwX + 3} y={gwY + 3} width={50} height={14} rx={2} fill="#1b1d1f" />
      <text x={gwX + 28} y={gwY + 12.5} fontSize={6} fill="#e6e6e6" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{String(s.device.identity?.model || 'Gateway').split(' ')[0]}</text>
      {[
        ['PWR', 'green', led(pwr)],
        ['STATUS', s.fault ? 'red' : 'green', pwr ? (s.fault === 'major' ? 'on' : s.fault ? 'blink' : 'on') : 'off'],
        ['485 TX', 'yellow', pwr && comm ? 'flicker' : 'off'],
        ['485 RX', 'yellow', pwr && comm && list.some(m => present(m.unit)) ? 'flicker' : 'off'],
        ['ETH', 'green', led(pwr && s.linkUp)]
      ].map(([l, c, mode], i) => (
        <g key={l}>
          <Led x={gwX + 10} y={gwY + 26 + i * 10} r={2.5} color={c} mode={mode} title={l} />
          <text x={gwX + 15} y={gwY + 28 + i * 10} fontSize={5} fill="#cfcfcf" fontFamily={FONT}>{l}</text>
        </g>
      ))}
      <Rj45 x={gwX + 8} y={gwY + 80} link={pwr && s.linkUp} act={pwr && s.comm.rate > 0} label="ETH1" />
      <Rj45 x={gwX + 30} y={gwY + 80} link={false} act={false} label="ETH2" />
      <PatchCable x={gwX + 17} y={gwY + 84} toX={gwX + 40} toY={py + 30} />
      {/* RS-485 terminal and the daisy chain out to the meters */}
      <rect x={gwX + 6} y={gwY + 104} width={44} height={10} rx={1} fill="#1d7a3a" />
      {[0, 1, 2, 3, 4].map(i => <circle key={i} cx={gwX + 11 + i * 8.5} cy={gwY + 109} r={2.4} fill="url(#rl-steel)" stroke="#333" />)}
      <Wires points={[[gwX + 11, gwY + 112], [gwX + 19.5, gwY + 112], [gwX + 28, gwY + 112]]} toY={py + ph - 30} colors={['#7b1fa2', '#e0e0e0', '#1b1b1b']} width={1.8} />

      {/* serial loop: one lamp per unit on the bus */}
      <rect x={px + 170} y={132} width={44} height={110} rx={3} fill="#2b2e32" filter="url(#rl-plastic)" />
      <text x={px + 192} y={142} fontSize={5} fill="#cfcfcf" textAnchor="middle" fontWeight={700} fontFamily={FONT}>RS-485 BUS</text>
      {list.slice(0, 6).map((m, i) => (
        <g key={m.p}>
          <Led x={px + 178} y={154 + i * 14} r={2.6} color={present(m.unit) ? 'green' : 'red'} mode={pwr ? (present(m.unit) ? (comm ? 'flicker' : 'on') : 'blink') : 'off'}
            title={`Unit ${m.unit}: ${m.name}${present(m.unit) ? '' : ' (not answering: 0B)'}`} />
          <text x={px + 184} y={156 + i * 14} fontSize={5} fill="#cfcfcf" fontFamily={FONT}>U{m.unit} {m.p.toUpperCase().slice(0, 5)}</text>
        </g>
      ))}

      {/* VT fuses, terminals for the meter voltage inputs, a door alarm lamp */}
      {['F1', 'F2', 'F3'].map((f, i) => (
        <g key={f} filter="url(#rl-soft)">
          <rect x={px + 12 + i * 24} y={320} width={20} height={100} rx={2} fill="#e8e9ea" filter="url(#rl-plastic)" stroke="#9ea3a8" />
          <rect x={px + 15 + i * 24} y={344} width={14} height={50} rx={2} fill="#2a2c2f" />
          <rect x={px + 17 + i * 24} y={352} width={10} height={6} rx={1} fill={pwr ? '#3ddc67' : '#1d3b25'} opacity=".85" />
          <text x={px + 22 + i * 24} y={334} fontSize={6} fill="#333" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{f}</text>
          <text x={px + 22 + i * 24} y={412} fontSize={4.6} fill="#555" textAnchor="middle" fontFamily={FONT}>2 A</text>
        </g>
      ))}
      {Array.from({ length: 12 }, (_, i) => (
        <g key={i}>
          <rect x={px + 92 + i * 9} y={330} width={8} height={80} rx={1} fill={i % 4 === 3 ? '#1f4ea8' : '#9ea3a8'} stroke="#55595e" strokeWidth={0.6} />
          <circle cx={px + 96 + i * 9} cy={342} r={2.2} fill="url(#rl-steel)" stroke="#555" />
          <circle cx={px + 96 + i * 9} cy={398} r={2.2} fill="url(#rl-steel)" stroke="#555" />
        </g>
      ))}
      <Wires points={Array.from({ length: 12 }, (_, i) => [px + 96 + i * 9, 400])} toY={py + ph - 30} width={1.5} sag={0.4}
        colors={['#1b1b1b', '#8d5524', '#7d7d7d', '#1f4ea8']} />
      <Wires points={[[px + 22, 420], [px + 46, 420], [px + 70, 420]]} toY={py + ph - 30} width={1.8} colors={['#1b1b1b', '#8d5524', '#7d7d7d']} />
      <g>
        <circle cx={x + w - 34} cy={460} r={12} fill="url(#rl-steel)" stroke="#6d737a" />
        <Led x={x + w - 34} y={460} r={8.5} color="amber" mode={pwr && alarm ? (s.alarm === 'new' ? 'blink' : 'on') : 'off'} title="Switchboard alarm (undervoltage / demand peak)" />
        <text x={x + w - 34} y={482} fontSize={6} fill="#333" textAnchor="middle" fontWeight={700} fontFamily={FONT}>ALARM</text>
      </g>
      <text x={px + 10} y={466} fontSize={6} fill="#333" fontFamily={MONO}>{s.device.identity?.serial || ''}</text>
      <text x={px + 10} y={476} fontSize={6} fill="#333" fontFamily={MONO}>FW {s.device.identity?.firmware || ''}</text>
      <text x={px + 10} y={486} fontSize={6} fill="#333" fontFamily={MONO}>{s.comm.clients} client{s.comm.clients === 1 ? '' : 's'} · {fix(s.comm.rate, 1)} req/s</text>
    </g>
  );
}

/* ───────────────────────────── drive (ACS880 + FENA-21) ───────────────────────────── */

const CW_STOP = 0x047E, CW_RUN = 0x047F, CW_RESET = 0x04FE;

function driveTags(s, state) {
  const t = id => (state.tags || []).find(x => x.id === id);
  const scaling = s.num('DriveSpeedScaling') || 1800;
  const sw = s.num('DriveSw'), cw = s.num('DriveCw');
  const speed = s.num('DriveSpeed');
  const ref = (s.num('DriveRef1') / 20000) * scaling;
  const code = s.num('DriveFault');
  const tripped = !!(sw & 0x08) || code !== 0;
  const running = s.powered && (s.bool('DriveRunning') || !!(sw & 0x04)) && !tripped;
  const fault = tripped ? (s.active.find(a => /^F\w+/.test(a.id)) || (state.alarms.catalog || []).find(a => a.id === `F${code.toString(16).toUpperCase()}`)) : null;
  return {
    scaling, sw, cw, speed, ref, tripped, running, code, fault,
    warn: !!(sw & 0x80), remote: !!(sw & 0x200), atSp: !!(sw & 0x100),
    cur: s.num('DriveCurrent'), torque: s.num('DriveTorque'), kw: s.num('DrivePower'), hz: s.num('DriveFreq'),
    dcv: s.num('DriveDcV'), outv: s.num('DriveOutV'), inv: s.num('DriveInvTemp'), amb: s.num('DriveAmbient'), board: s.num('DriveBoardTemp'),
    kwh: s.num('DriveKwhTotal'), cwTag: t('DriveCw'), refTag: t('DriveRef1')
  };
}

function DriveScene({ s, hmi, state }) {
  const d = driveTags(s, state);
  const id = s.device.identity || {};
  const cw = v => d.cwTag && hmi.write(d.cwTag.id, v, `Control word 0x${v.toString(16).toUpperCase().padStart(4, '0')}`);
  const act = {
    start: () => cw(CW_RUN),
    stop: () => cw(CW_STOP),
    reset: async () => { await cw(CW_RESET); await cw(CW_STOP); hmi.reset(); },
    trim: drpm => {
      if (!d.refTag) { return; }
      const rpm = Math.max(-d.scaling, Math.min(d.scaling, Math.round((d.ref + drpm) / 10) * 10));
      hmi.write(d.refTag.id, Math.round((rpm / d.scaling) * 20000), `Speed reference ${rpm} rpm`);
    }
  };
  const H = 600;
  const status = !s.powered ? '' : d.tripped ? 'Faulted' : d.running ? (Math.abs(d.speed - d.ref) < 8 ? 'Running' : Math.abs(d.speed) < Math.abs(d.ref) ? 'Accelerating' : 'Decelerating')
    : Math.abs(d.speed) > 5 ? 'Stopping' : (d.cw & 1) ? 'Ready' : 'Stopped';
  return (
    <Svg h={H} label={`${id.model || 'Drive'} drive cabinet, control panel and motor, live`}>
      <rect x={0} y={556} width={W} height={44} fill="url(#en-floor)" />
      <rect x={0} y={556} width={W} height={3} fill="#000" opacity=".25" />
      <Cabinet s={s} d={d} hmi={hmi} id={id} status={status} />
      {/* callout from the door keypad to the enlarged panel */}
      <path d="M216 150 L360 70 M216 228 L360 520" stroke="#6d737a" strokeDasharray="4 4" fill="none" />
      <Keypad x={360} y={40} s={s} d={d} act={act} status={status} />
      <Motor s={s} d={d} />
    </Svg>
  );
}

function Cabinet({ s, d, hmi, id, status }) {
  const x = 20, y = 20, w = 300, h = 536;
  const fanOn = s.powered && (d.running || d.inv > 45);
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={3} fill="url(#en-sheet)" filter="url(#rl-plastic)" /></g>
      <rect x={x} y={y + h - 22} width={w} height={22} fill="#2b2e32" />
      <rect x={x + 8} y={y + 8} width={w - 16} height={h - 38} rx={2} fill="none" stroke="#8b9096" strokeWidth={1.4} />
      <rect x={x + 9} y={y + 9} width={w - 18} height={2} fill="#fff" opacity=".55" />
      {/* top and bottom air grilles; the cabinet fan behind the lower one */}
      <rect x={x + 40} y={y + 26} width={w - 80} height={54} rx={3} fill="url(#en-mesh)" stroke="#6d737a" />
      <g>
        <rect x={x + 60} y={y + 410} width={w - 120} height={96} rx={3} fill="#1a1c1f" />
        <g className={'v-spin' + (fanOn ? '' : ' v-paused')} style={{ '--v-dur': d.running ? '.35s' : '1.2s' }}>
          <circle cx={x + w / 2} cy={y + 458} r={40} fill="#202225" />
          {Array.from({ length: 7 }, (_, i) => (
            <path key={i} d={`M${x + w / 2} ${y + 458} q 14 -30 4 -38 q -10 6 -10 38 z`} fill="#4a4f55" transform={`rotate(${i * 51.4} ${x + w / 2} ${y + 458})`} />
          ))}
          <circle cx={x + w / 2} cy={y + 458} r={8} fill="url(#rl-steel)" />
        </g>
        <rect x={x + 60} y={y + 410} width={w - 120} height={96} rx={3} fill="url(#en-mesh)" opacity=".72" stroke="#6d737a" />
      </g>
      {/* keypad holder with a small copy of the panel */}
      <rect x={x + 108} y={y + 112} width={84} height={120} rx={6} fill="#2b2e32" />
      <g transform={`translate(${x + 113} ${y + 117}) scale(0.28)`}><KeypadBody s={s} d={d} status={status} mini /></g>
      {/* main switch-disconnector: hmi.power */}
      <Btn onPress={() => hmi.power(!s.powered)} label={s.powered ? 'Main disconnect: switch OFF (drive power off)' : 'Main disconnect: switch ON'}>
        <rect x={x + 112} y={y + 262} width={76} height={92} rx={4} fill="url(#en-yellow)" stroke="#a8890a" />
        <text x={x + 150} y={y + 274} fontSize={6} fill="#3a2f00" textAnchor="middle" fontWeight={700} fontFamily={FONT}>MAIN SWITCH</text>
        <circle cx={x + 150} cy={y + 310} r={26} fill="#000" opacity=".25" />
        <circle cx={x + 150} cy={y + 308} r={25} fill="url(#en-knob)" stroke="#6f0f0f" />
        <rect x={x + 144} y={y + 280} width={12} height={56} rx={5} fill="url(#en-knob)" stroke="#6f0f0f"
          transform={`rotate(${s.powered ? 0 : -90} ${x + 150} ${y + 308})`} />
        <text x={x + 120} y={y + 346} fontSize={7} fill="#3a2f00" fontWeight={700} fontFamily={FONT}>O</text>
        <text x={x + 176} y={y + 346} fontSize={7} fill="#3a2f00" fontWeight={700} fontFamily={FONT}>I</text>
      </Btn>
      {/* door handle, rating plate, warning label (original symbol) */}
      <rect x={x + w - 26} y={y + 220} width={10} height={90} rx={4} fill="url(#rl-steel-v)" stroke="#6d737a" filter="url(#rl-soft)" />
      <rect x={x + 22} y={y + 112} width={74} height={56} rx={2} fill="#e9eaeb" stroke="#9ea3a8" />
      {[String(id.model || '').split(' + ')[0], `${fix(d.scaling, 0)} rpm max`, 'U1 3~ 480 V', 'I2 45 A', `SN ${id.serial || ''}`].map((t, i) => (
        <text key={i} x={x + 26} y={y + 122 + i * 10} fontSize={5.2} fill="#333" fontFamily={FONT}>{t}</text>
      ))}
      <path d={`M${x + 59} ${y + 184} l18 32 h-36 z`} fill="#f5c400" stroke="#222" strokeWidth={1.5} />
      <path d={`M${x + 61} ${y + 192} l-5 10 h5 l-3 9 l8 -12 h-5 l3 -7 z`} fill="#222" />
      <text x={x + 59} y={y + 230} fontSize={5} fill="#333" textAnchor="middle" fontFamily={FONT}>DC LINK: WAIT 5 MIN</text>
      <NamePlate x={x + w / 2} y={y + 384} text={s.device.name || 'Drive'} />
      <text x={x + w / 2} y={y + 400} fontSize={6.4} fill="#555" textAnchor="middle" fontFamily={FONT}>{s.device.description || ''}</text>
      {/* output cable down into the floor trench */}
      <rect x={x + w - 70} y={y + h} width={60} height={8} fill="#24272a" />
      <rect x={x + w - 46} y={y + h - 22} width={12} height={30} fill="url(#en-cable)" />
    </g>
  );
}

/* the control panel, drawn on a 260 × 480 grid */
function KeypadBody({ s, d, status, act, mini }) {
  const on = s.powered;
  const ledColor = d.tripped ? 'red' : 'green';
  const ledMode = !on ? 'off' : d.tripped || d.warn ? 'blink' : 'on';
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const pct = (v, max) => Math.max(0, Math.min(1, Math.abs(v) / max));
  const rows = [
    ['Motor speed used', fix(d.speed, 1), 'rpm', pct(d.speed, d.scaling)],
    ['Motor current', fix(d.cur, 2), 'A', pct(d.cur, 45)],
    ['Motor torque', fix(d.torque, 1), '%', pct(d.torque, 100)]
  ];
  const key = (kx, ky, kw, kh, body, fn, title, fill = 'url(#en-key)') => {
    const g = (
      <g>
        <rect x={kx} y={ky + 2} width={kw} height={kh} rx={7} fill="#000" opacity=".5" />
        <rect x={kx} y={ky} width={kw} height={kh} rx={7} fill={fill} stroke="#141516" />
        <rect x={kx + 3} y={ky + 2} width={kw - 6} height={kh * 0.3} rx={5} fill="#fff" opacity=".14" />
        {body}
      </g>
    );
    return fn && !mini ? <Btn key={title} onPress={fn} label={title}>{g}</Btn> : <g key={title}><title>{title}</title>{g}</g>;
  };
  return (
    <g>
      <g filter={mini ? undefined : 'url(#rl-shadow)'}><rect x={0} y={0} width={260} height={480} rx={22} fill="url(#en-black)" filter="url(#rl-plastic)" /></g>
      <rect x={3} y={3} width={254} height={474} rx={20} fill="none" stroke="#fff" strokeOpacity=".1" />
      {/* status LED */}
      <Led x={130} y={20} r={4.5} color={ledColor} mode={ledMode} title={d.tripped ? 'Fault' : d.running ? 'Running' : 'Ready / stopped'} />
      {/* LCD */}
      <rect x={14} y={34} width={232} height={196} rx={6} fill="#0a0b0c" />
      <rect x={20} y={40} width={220} height={184} rx={2} fill={on ? 'url(#en-lcd-b)' : '#3f4549'} />
      {on && (
        <g fontFamily={FONT}>
          <rect x={20} y={40} width={220} height={22} fill={d.tripped ? '#8e1b1b' : '#26323d'} />
          <text x={26} y={55} fontSize={10} fill="#fff" fontWeight={700}>{d.remote ? 'Remote' : 'Local'}</text>
          <text x={82} y={56} fontSize={13} fill="#fff">{d.ref < 0 ? '↺' : '↻'}</text>
          <text x={100} y={55} fontSize={10} fill="#fff" className={d.tripped ? 'v-blink' : undefined}>{status}</text>
          <text x={234} y={55} fontSize={10} fill="#fff" textAnchor="end" fontFamily={MONO}>{fix(d.ref, 1)} rpm</text>
          {d.tripped ? (
            <g>
              <text x={130} y={102} fontSize={14} fill="#8e1b1b" textAnchor="middle" fontWeight={700}>FAULT {d.code ? d.code.toString(16).toUpperCase() : ''}</text>
              <text x={130} y={124} fontSize={11} fill="#1b2a38" textAnchor="middle">{d.fault?.text || 'Drive tripped'}</text>
              <text x={130} y={150} fontSize={9} fill="#3b4b5a" textAnchor="middle">Press Reset (bit 7 of the control word)</text>
              <text x={130} y={168} fontSize={9} fill="#3b4b5a" textAnchor="middle">{`CW 0x${d.cw.toString(16).toUpperCase().padStart(4, '0')} · SW 0x${d.sw.toString(16).toUpperCase().padStart(4, '0')}`}</text>
            </g>
          ) : rows.map(([label, val, unit, p], i) => (
            <g key={label}>
              <text x={26} y={80 + i * 46} fontSize={9.5} fill="#3b4b5a">{label}</text>
              <text x={206} y={104 + i * 46} fontSize={22} fill="#0e1a24" textAnchor="end" fontWeight={500} fontFamily={MONO}>{val}</text>
              <text x={210} y={104 + i * 46} fontSize={10} fill="#3b4b5a">{unit}</text>
              <rect x={26} y={84 + i * 46} width={60} height={5} fill="#c5d0da" />
              <rect x={26} y={84 + i * 46} width={60 * p} height={5} fill="#26323d" />
            </g>
          ))}
          <rect x={20} y={204} width={220} height={20} fill="#26323d" />
          <text x={28} y={218} fontSize={9.5} fill="#fff">{d.tripped ? 'Reset' : 'Options'}</text>
          <text x={130} y={218} fontSize={9.5} fill="#cfd8e0" textAnchor="middle" fontFamily={MONO}>{hhmm}</text>
          <text x={232} y={218} fontSize={9.5} fill="#fff" textAnchor="end">Menu</text>
        </g>
      )}
      <path d="M20 40 h80 l-50 184 h-30 z" fill="#fff" opacity=".06" pointerEvents="none" />
      {/* soft keys */}
      {key(18, 242, 66, 26, <rect x={38} y={252} width={26} height={4} rx={2} fill="#cfd8e0" />, d.tripped ? act?.reset : null, d.tripped ? 'Soft key: Reset fault (control word 0x04FE then 0x047E)' : 'Soft key: Options')}
      {key(176, 242, 66, 26, <rect x={196} y={252} width={26} height={4} rx={2} fill="#cfd8e0" />, null, 'Soft key: Menu')}
      {/* navigation cross with OK, speed trim */}
      <circle cx={130} cy={300} r={46} fill="#1d1f22" stroke="#0e0f10" />
      {key(110, 258, 40, 26, <path d="M130 264 l8 10 h-16 z" fill="#e6e6e6" />, act && (() => act.trim(100)), 'Up: speed reference +100 rpm (REF1)')}
      {key(110, 316, 40, 26, <path d="M130 336 l8 -10 h-16 z" fill="#e6e6e6" />, act && (() => act.trim(-100)), 'Down: speed reference −100 rpm (REF1)')}
      {key(84, 287, 30, 26, <path d="M92 300 l10 -8 v16 z" fill="#e6e6e6" />, act && (() => act.trim(-10)), 'Left: speed reference −10 rpm (REF1)')}
      {key(146, 287, 30, 26, <path d="M168 300 l-10 -8 v16 z" fill="#e6e6e6" />, act && (() => act.trim(10)), 'Right: speed reference +10 rpm (REF1)')}
      <circle cx={130} cy={300} r={11} fill="#2a2d31" stroke="#0e0f10" />
      {/* Loc/Rem, help, start, stop */}
      {key(18, 370, 66, 32, <text x={51} y={390} fontSize={10} fill="#e6e6e6" textAnchor="middle" fontWeight={700} fontFamily={FONT}>Loc/Rem</text>, null, 'Loc/Rem: this simulator is run from the fieldbus (remote)')}
      {key(176, 370, 66, 32, <text x={209} y={391} fontSize={14} fill="#e6e6e6" textAnchor="middle" fontWeight={700} fontFamily={FONT}>?</text>, null, 'Help')}
      {key(30, 414, 90, 48, <g><circle cx={75} cy={438} r={13} fill="none" stroke="#fff" strokeWidth={3} /><rect x={73.5} y={420} width={3} height={14} fill="#fff" /></g>,
        act?.stop, 'STOP: control word 0x047E (ramp stop)', 'url(#en-knob)')}
      {key(140, 414, 90, 48, <path d="M176 424 v28 l22 -14 z" fill="#fff" />, act?.start, 'START: control word 0x047F (run)', '#2e7d32')}
    </g>
  );
}

function Keypad({ x, y, s, d, act, status }) {
  return (
    <g>
      <g transform={`translate(${x} ${y})`}><KeypadBody s={s} d={d} status={status} act={act} /></g>
      <text x={x + 130} y={y + 500} fontSize={8} fill="var(--mes-text-secondary, #777)" textAnchor="middle" fontFamily={FONT}>
        Control panel (detached view) · CW 0x{d.cw.toString(16).toUpperCase().padStart(4, '0')} · REF1 {s.num('DriveRef1')}
      </text>
    </g>
  );
}

function Motor({ s, d }) {
  const x = 680, y = 300, len = 226, r = 78;
  const rpm = Math.abs(d.speed);
  const spin = s.powered && rpm > 5;
  const dur = `${Math.max(0.12, Math.min(4, (60 / Math.max(1, rpm)) * 18))}s`;
  const dir = d.speed < 0 ? 'reverse' : 'normal';
  return (
    <g>
      <title>{`Motor: ${fix(d.speed, 0)} rpm, ${fix(d.hz, 1)} Hz, ${fix(d.kw, 1)} kW, ${fix(d.cur, 1)} A`}</title>
      {/* base frame */}
      <rect x={x - 30} y={y + r + 12} width={len + 120} height={16} rx={2} fill="#3d4650" />
      <rect x={x - 30} y={y + r + 12} width={len + 120} height={3} fill="#fff" opacity=".2" />
      {/* feet */}
      {[x + 30, x + len - 60].map(fx => <path key={fx} d={`M${fx} ${y + r - 4} h50 l8 16 h-66 z`} fill="url(#en-motor-d)" />)}
      {/* body with cooling fins */}
      <g filter="url(#rl-shadow)"><rect x={x} y={y - r} width={len} height={2 * r} rx={10} fill="url(#en-motor)" /></g>
      {Array.from({ length: 13 }, (_, i) => (
        <rect key={i} x={x + 10} y={y - r + 10 + i * 11.4} width={len - 20} height={3} rx={1.5} fill="#000" opacity=".22" />
      ))}
      {/* motor cable from the cable tray above, terminal box */}
      <rect x={x + 161} y={0} width={14} height={y - r - 14} fill="url(#en-cable)" />
      {/* terminal box */}
      <rect x={x + 70} y={y - r - 38} width={90} height={42} rx={4} fill="url(#en-motor)" stroke="#4c5866" />
      <rect x={x + 76} y={y - r - 32} width={78} height={14} rx={2} fill="#e9eaeb" />
      <text x={x + 115} y={y - r - 22} fontSize={6} fill="#333" textAnchor="middle" fontFamily={FONT}>{`3~ 480 V · 60 Hz · ${fix(d.scaling, 0)} rpm`}</text>
      <rect x={x + 160} y={y - r - 20} width={16} height={12} rx={2} fill="#2a2c2f" />
      {/* drive-end shield, shaft with a turning key mark, coupling guard */}
      <rect x={x + len - 4} y={y - r + 14} width={22} height={2 * r - 28} rx={6} fill="url(#en-motor-d)" />
      <rect x={x + len + 18} y={y - 9} width={36} height={18} fill="url(#rl-steel)" />
      <line x1={x + len + 18} y1={y} x2={x + len + 54} y2={y} stroke="#555" strokeWidth={14} strokeDasharray="4 8"
        className={'v-belt' + (spin ? '' : ' v-paused')} style={{ '--v-dur': dur, animationDirection: dir }} opacity=".35" />
      <rect x={x + len + 44} y={y - r + 20} width={40} height={2 * r - 40} rx={4} fill="#f5c400" stroke="#a8890a" />
      <rect x={x + len + 48} y={y - r + 26} width={32} height={2 * r - 52} fill="url(#en-mesh)" opacity=".85" />
      <text x={x + len + 64} y={y + r - 8} fontSize={5.4} fill="#3a2f00" textAnchor="middle" fontWeight={700} fontFamily={FONT}>TO FILLER</text>
      {/* fan cowl at the non-drive end, seen at an angle: the fan turns at the shaft speed */}
      <ellipse cx={x} cy={y} rx={36} ry={r + 4} fill="url(#en-cowl)" stroke="#3c4652" />
      <g transform={`translate(${x} ${y}) scale(0.44 1)`}>
        <g className={'v-spin' + (spin ? '' : ' v-paused')} style={{ '--v-dur': dur, animationDirection: dir }}>
          <circle cx={0} cy={0} r={70} fill="#2a2f35" />
          {Array.from({ length: 9 }, (_, i) => (
            <path key={i} d="M0 0 q 26 -40 10 -66 q -18 10 -16 66 z" fill="#8b98a5" transform={`rotate(${i * 40})`} />
          ))}
          <circle cx={0} cy={0} r={12} fill="url(#rl-steel)" />
        </g>
        {Array.from({ length: 7 }, (_, i) => <circle key={i} cx={0} cy={0} r={12 + i * 10} fill="none" stroke="#3c4652" strokeWidth={3.5} />)}
        {Array.from({ length: 12 }, (_, i) => <line key={i} x1={0} y1={0} x2={0} y2={-74} stroke="#3c4652" strokeWidth={3} transform={`rotate(${i * 30})`} />)}
      </g>
      {spin && <g className="v-flicker"><ellipse cx={x} cy={y} rx={30} ry={r - 4} fill="#fff" opacity=".06" /></g>}
      {/* readouts */}
      <Readout x={630} y={470} label="SPEED" value={fix(d.speed, 0)} unit="rpm" w={84} />
      <Readout x={720} y={470} label="FREQUENCY" value={fix(d.hz, 1)} unit="Hz" w={84} />
      <Readout x={810} y={470} label="POWER" value={fix(d.kw, 1)} unit="kW" w={84} />
      <Readout x={900} y={470} label="CURRENT" value={fix(d.cur, 1)} unit="A" w={84} />
      <Readout x={630} y={506} label="DC LINK" value={fix(d.dcv, 0)} unit="V" w={84} />
      <Readout x={720} y={506} label="INVERTER TEMP" value={fix(d.inv, 0)} unit="%" w={84} tone={d.inv > 90 ? 'bad' : d.inv > 75 ? 'warn' : undefined} />
      <Readout x={810} y={506} label="AMBIENT" value={fix(d.amb, 1)} unit="°C" w={84} />
      <Readout x={900} y={506} label="ENERGY" value={big(d.kwh, 0)} unit="kWh" w={84} />
      <text x={732} y={122} fontSize={9} fill="var(--mes-text-secondary, #777)" textAnchor="middle" fontFamily={FONT}>Line 3 filler main motor · 30 kW</text>
      <g>
        <rect x={630} y={50} width={204} height={52} rx={4} fill="#0f1113" stroke="#3a3f45" filter="url(#rl-soft)" />
        {[
          ['RDY', !!(d.sw & 1), 'green'], ['RUN', d.running, 'green'], ['AT SP', d.atSp, 'green'], ['TRIP', d.tripped, 'red'], ['ALARM', d.warn, 'amber'], ['REMOTE', d.remote, 'blue']
        ].map(([l, on, c], i) => (
          <g key={l}>
            <Led x={648 + i * 33.5} y={67} r={3.2} color={c} mode={s.powered && on ? 'on' : 'off'} title={`Status word: ${l}`} />
            <text x={648 + i * 33.5} y={86} fontSize={6} fill="#cfcfcf" textAnchor="middle" fontFamily={FONT}>{l}</text>
          </g>
        ))}
        <text x={732} y={97} fontSize={6} fill="#8b9096" textAnchor="middle" fontFamily={MONO}>{`status word 0x${d.sw.toString(16).toUpperCase().padStart(4, '0')}`}</text>
      </g>
    </g>
  );
}

