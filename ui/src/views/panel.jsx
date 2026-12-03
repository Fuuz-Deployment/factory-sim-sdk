/*
 * panel.jsx — an interactive operator station for the device views: an HMI screen with tappable
 * setpoints, illuminated START / STOP / RESET push buttons and a latching E-stop.
 *
 * Every control drives the simulator through the same API a real HMI's writes would reach (useHmi):
 *   START / STOP / RESET  write TRUE to the program's momentary command tag (Cmd_Start, HMI_Start, or a tag
 *                         whose address.role is start / stop / reset); without one, the device state API
 *   RESET                 also acknowledges alarms (Cmd_AlarmAck when the program has it)
 *   E-stop                press raises the catalog ESTOP alarm, a second press (pull out) clears it
 *   setpoint lines        tap to enter a new value, written to that tag
 * Prompts and confirmations use the shared-ui dialogs (hmi.ask / hmi.confirm), never window.prompt.
 */
import React from 'react';
import { api } from '../lib/live.js';
import { usePrompt, useConfirm } from '../components.jsx';
import { Led, fix } from './parts.jsx';
import { led } from './signals.js';

const KIND_TAGS = { start: ['Cmd_Start', 'HMI_Start'], stop: ['Cmd_Stop', 'HMI_Stop'], reset: ['Cmd_Reset', 'HMI_Reset'] };

export function useHmi(state, notify, onError) {
  const tags = state.tags || [];
  const find = kind => tags.find(t => KIND_TAGS[kind].includes(t.id)) || tags.find(t => t.address?.role === kind);
  const go = fn => fn().catch(e => onError?.(e));
  const write = (id, value) => api('POST', `/api/tags/${encodeURIComponent(id)}/write`, { value });
  const hasAlarm = id => (state.alarms.catalog || []).some(a => a.id === id);
  const ask = usePrompt(), confirm = useConfirm();
  return {
    ask, confirm,
    command: kind => go(async () => {
      const t = find(kind);
      if (t) { await write(t.id, true); }
      else if (kind === 'start') { await api('POST', '/api/device/state', { release: true }); }
      else if (kind === 'stop') { await api('POST', '/api/device/state', { state: 'Stopped', hold: true }); }
      if (kind === 'reset') {
        if (tags.some(x => x.id === 'Cmd_AlarmAck')) { await write('Cmd_AlarmAck', true); }
        await api('POST', '/api/alarms/ack-all', {});
      }
      notify?.(`${kind.toUpperCase()} pressed${t ? ` (${t.id})` : ''}`);
    }),
    estop: (pressed, id = 'ESTOP') => go(async () => {
      if (!hasAlarm(id)) { notify?.('This simulator has no E-stop alarm', 'error'); return; }
      await api('POST', `/api/alarms/${encodeURIComponent(id)}/${pressed ? 'clear' : 'raise'}`, {});
      notify?.(pressed ? 'E-stop released: press RESET, then start' : 'E-STOP pressed');
    }),
    /* hold the machine in a state (FeedHold, Paused, Stopped) or release it back to its own cycle */
    hold: st => go(async () => { await api('POST', '/api/device/state', { state: st, hold: true }); notify?.(st.toUpperCase()); }),
    cycleStart: () => go(async () => {
      const d = state.device || {};
      if (d.run !== 'run') { await api('PUT', '/api/device', { run: 'run' }); }
      await api('POST', '/api/device/state', { release: true });
      if (!d.stateHeld || /idle|stop|setup/i.test(d.state || '')) { const run = (d.states || []).find(x => /^run/i.test(x)); if (run) { await api('POST', '/api/device/state', { state: run, hold: false }); } }
      notify?.('CYCLE START');
    }),
    /* RESET: acknowledge, clear the alarms whose cause is gone (all catalog alarms here), release a held state */
    reset: () => go(async () => {
      await api('POST', '/api/alarms/ack-all', {});
      for (const a of (state.alarms.active || []).filter(x => x.active && x.kind !== 'rule')) { await api('POST', `/api/alarms/${encodeURIComponent(a.id)}/clear`, {}).catch(() => {}); }
      if (tags.some(x => x.id === 'Cmd_Reset')) { await write('Cmd_Reset', true); }
      notify?.('RESET');
    }),
    write: (id, value, label) => go(async () => { await write(id, value); notify?.(`${label || id} = ${value}`); }),
    /* POWER OFF injects the device powerOff fault (ports close); POWER ON clears it */
    power: on => go(async () => {
      const f = (state.faults.active || []).filter(x => x.target === 'device' && x.type === 'powerOff');
      if (on) { for (const x of f) { await api('DELETE', `/api/faults/${encodeURIComponent(x.id)}`); } }
      else if (!f.length) { await api('POST', '/api/faults', { target: 'device', type: 'powerOff' }); }
      notify?.(on ? 'POWER ON' : 'POWER OFF');
    }),
    setpoint: tagId => go(async () => {
      const t = tags.find(x => x.id === tagId);
      if (!t) { return; }
      const range = t.range ? ` (${t.range.min ?? ''}–${t.range.max ?? ''}${t.unit ? ' ' + t.unit : ''})` : '';
      const v = await ask({ title: `Set ${t.name || t.id}`, label: `New value${range}`, value: String(t.value ?? ''), submitLabel: 'Write', mono: true });
      if (v === null || v.trim() === '') { return; }
      const n = Number(v);
      if (!Number.isFinite(n)) { notify?.('Not a number: ' + v, 'error'); return; }
      await write(tagId, n);
      notify?.(`${t.id} = ${n}`);
    }),
    can: { start: !!find('start'), stop: !!find('stop'), reset: !!find('reset'), estop: hasAlarm('ESTOP') }
  };
}

