import React, { useEffect, useState } from 'react';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import { api } from '../lib/live.js';
import { gatewayLink } from '../lib/gateway.js';
import { Banner, Btn, Card, CopyButton, MONO, PageHead, Pill, ProgressBar, StatusDot, SurfaceCard, TextIn } from '../components.jsx';

/*
 * Connect to Fuuz: the step-by-step guide shown after an install (meta.fuuz comes from the install
 * compose; every simulator shares one gateway, sims-gateway). Checks it can make are live (simulator, gateway, the
 * gateway reading the sim); the steps done in Fuuz are ticked by the user and remembered in this browser.
 */
const KEY = 'plant-sims.connect';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* blocked */ } };

function Copy({ text }) {
  return (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, verticalAlign: 'middle' }}>
      <Box component="code" sx={{ ...MONO, px: 0.75, py: 0.125, borderRadius: 1, bgcolor: 'var(--mes-bg-hover)' }}>{text}</Box>
      <CopyButton value={text} label={'Copy ' + text} size="small" iconSize={14} />
    </Box>
  );
}

const STATUS = { done: ['ok', 'Done'], waiting: ['warning', 'Waiting'], bad: ['error', 'Not running'] };

function Step({ n, title, status, children, onToggle, manual }) {
  const done = status === 'done';
  const st = STATUS[status];
  return (
    <SurfaceCard sx={{ borderLeft: '4px solid', borderLeftColor: done ? 'var(--mes-status-ok-fg)' : status === 'bad' ? 'var(--mes-status-error-fg)' : 'var(--mes-divider)' }}>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
        <Box aria-hidden sx={{ flex: 'none', width: 28, height: 28, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 600, fontSize: 13,
          bgcolor: done ? 'var(--mes-status-ok-bg)' : 'var(--mes-bg-hover)', color: done ? 'var(--mes-status-ok-ink)' : 'text.secondary' }}>{done ? '✓' : n}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5, flexWrap: 'wrap' }}>
            <Typography variant="subtitle1" component="h3">{title}</Typography>
            {st && <Pill size="sm" tone={st[0]} dot>{st[1]}</Pill>}
            <Box sx={{ flex: 1 }} />
            {manual && <FormControlLabel control={<Checkbox size="small" checked={done} onChange={e => onToggle(e.target.checked)} />} label="I did this" componentsProps={{ typography: { fontSize: 12, color: 'text.secondary' } }} />}
          </Box>
          <Typography component="div" variant="body2" color="text.secondary" sx={{ lineHeight: 1.6, '& ol': { m: 0, mt: 0.5, pl: 2.5 } }}>{children}</Typography>
        </Box>
      </Box>
    </SurfaceCard>
  );
}

