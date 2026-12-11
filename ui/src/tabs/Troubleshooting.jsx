import React, { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { api } from '../lib/live.js';
import { Card, CardGrid, MONO, PageHead, Pill, TextIn } from '../components.jsx';

/*
 * Troubleshooting: live checks for this simulator, then what goes wrong in practice and how to fix it,
 * from installs and test runs, then limits worth knowing.
 * Every simulator shows it; the gateway checks appear only when it was installed with a gateway (meta.fuuz).
 */

const C = ({ children }) => <Box component="code" sx={{ ...MONO, px: 0.5, borderRadius: 0.5, bgcolor: 'var(--mes-bg-hover)' }}>{children}</Box>;

/* symptom → cause → fix, grouped by where the problem shows */
const TOPICS = [
  {
    area: 'Install and Docker',
    items: [
      { s: 'The installer says ports are already in use', c: 'Another simulator, a gateway or another program listens on one of the ports.', f: <>Stop whatever uses it (the installer names the ports), or stop the other simulator in the launch panel (<C>http://localhost:7990</C>), then run the installer again.</> },
      { s: <>Windows: Docker reports <C>ports are not available … access permissions</C> although nothing uses the port</>, c: 'Windows reserves blocks of ports for Hyper-V and WSL, and the blocks move on each restart. A port inside one cannot be used even when nothing listens on it.', f: <>List the blocks with <C>netsh int ipv4 show excludedportrange protocol=tcp</C> and use a port outside them; ports below 49152 are the safest.</> },
      { s: 'Nothing opens after the computer restarts', c: 'Docker is not running, so neither is anything installed in it.', f: <>Windows and macOS: start Docker Desktop (or OrbStack, Colima…). To make it automatic: Docker Desktop → Settings → General → <i>Start Docker Desktop when you sign in</i>. Linux: <C>sudo systemctl enable --now docker</C>.</> },
      { s: <>Linux: <C>permission denied</C> on <C>/var/run/docker.sock</C> when you run <C>docker</C></>, c: 'The installer added you to the docker group, which takes effect only in a new session. Until then it runs Docker through sudo.', f: <>Log out and back in (or run <C>newgrp docker</C>), or keep using <C>sudo docker</C>.</> },
      { s: <>macOS: <C>docker: command not found</C> right after Docker Desktop was installed</>, c: <>Docker Desktop puts its command in <C>~/.docker/bin</C> and adds it to the PATH only for new Terminal windows.</>, f: 'Open a new Terminal window. The installer finds Docker there by itself, so running it again works either way.' },
      { s: <>Linux on ARM (a Raspberry Pi, an ARM server): the gateway stops with <C>exec format error</C></>, c: 'The Fuuz gateway image is built only for Intel/AMD (amd64). Docker Desktop on a Mac emulates it by itself; Docker Engine on ARM Linux does not.', f: <>Install the amd64 emulator once with <C>docker run --privileged --rm tonistiigi/binfmt --install amd64</C>, then run the installer again. It runs slower emulated, as on a Mac.</> },
      { s: 'Docker will not install or start ("virtualization")', c: 'Hardware virtualization is off in the BIOS, or the computer is a VM without nested virtualization.', f: 'Turn virtualization on in the BIOS/UEFI (Windows PCs and Linux machines that run Docker Desktop), or enable nested virtualization on the VM. A laptop that cannot run Docker cannot run the simulators; use a shared simulator host instead.' }
    ]
  },
  {
    area: 'Gateway',
    items: [
      { s: 'The gateway will not connect to Fuuz after signing in', c: 'Gateway images are built per Fuuz channel. A QA gateway connects to QA environments, a build gateway to build environments.', f: 'Use the gateway image for the channel of the environment you sign in to (QA or build). Ask us if you are not sure which you have.' },
      { s: 'Right after pairing the gateway has no drivers', c: 'Drivers are not in the image. The gateway downloads each one when the first device that needs it arrives from Fuuz.', f: 'That is expected. Install the Fuuz package (step 4 on Connect to Fuuz); the drivers install with its devices within a minute or two.' },
      { s: 'Should I turn on automatic updates in the gateway?', c: 'In Docker, an update inside the container is lost when the container is recreated, and can leave it half-updated.', f: 'Keep automatic updates off. Run the installer again to update; it pulls the latest gateway for your channel and keeps the pairing.' },
      { s: 'The gateway is paired, the devices exist, but no data arrives', c: 'The device address does not match where the gateway runs.', f: <>Use the address for your setup: the gateway our installer added → the simulator's container name and its own port; another gateway in Docker on this PC → <C>host.docker.internal</C> and the published port; a gateway installed as a Windows service on this PC → <C>127.0.0.1</C> and the published port; a gateway on another PC → this PC's network address and the published port (after turning on remote access, see below).</> },
      { s: 'A gateway on another PC cannot reach this simulator', c: 'The simulators answer only this computer until remote access is turned on. After that: a firewall on this computer, or the two computers are on different networks.', f: <>Run the installer with <C>-RemoteAccess</C> (Windows) or <C>--remote-access</C> (macOS, Linux). Then test from the gateway's computer: <C>Test-NetConnection &lt;this PC&gt; -Port &lt;port&gt;</C> in PowerShell, or <C>nc -vz &lt;this computer&gt; &lt;port&gt;</C> on macOS and Linux. If it fails, allow the port in this computer's firewall: Windows Defender Firewall, or on macOS System Settings → Network → Firewall (allow Docker). On Linux, Docker opens published ports itself, ahead of ufw or firewalld. Windows with Docker Engine inside WSL (not Docker Desktop) reaches other computers only with WSL mirrored networking or a <C>netsh interface portproxy</C> rule.</> }
    ]
  },
  {
    area: 'Fuuz',
    items: [
      { s: 'After installing the base package, the simulator screens are nowhere to be found', c: 'Fuuz does not add you to the new role or move you to it during an install.', f: 'Open the Roles page, add yourself to the Plant Simulators role, refresh the browser, then choose Plant Simulators from the role menu.' },
      { s: 'Installing a package fails on its device subscriptions', c: 'The tenant already has subscriptions of the same type from another package.', f: 'Ask us for the workaround: the subscriptions can be created by hand after the rest of the package installs.' }
    ]
  },
  {
    area: 'Data and store-and-forward',
    items: [
      { s: 'A Modbus value in Fuuz does not update every second', c: 'The Modbus driver publishes a register block only when its words change, whatever Continuous values says.', f: 'Expected. Change the value in the simulator (Tags or Scenarios) to see it arrive.' },
      { s: 'Store-and-forward subscriptions flood the gateway or the CPU sits high', c: 'With store-and-forward on, the gateway publishes on a timer; an update frequency of 0 makes that timer spin.', f: 'Set the update frequency to 1 second or more. Our store-and-forward subscriptions use continuous values at 1 s.' },
      { s: 'When the internet link drops, values stop arriving in Fuuz', c: 'The gateway cannot reach Fuuz. It keeps reading the simulator and queues the values of store-and-forward subscriptions until the link returns.', f: 'Once the link is back, the queued values arrive. Values from subscriptions without store-and-forward are not kept for the gap.' },
      { s: 'An OPC UA simulator stops accepting new subscriptions', c: 'The gateway opens one OPC UA session for every subscription.', f: 'Keep to the subscriptions the package creates; the simulators accept up to 2,000 sessions.' }
    ]
  },
  {
    area: 'Performance',
    items: [
      { s: 'The computer is slow with several simulators running', c: "The gateway's CPU grows with the number of values it reads and how often, not with the number of simulators. On a Mac the gateway is emulated, which costs more.", f: 'Run up to 6 simulators at once (4 on a Mac), and stop the ones you do not need in the launch panel. A stopped simulator uses no CPU or memory.' },
      { s: 'Simulators stop or restart when many run at once, though the computer has memory left', c: 'On Windows and macOS, Docker runs in a virtual machine with its own memory limit (on Windows, WSL 2 takes half the memory by default). Docker Engine on Linux has none (Docker Desktop for Linux does: Settings → Resources).', f: <>macOS: Docker Desktop → Settings → Resources → Memory. Windows: set <C>memory=</C> under <C>[wsl2]</C> in <C>%UserProfile%\.wslconfig</C>, then <C>wsl --shutdown</C> and start Docker Desktop again.</> }
    ]
  }
];

const CONCERNS = [
  ['The gateway runs slower on a Mac', 'The Fuuz gateway is built for Intel/AMD computers, so on Apple silicon it runs emulated (as on ARM Linux). Run up to 4 simulators at once there, and keep Docker Desktop → Settings → General → Use Rosetta for x86_64/amd64 emulation on.'],
  ['Keep the gateway name you were given', "The package's devices look for the gateway by the name on the Connect page; a gateway paired under another name gets no devices."],
  ['A port can be unusable even when nothing uses it', 'Windows reserves blocks of ports that change on each restart. If the installer or Docker reports a port problem with nothing running on it, see Install and Docker above.']
];

function Check({ label, tone, detail }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.5, py: 0.75, borderBottom: '1px solid var(--mes-divider)', '&:last-child': { borderBottom: 0 } }}>
      <Box sx={{ flex: 'none', minWidth: 88 }}><Pill size="sm" tone={tone} dot>{tone === 'ok' ? 'OK' : tone === 'error' ? 'Problem' : 'Waiting'}</Pill></Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{label}</Typography>
        <Typography variant="body2" color="text.secondary">{detail}</Typography>
      </Box>
    </Box>
  );
}

