/*
 * AutoPlantView.jsx — the mqtt-auto-plant simulator: a vehicle plant in process order.
 *   PRESS     tandem press lines: slides stroke at the live SPM, tonnage bar, die change cart while
 *             DieChange/Active; tap SPEED to change SpeedOverride, DIE CHANGE writes Sim_PressDieChange
 *   BODY      underbody / framing / respot cells: spot-welding robots swing and throw sparks while the
 *             cell runs, bodies index at the BIW cycle time; tap the weld current setpoint to change it
 *   PAINT     pretreatment and e-coat dips, ovens, base / clear coat booths with spray robots in the
 *             live colour, painted body store level
 *   ASSEMBLY  the GA line: car bodies on skillets move at LineSpeed, takt bar, andon cord with the lamp
 *             of the pulled station; tap TAKT to change TaktTime, tap a station to pull its cord
 *             (Sim_AndonPull)
 *   EOL       alignment, rolls, brake and water test with their last result
 *   ANDON     a board per area from the State codes (0 IDLE … 7 BREAK), OEE and the shift plan
 * Original illustration; no vendor artwork.
 */
import React from 'react';
import { ViewStyles, RealDefs, Led, StackLight, Display, Vents, COLORS, fix } from './parts.jsx';
import { Btn } from './panel.jsx';

const W = 1000, H = 700;
const MONO = '"Roboto Mono", ui-monospace, monospace', SANS = 'Roboto, sans-serif';
const STATE = ['IDLE', 'RUNNING', 'STARVED', 'BLOCKED', 'FAULT', 'ANDON STOP', 'CHANGEOVER', 'BREAK'];
const STATE_COLOR = ['#6d747b', '#2fb35a', '#e0a020', '#e0a020', '#e0362c', '#e0362c', '#3b8fe0', '#b9bec4'];
const PAINT = { white: '#eef1f3', silver: '#b9c0c7', grey: '#7d858d', gray: '#7d858d', black: '#1f2226', red: '#b3211c', blue: '#1f4f8f', ocean: '#1f5f9a', green: '#2f6b45', yellow: '#e2b623', orange: '#d0661e', bronze: '#8a6233', brown: '#5e4330', beige: '#cfc2a4', gold: '#b8953c', titanium: '#8e9094', graphite: '#4a4e53', midnight: '#1c2740', pearl: '#f2efe6', ruby: '#8f1726' };
const paintHex = name => {
  const n = String(name || '').toLowerCase();
  for (const [k, v] of Object.entries(PAINT)) { if (n.includes(k)) { return v; } }
  let h = 0; for (const c of n) { h = (h * 31 + c.charCodeAt(0)) % 360; }
  return n ? `hsl(${h} 45% 42%)` : '#b9c0c7';
};

export default function AutoPlantView({ s, hmi, state }) {
  const n = id => s.num(id), t = id => s.tag(id);
  const has = id => (state.tags || []).some(x => x.id === id);
  const tagObj = id => (state.tags || []).find(x => x.id === id);
  const live = s.powered && s.running;
  const ctx = { s, hmi, n, t, has, tagObj, live };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${s.device.name || 'Vehicle plant'}: press, body, paint, assembly and end of line, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="ap-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#59626b" /><stop offset="1" stopColor="#434b54" /></linearGradient>
        <linearGradient id="ap-press" x1="0" x2="1"><stop offset="0" stopColor="#2c5d8a" /><stop offset=".5" stopColor="#3b78ad" /><stop offset="1" stopColor="#24496c" /></linearGradient>
        <linearGradient id="ap-robot" x1="0" x2="1"><stop offset="0" stopColor="#ff9a3c" /><stop offset=".5" stopColor="#f07d1a" /><stop offset="1" stopColor="#b85a0c" /></linearGradient>
        <linearGradient id="ap-dark" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#40454c" /><stop offset="1" stopColor="#23272c" /></linearGradient>
        <linearGradient id="ap-oven" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#c9cfd4" /><stop offset=".5" stopColor="#aab1b8" /><stop offset="1" stopColor="#8b939a" /></linearGradient>
        <linearGradient id="ap-pt" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7fc9d6" stopOpacity=".9" /><stop offset="1" stopColor="#2f7f8f" /></linearGradient>
        <linearGradient id="ap-ed" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4a5058" /><stop offset="1" stopColor="#1a1d21" /></linearGradient>
        <linearGradient id="ap-yellow" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffd84a" /><stop offset="1" stopColor="#c99a00" /></linearGradient>
        <linearGradient id="ap-board" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#1b1f24" /><stop offset="1" stopColor="#0c0e10" /></linearGradient>
        <linearGradient id="ap-sheen" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset=".35" stopColor="#fff" stopOpacity=".05" /><stop offset="1" stopColor="#000" stopOpacity=".25" /></linearGradient>
        <radialGradient id="ap-spark" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ffffff" /><stop offset=".35" stopColor="#ffe27a" /><stop offset="1" stopColor="#ff8a1f" stopOpacity="0" /></radialGradient>
        <pattern id="ap-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="#ffd60a" /><rect x="4" width="4" height="8" fill="#1b1b1b" /></pattern>
      </defs>
      <style>{`
        @keyframes ap-stroke { 0%, 100% { transform: translateY(0) } 45%, 55% { transform: translateY(var(--ap-travel, 22px)) } }
        @keyframes ap-swing { 0%, 100% { transform: rotate(-9deg) } 50% { transform: rotate(7deg) } }
        @keyframes ap-shimmer { 0%, 100% { opacity: .25 } 50% { opacity: .55 } }
        @keyframes ap-dip { 0%, 15% { transform: translateY(0) } 40%, 70% { transform: translateY(18px) } 95%, 100% { transform: translateY(0) } }
        .ap-stroke { animation: ap-stroke var(--v-dur, 5s) ease-in-out infinite; }
        .ap-swing { animation: ap-swing var(--v-dur, 3s) ease-in-out infinite; }
        .ap-shimmer { animation: ap-shimmer 2.4s ease-in-out infinite; }
        .ap-dip { animation: ap-dip var(--v-dur, 8s) ease-in-out infinite; }
        .v-btn:focus { outline: none } .v-btn:focus-visible rect { stroke: #3b9bff; stroke-width: 2 }
        @media (prefers-reduced-motion: reduce) { .ap-stroke, .ap-swing, .ap-shimmer, .ap-dip { animation: none } }
      `}</style>
      <rect x={0} y={0} width={W} height={H} rx={8} fill="#1b1f23" />
      <rect x={8} y={40} width={W - 16} height={H - 48} rx={6} fill="url(#ap-floor)" filter="url(#rl-zinc)" />
      <Header {...ctx} />
      <PressShop {...ctx} />
      <BodyShop {...ctx} />
      <AndonBoard {...ctx} />
      <PaintShop {...ctx} />
      <GaLine {...ctx} />
      <Eol {...ctx} />
      {!s.powered && <rect x={0} y={0} width={W} height={H} rx={8} fill="#000" opacity={0.55} pointerEvents="none" />}
    </svg>
  );
}

