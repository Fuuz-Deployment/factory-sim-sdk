/*
 * DataCenterView.jsx — the ai-datacenter simulator: one AI pod row (original line art, no vendor marks).
 *
 *   overhead      busway A / B with a tap-off box per rack (feed kW), the TCS supply / return manifold with
 *                 coolant moving at the live loop flow, the hot-aisle containment behind the racks
 *   row           CDU-A, four liquid-cooled NVL72-class racks, CDU-B. Each rack: management switch, power shelves
 *                 (PSU LEDs), 18 compute trays (status LED, four GPU heat cells, hottest-GPU °C) and 9 switch trays
 *                 with port activity; the side manifolds flow with the rack's liquid flow. Per-tray values are
 *                 spread from the rack's Modbus telemetry (hottest GPU, util, throttling) — per-GPU truth lives in
 *                 DCGM / Prometheus — and the clogged tray / XID GPU settings are shown where the model puts them.
 *                 Each CDU: touch screen (supply / return, flow, DP, valve), two pumps turning at their speed,
 *                 the plate heat exchanger, reservoir level and leak lamp.
 *   floor         cold-aisle perforated tiles with air rising at the CRAH fan speed; UPS-A / UPS-B, CRAH-1 / -2,
 *                 the dry-cooler plant and the EPMS panel (PUE, IT / facility kW, jobs, phase).
 *
 * Interactive (writable holding registers 1000-1008 only): CDU supply setpoints, DP setpoint and CDU enable on the
 * CDU screens; GPU power cap (tap or 800 / 1000 / 1200 W), CRAH supply-air and FWS setpoints and ALARM RESET
 * (SP_AlarmReset = 1, then acknowledge) on the EPMS panel.
 */
import React from 'react';
import { ViewStyles, RealDefs, Led, Screw, Vents, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { Btn } from './panel.jsx';

const W = 1000, H = 760;
const FONT = 'Roboto, sans-serif', MONO = '"Roboto Mono", ui-monospace, monospace';
const RACKS = ['R01', 'R02', 'R03', 'R04'];
const TRAYS = 18;

/* temperature → heat-map colour */
const HEAT = [[25, [59, 130, 246]], [50, [34, 197, 94]], [70, [234, 200, 8]], [82, [249, 115, 22]], [90, [220, 38, 38]]];
function heat(t) {
  if (!Number.isFinite(t)) { return '#333'; }
  if (t <= HEAT[0][0]) { return `rgb(${HEAT[0][1]})`; }
  for (let i = 1; i < HEAT.length; i++) {
    const [t1, c1] = HEAT[i], [t0, c0] = HEAT[i - 1];
    if (t <= t1) { const f = (t - t0) / (t1 - t0); return `rgb(${c0.map((c, j) => Math.round(c + (c1[j] - c) * f)).join(',')})`; }
  }
  return `rgb(${HEAT[HEAT.length - 1][1]})`;
}
/* a stable 0..1 per tray so the spread does not jump between renders */
const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const flowDur = (lpm, design) => `${Math.max(0.25, Math.min(6, (design / Math.max(1, lpm)) * 1.1))}s`;

export default function DataCenterView({ s, hmi, state }) {
  const tags = state.tags || [];
  const byId = new Map(tags.map(t => [t.id, t]));
  const v = id => s.num(id);
  const wt = id => { const t = byId.get(id); return t && t.writable ? t : null; };
  const settings = state.settings || {};
  const blocked = /^r0?(\d+)-ct0?(\d+)$/i.exec(String(settings.blockedTray || '').trim());
  const xid = /^r0?(\d+)-ct0?(\d+)(?::(\d+))?$/i.exec(String(settings.xidGpu || '').trim());
  const phase = v('SITE_Phase');
  const on = s.powered;
  const id = s.device.identity || {};
  const ctx = { s, v, wt, hmi, on, phase, blocked, xid };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${id.model || 'AI pod'} (${s.device.name || ''}): liquid-cooled GPU rack row, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="dc-rack" x1="0" x2="1"><stop offset="0" stopColor="#2a2d31" /><stop offset=".06" stopColor="#1b1d20" /><stop offset=".94" stopColor="#16181a" /><stop offset="1" stopColor="#0c0d0e" /></linearGradient>
        <linearGradient id="dc-tray" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3b3f45" /><stop offset=".5" stopColor="#25282c" /><stop offset="1" stopColor="#1a1c1f" /></linearGradient>
        <linearGradient id="dc-psu" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7d838a" /><stop offset="1" stopColor="#4a4f55" /></linearGradient>
        <linearGradient id="dc-cab" x1="0" x2="1"><stop offset="0" stopColor="#eef0f2" /><stop offset=".6" stopColor="#dadde0" /><stop offset="1" stopColor="#c1c5c9" /></linearGradient>
        <linearGradient id="dc-cab-d" x1="0" x2="1"><stop offset="0" stopColor="#4a4f56" /><stop offset=".5" stopColor="#3a3e44" /><stop offset="1" stopColor="#2a2d31" /></linearGradient>
        <linearGradient id="dc-blue" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7cb7ff" /><stop offset=".45" stopColor="#2b6fd6" /><stop offset="1" stopColor="#173f80" /></linearGradient>
        <linearGradient id="dc-red" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff9a8a" /><stop offset=".45" stopColor="#d23a2a" /><stop offset="1" stopColor="#7a1a12" /></linearGradient>
        <linearGradient id="dc-blue-v" x1="0" x2="1"><stop offset="0" stopColor="#7cb7ff" /><stop offset=".45" stopColor="#2b6fd6" /><stop offset="1" stopColor="#173f80" /></linearGradient>
        <linearGradient id="dc-red-v" x1="0" x2="1"><stop offset="0" stopColor="#ff9a8a" /><stop offset=".45" stopColor="#d23a2a" /><stop offset="1" stopColor="#7a1a12" /></linearGradient>
        <linearGradient id="dc-hot" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ff5a2a" stopOpacity=".28" /><stop offset="1" stopColor="#ff5a2a" stopOpacity="0" /></linearGradient>
        <linearGradient id="dc-cold" x1="0" x2="0" y1="1" y2="0"><stop offset="0" stopColor="#3b9bff" stopOpacity=".28" /><stop offset="1" stopColor="#3b9bff" stopOpacity="0" /></linearGradient>
        <linearGradient id="dc-floor" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#c9cdd2" /><stop offset="1" stopColor="#a9aeb4" /></linearGradient>
        <linearGradient id="dc-lcd" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#0f1a24" /><stop offset="1" stopColor="#09111a" /></linearGradient>
        <linearGradient id="dc-bus" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#d7dade" /><stop offset=".5" stopColor="#a5abb1" /><stop offset="1" stopColor="#7f868d" /></linearGradient>
        <pattern id="dc-perf" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#b7bcc2" /><circle cx="3" cy="3" r="1.3" fill="#5d636a" /></pattern>
        <pattern id="dc-mesh" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#15171a" /><circle cx="2" cy="2" r="1.1" fill="#3a3e44" /></pattern>
        <radialGradient id="dc-imp" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#e6e9ec" /><stop offset=".6" stopColor="#9da3aa" /><stop offset="1" stopColor="#5d636a" /></radialGradient>
      </defs>

      <Overhead ctx={ctx} />
      <Cdu ctx={ctx} x={14} unit="CDUA" label="CDU-A" spTag="SP_CduASupplySP" enTag="SP_CduAEnable" />
      {RACKS.map((r, k) => <Rack key={r} ctx={ctx} k={k} r={r} x={162 + k * 168} />)}
      <Cdu ctx={ctx} x={834} unit="CDUB" label="CDU-B" spTag="SP_CduBSupplySP" enTag="SP_CduBEnable" />
      <ColdAisle ctx={ctx} />
      <Ups ctx={ctx} x={14} unit="UPSA" label="UPS-A" />
      <Ups ctx={ctx} x={170} unit="UPSB" label="UPS-B" />
      <Crah ctx={ctx} x={326} unit="CRAH1" label="CRAH-1" />
      <Crah ctx={ctx} x={452} unit="CRAH2" label="CRAH-2" />
      <Plant ctx={ctx} x={578} />
      <Epms ctx={ctx} x={744} />
      {!on && <rect x={0} y={0} width={W} height={H} fill="#000" opacity=".35" pointerEvents="none" />}
    </svg>
  );
}