export default function Connect({ state }) {
  const f = state.meta.fuuz;
  const [ticks, setTicks] = useState(() => load()[f.gatewayName] || {});
  const [fuuzUrl, setFuuzUrl] = useState(() => load().fuuzUrl || '');
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let alive = true;
    /* keep the last answer through one failed poll, so a single slow request does not flip the steps */
    let misses = 0;
    const poll = async () => { try { const s = await api('GET', '/api/fuuz/status'); misses = 0; if (alive) { setStatus(s); } } catch { if (alive && ++misses > 1) { setStatus(null); } } };
    poll();
    const t = setInterval(poll, 3000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const tick = (k, v) => { const next = { ...ticks, [k]: v }; setTicks(next); const all = load(); all[f.gatewayName] = next; save(all); };
  const setUrl = v => { setFuuzUrl(v); const all = load(); all.fuuzUrl = v; save(all); };
  const base = (() => { const s = fuuzUrl.trim().replace(/\/+$/, ''); if (!s) { return ''; } return /^https?:\/\//i.test(s) ? s : 'https://' + s; })();

  const gw = status?.gateway;
  const link = gatewayLink(state.clients, state.meta);
  const readingNow = state.clients.length > 0;
  /* Once the gateway has read this simulator, the gateway, pairing, package and "see it live" steps stay done: the
     gateway reconnects between polls, so the client list comes and goes, and the page must not flicker with it. */
  useEffect(() => {
    if (readingNow && !ticks.live) { tick('live', true); }
  }, [readingNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const reading = readingNow || !!ticks.live;
  const steps = {
    sim: state.connected ? 'done' : 'bad',
    gateway: reading ? 'done' : !gw ? 'waiting' : gw.up ? 'done' : 'bad',
    pair: reading ? 'done' : ticks.pair ? 'done' : undefined,
    pkg: reading || ticks.pkg ? 'done' : undefined,
    role: ticks.role ? 'done' : undefined,
    live: reading ? 'done' : 'waiting'
  };
  const doneCount = Object.values(steps).filter(s => s === 'done').length;
  const total = Object.keys(steps).length;
  const allDone = doneCount === total;
  const devices = f.devices || [];
  const ext = { target: '_blank', rel: 'noreferrer' };

  return (
    <Box>
      <PageHead title="Connect to Fuuz" question={`Your simulator is installed. These steps connect it to your Fuuz environment through the shared simulators gateway, ${f.gatewayName}: pair it once and every simulator uses it. ${doneCount} of ${total} done.`} />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <ProgressBar value={(100 * doneCount) / total} label={`${doneCount} of ${total} steps done`} tone={allDone ? 'ok' : 'info'} />

        <Card title="Your Fuuz environment" hint="Used only to build the links below; stays in this browser.">
          <TextIn width={480} label="Fuuz address" placeholder="e.g. acme.fuuz.app" value={fuuzUrl} onChange={e => setUrl(e.target.value)} />
        </Card>

        <Step n={1} title="Simulator running" status={steps.sim}>
          {state.device?.name} is running on this computer. This page is its control panel: you can come back to it at any time.
        </Step>

        <Step n={2} title="Gateway running" status={steps.gateway}>
          The Fuuz device gateway runs in Docker next to the simulators, shared by all of them.
          {gw && !gw.up && <> It is not answering yet ({gw.error}). It takes up to a minute after install; if it stays like this, run the installer again.</>}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }} title={link.detail}>
            <StatusDot status={link.tone} pulse={link.tone === 'ok' && !allDone} size={10} />
            <span>Heartbeat seen by the simulator: <b>{link.label}</b>{link.gateways?.length ? <> ({link.detail})</> : null}</span>
          </Box>
        </Step>

        <Step n={3} title="Pair the gateway with Fuuz" status={steps.pair} manual onToggle={v => tick('pair', v)}>
          <Box sx={{ mb: 1 }}>Already paired it for another simulator? Tick this step and go on.</Box>
          <ol>
            <li>Open the gateway: {f.gatewayUrl ? <Link href={f.gatewayUrl} {...ext}>{f.gatewayUrl}</Link> : 'the gateway UI'}</li>
            <li>Leave <b>Use API Key</b> off. Enter your Fuuz email and password, and your Fuuz domain{base ? <> <Copy text={base.replace(/^https?:\/\//, '')} /></> : ' (the address you open Fuuz at, e.g. acme.fuuz.app)'}, then click <b>Continue</b>. Your password goes to Fuuz only, never to this simulator.</li>
            <li>On the next screen pick your <b>Tenant</b> from the list (type to filter it) and keep the suggested <b>New Gateway User Email</b>. Click <b>Create/Log in user</b>: Fuuz creates that user for the gateway and signs the gateway in with it.</li>
            <li>The gateway opens on its <b>Devices</b> page, empty for now. Its <b>Setup</b> page shows your tenant and the ID <Copy text={f.gatewayName} />. There is no name to type: the gateway always pairs under that ID, the one the package's devices look for.</li>
          </ol>
          <Box sx={{ mt: 1 }}>Use a tenant of your own. A tenant that already has a gateway with the ID {f.gatewayName} (a classmate's, or one you paired on another computer) is taken over by the new pairing: both gateways then claim the same devices.</Box>
        </Step>

        <Step n={4} title="Install the Fuuz package" status={steps.pkg} manual onToggle={v => tick('pkg', v)}>
          <ol>
            <li>{f.packageUrl
              ? <>Download <Link href={f.packageUrl} {...ext}>{f.packageName || 'the package'}{f.packageVersion ? ` ${f.packageVersion}` : ''}</Link>.</>
              : <>Get <b>{f.packageName || 'the package'}</b>{f.packageVersion ? ` ${f.packageVersion}` : ''} from the Fuuz Marketplace.</>}</li>
            <li>In Fuuz, open <b>Packages</b> (search the menu for it) and install the file.</li>
            <li>It creates {devices.length ? <>the device{devices.length > 1 ? 's' : ''} {devices.map((d, i) => <span key={d.id}>{i ? ', ' : ''}<Box component="span" sx={MONO}>{d.id}</Box>{d.address ? <span> ({d.address})</span> : null}</span>)}</> : 'the devices'}, their subscriptions and the dashboard, all bound to {f.gatewayName}.</li>
          </ol>
        </Step>

        <Step n={5} title={`Give yourself the ${f.role} role`} status={steps.role} manual onToggle={v => tick('role', v)}>
          Fuuz does not add you to the new role or switch you to it during an install, so:
          <ol>
            <li>Open the <b>Roles</b> page (search the menu for it).</li>
            <li>Open the role <Copy text={f.role} /> and add yourself to it.</li>
            <li>Refresh the browser.</li>
            <li>Choose <b>{f.role}</b> from the role menu. Its menu has the dashboard{f.dashboardRoute ? '' : 's'} and the simulator screens.</li>
          </ol>
        </Step>

        <Step n={6} title="See it live" status={steps.live}>
          {readingNow
            ? <>The gateway is reading this simulator ({state.clients.length} connection{state.clients.length > 1 ? 's' : ''}, see Clients).</>
            : reading ? <>Done: the gateway has read this simulator. It reconnects on its own schedule, so Clients can be empty between reads.</>
            : <>Waiting for the gateway to connect to the simulator. That happens once it is paired and the package is installed.</>}
          {f.dashboardRoute && <Box sx={{ mt: 1 }}>
            {base
              ? <Btn kind="primary" href={base + f.dashboardRoute} {...ext}>Open the dashboard in Fuuz</Btn>
              : <span>Enter your Fuuz environment above for a link to the dashboard ({f.dashboardRoute}).</span>}
          </Box>}
        </Step>

        {allDone && <Banner kind="ok">All set. Change values, inject faults or run scenarios from the other pages and watch them arrive in Fuuz.</Banner>}
      </Box>
    </Box>
  );
}
