import React, { useEffect, useState, useCallback } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import useMediaQuery from '@mui/material/useMediaQuery';
import Box from '@mui/material/Box';
import Badge from '@mui/material/Badge';
import IconButton from '@mui/material/IconButton';
import Drawer from '@mui/material/Drawer';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { KitTheme } from './kit/theme/kitTheme';
import { SideNav } from './kit/components/Navigation';
import { ToastProvider, useToast } from './kit/components/Feedback';
import { StatusDot } from './kit/components/Status';
import { Avatar } from './kit/components/Status';
import { Icon } from './kit/components/icons';
import { useLive } from './lib/live.js';
import { Banner, StatePill, fmtDuration } from './components.jsx';
import { FuuzLogo } from './icons.jsx';
import { gatewayLink } from './lib/gateway.js';
import Device from './tabs/Device.jsx';
import LiveView from './tabs/LiveView.jsx';
import Browser from './tabs/Browser.jsx';
import Tags from './tabs/Tags.jsx';
import Faults from './tabs/Faults.jsx';
import Alarms from './tabs/Alarms.jsx';
import Scenarios from './tabs/Scenarios.jsx';
import Clients from './tabs/Clients.jsx';
import Log from './tabs/Log.jsx';
import Config from './tabs/Config.jsx';
import Connect from './tabs/Connect.jsx';
import Troubleshooting from './tabs/Troubleshooting.jsx';

/*
 * The simulator in the Fuuz frame: amber app bar (Fuuz mark, page title, device status, gateway heartbeat),
 * the darker breadcrumb strip with the menu toggle, the shared-ui SideNav as the only navigation, the page on
 * the kit's page surface, and the Fuuz status footer. Everything inside follows the kit (KitTheme: --mes-*
 * tokens, light and dark). Connect to Fuuz appears only when the sim was installed with a gateway (meta.fuuz).
 */
const PAGES = [
  { id: 'connect', label: 'Connect to Fuuz', icon: 'link', C: Connect, fuuz: true, section: 'fuuz' },
  { id: 'view', label: 'Live View', icon: 'eye', C: LiveView, section: 'simulate' },
  { id: 'device', label: 'Device & Rates', icon: 'machine', C: Device, section: 'simulate' },
  { id: 'browse', label: 'Tag Browser', icon: 'folder', C: Browser, section: 'simulate' },
  { id: 'tags', label: 'Tags', icon: 'tag', C: Tags, section: 'simulate' },
  { id: 'faults', label: 'Faults', icon: 'wrench', C: Faults, section: 'simulate' },
  { id: 'alarms', label: 'Alarms', icon: 'bell', C: Alarms, section: 'simulate' },
  { id: 'scenarios', label: 'Scenarios', icon: 'play', C: Scenarios, section: 'simulate' },
  { id: 'clients', label: 'Clients', icon: 'users', C: Clients, section: 'monitor' },
  { id: 'log', label: 'Protocol Log', icon: 'list', C: Log, section: 'monitor' },
  { id: 'config', label: 'Config', icon: 'settings', C: Config, section: 'admin' },
  { id: 'help', label: 'Troubleshooting', icon: 'help', C: Troubleshooting, section: 'admin' }
];
const SECTIONS = [['fuuz', 'Fuuz'], ['simulate', 'Simulate'], ['monitor', 'Monitor'], ['admin', 'Administration']];
const AMBER = '#ffa000', AMBER_DARK = '#b27000', INK = 'rgba(0,0,0,0.87)';

function stored(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } }
function store(key, v) { try { localStorage.setItem(key, v); } catch { /* blocked */ } }

export default function App() {
  const [mode, setMode] = useState(() => (stored('plant-sims.theme', 'dark') === 'light' ? 'light' : 'dark'));
  const outer = React.useMemo(() => createTheme({ palette: { mode } }), [mode]);
  useEffect(() => { document.documentElement.setAttribute('data-theme', mode); document.documentElement.style.colorScheme = mode; }, [mode]);
  const flip = () => { const t = mode === 'dark' ? 'light' : 'dark'; store('plant-sims.theme', t); setMode(t); };
  return (
    <ThemeProvider theme={outer}>
      <KitTheme mode={mode} density="compact">
        <CssBaseline />
        <ToastProvider position="bottom-right">
          <Shell mode={mode} flip={flip} />
        </ToastProvider>
      </KitTheme>
    </ThemeProvider>
  );
}

