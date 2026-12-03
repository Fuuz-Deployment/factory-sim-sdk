/*
 * MesView.jsx — the opcua-mes simulator: the MES application server in its rack (switch, firewall, the
 * MES server, its database server, storage and UPS, with network traffic on the patch cables), and the
 * shop-floor andon board: shift and clock, one tile per work center (state, current job, quantities,
 * OEE with A / P / Q) and the live job-order list. Original line art; everything comes from live tags.
 *
 * Interactive (through useHmi only), on the MES dispatch variables:
 *   tap a job row to select it, then RELEASE / STOP / CANCEL write its id to Dispatch_StartJobOrderID,
 *   Dispatch_StopJobOrderID or Dispatch_CancelJobOrderID; NEW REQUEST writes a JSON command (prompted,
 *   prefilled with a StoreAndStart template) to Dispatch_Request. The result shows from ReturnStatus.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ViewStyles, RealDefs, Led, LedRow, Rj45, Screw, Vents, Display, COLORS, fix } from './parts.jsx';
import { led } from './signals.js';
import { Btn } from './panel.jsx';

const W = 1000, H = 660;
const MONO = '"Roboto Mono", ui-monospace, monospace';
const SANS = 'Roboto, sans-serif';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : 0));
const WCS = ['MIX01', 'FILL01', 'PACK01', 'ASSY01'];
/* ISA-95 job order states: 1 NotAllowedToStart, 2 AllowedToStart, 3 Running, 4 Interrupted, 5 Ended, 6 Aborted */
const JOB_COLOR = { 1: '#6b7178', 2: COLORS.blue, 3: COLORS.green, 4: COLORS.amber, 5: '#9aa0a6', 6: COLORS.red };
const RETURN_BITS = [[1, 'OK'], [2, 'unknown job'], [8, 'invalid state'], [16, 'unable to accept'], [2 ** 32, 'invalid request'], [2 ** 33, 'unknown WC / material'], [2 ** 34, 'material shortage'], [2 ** 35, 'database offline']];

function wcColor(state, running) {
  const st = String(state || '');
  if (/down|fault|break/i.test(st)) { return COLORS.red; }
  if (/held|short|block|starv|interrupt|pause|susp/i.test(st)) { return COLORS.amber; }
  if (running || /run/i.test(st)) { return COLORS.green; }
  return COLORS.blue;
}

function MeStyles() {
  return (
    <style>{`
      .v-btn:focus { outline: none } .v-btn:active { transform: translateY(1px) }
      .me-row:hover > .me-hl { opacity: .08 }
      .me-pulse { animation: me-pulse .9s ease-out 1; }
      @keyframes me-pulse { 0% { opacity: 1 } 100% { opacity: 0 } }
      @media (prefers-reduced-motion: reduce) { .me-pulse { animation: none } }
    `}</style>
  );
}

/* a short flash whenever a counter changes (a handled dispatch write) */
function useBump(value, ms = 900) {
  const last = useRef(value);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (value !== last.current) { last.current = value; setOn(true); const t = setTimeout(() => setOn(false), ms); return () => clearTimeout(t); }
    return undefined;
  }, [value, ms]);
  return on;
}

const decode = rs => {
  const n = Number(rs) || 0;
  if (!n) { return ''; }
  return RETURN_BITS.filter(([b]) => Math.floor(n / b) % 2 === 1).map(([, t]) => t).join(', ') || String(n);
};

export default function MesView({ s, hmi, state }) {
  const [sel, setSel] = useState('');
  const jobs = [];
  for (let i = 1; i <= 20; i++) {
    const k = `Job${String(i).padStart(2, '0')}_`;
    const id = s.tag(k + 'JobOrderID');
    if (id) {
      jobs.push({
        slot: i, id, item: s.tag(k + 'ItemID'), desc: s.tag(k + 'Description'), wc: s.tag(k + 'WorkCenter'), state: s.tag(k + 'State'),
        num: s.num(k + 'StateNumber'), prio: s.num(k + 'Priority'), planned: s.num(k + 'QtyPlanned'), good: s.num(k + 'QtyGood'),
        scrap: s.num(k + 'QtyScrap'), progress: s.num(k + 'Progress'), start: s.tag(k + 'ScheduledStart'), lot: s.tag(k + 'LotID')
      });
    }
  }
  jobs.sort((a, b) => (a.num === 3 ? -1 : 0) - (b.num === 3 ? -1 : 0) || a.num - b.num || b.prio - a.prio || String(a.start).localeCompare(String(b.start)));
  const dbOnline = s.bool('Info_DatabaseOnline') && !s.active.some(a => a.id === 'DB_OFFLINE');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="group" aria-label={`${s.device.name || 'MES'} server rack and shop-floor board, live`} style={{ display: 'block', maxHeight: 'calc(100vh - 220px)' }}>
      <ViewStyles />
      <RealDefs />
      <MeStyles />
      <defs>
        <linearGradient id="me-wall" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2b2e33" /><stop offset="1" stopColor="#1c1e21" /></linearGradient>
        <linearGradient id="me-rack" x1="0" x2="1"><stop offset="0" stopColor="#16181a" /><stop offset=".5" stopColor="#24272b" /><stop offset="1" stopColor="#121315" /></linearGradient>
        <linearGradient id="me-bezel" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#40454c" /><stop offset=".5" stopColor="#2c3035" /><stop offset="1" stopColor="#202327" /></linearGradient>
        <linearGradient id="me-silver" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#d8dce0" /><stop offset=".5" stopColor="#aab0b6" /><stop offset="1" stopColor="#8a9097" /></linearGradient>
        <linearGradient id="me-board" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#0c0f12" /><stop offset="1" stopColor="#07090b" /></linearGradient>
        <pattern id="me-perf" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#1a1c1f" /><circle cx="2.5" cy="2.5" r="1.3" fill="#0a0b0c" /></pattern>
        <pattern id="me-pixels" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="none" /><rect width="1" height="3" fill="#000" opacity=".18" /></pattern>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill="url(#me-wall)" />
      <Rack s={s} dbOnline={dbOnline} settings={state.settings || {}} />
      <Board s={s} hmi={hmi} jobs={jobs} sel={sel} setSel={setSel} dbOnline={dbOnline} />
    </svg>
  );
}