const Area = ({ x, y, w, h, title, code, sub }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx={5} fill="#000" opacity=".14" stroke="#ffd60a" strokeOpacity=".55" strokeDasharray="6 4" />
    <rect x={x + 6} y={y - 7} width={title.length * 6.6 + 26} height={14} rx={3} fill="#15181b" />
    {code !== undefined && <circle cx={x + 13} cy={y} r={3.6} fill={STATE_COLOR[code] || '#6d747b'} className={code === 4 || code === 5 ? 'v-blink' : undefined} />}
    <text x={x + 20} y={y + 3.2} fontSize={8.5} fill="#eef0f2" fontWeight={700} letterSpacing={1} fontFamily={SANS}>{title}</text>
    {sub && <text x={x + w - 6} y={y + 11} fontSize={6.5} fill="#cfd5da" textAnchor="end" fontFamily={MONO}>{sub}</text>}
  </g>
);

/* a setpoint chip: tap to enter a new value for a writable tag */
const SetChip = ({ x, y, w = 74, label, tag, value, unit, hmi, digits = 0 }) => (
  <Btn onPress={() => hmi.setpoint(tag)} label={`Set ${label}`}>
    <rect x={x} y={y} width={w} height={13} rx={3} fill="#1b252b" stroke="#3a4a55" />
    <text x={x + 4} y={y + 9.2} fontSize={6} fill="#cfd8dc" fontFamily={SANS}>{label}</text>
    <text x={x + w - 4} y={y + 9.5} fontSize={6.8} fill="#80d8ff" textAnchor="end" fontFamily={MONO}>{fix(value, digits)}{unit} ✎</text>
  </Btn>
);

/* side view of a car body: biw (bare steel), painted, or trimmed (glass and wheels) */
function Car({ x, y, w = 60, color = '#b9c0c7', stage = 'paint', opacity = 1 }) {
  const k = w / 100;
  const biw = stage === 'biw';
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} opacity={opacity}>
      <ellipse cx={50} cy={31} rx={50} ry={3} fill="#000" opacity=".3" />
      {stage === 'trim' && [20, 79].map(cx => (
        <g key={cx}><circle cx={cx} cy={25} r={8.5} fill="#151618" /><circle cx={cx} cy={25} r={4.6} fill="url(#rl-steel)" /></g>
      ))}
      <path d="M1 25 L3 17 Q8 13 22 12 L34 4 Q38 1.6 48 1.4 L64 1.4 Q71 1.6 77 9.5 L91 12.5 Q98 14.5 99.5 20.5 L99.5 25.5 L1 25.5 Z"
        fill={biw ? 'url(#rl-steel)' : color} stroke="#000" strokeOpacity=".45" strokeWidth={0.8} />
      {stage !== 'biw' && <path d="M1 25 L3 17 Q8 13 22 12 L34 4 Q38 1.6 48 1.4 L64 1.4 Q71 1.6 77 9.5 L91 12.5 Q98 14.5 99.5 20.5 L99.5 25.5 L1 25.5 Z" fill="url(#ap-sheen)" />}
      <path d="M36 5.5 Q39 3.5 47 3.4 L55 3.4 L55 11 L28 11.6 Z" fill={stage === 'trim' ? '#2a3b4a' : '#15181b'} opacity={biw ? 0.85 : 1} />
      <path d="M58 3.4 L64 3.4 Q69 3.8 73.5 10.6 L58 10.9 Z" fill={stage === 'trim' ? '#2a3b4a' : '#15181b'} opacity={biw ? 0.85 : 1} />
      {stage === 'trim' && <path d="M38 5 L46 4.2 L33 10" stroke="#fff" strokeOpacity=".35" strokeWidth={1} fill="none" />}
      {stage !== 'trim' && [20, 79].map(cx => <path key={cx} d={`M${cx - 11} 25.5 A11 11 0 0 1 ${cx + 11} 25.5 Z`} fill="#15181b" />)}
      <path d="M56.5 3.4 V25" stroke="#000" strokeOpacity=".3" strokeWidth={0.7} />
      <path d="M28 12 H90" stroke="#000" strokeOpacity=".18" strokeWidth={0.7} />
    </g>
  );
}

function Header({ s, hmi, n, t }) {
  const alarms = s.active.length ? s.active.map(a => `${a.code || a.id} ${a.text || ''}`).join('   ·   ') : String(t('ALARMS_Latest_Text') || 'No active alarms');
  const variance = n('SHIFT_Variance');
  return (
    <g fontFamily={SANS}>
      <text x={18} y={25} fontSize={14} fill="#eef0f2" fontWeight={700}>{s.device.name || 'Vehicle plant'}</text>
      <rect x={168} y={9} width={64} height={22} rx={11} fill={t('SHIFT_Break') ? '#5a4a16' : '#1f3d5c'} />
      <text x={200} y={24} fontSize={9.5} fill="#fff" textAnchor="middle" fontWeight={700}>SHIFT {t('SHIFT_ShiftId') ?? '—'}{t('SHIFT_Break') ? ' BRK' : ''}</text>
      <g fontFamily={MONO} fontSize={9}>
        <text x={242} y={18} fill="#9aa4ad">PLAN</text><text x={242} y={29} fill="#eef0f2">{t('SHIFT_PlanToDate') ?? '—'}/{t('SHIFT_Plan') ?? '—'}</text>
        <text x={306} y={18} fill="#9aa4ad">ACTUAL</text><text x={306} y={29} fill="#eef0f2">{t('SHIFT_Actual') ?? '—'}</text>
        <text x={358} y={18} fill="#9aa4ad">VAR</text><text x={358} y={29} fill={variance < 0 ? '#ff8a80' : '#7be495'}>{variance > 0 ? '+' : ''}{fix(variance, 0)}</text>
        <text x={400} y={18} fill="#9aa4ad">JPH</text><text x={400} y={29} fill="#eef0f2">{fix(n('GA_LINE_JPH'), 1)}</text>
        <text x={446} y={18} fill="#9aa4ad">OEE</text><text x={446} y={29} fill="#eef0f2">{fix(n('OEE_Plant_OEE'), 1)}%</text>
      </g>
      <Display x={496} y={10} w={350} h={20} text={alarms} chars={50} color={s.active.length ? '#ff6a4a' : '#5fd38a'} bg="#0b0d0f" fontSize={9.5} />
      <Btn onPress={hmi.reset} label="Acknowledge and clear alarms">
        <rect x={854} y={10} width={56} height={20} rx={4} fill="#e07a2a" stroke="#7a3a0a" />
        <text x={882} y={24} fontSize={8.5} fill="#fff" textAnchor="middle" fontWeight={700}>ACK</text>
      </Btn>
      <g transform="translate(926 6) scale(.32)"><StackLight x={0} y={0} stack={s.stack} w={30} seg={22} /></g>
      <text x={952} y={22} fontSize={7} fill="#9aa4ad">PLANT</text>
    </g>
  );
}

