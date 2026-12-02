/*
 * SapEccView.jsx — the sap-ecc simulator: an SAP ECC 6.0 application server and its database, with
 * an object browser over the committed data (what any other SAP user would see) and a BAPI console.
 * Top: the server and database (LEDs follow power / run / link, the RFC port flickers with calls),
 * open RFC connections with their uncommitted LUW rows and enqueue locks, and the activity feed.
 * Tabs: production orders (detail with operations, components, confirmations, goods movements),
 * materials with BOM and routing, stock, material documents, sales orders, any table, BAPI console.
 * Data: /api/ecc/* on the UI port (apps/sap-ecc/src/routes.mjs). Original drawing, no SAP artwork.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import { api } from '../lib/live.js';
import { ViewStyles, LedRow, Rj45, Display, Screw, Vents, fix } from './parts.jsx';
import { led } from './signals.js';

const MONO = '"Roboto Mono", ui-monospace, monospace';
const strip = v => String(v ?? '').replace(/^0+(?=\d)/, '');
const qty = v => { const n = +v; return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 3 }) : v; };
const dt = d => (d && d !== '00000000' ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : '');
const STATUS_TONE = { CRTD: '#6b7280', REL: '#2563eb', PCNF: '#d97706', CNF: '#16a34a', PDLV: '#d97706', DLV: '#16a34a', TECO: '#7c3aed', DLFL: '#dc2626', GMPS: '#0891b2' };

function usePoll(path, ms = 3000, deps = []) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const load = useCallback(async () => { try { setData(await api('GET', path)); setErr(null); } catch (e) { setErr(e.message); } }, [path]);
  useEffect(() => { load(); if (!ms) { return undefined; } const t = setInterval(load, ms); return () => clearInterval(t); }, [load, ms, ...deps]);
  return [data, load, err];
}

const th = { textAlign: 'left', fontWeight: 600, fontSize: 12, color: 'var(--mes-text-secondary, #555)', padding: '6px 8px', borderBottom: '1px solid var(--mes-border, #ddd)', whiteSpace: 'nowrap', position: 'sticky', top: 0, background: 'var(--mes-bg-surface, #fff)' };
const td = { fontSize: 12.5, padding: '5px 8px', borderBottom: '1px solid var(--mes-border-subtle, #eee)', whiteSpace: 'nowrap' };
function Table({ cols, rows, onRow, selected, empty = 'Nothing here.', max = 420 }) {
  if (!rows?.length) { return <Box sx={{ p: 2, color: 'text.secondary', fontSize: 13 }}>{empty}</Box>; }
  return (
    <Box sx={{ overflow: 'auto', maxHeight: max }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>{cols.map(c => <th key={c.k} style={{ ...th, textAlign: c.num ? 'right' : 'left' }}>{c.t}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i} onClick={onRow ? () => onRow(r) : undefined} style={{ cursor: onRow ? 'pointer' : 'default', background: selected && selected(r) ? 'var(--mes-bg-selected, rgba(37,99,235,.08))' : undefined }}>
            {cols.map(c => <td key={c.k} style={{ ...td, textAlign: c.num ? 'right' : 'left', fontFamily: c.mono ? MONO : undefined }}>{c.f ? c.f(r) : r[c.k]}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </Box>
  );
}
const Status = ({ list }) => <span>{(list || []).map(s => <span key={s} style={{ display: 'inline-block', fontFamily: MONO, fontSize: 11, padding: '0 4px', marginRight: 3, borderRadius: 3, color: '#fff', background: STATUS_TONE[s] || '#94a3b8' }}>{s}</span>)}</span>;
const statusList = line => String(line || '').split(/\s+/).filter(Boolean);
const Btn = ({ children, onClick, kind, disabled }) => <button type="button" disabled={disabled} onClick={onClick} style={{ font: '500 12.5px Roboto, sans-serif', padding: '5px 10px', borderRadius: 4, border: '1px solid var(--mes-border, #ccc)', cursor: disabled ? 'default' : 'pointer', background: kind === 'primary' ? 'var(--mes-primary, #2563eb)' : 'var(--mes-bg-surface, #fff)', color: kind === 'primary' ? '#fff' : 'inherit', marginRight: 6 }}>{children}</button>;
const H = ({ children }) => <Box sx={{ fontWeight: 600, fontSize: 13, mt: 1.5, mb: 0.5 }}>{children}</Box>;

/* ── the server drawing ──────────────────────────────────────────────────────────────────── */
function Server({ s, sum }) {
  const st = sum?.stats || {};
  const calls = st.calls || 0;
  const conns = sum?.sessions?.length || 0;
  const busy = s.linkUp && s.comm.rate > 0;
  return (
    <svg viewBox="0 0 1000 200" width="100%" role="img" aria-label={`SAP ECC application server ${sum?.sid || ''}, live`} style={{ display: 'block' }}>
      <ViewStyles />
      <defs>
        <linearGradient id="se-body" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#3b4047" /><stop offset="1" stopColor="#24282d" /></linearGradient>
        <linearGradient id="se-db" x1="0" x2="1"><stop offset="0" stopColor="#5b6470" /><stop offset=".5" stopColor="#8893a0" /><stop offset="1" stopColor="#4d5560" /></linearGradient>
      </defs>
      {/* rack server, 2U */}
      <rect x={20} y={24} width={470} height={120} rx={6} fill="url(#se-body)" stroke="#111" />
      {[30, 480].map(x => <Screw key={x} x={x} y={34} />)}
      {[30, 480].map(x => <Screw key={'b' + x} x={x} y={134} />)}
      <Display x={48} y={40} w={240} h={22} text={s.powered ? `${sum?.sid || '---'} ${sum?.client || ''} ${s.running ? 'ACTIVE' : 'STOPPED'}` : ''} chars={22} fontSize={11} color="#7dd3fc" bg="#06121a" />
      <LedRow x={56} y={84} r={3.4} gap={16} items={[
        { label: 'PWR', color: 'green', mode: led(s.powered) },
        { label: 'DISP', color: 'green', mode: led(s.powered && s.running) },
        { label: 'ERR', color: 'red', mode: s.fault === 'major' ? 'on' : s.fault === 'minor' ? 'blink' : 'off' },
        { label: 'NET', color: 'green', mode: !s.powered ? 'off' : s.linkUp ? 'on' : 'blink' },
        { label: 'RFC', color: 'yellow', mode: busy ? 'flicker' : 'off' }
      ]} fontSize={7.5} />
      <Vents x={300} y={44} w={170} n={9} gap={5} />
      <Rj45 x={312} y={98} w={22} h={18} link={s.linkUp} act={busy} label="eth0" />
      <text x={346} y={110} fontSize={8} fill="#cbd5e1" fontFamily={MONO}>:8000 RFC · {conns} conn</text>
      <text x={56} y={128} fontSize={8} fill="#94a3b8" fontFamily={MONO}>{`ECC 6.0 · sysnr ${sum?.sysnr || '00'} · ${fix(s.comm.rate, 1)} calls/s`}</text>
      {/* the database */}
      <line x1={490} y1={84} x2={560} y2={84} stroke="#94a3b8" strokeWidth={2} strokeDasharray="4 3" />
      <ellipse cx={620} cy={44} rx={60} ry={12} fill="#8893a0" stroke="#3b4047" />
      <rect x={560} y={44} width={120} height={84} fill="url(#se-db)" stroke="#3b4047" />
      <ellipse cx={620} cy={128} rx={60} ry={12} fill="#5b6470" stroke="#3b4047" />
      <text x={620} y={84} fontSize={11} textAnchor="middle" fill="#fff" fontWeight={700} fontFamily="Roboto, sans-serif">{sum?.sid || 'DB'}</text>
      <text x={620} y={100} fontSize={8} textAnchor="middle" fill="#e2e8f0" fontFamily={MONO}>{sum ? `${sum.counts.AUFK} orders` : ''}</text>
      <text x={620} y={112} fontSize={8} textAnchor="middle" fill="#e2e8f0" fontFamily={MONO}>{sum ? `${sum.counts.MKPF} mat. docs` : ''}</text>
      {/* counters */}
      {[['RFC calls', calls], ['Errors', st.errors || 0], ['Commits', st.commits || 0], ['Rollbacks', st.rollbacks || 0], ['Locks', sum?.locks?.length || 0], ['Uncommitted rows', (sum?.sessions || []).reduce((a, x) => a + x.openRows, 0)]].map(([k, v], i) => (
        <g key={k} transform={`translate(${720 + (i % 2) * 140}, ${30 + Math.floor(i / 2) * 44})`}>
          <text fontSize={10} fill="var(--mes-text-secondary, #64748b)" fontFamily="Roboto, sans-serif">{k}</text>
          <text y={22} fontSize={18} fontWeight={600} fill="var(--mes-text-primary, #0f172a)" fontFamily={MONO}>{v}</text>
        </g>
      ))}
    </svg>
  );
}

