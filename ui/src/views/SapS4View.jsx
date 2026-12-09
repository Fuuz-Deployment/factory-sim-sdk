/*
 * SapS4View.jsx — the sap-s4hana simulator: an SAP S/4HANA application server with its HANA database and the
 * embedded EWM warehouse 1010, with an object browser over the live data and an OData console.
 * Top: the server (LEDs follow power / run / link, the ICM port flickers with requests), the database, the
 * warehouse racks (each bin fills with its stock; open tasks and blocked bins are marked) and the counters.
 * Tabs: overview (OData activity, users), production orders (detail with operations, components, confirmations,
 * goods movements, warehouse tasks), stock, material documents, EWM warehouse, outbound deliveries, services, console.
 * Data: /api/s4/* on the UI port (apps/sap-s4hana/src/routes.mjs). Original drawing, no SAP artwork.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import { api, authHeaders, url } from '../lib/live.js';
import { useConfirm, Btn as KitBtn, Pill } from '../components.jsx';
import { DenseTable } from '../kit/tables/DenseTable';
import { ViewStyles, LedRow, Rj45, Display, Screw, Vents, fix } from './parts.jsx';
import { led } from './signals.js';

const MONO = '"Roboto Mono", ui-monospace, monospace';
const qty = v => { const n = +v; return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 3 }) : v; };
const day = ms => (ms ? new Date(+ms).toISOString().slice(0, 10) : '');
const stamp = ms => (ms ? new Date(+ms).toLocaleString([], { hour12: false }) : '');

function usePoll(path, ms = 3000, deps = []) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const load = useCallback(async () => { try { setData(await api('GET', path)); setErr(null); } catch (e) { setErr(e.message); } }, [path]);
  useEffect(() => { load(); if (!ms) { return undefined; } const t = setInterval(load, ms); return () => clearInterval(t); }, [load, ms, ...deps]);
  return [data, load, err];
}

const rowsH = (n, maxPx) => Math.min(maxPx, 80 + Math.max(3, n) * 32 + 40);
function Table({ cols, rows, onRow, selected, empty = 'Nothing here.', max = 420, label = 'SAP S/4HANA table' }) {
  if (!rows?.length) { return <Box sx={{ p: 2, color: 'text.secondary', fontSize: 13 }}>{empty}</Box>; }
  const keyed = rows.map((r, i) => ({ r, i }));
  const sel = selected ? new Set(keyed.filter(x => selected(x.r)).map(x => String(x.i))) : undefined;
  return (
    <DenseTable label={label} rows={keyed} rowKey={x => String(x.i)} stateKey={false} pageSize={0}
      selectedKeys={sel} onRowClick={onRow ? x => onRow(x.r) : undefined} sx={{ height: rowsH(rows.length, max) }}
      columns={cols.map(c => ({ id: c.k, header: c.t, numeric: !!c.num, mono: !!c.mono, sortable: false, value: x => x.r[c.k], render: c.f ? x => c.f(x.r) : undefined }))} />
  );
}
const STATUS_PILL = { CRTD: 'neutral', REL: 'info', PCNF: 'warning', CNF: 'ok', PDLV: 'warning', DLV: 'ok', TECO: 'setup', CLSD: 'idle', DLFL: 'error', GMPS: 'idle', PRC: 'idle', SETC: 'idle' };
const Status = ({ list }) => <Box component="span" sx={{ display: 'inline-flex', gap: 0.5, flexWrap: 'wrap' }}>{(list || []).filter(s => !['PRC', 'SETC'].includes(s)).map(s => <Pill key={s} size="sm" tone={STATUS_PILL[s] || 'neutral'}>{s}</Pill>)}</Box>;
const TaskStatus = ({ s }) => (s === 'C' ? <Pill size="sm" tone="ok">Confirmed</Pill> : s === 'A' ? <Pill size="sm" tone="idle">Cancelled</Pill> : <Pill size="sm" tone="info">Open</Pill>);
const ABC = { A: ['neutral', 'not started'], B: ['warning', 'partly'], C: ['ok', 'complete'], '': ['idle', 'n/a'] };
const Abc = ({ v, what }) => { const [tone, t] = ABC[v || ''] || ABC['']; return <Pill size="sm" tone={tone}>{what ? `${what} ${t}` : t}</Pill>; };
const Btn = ({ children, onClick, kind, disabled }) => <KitBtn small kind={kind === 'primary' ? 'primary' : undefined} disabled={disabled} onClick={onClick} sx={{ mr: 0.75 }}>{children}</KitBtn>;
const H = ({ children }) => <Box sx={{ fontWeight: 600, fontSize: 13, mt: 1.5, mb: 0.5 }}>{children}</Box>;
const statusColor = st => (st >= 500 ? 'var(--mes-status-error-fg)' : st >= 400 ? 'var(--mes-status-warning-fg)' : undefined);

/* ── the drawing: server, HANA, EWM racks ─────────────────────────────────────────────────── */
function Rack({ ewm, x, y }) {
  const bins = ewm?.bins || [];
  const rack = bins.filter(b => b.StorageType === '0010');
  const bulk = bins.filter(b => b.StorageType === '0020');
  const zone = t => bins.find(b => b.StorageType === t);
  const cap = Math.max(100, ...bins.map(b => b.total));
  const cell = (b, cx, cy, w, h) => {
    if (!b) { return null; }
    const fill = Math.min(1, b.total / cap);
    const blocked = b.blockedPutaway || b.blockedRemoval || b.blockedPI;
    return (
      <g key={b.StorageBin}>
        <title>{`${b.StorageBin}: ${b.quants.map(q => `${q.Product} ${q.Quantity}${q.Reserved ? ` (${q.Reserved} reserved)` : ''}`).join(', ') || 'empty'}${blocked ? ' · blocked' : ''}${b.openTasks ? ` · ${b.openTasks} open task(s)` : ''}`}</title>
        <rect x={cx} y={cy} width={w} height={h} fill="#0f172a" stroke={blocked ? '#ef4444' : '#475569'} strokeWidth={blocked ? 1.6 : 1} />
        {fill > 0 && <rect x={cx + 2} y={cy + h - 2 - (h - 4) * fill} width={w - 4} height={(h - 4) * fill} fill={b.quants.some(q => q.Reserved) ? '#f59e0b' : '#38bdf8'} opacity={0.85} />}
        {b.openTasks > 0 && <circle cx={cx + w - 5} cy={cy + 5} r={3} fill="#facc15" className="sim-blink" />}
        <text x={cx + w / 2} y={cy + h + 9} fontSize={6.5} textAnchor="middle" fill="var(--mes-text-secondary, #64748b)" fontFamily={MONO}>{b.StorageBin.replace(/^0010-/, '')}</text>
      </g>
    );
  };
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={-6} fontSize={9} fontWeight={600} fill="var(--mes-text-primary, #0f172a)" fontFamily="Roboto, sans-serif">EWM warehouse {ewm?.warehouse || '1010'} · SLoc {ewm?.sloc || '0003'}</text>
      {cell(zone('9010'), 0, 4, 34, 46)}
      {rack.map((b, i) => cell(b, 44 + (i % 4) * 32, 4 + Math.floor(i / 4) * 30, 28, 20))}
      {bulk.map((b, i) => cell(b, 180 + i * 36, 4, 32, 46))}
      {cell(zone('9020'), 258, 4, 34, 46)}
      <text x={17} y={70} fontSize={6.5} textAnchor="middle" fill="var(--mes-text-secondary, #64748b)" fontFamily="Roboto, sans-serif">GR</text>
      <text x={275} y={70} fontSize={6.5} textAnchor="middle" fill="var(--mes-text-secondary, #64748b)" fontFamily="Roboto, sans-serif">GI</text>
    </g>
  );
}

