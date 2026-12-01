/*
 * parts.jsx — SVG building blocks for the device views. All drawings are original line art in the
 * rough form factor of the hardware; no vendor artwork or photos are used.
 *
 *   <ViewStyles/>          keyframes (blink, flicker, belt, spin, slide) once per SVG; honours reduced motion
 *   <Led mode color/>      'on' | 'off' | 'blink' | 'fast' | 'flicker', with a glow when lit
 *   <LedRow/>              a labelled column or row of LEDs
 *   <StackLight/>          tower light (red / amber / green / blue) with an optional horn pulse
 *   <Rj45 link act/>       an Ethernet jack with its link / activity LEDs
 *   <Display text/>        a dot-matrix style text window (scrolls when longer than its width)
 *   <Screw/> <Vents/>      details
 *   <Belt speed running/>  a conveyor with moving cleats
 */
import React, { useEffect, useState } from 'react';

export const COLORS = { green: '#3ddc67', red: '#ff3b30', amber: '#ffb020', yellow: '#ffd60a', blue: '#3b9bff', white: '#f4f4f4', orange: '#ff8a1f' };
const DIM = { green: '#1d3b25', red: '#3d1a18', amber: '#3d3016', yellow: '#3a3514', blue: '#152a40', white: '#3a3a3a', orange: '#3d2614' };

export function ViewStyles() {
  return (
    <style>{`
      .v-blink { animation: v-blink 1s steps(1, end) infinite; }
      .v-fast { animation: v-blink .4s steps(1, end) infinite; }
      .v-flicker { animation: v-flicker .23s steps(1, end) infinite; }
      .v-belt { animation: v-belt var(--v-dur, 2s) linear infinite; }
      .v-spin { animation: v-spin var(--v-dur, 2s) linear infinite; transform-box: fill-box; transform-origin: center; }
      .v-slide { animation: v-slide var(--v-dur, 1s) linear infinite; }
      .v-paused { animation-play-state: paused; }
      .v-pulse { animation: v-pulse 1s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
      @keyframes v-blink { 0% { opacity: 1 } 50% { opacity: .12 } }
      @keyframes v-flicker { 0% { opacity: 1 } 35% { opacity: .15 } 55% { opacity: 1 } 80% { opacity: .3 } }
      @keyframes v-belt { to { stroke-dashoffset: -40 } }
      @keyframes v-spin { to { transform: rotate(360deg) } }
      @keyframes v-slide { from { transform: translateX(0) } to { transform: translateX(var(--v-step, 40px)) } }
      @keyframes v-pulse { 0%, 100% { opacity: .2; transform: scale(.9) } 50% { opacity: .9; transform: scale(1.15) } }
      @media (prefers-reduced-motion: reduce) { .v-belt, .v-spin, .v-pulse, .v-slide { animation: none } }
    `}</style>
  );
}

export function Led({ x, y, r = 3.2, color = 'green', mode = 'off', title }) {
  const on = mode !== 'off';
  const cls = { blink: 'v-blink', fast: 'v-fast', flicker: 'v-flicker' }[mode];
  return (
    <g>
      {title && <title>{title}</title>}
      <circle cx={x} cy={y + 0.4} r={r + 1} fill="#050505" />
      <circle cx={x} cy={y} r={r} fill={DIM[color]} />
      <circle cx={x} cy={y} r={r} fill="url(#rl-lens-off)" />
      {on && (
        <g className={cls}>
          <circle cx={x} cy={y} r={r * 3.2} fill={COLORS[color]} opacity={0.35} filter="url(#rl-glow)" />
          <circle cx={x} cy={y} r={r} fill={`url(#rl-led-${color})`} />
        </g>
      )}
      <ellipse cx={x - r * 0.3} cy={y - r * 0.42} rx={r * 0.5} ry={r * 0.3} fill="#fff" opacity={on ? 0.75 : 0.28} />
    </g>
  );
}

