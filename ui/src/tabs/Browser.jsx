import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import InputAdornment from '@mui/material/InputAdornment';
import { api } from '../lib/live.js';
import { buildTree, sortedChildren, walk } from '../lib/browse.js';
import { DenseTable } from '../kit/tables/DenseTable';
import { Btn, Card, CardGrid, EmptyState, Errors, Icon, KpiTile, Modal, MONO, PageHead, Pill, Sparkline, TextIn, TreeView, fmtTime, fmtValue, useTick } from '../components.jsx';

/*
 * Tag Browser: the device's address space as a client browsing this protocol would see it (an OPC UA
 * folder tree, an MQTT topic tree, Logix structures…), with live values. Pick a folder for a live table of
 * what is under it, or a tag for its value, trend, address and generator.
 */
const QUALITY_TONE = { good: 'ok', uncertain: 'warning', bad: 'error' };

export default function Browser({ state, historyRef, notify, go }) {
  useTick(1000);
  const root = useMemo(() => buildTree(state.tags), [state.tags.map(t => t.id).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useMemo(() => new Map(state.tags.map(t => [t.id, t])), [state.tags]);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const [expanded, setExpanded] = useState(() => sortedChildren(root).filter(n => !n.tag).slice(0, 3).map(n => n.id));
  const [writing, setWriting] = useState(null);

  /* index every node by id; search keeps matching tags and their folders */
  const { index, parentsOf } = useMemo(() => {
    const idx = new Map(), par = new Map();
    walk(root, (n, parents) => { idx.set(n.id, n); par.set(n.id, parents); });
    return { index: idx, parentsOf: par };
  }, [root]);
  const match = useMemo(() => {
    if (!q.trim()) { return null; }
    const s = q.trim().toLowerCase();
    const keep = new Set();
    for (const [id, n] of index) {
      if (n.tag && (n.tag.id + ' ' + n.tag.name + ' ' + n.name).toLowerCase().includes(s)) { keep.add(id); for (const p of parentsOf.get(id) || []) { keep.add(p); } }
    }
    return keep;
  }, [q, index, parentsOf]);

  const live = id => byId.get(id);
  const toNodes = node => sortedChildren(node).filter(c => !match || match.has(c.id)).map(c => {
    if (c.tag) {
      const t = live(c.tag.id) || c.tag;
      return { id: c.id, label: c.name, icon: 'tag', secondary: <Box component="span" sx={{ ...MONO, fontSize: 12, color: t.quality === 'good' ? 'text.primary' : 'var(--mes-status-warning-fg, #b26a00)' }}>{fmtValue(t.value, t)}{t.unit ? ' ' + t.unit : ''}</Box> };
    }
    return { id: c.id, label: c.name, icon: 'folder', secondary: <Box component="span" sx={{ fontSize: 11, color: 'text.secondary' }}>{c.count}</Box>, children: toNodes(c) };
  });
  const nodes = toNodes(root);
  const exp = match ? [...match].filter(id => !index.get(id)?.tag) : expanded;

  const sel = selected ? index.get(selected) : null;
  const selTag = sel?.tag ? (live(sel.tag.id) || sel.tag) : null;
  const folder = sel && !sel.tag ? sel : root;
  const folderTags = useMemo(() => { const out = []; const rec = n => { for (const c of sortedChildren(n)) { if (c.tag) { out.push(c.tag.id); } else { rec(c); } } }; rec(folder); return out; }, [folder]);
  const pathOf = id => [...(parentsOf.get(id) || []).map(p => index.get(p)?.name), index.get(id)?.name].filter(Boolean);

  return (
    <Box>
      <PageHead title="Tag Browser" question={`${state.tags.length} tags in ${state.meta.app.protocol || 'the device'}'s address space. Values update live.`} />
      <CardGrid min={360} sx={{ gridTemplateColumns: { xs: '1fr', md: 'minmax(320px, 420px) minmax(0, 1fr)' } }}>
        <Card title="Address space" hint={state.device.name} pad={false}>
          <Box sx={{ p: 1.5, pb: 1 }}>
            <TextIn placeholder="Search tags" value={q} onChange={e => setQ(e.target.value)}
              InputProps={{ startAdornment: <InputAdornment position="start"><Icon name="search" size={16} /></InputAdornment> }} />
          </Box>
          {nodes.length
            ? <TreeView aria-label="Tags" nodes={nodes} expanded={exp} onExpandedChange={ids => { if (!match) { setExpanded(ids); } }} selected={selected} onSelect={id => setSelected(id)} height="calc(100vh - 290px)" />
            : <EmptyState compact variant="search" title="No tags match" />}
        </Card>

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          {selTag ? (
            <>
              <Card title={selTag.name} hint={pathOf(sel.id).join(' / ')}
                right={<>
                  <Btn small kind="primary" onClick={() => setWriting(selTag)}>Write</Btn>
                  <Btn small onClick={() => go?.('tags')}>Open in Tags</Btn>
                </>}>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(240px, 320px) minmax(0, 1fr)' }, gap: 2, alignItems: 'start' }}>
                  <KpiTile label="Value" value={fmtValue(selTag.value, selTag)} unit={selTag.unit} status={QUALITY_TONE[selTag.quality] || 'neutral'}
                    caption={`${selTag.quality} · ${fmtTime(selTag.ts)}`} sparkline={<Sparkline values={historyRef.current.get(selTag.id)} width={200} height={40} />} />
                  <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', gap: '6px 16px', m: 0, fontSize: 13 }}>
                    {[
                      ['Tag id', <Box component="span" sx={MONO}>{selTag.id}</Box>],
                      ['Data type', <Box component="span" sx={MONO}>{selTag.dataType}{selTag.arrayLength ? `[${selTag.arrayLength}]` : ''}</Box>],
                      ['Access', <Pill size="sm" tone={selTag.writable ? 'info' : 'neutral'}>{selTag.writable ? 'Read / write' : 'Read only'}</Pill>],
                      ['Quality', <Pill size="sm" tone={QUALITY_TONE[selTag.quality] || 'neutral'}>{selTag.quality}</Pill>],
                      ['Update rate', selTag.updateMs ? selTag.updateMs + ' ms' : selTag.group ? `${selTag.group} · ${selTag.intervalMs} ms` : selTag.intervalMs + ' ms'],
                      ['Generator', selTag.generator?.type || 'manual'],
                      ['Range', selTag.range ? `${selTag.range.min ?? '…'} to ${selTag.range.max ?? '…'}` : '—'],
                      ['Description', selTag.description || '—']
                    ].map(([k, v]) => (
                      <React.Fragment key={k}>
                        <Typography component="dt" variant="body2" color="text.secondary">{k}</Typography>
                        <Typography component="dd" variant="body2" sx={{ m: 0, minWidth: 0, overflowWrap: 'anywhere' }}>{v}</Typography>
                      </React.Fragment>
                    ))}
                  </Box>
                </Box>
              </Card>
              <Card title={`Address (${state.meta.app.protocol})`} hint="What a client uses to reach this tag">
                <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', gap: '6px 16px', m: 0, fontSize: 13 }}>
                  {Object.entries(selTag.address || {}).map(([k, v]) => {
                    const f = (state.meta.addressFields || []).find(x => x.key === k);
                    return (
                      <React.Fragment key={k}>
                        <Typography component="dt" variant="body2" color="text.secondary">{f?.label || k}</Typography>
                        <Typography component="dd" variant="body2" sx={{ m: 0, ...MONO, overflowWrap: 'anywhere' }}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</Typography>
                      </React.Fragment>
                    );
                  })}
                  {!Object.keys(selTag.address || {}).length && <Typography variant="body2" color="text.secondary">No protocol address.</Typography>}
                </Box>
              </Card>
            </>
          ) : (
            <Card title={sel ? sel.name : state.device.name} hint={sel ? `${pathOf(sel.id).join(' / ')} · ${folderTags.length} tags` : `All ${folderTags.length} tags`} pad={false}>
              <DenseTable label="Tags in this folder" rows={folderTags.map(id => byId.get(id)).filter(Boolean)} rowKey={t => t.id}
                onRowClick={t => { setSelected('tag:' + t.id); setExpanded(e => [...new Set([...e, ...(parentsOf.get('tag:' + t.id) || [])])]); }}
                rowTone={t => (t.quality === 'bad' ? 'error' : t.quality === 'uncertain' ? 'warning' : null)}
                columns={[
                  { id: 'name', header: 'Tag', value: t => t.name, minWidth: 200 },
                  { id: 'value', header: 'Value', width: 160, numeric: true, value: t => (typeof t.value === 'number' ? t.value : fmtValue(t.value, t)), render: t => <Box component="span" sx={MONO}>{fmtValue(t.value, t)}{t.unit ? ' ' + t.unit : ''}</Box> },
                  { id: 'trend', header: 'Trend', width: 110, sortable: false, value: () => '', render: t => <Sparkline values={historyRef.current.get(t.id)} width={90} height={20} /> },
                  { id: 'type', header: 'Type', width: 90, value: t => t.dataType, mono: true },
                  { id: 'quality', header: 'Quality', width: 100, value: t => t.quality, render: t => <Pill size="sm" tone={QUALITY_TONE[t.quality] || 'neutral'}>{t.quality}</Pill> },
                  { id: 'ts', header: 'Updated', width: 100, value: t => t.ts || 0, render: t => fmtTime(t.ts) },
                  { id: 'rw', header: 'Access', width: 80, value: t => (t.writable ? 'RW' : 'R') }
                ]}
                sx={{ height: 'calc(100vh - 250px)', minHeight: 320 }} />
            </Card>
          )}
        </Box>
      </CardGrid>
      {writing && <WriteDialog tag={byId.get(writing.id) || writing} onClose={() => setWriting(null)} notify={notify} />}
    </Box>
  );
}

function WriteDialog({ tag, onClose, notify }) {
  const [v, setV] = useState(JSON.stringify(tag.value));
  const [err, setErr] = useState(null);
  const submit = async () => {
    try { let val; try { val = JSON.parse(v); } catch { val = v; } await api('POST', `/api/tags/${tag.id}/write`, { value: val }); notify(`Wrote ${tag.id}`); onClose(); } catch (e) { setErr(e); }
  };
  return (
    <Modal title={'Write ' + tag.name} onClose={onClose} foot={<><Btn kind="text" onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={submit}>Write</Btn></>}>
      <Typography variant="body2" color="text.secondary">Writes as the UI (allowed even on read-only tags). Stateful generators continue from the value; stateless ones overwrite it at the next update.</Typography>
      <TextIn autoFocus mono label={`Value (${tag.dataType}${tag.arrayLength ? `[${tag.arrayLength}]` : ''}, JSON for arrays)`} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { submit(); } }} />
      <Errors error={err} />
    </Modal>
  );
}
