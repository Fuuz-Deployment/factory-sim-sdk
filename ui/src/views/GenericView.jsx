/*
 * GenericView.jsx — the fallback device view for a simulator without its own drawing: a controller
 * with power / run / fault / network LEDs and its network port, a tower light, and live readouts of
 * the first numeric tags.
 */
import React from 'react';
import { ViewStyles, LedRow, StackLight, Rj45, Display, Screw, Vents, Readout, fix } from './parts.jsx';
import { led } from './signals.js';

export default function GenericView({ s, state }) {
  const app = state.meta?.app || {};
  const numeric = state.tags.filter(t => typeof t.value === 'number').slice(0, 12);
  const err = s.fault === 'major' ? 'on' : s.fault === 'minor' ? 'blink' : 'off';
  return (
    <svg viewBox="0 0 1000 440" width="100%" role="img" aria-label={`${s.device.name || 'Device'}, live`} style={{ display: 'block' }}>
      <ViewStyles />
      <defs>
        <linearGradient id="gv-plate" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#c9ccd0" /><stop offset="1" stopColor="#aeb2b7" /></linearGradient>
        <linearGradient id="gv-body" x1="0" x2="1"><stop offset="0" stopColor="#3a3d41" /><stop offset="1" stopColor="#232527" /></linearGradient>
      </defs>
      <rect x={16} y={14} width={420} height={300} rx={6} fill="url(#gv-plate)" stroke="#8d9196" />
      {[22, 428].map(x => <Screw key={x} x={x} y={22} />)}
      {[22, 428].map(x => <Screw key={'b' + x} x={x} y={306} />)}
      <rect x={50} y={50} width={250} height={230} rx={6} fill="url(#gv-body)" stroke="#111" strokeWidth={1.5} />
      <Display x={64} y={64} w={222} h={22} text={s.powered ? `${s.device.name || ''} ${s.state}`.trim() : ''} chars={18} fontSize={11} color="#7dff9a" bg="#06140a" />
      <LedRow x={74} y={108} r={3.4} gap={16} items={[
        { label: 'POWER', color: 'green', mode: led(s.powered) },
        { label: 'RUN', color: 'green', mode: led(s.powered && s.running) },
        { label: 'FAULT', color: 'red', mode: err },
        { label: 'ALARM', color: 'amber', mode: s.alarm === 'new' ? 'blink' : led(s.alarm === 'acked') },
        { label: 'NET', color: 'green', mode: !s.powered ? 'off' : s.linkUp ? 'on' : 'blink' },
        { label: 'COMM', color: 'yellow', mode: s.linkUp && (s.comm.rate > 0 || s.comm.publisher) ? 'flicker' : 'off' }
      ]} fontSize={7.5} />
      <rect x={170} y={104} width={116} height={46} rx={2} fill="#e6e6e3" />
      <text x={228} y={120} fontSize={9} fill="#222" textAnchor="middle" fontWeight={700} fontFamily="Roboto, sans-serif">{s.device.identity?.model || s.device.identity?.productName || app.protocol || 'Controller'}</text>
      <text x={228} y={132} fontSize={6.5} fill="#555" textAnchor="middle" fontFamily="Roboto, sans-serif">{app.title || ''}</text>
      <text x={228} y={143} fontSize={6.5} fill="#555" textAnchor="middle" fontFamily="Roboto, sans-serif">{app.protocol || ''}</text>
      <Rj45 x={180} y={172} w={22} h={18} link={s.linkUp} act={s.linkUp && (s.comm.rate > 0 || s.comm.publisher)} label="ETH" />
      <text x={214} y={184} fontSize={7} fill="#bbb" fontFamily="Roboto, sans-serif">{s.comm.publisher ? 'publishing to broker' : `${s.comm.clients} client${s.comm.clients === 1 ? '' : 's'} · ${fix(s.comm.rate, 1)}/s`}</text>
      <Vents x={64} y={220} w={222} n={8} gap={6} />
      {!s.powered && <rect x={50} y={50} width={250} height={230} rx={6} fill="#000" opacity={0.3} />}
      <StackLight x={350} y={40} stack={s.stack} w={30} seg={30} />
      {numeric.map((t, i) => (
        <Readout key={t.id} x={470 + (i % 3) * 172} y={20 + Math.floor(i / 3) * 40} label={t.name || t.id} value={fix(t.value, Number.isInteger(t.value) ? 0 : (t.decimals ?? 2))} unit={t.unit} w={164} />
      ))}
      <text x={470} y={200} fontSize={9} fill="var(--mes-text-secondary, #888)" fontFamily="Roboto, sans-serif">A generic controller drawing; this simulator has no device-specific view yet.</text>
    </svg>
  );
}