/* items: [{ label, color, mode, title }]; vertical by default, label to the right */
export function LedRow({ x, y, items, gap = 13, r = 3, horizontal = false, labelColor = '#cfcfcf', fontSize = 6.5, labelSide = 'right' }) {
  return (
    <g>
      {items.map((it, i) => {
        const cx = horizontal ? x + i * gap : x, cy = horizontal ? y : y + i * gap;
        return (
          <g key={it.label + i}>
            <Led x={cx} y={cy} r={r} color={it.color} mode={it.mode} title={it.title || it.label} />
            {it.label && (horizontal
              ? <text x={cx} y={cy + r + fontSize + 1.5} fontSize={fontSize} fill={labelColor} textAnchor="middle" fontFamily="Roboto, sans-serif">{it.label}</text>
              : <text x={labelSide === 'right' ? cx + r + 3 : cx - r - 3} y={cy + fontSize * 0.36} fontSize={fontSize} fill={labelColor} textAnchor={labelSide === 'right' ? 'start' : 'end'} fontFamily="Roboto, sans-serif">{it.label}</text>)}
          </g>
        );
      })}
    </g>
  );
}

export function StackLight({ x, y, stack, w = 26, seg = 26 }) {
  const order = [['red', stack.red], ['amber', stack.amber], ['green', stack.green], ['blue', stack.blue]];
  return (
    <g>
      <title>Tower light: red alarm, amber attention, green running, blue stopped</title>
      <rect x={x + w / 2 - 3} y={y + order.length * seg + 8} width={6} height={60} fill="#5d6166" />
      <rect x={x - 6} y={y + order.length * seg + 66} width={w + 12} height={8} rx={2} fill="#3a3d41" />
      <rect x={x + 2} y={y - 8} width={w - 4} height={10} rx={3} fill="#2c2f33" />
      {stack.horn && <circle className="v-pulse" cx={x + w / 2} cy={y - 14} r={7} fill="none" stroke={COLORS.red} strokeWidth={2} />}
      {order.map(([c, mode], i) => {
        const on = mode !== 'off';
        const cls = mode === 'blink' ? 'v-blink' : undefined;
        return (
          <g key={c}>
            <rect x={x} y={y + i * seg} width={w} height={seg - 2} rx={3} fill={DIM[c]} stroke="#111" strokeWidth={1} />
            {on && (
              <g className={cls}>
                <rect x={x - 6} y={y + i * seg - 4} width={w + 12} height={seg + 6} rx={8} fill={COLORS[c]} opacity={0.25} />
                <rect x={x} y={y + i * seg} width={w} height={seg - 2} rx={3} fill={COLORS[c]} />
                <rect x={x + 4} y={y + i * seg + 3} width={5} height={seg - 8} rx={2} fill="#fff" opacity={0.45} />
              </g>
            )}
          </g>
        );
      })}
      <rect x={x} y={y + order.length * seg} width={w} height={8} rx={2} fill="#2c2f33" />
    </g>
  );
}

export function Rj45({ x, y, w = 18, h = 16, link = false, act = false, label, labelColor = '#bdbdbd' }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={1.5} fill="#111" stroke="#444" />
      <path d={`M${x + 3} ${y + h - 3} h${w - 6} v-${h - 8} h-3 v-2 h-${w - 12} v2 h-3 z`} fill="#000" stroke="#2a2a2a" />
      <rect x={x + 1.5} y={y + 1.5} width={4} height={2.4} fill={link ? COLORS.green : DIM.green} />
      <rect x={x + w - 5.5} y={y + 1.5} width={4} height={2.4} fill={act ? COLORS.yellow : DIM.yellow} className={act ? 'v-flicker' : undefined} />
      {label && <text x={x + w / 2} y={y + h + 7} fontSize={5.5} fill={labelColor} textAnchor="middle" fontFamily="Roboto, sans-serif">{label}</text>}
    </g>
  );
}