/* ── press shop ─────────────────────────────────────────────────────────────── */
function PressShop({ s, hmi, n, t, has, live }) {
  return (
    <g>
      <Area x={16} y={52} w={316} h={196} title="PRESS SHOP" sub={`OEE ${fix(n('OEE_Press_OEE'), 1)}%`} />
      {['PL1', 'PL2'].filter(p => has(`${p}_State`)).map((p, i) => <PressLine key={p} p={p} x={22} y={66 + i * 92} s={s} hmi={hmi} n={n} t={t} has={has} live={live} />)}
    </g>
  );
}

function PressLine({ p, x, y, hmi, n, t, has, live }) {
  const code = n(`${p}_State`);
  const spm = n(`${p}_SPM`);
  const run = live && code === 1 && spm > 0;
  const dc = !!t(`${p}_DieChange_Active`);
  const dur = `${Math.max(2.5, 60 / Math.max(0.5, spm))}s`;
  const presses = [{ w: 62, h: 66 }, { w: 50, h: 58 }, { w: 50, h: 58 }, { w: 50, h: 58 }];
  let px = x + 4;
  const ton = n(`${p}_TonnagePct`);
  return (
    <g>
      <title>{`${p}: ${t(`${p}_StateText`) || STATE[code]}, ${fix(spm, 1)} SPM, die ${t(`${p}_Die_Id`) || '—'} (${t(`${p}_Die_Part`) || ''})`}</title>
      <rect x={x} y={y + 66} width={300} height={5} fill="#1b1d20" />
      {presses.map((pr, i) => {
        const bx = px; px += pr.w + 10;
        const top = y + 66 - pr.h;
        return (
          <g key={i}>
            <rect x={bx + 2} y={y + 68} width={pr.w} height={5} fill="#000" opacity=".35" />
            {/* crown, uprights, bed */}
            <rect x={bx} y={top} width={pr.w} height={16} rx={2} fill="url(#ap-press)" filter="url(#rl-plastic)" />
            <rect x={bx + 2} y={top + 16} width={9} height={pr.h - 22} fill="url(#ap-press)" />
            <rect x={bx + pr.w - 11} y={top + 16} width={9} height={pr.h - 22} fill="url(#ap-press)" />
            <rect x={bx} y={y + 54} width={pr.w} height={12} rx={1} fill="url(#ap-press)" filter="url(#rl-plastic)" />
            <rect x={bx + 11} y={y + 50} width={pr.w - 22} height={5} fill="#7d6a4a" />
            {/* slide strokes at the SPM; the line runs as a tandem, so each press lags the one before */}
            <g className={'ap-stroke' + (run ? '' : ' v-paused')} style={{ '--v-dur': dur, '--ap-travel': `${pr.h - 46}px`, animationDelay: `${-i * 0.22 * parseFloat(dur)}s` }}>
              <rect x={bx + 11} y={top + 16} width={pr.w - 22} height={14} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
              <rect x={bx + 13} y={top + 30} width={pr.w - 26} height={4} fill="#7d6a4a" />
            </g>
            <rect x={bx + pr.w / 2 - 7} y={top + 3} width={14} height={6} rx={1} fill="#1b1d20" />
            <text x={bx + pr.w / 2} y={top + 8} fontSize={4.5} fill="#ffd84a" textAnchor="middle" fontFamily={MONO}>{p}-{i + 1}</text>
          </g>
        );
      })}
      {/* die change cart beside the line */}
      {dc && (
        <g>
          <rect x={x + 230} y={y + 44} width={40} height={14} rx={2} fill="url(#ap-yellow)" stroke="#8a6a00" />
          <rect x={x + 236} y={y + 36} width={28} height={9} fill="#7d6a4a" />
          {[x + 236, x + 264].map(cx => <circle key={cx} cx={cx} cy={y + 60} r={3} fill="#1b1d20" />)}
          <text x={x + 250} y={y + 33} fontSize={6} fill={COLORS.amber} textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>DIE CHANGE {fix(n(`${p}_DieChange_ElapsedMin`), 1)}′</text>
        </g>
      )}
      {/* status, tonnage, controls */}
      <rect x={x + 232} y={y - 2} width={70} height={30} rx={3} fill="#0f1113" stroke="#2a2f35" />
      <rect x={x + 232} y={y - 2} width={70} height={10} rx={3} fill={STATE_COLOR[code] || '#555'} />
      <text x={x + 267} y={y + 5.5} fontSize={6.5} fill="#111" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{p} {String(t(`${p}_StateText`) || STATE[code]).slice(0, 10)}</text>
      <text x={x + 236} y={y + 16} fontSize={6.5} fill="#e8eaed" fontFamily={MONO}>{fix(spm, 1)}/{fix(n(`${p}_RatedSPM`), 0)} SPM</text>
      <text x={x + 236} y={y + 24} fontSize={5.6} fill="#9aa4ad" fontFamily={MONO}>{String(t(`${p}_Die_Part`) || '').slice(0, 17)}</text>
      <rect x={x + 232} y={y + 30} width={70} height={5} rx={1} fill="#111" />
      <rect x={x + 233} y={y + 31} width={68 * Math.min(1, ton / 100)} height={3} rx={1} fill={ton > 95 ? COLORS.red : ton > 85 ? COLORS.amber : COLORS.green} style={{ transition: 'width 1s' }} />
      <text x={x + 300} y={y + 43} fontSize={5.4} fill="#cfd5da" textAnchor="end" fontFamily={MONO}>{fix(n(`${p}_Tonnage`), 0)} t</text>
      {has(`${p}_SpeedOverride`) && <SetChip x={x + 4} y={y - 8} w={70} label="SPEED" tag={`${p}_SpeedOverride`} value={n(`${p}_SpeedOverride`)} unit="%" hmi={hmi} />}
      <text x={x + 80} y={y + 1} fontSize={5.8} fill="#cfd5da" fontFamily={MONO}>run {t(`${p}_Run_Count`) ?? '—'}/{t(`${p}_Run_Qty`) ?? '—'} · OEE {fix(n(`${p}_OEE`), 0)}%</text>
      {has('Sim_PressDieChange') && !dc && (
        <Btn onPress={() => hmi.write('Sim_PressDieChange', Number(p.replace(/\D/g, '')) || 1, `${p} die change`)} label={`Start a die change on ${p}`}>
          <rect x={x + 232} y={y + 46} width={70} height={12} rx={3} fill="#2a2f35" stroke="#4a5259" />
          <text x={x + 267} y={y + 54.5} fontSize={6} fill="#ffd84a" textAnchor="middle" fontWeight={700} fontFamily={SANS}>DIE CHANGE ▸</text>
        </Btn>
      )}
    </g>
  );
}