/* ── tabs ─────────────────────────────────────────────────────────────────────────────────── */
function Overview({ sum, reload }) {
  if (!sum) { return null; }
  const act = a => {
    if (a.kind === 'call') { return `${a.name}${a.ok ? '' : ' failed: ' + a.error}${a.ret ? ' — ' + a.ret : ''}`; }
    if (a.kind === 'commit') { return `COMMIT: ${a.rows} rows posted`; }
    if (a.kind === 'update-failed') { return `UPDATE TERMINATED: ${a.rows} rows lost`; }
    if (a.kind === 'rollback') { return `ROLLBACK: ${a.rows} rows discarded`; }
    if (a.kind === 'lost') { return `connection closed with ${a.rows} uncommitted rows (rolled back)`; }
    if (a.kind === 'logon-failed') { return `logon failed: ${a.message}`; }
    return a.kind;
  };
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { md: '1fr 1fr', xs: '1fr' }, gap: 2 }}>
      <Box>
        <H>Open RFC connections</H>
        <Table rows={sum.sessions} empty="No connection open. Stateless calls open and close one per call." cols={[
          { k: 'id', t: 'Conn' }, { k: 'user', t: 'User' }, { k: 'remote', t: 'From' }, { k: 'calls', t: 'Calls', num: true }, { k: 'last', t: 'Last call' }, { k: 'openRows', t: 'Uncommitted', num: true }, { k: 'locks', t: 'Locks', num: true }
        ]} />
        <H>Enqueue locks (SM12)</H>
        <Table rows={sum.locks} empty="No locks." cols={[
          { k: 'object', t: 'Lock object', mono: true }, { k: 'arg', t: 'Argument', mono: true }, { k: 'user', t: 'User' }, { k: 'conn', t: 'Owner', f: r => (r.conn ? `RFC conn ${r.conn}` : 'SAP GUI') },
          { k: 'x', t: '', f: r => (r.conn ? '' : <Btn onClick={async () => { await api('DELETE', `/api/ecc/locks?object=${r.object}&arg=${r.arg}`); reload(); }}>Release</Btn>) }
        ]} />
        {sum.lockedUsers.length > 0 && (<>
          <H>Locked users</H>
          {sum.lockedUsers.map(u => <Box key={u} sx={{ fontSize: 13 }}>{u} <Btn onClick={async () => { await api('POST', `/api/ecc/users/${u}/unlock`); reload(); }}>Unlock</Btn></Box>)}
        </>)}
        <Box sx={{ mt: 1.5, fontSize: 12, color: 'text.secondary' }}>Database {sum.db} · seeded {sum.seededAt ? new Date(sum.seededAt).toLocaleString() : '—'}</Box>
      </Box>
      <Box>
        <H>Activity</H>
        <Table max={460} rows={sum.activity} empty="No RFC activity yet." cols={[
          { k: 'at', t: 'Time', f: r => new Date(r.at).toLocaleTimeString([], { hour12: false }) }, { k: 'user', t: 'User' },
          { k: 'kind', t: 'Event', f: r => <span style={{ color: r.kind === 'call' && !r.ok ? '#dc2626' : /failed|lost|TERMINATED/.test(act(r)) ? '#d97706' : undefined, whiteSpace: 'normal' }}>{act(r)}</span> }
        ]} />
      </Box>
    </Box>
  );
}