/* a small text window; text longer than `chars` scrolls one character every 300 ms */
export function Display({ x, y, w, h = 14, text = '', chars = 4, color = '#ff5a2a', bg = '#140805', fontSize = 10 }) {
  const t = String(text || '');
  const [i, setI] = useState(0);
  useEffect(() => {
    if (t.length <= chars) { setI(0); return undefined; }
    const iv = setInterval(() => setI(v => (v + 1) % (t.length + 3)), 300);
    return () => clearInterval(iv);
  }, [t, chars]);
  const padded = t.length <= chars ? t : (t + '   ' + t).slice(i, i + chars);
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={1.5} fill={bg} stroke="#000" />
      <text x={x + w / 2} y={y + h / 2 + fontSize * 0.36} fontSize={fontSize} fill={color} textAnchor="middle" fontFamily='"Roboto Mono", ui-monospace, monospace' fontWeight={600} letterSpacing={1}>{padded}</text>
    </g>
  );
}

export const Screw = ({ x, y, r = 3 }) => (
  <g><circle cx={x} cy={y} r={r} fill="#9ea3a8" stroke="#55595e" /><path d={`M${x - r * 0.65} ${y} h${r * 1.3} M${x} ${y - r * 0.65} v${r * 1.3}`} stroke="#55595e" strokeWidth={0.9} /></g>
);

export const Vents = ({ x, y, w, n = 6, gap = 4, color = '#1b1b1b' }) => (
  <g>{Array.from({ length: n }, (_, i) => <rect key={i} x={x} y={y + i * gap} width={w} height={1.6} rx={0.8} fill={color} />)}</g>
);

/* a horizontal conveyor; speed 0..1 sets the cleat speed, running pauses it */
export function Belt({ x, y, w, h = 10, running, speed = 0.5, jam = false }) {
  const dur = `${Math.max(0.35, 2.4 - 2 * Math.min(1, Math.max(0, speed)))}s`;
  return (
    <g>
      <rect x={x - 4} y={y + h - 2} width={w + 8} height={6} rx={2} fill="url(#rl-steel)" />
      <rect x={x} y={y} width={w} height={h} rx={h / 2} fill="url(#rl-rubber)" stroke={jam ? COLORS.red : '#15171a'} strokeWidth={jam ? 2 : 1} />
      <line x1={x + h / 2} y1={y + h / 2} x2={x + w - h / 2} y2={y + h / 2} stroke="#7d848c" strokeWidth={h - 4} strokeDasharray="6 14" strokeLinecap="round"
        className={'v-belt' + (running && !jam ? '' : ' v-paused')} style={{ '--v-dur': dur }} />
      <circle cx={x + h / 2} cy={y + h / 2} r={h / 2 - 1} fill="url(#rl-steel)" stroke="#555" />
      <circle cx={x + w - h / 2} cy={y + h / 2} r={h / 2 - 1} fill="url(#rl-steel)" stroke="#555" />
    </g>
  );
}

/* a value readout plate for mimics */
export function Readout({ x, y, label, value, unit, w = 84, tone }) {
  const c = tone === 'bad' ? COLORS.red : tone === 'warn' ? COLORS.amber : '#e8e8e8';
  return (
    <g>
      <rect x={x} y={y} width={w} height={30} rx={4} fill="#0f1113" stroke="#3a3f45" filter="url(#rl-soft)" />
      <rect x={x + 1} y={y + 1} width={w - 2} height={10} rx={3} fill="#fff" opacity=".04" />
      <text x={x + 6} y={y + 10} fontSize={7} fill="#9aa0a6" fontFamily="Roboto, sans-serif">{label}</text>
      <text x={x + 6} y={y + 24} fontSize={12} fill={c} fontFamily='"Roboto Mono", ui-monospace, monospace' fontWeight={600}>{value}<tspan fontSize={8} fill="#9aa0a6">{unit ? ' ' + unit : ''}</tspan></text>
    </g>
  );
}

export const fix = (v, n = 1) => (Number.isFinite(+v) ? (+v).toFixed(n) : '—');

