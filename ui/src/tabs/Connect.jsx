import React, { useEffect, useState } from 'react';
import { api } from '../lib/live.js';
import { PageHead, Card, Badge, Banner } from '../components.jsx';

/*
 * Connect to Fuuz: the step-by-step guide shown after an install (meta.fuuz comes from the install
 * compose, one simulator with its own gateway). Checks it can make are live (simulator, gateway, the
 * gateway reading the sim); the steps done in Fuuz are ticked by the user and remembered in this browser.
 */
const KEY = 'plant-sims.connect';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* blocked */ } };

function Copy({ text }) {
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* no clipboard */ } };
  return <span className="copy"><code>{text}</code><button className="btn text small" onClick={copy}>{done ? 'Copied' : 'Copy'}</button></span>;
}

function Step({ n, title, status, children, onToggle, manual }) {
  const done = status === 'done';
  return (
    <li className={'step ' + (status || 'todo')}>
      <div className="step-mark" aria-hidden="true">{done ? '✓' : n}</div>
      <div className="step-body">
        <div className="step-title">
          <h3>{title}</h3>
          {status === 'done' && <Badge kind="run">Done</Badge>}
          {status === 'waiting' && <Badge kind="warn">Waiting</Badge>}
          {status === 'bad' && <Badge kind="bad">Not running</Badge>}
          <div className="grow" />
          {manual && <label className="tick"><input type="checkbox" checked={done} onChange={e => onToggle(e.target.checked)} /> I did this</label>}
        </div>
        <div className="step-text">{children}</div>
      </div>
    </li>
  );
}

export default function Connect({ state }) {
  const f = state.meta.fuuz;
  const [ticks, setTicks] = useState(() => load()[f.gatewayName] || {});
  const [fuuzUrl, setFuuzUrl] = useState(() => load().fuuzUrl || '');
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let alive = true;
    const poll = async () => { try { const s = await api('GET', '/api/fuuz/status'); if (alive) { setStatus(s); } } catch { if (alive) { setStatus(null); } } };
    poll();
    const t = setInterval(poll, 3000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const tick = (k, v) => { const next = { ...ticks, [k]: v }; setTicks(next); const all = load(); all[f.gatewayName] = next; save(all); };
  const setUrl = v => { setFuuzUrl(v); const all = load(); all.fuuzUrl = v; save(all); };
  const base = (() => { const s = fuuzUrl.trim().replace(/\/+$/, ''); if (!s) { return ''; } return /^https?:\/\//i.test(s) ? s : 'https://' + s; })();

  const gw = status?.gateway;
  const reading = state.clients.length > 0;
  const steps = {
    sim: state.connected ? 'done' : 'bad',
    gateway: !gw ? 'waiting' : gw.up ? 'done' : 'bad',
    pair: reading ? 'done' : ticks.pair ? 'done' : undefined,
    pkg: reading || ticks.pkg ? 'done' : undefined,
    role: ticks.role ? 'done' : undefined,
    live: reading ? 'done' : 'waiting'
  };
  const doneCount = Object.values(steps).filter(s => s === 'done').length;
  const total = Object.keys(steps).length;
  const devices = f.devices || [];

  return (
    <div className="stack connect">
      <PageHead title="Connect to Fuuz" question={`Your simulator is installed. These steps connect it to your Fuuz environment through its own gateway, ${f.gatewayName}. ${doneCount} of ${total} done.`} />
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={doneCount}><span style={{ width: `${(100 * doneCount) / total}%` }} /></div>

      <Card title="Your Fuuz environment" hint="Used only to build the links below; stays in this browser.">
        <input className="input" style={{ width: '100%', maxWidth: 480 }} placeholder="e.g. acme.fuuz.app" value={fuuzUrl} onChange={e => setUrl(e.target.value)} />
      </Card>

      <ol className="steps">
        <Step n={1} title="Simulator running" status={steps.sim}>
          {state.device?.name} is running on this computer. This page is its control panel: you can come back to it at any time.
        </Step>

        <Step n={2} title="Gateway running" status={steps.gateway}>
          The Fuuz device gateway runs next to the simulator in Docker.
          {gw && !gw.up && <> It is not answering yet ({gw.error}). It takes up to a minute after install; if it stays like this, run the installer again.</>}
        </Step>

        <Step n={3} title="Pair the gateway with Fuuz" status={steps.pair} manual onToggle={v => tick('pair', v)}>
          <ol className="sub">
            <li>Open the gateway: {f.gatewayUrl ? <a href={f.gatewayUrl} target="_blank" rel="noreferrer">{f.gatewayUrl}</a> : 'the gateway UI'}</li>
            <li>Sign in with your Fuuz email and password, and enter your Fuuz domain{base ? <> <Copy text={base.replace(/^https?:\/\//, '')} /></> : ' (the address you open Fuuz at, e.g. acme.fuuz.app)'}. Your password goes to Fuuz only, never to this simulator.</li>
            <li>Name the gateway exactly <Copy text={f.gatewayName} /> The package's devices look for this name.</li>
          </ol>
        </Step>

        <Step n={4} title="Install the Fuuz package" status={steps.pkg} manual onToggle={v => tick('pkg', v)}>
          <ol className="sub">
            <li>{f.packageUrl
              ? <>Download <a href={f.packageUrl} target="_blank" rel="noreferrer">{f.packageName || 'the package'}{f.packageVersion ? ` ${f.packageVersion}` : ''}</a>.</>
              : <>Get <b>{f.packageName || 'the package'}</b>{f.packageVersion ? ` ${f.packageVersion}` : ''} from the Fuuz Marketplace.</>}</li>
            <li>In Fuuz, open <b>Packages</b> (search the menu for it) and install the file.</li>
            <li>It creates {devices.length ? <>the device{devices.length > 1 ? 's' : ''} {devices.map((d, i) => <span key={d.id}>{i ? ', ' : ''}<span className="mono">{d.id}</span>{d.address ? <span className="faint"> ({d.address})</span> : null}</span>)}</> : 'the devices'}, their subscriptions and the dashboard, all bound to {f.gatewayName}.</li>
          </ol>
        </Step>

        <Step n={5} title={`Give yourself the ${f.role} role`} status={steps.role} manual onToggle={v => tick('role', v)}>
          In Fuuz, open <b>Users</b>, select yourself and add the role <Copy text={f.role} /> It grants the dashboard and its flows. Sign out and in again if the dashboard says you lack access.
        </Step>

        <Step n={6} title="See it live" status={steps.live}>
          {reading
            ? <>The gateway is reading this simulator ({state.clients.length} connection{state.clients.length > 1 ? 's' : ''}, see Clients).</>
            : <>Waiting for the gateway to connect to the simulator. That happens once it is paired and the package is installed.</>}
          {f.dashboardRoute && <div style={{ marginTop: 8 }}>
            {base
              ? <a className="btn primary" href={base + f.dashboardRoute} target="_blank" rel="noreferrer">Open the dashboard in Fuuz</a>
              : <span className="faint">Enter your Fuuz environment above for a link to the dashboard ({f.dashboardRoute}).</span>}
          </div>}
        </Step>
      </ol>

      {doneCount === total && <Banner kind="ok">All set. Change values, inject faults or run scenarios from the other tabs and watch them arrive in Fuuz.</Banner>}
    </div>
  );
}
