import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/live.js';
import { PageHead, Segmented, fmtTime } from '../components.jsx';

/* The decoded protocol trace (requests in, replies out, errors). */
export default function Log({ state, clearLog, onError }) {
  const [dir, setDir] = useState('all');
  const [q, setQ] = useState('');
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState(null);
  const [history, setHistory] = useState([]);
  const [on, setOn] = useState(true);
  const box = useRef(null);
  useEffect(() => { api('GET', '/api/log').then(setHistory).catch(() => {}); }, []);

  const seen = new Set(state.log.map(e => e.seq));
  const all = [...history.filter(e => !seen.has(e.seq)), ...state.log];
  const src = paused ? frozen || all : all;
  const rows = src.filter(e => (dir === 'all' || e.dir === dir) && (!q || (e.summary + ' ' + (e.detail || '')).toLowerCase().includes(q.toLowerCase())));
  useEffect(() => { if (!paused && box.current) { box.current.scrollTop = box.current.scrollHeight; } }, [rows.length, paused]);

  const clear = async () => { try { await api('DELETE', '/api/log'); setHistory([]); clearLog(); } catch (e) { onError(e); } };
  const toggle = async () => { try { const r = await api('PUT', '/api/log', { on: !on }); setOn(r.on); } catch (e) { onError(e); } };

  return (
    <div className="stack">
      <PageHead title="Protocol log" question="What clients sent and what the device answered. The last 1,000 entries."
        actions={<>
          <input className="input" placeholder="Filter…" value={q} onChange={e => setQ(e.target.value)} style={{ width: 200 }} />
          <Segmented label="Direction" value={dir} onChange={setDir} options={[{ value: 'all', label: 'All' }, { value: 'in', label: 'In' }, { value: 'out', label: 'Out' }, { value: 'error', label: 'Errors' }, { value: 'info', label: 'Info' }]} />
          <button className="btn" onClick={() => { setFrozen(paused ? null : all); setPaused(!paused); }}>{paused ? 'Resume' : 'Pause'}</button>
          <button className="btn" onClick={toggle}>{on ? 'Stop logging' : 'Start logging'}</button>
          <button className="btn" onClick={clear}>Clear</button>
        </>} />
      <div className="log card" ref={box}>
        {rows.map(e => (
          <div key={e.seq} className={'e ' + e.dir}>
            <span className="faint">{fmtTime(e.at)}</span><span className="d">{e.dir}</span><span className="faint">{e.client || ''}</span><span>{e.summary}</span>
            {e.detail && <span className="detail">{e.detail}</span>}
          </div>
        ))}
        {!rows.length && <div className="empty">{on ? 'Nothing logged yet.' : 'Logging is off.'}</div>}
      </div>
    </div>
  );
}
