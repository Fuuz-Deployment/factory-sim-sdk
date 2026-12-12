/*
 * PrinterView.jsx — the zpl-printer simulator: a 4-inch industrial label printer on raw TCP 9100.
 * Top: the printer (a metal cabinet with a media window showing the label roll and ribbon, a front panel with
 * a two-line display, five LEDs and PAUSE / FEED / CANCEL keys) with the latest label coming out of the slot,
 * and the trainer's condition switches (paper, ribbon, head, pause, network).
 * Below: the last printed labels (newest first) with the selected label large, its ZPL and the warnings.
 * Original line art, not vendor artwork. Data: /api/labels and /api/printer on the UI port (apps/zpl-printer/src/routes.mjs).
 *
 *   conditions  PaperOut, RibbonOut, HeadOpen, Paused, Offline (writable tags; the keys and switches write them)
 *   status      Status, QueueLength, LabelsPrinted, FormatsPrinted, LastLabelId, LastLabelAt, LastClient
 */
import React, { useCallback, useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import { api, url } from '../lib/live.js';
import { Btn, Pill } from '../components.jsx';
import { ViewStyles, RealDefs, Led, StackLight, Rj45, Screw, Vents, Display, fix } from './parts.jsx';
import { Btn as Key } from './panel.jsx';

const MONO = '"Roboto Mono", ui-monospace, monospace';
const SANS = 'Roboto, sans-serif';
const CONDITIONS = [
  ['PaperOut', 'Paper out', 'Load paper'],
  ['RibbonOut', 'Ribbon out', 'Load ribbon'],
  ['HeadOpen', 'Open head', 'Close head'],
  ['Paused', 'Pause', 'Resume'],
  ['Offline', 'Take offline', 'Back online']
];
const ago = iso => { if (!iso) { return '—'; } const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000); return s < 60 ? `${Math.round(s)} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(iso).toLocaleString(); };

function useLabels(lastId, queue) {
  const [data, setData] = useState(null);
  const load = useCallback(async () => { try { setData(await api('GET', '/api/labels?limit=50')); } catch { /* the next poll retries */ } }, []);
  useEffect(() => { load(); }, [load, lastId, queue]);
  useEffect(() => { const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);
  return [data, load];
}

/* the printer drawing; the newest label hangs out of the slot */
function Printer({ s, hmi, latest }) {
  const on = s.powered;
  const paperOut = s.bool('PaperOut'), ribbonOut = s.bool('RibbonOut'), headOpen = s.bool('HeadOpen'), paused = s.bool('Paused') || (on && !s.running), offline = s.bool('Offline');
  const status = on ? String(s.tag('Status') || 'READY') : '';
  const queue = s.num('QueueLength');
  const err = paperOut || ribbonOut || headOpen;
  const busy = status === 'PRINTING';
  /* the label: drawn at its aspect ratio, max 150 wide x 210 long below the slot */
  const lw = latest ? latest.widthDots : 812, lh = latest ? latest.heightDots : 1218;
  const scale = Math.min(150 / lw, 210 / lh);
  const w = lw * scale, h = lh * scale;
  const lx = 230 - w / 2;
  return (
    <svg viewBox="0 0 1000 470" width="100%" role="img" aria-label={`Label printer ${s.device.name || ''}: ${status || 'off'}, ${queue} in buffer`} style={{ display: 'block' }}>
      <ViewStyles />
      <RealDefs />
      <defs>
        <linearGradient id="zp-body" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5a6068" /><stop offset="1" stopColor="#373b41" /></linearGradient>
        <linearGradient id="zp-door" x1="0" x2="1"><stop offset="0" stopColor="#44494f" /><stop offset="1" stopColor="#2e3237" /></linearGradient>
        <linearGradient id="zp-win" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#9fb3c4" stopOpacity=".55" /><stop offset="1" stopColor="#3c4a57" stopOpacity=".7" /></linearGradient>
        <style>{`.zp-out { animation: zp-out .9s ease-out; } @keyframes zp-out { from { transform: translateY(-100%) } to { transform: translateY(0) } } @media (prefers-reduced-motion: reduce) { .zp-out { animation: none } }`}</style>
        <clipPath id="zp-below"><rect x={0} y={294} width={1000} height={176} /></clipPath>
      </defs>

      {/* the label coming out of the slot (behind the cabinet face, clipped at the slot) */}
      <g clipPath="url(#zp-below)">
        {latest && !paperOut && (
          <g key={latest.id} className="zp-out">
            <rect x={lx - 1} y={295} width={w + 2} height={h + 2} fill="#fff" stroke="#c8c8c8" />
            <image href={url(`/api/labels/${latest.id}.svg`)} x={lx} y={296} width={w} height={h} preserveAspectRatio="xMidYMin meet" />
          </g>
        )}
      </g>

      {/* cabinet */}
      <rect x={70} y={30} width={520} height={272} rx={10} fill="url(#zp-body)" stroke="#1c1e21" strokeWidth={1.5} />
      {[82, 578].map(x => <Screw key={x} x={x} y={42} />)}
      {/* media door with window: label roll and ribbon spools */}
      <g transform={headOpen ? 'translate(0,-8)' : undefined}>
        <rect x={86} y={46} width={300} height={222} rx={6} fill="url(#zp-door)" stroke="#16181b" />
        <rect x={102} y={62} width={268} height={170} rx={4} fill="#20252b" />
        {/* label roll: smaller as labels are printed, empty when paper out */}
        <circle cx={180} cy={150} r={paperOut ? 18 : Math.max(26, 60 - (s.num('LabelsPrinted') % 400) / 12)} fill={paperOut ? '#3a3f45' : '#f2efe6'} stroke="#c9c3b3" />
        <circle cx={180} cy={150} r={16} fill="#6b5b45" stroke="#3a3127" />
        <circle cx={180} cy={150} r={5} fill="#20252b" />
        {/* ribbon supply and take-up */}
        <circle cx={300} cy={110} r={ribbonOut ? 12 : 28} fill="#1b1b1b" stroke="#444" />
        <circle cx={300} cy={110} r={9} fill="#888" />
        <circle cx={300} cy={190} r={ribbonOut ? 30 : 20} fill="#111" stroke="#444" />
        <circle cx={300} cy={190} r={9} fill="#888" />
        {!paperOut && <path d={`M ${180 + 40} 170 Q 250 230 330 238`} stroke="#f2efe6" strokeWidth={6} fill="none" />}
        <rect x={102} y={62} width={268} height={170} rx={4} fill="url(#zp-win)" />
        <text x={236} y={256} fontSize={10} fill="#cbd5e1" textAnchor="middle" fontFamily={SANS}>{headOpen ? 'PRINTHEAD OPEN' : 'media / ribbon'}</text>
      </g>

      {/* front panel */}
      <rect x={400} y={46} width={176} height={222} rx={6} fill="#26292d" stroke="#16181b" />
      <Display x={412} y={60} w={152} h={20} text={on ? (offline ? 'OFFLINE' : status) : ''} chars={14} fontSize={11} color={err ? '#ffb4a8' : '#cfe8ff'} bg="#0b1520" />
      <Display x={412} y={82} w={152} h={16} text={on ? `BUF ${queue}  LBL ${s.num('LabelsPrinted')}` : ''} chars={18} fontSize={9} color="#9fc4e6" bg="#0b1520" />
      {[['STATUS', err ? 'red' : 'green', !on ? 'off' : err ? 'blink' : 'on'],
        ['PAUSE', 'amber', on && paused ? 'on' : 'off'],
        ['DATA', 'green', on && (busy || queue > 0) ? (busy ? 'flicker' : 'on') : 'off'],
        ['SUPPLIES', 'red', on && (paperOut || ribbonOut) ? 'on' : 'off'],
        ['NETWORK', 'green', !on ? 'off' : offline ? 'blink' : 'on']].map(([l, c, m], i) => (
        <g key={l}>
          <Led x={420 + i * 34} y={116} r={3.6} color={c} mode={m} />
          <text x={420 + i * 34} y={132} fontSize={6.5} fill="#cfcfcf" textAnchor="middle" fontFamily={SANS}>{l}</text>
        </g>
      ))}
      {[['PAUSE', () => hmi.write('Paused', !s.bool('Paused'), 'Paused')], ['FEED', () => api('POST', '/api/print', { zpl: '^XA^FO40,40^A0N,40,40^FDFEED / TEST^FS^FO40,100^A0N,28,28^FD' + new Date().toISOString().slice(0, 19).replace('T', ' ') + '^FS^XZ' }).catch(() => {})], ['CANCEL', () => api('POST', '/api/queue/cancel', {}).catch(() => {})]].map(([l, fn], i) => (
        <Key key={l} label={l === 'FEED' ? 'FEED: print a test label' : l === 'CANCEL' ? 'CANCEL: drop the formats in the buffer' : 'PAUSE / resume'} onPress={fn}>
          <rect x={414 + i * 52} y={146} width={44} height={26} rx={4} fill="#3b4047" stroke="#111" />
          <text x={436 + i * 52} y={163} fontSize={9} fill="#e5e7eb" textAnchor="middle" fontWeight={700} fontFamily={SANS}>{l}</text>
        </Key>
      ))}
      <Vents x={414} y={190} w={148} n={5} gap={6} />
      <Rj45 x={414} y={236} w={22} h={18} link={on && !offline} act={busy} label="9100" />
      <text x={446} y={248} fontSize={8} fill="#cbd5e1" fontFamily={MONO}>{s.comm.clients} conn</text>
      {/* the slot */}
      <rect x={140} y={284} width={180} height={10} rx={3} fill="#0d0e10" />
      <text x={500} y={292} fontSize={8} fill="#9aa3ad" textAnchor="middle" fontFamily={SANS}>{s.device.identity?.model || 'ZPL printer'} · {fix((latest?.dpi) || 203, 0)} dpi</text>
      {!on && <rect x={70} y={30} width={520} height={272} rx={10} fill="#000" opacity={0.35} />}

      <StackLight x={612} y={40} stack={s.stack} w={26} seg={26} />

      {/* readouts */}
      {[['Status', status || 'OFF'], ['In buffer', queue], ['Labels printed', s.num('LabelsPrinted')], ['Formats printed', s.num('FormatsPrinted')],
        ['Last label', s.num('LastLabelId') ? `#${s.num('LastLabelId')} · ${ago(s.tag('LastLabelAt'))}` : '—'], ['From', s.tag('LastClient') || '—']].map(([k, v], i) => (
        <g key={k} transform={`translate(${680 + (i % 2) * 160}, ${50 + Math.floor(i / 2) * 50})`}>
          <text fontSize={10} fill="var(--mes-text-secondary, #64748b)" fontFamily={SANS}>{k}</text>
          <text y={20} fontSize={i >= 4 ? 12 : 17} fontWeight={600} fill="var(--mes-text-primary, #0f172a)" fontFamily={MONO}>{String(v)}</text>
        </g>
      ))}
      <text x={680} y={232} fontSize={9.5} fill="var(--mes-text-secondary, #64748b)" fontFamily={SANS}>
        <tspan x={680} dy={0}>Paper out, ribbon out, head open and pause hold</tspan>
        <tspan x={680} dy={13}>formats in the buffer; they print when cleared.</tspan>
        <tspan x={680} dy={13}>Offline refuses connections on port 9100.</tspan>
      </text>
      {!latest && <text x={230} y={340} fontSize={11} textAnchor="middle" fill="var(--mes-text-secondary, #64748b)" fontFamily={SANS}>No label printed yet: send ZPL to port 9100</text>}
    </svg>
  );
}