/* ── body shop ──────────────────────────────────────────────────────────────── */
function BodyShop({ hmi, n, t, has, live }) {
  const cells = [['BIW_UB', 'UNDERBODY'], ['BIW_FR', 'FRAMING'], ['BIW_RS', 'RESPOT']].filter(([c]) => has(`${c}_State`));
  const code = n('BIW_LINE_State');
  const lvl = n('BIW_LINE_BodyStore_Level'), cap = Math.max(1, n('BIW_LINE_BodyStore_Capacity'));
  return (
    <g>
      <Area x={340} y={52} w={420} h={196} title="BODY SHOP" code={code} sub={`${fix(n('BIW_LINE_BodiesPerHour'), 1)} bodies/h · CT ${fix(n('BIW_LINE_CycleTime'), 1)} s`} />
      {cells.map(([c, name], i) => <WeldCell key={c} c={c} name={name} x={348 + i * 136} y={70} hmi={hmi} n={n} t={t} has={has} live={live} />)}
      {/* body store */}
      <g>
        <text x={348} y={238} fontSize={6.5} fill="#cfd5da" fontFamily={SANS}>BODY STORE</text>
        <rect x={398} y={232} width={300} height={8} rx={2} fill="#111" stroke="#3a3f45" />
        <rect x={399} y={233} width={298 * Math.min(1, lvl / cap)} height={6} rx={1.5} fill="url(#rl-steel)" style={{ transition: 'width 1s' }} />
        <text x={752} y={239} fontSize={6.5} fill="#e8eaed" textAnchor="end" fontFamily={MONO}>{fix(lvl, 0)}/{fix(cap, 0)}</text>
      </g>
    </g>
  );
}

function WeldRobot({ x, y, flip, run, dur, delay, sparks }) {
  const sx = flip ? -1 : 1;
  return (
    <g transform={`translate(${x} ${y}) scale(${sx} 1)`}>
      <rect x={-8} y={-6} width={16} height={6} rx={1} fill="url(#ap-dark)" />
      <rect x={-5} y={-16} width={10} height={11} rx={2} fill="url(#ap-robot)" />
      <g className={'ap-swing' + (run ? '' : ' v-paused')} style={{ '--v-dur': dur, animationDelay: delay, transformOrigin: '0px -16px' }}>
        <path d="M-3 -16 L4 -44 L10 -42 L4 -14 Z" fill="url(#ap-robot)" />
        <circle cx={0} cy={-16} r={5} fill="url(#ap-robot)" stroke="#8a4508" strokeWidth={0.6} />
        <circle cx={7} cy={-43} r={4} fill="url(#ap-robot)" stroke="#8a4508" strokeWidth={0.6} />
        <path d="M7 -47 L30 -40 L29 -35 L6 -39 Z" fill="url(#ap-robot)" />
        {/* servo C-gun */}
        <path d="M29 -42 h6 v18 h-4 v-6 h-2 z" fill="url(#rl-steel-v)" stroke="#444" strokeWidth={0.5} />
        <rect x={31} y={-24} width={2} height={5} fill="#b87333" />
        {sparks && (
          <g className="v-flicker" style={{ animationDelay: delay }}>
            <circle cx={32} cy={-19} r={6} fill="url(#ap-spark)" filter="url(#rl-glow)" />
            {[[-8, 6], [-4, 9], [3, 10], [7, 5], [9, -2], [-9, -1]].map(([dx, dy], i) => (
              <line key={i} x1={32} y1={-19} x2={32 + dx} y2={-19 + dy} stroke={i % 2 ? '#ffd84a' : '#fff3c0'} strokeWidth={0.8} strokeLinecap="round" />
            ))}
          </g>
        )}
      </g>
    </g>
  );
}

function WeldCell({ c, name, x, y, hmi, n, t, has, live }) {
  const code = n(`${c}_State`);
  const run = live && code === 1;
  const robots = Math.max(2, Math.min(4, Math.round(n(`${c}_Robots`) / 3)));
  const life = n(`${c}_ElectrodeLife`);
  const fault = String(t(`${c}_Fault_Text`) || '');
  const w = 128, ct = Math.max(20, n('BIW_LINE_CycleTime') || 58);
  return (
    <g>
      <title>{`${name}: ${t(`${c}_StateText`) || STATE[code]}, body ${t(`${c}_BodyId`) || '—'}, ${n(`${c}_Robots`)} robots, ${fix(n(`${c}_WeldCurrent`), 2)} kA`}</title>
      {/* fenced cell */}
      <rect x={x} y={y} width={w} height={128} rx={3} fill="#2c3238" opacity=".55" />
      <rect x={x} y={y} width={w} height={128} rx={3} fill="none" stroke="#d4b000" strokeWidth={2} />
      <rect x={x} y={y + 96} width={w} height={32} fill="#3a4149" />
      {/* fixture and body */}
      <rect x={x + 26} y={y + 86} width={76} height={10} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
      {[x + 30, x + 92].map(cx => <rect key={cx} x={cx} y={y + 74} width={6} height={12} fill="#3b6fb0" />)}
      <g opacity={run || code === 3 ? 1 : 0.85}><Car x={x + 22} y={y + 56} w={84} stage="biw" /></g>
      {Array.from({ length: robots }, (_, i) => {
        const left = i % 2 === 0;
        const rx = left ? x + 12 + Math.floor(i / 2) * 22 : x + w - 12 - Math.floor(i / 2) * 22;
        return <WeldRobot key={i} x={rx} y={y + 100} flip={!left} run={run} dur={`${2.2 + (i % 3) * 0.5}s`} delay={`${-i * 0.7}s`} sparks={run} />;
      })}
      {/* cell light and HMI strip */}
      <rect x={x + 2} y={y + 2} width={w - 4} height={12} rx={2} fill={STATE_COLOR[code] || '#555'} opacity=".9" className={code === 4 ? 'v-blink' : undefined} />
      <text x={x + 6} y={y + 11} fontSize={7} fill="#111" fontWeight={700} fontFamily={SANS}>{name}</text>
      <text x={x + w - 6} y={y + 11} fontSize={6} fill="#111" textAnchor="end" fontFamily={SANS}>{String(t(`${c}_StateText`) || STATE[code]).slice(0, 11)}</text>
      {fault && <text x={x + 4} y={y + 23} fontSize={5.6} fill="#ff8a80" className="v-blink" fontFamily={SANS}>{fault.slice(0, 30)}</text>}
      <g fontFamily={MONO} fontSize={5.8} fill="#e8eaed">
        <text x={x + 4} y={y + 106}>{t(`${c}_BodyId`) || '—'}</text>
        <text x={x + w - 4} y={y + 106} textAnchor="end">{fix(n(`${c}_WeldCurrent`), 2)} kA</text>
        <text x={x + 4} y={y + 114} fill="#9aa4ad">tips {fix(life, 0)}% · {t(`${c}_WeldTime`) ?? '—'} ms</text>
      </g>
      <rect x={x + 4} y={y + 116} width={50} height={3} fill="#111" />
      <rect x={x + 4} y={y + 116} width={50 * Math.min(1, life / 100)} height={3} fill={life < 25 ? COLORS.red : life < 50 ? COLORS.amber : COLORS.green} />
      {has(`${c}_WeldCurrentSetpoint`) && <SetChip x={x + 58} y={y + 113} w={66} label="SP" tag={`${c}_WeldCurrentSetpoint`} value={n(`${c}_WeldCurrentSetpoint`)} unit=" kA" digits={1} hmi={hmi} />}
      <text x={x + w / 2} y={y + 33} fontSize={5} fill="#9aa4ad" textAnchor="middle" fontFamily={MONO} opacity=".8">{fix(ct, 0)} s/body</text>
    </g>
  );
}