function Orders({ tick }) {
  const [orders] = usePoll('/api/ecc/orders', 4000, [tick]);
  const [sel, setSel] = useState(null);
  const [detail, setDetail] = useState(null);
  useEffect(() => { if (!sel) { setDetail(null); return undefined; } let on = true; const load = () => api('GET', '/api/ecc/orders/' + sel).then(d => { if (on) { setDetail(d); } }).catch(() => {}); load(); const t = setInterval(load, 4000); return () => { on = false; clearInterval(t); }; }, [sel, tick]);
  const lock = async () => { await api('POST', '/api/ecc/locks', { object: 'ESORDER', arg: sel, user: 'PLANNER01' }); setDetail(await api('GET', '/api/ecc/orders/' + sel)); };
  const unlock = async () => { await api('DELETE', `/api/ecc/locks?object=ESORDER&arg=${sel}`); setDetail(await api('GET', '/api/ecc/orders/' + sel)); };
  return (
    <Box>
      <Table rows={orders} onRow={r => setSel(r.ORDER_NUMBER)} selected={r => r.ORDER_NUMBER === sel} max={300} cols={[
        { k: 'ORDER_NUMBER', t: 'Order', mono: true, f: r => strip(r.ORDER_NUMBER) }, { k: 'ORDER_TYPE', t: 'Type' }, { k: 'MATERIAL', t: 'Material', mono: true, f: r => strip(r.MATERIAL) }, { k: 'MATERIAL_TEXT', t: 'Description' },
        { k: 'TARGET_QUANTITY', t: 'Qty', num: true, f: r => qty(r.TARGET_QUANTITY) }, { k: 'CONFIRMED_QUANTITY', t: 'Confirmed', num: true, f: r => qty(r.CONFIRMED_QUANTITY) }, { k: 'DELIVERED_QUANTITY', t: 'Received', num: true, f: r => qty(r.DELIVERED_QUANTITY) },
        { k: 'ops', t: 'Ops done', num: true, f: r => `${r.opsDone}/${r.ops}` }, { k: 'START_DATE', t: 'Start', f: r => dt(r.START_DATE) }, { k: 'FINISH_DATE', t: 'Finish', f: r => dt(r.FINISH_DATE) }, { k: 'status', t: 'System status', f: r => <Status list={r.status} /> }
      ]} />
      {detail && (
        <Box sx={{ mt: 2, p: 1.5, border: '1px solid var(--mes-border, #ddd)', borderRadius: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Box sx={{ fontWeight: 700, fontFamily: MONO }}>{strip(detail.header.ORDER_NUMBER)}</Box>
            <Box>{detail.header.MATERIAL_TEXT} · {qty(detail.header.TARGET_QUANTITY)} {detail.header.UNIT}</Box>
            <Status list={detail.status} />
            <Box sx={{ flex: 1 }} />
            {detail.lock ? <><Box sx={{ fontSize: 12, color: '#d97706' }}>locked by {detail.lock.user}{detail.lock.conn ? ` (RFC conn ${detail.lock.conn})` : ' (SAP GUI)'}</Box>{!detail.lock.conn && <Btn onClick={unlock}>Release lock</Btn>}</>
              : <Btn onClick={lock}>Open in CO02 as PLANNER01 (lock)</Btn>}
          </Box>
          <H>Operations</H>
          <Table rows={detail.operations} cols={[
            { k: 'OPERATION_NUMBER', t: 'Op', mono: true }, { k: 'WORK_CENTER', t: 'Work center' }, { k: 'DESCRIPTION', t: 'Text' }, { k: 'QUANTITY', t: 'Qty', num: true, f: r => qty(r.QUANTITY) },
            { k: 'CONFIRMED_YIELD', t: 'Yield', num: true, f: r => qty(r.CONFIRMED_YIELD) }, { k: 'CONFIRMED_SCRAP', t: 'Scrap', num: true, f: r => qty(r.CONFIRMED_SCRAP) }, { k: 'CONF_NO', t: 'Confirmation', mono: true, f: r => strip(r.CONF_NO) },
            { k: 'EARL_SCHED_START_DATE', t: 'Start', f: r => dt(r.EARL_SCHED_START_DATE) }, { k: 'status', t: 'Status', f: r => <Status list={r.status} /> }
          ]} />
          <H>Components (reservation {strip(detail.header.RESERVATION_NUMBER)})</H>
          <Table rows={detail.components} empty="No components (no BOM)." cols={[
            { k: 'RESERVATION_ITEM', t: 'Item', mono: true }, { k: 'MATERIAL', t: 'Material', mono: true, f: r => strip(r.MATERIAL) }, { k: 'MATERIAL_DESCRIPTION', t: 'Description' }, { k: 'STORAGE_LOCATION', t: 'SLoc' },
            { k: 'REQ_QUAN', t: 'Required', num: true, f: r => qty(r.REQ_QUAN) }, { k: 'WITHDRAWN_QUANTITY', t: 'Withdrawn', num: true, f: r => qty(r.WITHDRAWN_QUANTITY) }, { k: 'BACKFLUSH', t: 'Backflush' }, { k: 'OPERATION', t: 'Op' }, { k: 'FINAL_ISSUE', t: 'Final' }
          ]} />
          <H>Confirmations (AFRU)</H>
          <Table rows={detail.confirmations} empty="No confirmations." cols={[
            { k: 'RUECK', t: 'Conf.', mono: true, f: r => `${strip(r.RUECK)}/${+r.RMZHL}` }, { k: 'VORNR', t: 'Op' }, { k: 'BUDAT', t: 'Posted', f: r => dt(r.BUDAT) }, { k: 'ERNAM', t: 'By' },
            { k: 'LMNGA', t: 'Yield', num: true, f: r => qty(r.LMNGA) }, { k: 'XMNGA', t: 'Scrap', num: true, f: r => qty(r.XMNGA) }, { k: 'AUERU', t: 'Final' }, { k: 'STOKZ', t: 'Cancelled', f: r => (r.STOKZ ? `cancels ${+r.STZHL}` : '') }, { k: 'WABLNR', t: 'Mat. doc', mono: true }, { k: 'LTXA1', t: 'Text' }
          ]} />
          <H>Goods movements (MSEG)</H>
          <Table rows={detail.goodsMovements} empty="No goods movements." cols={[
            { k: 'MBLNR', t: 'Document', mono: true, f: r => `${r.MBLNR}/${+r.ZEILE}` }, { k: 'BWART', t: 'Mvt' }, { k: 'MATNR', t: 'Material', mono: true, f: r => strip(r.MATNR) }, { k: 'LGORT', t: 'SLoc' },
            { k: 'MENGE', t: 'Qty', num: true, f: r => `${r.SHKZG === 'H' ? '-' : '+'}${qty(r.MENGE)}` }, { k: 'MEINS', t: 'Unit' }
          ]} />
          {detail.failedMovements.length > 0 && (<><H>Failed goods movements (COGI)</H><Table rows={detail.failedMovements} cols={[{ k: 'MATNR', t: 'Material', f: r => strip(r.MATNR) }, { k: 'BWART', t: 'Mvt' }, { k: 'ERFMG', t: 'Qty', num: true }, { k: 'MSGID', t: 'Message', f: r => `${r.MSGID} ${r.MSGNO} ${r.MSGV1}` }]} /></>)}
        </Box>
      )}
    </Box>
  );
}

function Materials({ tick }) {
  const [mats] = usePoll('/api/ecc/materials', 0, [tick]);
  const [sel, setSel] = useState(null);
  const m = mats?.find(x => x.MATNR === sel);
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { md: '1.1fr 1fr', xs: '1fr' }, gap: 2 }}>
      <Table rows={mats} onRow={r => setSel(r.MATNR)} selected={r => r.MATNR === sel} max={480} cols={[
        { k: 'display', t: 'Material', mono: true }, { k: 'MAKTX', t: 'Description' }, { k: 'MTART', t: 'Type' }, { k: 'MATKL', t: 'Group' }, { k: 'total', t: 'Stock', num: true, f: r => qty(r.total) }, { k: 'MEINS', t: 'Unit' }
      ]} />
      <Box>
        {!m ? <Box sx={{ color: 'text.secondary', fontSize: 13, p: 2 }}>Pick a material for its plant data, BOM and routing.</Box> : (<>
          <Box sx={{ fontWeight: 700 }}>{m.display} {m.MAKTX}</Box>
          <Box sx={{ fontSize: 12.5, color: 'text.secondary' }}>{m.plants.map(p => `Plant ${p.WERKS}: MRP ${p.DISMM}/${p.DISPO}, procurement ${p.BESKZ}, issue SLoc ${p.LGPRO}, receipt SLoc ${p.LGFSB}${p.RGEKZ ? ', backflush' : ''}`).join(' · ')}</Box>
          <H>Stock</H>
          <Table rows={m.stock} empty="No stock." cols={[{ k: 'LGORT', t: 'SLoc' }, { k: 'LABST', t: 'Unrestricted', num: true, f: r => qty(r.LABST) }]} />
          <H>BOM {m.bom ? strip(m.bom.STLNR) : ''}</H>
          {m.bom ? <Table rows={m.bom.items} cols={[{ k: 'POSNR', t: 'Item', mono: true }, { k: 'display', t: 'Component', mono: true }, { k: 'MAKTX', t: 'Description' }, { k: 'MENGE', t: 'Qty', num: true, f: r => qty(r.MENGE) }, { k: 'MEINS', t: 'Unit' }, { k: 'RGEKZ', t: 'Backflush' }, { k: 'LGORT', t: 'SLoc' }]} /> : <Box sx={{ fontSize: 13, color: 'text.secondary' }}>No BOM.</Box>}
          <H>Routing {m.routing?.PLNNR || ''}</H>
          {m.routing ? <Table rows={m.routing.ops} cols={[{ k: 'VORNR', t: 'Op', mono: true }, { k: 'ARBPL', t: 'Work center' }, { k: 'LTXA1', t: 'Text' }, { k: 'VGW01', t: 'Setup min', num: true }, { k: 'VGW02', t: 'Machine / unit', num: true, f: r => `${r.VGW02} ${r.VGE02}` }]} /> : <Box sx={{ fontSize: 13, color: 'text.secondary' }}>No routing.</Box>}
        </>)}
      </Box>
    </Box>
  );
}