/*
 * Materials for a photo-like finish. Put <RealDefs/> once in each view's SVG, then use:
 *   filter url(#rl-plastic)  moulded plastic: fine grain and a top-left specular sheen on the edges
 *   filter url(#rl-zinc)     galvanised mounting plate: mottled spangle
 *   filter url(#rl-brushed)  brushed stainless
 *   filter url(#rl-shadow)   cast shadow of a part on the plate; url(#rl-soft) for small parts
 *   fill url(#rl-steel) / url(#rl-steel-v) / url(#rl-alu) / url(#rl-glass) / url(#rl-rubber)
 */
export function RealDefs() {
  const led = Object.entries(COLORS).map(([k, c]) => (
    <radialGradient key={k} id={`rl-led-${k}`} cx=".42" cy=".38" r=".7">
      <stop offset="0" stopColor="#ffffff" /><stop offset=".28" stopColor={c} /><stop offset="1" stopColor={c} stopOpacity=".75" />
    </radialGradient>
  ));
  return (
    <defs>
      {led}
      <radialGradient id="rl-lens-off" cx=".4" cy=".35" r=".75"><stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".5" /></radialGradient>
      <filter id="rl-glow" colorInterpolationFilters="sRGB" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="2.2" /></filter>
      <filter id="rl-shadow" colorInterpolationFilters="sRGB" x="-10%" y="-10%" width="130%" height="135%"><feDropShadow dx="3" dy="6" stdDeviation="5" floodColor="#000" floodOpacity=".5" /></filter>
      <filter id="rl-soft" colorInterpolationFilters="sRGB" x="-20%" y="-20%" width="150%" height="160%"><feDropShadow dx="1" dy="1.6" stdDeviation="1.2" floodColor="#000" floodOpacity=".55" /></filter>
      <filter id="rl-plastic" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="1.4" numOctaves="2" seed="7" result="n" />
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0" result="g" />
        <feComposite in="g" in2="SourceAlpha" operator="in" result="grain" />
        <feGaussianBlur in="SourceAlpha" stdDeviation="2.4" result="b" />
        <feSpecularLighting in="b" surfaceScale="3" specularConstant=".32" specularExponent="28" lightingColor="#ffffff" result="sp"><feDistantLight azimuth="225" elevation="28" /></feSpecularLighting>
        <feComponentTransfer in="sp" result="spk"><feFuncA type="linear" slope="2.2" intercept="-.35" /></feComponentTransfer>
        <feComposite in="spk" in2="SourceAlpha" operator="in" result="sheen" />
        <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="grain" /><feMergeNode in="sheen" /></feMerge>
      </filter>
      <filter id="rl-zinc" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".018 .03" numOctaves="4" seed="11" result="n" />
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .22 -.06" result="g" />
        <feComposite in="g" in2="SourceAlpha" operator="in" result="spangle" />
        <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="spangle" /></feMerge>
      </filter>
      <filter id="rl-brushed" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".004 .9" numOctaves="2" seed="5" result="n" />
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .22 -.05" result="g" />
        <feComposite in="g" in2="SourceAlpha" operator="in" result="lines" />
        <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="lines" /></feMerge>
      </filter>
      <linearGradient id="rl-steel" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#d2d6da" /><stop offset=".45" stopColor="#9da3aa" /><stop offset=".55" stopColor="#868d94" /><stop offset="1" stopColor="#b3b9be" /></linearGradient>
      <linearGradient id="rl-steel-v" x1="0" x2="1"><stop offset="0" stopColor="#bfc4c9" /><stop offset=".5" stopColor="#868d94" /><stop offset="1" stopColor="#aab0b6" /></linearGradient>
      <linearGradient id="rl-alu" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#cfd3d7" /><stop offset=".5" stopColor="#aeb4ba" /><stop offset="1" stopColor="#8e959c" /></linearGradient>
      <linearGradient id="rl-glass" x1="0" x2="1"><stop offset="0" stopColor="#3d6e8f" stopOpacity=".9" /><stop offset=".3" stopColor="#9fd0ee" stopOpacity=".85" /><stop offset=".45" stopColor="#e9f7ff" stopOpacity=".95" /><stop offset=".7" stopColor="#5f9fc6" stopOpacity=".85" /><stop offset="1" stopColor="#24506e" stopOpacity=".9" /></linearGradient>
      <linearGradient id="rl-rubber" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4a4f55" /><stop offset=".5" stopColor="#2a2d31" /><stop offset="1" stopColor="#1b1d20" /></linearGradient>
      <linearGradient id="rl-duct" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#9aa0a6" /><stop offset=".15" stopColor="#c3c8cd" /><stop offset="1" stopColor="#8d9399" /></linearGradient>
      <linearGradient id="rl-rail" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f1f3f5" /><stop offset=".2" stopColor="#c6cbd0" /><stop offset=".8" stopColor="#9ba1a7" /><stop offset="1" stopColor="#e3e6e9" /></linearGradient>
      <radialGradient id="rl-vignette" cx=".5" cy=".45" r=".75"><stop offset=".6" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".35" /></radialGradient>
    </defs>
  );
}

