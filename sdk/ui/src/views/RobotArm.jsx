/*
 * RobotArm.jsx — a six-axis articulated robot drawn side-on from live joint angles, shaded like a cast,
 * painted arm: tapered links with cylindrical shading, joint housings with servo motors and bolt circles,
 * a turntable base on a plinth, the forearm's rear J4 housing, a dressed cable pack and a gripper.
 * Original illustration (no vendor artwork).
 *
 *   J1 turns the arm about the vertical: shown as foreshortening of the horizontal reach
 *   J2 tilts the lower arm from vertical; J3 sets the forearm from horizontal; J5 bends the wrist
 */
import React from 'react';

const rad = d => (d * Math.PI) / 180;
const add = (p, v, k = 1) => [p[0] + v[0] * k, p[1] + v[1] * k];
const unit = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
const perp = v => [-v[1], v[0]];
const P = p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;

/* a tapered link between two joints: radius ra at A, rb at B, rounded ends; its own cylindrical gradient */
function Link({ id, a, b, ra, rb, light = '#ffe27a', mid = '#f2c200', dark = '#9a7600' }) {
  const u = unit(a, b), n = perp(u);
  const a1 = add(a, n, ra), b1 = add(b, n, rb), b2 = add(b, n, -rb), a2 = add(a, n, -ra);
  const d = `M${P(a1)} L${P(b1)} A${rb} ${rb} 0 0 1 ${P(b2)} L${P(a2)} A${ra} ${ra} 0 0 1 ${P(a1)} Z`;
  const g1 = add(a, n, ra), g2 = add(a, n, -ra);
  return (
    <g>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={g1[0]} y1={g1[1]} x2={g2[0]} y2={g2[1]}>
        <stop offset="0" stopColor={dark} /><stop offset=".22" stopColor={mid} /><stop offset=".42" stopColor={light} /><stop offset=".62" stopColor={mid} /><stop offset="1" stopColor={dark} />
      </linearGradient>
      <path d={d} fill={`url(#${id})`} stroke="#5c4600" strokeWidth={0.8} />
      {/* casting seam and edge highlight */}
      <line x1={add(a, n, ra * 0.55)[0]} y1={add(a, n, ra * 0.55)[1]} x2={add(b, n, rb * 0.55)[0]} y2={add(b, n, rb * 0.55)[1]} stroke="#fff" strokeOpacity=".35" strokeWidth={1.2} />
      <line x1={add(a, n, -ra * 0.8)[0]} y1={add(a, n, -ra * 0.8)[1]} x2={add(b, n, -rb * 0.8)[0]} y2={add(b, n, -rb * 0.8)[1]} stroke="#000" strokeOpacity=".18" strokeWidth={1.5} />
    </g>
  );
}

/* a joint housing: painted drum with a machined cap, bolt circle and a servo motor behind it */
function Joint({ c, r, motor = 0.55, motorAngle = -135, bolts = 8 }) {
  const m = add(c, [Math.cos(rad(motorAngle)), Math.sin(rad(motorAngle))], r * 0.9);
  const mr = r * motor;
  return (
    <g>
      {/* servo motor can with its cable connector */}
      <circle cx={m[0]} cy={m[1]} r={mr + 2} fill="#121314" />
      <circle cx={m[0]} cy={m[1]} r={mr} fill="url(#ra-motor)" />
      {Array.from({ length: 5 }, (_, i) => <circle key={i} cx={m[0]} cy={m[1]} r={mr * (0.35 + i * 0.12)} fill="none" stroke="#000" strokeOpacity=".35" />)}
      <rect x={m[0] - mr * 0.3} y={m[1] - mr - 5} width={mr * 0.6} height={6} rx={1.5} fill="#2a2c2f" />
      {/* drum */}
      <circle cx={c[0]} cy={c[1] + 1.5} r={r + 1} fill="#000" opacity=".35" />
      <circle cx={c[0]} cy={c[1]} r={r} fill="url(#ra-drum)" stroke="#5c4600" strokeWidth={0.8} />
      <circle cx={c[0]} cy={c[1]} r={r * 0.62} fill="url(#ra-cap)" stroke="#6b7076" strokeWidth={0.8} />
      {Array.from({ length: bolts }, (_, i) => {
        const p = add(c, [Math.cos((i / bolts) * 2 * Math.PI), Math.sin((i / bolts) * 2 * Math.PI)], r * 0.5);
        return <circle key={i} cx={p[0]} cy={p[1]} r={Math.max(1, r * 0.06)} fill="#3a3d41" />;
      })}
      <circle cx={c[0]} cy={c[1]} r={r * 0.22} fill="#2d3034" />
      <ellipse cx={c[0] - r * 0.35} cy={c[1] - r * 0.45} rx={r * 0.35} ry={r * 0.18} fill="#fff" opacity=".35" transform={`rotate(-30 ${c[0] - r * 0.35} ${c[1] - r * 0.45})`} />
    </g>
  );
}

