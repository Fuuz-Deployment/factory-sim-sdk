import React, { useEffect, useState, useCallback } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import useMediaQuery from '@mui/material/useMediaQuery';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { KitTheme } from './kit/theme/kitTheme';
import { SideNav } from './kit/components/Navigation';
import { ToastProvider, useToast } from './kit/components/Feedback';
import { StatusDot } from './kit/components/Status';
import { Icon } from './kit/components/icons';
import { useLive } from './lib/live.js';
import { Banner, DialogsProvider, fmtDuration, isEnterprise } from './components.jsx';
import { BRAND, FONTS, VARIANT } from './theme/fuuzBrand.js';
import { BrandBadge, stateTone } from './theme/BrandBadge.jsx';
import { gatewayLink } from './lib/gateway.js';
import Device from './tabs/Device.jsx';
import LiveView from './tabs/LiveView.jsx';
import Browser from './tabs/Browser.jsx';
import Tags from './tabs/Tags.jsx';
import Faults from './tabs/Faults.jsx';
import Alarms from './tabs/Alarms.jsx';
import Scenarios from './tabs/Scenarios.jsx';
import Postings from './tabs/Postings.jsx';
import Clients from './tabs/Clients.jsx';
import Log from './tabs/Log.jsx';
import Config from './tabs/Config.jsx';
import Connect from './tabs/Connect.jsx';
import Troubleshooting from './tabs/Troubleshooting.jsx';

/*
 * The simulator in the Fuuz brand frame, the same look as the launch panel (sims/portal): a Midnight top bar with the
 * Fuuz wordmark, the device name, status badges, the gateway heartbeat and a live pulse; the shared-ui SideNav on
 * desktop and a scrolling tab strip on phones; the page on the kit's page surface; a status footer. Everything inside
 * follows the kit, themed by the Fuuz token variant (theme/fuuzBrand.js, light and dark).
 * Connect to Fuuz appears only when the sim was installed with a gateway (meta.fuuz).
 * Enterprise systems (the SAP simulators) drop the device-only pages (device: true) and use enterpriseLabel.
 */
const PAGES = [
  { id: 'connect', label: 'Connect to Fuuz', icon: 'link', C: Connect, fuuz: true, section: 'fuuz' },
  { id: 'view', label: 'Live View', enterpriseLabel: 'System View', icon: 'eye', C: LiveView, section: 'simulate' },
  { id: 'device', label: 'Device & Rates', enterpriseLabel: 'System & Users', enterpriseIcon: 'building', icon: 'machine', C: Device, section: 'simulate' },
  { id: 'browse', label: 'Tag Browser', icon: 'folder', C: Browser, section: 'simulate', device: true },
  { id: 'tags', label: 'Tags', icon: 'tag', C: Tags, section: 'simulate', device: true },
  { id: 'faults', label: 'Faults', enterpriseLabel: 'Outages', icon: 'wrench', C: Faults, section: 'simulate' },
  { id: 'alarms', label: 'Alarms', icon: 'bell', C: Alarms, section: 'simulate', device: true },
  { id: 'scenarios', label: 'Scenarios', icon: 'play', C: Scenarios, section: 'simulate', device: true },
  { id: 'posting', label: 'Production Posting', icon: 'box', C: Postings, section: 'simulate', device: true },
  { id: 'clients', label: 'Clients', icon: 'users', C: Clients, section: 'monitor' },
  { id: 'log', label: 'Protocol Log', enterpriseLabel: 'Request Log', icon: 'list', C: Log, section: 'monitor' },
  { id: 'config', label: 'Config', icon: 'settings', C: Config, section: 'admin' },
  { id: 'help', label: 'Troubleshooting', icon: 'help', C: Troubleshooting, section: 'admin' }
];
const SECTIONS = [['fuuz', 'Fuuz'], ['simulate', 'Simulate'], ['monitor', 'Monitor'], ['admin', 'Administration']];
/* The "all simulators" landing page (sims/portal): SIM_PORTAL_URL on the sim if set; otherwise the portal on this host,
   which is :8099 when browsing locally and port 80 on the tailnet (http://fuuz-sims/). */