export default function PrinterView({ s, hmi }) {
  const lastId = s.num('LastLabelId');
  const [data, reload] = useLabels(lastId, s.num('QueueLength'));
  const labels = data?.labels || [];
  const [selId, setSel] = useState(null);
  const sel = labels.find(l => l.id === selId) || labels[0] || null;
  const latest = labels[0] || null;
  const toggle = (id, on) => hmi.write(id, on, id);
  return (
    <Box>
      <Printer s={s} hmi={hmi} latest={latest} />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mt: 1 }}>
        {CONDITIONS.map(([id, set, clear]) => {
          const on = s.bool(id);
          return <Btn key={id} small kind={on ? 'danger' : undefined} onClick={() => toggle(id, !on)}>{on ? clear : set}</Btn>;
        })}
        <Box sx={{ flex: 1 }} />
        <Btn small onClick={() => api('POST', '/api/queue/cancel', {}).then(reload)}>Cancel buffer</Btn>
        <Btn small onClick={() => hmi.confirm({ title: 'Clear the printed labels?', body: 'Clears the stored labels, the buffer and the counters.', danger: true, confirmLabel: 'Clear' }).then(ok => ok && api('POST', '/api/reset', {}).then(reload))}>Clear labels</Btn>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { md: '300px 1fr', xs: '1fr' }, gap: 2, mt: 2 }}>
        <Box sx={{ maxHeight: 620, overflowY: 'auto', border: '1px solid var(--mes-border-default, #e2e8f0)', borderRadius: 1 }}>
          {!labels.length && <Box sx={{ p: 2, fontSize: 13, color: 'text.secondary' }}>No labels yet. The last {data ? 50 : ''} printed labels show here.</Box>}
          {labels.map(l => (
            <Box key={l.id} role="button" tabIndex={0} onClick={() => setSel(l.id)} onKeyDown={e => { if (e.key === 'Enter') { setSel(l.id); } }}
              sx={{ display: 'flex', gap: 1.25, p: 1, cursor: 'pointer', borderBottom: '1px solid var(--mes-border-default, #eef2f6)', bgcolor: sel?.id === l.id ? 'action.selected' : 'transparent', '&:hover': { bgcolor: 'action.hover' } }}>
              <Box component="img" src={url(`/api/labels/${l.id}.svg`)} alt={`label ${l.id}`} loading="lazy" sx={{ width: 64, height: 64, objectFit: 'contain', bgcolor: '#fff', border: '1px solid #ddd', flex: 'none' }} />
              <Box sx={{ minWidth: 0, fontSize: 12 }}>
                <Box sx={{ fontWeight: 600 }}>#{l.id}{l.quantity > 1 ? ` × ${l.quantity}` : ''} <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>{ago(l.printedAt)}</Box></Box>
                <Box sx={{ color: 'text.secondary', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{(l.data || []).slice(0, 3).join(' · ')}</Box>
                <Box sx={{ color: 'text.secondary' }}>{l.client || '—'}{l.warnings.length ? <Box component="span" sx={{ ml: 1 }}><Pill size="sm" tone="warning">{l.warnings.length} warning{l.warnings.length > 1 ? 's' : ''}</Pill></Box> : null}</Box>
              </Box>
            </Box>
          ))}
        </Box>
        {sel && (
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <Box component="img" src={url(`/api/labels/${sel.id}.svg`)} alt={`label ${sel.id}`} sx={{ maxWidth: 420, width: '100%', maxHeight: 560, objectFit: 'contain', bgcolor: '#fff', border: '1px solid #ccc', boxShadow: 1 }} />
              <Box sx={{ fontSize: 13, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.5, alignContent: 'start' }}>
                {[['Label', `#${sel.id}`], ['Printed', sel.printedAt ? new Date(sel.printedAt).toLocaleString() : '—'], ['From', `${sel.client || '—'} (${sel.source})`], ['Copies (^PQ)', sel.quantity],
                  ['Size', `${sel.widthDots} x ${sel.heightDots} dots (${fix(sel.widthDots / sel.dpi, 2)} x ${fix(sel.heightDots / sel.dpi, 2)} in at ${sel.dpi} dpi)`], ['Fields', sel.fields]].map(([k, v]) => (
                  <React.Fragment key={k}><Box sx={{ color: 'text.secondary' }}>{k}</Box><Box sx={{ fontFamily: MONO, fontSize: 12.5 }}>{v}</Box></React.Fragment>
                ))}
                <Box sx={{ gridColumn: '1 / -1', mt: 1 }}>
                  {sel.warnings.length
                    ? sel.warnings.map((w, i) => <Box key={i} sx={{ color: 'warning.main', fontSize: 12.5 }}>{w.source === 'printer' ? 'Printer: ' : 'Preview: '}{w.message}</Box>)
                    : <Box sx={{ color: 'success.main', fontSize: 12.5 }}>No warnings.</Box>}
                </Box>
              </Box>
            </Box>
            <Box component="pre" sx={{ mt: 1.5, p: 1.5, maxHeight: 320, overflow: 'auto', fontFamily: MONO, fontSize: 12, bgcolor: 'action.hover', color: 'text.primary', border: '1px solid var(--mes-border-default, #e2e8f0)', borderRadius: 1, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{sel.zpl}</Box>
          </Box>
        )}
      </Box>
    </Box>
  );
}