/* ───────── overhead: busways, manifold, hot aisle ───────── */
function Overhead({ ctx }) {
  const { v, on } = ctx;
  const flow = v('CDUA_Flow') + v('CDUB_Flow');
  const dur = flowDur(flow, 680);
  const moving = on && flow > 5;
  return (
    <g>
      {/* hot aisle containment behind the racks */}
      <rect x={150} y={84} width={684} height={40} fill="url(#dc-hot)" />
      <text x={743} y={98} fontSize={6.5} fill="#b4441f" textAnchor="middle" fontFamily={FONT} letterSpacing={0.6}>HOT AISLE CONTAINMENT (REAR)</text>
      {/* busway A / B */}
      {[['A', 8], ['B', 26]].map(([f, y]) => (
        <g key={f}>
          <rect x={150} y={y} width={684} height={12} rx={2} fill="url(#dc-bus)" filter="url(#rl-soft)" />
          <text x={156} y={y + 9} fontSize={7} fill="#333" fontWeight={700} fontFamily={FONT}>BUSWAY {f} · UPS-{f}</text>
        </g>
      ))}
      {RACKS.map((r, k) => {
        const x = 162 + k * 168;
        return [['A', 8, 104], ['B', 26, 120]].map(([f, y, dx]) => (
          <g key={r + f}>
            <title>{`${r} feed ${f}: ${fix(v(`${r}_Feed${f}Kw`), 1)} kW`}</title>
            <rect x={x + dx - 2} y={y + 12} width={4} height={60 - (y - 8)} fill="#1b1b1b" />
            <rect x={x + dx - 14} y={y - 3} width={28} height={18} rx={2} fill={f === 'A' ? '#3a3e44' : '#22252a'} stroke="#111" />
            <text x={x + dx} y={y + 9} fontSize={6} fill="#e8e8e8" textAnchor="middle" fontFamily={MONO}>{fix(v(`${r}_Feed${f}Kw`), 0)}kW</text>
          </g>
        ));
      })}
      {/* TCS manifold: supply (blue) and return (red), across the row */}
      <rect x={84} y={50} width={820} height={12} rx={6} fill="url(#dc-blue)" />
      <rect x={84} y={66} width={820} height={12} rx={6} fill="url(#dc-red)" />
      <line x1={84} y1={56} x2={904} y2={56} stroke="#d8ecff" strokeWidth={2} strokeDasharray="6 14" opacity=".7" className={'v-belt' + (moving ? '' : ' v-paused')} style={{ '--v-dur': dur }} />
      <line x1={904} y1={72} x2={84} y2={72} stroke="#ffd9d2" strokeWidth={2} strokeDasharray="6 14" opacity=".6" className={'v-belt' + (moving ? '' : ' v-paused')} style={{ '--v-dur': dur, animationDirection: 'reverse' }} />
      <text x={242} y={98} fontSize={6.5} fill="#2b6fd6" textAnchor="middle" fontWeight={700} fontFamily={FONT}>TCS {fix(v('CDUA_SupplyTemp'), 1)} °C · {fix(flow, 0)} L/min</text>
      {RACKS.map((r, k) => {
        const x = 162 + k * 168;
        return (
          <g key={r}>
            <rect x={x + 4} y={58} width={7} height={46} fill="url(#dc-blue-v)" />
            <rect x={x + 149} y={74} width={7} height={30} fill="url(#dc-red-v)" />
            <circle cx={x + 7.5} cy={56} r={5} fill="url(#rl-steel)" stroke="#555" />
            <circle cx={x + 152.5} cy={72} r={5} fill="url(#rl-steel)" stroke="#555" />
          </g>
        );
      })}
      {[84, 904].map(x => (
        <g key={x}>
          <rect x={x - 6} y={50} width={12} height={54} fill="url(#dc-blue-v)" />
          <rect x={x + 10} y={66} width={12} height={38} fill="url(#dc-red-v)" />
        </g>
      ))}
    </g>
  );
}