function Shell({ mode, flip }) {
  const live = useLive();
  const { state } = live;
  const toast = useToast();
  const fuuz = !!state.meta?.fuuz;
  const pages = PAGES.filter(p => !p.fuuz || fuuz);
  const known = id => PAGES.some(p => p.id === id);
  const [tab, setTab] = useState(() => (known(location.hash.slice(1)) ? location.hash.slice(1) : 'view'));
  const narrow = useMediaQuery('(max-width: 900px)');
  const [collapsed, setCollapsed] = useState(() => stored('plant-sims.menu', 'open') === 'collapsed');
  const [drawer, setDrawer] = useState(false);

  useEffect(() => { if (location.hash.slice(1) !== tab) { location.hash = tab; } }, [tab]);
  useEffect(() => {
    const on = () => { const h = location.hash.slice(1); if (known(h)) { setTab(h); } };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const page = pages.find(p => p.id === tab) || pages.find(p => p.id === 'device');
  useEffect(() => { if (state.device) { document.title = `${page.label} · ${state.device.name} · ${state.meta?.app?.title || 'Simulator'}`; } }, [state.device?.name, state.meta, page.label]);

  const notify = useCallback((msg, kind = 'ok') => {
    const text = typeof msg === 'string' ? msg : (msg?.message || String(msg));
    if (kind === 'error') { toast.error(text); } else { toast.success(text); }
  }, [toast]);
  const onError = useCallback(e => notify(e, 'error'), [notify]);
  const setMenu = c => { store('plant-sims.menu', c ? 'collapsed' : 'open'); setCollapsed(c); };
  const go = id => { setTab(id); setDrawer(false); };

  const d = state.device;
  const app = state.meta?.app;
  const activeAlarms = state.alarms.active.filter(a => a.active).length;
  const unacked = state.alarms.active.filter(a => !a.acked).length;
  const deviceFaults = state.faults.active.filter(f => f.target === 'device');
  const badge = id => { const n = id === 'alarms' ? unacked : id === 'faults' ? state.faults.active.length : 0; return n > 0 ? n : undefined; };
  const gw = gatewayLink(state.clients, state.meta);
  const endpoint = state.meta?.endpoints?.[0];
  const Page = page.C;

  const sections = SECTIONS.map(([id, title]) => ({ id, title, items: pages.filter(p => p.section === id).map(p => ({ id: p.id, label: p.label, icon: p.icon, badge: badge(p.id) })) })).filter(s => s.items.length);
  const nav = (
    <SideNav sections={sections} activeId={page.id} onSelect={go} collapsed={narrow ? false : collapsed} onCollapsedChange={setMenu} width={240} aria-label="Simulator"
      header={(
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
          <Icon name="machine" size={20} />
          {(narrow || !collapsed) && (
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="overline" component="div" color="text.secondary" sx={{ lineHeight: 1.4 }}>{app?.protocol || 'Device'}</Typography>
              <Typography sx={{ fontSize: 13, fontWeight: 600, lineHeight: 1.2 }} noWrap title={d?.description}>{d?.name || '…'}</Typography>
            </Box>
          )}
        </Box>
      )} />
  );

  const barChip = { bgcolor: 'rgba(0,0,0,0.78)', color: '#fff', px: 1, height: 22, borderRadius: '11px', display: 'inline-flex', alignItems: 'center', gap: 0.75, fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap' };

  return (
    <Box sx={{ height: '100vh', display: 'grid', overflow: 'hidden', gridTemplateRows: '48px 28px minmax(0, 1fr) 28px', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'auto minmax(0, 1fr)', gridTemplateAreas: narrow ? '"bar" "crumb" "main" "foot"' : '"bar bar" "crumb crumb" "menu main" "foot foot"' }}>

      {/* app bar: Fuuz amber, as on build.mfgx.fuuz.app */}
      <Box component="header" sx={{ gridArea: 'bar', display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, bgcolor: AMBER, color: INK, minWidth: 0, zIndex: 3 }}>
        <Box sx={{ color: '#201D2E', display: 'grid', flex: 'none' }}><FuuzLogo height={32} /></Box>
        <Typography component="h1" noWrap sx={{ fontSize: narrow ? 22 : 30, fontWeight: 300, lineHeight: 1, minWidth: 0, color: INK }}>{page.label}</Typography>
        <Box sx={{ flex: 1 }} />
        {d && !narrow && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <StatePill state={d.state} label={d.state + (d.stateHeld ? ' (held)' : '')} />
            <Box sx={{ ...barChip, color: d.running ? '#9be7a0' : '#ffb3b1' }}>{d.running ? 'RUN' : 'STOP'}</Box>
            {!d.link?.powered && <Box sx={{ ...barChip, color: '#ffb3b1' }}>POWER OFF</Box>}
            {d.link?.powered && !d.link?.up && <Box sx={{ ...barChip, color: '#ffb3b1' }}>LINK DOWN</Box>}
            {deviceFaults.length > 0 && <Box sx={{ ...barChip, color: '#ffe0a3' }}>{deviceFaults.length} device fault{deviceFaults.length > 1 ? 's' : ''}</Box>}
            {d.timeFactor !== 1 && <Box sx={barChip}>×{d.timeFactor}</Box>}
            <Tooltip title={gw.detail}>
              <Box component="button" onClick={() => go('clients')} sx={{ ...barChip, border: 0, cursor: 'pointer', font: 'inherit', fontSize: 12 }} aria-label={(gw.publisher ? 'Broker: ' : 'Fuuz gateway: ') + gw.label}>
                <StatusDot status={gw.tone} pulse={gw.tone === 'ok'} size={8} />{gw.short}
              </Box>
            </Tooltip>
          </Box>
        )}
        <Tooltip title={activeAlarms ? `${activeAlarms} active alarm${activeAlarms > 1 ? 's' : ''}` : 'No active alarms'}>
          <IconButton onClick={() => go('alarms')} aria-label="Alarms" sx={{ color: INK }}>
            <Badge color="error" badgeContent={activeAlarms}><Icon name="bell" size={20} /></Badge>
          </IconButton>
        </Tooltip>
        {!narrow && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 'none' }}>
            <Box sx={{ textAlign: 'right' }}>
              <Typography sx={{ fontSize: 13, fontWeight: 500, lineHeight: 1.2, color: INK }}>{app?.title || 'Equipment simulator'}</Typography>
              <Typography sx={{ fontSize: 11, color: 'rgba(0,0,0,0.66)', lineHeight: 1.2 }}>{app?.protocol}{app?.version ? ` · v${app.version}` : ''}</Typography>
            </Box>
            <Avatar name={app?.protocol || 'Simulator'} size={32} />
          </Box>
        )}
      </Box>

      {/* breadcrumb strip */}
      <Box sx={{ gridArea: 'crumb', display: 'flex', alignItems: 'center', gap: 0.5, pl: 0.5, pr: 0.75, bgcolor: AMBER_DARK, color: '#fff', zIndex: 2, whiteSpace: 'nowrap', overflow: 'hidden', boxShadow: '0 2px 1px -1px rgba(0,0,0,.2)' }}>
        <IconButton size="small" onClick={() => (narrow ? setDrawer(v => !v) : setMenu(!collapsed))} aria-label="Toggle menu" sx={{ color: 'inherit', borderRadius: 1, p: 0.25 }}><Icon name="menu" size={18} /></IconButton>
        <Icon name="home" size={14} />
        <Typography sx={{ fontSize: 12, px: 0.5 }}>Simulator</Typography>
        <Typography sx={{ fontSize: 12, opacity: 0.8 }}>/</Typography>
        <Typography sx={{ fontSize: 12, px: 0.5 }}>{SECTIONS.find(s => s[0] === page.section)?.[1]}</Typography>
        <Typography sx={{ fontSize: 12, opacity: 0.8 }}>/</Typography>
        <Typography sx={{ fontSize: 12, px: 0.5 }} aria-current="page">{page.label}</Typography>
        <Box sx={{ flex: 1 }} />
        <Tooltip title={mode === 'dark' ? 'Light theme' : 'Dark theme'}>
          <IconButton size="small" onClick={flip} aria-label="Toggle theme" sx={{ color: 'inherit', borderRadius: 1, p: 0.25 }}><Icon name={mode === 'dark' ? 'sun' : 'moon'} size={16} /></IconButton>
        </Tooltip>
      </Box>

      {narrow
        ? <Drawer open={drawer} onClose={() => setDrawer(false)} PaperProps={{ sx: { top: 76, height: 'calc(100% - 104px)' } }}>{nav}</Drawer>
        : <Box sx={{ gridArea: 'menu', minHeight: 0, display: 'flex' }}>{nav}</Box>}

      <Box component="main" sx={{ gridArea: 'main', overflow: 'auto', px: narrow ? 1.5 : 3, pb: 3, pt: 0.5, bgcolor: 'var(--mes-bg-page)' }}>
        <Box sx={{ maxWidth: 1680, mx: 'auto' }}>
          {!state.meta
            ? <Box sx={{ pt: 2 }}><Banner kind={state.connected ? 'info' : 'warn'}>{state.connected ? 'Loading…' : 'Connecting to the simulator…'}</Banner></Box>
            : <Page {...live} notify={notify} onError={onError} go={go} />}
        </Box>
      </Box>

      {/* status footer */}
      <Box component="footer" sx={{ gridArea: 'foot', display: 'flex', alignItems: 'center', gap: 2, px: 1.5, bgcolor: mode === 'dark' ? '#242424' : '#e0e0e0', color: 'text.primary', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', borderTop: '1px solid var(--mes-divider)', zIndex: 2 }}>
        <span>{d ? <>Uptime: {fmtDuration(d.uptimeS)} · simulated {fmtDuration(d.simTimeS)}</> : '—'}</span>
        <Box sx={{ flex: 1 }} />
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }} title={gw.detail}><StatusDot status={gw.tone} size={8} />{gw.publisher ? 'Broker' : 'Fuuz gateway'}: {gw.label}</Box>
        {state.meta?.host && !narrow && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Icon name="building" size={14} />{state.meta.host.hostname} {state.meta.host.addresses?.[0]?.address}</Box>}
        {endpoint && !narrow && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Icon name="link" size={14} />{endpoint.label} {endpoint.url}</Box>}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Icon name="users" size={14} />{state.clients.length} client{state.clients.length === 1 ? '' : 's'}</Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }} title={state.connected ? 'Live connection to the simulator' : 'Reconnecting'}>
          <StatusDot status={state.connected ? 'ok' : 'error'} size={8} />{state.connected ? 'Live' : 'Offline'}
        </Box>
      </Box>
    </Box>
  );
}