function Stock({ tick }) {
  const [rows] = usePoll('/api/ecc/stock', 4000, [tick]);
  return <Table rows={rows} max={520} cols={[{ k: 'display', t: 'Material', mono: true }, { k: 'MAKTX', t: 'Description' }, { k: 'WERKS', t: 'Plant' }, { k: 'LGORT', t: 'SLoc' }, { k: 'LABST', t: 'Unrestricted', num: true, f: r => qty(r.LABST) }, { k: 'INSME', t: 'Quality', num: true, f: r => qty(r.INSME) }, { k: 'SPEME', t: 'Blocked', num: true, f: r => qty(r.SPEME) }]} />;
}

function Docs({ tick }) {
  const [docs] = usePoll('/api/ecc/docs?max=80', 4000, [tick]);
  const rows = useMemo(() => (docs || []).flatMap(h => h.items.map(i => ({ ...i, h }))), [docs]);
  return <Table rows={rows} max={520} cols={[
    { k: 'MBLNR', t: 'Document', mono: true, f: r => `${r.MBLNR}/${+r.ZEILE}` }, { k: 'BUDAT', t: 'Posted', f: r => dt(r.h.BUDAT) }, { k: 'USNAM', t: 'User', f: r => r.h.USNAM }, { k: 'BWART', t: 'Mvt' },
    { k: 'display', t: 'Material', mono: true }, { k: 'MAKTX', t: 'Description' }, { k: 'LGORT', t: 'SLoc' }, { k: 'MENGE', t: 'Qty', num: true, f: r => `${r.SHKZG === 'H' ? '-' : '+'}${qty(r.MENGE)}` },
    { k: 'AUFNR', t: 'Order', mono: true, f: r => strip(r.AUFNR) }, { k: 'KOSTL', t: 'Cost ctr' }, { k: 'XBLNR', t: 'Reference', f: r => r.h.XBLNR || r.h.BKTXT }
  ]} />;
}