/* ───────── an NVL72-class rack ───────── */
function Rack({ ctx, k, r, x }) {
  const { s, v, on, phase, blocked, xid } = ctx;
  const y = 104, w = 160, h = 488;
  const status = v(`${r}_Status`);
  const gmax = v(`${r}_GpuTempMax`), sup = v(`${r}_LiquidSupply`) || 30, util = v(`${r}_GpuUtil`), thr = v(`${r}_GpusThrottling`);
  const kw = v(`${r}_Kw`), flow = v(`${r}_LiquidFlow`);
  const leak = v(`${r}_Leak`) > 0;
  const isBlocked = t => blocked && +blocked[1] === k + 1 && +blocked[2] === t + 1;
  const isXid = t => xid && +xid[1] === k + 1 && +xid[2] === t + 1;
  /* spread: higher trays see warmer coolant; one tray carries the rack's hottest GPU */
  const raw = Array.from({ length: TRAYS }, (_, t) => (t / (TRAYS - 1)) * 0.55 + hash(k + 1, t + 1) * 0.45);
  const bIdx = raw.findIndex((_, t) => isBlocked(t));
  const top = bIdx >= 0 ? bIdx : raw.indexOf(Math.max(...raw));
  const rest = Math.max(...raw.filter((_, t) => t !== top));
  const trayTemp = t => {
    if (t === top) { return gmax; }
    const f = bIdx >= 0 ? 0.8 + 0.14 * (raw[t] / rest) : 0.8 + 0.2 * (raw[t] / Math.max(...raw));
    return sup + (gmax - sup) * f;
  };
  const trayUtil = t => (r === 'R04' ? (t < 12 ? util * 1.2 : util * 0.6 * (hash(t, 9) > 0.4 ? 1 : 0)) : util);
  const u = 12;
  const order = [['mgmt'], ...Array(4).fill(['ps']), ...Array.from({ length: 10 }, (_, i) => ['ct', i]), ...Array.from({ length: 9 }, (_, i) => ['sw', i]), ...Array.from({ length: 8 }, (_, i) => ['ct', 10 + i]), ...Array(4).fill(['ps'])];
  const ix = x + 12, iw = w - 24, y0 = y + 22;
  const dur = flowDur(flow, 170);
  const moving = on && flow > 5;
  const head = status >= 3 || leak ? '#8e1b1b' : status === 2 || thr > 0 ? '#7a5a12' : '#1d2a36';
  let ps = 0;
  return (
    <g>
      <title>{`${r}: ${fix(kw, 1)} kW, GPU util ${fix(util, 1)} %, hottest GPU ${fix(gmax, 1)} °C, ${thr} throttling, inlet ${fix(v(`${r}_InletTemp`), 1)} °C / exhaust ${fix(v(`${r}_OutletTemp`), 1)} °C`}</title>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={3} fill="url(#dc-rack)" /></g>
      <rect x={x + 1} y={y + 1} width={w - 2} height={2} fill="#fff" opacity=".12" />
      {/* header plate */}
      <rect x={x + 6} y={y + 4} width={w - 12} height={15} rx={2} fill={head} />
      <text x={x + 11} y={y + 14.5} fontSize={8} fill="#fff" fontWeight={700} fontFamily={FONT}>{r}</text>
      <text x={x + w - 11} y={y + 14.5} fontSize={7} fill="#e6edf3" textAnchor="end" fontFamily={MONO}>{fix(kw, 1)} kW · {fix(v(`${r}_PowerUsedPct`), 0)}%</text>
      {/* side manifolds: supply left, return right */}
      <rect x={x + 3} y={y0} width={6} height={u * 36} fill="url(#dc-blue-v)" opacity=".9" />
      <rect x={x + w - 9} y={y0} width={6} height={u * 36} fill="url(#dc-red-v)" opacity=".9" />
      <line x1={x + 6} y1={y0} x2={x + 6} y2={y0 + u * 36} stroke="#d8ecff" strokeWidth={1.5} strokeDasharray="4 10" className={'v-belt' + (moving ? '' : ' v-paused')} style={{ '--v-dur': dur }} />
      <line x1={x + w - 6} y1={y0 + u * 36} x2={x + w - 6} y2={y0} stroke="#ffd9d2" strokeWidth={1.5} strokeDasharray="4 10" className={'v-belt' + (moving ? '' : ' v-paused')} style={{ '--v-dur': dur }} />
      {order.map(([kind, t], i) => {
        const yy = y0 + i * u;
        if (kind === 'mgmt') {
          return (
            <g key={i}>
              <rect x={ix} y={yy} width={iw} height={u - 1} rx={1} fill="url(#dc-tray)" />
              {Array.from({ length: 24 }, (_, p) => <rect key={p} x={ix + 6 + p * 5.2} y={yy + 3} width={4} height={4} fill="#050505" stroke="#444" strokeWidth={0.4} />)}
              {Array.from({ length: 24 }, (_, p) => <rect key={'l' + p} x={ix + 6 + p * 5.2} y={yy + 8} width={4} height={1.4} fill={on && s.linkUp ? COLORS.green : '#1d3b25'} className={on && s.comm.rate > 0 && p % 3 === 0 ? 'v-flicker' : undefined} />)}
            </g>
          );
        }
        if (kind === 'ps') {
          const n = ps++;
          return (
            <g key={i}>
              <rect x={ix} y={yy} width={iw} height={u - 1} rx={1} fill="#2b2e33" />
              {Array.from({ length: 6 }, (_, m) => (
                <g key={m}>
                  <rect x={ix + 2 + m * 22.6} y={yy + 1} width={21} height={u - 3} rx={1} fill="url(#dc-psu)" />
                  <rect x={ix + 4 + m * 22.6} y={yy + 2.5} width={10} height={u - 6} fill="url(#dc-mesh)" />
                  <circle cx={ix + 18 + m * 22.6} cy={yy + u / 2 - 0.5} r={1.5} fill={on ? COLORS.green : '#1d3b25'} />
                </g>
              ))}
              {n === 0 && <title>{`Power shelves: feed A ${fix(v(`${r}_FeedAKw`), 1)} kW, feed B ${fix(v(`${r}_FeedBKw`), 1)} kW`}</title>}
            </g>
          );
        }
        if (kind === 'sw') {
          return (
            <g key={i}>
              <rect x={ix} y={yy} width={iw} height={u - 1} rx={1} fill="url(#dc-tray)" />
              <rect x={ix + 2} y={yy + 2} width={14} height={u - 5} fill="url(#dc-mesh)" />
              {Array.from({ length: 18 }, (_, p) => (
                <g key={p}>
                  <rect x={ix + 20 + p * 6.2} y={yy + 2.5} width={5} height={5} fill="#0a0a0a" stroke="#4a4f55" strokeWidth={0.4} />
                  <rect x={ix + 20 + p * 6.2} y={yy + 8.3} width={5} height={1.2} fill={on && util > 1 ? COLORS.green : '#1d3b25'} className={on && util > 1 && (p + t) % 4 === 0 ? 'v-flicker' : undefined} />
                </g>
              ))}
              <circle cx={ix + iw - 4} cy={yy + u / 2 - 0.5} r={1.6} fill={on ? COLORS.blue : '#152a40'} />
            </g>
          );
        }
        /* compute tray */
        const temp = trayTemp(t);
        const bad = isXid(t);
        const hot = isBlocked(t) || (thr > 0 && t === top) || temp > 85;
        const tu = Math.min(100, trayUtil(t));
        const ledC = bad ? 'red' : hot ? 'amber' : tu > 2 ? 'green' : 'blue';
        const ledM = !on ? 'off' : bad ? 'blink' : hot ? 'blink' : phase === 2 && r !== 'R04' ? 'blink' : 'on';
        const host = `${r.toLowerCase()}-ct${String(t + 1).padStart(2, '0')}`;
        return (
          <g key={i}>
            <title>{`${host}: hottest GPU ~${fix(temp, 1)} °C, util ~${fix(tu, 0)} %, ~${fix((kw * 0.86) / TRAYS * (0.6 + 0.4 * tu / Math.max(1, util)), 1)} kW${bad ? `, GPU ${xid[3] ?? '?'} fell off the bus (XID 79)` : ''}${isBlocked(t) ? ', cold plates clogged (flow 15 %)' : ''} — spread from rack telemetry; per-GPU values are in DCGM`}</title>
            <rect x={ix} y={yy} width={iw} height={u - 1} rx={1} fill="url(#dc-tray)" stroke={hot ? COLORS.amber : bad ? COLORS.red : 'none'} strokeWidth={hot || bad ? 0.8 : 0} />
            <rect x={ix + 1} y={yy + 0.5} width={iw - 2} height={1} fill="#fff" opacity=".1" />
            <Led x={ix + 5} y={yy + u / 2 - 0.5} r={2} color={ledC} mode={ledM} />
            <text x={ix + 10} y={yy + 8} fontSize={5.4} fill="#c9d1d9" fontFamily={MONO}>ct{String(t + 1).padStart(2, '0')}</text>
            {[0, 1, 2, 3].map(g => {
              const gt = temp - (g === (t % 4) ? 0 : 0.6 + hash(t, g + k) * 2.2);
              const dead = bad && +(xid[3] ?? -1) === g;
              return (
                <g key={g}>
                  <rect x={ix + 36 + g * 15} y={yy + 2} width={13} height={u - 5} rx={1} fill={!on || dead ? '#0a0a0a' : heat(gt)} opacity={on ? 0.92 : 0.4} />
                  {dead && <path d={`M${ix + 38 + g * 15} ${yy + 3} l9 ${u - 7} M${ix + 47 + g * 15} ${yy + 3} l-9 ${u - 7}`} stroke={COLORS.red} strokeWidth={1} />}
                </g>
              );
            })}
            <rect x={ix + 98} y={yy + 2} width={14} height={u - 5} fill="url(#dc-mesh)" />
            <text x={ix + iw - 3} y={yy + 8} fontSize={5.6} fill={hot ? COLORS.amber : '#e6edf3'} textAnchor="end" fontFamily={MONO}>{on ? fix(temp, 0) : '--'}°</text>
          </g>
        );
      })}
      {/* bottom: inlet / exhaust, leak rope */}
      <rect x={x + 6} y={y + h - 26} width={w - 12} height={20} rx={2} fill="#101214" />
      <text x={x + 11} y={y + h - 13} fontSize={6.4} fill="#7cb7ff" fontFamily={MONO}>IN {fix(v(`${r}_InletTemp`), 1)}°</text>
      <text x={x + 62} y={y + h - 13} fontSize={6.4} fill="#ff9a8a" fontFamily={MONO}>OUT {fix(v(`${r}_OutletTemp`), 1)}°</text>
      <Led x={x + w - 14} y={y + h - 16} r={2.6} color="red" mode={on && leak ? 'fast' : 'off'} title={leak ? 'Leak detected' : 'Leak rope: dry'} />
      <text x={x + w - 19} y={y + h - 13.5} fontSize={5} fill="#8b9096" textAnchor="end" fontFamily={FONT}>LEAK</text>
    </g>
  );
}