/* ── andon board ────────────────────────────────────────────────────────────── */
function AndonBoard({ n, t, has }) {
  const x = 768, y = 50, w = 220, h = 200;
  const eolCode = n('EOL_Queue') > 5 ? 3 : 1;
  const press = Math.max(...['PL1', 'PL2'].filter(p => has(`${p}_State`)).map(p => n(`${p}_State`)).map(c => (c === 1 ? 1 : c)), 0);
  const rows = [
    ['PRESS', press, n('OEE_Press_OEE')],
    ['BODY', n('BIW_LINE_State'), n('OEE_Body_OEE')],
    ['PAINT', n('PAINT_LINE_State'), n('OEE_Paint_OEE')],
    ['ASSEMBLY', n('GA_LINE_State'), n('OEE_Assembly_OEE')],
    ['END OF LINE', eolCode, n('EOL_FTT')]
  ];
  const andon = n('ANDON_ActiveCount');
  return (
    <g>
      <rect x={x - 2} y={y + 2} width={w + 4} height={h} rx={5} fill="#000" opacity=".45" />
      <rect x={x} y={y} width={w} height={h} rx={5} fill="url(#ap-board)" stroke="#3a3f45" />
      <text x={x + 10} y={y + 15} fontSize={9} fill="#eef0f2" fontWeight={700} letterSpacing={1} fontFamily={SANS}>ANDON</text>
      <text x={x + w - 10} y={y + 15} fontSize={7} fill="#9aa4ad" textAnchor="end" fontFamily={MONO}>{String(t('SHIFT_Clock') || '').slice(11, 19)}</text>
      {rows.map(([name, code, oee], i) => {
        const ry = y + 22 + i * 25;
        return (
          <g key={name}>
            <rect x={x + 8} y={ry} width={w - 16} height={21} rx={2} fill="#14171a" />
            <rect x={x + 8} y={ry} width={6} height={21} rx={1} fill={STATE_COLOR[code] || '#555'} className={code === 4 || code === 5 ? 'v-blink' : undefined} />
            <text x={x + 20} y={ry + 14} fontSize={8} fill="#eef0f2" fontWeight={700} fontFamily={SANS}>{name}</text>
            <text x={x + 120} y={ry + 14} fontSize={7} fill={STATE_COLOR[code] || '#aaa'} textAnchor="middle" fontWeight={700} fontFamily={SANS}>{STATE[code] || '—'}</text>
            <text x={x + w - 14} y={ry + 14} fontSize={8} fill="#ffd84a" textAnchor="end" fontFamily={MONO}>{fix(oee, 1)}%</text>
          </g>
        );
      })}
      <rect x={x + 8} y={y + 150} width={w - 16} height={42} rx={2} fill={andon ? '#3a1210' : '#14171a'} />
      <Led x={x + 20} y={y + 164} r={5} color={andon ? 'yellow' : 'green'} mode={andon ? 'blink' : 'on'} />
      <text x={x + 32} y={y + 167} fontSize={8} fill="#eef0f2" fontWeight={700} fontFamily={SANS}>{andon ? `${andon} ANDON ACTIVE` : 'NO ANDON'}{t('ANDON_LineStop') ? ' · LINE STOP' : ''}</text>
      <text x={x + 14} y={y + 182} fontSize={6.8} fill="#cfd5da" fontFamily={MONO}>{t('ANDON_Latest_Station') || '—'} {String(t('ANDON_Latest_Reason') || '').slice(0, 20)}</text>
      <text x={x + w - 14} y={y + 182} fontSize={6.5} fill={/CLEAR/i.test(t('ANDON_Latest_State') || '') ? '#7be495' : '#ffd84a'} textAnchor="end" fontFamily={MONO}>{t('ANDON_Latest_State') || ''}</text>
      <text x={x + 14} y={y + 190} fontSize={5.8} fill="#8f99a2" fontFamily={MONO}>{t('ANDON_PullsShift') ?? 0} pulls · {fix(n('ANDON_LineStopMinutes'), 1)} min stopped</text>
    </g>
  );
}

