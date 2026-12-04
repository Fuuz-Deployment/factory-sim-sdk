import React, { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import { api } from '../lib/live.js';
import { Btn, Card, EmptyState, MONO, PageHead, Pill, Segmented, TextIn, fmtTime, isEnterprise } from '../components.jsx';

const DIR_TONE = { in: 'info', out: 'ok', error: 'error', info: 'neutral' };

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
    <Box>
      <PageHead title={isEnterprise(state.meta) ? 'Request log' : 'Protocol log'} question={isEnterprise(state.meta) ? 'What clients asked the system and what it answered. The last 1,000 entries.' : 'What clients sent and what the device answered. The last 1,000 entries.'}
        actions={<>
          <TextIn placeholder="Filter…" value={q} onChange={e => setQ(e.target.value)} width={200} />
          <Segmented label="Direction" value={dir} onChange={setDir} options={[{ value: 'all', label: 'All' }, { value: 'in', label: 'In' }, { value: 'out', label: 'Out' }, { value: 'error', label: 'Errors' }, { value: 'info', label: 'Info' }]} />
          <Btn onClick={() => { setFrozen(paused ? null : all); setPaused(!paused); }}>{paused ? 'Resume' : 'Pause'}</Btn>
          <Btn onClick={toggle}>{on ? 'Stop logging' : 'Start logging'}</Btn>
          <Btn onClick={clear}>Clear</Btn>
        </>} />
      <Card title="Trace" hint={`${rows.length} entr${rows.length === 1 ? 'y' : 'ies'}${paused ? ' · paused' : ''}${on ? '' : ' · logging off'}`} pad={false}>
        <Box ref={box} sx={{ ...MONO, fontSize: 12, maxHeight: 'calc(100vh - 260px)', minHeight: 240, overflow: 'auto' }}>
          {rows.map(e => (
            <Box key={e.seq} sx={{ display: 'grid', gridTemplateColumns: '84px 64px 56px minmax(0, 1fr)', columnGap: 1, alignItems: 'baseline', px: 1.5, py: 0.5, borderBottom: '1px solid var(--mes-divider)', bgcolor: e.dir === 'error' ? 'var(--mes-status-error-soft, transparent)' : 'transparent' }}>
              <Box component="span" sx={{ color: 'text.secondary' }}>{fmtTime(e.at)}</Box>
              <Box component="span"><Pill size="sm" tone={DIR_TONE[e.dir] || 'neutral'}>{e.dir}</Pill></Box>
              <Box component="span" sx={{ color: 'text.secondary' }}>{e.client || ''}</Box>
              <Box component="span" sx={{ minWidth: 0, overflowWrap: 'anywhere', color: e.dir === 'error' ? 'var(--mes-status-error-fg, inherit)' : 'text.primary' }}>{e.summary}</Box>
              {e.detail && <Box component="span" sx={{ gridColumn: 4, color: 'text.secondary', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{e.detail}</Box>}
            </Box>
          ))}
          {!rows.length && <EmptyState compact variant={q || dir !== 'all' ? 'search' : 'data'} title={on ? 'Nothing logged yet' : 'Logging is off'} />}
        </Box>
      </Card>
    </Box>
  );
}
