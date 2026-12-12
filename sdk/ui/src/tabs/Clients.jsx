import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { api } from '../lib/live.js';
import { byHost, gatewayLink } from '../lib/gateway.js';
import { DenseTable } from '../kit/tables/DenseTable';
import { Btn, Card, CardGrid, EmptyState, KpiTile, MONO, PageHead, Pill, RelativeTime, StatusDot, fmtAgo, useAction, useTick, isEnterprise } from '../components.jsx';

/* split "172.30.0.3:56102" / "[::1]:502" into ip and port; the new core also sends c.ip */
function addr(c) {
  const m = String(c.remote || '').match(/^\[?([0-9a-fA-F:.]+?)\]?(?::(\d+))?$/);
  return { ip: c.ip || (m ? m[1].replace(/^::ffff:/, '') : c.remote || '—'), port: m?.[2] || '—' };
}
const hostName = c => (c.host ? c.host.replace(/\.plant-floor$/, '') : null);

const STATES = [
  ['ok', 'Polling', 'A gateway asked this device for something in the last 5 s.'],
  ['warning', 'Quiet', 'Connected, but no request for 5–30 s (a slow scan or a stalled subscription).'],
  ['error', 'Stale or missing', 'No request for over 30 s, or installed with a gateway that has not connected.'],
  ['offline', 'None', 'No Fuuz gateway connected (a simulator run without Fuuz).']
];

/* Who is connected over the device's protocol, and whether the Fuuz gateway is polling. Rates refresh every 2 s. */
export default function Clients({ state, notify, onError }) {
  const [busy, run] = useAction(onError);
  const list = state.clients;
  useTick(1000);
  const kick = id => run(async () => { await api('POST', `/api/clients/${id}/kick`, {}); notify('Disconnected ' + id); });

  const gw = gatewayLink(list, state.meta);
  const resolved = list.some(c => 'host' in c);

  return (
    <Box>
      <PageHead title="Clients" question={`${list.length} connected over ${state.meta.app.protocol || 'the protocol'}.`} />
      <CardGrid min={360} sx={{ mb: 2 }}>
        <Card title={gw.publisher ? 'Broker link' : 'Fuuz gateway heartbeat'} hint={gw.publisher ? 'This simulator publishes; Fuuz reads at the broker' : "The gateway's polling, seen from the simulator"}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <StatusDot status={gw.tone} pulse={gw.tone === 'ok'} size={14} label={gw.label} />
              <Typography sx={{ fontSize: 20, fontWeight: 500 }}>{gw.label.charAt(0).toUpperCase() + gw.label.slice(1)}</Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">{gw.detail}</Typography>
            {gw.gateways.length > 0 && (
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
                <KpiTile size="sm" label="Requests / s" value={(gw.rate || 0).toFixed(1)} status={gw.tone} />
                <KpiTile size="sm" label="Last request" value={gw.quietS < 1 ? 'now' : Math.round(gw.quietS) + ' s'} unit={gw.quietS < 1 ? '' : 'ago'} status={gw.tone} />
                <KpiTile size="sm" label={byHost(gw.gateways).length === 1 ? 'Sessions' : 'Gateways'} value={byHost(gw.gateways).length === 1 ? gw.gateways.length : byHost(gw.gateways).length} />
              </Box>
            )}
            {byHost(gw.gateways).map(g => (
              <Box key={g.key} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', p: 1, borderRadius: 1, bgcolor: 'var(--mes-bg-hover)', fontSize: 13 }}>
                <Box component="span" sx={{ fontWeight: 600 }}>{hostName(g.first) || addr(g.first).ip}</Box>
                <Box component="span" sx={MONO}>{addr(g.first).ip}</Box>
                <Box component="span" sx={{ color: 'text.secondary' }}>{g.sessions > 1 ? `${g.sessions} sessions · ` : ''}{g.rate.toFixed(1)}/s · connected <RelativeTime date={g.connectedAt} /></Box>
              </Box>
            ))}
            {!resolved && list.length > 0 && (
              <Typography variant="caption" color="text.secondary">This simulator's image predates gateway detection: rebuild it to name clients and recognise the Fuuz gateway.</Typography>
            )}
          </Box>
        </Card>
        <Card title="What the states mean" hint="A reverse heartbeat: the simulator watches the gateway's requests">
          <Box sx={{ display: 'grid', gridTemplateColumns: 'max-content max-content minmax(0, 1fr)', alignItems: 'center', gap: '10px 12px', fontSize: 13 }}>
            {STATES.map(([tone, name, text]) => (
              <React.Fragment key={tone}>
                <StatusDot status={tone} size={10} />
                <Box component="span" sx={{ fontWeight: 600 }}>{name}</Box>
                <Box component="span" sx={{ color: 'text.secondary' }}>{text}</Box>
              </React.Fragment>
            ))}
          </Box>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1.5, mb: 0 }}>
            A client counts as a Fuuz gateway when its network name (reverse DNS on the plant network) contains "gateway" or the installed gateway's name.
          </Typography>
        </Card>
      </CardGrid>

      <Card title="Connected clients" hint={isEnterprise(state.meta) ? 'Every client connection to this system' : 'Every protocol connection to this device'} pad={false}>
        {list.length ? (
          <DenseTable label="Protocol clients" rows={list} rowKey={c => c.id}
            rowTone={c => (c.lastError ? 'warning' : null)}
            columns={[
              { id: 'host', header: 'Host', width: 290, value: c => hostName(c) || '', render: c => (
                <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, minWidth: 0, maxWidth: '100%' }}>
                  <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{hostName(c) || '—'}</Box>
                  {c.gateway && <Box component="span" sx={{ flex: 'none' }}><Pill tone="primary" size="sm">Gateway</Pill></Box>}
                </Box>
              ) },
              { id: 'ip', header: 'IP address', width: 140, mono: true, value: c => addr(c).ip },
              { id: 'port', header: 'Port', width: 80, numeric: true, value: c => addr(c).port },
              { id: 'protocol', header: 'Protocol', width: 120, value: c => c.protocol },
              { id: 'info', header: 'Details', minWidth: 180, mono: true, value: c => Object.entries(c.info || {}).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join('  ') },
              { id: 'connectedAt', header: 'Connected', width: 120, value: c => c.connectedAt || 0, render: c => <RelativeTime date={c.connectedAt} /> },
              { id: 'last', header: 'Last request', width: 120, value: c => c.lastRequestAt || 0, render: c => (c.lastRequestAt ? fmtAgo(c.lastRequestAt) + ' ago' : '—') },
              { id: 'requests', header: 'Requests', width: 100, numeric: true, value: c => c.requests },
              { id: 'rate', header: 'Req/s', width: 80, numeric: true, value: c => +(c.ratePerS || 0).toFixed(1) },
              { id: 'errors', header: 'Errors', width: 80, numeric: true, value: c => c.errors || 0 },
              { id: 'lastError', header: 'Last error', minWidth: 160, value: c => c.lastError?.message || '—' },
              { id: 'kick', header: '', width: 110, sortable: false, value: () => '', render: c => <Btn small kind="text" disabled={busy} onClick={e => { e.stopPropagation?.(); kick(c.id); }}>Disconnect</Btn> }
            ]}
            sx={{ height: Math.min(600, 150 + list.length * 32), minHeight: 220 }} />
        ) : <EmptyState compact title="No clients connected" description={`Nothing is connected over ${state.meta.app.protocol || 'the protocol'} right now.`} />}
      </Card>
    </Box>
  );
}