/* the 19-inch rack: switch, firewall, MES server, DB server, storage, UPS */
function Rack({ s, dbOnline, settings }) {
  const id = s.device.identity || {};
  const x = 12, y = 8, w = 282, h = 644;
  const on = s.powered;
  const act = s.linkUp && s.comm.rate > 0;
  const rate = s.comm.rate;
  const seqBump = useBump(s.num('Dispatch_Seq'));
  const ix = x + 22, iw = w - 44;
  const unit = (uy, uh, children, label) => (
    <g>
      <rect x={ix} y={uy} width={iw} height={uh} rx={2} fill="url(#me-bezel)" stroke="#0a0b0c" filter="url(#rl-plastic)" />
      <rect x={ix + 1} y={uy + 1} width={iw - 2} height={2} fill="#fff" opacity=".07" />
      {[ix + 5, ix + iw - 5].map(sx => <Screw key={sx} x={sx} y={uy + uh / 2} r={2} />)}
      {label && <text x={ix + 12} y={uy + uh - 3} fontSize={4.6} fill="#8a9097" fontFamily={SANS}>{label}</text>}
      {children}
    </g>
  );
  const packetDur = `${Math.max(0.25, 2.2 - Math.min(2, rate / 10))}s`;
  /* patch cables leave the port upwards, run along the top of the switch and down the cable manager */
  const cable = (x1, y1, x2, y2, color, flowing, k = 0) => {
    const ry = y1 - 6 - k * 2, rx = ix + iw + 9 + k * 2.4;
    const d = `M${x1} ${y1} V ${ry + 3} Q ${x1} ${ry} ${x1 + 3} ${ry} H ${rx - 3} Q ${rx} ${ry} ${rx} ${ry + 3} V ${y2 - 3} Q ${rx} ${y2} ${rx - 3} ${y2} H ${x2}`;
    return (
      <g fill="none" strokeLinecap="round">
        <path d={d} stroke="#000" strokeOpacity=".45" strokeWidth={3.8} />
        <path d={d} stroke={color} strokeWidth={2.6} />
        {flowing && <path d={d} stroke="#fff" strokeWidth={1.4} strokeDasharray="2 18" className="v-belt" style={{ '--v-dur': packetDur }} />}
      </g>
    );
  };
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={5} fill="url(#me-rack)" /></g>
      <rect x={x + 4} y={y + 4} width={10} height={h - 8} fill="url(#me-perf)" />
      <rect x={x + w - 14} y={y + 4} width={10} height={h - 8} fill="url(#me-perf)" />
      {[ix - 6, ix + iw].map(rx => (
        <g key={rx}>
          <rect x={rx} y={y + 10} width={6} height={h - 20} fill="url(#me-silver)" />
          {Array.from({ length: 50 }, (_, i) => <rect key={i} x={rx + 1.5} y={y + 14 + i * 12.6} width={3} height={3} fill="#1a1a1a" />)}
        </g>
      ))}
      <text x={x + w / 2} y={y + 9} fontSize={6} fill="#8a9097" textAnchor="middle" fontFamily={SANS}>MES SERVER RACK · {s.device.name}</text>

      {/* top-of-rack switch: 2 × 12 ports */}
      {unit(y + 16, 40, (
        <g>
          {Array.from({ length: 24 }, (_, i) => {
            const col = i % 12, row = Math.floor(i / 12);
            const used = i < 3 + Math.min(8, s.comm.clients) || i === 23;
            return <Rj45 key={i} x={ix + 14 + col * 16} y={y + 20 + row * 17} w={13} h={12} link={on && used} act={on && used && (i < 3 ? act || i === 1 : act)} />;
          })}
          <LedRow x={ix + iw - 22} y={y + 24} r={2} gap={8} fontSize={4.2} items={[
            { label: 'PWR', color: 'green', mode: led(on) }, { label: 'SYS', color: 'green', mode: led(on && s.linkUp) }, { label: 'FAN', color: 'green', mode: led(on) }
          ]} />
        </g>
      ), 'CORE SWITCH')}
      {/* firewall */}
      {unit(y + 60, 20, (
        <g>
          <Vents x={ix + 14} y={y + 64} w={90} n={4} gap={3} color="#111" />
          <LedRow x={ix + 120} y={y + 70} horizontal r={1.8} gap={12} fontSize={4} items={[
            { label: 'PWR', color: 'green', mode: led(on) }, { label: 'WAN', color: 'green', mode: on ? 'on' : 'off' }, { label: 'LAN', color: 'yellow', mode: act ? 'flicker' : 'off' }, { label: 'ALM', color: 'red', mode: 'off' }
          ]} />
        </g>
      ), 'FIREWALL')}

      {/* the MES application server (2U) */}
      {unit(y + 92, 64, (
        <g>
          {Array.from({ length: 6 }, (_, i) => (
            <g key={i}>
              <rect x={ix + 12 + i * 22} y={y + 96} width={20} height={42} rx={1.5} fill="#2a2e33" stroke="#0d0e0f" />
              <Vents x={ix + 15 + i * 22} y={y + 100} w={14} n={7} gap={4} color="#121314" />
              <Led x={ix + 16 + i * 22} y={y + 133} r={1.4} color="green" mode={led(on)} />
              <Led x={ix + 24 + i * 22} y={y + 133} r={1.4} color="blue" mode={on && act && i < 4 ? 'flicker' : 'off'} />
            </g>
          ))}
          <rect x={ix + 148} y={y + 96} width={84} height={20} rx={2} fill="#06140d" stroke="#000" />
          <text x={ix + 152} y={y + 104} fontSize={5.6} fill="#7cf29a" fontFamily={MONO}>{String(s.tag('Info_SystemName') || s.device.name).slice(0, 18)}</text>
          <text x={ix + 152} y={y + 112} fontSize={5.2} fill="#7cf29a" fontFamily={MONO}>{on ? `${String(s.state).toUpperCase()} ${fix(rate, 1)}r/s` : ''}</text>
          <LedRow x={ix + 150} y={y + 124} horizontal r={2.2} gap={16} fontSize={4.2} items={[
            { label: 'PWR', color: 'green', mode: led(on) },
            { label: 'HLTH', color: s.fault ? 'red' : 'green', mode: on ? (s.fault === 'major' ? 'blink' : 'on') : 'off' },
            { label: 'NIC', color: 'green', mode: s.linkUp ? (act ? 'flicker' : 'on') : 'off' },
            { label: 'UID', color: 'blue', mode: s.alarm === 'new' ? 'blink' : 'off' },
            { label: 'API', color: 'amber', mode: seqBump ? 'fast' : 'off', title: 'Dispatch write handled' }
          ]} />
          <text x={ix + 12} y={y + 148} fontSize={5.4} fill="#cfd5da" fontWeight={700} fontFamily={SANS}>{id.productName || 'MES'} {id.softwareVersion || ''} · OPC UA {s.linkUp ? 'online' : 'offline'} · {settings.security || 'none'}</text>
        </g>
      ), null)}

      {/* database server (2U) */}
      {unit(y + 160, 64, (
        <g>
          {Array.from({ length: 12 }, (_, i) => (
            <g key={i}>
              <rect x={ix + 12 + i * 15} y={y + 164} width={13} height={40} rx={1} fill="#2a2e33" stroke="#0d0e0f" />
              <rect x={ix + 14 + i * 15} y={y + 168} width={9} height={2} fill="#555" />
              <Led x={ix + 18.5 + i * 15} y={y + 199} r={1.3} color={dbOnline ? 'green' : 'red'} mode={on ? (dbOnline ? (act && i % 2 === 0 ? 'flicker' : 'on') : 'blink') : 'off'} />
            </g>
          ))}
          <LedRow x={ix + 200} y={y + 168} r={2} gap={9} fontSize={4.2} items={[
            { label: 'PWR', color: 'green', mode: led(on) },
            { label: 'DB', color: dbOnline ? 'green' : 'red', mode: on ? (dbOnline ? 'on' : 'blink') : 'off', title: dbOnline ? 'Database online' : 'Database offline' },
            { label: 'REPL', color: 'green', mode: on && dbOnline ? 'on' : 'off' }
          ]} />
          <text x={ix + 12} y={y + 216} fontSize={5.4} fill={dbOnline ? '#cfd5da' : COLORS.red} fontWeight={700} fontFamily={SANS}>DATABASE {dbOnline ? 'ONLINE' : 'OFFLINE'} · {s.num('Info_JobOrderCount')} job orders</text>
        </g>
      ), null)}
      {/* patch cables: switch → firewall, MES server, DB server */}
      {cable(ix + 20, y + 22, ix + iw - 10, y + 70, '#e05a2a', act, 0)}
      {cable(ix + 36, y + 22, ix + iw - 10, y + 126, '#2f7de1', act, 1)}
      {cable(ix + 52, y + 22, ix + iw - 10, y + 194, '#2e9e4f', on && dbOnline && act, 2)}
      {cable(ix + 68, y + 22, ix + iw - 10, y + 136, '#f2c200', on && s.comm.clients > 0, 3)}

      {/* storage shelf (3U) */}
      {unit(y + 230, 78, (
        <g>
          {Array.from({ length: 24 }, (_, i) => {
            const col = i % 12, row = Math.floor(i / 12);
            return (
              <g key={i}>
                <rect x={ix + 12 + col * 18} y={y + 234 + row * 34} width={16} height={32} rx={1} fill="#30353b" stroke="#0d0e0f" />
                <rect x={ix + 14 + col * 18} y={y + 236 + row * 34} width={12} height={3} fill="#e6e6e3" opacity=".8" />
                <Led x={ix + 20 + col * 18} y={y + 260 + row * 34} r={1.3} color="green" mode={on ? (dbOnline && act && (i * 7) % 5 === 0 ? 'flicker' : 'on') : 'off'} />
              </g>
            );
          })}
        </g>
      ), null)}
      {/* KVM drawer and blanks */}
      {unit(y + 314, 20, (
        <g>
          <rect x={ix + iw / 2 - 30} y={y + 320} width={60} height={6} rx={3} fill="url(#me-silver)" />
        </g>
      ), 'KVM')}
      {[y + 340, y + 360, y + 380, y + 400].map(uy => <g key={uy}>{unit(uy, 16, null, null)}</g>)}
      {/* traffic summary label strip */}
      <rect x={ix} y={y + 424} width={iw} height={92} rx={3} fill="#0b0d0f" stroke="#2a2e33" />
      <g fontFamily={MONO} fontSize={6.6} fill="#9fb3c0">
        <text x={ix + 8} y={y + 438} fill="#7fa7c9" fontWeight={700} fontFamily={SANS}>NETWORK</text>
        <text x={ix + 8} y={y + 450}>endpoint  opc.tcp://…{settings.resourcePath || ''}</text>
        <text x={ix + 8} y={y + 461}>sessions  {s.comm.clients}   {fix(rate, 1)} req/s</text>
        <text x={ix + 8} y={y + 472}>link      {s.linkUp ? 'UP' : 'DOWN'} · {on ? 'powered' : 'no power'}</text>
        <text x={ix + 8} y={y + 483}>dispatch  seq {s.num('Dispatch_Seq')} · rs {String(s.tag('Dispatch_ReturnStatus') ?? 0)}</text>
        <text x={ix + 8} y={y + 494}>build     {id.buildNumber || '—'}</text>
        <text x={ix + 8} y={y + 505}>{String(id.productUri || '').slice(0, 40)}</text>
      </g>
      {/* UPS (3U) */}
      {unit(y + 524, 74, (
        <g>
          <rect x={ix + 14} y={y + 532} width={78} height={30} rx={2} fill="#06140d" stroke="#000" />
          <text x={ix + 53} y={y + 545} fontSize={6.5} fill="#7cf29a" textAnchor="middle" fontFamily={MONO}>{on ? 'ON LINE' : 'STANDBY'}</text>
          <text x={ix + 53} y={y + 556} fontSize={6} fill="#7cf29a" textAnchor="middle" fontFamily={MONO}>{on ? `load ${fix(28 + Math.min(40, rate * 1.5), 0)}%` : ''}</text>
          <Vents x={ix + 104} y={y + 532} w={118} n={12} gap={4.6} color="#111" />
          <LedRow x={ix + 18} y={y + 576} horizontal gap={22} r={2.2} fontSize={4.4} items={[
            { label: 'AC IN', color: 'green', mode: led(on) }, { label: 'BATT', color: 'amber', mode: 'off' }, { label: 'BYPASS', color: 'amber', mode: 'off' }, { label: 'FAULT', color: 'red', mode: 'off' }
          ]} />
        </g>
      ), 'UPS')}
      <rect x={ix} y={y + 604} width={iw} height={28} rx={2} fill="url(#me-silver)" opacity=".25" />
      {!on && <rect x={x} y={y} width={w} height={h} rx={5} fill="#000" opacity={0.35} />}
    </g>
  );
}