function Server({ s, sum, ewm }) {
  const st = sum?.stats || {};
  const c = sum?.counts || {};
  const busy = s.linkUp && s.comm.rate > 0;
  return (
    <svg viewBox="0 0 1000 200" width="100%" role="img" aria-label={`SAP S/4HANA application server ${sum?.sid || ''} with EWM warehouse, live`} style={{ display: 'block' }}>
      <ViewStyles />
      <defs>
        <linearGradient id="s4-body" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#334155" /><stop offset="1" stopColor="#1e293b" /></linearGradient>
        <linearGradient id="s4-db" x1="0" x2="1"><stop offset="0" stopColor="#0e7490" /><stop offset=".5" stopColor="#22a3c4" /><stop offset="1" stopColor="#0b5d73" /></linearGradient>
      </defs>
      {/* application server, 2U */}
      <rect x={14} y={24} width={330} height={120} rx={6} fill="url(#s4-body)" stroke="#0b1220" />
      {[24, 334].map(x => <Screw key={x} x={x} y={34} />)}
      {[24, 334].map(x => <Screw key={'b' + x} x={x} y={134} />)}
      <Display x={40} y={40} w={200} h={22} text={s.powered ? `${sum?.sid || '---'}/${sum?.client || ''} ${s.running ? 'ACTIVE' : 'ICM DOWN'}` : ''} chars={18} fontSize={11} color="#a5f3fc" bg="#041218" />
      <LedRow x={52} y={80} r={3.4} gap={26} horizontal items={[
        { label: 'PWR', color: 'green', mode: led(s.powered) },
        { label: 'ICM', color: 'green', mode: led(s.powered && s.running) },
        { label: 'ERR', color: 'red', mode: s.fault === 'major' ? 'on' : s.fault === 'minor' ? 'blink' : 'off' },
        { label: 'NET', color: 'green', mode: !s.powered ? 'off' : s.linkUp ? 'on' : 'blink' },
        { label: 'HTTP', color: 'yellow', mode: busy ? 'flicker' : 'off' }
      ]} fontSize={7.5} />
      <Vents x={252} y={44} w={80} n={9} gap={5} />
      <Rj45 x={180} y={98} w={22} h={18} link={s.linkUp} act={busy} label="eth0" />
      <text x={212} y={110} fontSize={8} fill="#cbd5e1" fontFamily={MONO}>:{sum?.port || 8000} OData</text>
      <text x={48} y={128} fontSize={8} fill="#94a3b8" fontFamily={MONO}>{`S/4HANA · ${sum?.services || 11} services · ${fix(s.comm.rate, 1)} req/s`}</text>
      {/* HANA */}
      <line x1={344} y1={84} x2={372} y2={84} stroke="#94a3b8" strokeWidth={2} strokeDasharray="4 3" />
      <ellipse cx={418} cy={44} rx={46} ry={11} fill="#22a3c4" stroke="#0b1220" />
      <rect x={372} y={44} width={92} height={84} fill="url(#s4-db)" stroke="#0b1220" />
      <ellipse cx={418} cy={128} rx={46} ry={11} fill="#0b5d73" stroke="#0b1220" />
      <text x={418} y={80} fontSize={11} textAnchor="middle" fill="#fff" fontWeight={700} fontFamily="Roboto, sans-serif">HANA</text>
      <text x={418} y={96} fontSize={8} textAnchor="middle" fill="#e0f2fe" fontFamily={MONO}>{sum ? `${c.orders} orders` : ''}</text>
      <text x={418} y={108} fontSize={8} textAnchor="middle" fill="#e0f2fe" fontFamily={MONO}>{sum ? `${c.matDocs} mat. docs` : ''}</text>
      {/* EWM */}
      <line x1={464} y1={84} x2={486} y2={84} stroke="#94a3b8" strokeWidth={2} strokeDasharray="4 3" />
      <Rack ewm={ewm} x={492} y={40} />
      {/* counters */}
      {[['Requests', st.requests || 0], ['Errors', st.errors || 0], ['Changes', st.changes || 0], ['Open WH tasks', c.openTasks || 0], ['Released orders', c.released || 0], ['Open deliveries', c.openDeliveries || 0]].map(([k, v], i) => (
        <g key={k} transform={`translate(${808 + (i % 2) * 96}, ${30 + Math.floor(i / 2) * 44})`}>
          <text fontSize={10} fill="var(--mes-text-secondary, #64748b)" fontFamily="Roboto, sans-serif">{k}</text>
          <text y={22} fontSize={18} fontWeight={600} fill="var(--mes-text-primary, #0f172a)" fontFamily={MONO}>{v}</text>
        </g>
      ))}
    </svg>
  );
}