function Item({ s, c, f }) {
  return (
    <Box sx={{ py: 1.25, borderBottom: '1px solid var(--mes-divider)', '&:last-child': { borderBottom: 0 } }}>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>{s}</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.5, fontSize: 13, lineHeight: 1.55 }}>
        <Typography variant="caption" color="text.secondary" sx={{ pt: 0.25 }}>Why</Typography>
        <Typography variant="body2" color="text.secondary">{c}</Typography>
        <Typography variant="caption" color="text.secondary" sx={{ pt: 0.25 }}>Fix</Typography>
        <Typography variant="body2">{f}</Typography>
      </Box>
    </Box>
  );
}

/* plain text of a topic, for the filter */
const text = n => (n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(text).join(' ') : n.props ? text(n.props.children) : '');

export default function Troubleshooting({ state }) {
  const f = state.meta?.fuuz;
  const [status, setStatus] = useState(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!f) { return undefined; }
    let alive = true;
    const poll = async () => { try { const s = await api('GET', '/api/fuuz/status'); if (alive) { setStatus(s); } } catch { if (alive) { setStatus(null); } } };
    poll();
    const t = setInterval(poll, 5000);
    return () => { alive = false; clearInterval(t); };
  }, [!!f]);

  const gw = status?.gateway;
  const endpoint = state.meta?.endpoints?.[0];
  const clients = state.clients || [];
  const checks = [
    { label: 'Simulator', tone: state.connected ? 'ok' : 'error', detail: state.connected ? `${state.device?.name || 'The simulator'} is running and this page is connected to it.` : 'This page cannot reach the simulator. Check that it is running in the launch panel (http://localhost:7990) or Docker Desktop.' },
    endpoint && { label: 'Protocol endpoint', tone: state.connected ? 'ok' : 'warning', detail: <>{endpoint.label}: <C>{endpoint.url}</C> from this PC.</> },
    f && { label: 'Gateway', tone: !gw ? 'warning' : gw.up ? 'ok' : 'error', detail: !gw ? 'Checking…' : gw.up ? `${f.gatewayName} answers.` : `${f.gatewayName} does not answer${gw.error ? ` (${gw.error})` : ''}. It takes up to a minute after install; if it stays like this, run the installer again.` },
    { label: 'Clients reading this simulator', tone: clients.length ? 'ok' : 'warning', detail: clients.length ? `${clients.length} connection${clients.length > 1 ? 's' : ''} (see Clients).` : 'No gateway or client is reading this simulator yet. That starts once the gateway is paired and its devices exist.' }
  ].filter(Boolean);

  const needle = q.trim().toLowerCase();
  const topics = useMemo(() => TOPICS.map(t => ({ ...t, items: t.items.filter(i => !needle || [i.s, i.c, i.f].map(text).join(' ').toLowerCase().includes(needle)) })).filter(t => t.items.length), [needle]);

  return (
    <Box>
      <PageHead title="Troubleshooting" question="Live checks for this simulator, the problems we have seen and how to fix them, and the concerns we know about." />
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Card title="Live checks" hint="Refreshed every few seconds.">
          {checks.map(c => <Check key={c.label} {...c} />)}
        </Card>

        <Box><TextIn width={420} label="Filter" placeholder="e.g. port, role, Mac, store-and-forward" value={q} onChange={e => setQ(e.target.value)} /></Box>
        {topics.length === 0 && <Typography variant="body2" color="text.secondary">Nothing matches “{q}”.</Typography>}
        <CardGrid min={460}>
          {topics.map(t => (
            <Card key={t.area} title={t.area}>
              {t.items.map((i, n) => <Item key={n} {...i} />)}
            </Card>
          ))}
        </CardGrid>

        <Card title="Good to know" hint="Limits we know about today.">
          {CONCERNS.map(([title, d]) => (
            <Box key={title} sx={{ py: 1, borderBottom: '1px solid var(--mes-divider)', '&:last-child': { borderBottom: 0 } }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{title}</Typography>
              <Typography variant="body2" color="text.secondary">{d}</Typography>
            </Box>
          ))}
        </Card>
      </Box>
    </Box>
  );
}