function Sales({ tick }) {
  const [rows] = usePoll('/api/ecc/sales', 0, [tick]);
  const flat = useMemo(() => (rows || []).flatMap(k => k.items.map(i => ({ ...i, k }))), [rows]);
  return <Table rows={flat} max={520} cols={[
    { k: 'VBELN', t: 'Sales order', mono: true, f: r => `${strip(r.VBELN)}/${+r.POSNR}` }, { k: 'customer', t: 'Customer', f: r => r.k.customer }, { k: 'BSTNK', t: 'Customer PO', f: r => r.k.BSTNK },
    { k: 'display', t: 'Material', mono: true }, { k: 'KWMENG', t: 'Qty', num: true, f: r => qty(r.KWMENG) }, { k: 'NETWR', t: 'Net value', num: true, f: r => `${qty(r.NETWR)} ${r.WAERK}` },
    { k: 'VDATU', t: 'Req. delivery', f: r => dt(r.k.VDATU) }, { k: 'st', t: 'Status', f: r => ({ A: 'open', B: 'partly delivered', C: 'completed' }[r.k.status?.GBSTK] || '') }
  ]} />;
}

function Tables() {
  const [list] = usePoll('/api/ecc/tables', 0);
  const [tab, setTab] = useState('AUFK');
  const [where, setWhere] = useState('');
  const [res, setRes] = useState(null);
  const [err, setErr] = useState(null);
  const run = async () => { try { setErr(null); setRes(await api('GET', `/api/ecc/tables/${tab}?max=300&where=${encodeURIComponent(where)}`)); } catch (e) { setErr(e.message); } };
  useEffect(() => { setRes(null); }, [tab]);
  const def = list?.find(t => t.name === tab);
  return (
    <Box>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mb: 1 }}>
        <select value={tab} onChange={e => setTab(e.target.value)} style={{ font: '13px Roboto', padding: 4 }}>{(list || []).map(t => <option key={t.name} value={t.name}>{t.name} — {t.text} ({t.rows})</option>)}</select>
        <input value={where} onChange={e => setWhere(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { run(); } }} placeholder="WHERE, e.g. WERKS = '1000' AND LABST > 100" style={{ font: `12.5px ${MONO}`, padding: 5, minWidth: 380, flex: 1 }} />
        <Btn kind="primary" onClick={run}>Read</Btn>
      </Box>
      {err && <Box sx={{ color: '#dc2626', fontSize: 13 }}>{err}</Box>}
      {res && <Box sx={{ fontSize: 12, color: 'text.secondary', mb: 0.5 }}>{res.total} rows{res.total > res.rows.length ? `, first ${res.rows.length} shown` : ''} (same rows RFC_READ_TABLE returns)</Box>}
      {res && def && <Table rows={res.rows} max={480} cols={def.fields.map(f => ({ k: f.name, t: f.name, num: f.type === 'P' || f.type === 'I', mono: f.type !== 'P' }))} />}
    </Box>
  );
}