/* ── tabs ─────────────────────────────────────────────────────────────────────────────────── */
function Overview({ sum }) {
  if (!sum) { return null; }
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { md: '1fr 2fr', xs: '1fr' }, gap: 2 }}>
      <Box>
        <H>System</H>
        <Box sx={{ fontSize: 13, lineHeight: 1.7 }}>
          <div>SID <b>{sum.sid}</b>, client <b>{sum.client}</b>, plant <b>{sum.plant}</b></div>
          <div>EWM warehouse <b>{sum.warehouse}</b> manages storage location <b>{sum.ewmSloc}</b></div>
          <div>{sum.services} OData V2 services on port {sum.port}</div>
          <div>{sum.counts.products} products · {sum.counts.workCenters} work centers · {sum.counts.bins} bins</div>
          <div>{sum.counts.confirmations} confirmations · {sum.counts.tasks} warehouse tasks · {sum.counts.deliveries} deliveries</div>
        </Box>
        <H>Users (Basic auth)</H>
        <Table rows={sum.users} empty="No users configured." cols={[{ k: 'user', t: 'User', mono: true }, { k: 'role', t: 'Role', f: r => (r.role === 'full' ? 'full (read + change)' : 'read only') }]} />
        <Box sx={{ mt: 1, fontSize: 12, color: 'text.secondary' }}>Changes need an x-csrf-token: send x-csrf-token: Fetch on a GET first. Data is in memory, seeded {sum.seededAt ? new Date(sum.seededAt).toLocaleString() : '—'}.</Box>
      </Box>
      <Box>
        <H>Activity</H>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5, color: 'text.secondary', mb: 0.75 }}>
          {sum.live?.activity
            ? <><Pill size="sm" tone={sum.live.running ? 'ok' : 'idle'}>{sum.live.running ? 'Live activity on' : 'Live activity paused (system stopped)'}</Pill>
              <span>plant users do one step every {sum.live.activityIntervalS} s · {sum.live.steps} steps so far · up to {sum.live.activityMaxOpenOrders} open orders, {sum.live.activityMaxOpenDeliveries} open deliveries</span></>
            : <><Pill size="sm" tone="neutral">Live activity off</Pill><span>turn it on in Device &amp; Rates → Protocol settings</span></>}
          <Box sx={{ flex: 1 }} />
          <Btn onClick={async () => { await api('POST', '/api/s4/activity/step', {}); }}>Run a step now</Btn>
        </Box>
        <Table max={480} rows={sum.activity} empty="No activity yet." cols={[
          { k: 'at', t: 'Time', f: r => new Date(r.at).toLocaleTimeString([], { hour12: false }) }, { k: 'user', t: 'User' },
          { k: 'path', t: 'Request / work done', f: r => (r.kind === 'background'
            ? <span title={r.path}>{r.path}</span>
            : <span title={`${r.method} ${r.service}${r.path}`} style={{ fontFamily: MONO, fontSize: 12 }}>{r.method} {r.service ? <b>{r.service}</b> : null}{r.path}</span>) },
          { k: 'status', t: 'Status', num: true, f: r => (r.kind === 'background' ? (r.status < 400 ? 'done' : <span style={{ color: statusColor(r.status), fontWeight: 600 }}>failed</span>) : <span style={{ color: statusColor(r.status), fontWeight: 600 }}>{r.status}</span>) },
          { k: 'ms', t: 'ms', num: true, f: r => (r.kind === 'background' ? '' : r.ms) },
          { k: 'remote', t: 'From', f: r => (r.kind === 'background' ? 'plant user' : r.remote) },
          { k: 'error', t: 'Message', f: r => (r.kind === 'background' && r.status < 400 ? '' : <span title={r.error || ''} style={{ color: statusColor(r.status) }}>{r.error || ''}</span>) }
        ]} />
      </Box>
    </Box>
  );
}