/* the shop-floor andon board */
function Board({ s, hmi, jobs, sel, setSel, dbOnline }) {
  const x = 306, y = 8, w = 686, h = 644;
  const on = s.powered;
  const t = String(s.tag('Info_MesTime') || '');
  const clock = t.length > 18 ? t.slice(11, 19) : '--:--:--';
  const shiftStart = String(s.tag('Shift_StartedAt') || '').slice(11, 16);
  return (
    <g>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={w} height={h} rx={8} fill="#1a1c1f" /></g>
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx={6} fill="none" stroke="#3a3f45" />
      <rect x={x + 10} y={y + 10} width={w - 20} height={h - 20} rx={3} fill="url(#me-board)" />
      {on && (
        <g>
          {/* header */}
          <g fontFamily={SANS}>
            <text x={x + 22} y={y + 32} fontSize={15} fill="#fff" fontWeight={700}>{s.tag('Info_SystemName') || s.device.name}</text>
            <text x={x + 22} y={y + 44} fontSize={7.5} fill="#7fa7c9">{s.device.description || 'MES'}</text>
            <text x={x + 300} y={y + 28} fontSize={7} fill="#7fa7c9">SHIFT</text>
            <text x={x + 300} y={y + 42} fontSize={12} fill="#ffd27a" fontWeight={700}>{s.tag('Shift_Name') || '—'} · crew {s.tag('Shift_Crew') || '—'}</text>
            <text x={x + 300} y={y + 50} fontSize={6} fill="#7a8a96">since {shiftStart} UTC</text>
            <text x={x + 438} y={y + 28} fontSize={7} fill="#7fa7c9">JOBS RUNNING / LOADED</text>
            <text x={x + 438} y={y + 44} fontSize={14} fill="#e8eaed" fontWeight={700} fontFamily={MONO}>{s.num('Info_RunningJobs')} / {s.num('Info_JobOrderCount')}</text>
            <text x={x + w - 22} y={y + 28} fontSize={7} fill="#7fa7c9" textAnchor="end">MES TIME (UTC)</text>
            <text x={x + w - 22} y={y + 46} fontSize={18} fill="#7cf29a" textAnchor="end" fontFamily={MONO} fontWeight={700}>{clock}</text>
            <Led x={x + 552} y={y + 38} r={4} color={dbOnline ? 'green' : 'red'} mode={dbOnline ? 'on' : 'blink'} title={dbOnline ? 'Database online' : 'Database offline'} />
            <text x={x + 560} y={y + 41} fontSize={7} fill={dbOnline ? '#8fd6a5' : COLORS.red}>DB</text>
          </g>
          {WCS.map((k, i) => <WcTile key={k} s={s} k={k} x={x + 18 + i * 164} y={y + 58} jobs={jobs} />)}
          <JobTable s={s} jobs={jobs} sel={sel} setSel={setSel} x={x + 18} y={y + 252} w={w - 36} />
          <Dispatch s={s} hmi={hmi} jobs={jobs} sel={sel} x={x + 18} y={y + 568} w={w - 36} />
          {!dbOnline && (
            <g>
              <rect x={x + 160} y={y + 300} width={w - 320} height={40} rx={4} fill="#3d1a18" stroke={COLORS.red} className="v-blink" />
              <text x={x + w / 2} y={y + 325} fontSize={12} fill="#ffb3b1" textAnchor="middle" fontWeight={700} fontFamily={SANS}>DATABASE OFFLINE · MES values unavailable</text>
            </g>
          )}
        </g>
      )}
      <rect x={x + 10} y={y + 10} width={w - 20} height={h - 20} rx={3} fill="url(#me-pixels)" pointerEvents="none" />
      <path d={`M${x + 10} ${y + 10} h240 l-160 ${h - 20} h-80 z`} fill="#fff" opacity=".025" pointerEvents="none" />
    </g>
  );
}