const EXAMPLES = {
  BAPI_MATERIAL_GET_DETAIL: { MATERIAL: '100001', PLANT: '1000', VALUATIONAREA: '1000' },
  CS_BOM_EXPL_MAT_V2: { CAPID: 'PP01', MTNRV: '000000000000100001', WERKS: '1000', STLAN: '1', EMENG: 10, MEHRS: 'X' },
  CSAP_MAT_BOM_READ: { MATERIAL: '100001', PLANT: '1000', BOM_USAGE: '1' },
  BAPI_PRODORD_GET_LIST: { PRODUCTION_PLANT_RANGE: [{ SIGN: 'I', OPTION: 'EQ', LOW: '1000' }] },
  BAPI_PRODORD_GET_DETAIL: { NUMBER: '000001000003', ORDER_OBJECTS: { HEADER: 'X', OPERATIONS: 'X', COMPONENTS: 'X' } },
  BAPI_PRODORD_CREATE: { ORDERDATA: { MATERIAL: '100001', PLANT: '1000', ORDER_TYPE: 'PP01', QUANTITY: 60, BASIC_START_DATE: '' } },
  BAPI_PRODORD_RELEASE: { ORDERS: [{ ORDER_NUMBER: '000001000004' }] },
  BAPI_PRODORDCONF_CREATE_TT: { TIMETICKETS: [{ ORDERID: '000001000003', OPERATION: '0010', YIELD: 20, FIN_CONF: '' }] },
  BAPI_GOODSMVT_CREATE: { GOODSMVT_HEADER: { REF_DOC_NO: 'MES-TEST' }, GOODSMVT_CODE: { GM_CODE: '03' }, GOODSMVT_ITEM: [{ MATERIAL: '300007', PLANT: '1000', STGE_LOC: '0002', MOVE_TYPE: '551', ENTRY_QNT: 2, COSTCENTER: '4100' }] },
  RFC_READ_TABLE: { QUERY_TABLE: 'MARD', DELIMITER: '|', FIELDS: [{ FIELDNAME: 'MATNR' }, { FIELDNAME: 'LGORT' }, { FIELDNAME: 'LABST' }], OPTIONS: [{ TEXT: "LGORT = '0003'" }] },
  BAPI_SALESORDER_GETLIST: { CUSTOMER_NUMBER: '100001', SALES_ORGANIZATION: '1000' }
};