export function useArmGeometry(s, base) {
  const j1 = s.num('Pos_J1'), j2 = s.num('Pos_J2'), j3 = s.num('Pos_J3'), j5 = s.num('Pos_J5');
  const k = Math.max(0.3, Math.abs(Math.cos(rad(j1))));
  const shoulder = [base[0] + 14 * k, base[1] - 84];
  const a2 = rad(-90 + j2), a3 = rad(-j3), a5 = a3 + rad(-j5) - Math.PI / 2;
  const elbow = [shoulder[0] + Math.cos(a2) * 128 * k, shoulder[1] + Math.sin(a2) * 128];
  const wrist = [elbow[0] + Math.cos(a3) * 138 * k, elbow[1] + Math.sin(a3) * 138];
  const tail = [elbow[0] - Math.cos(a3) * 40 * k, elbow[1] - Math.sin(a3) * 40];
  const flange = [wrist[0] + Math.cos(a5) * 34 * k, wrist[1] + Math.sin(a5) * 34];
  return { k, shoulder, elbow, wrist, tail, flange, a3, a5 };
}

export default function RobotArm({ s, base, grip, carrying }) {
  const g = useArmGeometry(s, base);
  const { shoulder, elbow, wrist, tail, flange, a5 } = g;
  const toolDir = [Math.cos(a5), Math.sin(a5)], tn = perp(toolDir);
  const fingerGap = grip ? 7 : 15;
  const tip = add(flange, toolDir, 34);
  return (
    <g>
      <defs>
        <radialGradient id="ra-drum" cx=".36" cy=".3" r=".8"><stop offset="0" stopColor="#ffe98f" /><stop offset=".45" stopColor="#f2c200" /><stop offset="1" stopColor="#8f6d00" /></radialGradient>
        <radialGradient id="ra-cap" cx=".38" cy=".32" r=".8"><stop offset="0" stopColor="#f3f4f5" /><stop offset=".6" stopColor="#b6bbc0" /><stop offset="1" stopColor="#7d838a" /></radialGradient>
        <radialGradient id="ra-motor" cx=".38" cy=".32" r=".8"><stop offset="0" stopColor="#6a6f75" /><stop offset=".55" stopColor="#35383c" /><stop offset="1" stopColor="#151618" /></radialGradient>
        <linearGradient id="ra-base" x1="0" x2="1"><stop offset="0" stopColor="#8f6d00" /><stop offset=".3" stopColor="#f2c200" /><stop offset=".5" stopColor="#ffe27a" /><stop offset=".75" stopColor="#e0b400" /><stop offset="1" stopColor="#7d5f00" /></linearGradient>
        <linearGradient id="ra-plinth" x1="0" x2="1"><stop offset="0" stopColor="#3a3e44" /><stop offset=".5" stopColor="#575c63" /><stop offset="1" stopColor="#2a2d31" /></linearGradient>
        <filter id="ra-floor-shadow" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="6" /></filter>
      </defs>
      {/* floor shadow */}
      <ellipse cx={base[0] + 30} cy={base[1] + 52} rx={110} ry={13} fill="#000" opacity=".5" filter="url(#ra-floor-shadow)" />
      <ellipse cx={(base[0] + flange[0]) / 2 + 20} cy={base[1] + 52} rx={Math.abs(flange[0] - base[0]) / 2 + 30} ry={8} fill="#000" opacity=".22" filter="url(#ra-floor-shadow)" />
      {/* plinth and base */}
      <rect x={base[0] - 62} y={base[1] + 20} width={124} height={30} rx={3} fill="url(#ra-plinth)" />
      {[-48, -16, 16, 48].map(dx => <circle key={dx} cx={base[0] + dx} cy={base[1] + 27} r={3} fill="#9aa0a6" stroke="#2a2d31" />)}
      <path d={`M${base[0] - 54} ${base[1] + 20} L${base[0] - 50} ${base[1] - 6} Q${base[0]} ${base[1] - 18} ${base[0] + 50} ${base[1] - 6} L${base[0] + 54} ${base[1] + 20} Z`} fill="url(#ra-base)" stroke="#5c4600" />
      <rect x={base[0] - 52} y={base[1] + 12} width={104} height={8} fill="#000" opacity=".2" />
      {/* J1 turret rising to the shoulder */}
      <path d={`M${base[0] - 44} ${base[1] - 6} C ${base[0] - 46} ${base[1] - 60}, ${shoulder[0] - 46} ${shoulder[1] + 10}, ${shoulder[0] - 30} ${shoulder[1] - 18}
               L ${shoulder[0] + 34} ${shoulder[1] - 18} C ${shoulder[0] + 50} ${shoulder[1] + 20}, ${base[0] + 48} ${base[1] - 50}, ${base[0] + 44} ${base[1] - 6} Z`} fill="url(#ra-base)" stroke="#5c4600" />
      <path d={`M${base[0] - 30} ${base[1] - 20} Q ${base[0] - 4} ${base[1] - 40} ${shoulder[0] - 10} ${shoulder[1] + 4}`} stroke="#fff" strokeOpacity=".3" strokeWidth={2} fill="none" />
      {/* cable pack: base to shoulder, along the lower arm to the forearm */}
      <path d={`M${base[0] + 46} ${base[1] + 4} C ${base[0] + 80} ${base[1] - 30}, ${shoulder[0] + 70} ${shoulder[1] + 10}, ${shoulder[0] + 30} ${shoulder[1] - 30}
               S ${elbow[0] + 30} ${elbow[1] + 10}, ${tail[0]} ${tail[1] - 22}`} stroke="#121314" strokeWidth={9} fill="none" strokeLinecap="round" />
      <path d={`M${base[0] + 46} ${base[1] + 4} C ${base[0] + 80} ${base[1] - 30}, ${shoulder[0] + 70} ${shoulder[1] + 10}, ${shoulder[0] + 30} ${shoulder[1] - 30}
               S ${elbow[0] + 30} ${elbow[1] + 10}, ${tail[0]} ${tail[1] - 22}`} stroke="#3a3d41" strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray="1 7" />
      {/* lower arm (J2) */}
      <Link id="ra-l2" a={shoulder} b={elbow} ra={30} rb={22} />
      <Joint c={shoulder} r={34} motor={0.5} motorAngle={-150} bolts={10} />
      {/* forearm with the rear J4 housing, then J3 at the elbow */}
      <Link id="ra-l3t" a={tail} b={elbow} ra={22} rb={24} />
      <Link id="ra-l3" a={elbow} b={wrist} ra={19} rb={12} />
      <circle cx={tail[0]} cy={tail[1]} r={17} fill="url(#ra-motor)" stroke="#111" />
      <circle cx={tail[0]} cy={tail[1]} r={10} fill="none" stroke="#000" strokeOpacity=".4" />
      {/* J4 roll band along the forearm */}
      {(() => { const m = add(elbow, unit(elbow, wrist), 70); const n = perp(unit(elbow, wrist)); const a = add(m, n, 17), b = add(m, n, -17); return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#3a3d41" strokeWidth={3} />; })()}
      <Joint c={elbow} r={26} motor={0.48} motorAngle={-60} bolts={8} />
      {/* wrist (J5) and flange (J6) */}
      <Link id="ra-l5" a={wrist} b={flange} ra={12} rb={9} light="#f3f4f5" mid="#a9aeb3" dark="#5d6268" />
      <Joint c={wrist} r={14} motor={0} bolts={6} />
      {/* gripper: body and two fingers */}
      {(() => {
        const body1 = add(flange, tn, 14), body2 = add(flange, tn, -14);
        const f = side => { const r = add(flange, tn, side * fingerGap); return `M${P(r)} L${P(add(r, toolDir, 30))} L${P(add(add(r, toolDir, 30), tn, -side * 4))} L${P(add(add(r, tn, -side * 4), toolDir, 6))} Z`; };
        return (
          <g>
            <line x1={body1[0]} y1={body1[1]} x2={body2[0]} y2={body2[1]} stroke="#2f3236" strokeWidth={12} strokeLinecap="round" />
            <line x1={body1[0]} y1={body1[1]} x2={body2[0]} y2={body2[1]} stroke="#6b7076" strokeWidth={3} strokeLinecap="round" />
            <path d={f(1)} fill="url(#rl-steel)" stroke="#55595e" style={{ transition: 'd .3s' }} />
            <path d={f(-1)} fill="url(#rl-steel)" stroke="#55595e" style={{ transition: 'd .3s' }} />
            {carrying && <rect x={tip[0] - 14} y={tip[1] - 6} width={28} height={12} rx={2} fill="#7d8b99" stroke="#4a5561" transform={`rotate(${(a5 * 180) / Math.PI - 90} ${tip[0]} ${tip[1]})`} />}
          </g>
        );
      })()}
    </g>
  );
}