/* ── paint shop ─────────────────────────────────────────────────────────────── */
function PaintShop({ n, t, live }) {
  const code = n('PAINT_LINE_State');
  const run = live && code === 1;
  const y0 = 266, x0 = 16, w = 972;
  const jph = Math.max(5, n('GA_LINE_JPH') || 50);
  const pitch = 66;
  const dur = `${Math.min(90, 3600 / jph)}s`;
  const bcColor = paintHex(t('BOOTH_BC_Color'));
  const pbs = n('PAINT_LINE_PBS_Level'), pbsCap = Math.max(1, n('PAINT_LINE_PBS_Capacity'));
  /* stations along the overhead conveyor: [label, x, width, kind] */
  const st = [['PRETREAT', 34, 108, 'pt'], ['E-COAT', 152, 108, 'ed'], ['E-COAT OVEN', 270, 160, 'oven1'], ['BASE COAT', 440, 150, 'bc'], ['CLEAR COAT', 600, 140, 'cc'], ['TOPCOAT OVEN', 750, 150, 'oven2']];
  return (
    <g>
      <Area x={x0} y={y0} w={w} h={176} title="PAINT SHOP" code={code} sub={`${t('PAINT_LINE_BodiesPainted') ?? '—'} painted · FTT ${fix(n('PAINT_LINE_FTT'), 1)}% · OEE ${fix(n('OEE_Paint_OEE'), 1)}%`} />
      {/* overhead conveyor rail */}
      <rect x={x0 + 10} y={y0 + 22} width={w - 20} height={5} fill="url(#rl-steel)" />
      {Array.from({ length: 16 }, (_, i) => <rect key={i} x={x0 + 20 + i * 62} y={y0 + 10} width={3} height={12} fill="#55595e" />)}
      {st.map(([label, sx, sw, kind]) => <PaintStation key={kind} label={label} x={x0 + sx} y={y0 + 30} w={sw} kind={kind} n={n} t={t} run={run} bcColor={bcColor} />)}
      {/* carriers with bodies moving on the rail; colour changes after the base coat booth */}
      <clipPath id="ap-paint-clip"><rect x={x0 + 10} y={y0 + 22} width={w - 20} height={112} /></clipPath>
      <g clipPath="url(#ap-paint-clip)" pointerEvents="none">
        <g className={'v-slide' + (run ? '' : ' v-paused')} style={{ '--v-dur': dur, '--v-step': `${pitch}px` }}>
          {Array.from({ length: Math.ceil(w / pitch) + 1 }, (_, i) => {
            const bx = x0 - pitch + i * pitch;
            const inPt = bx > x0 + 30 && bx < x0 + 250;
            const painted = bx > x0 + 470;
            const dip = inPt ? ' ap-dip' : '';
            return (
              <g key={i} transform={`translate(${bx} ${y0 + 24})`}>
                <g className={dip + (run ? '' : ' v-paused')} style={{ '--v-dur': dur }}>
                  <path d="M20 0 v48 M40 0 v48 M14 48 h32" stroke="#4a4f55" strokeWidth={1.6} fill="none" />
                  <Car x={0} y={48} w={58} stage={painted ? 'paint' : 'biw'} color={painted ? bcColor : undefined} opacity={bx > x0 + 270 && bx < x0 + 430 ? 0.35 : bx > x0 + 750 && bx < x0 + 900 ? 0.35 : 1} />
                </g>
              </g>
            );
          })}
        </g>
      </g>
      {/* painted body store */}
      <g>
        <text x={x0 + 908} y={y0 + 150} fontSize={6.5} fill="#cfd5da" textAnchor="middle" fontFamily={SANS}>PBS</text>
        <rect x={x0 + 902} y={y0 + 40} width={12} height={100} rx={2} fill="#111" stroke="#3a3f45" />
        <rect x={x0 + 903} y={y0 + 41 + 98 * (1 - Math.min(1, pbs / pbsCap))} width={10} height={98 * Math.min(1, pbs / pbsCap)} rx={1.5} fill={bcColor} style={{ transition: 'all 1s' }} />
        <text x={x0 + 908} y={y0 + 162} fontSize={6.5} fill="#e8eaed" textAnchor="middle" fontFamily={MONO}>{fix(pbs, 0)}/{fix(pbsCap, 0)}</text>
      </g>
      <g fontFamily={MONO} fontSize={6.5} fill="#e8eaed">
        <text x={x0 + 10} y={y0 + 168}>last {t('PAINT_LINE_LastBody_Id') || '—'} · {t('PAINT_LINE_LastBody_Color') || ''} · {fix(n('PAINT_LINE_LastBody_FilmTotal'), 1)} µm</text>
        <text x={x0 + 330} y={y0 + 168} fill={/ok/i.test(t('PAINT_LINE_LastBody_Result') || '') ? '#7be495' : '#ff8a80'}>{t('PAINT_LINE_LastBody_Result') || ''}</text>
        <text x={x0 + 380} y={y0 + 168} fill="#9aa4ad">on line {t('PAINT_LINE_BodiesOnLine') ?? '—'} · repairs {t('PAINT_LINE_Repairs') ?? '—'}</text>
      </g>
    </g>
  );
}

function PaintStation({ label, x, y, w, kind, n, t, run, bcColor }) {
  const lines = [];
  let body = null;
  if (kind === 'pt' || kind === 'ed') {
    const ed = kind === 'ed';
    body = (
      <g>
        <rect x={x + 4} y={y + 62} width={w - 8} height={44} rx={3} fill="url(#ap-dark)" />
        <rect x={x + 8} y={y + 66} width={w - 16} height={38} rx={2} fill={ed ? 'url(#ap-ed)' : 'url(#ap-pt)'} />
        <rect x={x + 8} y={y + 66} width={w - 16} height={3} fill="#fff" opacity=".25" />
        {run && <rect x={x + 8} y={y + 66} width={w - 16} height={38} fill="#fff" opacity=".06" className="ap-shimmer" />}
        {ed && run && <path d={`M${x + 14} ${y + 74} l6 6 l-4 0 l6 8`} stroke="#80d8ff" strokeWidth={1} fill="none" className="v-flicker" />}
      </g>
    );
    if (ed) { lines.push(`${fix(n('ED_Voltage'), 0)} V · ${fix(n('ED_BathTemp'), 1)}°C`, `${fix(n('ED_FilmBuild'), 1)} µm · ${fix(n('ED_SolidsPct'), 0)}% sol`); }
    else { lines.push(`${fix(n('PT_BathTemp'), 1)}°C`, `${fix(n('PT_SprayPressure'), 2)} bar`); }
  } else if (kind === 'oven1' || kind === 'oven2') {
    const p = kind === 'oven1' ? 'ED_OVEN' : 'TC_OVEN';
    const temp = n(`${p}_Temperature`);
    body = (
      <g>
        <rect x={x} y={y + 6} width={w} height={96} rx={4} fill="url(#ap-oven)" filter="url(#rl-plastic)" />
        <rect x={x + 6} y={y + 20} width={w - 12} height={66} rx={2} fill="#2a1a12" opacity=".85" />
        <rect x={x + 6} y={y + 20} width={w - 12} height={66} rx={2} fill="#ff7a2a" opacity={0.15 + 0.25 * Math.min(1, temp / 200)} className={run ? 'ap-shimmer' : undefined} />
        {Array.from({ length: Math.floor(w / 22) }, (_, i) => <rect key={i} x={x + 10 + i * 22} y={y + 90} width={12} height={8} rx={1} fill="#ff6a1a" opacity={run ? 0.7 : 0.2} />)}
        <Vents x={x + 10} y={y + 9} w={w - 20} n={2} gap={4} color="#6f777e" />
      </g>
    );
    lines.push(`${fix(temp, 1)}°C · exh ${fix(n(`${p}_ExhaustTemp`), 0)}°C`, `${t(`${p}_BodiesInOven`) ?? '—'} bodies inside`);
  } else {
    const bc = kind === 'bc';
    const p = bc ? 'BOOTH_BC' : 'BOOTH_CC';
    const mist = bc ? bcColor : '#e9f4ff';
    body = (
      <g>
        <rect x={x} y={y + 6} width={w} height={96} rx={3} fill="#dfe6ea" opacity=".2" stroke="#9fb3c0" />
        <rect x={x + 4} y={y + 10} width={w - 8} height={88} fill="url(#rl-glass)" opacity=".18" />
        {[x + 18, x + w - 18].map((rx, i) => (
          <g key={rx}>
            <rect x={rx - 6} y={y + 90} width={12} height={10} fill="url(#ap-dark)" />
            <g transform={`translate(${rx} ${y + 90}) scale(${i ? -1 : 1} 1)`}>
              <g className={'ap-swing' + (run ? '' : ' v-paused')} style={{ '--v-dur': `${2.6 + i * 0.7}s`, transformOrigin: '0px 0px' }}>
                <path d="M-3 0 L2 -30 L8 -29 L3 0 Z" fill="#eef1f3" stroke="#9aa3ab" strokeWidth={0.6} />
                <path d="M4 -31 L22 -26 L21 -22 L4 -26 Z" fill="#eef1f3" stroke="#9aa3ab" strokeWidth={0.6} />
                <circle cx={23} cy={-23} r={2.5} fill="#55595e" />
                {run && <ellipse cx={33} cy={-20} rx={11} ry={6} fill={mist} opacity=".55" className="v-pulse" filter="url(#rl-glow)" />}
              </g>
            </g>
          </g>
        ))}
      </g>
    );
    lines.push(`${fix(n(`${p}_Temperature`), 1)}°C · ${fix(n(`${p}_Humidity`), 0)}%RH`, `${fix(n(`${p}_Airflow`), 2)} m/s · ${fix(n(`${p}_FilmBuild`), 1)} µm`);
  }
  return (
    <g>
      <title>{`${label}: ${lines.join(', ')}`}</title>
      {body}
      <rect x={x} y={y + 106} width={w} height={22} rx={2} fill="#0f1113" opacity=".85" />
      <text x={x + 4} y={y + 114} fontSize={6.5} fill="#eef0f2" fontWeight={700} fontFamily={SANS}>{label}{kind === 'bc' && <tspan fill={bcColor} fontWeight={400}> · {String(t('BOOTH_BC_Color') || '')}</tspan>}</text>
      {lines.map((l, i) => <text key={i} x={x + 4} y={y + 121 + i * 7} fontSize={5.8} fill="#cfd5da" fontFamily={MONO}>{l}</text>)}
    </g>
  );
}

