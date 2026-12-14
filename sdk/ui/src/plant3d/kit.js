/*
 * kit.js: what every 3D floor scene needs besides the equipment: placing things, pipes and tower lights that
 * animate, live tags with a status dot, and the small formatting helpers. Scenes call sceneKit(stage, M) once.
 */
import * as E from './equipment.js';

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, Number.isFinite(v) ? v : 0));
export const f = (v, d = 1) => (Number.isFinite(+v) ? (+v).toFixed(d) : '—');
export const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const row = (k, v) => `<div class="r"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
export const head = (t, st, tone = '') => `<div class="h"><i class="d ${tone}"></i>${esc(t)}${st ? `<em>${esc(st)}</em>` : ''}</div>`;

/* PackML state number to a tag tone and word */
export const PACKML = ['Undefined', 'Clearing', 'Stopped', 'Starting', 'Idle', 'Suspended', 'Execute', 'Stopping', 'Aborting', 'Aborted', 'Holding', 'Held', 'Unholding', 'Suspending', 'Unsuspending', 'Resetting', 'Completing', 'Complete'];
export const packmlTone = st => (st === 6 ? 'ok' : [8, 9].includes(st) ? 'err' : [5, 10, 11, 12, 13, 14].includes(st) ? 'warn' : st === 4 ? 'info' : '');
/* a free-text state to a tone */
export const textTone = t => { t = String(t || ''); return /fault|error|abort|trip|alarm|down|e-?stop/i.test(t) ? 'err' : /held|hold|starv|block|warn|wait|pause|change|setup|clean|cip/i.test(t) ? 'warn' : /run|exec|produc|auto|active|busy|cur|fill|weld|paint/i.test(t) ? 'ok' : /idle|ready|stop|standby/i.test(t) ? 'info' : ''; };

export function sceneKit(stage, M) {
  const { scene } = stage;
  const ticks = [];
  const tick = o => { o?.traverse?.(c => { if (c.userData?.tick) { ticks.push(c.userData.tick); } }); return o; };
  const add = (o, x = 0, y = 0, z = 0, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; scene.add(o); tick(o); return o; };
  const P = (pts, o) => add(E.pipe(M, pts, o));
  const tag = (pos, cls) => stage.tag(pos, '', cls);
  const lamp = (o, mode) => o?.userData?.lamp?.userData.set(mode === 'err' ? { red: 'blink' } : mode === 'ok' ? { green: 'on' } : mode === 'warn' ? { amber: 'on' } : { blue: 'on' });
  /* set a tag's text and its border tone in one call */
  const setTag = (t, html, tone) => { t.set(html); t.el.classList.toggle('err', tone === 'err'); t.el.classList.toggle('warn', tone === 'warn'); };
  stage.onFrame((dt, t) => { for (const k of ticks) { k(dt, t); } });
  return { scene, add, P, tag, lamp, setTag, tick, onFrame: stage.onFrame };
}