/* one work center: state lamp, current job, quantity bar and the OEE ring with A / P / Q */
function WcTile({ s, k, x, y, jobs }) {
  const w = 158, h = 186;
  const st = s.tag(`${k}_State`);
  const running = s.bool(`${k}_Running`);
  const c = wcColor(st, running);
  const planned = s.num(`${k}_QtyPlanned`), good = s.num(`${k}_QtyGood`), scrap = s.num(`${k}_QtyScrap`);
  const oee = clamp(s.num(`${k}_OEE`) / 100);
  const short = s.active.some(a => a.id === `MATERIAL_SHORTAGE_${k}`);
  const down = s.active.some(a => a.id === `WC_DOWN_${k}`);
  const queued = jobs.filter(j => j.wc === `WC-${k}` && (j.num === 1 || j.num === 2)).length;
  const cx = x + 124, cy = y + 116, r = 22, C = 2 * Math.PI * r;
  const flash = down || short;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={4} fill="#11161a" stroke={flash ? c : '#25303a'} strokeWidth={flash ? 2 : 1} className={flash ? 'v-blink' : undefined} />
      <rect x={x} y={y} width={w} height={20} rx={4} fill={c} opacity=".85" />
      <rect x={x} y={y + 14} width={w} height={6} fill={c} opacity=".85" />
      <text x={x + 8} y={y + 14} fontSize={9} fill="#0a0a0a" fontWeight={800} fontFamily={SANS}>WC-{k}</text>
      <text x={x + w - 8} y={y + 14} fontSize={7.5} fill="#0a0a0a" textAnchor="end" fontWeight={700} fontFamily={SANS}>{String(st || '').toUpperCase().slice(0, 14)}</text>
      <g fontFamily={SANS}>
        <text x={x + 8} y={y + 32} fontSize={7} fill="#9fb3c0">{String(s.tag(`${k}_Name`) || '').slice(0, 26)}</text>
        <text x={x + 8} y={y + 46} fontSize={10} fill="#fff" fontWeight={700} fontFamily={MONO}>{s.tag(`${k}_CurrentJobOrderID`) || '— no job —'}</text>
        <text x={x + 8} y={y + 57} fontSize={7} fill="#ffd27a" fontFamily={MONO}>{s.tag(`${k}_CurrentItem`) || ''}</text>
        <text x={x + 8} y={y + 67} fontSize={6} fill="#7a8a96" fontFamily={MONO}>{String(s.tag(`${k}_CurrentLot`) || '').slice(0, 26)}</text>
        <text x={x + 8} y={y + 77} fontSize={6.2} fill="#9fb3c0">{String(s.tag(`${k}_CurrentOperator`) || '').slice(0, 26)}</text>
        <text x={x + 8} y={y + 92} fontSize={11} fill="#e8eaed" fontWeight={700} fontFamily={MONO}>{fix(good, 0)}<tspan fontSize={7} fill="#7a8a96"> / {fix(planned, 0)}</tspan></text>
        <rect x={x + 8} y={y + 96} width={w - 16} height={5} rx={2.5} fill="#1d2328" />
        <rect x={x + 8} y={y + 96} width={(w - 16) * clamp(planned ? good / planned : 0)} height={5} rx={2.5} fill={c} />
        <text x={x + 8} y={y + 112} fontSize={6.2} fill={scrap > 0 ? '#ffb3b1' : '#7a8a96'}>scrap {fix(scrap, 0)}</text>
        <text x={x + 8} y={y + 121} fontSize={6.2} fill="#7a8a96">ideal {fix(s.num(`${k}_IdealRate`), 0)}/min</text>
        <text x={x + 8} y={y + 130} fontSize={6.2} fill="#7a8a96">run {fix(s.num(`${k}_RunTime`) / 60, 0)}m · down {fix(s.num(`${k}_DownTime`) / 60, 0)}m</text>
        <text x={x + 8} y={y + 139} fontSize={6.2} fill="#7a8a96">{queued} queued</text>
      </g>
      {/* OEE ring */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1d2328" strokeWidth={6} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={oee >= 0.85 ? COLORS.green : oee >= 0.6 ? COLORS.amber : COLORS.red} strokeWidth={6}
        strokeDasharray={`${C * oee} ${C}`} transform={`rotate(-90 ${cx} ${cy})`} strokeLinecap="round" style={{ transition: 'stroke-dasharray .6s' }} />
      <text x={cx} y={cy + 2} fontSize={10} fill="#fff" textAnchor="middle" fontWeight={700} fontFamily={MONO}>{fix(oee * 100, 0)}</text>
      <text x={cx} y={cy + 10} fontSize={5.4} fill="#7a8a96" textAnchor="middle" fontFamily={SANS}>OEE %</text>
      {[['A', `${k}_Availability`], ['P', `${k}_Performance`], ['Q', `${k}_Quality`]].map(([l, tag], i) => {
        const v = clamp(s.num(tag) / 100);
        return (
          <g key={l}>
            <text x={x + 8} y={y + 156 + i * 10} fontSize={6.2} fill="#9fb3c0" fontFamily={SANS}>{l}</text>
            <rect x={x + 16} y={y + 151 + i * 10} width={w - 56} height={5} rx={2.5} fill="#1d2328" />
            <rect x={x + 16} y={y + 151 + i * 10} width={(w - 56) * v} height={5} rx={2.5} fill={v >= 0.9 ? '#3ddc67' : v >= 0.75 ? COLORS.amber : COLORS.red} opacity=".85" />
            <text x={x + w - 8} y={y + 156 + i * 10} fontSize={6.2} fill="#e8eaed" textAnchor="end" fontFamily={MONO}>{fix(v * 100, 1)}</text>
          </g>
        );
      })}
      {/* andon lamp on the tile */}
      <Led x={x + w - 12} y={y + 32} r={4} color={c === COLORS.red ? 'red' : c === COLORS.amber ? 'amber' : c === COLORS.green ? 'green' : 'blue'} mode={flash ? 'blink' : 'on'} title={String(st || '')} />
      {short && <text x={x + w - 8} y={y + 46} fontSize={6} fill={COLORS.amber} textAnchor="end" fontWeight={700} fontFamily={SANS}>MATERIAL</text>}
    </g>
  );
}