/* ───────── coolant distribution unit ───────── */
function Cdu({ ctx, x, unit, label, spTag, enTag }) {
  const { v, wt, hmi, on } = ctx;
  const y = 104, w = 140, h = 488;
  const st = v(`${unit}_Status`);
  const stTxt = ['OFF', 'RUNNING', 'STANDBY', 'ALARM', 'FAULT'][st] || String(st);
  const head = st >= 3 ? '#8e1b1b' : st === 1 ? '#1f5f2f' : '#5a4a16';
  const leak = v(`${unit}_Leak`) > 0;
  const sp = wt(spTag), dp = wt('SP_DpSP'), en = wt(enTag);
  const enabled = en ? +en.value === 1 : true;
  const line = (yy, label2, val, unit2, tag) => {
    const body = (
      <g className={tag ? 'v-hmi-line' : undefined}>
        <rect x={x + 16} y={yy - 8} width={108} height={11} rx={1.5} fill={tag ? '#1b2a36' : 'transparent'} />
        <text x={x + 19} y={yy} fontSize={6.4} fill="#9fb3c8" fontFamily={FONT}>{label2}</text>
        <text x={x + 121} y={yy} fontSize={7} fill={tag ? '#80d8ff' : '#e8f1f8'} textAnchor="end" fontFamily={MONO}>{val}{unit2 ? ' ' + unit2 : ''}{tag ? ' ✎' : ''}</text>
      </g>
    );
    return tag ? <Btn key={label2} onPress={() => hmi.setpoint(tag.id)} label={`Set ${label} ${label2}`}>{body}</Btn> : <g key={label2}>{body}</g>;
  };
  const pump = (cx, cy, n) => {
    const spd = v(`${unit}_Pump${n}Speed`), ps = v(`${unit}_Pump${n}State`);
    const run = on && ps === 1 && spd > 1;
    const col = ps === 3 ? 'red' : ps === 1 ? 'green' : ps === 2 ? 'amber' : 'white';
    return (
      <g>
        <title>{`${label} pump ${n}: ${['off', 'running', 'standby', 'fault'][ps] || ps}, ${fix(spd, 1)} %`}</title>
        <circle cx={cx} cy={cy + 2} r={21} fill="#000" opacity=".3" />
        <circle cx={cx} cy={cy} r={21} fill="url(#dc-blue-v)" stroke="#173f80" />
        <circle cx={cx} cy={cy} r={15} fill="#0d1620" />
        <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.15, 30 / Math.max(1, spd))}s` }}>
          <circle cx={cx} cy={cy} r={14} fill="#0d1620" />
          {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M${cx} ${cy} q 8 -6 12 -2 q -6 -2 -12 2 z`} fill="url(#dc-imp)" stroke="#9da3aa" strokeWidth={0.6} transform={`rotate(${i * 60} ${cx} ${cy})`} />)}
          <circle cx={cx} cy={cy} r={3.5} fill="url(#rl-steel)" />
        </g>
        <Led x={cx + 18} y={cy - 18} r={2.6} color={col} mode={!on ? 'off' : ps === 3 ? 'blink' : ps === 0 ? 'off' : 'on'} />
        <text x={cx} y={cy + 32} fontSize={6} fill="#cfd8e0" textAnchor="middle" fontFamily={MONO}>P{n} {fix(spd, 0)}%</text>
      </g>
    );
  };
  const lvl = Math.max(0, Math.min(100, v(`${unit}_ReservoirLevel`)));
  return (
    <g>
      <style>{'.v-hmi-line:hover rect { fill: #24323a }'}</style>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={3} fill="url(#dc-cab)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 4} y={y + 4} width={w - 8} height={h - 8} rx={2} fill="none" stroke="#9ea3a8" />
      {/* touch screen */}
      <rect x={x + 10} y={y + 10} width={w - 20} height={124} rx={4} fill="#1b1d20" />
      <rect x={x + 14} y={y + 14} width={w - 28} height={116} rx={1} fill={on ? 'url(#dc-lcd)' : '#050505'} />
      {on && (
        <g>
          <rect x={x + 14} y={y + 14} width={w - 28} height={13} fill={head} />
          <text x={x + 18} y={y + 23.5} fontSize={7} fill="#fff" fontWeight={700} fontFamily={FONT}>{label} · {stTxt}</text>
          {line(y + 38, 'Supply', fix(v(`${unit}_SupplyTemp`), 1), '°C')}
          {line(y + 49, 'Return', fix(v(`${unit}_ReturnTemp`), 1), '°C')}
          {line(y + 60, 'Supply SP', fix(sp ? sp.value : v(`${unit}_SupplySP`), 1), '°C', sp)}
          {line(y + 71, 'Flow', fix(v(`${unit}_Flow`), 0), 'L/min')}
          {line(y + 82, 'Diff. press.', fix(v(`${unit}_DiffPressure`), 0), 'kPa')}
          {line(y + 93, 'DP SP', fix(dp ? dp.value : 0, 0), 'kPa', dp)}
          {line(y + 104, 'Valve / heat', `${fix(v(`${unit}_ValvePos`), 0)}% ${fix(v(`${unit}_HeatLoad`), 0)}`, 'kW')}
          {line(y + 115, 'FWS in / out', `${fix(v(`${unit}_FwsSupplyTemp`), 1)} / ${fix(v(`${unit}_FwsReturnTemp`), 1)}`, '°C')}
          <text x={x + 18} y={y + 127} fontSize={5.4} fill="#6f8496" fontFamily={FONT}>{fix(v(`${unit}_RunHours`), 0)} h · pumps {fix(v(`${unit}_PumpKw`), 1)} kW</text>
        </g>
      )}
      <path d={`M${x + 14} ${y + 14} h50 l-30 116 h-20 z`} fill="#fff" opacity=".05" pointerEvents="none" />
      {/* enable switch */}
      {en ? (
        <Btn onPress={() => hmi.write(en.id, enabled ? 0 : 1, `${label} ${enabled ? 'disabled' : 'enabled'}`)} label={`${label} ${enabled ? 'enabled: click to disable' : 'disabled: click to enable'} (${en.id})`}>
          <rect x={x + 14} y={y + 140} width={w - 28} height={20} rx={3} fill="#2a2d31" stroke="#111" />
          <rect x={enabled ? x + w / 2 : x + 16} y={y + 142} width={w / 2 - 16} height={16} rx={2} fill={enabled ? '#2e7d32' : '#6d737a'} />
          <text x={x + w / 2} y={y + 153.5} fontSize={7} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{enabled ? 'ENABLED' : 'DISABLED'}</text>
        </Btn>
      ) : null}
      {/* window onto the hydronics */}
      <rect x={x + 12} y={y + 168} width={w - 24} height={268} rx={3} fill="#1c2329" stroke="#5d636a" />
      {/* plate heat exchanger */}
      <rect x={x + 22} y={y + 178} width={46} height={110} rx={2} fill="url(#rl-steel-v)" filter="url(#rl-brushed)" />
      {Array.from({ length: 18 }, (_, i) => <rect key={i} x={x + 24} y={y + 182 + i * 5.8} width={42} height={2} fill="#5d636a" />)}
      <rect x={x + 18} y={y + 176} width={54} height={6} rx={1} fill="#3a3f45" />
      <rect x={x + 18} y={y + 284} width={54} height={6} rx={1} fill="#3a3f45" />
      <text x={x + 45} y={y + 300} fontSize={5.6} fill="#9fb3c8" textAnchor="middle" fontFamily={FONT}>HX · {fix(v(`${unit}_Approach`), 1)} K</text>
      {/* reservoir */}
      <rect x={x + 82} y={y + 178} width={36} height={100} rx={5} fill="#0d1620" stroke="#5d636a" />
      <rect x={x + 85} y={y + 181 + 94 * (1 - lvl / 100)} width={30} height={94 * lvl / 100} rx={3} fill="#2b6fd6" opacity=".75" />
      <rect x={x + 86} y={y + 182} width={4} height={92} fill="#fff" opacity=".12" />
      <text x={x + 100} y={y + 290} fontSize={5.6} fill="#9fb3c8" textAnchor="middle" fontFamily={FONT}>TANK {fix(lvl, 0)}%</text>
      {/* pumps and pipework */}
      <path d={`M${x + 45} ${y + 304} V${y + 330} M${x + 100} ${y + 294} V${y + 330}`} stroke="#2b6fd6" strokeWidth={6} fill="none" />
      {pump(x + 45, y + 352, 1)}
      {pump(x + 100, y + 352, 2)}
      <path d={`M${x + 45} ${y + 395} V${y + 410} H${x + 100} V${y + 395}`} stroke="#2b6fd6" strokeWidth={6} fill="none" />
      <Led x={x + 24} y={y + 424} r={2.8} color="red" mode={on && leak ? 'fast' : 'off'} title={leak ? 'Leak detected' : 'Leak sensor dry'} />
      <text x={x + 30} y={y + 426.5} fontSize={6} fill="#cfd8e0" fontFamily={FONT}>LEAK</text>
      <text x={x + w - 18} y={y + 426.5} fontSize={6} fill="#cfd8e0" textAnchor="end" fontFamily={MONO}>{fix(v(`${unit}_SupplyPressure`), 1)}/{fix(v(`${unit}_ReturnPressure`), 1)} bar</text>
      <rect x={x + 12} y={y + 168} width={w - 24} height={268} rx={3} fill="url(#rl-glass)" opacity=".08" pointerEvents="none" />
      <Vents x={x + 20} y={y + 446} w={w - 40} n={8} gap={4} color="#9ea3a8" />
      {[[x + 9, y + 9], [x + w - 9, y + 9]].map(([a, b]) => <Screw key={a} x={a} y={b} r={2.4} />)}
    </g>
  );
}