/* a clickable SVG group: pointer, keyboard (Enter / Space) and a pressed look */
export function Btn({ onPress, label, children }) {
  const key = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPress(); } };
  return (
    <g role="button" tabIndex={0} aria-label={label} onClick={onPress} onKeyDown={key} className="v-btn" style={{ cursor: 'pointer' }}>
      <title>{label}</title>
      {children}
    </g>
  );
}

/*
 * lines: [{ label, value, unit, tag?, digits? }] — a line with `tag` is a setpoint and can be tapped.
 * title / tone color the HMI header; alarmText is shown at the bottom.
 */
export function OperatorPanel({ s, hmi, x, y, title, lines = [], alarmText, estopActive }) {
  const runningNow = s.running && /run/i.test(s.state);
  const header = runningNow ? '#1f5f2f' : s.fault || s.alarm === 'new' ? '#6b1d1a' : '#5a4a16';
  const lamp = (cx, cy, color, mode, label, kind) => (
    <Btn onPress={() => hmi.command(kind)} label={`${label} push button`}>
      <circle cx={cx} cy={cy + 1.5} r={17} fill="#000" opacity=".3" />
      <circle cx={cx} cy={cy} r={16.5} fill="url(#rl-steel)" stroke="#6d737a" />
      <circle cx={cx} cy={cy} r={13} fill="#1a1a1a" />
      <Led x={cx} y={cy} r={11} color={color} mode={s.powered ? mode : 'off'} title={label} />
      <text x={cx} y={cy + 29} fontSize={8} fill="#2a2a2a" textAnchor="middle" fontWeight={600} fontFamily="Roboto, sans-serif">{label}</text>
    </Btn>
  );
  return (
    <g>
      <defs>
        <radialGradient id="pn-collar" cx=".4" cy=".35" r=".8"><stop offset="0" stopColor="#ffe866" /><stop offset=".7" stopColor="#f5c400" /><stop offset="1" stopColor="#b38f00" /></radialGradient>
        <radialGradient id="pn-mush" cx=".38" cy=".32" r=".8"><stop offset="0" stopColor="#ff8a80" /><stop offset=".35" stopColor="#e53935" /><stop offset="1" stopColor="#8e1414" /></radialGradient>
        <radialGradient id="pn-mush-in" cx=".45" cy=".4" r=".8"><stop offset="0" stopColor="#d84a43" /><stop offset=".5" stopColor="#b71c1c" /><stop offset="1" stopColor="#6f0f0f" /></radialGradient>
      </defs>
      <style>{'.v-btn:focus { outline: none } .v-btn:focus-visible > :nth-child(2) { stroke: #3b9bff; stroke-width: 3 } .v-btn:active { transform: translateY(1.5px) } .v-hmi-line:hover rect { fill: #24323a }'}</style>
      <g filter="url(#rl-shadow)"><rect x={x} y={y} width={250} height={320} rx={8} fill="#d6d9dc" filter="url(#rl-plastic)" /></g>
      <rect x={x + 3} y={y + 3} width={244} height={314} rx={6} fill="none" stroke="#fff" strokeOpacity=".5" />
      <rect x={x + 10} y={y + 10} width={230} height={144} rx={7} fill="#2a2d31" filter="url(#rl-plastic)" />
      <rect x={x + 16} y={y + 16} width={218} height={132} rx={3} fill="#0d1013" stroke="#000" strokeWidth={1.5} />
      {s.powered && (
        <g fontFamily="Roboto, sans-serif">
          <rect x={x + 22} y={y + 22} width={206} height={18} fill={header} />
          <text x={x + 28} y={y + 35} fontSize={10} fill="#fff" fontWeight={600}>{title || s.device.name} · {String(s.state).toUpperCase()}</text>
          {lines.slice(0, 5).map((l, i) => {
            const ly = y + 46 + i * 16;
            const body = (
              <g className={l.tag ? 'v-hmi-line' : undefined}>
                <rect x={x + 24} y={ly} width={202} height={14} rx={2} fill={l.tag ? '#1b252b' : 'transparent'} />
                <text x={x + 28} y={ly + 10} fontSize={9} fill="#cfd8dc">{l.label}</text>
                <text x={x + 222} y={ly + 10} fontSize={9} fill={l.tag ? '#80d8ff' : '#e8eaed'} textAnchor="end" fontFamily='"Roboto Mono", monospace'>
                  {typeof l.value === 'number' ? fix(l.value, l.digits ?? 1) : (l.value ?? '—')}{l.unit ? ' ' + l.unit : ''}{l.tag ? ' ✎' : ''}
                </text>
              </g>
            );
            return l.tag ? <Btn key={l.label} onPress={() => hmi.setpoint(l.tag)} label={`Set ${l.label}`}>{body}</Btn> : <g key={l.label}>{body}</g>;
          })}
          {alarmText
            ? <text x={x + 28} y={y + 140} fontSize={9} fill="#ff8a80" className={s.alarm === 'new' ? 'v-blink' : undefined}>! {String(alarmText).slice(0, 36)}</text>
            : <text x={x + 28} y={y + 140} fontSize={9} fill="#7a8a90">No active alarms · tap a blue value to change it</text>}
        </g>
      )}
      <path d={`M${x + 16} ${y + 16} h120 l-70 132 h-50 z`} fill="#fff" opacity=".05" pointerEvents="none" />
      {lamp(x + 50, y + 188, 'green', led(runningNow), 'START', 'start')}
      {lamp(x + 125, y + 188, 'red', led(!s.running || /stop/i.test(s.state)), 'STOP', 'stop')}
      {lamp(x + 200, y + 188, 'blue', s.fault || s.alarm === 'new' ? 'blink' : 'off', 'RESET', 'reset')}
      <Btn onPress={() => hmi.estop(estopActive)} label={estopActive ? 'E-stop pressed: click to release' : 'Emergency stop: click to press'}>
        <circle cx={x + 125} cy={y + 272} r={37} fill="#000" opacity=".25" />
        <circle cx={x + 125} cy={y + 270} r={36} fill="url(#pn-collar)" stroke="#a8890a" />
        <text x={x + 125} y={y + 241} fontSize={6} fill="#5a4a00" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">EMERGENCY STOP</text>
        <circle cx={x + 125} cy={y + 275} r={estopActive ? 19 : 24} fill="#000" opacity=".35" />
        <circle cx={x + 125} cy={y + 272} r={estopActive ? 19 : 24} fill={estopActive ? 'url(#pn-mush-in)' : 'url(#pn-mush)'} stroke="#6f0f0f" strokeWidth={1.5} />
        <circle cx={x + 118} cy={y + 264} r={estopActive ? 5 : 7} fill="#fff" opacity={0.25} />
        {estopActive && <text x={x + 125} y={y + 318} fontSize={7} fill="#7f1212" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif" className="v-blink">PRESSED · click to release</text>}
      </Btn>
    </g>
  );
}