/* ── general assembly ───────────────────────────────────────────────────────── */
function GaLine({ hmi, n, t, has, live }) {
  const code = n('GA_LINE_State');
  const speed = n('GA_LINE_LineSpeed');
  const run = live && code === 1 && speed > 0;
  const x0 = 16, y0 = 452, w = 742, h = 236;
  const takt = Math.max(1, n('GA_LINE_TaktTime') || 60), rem = n('GA_LINE_TaktRemaining');
  const pitch = 92;
  /* a skillet pitch is ~6 m: time per pitch from the live line speed */
  const dur = `${Math.min(240, Math.max(4, (6 / Math.max(0.05, speed)) * 60))}s`;
  const stations = 30, perRow = 15;
  const latest = String(t('ANDON_Latest_Station') || '');
  const latestNo = +(latest.match(/(\d+)$/) || [])[1] || 0;
  const andonOn = n('ANDON_ActiveCount') > 0 && !/CLEAR/i.test(t('ANDON_Latest_State') || '');
  const colour = paintHex(t('GA_LINE_Station1_Color'));
  const canPull = has('Sim_AndonPull');
  const rows = [y0 + 58, y0 + 150];
  return (
    <g>
      <Area x={x0} y={y0} w={w} h={h} title="GENERAL ASSEMBLY" code={code} sub={`${fix(n('GA_LINE_JPH'), 1)} JPH · ${fix(speed, 1)} m/min · ${t('GA_LINE_VehiclesCompleted') ?? '—'} built`} />
      {rows.map((ry, r) => (
        <g key={r}>
          {/* skillet conveyor in the floor */}
          <rect x={x0 + 12} y={ry + 26} width={w - 24} height={14} rx={2} fill="#2b3035" />
          <rect x={x0 + 12} y={ry + 26} width={w - 24} height={3} fill="url(#ap-hatch)" opacity=".7" />
          <clipPath id={`ap-ga-clip-${r}`}><rect x={x0 + 12} y={ry - 30} width={w - 24} height={72} /></clipPath>
          <g clipPath={`url(#ap-ga-clip-${r})`}>
            <g className={'v-slide' + (run ? '' : ' v-paused')} style={{ '--v-dur': dur, '--v-step': `${pitch}px` }}>
              {Array.from({ length: Math.ceil(w / pitch) + 1 }, (_, i) => {
                const bx = x0 - pitch + 12 + i * pitch;
                const lead = r === 0 && i === 1;
                return (
                  <g key={i}>
                    <rect x={bx + 2} y={ry + 27} width={pitch - 6} height={12} rx={1} fill="url(#rl-steel)" filter="url(#rl-brushed)" />
                    <Car x={bx + 6} y={ry - 2} w={78} stage={r === 1 ? 'trim' : 'paint'} color={lead ? colour : paintHex(['white', 'silver', 'black', 'blue', 'red', 'grey', 'white'][(i + r * 3) % 7])} />
                  </g>
                );
              })}
            </g>
          </g>
          {/* andon cord with a lamp per station; tap a station to pull its cord */}
          <path d={`M${x0 + 12} ${ry - 26} H${x0 + w - 12}`} stroke="#ffd60a" strokeWidth={1.4} />
          {Array.from({ length: perRow }, (_, i) => {
            const no = r * perRow + i + 1;
            const sx = x0 + 12 + (i + 0.5) * ((w - 24) / perRow);
            const pulled = andonOn && no === latestNo;
            const lamp = (
              <g>
                <rect x={sx - 18} y={ry - 38} width={36} height={8} fill="transparent" />
                <Led x={sx} y={ry - 26} r={3.2} color={pulled ? 'yellow' : 'green'} mode={live ? (pulled ? 'blink' : 'on') : 'off'} />
                <text x={sx} y={ry - 33} fontSize={5.2} fill="#cfd5da" textAnchor="middle" fontFamily={MONO}>{no <= 10 ? 'T' : no <= 20 ? 'CH' : 'FN'}{String(no).padStart(2, '0')}</text>
              </g>
            );
            return canPull
              ? <Btn key={no} onPress={() => hmi.write('Sim_AndonPull', no, `Andon cord pulled at station ${no}`)} label={`Pull the andon cord at station ${no}`}>{lamp}</Btn>
              : <g key={no}>{lamp}</g>;
          })}
          {Array.from({ length: perRow + 1 }, (_, i) => <rect key={i} x={x0 + 11 + i * ((w - 24) / perRow)} y={ry + 42} width={2} height={6} fill="#ffd60a" opacity=".6" />)}
        </g>
      ))}
      {/* takt bar, station 1 job and controls */}
      <g>
        <rect x={x0 + 12} y={y0 + 14} width={240} height={9} rx={2} fill="#111" stroke="#3a3f45" />
        <rect x={x0 + 13} y={y0 + 15} width={238 * Math.max(0, Math.min(1, 1 - rem / takt))} height={7} rx={1.5} fill={rem < 10 ? COLORS.amber : COLORS.green} style={{ transition: 'width 1s linear' }} />
        <text x={x0 + 258} y={y0 + 22} fontSize={7} fill="#e8eaed" fontFamily={MONO}>TAKT {fix(rem, 0)}/{fix(takt, 0)} s</text>
        {has('GA_LINE_TaktTime') && <SetChip x={x0 + 336} y={y0 + 12} w={70} label="TAKT" tag="GA_LINE_TaktTime" value={takt} unit=" s" hmi={hmi} />}
        <text x={x0 + 414} y={y0 + 21} fontSize={6.5} fill="#cfd5da" fontFamily={MONO}>ST1 {t('GA_LINE_Station1_Model') || ''} {t('GA_LINE_Station1_Trim') || ''} · {t('GA_LINE_Station1_Color') || ''}</text>
        <rect x={x0 + 404} y={y0 + 15} width={6} height={6} rx={1} fill={colour} stroke="#000" strokeWidth={0.5} />
      </g>
      <g fontFamily={MONO} fontSize={6.5}>
        <text x={x0 + 12} y={y0 + h - 8} fill="#cfd5da">VIN {t('GA_LINE_Station1_VIN') || '—'} → last off {t('GA_LINE_LastOff_VIN') || '—'}</text>
        <text x={x0 + w - 12} y={y0 + h - 8} fill="#9aa4ad" textAnchor="end">starved {fix(n('GA_LINE_StarvedMinutes'), 1)} min · stopped {fix(n('GA_LINE_LineStopMinutes'), 1)} min{canPull ? ' · tap a lamp to pull the cord' : ''}</text>
      </g>
      {code === 5 && <text x={x0 + w / 2} y={y0 + 110} fontSize={16} fill={COLORS.red} textAnchor="middle" fontWeight={700} className="v-blink" fontFamily={SANS}>ANDON STOP · {latest}</text>}
    </g>
  );
}