/* ───────── floor: cold aisle tiles with rising air ───────── */
function ColdAisle({ ctx }) {
  const { v, on } = ctx;
  const fan = (v('CRAH1_FanSpeed') + v('CRAH2_FanSpeed')) / 2;
  const dur = `${Math.max(0.6, Math.min(6, 120 / Math.max(1, fan)))}s`;
  return (
    <g>
      <rect x={0} y={592} width={W} height={20} fill="url(#dc-floor)" />
      {RACKS.map((r, k) => (
        <g key={r}>
          <rect x={166 + k * 168} y={594} width={152} height={14} fill="url(#dc-perf)" />
          <rect x={162 + k * 168} y={440} width={160} height={152} fill="url(#dc-cold)" pointerEvents="none" />
          {[0, 1, 2, 3, 4].map(j => (
            <line key={j} x1={180 + k * 168 + j * 30} y1={594} x2={180 + k * 168 + j * 30} y2={470} stroke="#3b9bff" strokeWidth={1.4} strokeDasharray="5 12" opacity=".45"
              className={'v-belt' + (on && fan > 1 ? '' : ' v-paused')} style={{ '--v-dur': dur }} pointerEvents="none" />
          ))}
        </g>
      ))}
      <text x={492} y={606} fontSize={7} fill="#1f4ea8" textAnchor="middle" fontWeight={700} fontFamily={FONT} letterSpacing={1}>COLD AISLE · SUPPLY AIR {fix(v('CRAH1_SupplyAir'), 1)} °C</text>
    </g>
  );
}