/* the job-order list; tap a row to select it for dispatch */
function JobTable({ s, jobs, sel, setSel, x, y, w }) {
  const rows = jobs.slice(0, 18);
  const cols = [[8, 'JOB ORDER'], [86, 'ITEM'], [176, 'WORK CENTER'], [246, 'STATE'], [346, 'PRI'], [370, 'PROGRESS'], [500, 'GOOD / PLANNED'], [586, 'SCRAP'], [618, 'START']];
  return (
    <g fontFamily={SANS}>
      <rect x={x} y={y} width={w} height={14} rx={2} fill="#17212a" />
      {cols.map(([cx, l]) => <text key={l} x={x + cx} y={y + 10} fontSize={6.2} fill="#7fa7c9" fontWeight={700}>{l}</text>)}
      {rows.map((j, i) => {
        const ry = y + 16 + i * 16;
        const c = JOB_COLOR[j.num] || '#6b7178';
        const isSel = j.id === sel;
        const p = clamp(j.progress / 100);
        return (
          <Btn key={j.id} onPress={() => setSel(isSel ? '' : j.id)} label={`Select job ${j.id} (${j.state})`}>
            <g className="me-row">
              <rect x={x} y={ry} width={w} height={15} rx={2} fill={isSel ? '#1d3b5c' : i % 2 ? '#0e1317' : '#11171c'} stroke={isSel ? '#3b9bff' : 'none'} />
              <rect className="me-hl" x={x} y={ry} width={w} height={15} rx={2} fill="#fff" opacity={0} />
              <rect x={x} y={ry} width={3} height={15} fill={c} />
              <text x={x + 8} y={ry + 10.5} fontSize={7.2} fill="#fff" fontWeight={700} fontFamily={MONO}>{j.id}</text>
              <text x={x + 86} y={ry + 10.5} fontSize={6.8} fill="#ffd27a" fontFamily={MONO}>{String(j.item || '').slice(0, 14)}</text>
              <text x={x + 176} y={ry + 10.5} fontSize={6.8} fill="#cfd5da" fontFamily={MONO}>{j.wc}</text>
              <rect x={x + 244} y={ry + 2.5} width={96} height={10} rx={5} fill={c} opacity=".22" />
              <circle cx={x + 251} cy={ry + 7.5} r={2.6} fill={c} className={j.num === 3 ? 'v-blink' : j.num === 4 ? 'v-fast' : undefined} />
              <text x={x + 257} y={ry + 10.3} fontSize={6.3} fill="#e8eaed">{String(j.state || '').slice(0, 18)}</text>
              <text x={x + 352} y={ry + 10.5} fontSize={6.8} fill="#cfd5da" textAnchor="middle" fontFamily={MONO}>{j.prio}</text>
              <rect x={x + 370} y={ry + 5} width={110} height={5} rx={2.5} fill="#1d2328" />
              <rect x={x + 370} y={ry + 5} width={110 * p} height={5} rx={2.5} fill={c} />
              {j.num === 3 && <g opacity=".25"><rect x={x + 370} y={ry + 5} width={110 * p} height={5} rx={2.5} fill="#fff" className="v-flicker" /></g>}
              <text x={x + 486} y={ry + 10.5} fontSize={6.2} fill="#9fb3c0" fontFamily={MONO}>{fix(p * 100, 0)}%</text>
              <text x={x + 500 + 82} y={ry + 10.5} fontSize={6.8} fill="#e8eaed" textAnchor="end" fontFamily={MONO}>{fix(j.good, 0)} / {fix(j.planned, 0)}</text>
              <text x={x + 610} y={ry + 10.5} fontSize={6.8} fill={j.scrap > 0 ? '#ffb3b1' : '#7a8a96'} textAnchor="end" fontFamily={MONO}>{fix(j.scrap, 0)}</text>
              <text x={x + 618} y={ry + 10.5} fontSize={6.4} fill="#7a8a96" fontFamily={MONO}>{String(j.start || '').slice(11, 16)}</text>
            </g>
          </Btn>
        );
      })}
      {!rows.length && <text x={x + w / 2} y={y + 60} fontSize={9} fill="#6b7178" textAnchor="middle">No job orders loaded</text>}
      {jobs.length > rows.length && <text x={x + w - 4} y={y + 16 + rows.length * 16 + 8} fontSize={6} fill="#7a8a96" textAnchor="end">+{jobs.length - rows.length} more</text>}
    </g>
  );
}