function Orders({ tick }) {
  const [orders] = usePoll('/api/s4/orders', 4000, [tick]);
  const [sel, setSel] = useState(null);
  const [d, setD] = useState(null);
  useEffect(() => { if (!sel) { setD(null); return undefined; } let on = true; const load = () => api('GET', '/api/s4/orders/' + sel).then(x => { if (on) { setD(x); } }).catch(() => {}); load(); const t = setInterval(load, 4000); return () => { on = false; clearInterval(t); }; }, [sel, tick]);
  return (
    <Box>
      <Table rows={orders} onRow={r => setSel(r.ManufacturingOrder)} selected={r => r.ManufacturingOrder === sel} max={300} cols={[
        { k: 'ManufacturingOrder', t: 'Order', mono: true }, { k: 'ManufacturingOrderType', t: 'Type' }, { k: 'Material', t: 'Material', mono: true }, { k: 'MaterialText', t: 'Description' },
        { k: 'TotalQuantity', t: 'Qty', num: true, f: r => qty(r.TotalQuantity) }, { k: 'MfgOrderConfirmedYieldQty', t: 'Confirmed', num: true, f: r => qty(r.MfgOrderConfirmedYieldQty) },
        { k: 'GoodsReceiptQty', t: 'Received', num: true, f: r => qty(r.GoodsReceiptQty) }, { k: 'ops', t: 'Ops done', num: true, f: r => `${r.opsDone}/${r.ops}` },
        { k: 'MfgOrderPlannedStartDate', t: 'Start', f: r => day(r.MfgOrderPlannedStartDate) }, { k: 'MfgOrderPlannedEndDate', t: 'End', f: r => day(r.MfgOrderPlannedEndDate) },
        { k: 'status', t: 'System status', f: r => <Status list={r.status} /> }
      ]} />
      {d && (
        <Box sx={{ mt: 2, p: 1.5, border: '1px solid var(--mes-border, #ddd)', borderRadius: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Box sx={{ fontWeight: 700, fontFamily: MONO }}>{d.header.ManufacturingOrder}</Box>
            <Box>{d.header.MaterialText} · {qty(d.header.TotalQuantity)} {d.header.ProductionUnit} · receipt to SLoc {d.header.StorageLocation}</Box>
            <Status list={d.header.status} />
          </Box>
          <H>Operations (A_ProductionOrderOperation_2)</H>
          <Table rows={d.operations} cols={[
            { k: 'ManufacturingOrderOperation', t: 'Op', mono: true }, { k: 'WorkCenter', t: 'Work center' }, { k: 'MfgOrderOperationText', t: 'Text' },
            { k: 'OpPlannedTotalQuantity', t: 'Qty', num: true, f: r => qty(r.OpPlannedTotalQuantity) }, { k: 'OpTotalConfirmedYieldQty', t: 'Yield', num: true, f: r => qty(r.OpTotalConfirmedYieldQty) },
            { k: 'OpErlstSchedldExecStrtDte', t: 'Start', f: r => day(r.OpErlstSchedldExecStrtDte) }, { k: 'status', t: 'Status', f: r => <Status list={r.status} /> }
          ]} />
          <H>Components</H>
          <Table rows={d.components} empty="No components." cols={[
            { k: 'ReservationItem', t: 'Item', mono: true }, { k: 'Material', t: 'Material', mono: true }, { k: 'MaterialText', t: 'Description' }, { k: 'StorageLocation', t: 'SLoc' },
            { k: 'Required', t: 'Required', num: true, f: r => qty(r.Required) }, { k: 'Withdrawn', t: 'Withdrawn', num: true, f: r => qty(r.Withdrawn) }, { k: 'Backflush', t: 'Backflush', f: r => (r.Backflush ? 'yes' : '') }
          ]} />
          <H>Confirmations (ProdnOrdConf2)</H>
          <Table rows={d.confirmations} empty="No confirmations." cols={[
            { k: 'ConfirmationGroup', t: 'Conf.', mono: true, f: r => `${+r.ConfirmationGroup}/${+r.ConfirmationCount}` }, { k: 'OrderOperation', t: 'Op' }, { k: 'ConfirmationEntryDate', t: 'Entered', f: r => day(r.ConfirmationEntryDate) },
            { k: 'EnteredByUser', t: 'By' }, { k: 'ConfirmationYieldQuantity', t: 'Yield', num: true, f: r => qty(r.ConfirmationYieldQuantity) }, { k: 'ConfirmationScrapQuantity', t: 'Scrap', num: true, f: r => qty(r.ConfirmationScrapQuantity) },
            { k: 'IsFinalConfirmation', t: 'Final', f: r => (r.IsFinalConfirmation ? 'yes' : '') }, { k: 'IsReversed', t: 'Reversed', f: r => (r.IsReversed ? 'reversed' : r.IsReversal ? 'reversal' : '') }
          ]} />
          <H>Goods movements (A_MaterialDocumentItem)</H>
          <Table rows={d.goodsMovements} empty="No goods movements." cols={[
            { k: 'MaterialDocument', t: 'Document', mono: true, f: r => `${r.MaterialDocument}/${+r.MaterialDocumentItem}` }, { k: 'GoodsMovementType', t: 'Mvt' }, { k: 'Material', t: 'Material', mono: true },
            { k: 'StorageLocation', t: 'SLoc' }, { k: 'QuantityInEntryUnit', t: 'Qty', num: true, f: r => `${r.DebitCreditCode === 'H' ? '-' : '+'}${qty(r.QuantityInEntryUnit)}` }, { k: 'EntryUnit', t: 'Unit' }
          ]} />
          {d.warehouseTasks.length > 0 && (<><H>Warehouse tasks</H><Table rows={d.warehouseTasks} cols={[{ k: 'WarehouseTask', t: 'Task', mono: true }, { k: 'ProductName', t: 'Product', mono: true }, { k: 'SourceStorageBin', t: 'From' }, { k: 'DestinationStorageBin', t: 'To' }, { k: 'TargetQuantityInBaseUnit', t: 'Qty', num: true }, { k: 'WarehouseTaskStatus', t: 'Status', f: r => <TaskStatus s={r.WarehouseTaskStatus} /> }]} /></>)}
        </Box>
      )}
    </Box>
  );
}

function Stock({ tick }) {
  const [rows] = usePoll('/api/s4/stock', 4000, [tick]);
  return <Table rows={rows} max={520} cols={[
    { k: 'Material', t: 'Material', mono: true }, { k: 'MaterialText', t: 'Description' }, { k: 'Plant', t: 'Plant' }, { k: 'StorageLocation', t: 'SLoc', f: r => (r.ewm ? `${r.StorageLocation} (EWM)` : r.StorageLocation) },
    { k: 'InventoryStockType', t: 'Stock type', f: r => ({ '01': 'Unrestricted', '02': 'Quality', '07': 'Blocked' }[r.InventoryStockType] || r.InventoryStockType) },
    { k: 'MatlWrhsStkQtyInMatlBaseUnit', t: 'Quantity', num: true, f: r => qty(r.MatlWrhsStkQtyInMatlBaseUnit) }, { k: 'MaterialBaseUnit', t: 'Unit' }
  ]} />;
}

function Docs({ tick }) {
  const [docs] = usePoll('/api/s4/docs?max=80', 4000, [tick]);
  const rows = useMemo(() => (docs || []).flatMap(h => h.items.map(i => ({ ...i, h }))), [docs]);
  return <Table rows={rows} max={520} cols={[
    { k: 'MaterialDocument', t: 'Document', mono: true, f: r => `${r.MaterialDocument}/${+r.MaterialDocumentItem}` }, { k: 'PostingDate', t: 'Posted', f: r => day(r.h.PostingDate) }, { k: 'CreatedByUser', t: 'User', f: r => r.h.CreatedByUser },
    { k: 'GoodsMovementType', t: 'Mvt' }, { k: 'Material', t: 'Material', mono: true }, { k: 'MaterialText', t: 'Description' }, { k: 'StorageLocation', t: 'SLoc' },
    { k: 'QuantityInEntryUnit', t: 'Qty', num: true, f: r => `${r.DebitCreditCode === 'H' ? '-' : '+'}${qty(r.QuantityInEntryUnit)}` },
    { k: 'ManufacturingOrder', t: 'Order', mono: true }, { k: 'Delivery', t: 'Delivery', mono: true }, { k: 'CostCenter', t: 'Cost ctr' }, { k: 'ref', t: 'Reference', f: r => r.h.ReferenceDocument || r.h.MaterialDocumentHeaderText }
  ]} />;
}

function Ewm({ ewm }) {
  if (!ewm) { return null; }
  const type = id => ewm.storageTypes.find(t => t.id === id)?.name || id;
  const quants = ewm.bins.flatMap(b => (b.quants.length ? b.quants.map(q => ({ ...q, b })) : [{ b, Product: '', Quantity: 0, Reserved: 0, Unit: '' }]));
  return (
    <Box>
      <H>Bins and quants (WarehouseStorageBin)</H>
      <Table rows={quants} max={420} cols={[
        { k: 'bin', t: 'Bin', mono: true, f: r => r.b.StorageBin }, { k: 'type', t: 'Storage type', f: r => `${r.b.StorageType} ${type(r.b.StorageType)}` },
        { k: 'Product', t: 'Product', mono: true }, { k: 'ProductText', t: 'Description' }, { k: 'Quantity', t: 'Quantity', num: true, f: r => (r.Product ? qty(r.Quantity) : 'empty') },
        { k: 'Reserved', t: 'Reserved', num: true, f: r => (r.Reserved ? qty(r.Reserved) : '') },
        { k: 'block', t: 'Blocked', f: r => [r.b.blockedPutaway && 'putaway', r.b.blockedRemoval && 'removal', r.b.blockedPI && 'phys. inventory'].filter(Boolean).join(', ') },
        { k: 'openTasks', t: 'Open tasks', num: true, f: r => r.b.openTasks || '' }
      ]} />
      <H>Warehouse tasks (WarehouseTask)</H>
      <Table rows={ewm.tasks} empty="No warehouse tasks yet. Create one with POST WarehouseTask (OData console) or from Fuuz." cols={[
        { k: 'WarehouseTask', t: 'Task', mono: true }, { k: 'WarehouseOrder', t: 'WH order', mono: true }, { k: 'WarehouseProcessType', t: 'Process', f: r => `${r.WarehouseProcessType} ${r.WarehouseProcessTypeName}` },
        { k: 'ProductName', t: 'Product', mono: true }, { k: 'SourceStorageBin', t: 'From' }, { k: 'DestinationStorageBin', t: 'To' },
        { k: 'TargetQuantityInBaseUnit', t: 'Target', num: true, f: r => qty(r.TargetQuantityInBaseUnit) }, { k: 'ActualQuantityInBaseUnit', t: 'Actual', num: true, f: r => qty(r.ActualQuantityInBaseUnit) },
        { k: 'Delivery', t: 'Delivery', mono: true }, { k: 'ProductionOrder', t: 'Order', mono: true }, { k: 'CreationDateTime', t: 'Created', f: r => stamp(r.CreationDateTime) },
        { k: 'WarehouseTaskStatus', t: 'Status', f: r => <TaskStatus s={r.WarehouseTaskStatus} /> }
      ]} />
      <H>Physical inventory (WhsePhysicalInventoryItem)</H>
      <Table rows={ewm.physicalInventory} empty="No physical inventory documents." cols={[
        { k: 'PhysicalInventoryDocNumber', t: 'Document', mono: true }, { k: 'StorageBin', t: 'Bin', mono: true }, { k: 'Product', t: 'Product', mono: true },
        { k: 'PhysicalInventoryStatusText', t: 'Status', f: r => ({ ACTI: 'Active', COUN: 'Counted', POST: 'Posted' }[r.PhysicalInventoryStatusText] || r.PhysicalInventoryStatusText) },
        { k: 'PhysicalInventoryCountUserName', t: 'Counted by' }, { k: 'counts', t: 'Counts', f: r => r.counts.map(c => `${c.Product || '-'} ${c.RequestedQuantity ?? ''} ${c.RequestedQuantityUnit || ''}`.trim()).join(', ') }
      ]} />
    </Box>
  );
}

function Deliveries({ tick }) {
  const [rows] = usePoll('/api/s4/deliveries', 4000, [tick]);
  const flat = useMemo(() => (rows || []).flatMap(d => d.items.map(i => ({ ...i, d }))), [rows]);
  return <Table rows={flat} max={520} cols={[
    { k: 'DeliveryDocument', t: 'Delivery', mono: true, f: r => `${r.DeliveryDocument}/${+r.DeliveryDocumentItem}` }, { k: 'ShipToParty', t: 'Ship-to', f: r => r.d.ShipToParty },
    { k: 'Material', t: 'Material', mono: true }, { k: 'DeliveryDocumentItemText', t: 'Description' },
    { k: 'ActualDeliveryQuantity', t: 'Qty', num: true, f: r => qty(r.ActualDeliveryQuantity) }, { k: 'DeliveryQuantityUnit', t: 'Unit' },
    { k: 'PlannedGoodsIssueDate', t: 'Planned GI', f: r => day(r.d.PlannedGoodsIssueDate) }, { k: 'ReferenceSDDocument', t: 'Sales order', mono: true },
    { k: 'pick', t: 'Picking', f: r => <Abc v={r.d.OverallPickingStatus} /> }, { k: 'gi', t: 'Goods issue', f: r => <Abc v={r.d.OverallGoodsMovementStatus} /> }
  ]} />;
}

function Services() {
  const [list] = usePoll('/api/s4/services', 0);
  const rows = useMemo(() => (list || []).flatMap(s => s.sets.map((x, i) => ({ ...x, s, first: i === 0 }))), [list]);
  return <Table rows={rows} max={560} cols={[
    { k: 'service', t: 'Service', mono: true, f: r => (r.first ? r.s.name : '') }, { k: 'name', t: 'Entity set', mono: true },
    { k: 'rows', t: 'Rows', num: true, f: r => (r.rows ?? '') },
    { k: 'url', t: 'Links', f: r => (r.first ? <span><a href={`${r.s.url}$metadata`} target="_blank" rel="noreferrer">$metadata</a></span> : '') }
  ]} />;
}

const EXAMPLES = [
  { label: 'Released production orders', method: 'GET', path: "API_PRODUCTION_ORDER_2_SRV/A_ProductionOrder_2?$filter=OrderIsReleased eq 'X' and OrderIsTechnicallyCompleted eq ''&$select=ManufacturingOrder,Material,TotalQuantity,MfgOrderConfirmedYieldQty&$format=json" },
  { label: 'Order with operations', method: 'GET', path: "API_PRODUCTION_ORDER_2_SRV/A_ProductionOrder_2('1000002')?$expand=to_ProductionOrderOperation" },
  { label: 'Confirm yield (POST ProdnOrdConf2)', method: 'POST', path: 'API_PROD_ORDER_CONFIRMATION_2_SRV/ProdnOrdConf2', body: { OrderID: '1000002', OrderOperation: '0010', ConfirmationYieldQuantity: '10', ConfirmationUnit: 'EA' } },
  { label: 'Release an order (function import)', method: 'POST', path: "API_PRODUCTION_ORDER_2_SRV/ReleaseOrder?ManufacturingOrder='1000004'" },
  { label: 'Goods receipt for an order (101)', method: 'POST', path: 'API_MATERIAL_DOCUMENT_SRV/A_MaterialDocumentHeader', body: { GoodsMovementCode: '02', to_MaterialDocumentItem: [{ Material: '100001', Plant: '1000', StorageLocation: '0003', GoodsMovementType: '101', ManufacturingOrder: '1000002', GoodsMovementRefDocType: 'F', QuantityInEntryUnit: '10', EntryUnit: 'EA' }] } },
  { label: 'Stock in EWM storage location 0003', method: 'GET', path: "API_MATERIAL_STOCK_SRV/A_MatlStkInAcctMod?$filter=StorageLocation eq '0003'" },
  { label: 'Warehouse task: move 20 to bulk', method: 'POST', path: 'API_WAREHOUSE_ORDER_TASK/WarehouseTask', body: { Warehouse: '1010', ProductName: '100001', TargetQuantityInBaseUnit: '20', BaseUnit: 'EA', SourceStorageBin: '0010-01-01-A', DestinationStorageBin: 'BULK-01' } },
  { label: 'Confirm a warehouse task', method: 'POST', path: "API_WAREHOUSE_ORDER_TASK/ConfirmWarehouseTaskExact?Warehouse='1010'&WarehouseTask='100000000001'&WarehouseTaskItem='0001'" },
  { label: 'Open outbound deliveries', method: 'GET', path: "API_OUTBOUND_DELIVERY_SRV/A_OutbDeliveryHeader?$filter=OverallGoodsMovementStatus ne 'C'&$expand=to_DeliveryDocumentItem" },
  { label: 'Change order quantity (PATCH)', method: 'PATCH', path: "API_PRODUCTION_ORDER_2_SRV/A_ProductionOrder_2('1000008')", body: { TotalQuantity: '120' } }
];

function Console({ onDone }) {
  const [ex, setEx] = useState(0);
  const [method, setMethod] = useState(EXAMPLES[0].method);
  const [path, setPath] = useState(EXAMPLES[0].path);
  const [text, setText] = useState('');
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  const pick = i => { const e = EXAMPLES[i]; setEx(i); setMethod(e.method); setPath(e.path); setText(e.body ? JSON.stringify(e.body, null, 2) : ''); setOut(null); };
  const run = async () => {
    setBusy(true);
    try {
      const body = text.trim() ? JSON.parse(text) : undefined;
      const r = await fetch(url('/api/s4/call'), { method: 'POST', headers: { 'content-type': 'application/json', ...authHeaders() }, body: JSON.stringify({ method, path, body }) });
      setOut(await r.json());
      onDone?.();
    } catch (e) { setOut({ error: e.message }); } finally { setBusy(false); }
  };
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { md: '1fr 1fr', xs: '1fr' }, gap: 2 }}>
      <Box>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 1, flexWrap: 'wrap' }}>
          <select value={ex} onChange={e => pick(+e.target.value)} style={{ font: '13px Roboto', padding: 4, maxWidth: 320 }}>{EXAMPLES.map((e, i) => <option key={e.label} value={i}>{e.label}</option>)}</select>
          <Btn kind="primary" disabled={busy} onClick={run}>Send</Btn>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, mb: 1 }}>
          <select aria-label="Method" value={method} onChange={e => setMethod(e.target.value)} style={{ font: `12.5px ${MONO}`, padding: 4 }}>{['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].map(m => <option key={m}>{m}</option>)}</select>
          <input aria-label="Path" value={path} onChange={e => setPath(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { run(); } }} spellCheck={false} style={{ font: `12.5px ${MONO}`, padding: 5, flex: 1, minWidth: 0 }} />
        </Box>
        <Box sx={{ fontSize: 12, color: 'text.secondary', mb: 0.5 }}>Path after /sap/opu/odata/sap/. Runs as the first full user, without the CSRF round trip and with If-Match: *; a real client must fetch a token first.</Box>
        <textarea aria-label="Request body (JSON)" value={text} onChange={e => setText(e.target.value)} spellCheck={false} placeholder="Request body (JSON), for POST / PATCH / PUT" style={{ width: '100%', minHeight: 220, font: `12.5px ${MONO}`, padding: 8, boxSizing: 'border-box' }} />
      </Box>
      <Box>
        {out?.status && <Box sx={{ fontSize: 13, mb: 0.5 }}>HTTP <b style={{ color: statusColor(out.status) }}>{out.status}</b></Box>}
        <Box component="pre" sx={{ m: 0, p: 1, fontFamily: MONO, fontSize: 12, bgcolor: 'action.hover', color: 'text.primary', borderRadius: 1, overflow: 'auto', maxHeight: 560, minHeight: 120 }}>{out ? (typeof out.body === 'string' ? out.body : JSON.stringify(out.body ?? out, null, 2)) : 'The OData response appears here.'}</Box>
      </Box>
    </Box>
  );
}