/* ───────── UPS ───────── */
function Ups({ ctx, x, unit, label }) {
  const { v, on } = ctx;
  const y = 618, w = 150, h = 136;
  const mode = v(`${unit}_Mode`);
  const mTxt = ['OFF', 'ONLINE', 'ECO', 'ON BATTERY', 'BYPASS', 'FAULT'][mode] || String(mode);
  const soc = Math.max(0, Math.min(100, v(`${unit}_BatterySoc`)));
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={3} fill="url(#dc-cab-d)" filter="url(#rl-plastic)" /></g>
      <rect x={x + 8} y={y + 8} width={w - 16} height={58} rx={2} fill="#0b0c0d" />
      <rect x={x + 10} y={y + 10} width={w - 20} height={54} fill={on ? 'url(#dc-lcd)' : '#050505'} />
      {on && (
        <g fontFamily={MONO}>
          <text x={x + 14} y={y + 20} fontSize={7} fill={mode === 1 || mode === 2 ? '#8ef0a8' : mode === 5 ? '#ff8a80' : '#ffd27a'} fontWeight={700} fontFamily={FONT}>{label} · {mTxt}</text>
          <text x={x + 14} y={y + 32} fontSize={7} fill="#e8f1f8">{fix(v(`${unit}_OutputKw`), 1)} kW  {fix(v(`${unit}_LoadPct`), 0)}%</text>
          <text x={x + 14} y={y + 43} fontSize={7} fill="#e8f1f8">{fix(v(`${unit}_OutputVoltage`), 0)} V  {fix(v(`${unit}_OutputCurrent`), 0)} A</text>
          <text x={x + 14} y={y + 54} fontSize={6.4} fill="#9fb3c8">η {fix(v(`${unit}_Efficiency`), 1)}%  {fix(v(`${unit}_InputFreq`), 2)} Hz</text>
        </g>
      )}
      {[['LINE', 'green', mode === 1 || mode === 2], ['BATT', 'amber', mode === 3], ['BYPASS', 'amber', mode === 4], ['FAULT', 'red', mode === 5]].map(([l, c, lit], i) => (
        <g key={l}>
          <Led x={x + 16 + i * 34} y={y + 76} r={2.8} color={c} mode={on && lit ? (c === 'green' ? 'on' : 'blink') : 'off'} title={l} />
          <text x={x + 16 + i * 34} y={y + 88} fontSize={5.4} fill="#cfd8e0" textAnchor="middle" fontFamily={FONT}>{l}</text>
        </g>
      ))}
      <text x={x + 10} y={y + 103} fontSize={6} fill="#cfd8e0" fontFamily={FONT}>BATTERY {fix(soc, 0)}% · {fix(v(`${unit}_BatteryRuntime`), 1)} min</text>
      <rect x={x + 10} y={y + 108} width={w - 24} height={10} rx={2} fill="#111" stroke="#55595e" />
      <rect x={x + w - 14} y={y + 110} width={3} height={6} fill="#55595e" />
      <rect x={x + 12} y={y + 110} width={(w - 28) * soc / 100} height={6} rx={1} fill={soc < 30 ? COLORS.red : soc < 70 ? COLORS.amber : COLORS.green} />
      <Vents x={x + 10} y={y + 124} w={w - 20} n={3} gap={4} color="#24272b" />
    </g>
  );
}