/* dispatch bar: acts on the selected job through the MES dispatch variables */
function Dispatch({ s, hmi, jobs, sel, x, y, w }) {
  const job = jobs.find(j => j.id === sel);
  const rs = s.tag('Dispatch_ReturnStatus');
  const ok = Number(rs) === 1;
  const bump = useBump(s.num('Dispatch_Seq'));
  const key = (kx, label, color, onPress, enabled, title) => (
    <Btn key={label} onPress={() => enabled && onPress()} label={title}>
      <rect x={kx} y={y + 4} width={78} height={22} rx={3} fill="#000" opacity=".4" transform="translate(0 1.4)" />
      <rect x={kx} y={y + 4} width={78} height={22} rx={3} fill={enabled ? color : '#2a2f35'} stroke="#0a0b0c" opacity={enabled ? 1 : 0.6} />
      <rect x={kx + 2} y={y + 6} width={74} height={6} rx={2} fill="#fff" opacity=".14" />
      <text x={kx + 39} y={y + 18.5} fontSize={7.5} fill={enabled ? '#fff' : '#7a8a96'} textAnchor="middle" fontWeight={700} fontFamily={SANS}>{label}</text>
    </Btn>
  );
  const newRequest = async () => {
    const wc = job?.wc || 'WC-FILL01';
    const tmpl = JSON.stringify({ command: 'Store', jobOrder: { jobOrderID: `WO-UI-${String(Date.now()).slice(-5)}`, item: job?.item || 'JAR-TOM-500G', quantity: 100, workCenter: wc, priority: 5 } });
    const v = await hmi.ask({ title: 'MES dispatch request', label: 'JSON written to Dispatch_Request', value: JSON.stringify(JSON.parse(tmpl), null, 2), submitLabel: 'Send', multiline: true });
    if (v && v.trim()) { let one; try { one = JSON.stringify(JSON.parse(v)); } catch { one = v.trim(); } hmi.write('Dispatch_Request', one, 'Dispatch request'); }
  };
  const cancel = async () => { if (await hmi.confirm({ title: `Cancel job order ${sel}?`, danger: true, confirmLabel: 'Cancel order', cancelLabel: 'Keep' })) { hmi.write('Dispatch_CancelJobOrderID', sel, `Cancel ${sel}`); } };
  return (
    <g fontFamily={SANS}>
      <rect x={x} y={y} width={w} height={64} rx={3} fill="#10151a" stroke="#25303a" />
      <text x={x + 8} y={y + 12} fontSize={6.2} fill="#7fa7c9" fontWeight={700}>DISPATCH</text>
      <text x={x + 8} y={y + 24} fontSize={9} fill={job ? '#fff' : '#6b7178'} fontWeight={700} fontFamily={MONO}>{job ? job.id : 'tap a job'}</text>
      <text x={x + 8} y={y + 34} fontSize={6} fill="#9fb3c0">{job ? `${job.wc} · ${job.state}` : 'to select it'}</text>
      {key(x + 120, 'RELEASE', '#1f5f2f', () => hmi.write('Dispatch_StartJobOrderID', sel, `Release ${sel}`), !!job, job ? `Release / start ${sel}` : 'Release: select a job first')}
      {key(x + 204, 'STOP', '#7a5a14', () => hmi.write('Dispatch_StopJobOrderID', sel, `Stop ${sel}`), !!job, job ? `Stop ${sel}` : 'Stop: select a job first')}
      {key(x + 288, 'CANCEL', '#6b1d1a', cancel, !!job, job ? `Cancel ${sel}` : 'Cancel: select a job first')}
      {key(x + 372, 'NEW REQUEST', '#1d3b5c', newRequest, true, 'Write a JSON request to Dispatch_Request')}
      <rect x={x + 460} y={y + 4} width={w - 466} height={22} rx={2} fill="#07090b" stroke="#25303a" />
      {bump && <rect x={x + 460} y={y + 4} width={w - 466} height={22} rx={2} fill="#3b9bff" opacity=".35" className="me-pulse" />}
      <Led x={x + 470} y={y + 15} r={3.2} color={!rs ? 'white' : ok ? 'green' : 'red'} mode={rs ? 'on' : 'off'} title="Last dispatch result" />
      <text x={x + 478} y={y + 13} fontSize={6} fill="#7a8a96">seq {s.num('Dispatch_Seq')} · {s.tag('Dispatch_LastJobOrderID') || '—'}</text>
      <text x={x + 478} y={y + 22} fontSize={6.4} fill={ok ? '#8fd6a5' : rs ? '#ffb3b1' : '#7a8a96'} fontFamily={MONO}>{rs ? `${rs} ${decode(rs)}` : 'no request yet'}</text>
      <Display x={x + 120} y={y + 34} w={w - 128} h={14} text={s.tag('Dispatch_ResultText') || (s.active.length ? s.active.map(a => a.id).join(' · ') : 'Ready · RELEASE, STOP and CANCEL write the selected job id; NEW REQUEST writes JSON')} chars={96} color={s.active.length ? '#ffb3b1' : '#9fe7ff'} bg="#05080a" fontSize={7} />
      <text x={x + 120} y={y + 58} fontSize={5.8} fill="#6b7178">Writes go to MES/Dispatch/*; the MES answers in ReturnStatus and ResultText.</text>
    </g>
  );
}
