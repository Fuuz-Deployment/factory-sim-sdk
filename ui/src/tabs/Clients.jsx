import React, { useEffect, useState } from 'react';
import { api } from '../lib/live.js';
import { PageHead, fmtAgo, useAction } from '../components.jsx';

/* Who is connected over the device's protocol. Rates are refreshed every 2 s. */
export default function Clients({ state, notify, onError }) {
  const [busy, run] = useAction(onError);
  const [list, setList] = useState(state.clients);
  useEffect(() => { setList(state.clients); }, [state.clients]);
  useEffect(() => { const t = setInterval(async () => { try { setList(await api('GET', '/api/clients')); } catch { /* offline */ } }, 2000); return () => clearInterval(t); }, []);
  const kick = id => run(async () => { await api('POST', `/api/clients/${id}/kick`, {}); notify('Disconnected ' + id); });

  return (
    <div className="stack">
      <PageHead title="Clients" question={`${list.length} connected over ${state.meta.app.protocol || 'the protocol'}.`} />
      <div className="card table-wrap">
        <table className="dense">
          <thead><tr><th>Id</th><th>Remote</th><th>Protocol</th><th>Details</th><th className="r">Requests</th><th className="r">Req/s</th><th>Last request</th><th>Connected</th><th>Last error</th><th /></tr></thead>
          <tbody>
            {list.map(c => (
              <tr key={c.id}>
                <td className="mono">{c.id}</td><td className="mono">{c.remote}</td><td>{c.protocol}</td>
                <td className="mono" style={{ maxWidth: 320, whiteSpace: 'normal' }}>{Object.entries(c.info || {}).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join('  ')}</td>
                <td className="r num">{c.requests}</td><td className="r num">{c.ratePerS?.toFixed(1)}</td>
                <td className="faint">{c.lastRequestAt ? fmtAgo(c.lastRequestAt) + ' ago' : '—'}</td>
                <td className="faint">{fmtAgo(c.connectedAt)}</td>
                <td className="faint">{c.lastError ? c.lastError.message : '—'}</td>
                <td className="actions"><button className="btn text small" disabled={busy} onClick={() => kick(c.id)}>Disconnect</button></td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={10} className="empty">No clients connected.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