/* ───────── CRAH ───────── */
function Crah({ ctx, x, unit, label }) {
  const { v, on } = ctx;
  const y = 618, w = 120, h = 136;
  const st = v(`${unit}_Status`), fan = v(`${unit}_FanSpeed`);
  const run = on && st === 1 && fan > 1;
  const cx = x + w / 2, cy = y + 62;
  return (
    <g>
      <title>{`${label}: ${['off', 'running', 'standby', 'alarm', 'fault'][st] || st}, fan ${fix(fan, 1)} %, ${fix(v(`${unit}_Airflow`), 0)} m³/h, ${fix(v(`${unit}_CoolingKw`), 1)} kW`}</title>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={3} fill="url(#dc-cab)" filter="url(#rl-plastic)" /></g>
      <text x={x + 8} y={y + 13} fontSize={7} fill="#333" fontWeight={700} fontFamily={FONT}>{label}</text>
      <Led x={x + w - 12} y={y + 10} r={2.8} color={st >= 3 ? 'red' : st === 1 ? 'green' : 'amber'} mode={on && st > 0 ? (st >= 3 ? 'blink' : 'on') : 'off'} />
      <circle cx={cx} cy={cy} r={38} fill="#1a1c1f" stroke="#6d737a" strokeWidth={2} />
      <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.2, 40 / Math.max(1, fan))}s` }}>
        <circle cx={cx} cy={cy} r={34} fill="#1a1c1f" />
        {Array.from({ length: 5 }, (_, i) => <path key={i} d={`M${cx} ${cy} q 16 -20 6 -32 q -12 6 -6 32 z`} fill="#6d737a" transform={`rotate(${i * 72} ${cx} ${cy})`} />)}
        <circle cx={cx} cy={cy} r={6} fill="url(#rl-steel)" />
      </g>
      {Array.from({ length: 5 }, (_, i) => <circle key={i} cx={cx} cy={cy} r={10 + i * 7} fill="none" stroke="#9ea3a8" strokeWidth={0.8} opacity=".6" />)}
      <text x={x + 8} y={y + 114} fontSize={6.4} fill="#1f4ea8" fontFamily={MONO}>SA {fix(v(`${unit}_SupplyAir`), 1)}°</text>
      <text x={x + w - 8} y={y + 114} fontSize={6.4} fill="#b4441f" textAnchor="end" fontFamily={MONO}>RA {fix(v(`${unit}_ReturnAir`), 1)}°</text>
      <text x={x + 8} y={y + 126} fontSize={6.4} fill="#333" fontFamily={MONO}>FAN {fix(fan, 0)}%</text>
      <text x={x + w - 8} y={y + 126} fontSize={6.4} fill="#333" textAnchor="end" fontFamily={MONO}>{fix(v(`${unit}_Humidity`), 0)}%RH</text>
    </g>
  );
}

/* ───────── heat rejection plant ───────── */
function Plant({ ctx, x }) {
  const { v, on } = ctx;
  const y = 618, w = 160, h = 136;
  const mode = v('PLANT_Mode');
  const mTxt = ['OFF', 'FREE COOLING', 'MECHANICAL', 'HYBRID', 'FAULT'][mode] || String(mode);
  const fan = v('PLANT_DryCoolerFan');
  const run = on && mode > 0 && mode < 4 && fan > 1;
  const load = Math.max(0, Math.min(100, v('PLANT_CompressorLoad')));
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={3} fill="url(#rl-alu)" filter="url(#rl-brushed)" /></g>
      <text x={x + 8} y={y + 13} fontSize={7} fill="#222" fontWeight={700} fontFamily={FONT}>DRY COOLER + TRIM CHILLER</text>
      {[x + 42, x + 118].map(cx => (
        <g key={cx}>
          <circle cx={cx} cy={y + 50} r={30} fill="#1a1c1f" stroke="#55595e" strokeWidth={2} />
          <g className={'v-spin' + (run ? '' : ' v-paused')} style={{ '--v-dur': `${Math.max(0.25, 45 / Math.max(1, fan))}s` }}>
            <circle cx={cx} cy={y + 50} r={27} fill="#1a1c1f" />
            {Array.from({ length: 4 }, (_, i) => <path key={i} d={`M${cx} ${y + 50} q 14 -14 6 -26 q -12 4 -6 26 z`} fill="#8b9096" transform={`rotate(${i * 90} ${cx} ${y + 50})`} />)}
            <circle cx={cx} cy={y + 50} r={5} fill="url(#rl-steel)" />
          </g>
          {Array.from({ length: 4 }, (_, i) => <circle key={i} cx={cx} cy={y + 50} r={8 + i * 7} fill="none" stroke="#9ea3a8" strokeWidth={0.7} opacity=".6" />)}
        </g>
      ))}
      <rect x={x + 8} y={y + 86} width={w - 16} height={44} rx={2} fill="#0f1113" />
      <text x={x + 12} y={y + 96} fontSize={6.4} fill={mode === 4 ? '#ff8a80' : '#8ef0a8'} fontWeight={700} fontFamily={FONT}>{mTxt} · COP {fix(v('PLANT_Cop'), 1)}</text>
      <text x={x + 12} y={y + 107} fontSize={6.4} fill="#e8f1f8" fontFamily={MONO}>FWS {fix(v('PLANT_FwsSupplyTemp'), 1)}/{fix(v('PLANT_FwsReturnTemp'), 1)}°  OAT {fix(v('PLANT_OutdoorTemp'), 1)}°</text>
      <text x={x + 12} y={y + 118} fontSize={6.4} fill="#e8f1f8" fontFamily={MONO}>FANS {fix(fan, 0)}%  {fix(v('PLANT_HeatRejected'), 0)} kW out</text>
      <rect x={x + 12} y={y + 122} width={w - 24} height={4} fill="#2a2d31" />
      <rect x={x + 12} y={y + 122} width={(w - 24) * load / 100} height={4} fill={COLORS.orange} />
    </g>
  );
}

/* ───────── EPMS panel: site totals and the writable setpoints ───────── */
function Epms({ ctx, x }) {
  const { s, v, wt, hmi, on, phase } = ctx;
  const y = 618, w = 242, h = 136;
  const cap = wt('SP_GpuPowerCapW'), crah = wt('SP_CrahSupplySP'), fws = wt('SP_FwsSupplySP'), rst = wt('SP_AlarmReset');
  const pue = v('SITE_PUE');
  const phTxt = ['IDLE', 'TRAINING', 'CHECKPOINT', 'RESTART', 'DRAINED'][phase] || String(phase);
  const alarms = s.active.map(a => a.id).join(' ');
  const setLine = (yy, label, tag, d, unit) => tag && (
    <Btn onPress={() => hmi.setpoint(tag.id)} label={`Set ${label} (${tag.id})`}>
      <g className="v-hmi-line">
        <rect x={x + 128} y={yy - 8} width={106} height={11} rx={1.5} fill="#1b2a36" />
        <text x={x + 131} y={yy} fontSize={6.2} fill="#9fb3c8" fontFamily={FONT}>{label}</text>
        <text x={x + 231} y={yy} fontSize={6.6} fill="#80d8ff" textAnchor="end" fontFamily={MONO}>{fix(tag.value, d)} {unit} ✎</text>
      </g>
    </Btn>
  );
  const capKey = (kx, val) => cap && (
    <Btn key={val} onPress={() => hmi.write(cap.id, val, `GPU power cap ${val} W`)} label={`GPU power cap ${val} W`}>
      <rect x={kx} y={y + 106} width={30} height={13} rx={2} fill={+cap.value === val ? '#2b6fd6' : '#3a3f45'} stroke="#111" />
      <text x={kx + 15} y={y + 115} fontSize={6} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={FONT}>{val}W</text>
    </Btn>
  );
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={5} fill="#2a2d31" filter="url(#rl-plastic)" /></g>
      <rect x={x + 6} y={y + 6} width={w - 12} height={h - 12} rx={2} fill={on ? 'url(#dc-lcd)' : '#050505'} />
      {on && (
        <g>
          <rect x={x + 6} y={y + 6} width={w - 12} height={13} fill={s.alarm === 'new' ? '#8e1b1b' : s.alarm ? '#7a5a12' : '#1d3b5c'} />
          <text x={x + 10} y={y + 15.5} fontSize={7} fill="#fff" fontWeight={700} fontFamily={FONT}>EPMS · {s.device.name} · {phTxt}</text>
          <text x={x + w - 10} y={y + 15.5} fontSize={6.4} fill="#fff" textAnchor="end" fontFamily={MONO}>{String(s.state).toUpperCase()}</text>
          <text x={x + 12} y={y + 32} fontSize={6.4} fill="#9fb3c8" fontFamily={FONT}>PUE</text>
          <text x={x + 12} y={y + 52} fontSize={20} fill={pue > 1.35 ? COLORS.amber : '#e8f1f8'} fontWeight={600} fontFamily={MONO}>{fix(pue, 3)}</text>
          {[['IT', 'SITE_ItKw'], ['Facility', 'SITE_FacilityKw'], ['Cooling', 'SITE_CoolingKw'], ['UPS loss', 'SITE_UpsLossKw']].map(([l, t], i) => (
            <g key={t}>
              <text x={x + 12} y={y + 66 + i * 9} fontSize={6} fill="#9fb3c8" fontFamily={FONT}>{l}</text>
              <text x={x + 118} y={y + 66 + i * 9} fontSize={6.4} fill="#e8f1f8" textAnchor="end" fontFamily={MONO}>{fix(v(t), 1)} kW</text>
            </g>
          ))}
          <text x={x + 12} y={y + 102} fontSize={6} fill="#9fb3c8" fontFamily={FONT}>GPUs {v('SITE_GpusAllocated')}/{v('SITE_GpusTotal')} · util {fix(v('SITE_GpuUtil'), 0)}% · thr {v('SITE_GpusThrottling')}</text>
          <text x={x + 128} y={y + 30} fontSize={6} fill="#9fb3c8" fontFamily={FONT}>Jobs {v('SITE_JobsRunning')} run · {v('SITE_JobsPending')} pend · {v('SITE_UtilityState') ? (v('SITE_UtilityState') === 2 ? 'GEN' : 'OUTAGE') : 'UTILITY OK'}</text>
          {setLine(y + 44, 'GPU power cap', cap, 0, 'W')}
          {setLine(y + 57, 'CRAH supply air', crah, 1, '°C')}
          {setLine(y + 70, 'FWS supply', fws, 1, '°C')}
          <text x={x + 128} y={y + 100} fontSize={5.6} fill="#9fb3c8" fontFamily={FONT}>Demand response: GPU cap</text>
          {alarms
            ? <text x={x + 12} y={y + 126} fontSize={6} fill="#ff8a80" fontFamily={MONO} className={s.alarm === 'new' ? 'v-blink' : undefined}>! {alarms.slice(0, 54)}</text>
            : <text x={x + 12} y={y + 126} fontSize={6} fill="#6f8496" fontFamily={FONT}>No active alarms · tap a blue value to change it</text>}
        </g>
      )}
      {on && capKey(x + 128, 800)}
      {on && capKey(x + 162, 1000)}
      {on && capKey(x + 196, 1200)}
      {on && rst && (
        <Btn onPress={async () => { await hmi.write(rst.id, 1, 'Alarm reset'); hmi.command('reset'); }} label="ALARM RESET: writes SP_AlarmReset = 1 and acknowledges alarms">
          <rect x={x + 128} y={y + 76} width={106} height={14} rx={2} fill={s.alarm === 'new' ? '#c62828' : '#3a3f45'} stroke="#111" className={s.alarm === 'new' ? 'v-blink' : undefined} />
          <text x={x + 181} y={y + 86} fontSize={6.6} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={FONT}>ALARM RESET</text>
        </Btn>
      )}
      <Led x={x + w - 12} y={y + h - 12} r={2.4} color="green" mode={led(on && s.linkUp)} title="EPMS gateway link" />
    </g>
  );
}