function portalUrl(meta, loc = window.location) {
  if (meta?.portalUrl) { return meta.portalUrl; }
  const local = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(loc.hostname);
  return `${loc.protocol}//${loc.hostname}${local ? ':8099' : ''}/`;
}

function stored(key, fallback) { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } }
function store(key, v) { try { localStorage.setItem(key, v); } catch { /* blocked */ } }

export default function App() {
  const [mode, setMode] = useState(() => (stored('plant-sims.theme', 'dark') === 'light' ? 'light' : 'dark'));
  const outer = React.useMemo(() => createTheme({ palette: { mode } }), [mode]);
  useEffect(() => { document.documentElement.setAttribute('data-theme', mode); document.documentElement.style.colorScheme = mode; }, [mode]);
  const flip = () => { const t = mode === 'dark' ? 'light' : 'dark'; store('plant-sims.theme', t); setMode(t); };
  return (
    <ThemeProvider theme={outer}>
      <KitTheme mode={mode} variant={VARIANT} density="compact">
        <CssBaseline />
        <ToastProvider position="bottom-right">
          <DialogsProvider><Shell mode={mode} flip={flip} /></DialogsProvider>
        </ToastProvider>
      </KitTheme>
    </ThemeProvider>
  );
}

/* the top bar is Midnight in both themes (the brand ground), so its parts use the brand tokens directly */
const BAR = { bg: BRAND.midnight, border: BRAND.border, text: BRAND.text, muted: BRAND.muted };
const barBtn = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0.75, color: BAR.text, textDecoration: 'none', fontSize: 12, fontWeight: 500,
  px: 1, minWidth: 34, height: 32, borderRadius: '6px', flex: 'none', border: `1px solid ${BRAND.borderStrong}`, bgcolor: BRAND.raised,
  '&:hover': { borderColor: BAR.muted, bgcolor: BRAND.node }, '&:focus-visible': { outline: `1.5px solid ${BRAND.spring}`, outlineOffset: 2 }
};

function LivePulse({ on, label }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: BRAND.text2, fontSize: 12, whiteSpace: 'nowrap' }}>
      <Box component="span" sx={{
        width: 8, height: 8, borderRadius: '50%', flex: 'none', bgcolor: on ? BRAND.ok : BRAND.faint,
        animation: on ? 'fz-live 2s infinite' : 'none',
        '@keyframes fz-live': { '0%': { boxShadow: '0 0 0 0 rgba(59,185,109,.5)' }, '70%': { boxShadow: '0 0 0 7px rgba(59,185,109,0)' }, '100%': { boxShadow: '0 0 0 0 rgba(59,185,109,0)' } },
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
      }} />
      {label}
    </Box>
  );
}

/* the device's state as launch-panel badges: state, run, power, link, faults, time factor */
function DeviceBadges({ d, ent, deviceFaults }) {
  if (!d) { return null; }
  return (
    <>
      <BrandBadge tone={stateTone(d.state, d)}>{d.state}{d.stateHeld ? ' (held)' : ''}</BrandBadge>
      {!ent && <BrandBadge tone={d.running ? 'ok' : 'err'}>{d.running ? 'Run' : 'Stop'}</BrandBadge>}
      {!d.link?.powered && <BrandBadge tone="err">Power off</BrandBadge>}
      {d.link?.powered && !d.link?.up && <BrandBadge tone="err">Link down</BrandBadge>}
      {deviceFaults.length > 0 && <BrandBadge tone="warn">{deviceFaults.length} {ent ? 'outage' : 'fault'}{deviceFaults.length > 1 ? 's' : ''}</BrandBadge>}
      {!ent && d.timeFactor !== 1 && <BrandBadge tone="info">×{d.timeFactor}</BrandBadge>}
    </>
  );
}