/* ── end of line ────────────────────────────────────────────────────────────── */
function Eol({ n, t, live }) {
  const x0 = 768, y0 = 452, w = 220, h = 236;
  const tests = [['EOL_ALIGN', 'WHEEL ALIGNMENT', 'align'], ['EOL_ROLL', 'ROLLS TEST', 'roll'], ['EOL_BRAKE', 'BRAKE TEST', 'brake'], ['EOL_WATER', 'WATER TEST', 'water']];
  return (
    <g>
      <Area x={x0} y={y0} w={w} h={h} title="END OF LINE" sub={`FTT ${fix(n('EOL_FTT'), 1)}%`} />
      {tests.map(([p, label, kind], i) => {
        const y = y0 + 14 + i * 50;
        const res = String(t(`${p}_Result`) || '');
        const pass = /pass/i.test(res);
        return (
          <g key={p}>
            <title>{`${label}: ${res || '—'} · ${t(`${p}_VIN`) || ''} · ${t(`${p}_Tested`) ?? 0} tested, ${t(`${p}_Failed`) ?? 0} failed`}</title>
            <rect x={x0 + 8} y={y} width={w - 16} height={46} rx={3} fill="#22272c" opacity=".9" />
            <rect x={x0 + 12} y={y + 34} width={96} height={6} fill="url(#ap-dark)" />
            {kind === 'roll' && [x0 + 30, x0 + 89].map(cx => (
              <g key={cx} className={'v-spin' + (live ? '' : ' v-paused')} style={{ '--v-dur': '.3s' }}>
                <circle cx={cx} cy={y + 38} r={5} fill="url(#rl-steel)" stroke="#333" /><path d={`M${cx - 5} ${y + 38} h10`} stroke="#333" />
              </g>
            ))}
            <Car x={x0 + 14} y={y + 8} w={90} stage="trim" color={paintHex(['white', 'silver', 'blue', 'black'][i])} />
            {kind === 'align' && live && <path d={`M${x0 + 26} ${y + 40} l-10 -14 M${x0 + 94} ${y + 40} l10 -14`} stroke="#ff3b30" strokeWidth={0.8} className="v-flicker" />}
            {kind === 'water' && live && Array.from({ length: 6 }, (_, j) => <path key={j} d={`M${x0 + 20 + j * 16} ${y + 2} v12`} stroke="#7fd3ff" strokeWidth={1} strokeDasharray="2 3" className="v-belt" style={{ '--v-dur': '.6s' }} />)}
            <text x={x0 + 114} y={y + 11} fontSize={6.5} fill="#eef0f2" fontWeight={700} fontFamily={SANS}>{label}</text>
            <Led x={x0 + 120} y={y + 22} r={4} color={pass ? 'green' : 'red'} mode={live && res ? 'on' : 'off'} />
            <text x={x0 + 128} y={y + 25} fontSize={8} fill={pass ? '#7be495' : '#ff8a80'} fontWeight={700} fontFamily={MONO}>{res || '—'}</text>
            <text x={x0 + 114} y={y + 35} fontSize={5.6} fill="#cfd5da" fontFamily={MONO}>{kind === 'align' ? `toe ${fix(n(`${p}_ToeTotal`), 3)}°` : kind === 'roll' ? `${fix(n(`${p}_MaxSpeed`), 0)} km/h` : kind === 'brake' ? `F ${fix(n(`${p}_ForceFront`), 1)} R ${fix(n(`${p}_ForceRear`), 1)} kN` : (t(`${p}_LeakDetected`) ? 'LEAK' : 'no leak')}</text>
            <text x={x0 + 114} y={y + 43} fontSize={5.4} fill="#8f99a2" fontFamily={MONO}>{t(`${p}_Tested`) ?? 0} / {t(`${p}_Failed`) ?? 0} fail</text>
          </g>
        );
      })}
      <g fontFamily={MONO} fontSize={6.5} fill="#e8eaed">
        <text x={x0 + 10} y={y0 + h - 18}>shipped {t('EOL_Shipped') ?? '—'} · repair {t('EOL_InRepair') ?? '—'}</text>
        <text x={x0 + 10} y={y0 + h - 8} fill="#9aa4ad">queue {t('EOL_Queue') ?? '—'} · failed {t('EOL_Failed') ?? '—'}</text>
      </g>
    </g>
  );
}