/* slotted wiring duct with its cover, horizontal */
export function Duct({ x, y, w, h = 26 }) {
  return (
    <g filter="url(#rl-soft)">
      <rect x={x} y={y} width={w} height={h} rx={2} fill="url(#rl-duct)" />
      {Array.from({ length: Math.floor(w / 14) }, (_, i) => <rect key={i} x={x + 5 + i * 14} y={y + 3} width={7} height={h - 6} rx={1} fill="#5b6168" opacity={0.55} />)}
      <rect x={x} y={y} width={w} height={4} rx={2} fill="#d9dde1" />
    </g>
  );
}

/* a DIN rail across the plate */
export function DinRail({ x, y, w }) {
  return (
    <g filter="url(#rl-soft)">
      <rect x={x} y={y} width={w} height={16} rx={1} fill="url(#rl-rail)" />
      {Array.from({ length: Math.floor(w / 26) }, (_, i) => <rect key={i} x={x + 8 + i * 26} y={y + 5} width={14} height={6} rx={3} fill="#6d737a" />)}
    </g>
  );
}

/* field wires from terminal points down (or up) into a duct: a darker sheath, the colour, a highlight */
export function Wires({ points, toY, colors = ['#1f4ea8', '#c62828', '#1b1b1b', '#e0e0e0', '#2e7d32', '#f9a825'], width = 2.2, sag = 0.5 }) {
  return (
    <g fill="none" strokeLinecap="round">
      {points.map(([x, y], i) => {
        const dy = toY - y;
        const d = `M${x} ${y} C ${x} ${y + dy * sag}, ${x + (i % 3 - 1) * 4} ${toY - dy * 0.2}, ${x + (i % 3 - 1) * 3} ${toY}`;
        const c = colors[i % colors.length];
        return (
          <g key={i}>
            <path d={d} stroke="#000" strokeOpacity=".45" strokeWidth={width + 1.4} />
            <path d={d} stroke={c} strokeWidth={width} />
            <path d={d} stroke="#fff" strokeOpacity=".28" strokeWidth={width * 0.35} transform="translate(-0.5 0)" />
          </g>
        );
      })}
    </g>
  );
}

/* an Ethernet patch cable from a jack, curving to a point (into the duct) */
export function PatchCable({ x, y, toX, toY, color = '#f2c200' }) {
  const d = `M${x} ${y} C ${x} ${y - 30}, ${toX} ${toY + 40}, ${toX} ${toY}`;
  return (
    <g fill="none" strokeLinecap="round">
      <rect x={x - 6} y={y - 4} width={12} height={8} rx={2} fill={color} stroke="#000" strokeOpacity=".4" />
      <path d={d} stroke="#000" strokeOpacity=".4" strokeWidth={6} />
      <path d={d} stroke={color} strokeWidth={4.4} />
      <path d={d} stroke="#fff" strokeOpacity=".35" strokeWidth={1.2} transform="translate(-1 0)" />
    </g>
  );
}