/* phones: the pages as a scrolling tab strip under the bar (the launch panel's tabs), instead of a drawer */
function TabStrip({ pages, active, onSelect, badge }) {
  const ref = React.useRef(null);
  useEffect(() => { ref.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [active]);
  return (
    <Box component="nav" aria-label="Simulator pages" ref={ref} sx={{ display: 'flex', gap: '2px', px: 1, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
      {pages.map(p => {
        const on = p.id === active, n = badge(p.id);
        return (
          <Box key={p.id} component="button" type="button" onClick={() => onSelect(p.id)} aria-current={on ? 'page' : undefined}
            sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flex: 'none', px: 1.25, pt: 1, pb: 1.25, border: 0, bgcolor: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 500,
              color: on ? BAR.text : BAR.muted, borderBottom: `2px solid ${on ? BRAND.violet : 'transparent'}`, whiteSpace: 'nowrap',
              '&:focus-visible': { outline: `1.5px solid ${BRAND.spring}`, outlineOffset: -2 } }}>
            <Icon name={p.icon} size={15} />{p.label}
            {n && <Box component="span" sx={{ fontSize: 11, px: 0.75, borderRadius: 999, bgcolor: BRAND.violetPanel, color: BRAND.warn }}>{n}</Box>}
          </Box>
        );
      })}
    </Box>
  );
}

function Shell({ mode, flip }) {
  const live = useLive();
  const { state } = live;
  const toast = useToast();
  const fuuz = !!state.meta?.fuuz;
  const ent = isEnterprise(state.meta);
  const pages = PAGES.filter(p => (!p.fuuz || fuuz) && !(ent && p.device)).map(p => (ent ? { ...p, label: p.enterpriseLabel || p.label, icon: p.enterpriseIcon || p.icon } : p));
  const known = id => PAGES.some(p => p.id === id);
  const [tab, setTab] = useState(() => (known(location.hash.slice(1)) ? location.hash.slice(1) : 'view'));
  const narrow = useMediaQuery('(max-width: 900px)');
  const phone = useMediaQuery('(max-width: 600px)');
  const [collapsed, setCollapsed] = useState(() => stored('plant-sims.menu', 'open') === 'collapsed');
  const mainRef = React.useRef(null);

  useEffect(() => { if (location.hash.slice(1) !== tab) { location.hash = tab; } }, [tab]);
  useEffect(() => {
    const on = () => { const h = location.hash.slice(1); if (known(h)) { setTab(h); } };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const page = pages.find(p => p.id === tab) || pages.find(p => p.id === 'view');
  useEffect(() => { if (state.device) { document.title = `${page.label} · ${state.device.name} · ${state.meta?.app?.title || 'Simulator'}`; } }, [state.device?.name, state.meta, page.label]);
  /* a new page starts at its top */
  useEffect(() => { mainRef.current?.scrollTo?.(0, 0); }, [page.id]);

  const notify = useCallback((msg, kind = 'ok') => {
    const text = typeof msg === 'string' ? msg : (msg?.message || String(msg));
    if (kind === 'error') { toast.error(text); } else { toast.success(text); }
  }, [toast]);
  const onError = useCallback(e => notify(e, 'error'), [notify]);
  const setMenu = c => { store('plant-sims.menu', c ? 'collapsed' : 'open'); setCollapsed(c); };
  const go = id => setTab(id);

  const d = state.device;
  const app = state.meta?.app;
  const unacked = state.alarms.active.filter(a => !a.acked).length;
  const deviceFaults = state.faults.active.filter(f => f.target === 'device');
  const badge = id => { const n = id === 'alarms' ? unacked : id === 'faults' ? state.faults.active.length : 0; return n > 0 ? n : undefined; };
  const gw = gatewayLink(state.clients, state.meta);
  const endpoint = state.meta?.endpoints?.[0];
  const Page = page.C;
  const appTitle = (app?.title || 'Equipment simulator').replace(/ simulator$/i, '');

  const sections = SECTIONS.map(([id, title]) => ({ id, title, items: pages.filter(p => p.section === id).map(p => ({ id: p.id, label: p.label, icon: p.icon, badge: badge(p.id) })) })).filter(s => s.items.length);
  const nav = !narrow && (
    <SideNav sections={sections} activeId={page.id} onSelect={go} collapsed={collapsed} onCollapsedChange={setMenu} width={232} aria-label="Simulator"
      header={(
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minWidth: 0 }}>
          <Box sx={{ width: 28, height: 28, borderRadius: '8px', display: 'grid', placeItems: 'center', flex: 'none', bgcolor: 'var(--mes-secondary)', color: 'var(--mes-primary-text)' }}><Icon name={ent ? 'building' : 'machine'} size={16} /></Box>
          {!collapsed && (
            <Box sx={{ minWidth: 0 }}>
              <Typography component="div" sx={{ fontSize: 10.5, fontWeight: 500, letterSpacing: '.1em', textTransform: 'uppercase', color: 'text.secondary', lineHeight: 1.5 }} noWrap>{app?.protocol || (ent ? 'System' : 'Device')}</Typography>
              <Typography sx={{ fontFamily: FONTS.display, fontSize: 13, fontWeight: 700, lineHeight: 1.2 }} noWrap title={d?.description}>{d?.name || '…'}</Typography>
            </Box>
          )}
        </Box>
      )} />
  );

  const gwChip = (
    <Tooltip title={gw.detail}>
      <Box component="button" type="button" onClick={() => go('clients')} sx={{ ...barBtn, fontFamily: 'inherit', cursor: 'pointer', borderRadius: 999, px: 1.25, color: BRAND.text2 }} aria-label={(gw.publisher ? 'Broker: ' : 'Fuuz gateway: ') + gw.label}>
        <StatusDot status={gw.tone} pulse={gw.tone === 'ok'} size={8} />{gw.short}
      </Box>
    </Tooltip>
  );

  return (
    <Box sx={{ height: '100dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: 'var(--mes-bg-page)' }}>

      {/* top bar: the launch panel's, Midnight with the Fuuz wordmark */}
      <Box component="header" sx={{ flex: 'none', bgcolor: BAR.bg, color: BAR.text, borderBottom: `1px solid ${BAR.border}`, zIndex: 3, fontFamily: FONTS.body }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: phone ? 1.25 : 2, px: phone ? 1.5 : 2.5, py: phone ? 1 : 1.25, minWidth: 0 }}>
          {!narrow && (
            <IconButton size="small" onClick={() => setMenu(!collapsed)} aria-label="Toggle menu" sx={{ color: BAR.muted, borderRadius: '6px', p: 0.5, ml: -0.75, '&:hover': { color: BAR.text, bgcolor: BRAND.node } }}><Icon name="menu" size={18} /></IconButton>
          )}
          <Box component="a" href={portalUrl(state.meta)} aria-label="Fuuz: all simulators" sx={{ display: 'flex', alignItems: 'center', flex: 'none' }}>
            {phone
              ? <Box component="img" src="fuuz.svg" alt="Fuuz" sx={{ height: 22, display: 'block' }} />
              : <Box component="img" src="fuuz-logo.svg" alt="Fuuz" sx={{ height: 18, display: 'block' }} />}
          </Box>
          <Box sx={{ width: '1px', height: 26, bgcolor: BRAND.borderStrong, flex: 'none' }} />
          <Box sx={{ minWidth: 0, flex: '0 1 auto' }}>
            <Typography component="h1" noWrap sx={{ m: 0, fontFamily: FONTS.display, fontWeight: 700, fontSize: phone ? 15 : 17, lineHeight: 1.15, letterSpacing: '-0.02em', color: BAR.text }}>
              {d?.name || appTitle}
            </Typography>
            <Typography noWrap sx={{ fontSize: phone ? 11 : 12, color: BAR.muted, lineHeight: 1.4 }}>
              {appTitle}{app?.protocol ? ` · ${app.protocol}` : ''}{app?.version && !phone ? ` · v${app.version}` : ''}
            </Typography>
          </Box>
          {!narrow && d && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', minWidth: 0 }}><DeviceBadges d={d} ent={ent} deviceFaults={deviceFaults} /></Box>}
          <Box sx={{ flex: 1 }} />
          {!phone && <LivePulse on={state.connected} label={state.connected ? 'Live' : 'Reconnecting…'} />}
          {!narrow && gwChip}
          <Tooltip title="Open the launch panel with every running simulator">
            <Box component="a" href={portalUrl(state.meta)} aria-label="All simulators" sx={barBtn}>
              <Icon name="home" size={15} />{!narrow && 'All simulators'}
            </Box>
          </Tooltip>
          <Tooltip title={mode === 'dark' ? 'Light theme' : 'Dark theme'}>
            <Box component="button" type="button" onClick={flip} aria-label="Toggle theme" sx={{ ...barBtn, fontFamily: 'inherit', px: 0, cursor: 'pointer' }}><Icon name={mode === 'dark' ? 'sun' : 'moon'} size={15} /></Box>
          </Tooltip>
        </Box>
        {narrow && d && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: phone ? 1.5 : 2.5, pb: 1, overflowX: 'auto', scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
            {phone && <LivePulse on={state.connected} label="" />}
            <DeviceBadges d={d} ent={ent} deviceFaults={deviceFaults} />
            <Box sx={{ flex: 1 }} />
            {gwChip}
          </Box>
        )}
        {narrow && <TabStrip pages={pages} active={page.id} onSelect={go} badge={badge} />}
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {nav && <Box sx={{ minHeight: 0, display: 'flex', flex: 'none' }}>{nav}</Box>}
        <Box component="main" ref={mainRef} sx={{ flex: 1, minWidth: 0, overflow: 'auto', scrollbarGutter: 'stable', px: phone ? 1.25 : narrow ? 2 : 3, pb: 3, pt: 1, bgcolor: 'var(--mes-bg-page)' }}>
          <Box sx={{ maxWidth: 1680, mx: 'auto' }}>
            {!state.meta
              ? <Box sx={{ pt: 2 }}><Banner kind={state.connected ? 'info' : 'warn'}>{state.connected ? 'Loading…' : 'Connecting to the simulator…'}</Banner></Box>
              : <Page {...live} notify={notify} onError={onError} go={go} />}
          </Box>
        </Box>
      </Box>

      {/* status footer */}
      <Box component="footer" sx={{ flex: 'none', height: 28, display: 'flex', alignItems: 'center', gap: 2, px: 1.5, bgcolor: 'var(--mes-bg-table-header)', color: 'text.secondary', fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', borderTop: '1px solid var(--mes-divider)', zIndex: 2, '& b': { color: 'text.primary', fontWeight: 500 } }}>
        <span>{d ? <>Uptime <b>{fmtDuration(d.uptimeS)}</b>{ent || phone ? '' : <> · simulated <b>{fmtDuration(d.simTimeS)}</b></>}</> : '—'}</span>
        <Box sx={{ flex: 1 }} />
        {!phone && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }} title={gw.detail}><StatusDot status={gw.tone} size={8} />{gw.publisher ? 'Broker' : 'Fuuz gateway'}: {gw.label}</Box>}
        {state.meta?.host && !narrow && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Icon name="building" size={13} />{state.meta.host.hostname} <Box component="span" sx={{ fontFamily: FONTS.mono, fontSize: 11 }}>{state.meta.host.addresses?.[0]?.address}</Box></Box>}
        {endpoint && !narrow && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Icon name="link" size={13} />{endpoint.label} <Box component="span" sx={{ fontFamily: FONTS.mono, fontSize: 11 }}>{endpoint.url}</Box></Box>}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}><Icon name="users" size={13} /><b>{state.clients.length}</b> client{state.clients.length === 1 ? '' : 's'}</Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }} title={state.connected ? 'Live connection to the simulator' : 'Reconnecting'}>
          <StatusDot status={state.connected ? 'ok' : 'error'} size={8} />{state.connected ? 'Live' : 'Offline'}
        </Box>
      </Box>
    </Box>
  );
}