function Console({ onDone }) {
  const [fns] = usePoll('/api/ecc/functions', 0);
  const [fn, setFn] = useState('BAPI_PRODORD_CREATE');
  const [text, setText] = useState(JSON.stringify(EXAMPLES.BAPI_PRODORD_CREATE, null, 2));
  const [commit, setCommit] = useState(true);
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  const pick = n => { setFn(n); setText(JSON.stringify(EXAMPLES[n] || {}, null, 2)); setOut(null); };
  const def = fns?.find(f => f.name === fn);
  const run = async () => {
    setBusy(true);
    try {
      const parameters = JSON.parse(text || '{}');
      const r = await fetch('/api/ecc/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ functionName: fn, parameters, commit: def?.write && commit }) });
      setOut(await r.json());
      onDone?.();
    } catch (e) { setOut({ error: { message: e.message } }); } finally { setBusy(false); }
  };
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { md: '1fr 1fr', xs: '1fr' }, gap: 2 }}>
      <Box>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 1, flexWrap: 'wrap' }}>
          <select value={fn} onChange={e => pick(e.target.value)} style={{ font: '13px Roboto', padding: 4 }}>{(fns || []).map(f => <option key={f.name} value={f.name}>{f.name}</option>)}</select>
          {def?.write && <label style={{ fontSize: 13 }}><input type="checkbox" checked={commit} onChange={e => setCommit(e.target.checked)} /> then BAPI_TRANSACTION_COMMIT (WAIT = X)</label>}
          <Btn kind="primary" disabled={busy} onClick={run}>Call</Btn>
        </Box>
        <Box sx={{ fontSize: 12, color: 'text.secondary', mb: 0.5 }}>{def?.text} · runs as the first full RFC user on its own connection{def?.write && !commit ? ', so nothing is kept' : ''}.</Box>
        <textarea value={text} onChange={e => setText(e.target.value)} spellCheck={false} style={{ width: '100%', minHeight: 260, font: `12.5px ${MONO}`, padding: 8, boxSizing: 'border-box' }} />
        {def && <Box sx={{ fontSize: 12, mt: 1 }}>{def.parameters.map(p => <Box key={p.name} sx={{ fontFamily: MONO }}>{p.direction.replace('RFC_', '').padEnd(9)} {p.name} <span style={{ color: '#64748b' }}>{p.type}{p.optional ? ' (optional)' : ''}</span></Box>)}</Box>}
      </Box>
      <Box component="pre" sx={{ m: 0, p: 1, fontFamily: MONO, fontSize: 12, bgcolor: 'var(--mes-bg-subtle, #f6f7f9)', borderRadius: 1, overflow: 'auto', maxHeight: 560 }}>{out ? JSON.stringify(out, null, 2) : 'The node-rfc style result appears here.'}</Box>
    </Box>
  );
}