const TABS = [['overview', 'Overview'], ['orders', 'Production orders'], ['stock', 'Stock'], ['docs', 'Material documents'], ['ewm', 'EWM warehouse'], ['deliveries', 'Outbound deliveries'], ['services', 'Services'], ['console', 'OData console']];

export default function SapS4View({ s }) {
  const [sum, reload] = usePoll('/api/s4/summary', 2000);
  const [ewm, reloadEwm] = usePoll('/api/s4/ewm', 3000);
  const [tab, setTab] = useState('overview');
  const [tick, setTick] = useState(0);
  const confirm = useConfirm();
  const changes = (sum?.stats?.changes || 0) + (sum?.stats?.background || 0);
  const reset = async () => { if (await confirm({ title: 'Put the S/4HANA data back to the seed?', body: 'Every order, confirmation, document, warehouse task and delivery change made since is lost.', danger: true, confirmLabel: 'Reset data' })) { await api('POST', '/api/s4/reset', {}); setTick(x => x + 1); reload(); reloadEwm(); } };
  return (
    <Box>
      <Server s={s} sum={sum} ewm={ewm} />
      <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', borderBottom: '1px solid var(--mes-border, #ddd)', mt: 1, mb: 1.5, alignItems: 'flex-end' }}>
        {TABS.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id)} style={{ font: '500 13px Roboto, sans-serif', padding: '7px 12px', border: 'none', borderBottom: tab === id ? '2px solid var(--mes-primary, #2563eb)' : '2px solid transparent', background: 'none', cursor: 'pointer', color: tab === id ? 'var(--mes-primary, #2563eb)' : 'inherit' }}>{label}</button>
        ))}
        <Box sx={{ flex: 1 }} />
        <Box sx={{ pb: 0.5 }}><Btn onClick={reset}>Reset data</Btn></Box>
      </Box>
      {tab === 'overview' && <Overview sum={sum} />}
      {tab === 'orders' && <Orders tick={tick + changes} />}
      {tab === 'stock' && <Stock tick={tick + changes} />}
      {tab === 'docs' && <Docs tick={tick + changes} />}
      {tab === 'ewm' && <Ewm ewm={ewm} />}
      {tab === 'deliveries' && <Deliveries tick={tick + changes} />}
      {tab === 'services' && <Services />}
      {tab === 'console' && <Console onDone={() => { setTick(x => x + 1); reload(); reloadEwm(); }} />}
    </Box>
  );
}
