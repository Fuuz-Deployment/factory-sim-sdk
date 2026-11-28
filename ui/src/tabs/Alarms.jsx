import React, { useEffect, useState } from 'react';
import { api } from '../lib/live.js';
import { Card, Errors, PageHead, Severity, fmtTime, fmtValue, useAction } from '../components.jsx';

/* Active alarms (raise / clear / ack), the device's alarm catalog, and history. */
export default function Alarms({ state, refresh, notify, onError }) {
  const [busy, run] = useAction(onError);
  const [history, setHistory] = useState([]);
  const [editing, setEditing] = useState(false);
  const loadHistory = async () => setHistory((await api('GET', '/api/alarms/history')).slice().reverse());
  useEffect(() => { loadHistory(); }, [state.alarms.active.length, JSON.stringify(state.alarms.active.map(a => [a.key, a.active, a.acked]))]);

  const act = (verb, id) => run(async () => { await api('POST', `/api/alarms/${encodeURIComponent(id)}/${verb}`, {}); });
  const ackAll = () => run(async () => { await api('POST', '/api/alarms/ack-all', {}); notify('All alarms acknowledged'); });
  const activeIds = new Set(state.alarms.active.filter(a => a.kind === 'catalog' && a.active).map(a => a.id));

  return (
    <div className="stack">
      <PageHead title="Alarms" question="Raise the device's own alarms by hand, or let limits and device states raise them. Each app maps them to its protocol's native alarm form."
        actions={<button className="btn" disabled={busy || !state.alarms.active.some(a => !a.acked)} onClick={ackAll}>Acknowledge all</button>} />

      <Card title="Active" hint="An alarm leaves this list once it has cleared and been acknowledged." pad={false}>
        <table className="dense">
          <thead><tr><th>Severity</th><th>Code</th><th>Text</th><th>Source</th><th>Value</th><th>Raised</th><th>State</th><th /></tr></thead>
          <tbody>
            {state.alarms.active.map(a => (
              <tr key={a.key}>
                <td><Severity value={a.severity} /></td><td className="mono">{a.code}</td><td>{a.text}</td>
                <td className="mono">{a.kind === 'limit' ? `${a.tagId} ${a.limitType}` : 'catalog'}</td>
                <td className="v">{a.value === undefined || a.value === null ? '—' : fmtValue(a.value)}</td>
                <td className="faint">{fmtTime(a.activeAt)}</td>
                <td>{a.active ? <span className="badge bad">ACTIVE</span> : <span className="badge neutral">cleared</span>} {a.acked ? <span className="badge neutral">acked</span> : <span className="badge warn">unacked</span>}</td>
                <td className="actions">
                  {a.kind === 'catalog' && a.active && <button className="btn text small" onClick={() => act('clear', a.id)}>Clear</button>}
                  {!a.acked && <button className="btn text small" onClick={() => act('ack', a.key)}>Ack</button>}
                </td>
              </tr>
            ))}
            {!state.alarms.active.length && <tr><td colSpan={8} className="empty">No alarms.</td></tr>}
          </tbody>
        </table>
      </Card>

      <Card title="Alarm catalog" hint="The device's discrete alarms." right={<button className="btn small" onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit catalog'}</button>} pad={false}>
        {!editing && (
          <table className="dense">
            <thead><tr><th>Severity</th><th>Id</th><th>Code</th><th>Text</th><th>Category</th><th /></tr></thead>
            <tbody>
              {state.alarms.catalog.map(c => (
                <tr key={c.id}>
                  <td><Severity value={c.severity} /></td><td className="mono">{c.id}</td><td className="mono">{c.code}</td><td>{c.text}</td><td>{c.category}</td>
                  <td className="actions">{activeIds.has(c.id)
                    ? <button className="btn small" onClick={() => act('clear', c.id)}>Clear</button>
                    : <button className="btn primary small" onClick={() => act('raise', c.id)}>Raise</button>}</td>
                </tr>
              ))}
              {!state.alarms.catalog.length && <tr><td colSpan={6} className="empty">The catalog is empty.</td></tr>}
            </tbody>
          </table>
        )}
        {editing && <CatalogEditor catalog={state.alarms.catalog} onSaved={async () => { await refresh(); setEditing(false); notify('Catalog saved'); }} />}
      </Card>

      <Card title="History" hint="Newest first, last 500 events." pad={false}>
        <table className="dense">
          <thead><tr><th>Time</th><th>Event</th><th>Code</th><th>Text</th><th>Value</th></tr></thead>
          <tbody>
            {history.slice(0, 200).map((h, i) => (
              <tr key={i}><td className="faint">{fmtTime(h.at)}</td><td>{h.event}</td><td className="mono">{h.code}</td><td>{h.text}</td><td className="v">{h.value === null ? '—' : fmtValue(h.value)}</td></tr>
            ))}
            {!history.length && <tr><td colSpan={5} className="empty">Nothing yet.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

function CatalogEditor({ catalog, onSaved }) {
  const [list, setList] = useState(catalog.map(c => ({ ...c })));
  const [err, setErr] = useState(null);
  const up = (i, patch) => setList(list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = async () => { try { await api('PUT', '/api/alarms/catalog', list); onSaved(); } catch (e) { setErr(e); } };
  return (
    <div className="card-pad stack">
      <table className="dense">
        <thead><tr><th>Id</th><th>Code</th><th>Text</th><th>Severity 1–1000</th><th>Category</th><th /></tr></thead>
        <tbody>
          {list.map((c, i) => (
            <tr key={i}>
              <td><input className="input mono" value={c.id} onChange={e => up(i, { id: e.target.value })} /></td>
              <td><input className="input mono" value={c.code ?? ''} onChange={e => up(i, { code: e.target.value })} /></td>
              <td><input className="input full" value={c.text ?? ''} onChange={e => up(i, { text: e.target.value })} /></td>
              <td><input className="input num-in" type="number" min="1" max="1000" value={c.severity ?? 500} onChange={e => up(i, { severity: +e.target.value })} /></td>
              <td><input className="input" value={c.category ?? ''} onChange={e => up(i, { category: e.target.value })} /></td>
              <td><button className="btn text small" onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button className="btn small" onClick={() => setList([...list, { id: 'ALARM_' + (list.length + 1), code: '', text: '', severity: 500, category: 'equipment' }])}>Add alarm</button>
        <button className="btn primary small" onClick={save}>Save catalog</button>
      </div>
      <Errors error={err} />
    </div>
  );
}