const TABS = [['overview', 'Overview'], ['orders', 'Production orders'], ['materials', 'Materials, BOMs, routings'], ['stock', 'Stock'], ['docs', 'Material documents'], ['sales', 'Sales orders'], ['tables', 'Tables'], ['console', 'BAPI console']];

export default function SapEccView({ s }) {
  const [sum, reload] = usePoll('/api/ecc/summary', 2000);
  const [tab, setTab] = useState('overview');
  const [tick, setTick] = useState(0);
  const reset = async () => { if (window.confirm('Wipe the ECC database and reseed plant 1000? Every order, document and stock change made since is lost.')) { await api('POST', '/api/ecc/reset', {}); setTick(x => x + 1); reload(); } };
  return (
    <Box>
      <Server s={s} sum={sum} />
      <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', borderBottom: '1px solid var(--mes-border, #ddd)', mt: 1, mb: 1.5, alignItems: 'flex-end' }}>
        {TABS.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} style={{ font: '500 13px Roboto, sans-serif', padding: '7px 12px', border: 'none', borderBottom: tab === id ? '2px solid var(--mes-primary, #2563eb)' : '2px solid transparent', background: 'none', cursor: 'pointer', color: tab === id ? 'var(--mes-primary, #2563eb)' : 'inherit' }}>{label}</button>
        ))}
        <Box sx={{ flex: 1 }} />
        <Box sx={{ pb: 0.5 }}><Btn onClick={reset}>Reset data</Btn></Box>
      </Box>
      {tab === 'overview' && <Overview sum={sum} reload={reload} />}
      {tab === 'orders' && <Orders tick={tick + (sum?.stats?.commits || 0)} />}
      {tab === 'materials' && <Materials tick={tick + (sum?.stats?.commits || 0)} />}
      {tab === 'stock' && <Stock tick={tick} />}
      {tab === 'docs' && <Docs tick={tick} />}
      {tab === 'sales' && <Sales tick={tick} />}
      {tab === 'tables' && <Tables />}
      {tab === 'console' && <Console onDone={() => { setTick(x => x + 1); reload(); }} />}
    </Box>
  );
}
