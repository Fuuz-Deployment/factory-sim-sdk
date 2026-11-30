import React, { useEffect, useState, useCallback } from 'react';
import { useLive } from './lib/live.js';
import { Badge, Banner } from './components.jsx';
import Device from './tabs/Device.jsx';
import Tags from './tabs/Tags.jsx';
import Faults from './tabs/Faults.jsx';
import Alarms from './tabs/Alarms.jsx';
import Scenarios from './tabs/Scenarios.jsx';
import Clients from './tabs/Clients.jsx';
import Log from './tabs/Log.jsx';
import Config from './tabs/Config.jsx';
import Connect from './tabs/Connect.jsx';

/* Connect to Fuuz leads when the sim was installed with a gateway (meta.fuuz) */
const CONNECT = { id: 'connect', label: 'Connect to Fuuz', C: Connect };
const TABS = [
  { id: 'device', label: 'Device & rates', C: Device },
  { id: 'tags', label: 'Tags', C: Tags },
  { id: 'faults', label: 'Faults', C: Faults },
  { id: 'alarms', label: 'Alarms', C: Alarms },
  { id: 'scenarios', label: 'Scenarios', C: Scenarios },
  { id: 'clients', label: 'Clients', C: Clients },
  { id: 'log', label: 'Log', C: Log },
  { id: 'config', label: 'Config', C: Config }
];

function initialTheme() {
  let t = null;
  try { t = localStorage.getItem('plant-sims.theme'); } catch { /* blocked */ }
  t = t === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  return t;
}

export default function App() {
  const live = useLive();
  const { state } = live;
  const tabs = state.meta?.fuuz ? [CONNECT, ...TABS] : TABS;
  const known = id => id === 'connect' || TABS.some(t => t.id === id);
  const [tab, setTab] = useState(() => (known(location.hash.slice(1)) ? location.hash.slice(1) : 'device'));
  const [theme, setTheme] = useState(initialTheme);
  const [toast, setToast] = useState(null);

  useEffect(() => { if (location.hash.slice(1) !== tab) { location.hash = tab; } }, [tab]);
  useEffect(() => {
    const on = () => { const h = location.hash.slice(1); if (known(h)) { setTab(h); } };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { if (state.device) { document.title = `${state.device.name} · ${state.meta?.app?.title || 'Simulator'}`; } }, [state.device?.name, state.meta]);
  useEffect(() => { if (!toast) { return undefined; } const t = setTimeout(() => setToast(null), toast.kind === 'error' ? 8000 : 3000); return () => clearTimeout(t); }, [toast]);

  const notify = useCallback((msg, kind = 'ok') => setToast({ msg: typeof msg === 'string' ? msg : (msg?.message || String(msg)), kind }), []);
  const onError = useCallback(e => notify(e, 'error'), [notify]);
  const flip = () => { const t = theme === 'dark' ? 'light' : 'dark'; document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('plant-sims.theme', t); } catch { /* blocked */ } setTheme(t); };

  const d = state.device;
  const activeAlarms = state.alarms.active.filter(a => a.active).length;
  const unacked = state.alarms.active.filter(a => !a.acked).length;
  const deviceFaults = state.faults.active.filter(f => f.target === 'device');
  const Tab = (tabs.find(t => t.id === tab) || TABS[0]).C;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">SIM</span><span>{state.meta?.app?.title || 'Equipment simulator'}</span><small>{state.meta?.app?.protocol}</small></div>
        {d && (
          <div className="plant-chip">
            <span className="device-name">{d.name}</span>
            <span className="state-chip" data-state={d.state} title="Device model state">{d.state}{d.stateHeld ? ' (held)' : ''}</span>
            {d.running ? <Badge kind="run">RUN</Badge> : <Badge kind="stop" title="Values are frozen">STOP</Badge>}
            {!d.link?.powered && <Badge kind="bad">POWER OFF</Badge>}
            {d.link?.powered && !d.link?.up && <Badge kind="bad">LINK DOWN</Badge>}
            {deviceFaults.length > 0 && <Badge kind="warn" title={deviceFaults.map(f => f.type).join(', ')}>{deviceFaults.length} device fault{deviceFaults.length > 1 ? 's' : ''}</Badge>}
            {activeAlarms > 0 && <Badge kind="bad">{activeAlarms} alarm{activeAlarms > 1 ? 's' : ''}</Badge>}
            {d.timeFactor !== 1 && <Badge kind="neutral" title="Time acceleration">×{d.timeFactor}</Badge>}
          </div>
        )}
        <div className="grow" />
        <div className="tools">
          <span className="row" title={state.connected ? 'Live connection to the simulator' : 'Reconnecting'}><span className={'dot ' + (state.connected ? 'ok' : 'bad')} /><span className="faint" style={{ fontSize: 12 }}>{state.connected ? 'live' : 'offline'}</span></span>
          <button className="btn text small" onClick={flip} aria-label="Toggle theme">{theme === 'dark' ? 'Light' : 'Dark'}</button>
        </div>
      </header>
      <nav className="nav" role="tablist">
        {tabs.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
            {t.id === 'alarms' && unacked > 0 ? ` (${unacked})` : ''}
            {t.id === 'faults' && state.faults.active.length > 0 ? ` (${state.faults.active.length})` : ''}
            {t.id === 'clients' ? ` (${state.clients.length})` : ''}
          </button>
        ))}
      </nav>
      <main className="content">
        {!state.meta
          ? <Banner kind={state.connected ? 'info' : 'warn'}>{state.connected ? 'Loading…' : 'Connecting to the simulator…'}</Banner>
          : <Tab {...live} notify={notify} onError={onError} />}
      </main>
      {toast && <div className="toast"><Banner kind={toast.kind === 'error' ? 'error' : 'ok'}>{toast.msg}</Banner></div>}
    </div>
  );
}
