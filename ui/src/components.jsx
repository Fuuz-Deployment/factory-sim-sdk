import React, { useEffect, useState } from 'react';

/* Small building blocks (plain CSS from theme.css + sims.css). */

export const Badge = ({ kind = 'neutral', children, title }) => <span className={'badge ' + kind} title={title}>{children}</span>;

export function Banner({ kind = 'info', children }) {
  return <div className={'banner ' + kind} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Card({ title, hint, right, children, pad = true }) {
  return (
    <section className="card">
      {(title || right) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {hint && <span className="hint">{hint}</span>}
          {right && <div className="right">{right}</div>}
        </div>
      )}
      <div className={pad ? 'card-pad' : ''}>{children}</div>
    </section>
  );
}

export function PageHead({ title, question, actions }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{question && <div className="question">{question}</div>}</div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function Field({ label, children, wide, hint }) {
  return (
    <div className={'field' + (wide ? ' wide' : '')}>
      <label>{label}</label>
      {children}
      {hint && <span className="faint" style={{ fontSize: 11 }}>{hint}</span>}
    </div>
  );
}

export function Segmented({ value, options, onChange, label }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(o => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} title={o.title}>{o.label}</button>)}
    </div>
  );
}

export function Modal({ title, children, onClose, foot, wide }) {
  useEffect(() => {
    const k = e => { if (e.key === 'Escape') { onClose(); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) { onClose(); } }}>
      <div className={'dialog' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        <div className="body">{children}</div>
        {foot && <div className="foot">{foot}</div>}
      </div>
    </div>
  );
}

export function Errors({ error }) {
  if (!error) { return null; }
  const list = Array.isArray(error.details) && error.details.length
    ? error.details.map(d => (typeof d === 'string' ? d : `${d.path}: ${d.message}`))
    : [error.message];
  return <ul className="errors">{list.map((m, i) => <li key={i}>{m}</li>)}</ul>;
}

/* Run an async action with a busy flag and an error. */
export function useAction(onError) {
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setBusy(true);
    try { return await fn(); } catch (e) { onError?.(e); return undefined; } finally { setBusy(false); }
  };
  return [busy, run];
}

export function Sparkline({ values, width = 90, height = 22 }) {
  if (!values || values.length < 2) { return <svg className="spark" width={width} height={height} aria-hidden="true" />; }
  let min = Infinity, max = -Infinity;
  for (const v of values) { if (v < min) { min = v; } if (v > max) { max = v; } }
  const span = max - min || 1;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(i / (values.length - 1) * (width - 2) + 1).toFixed(1)},${(height - 2 - (v - min) / span * (height - 4)).toFixed(1)}`).join('');
  return <svg className="spark" width={width} height={height} aria-hidden="true"><path d={d} /></svg>;
}

/* ISA-18.2-ish severity bucket from a 1..1000 severity. */
export function Severity({ value }) {
  const v = +value || 0;
  const b = v >= 900 ? 4 : v >= 700 ? 3 : v >= 400 ? 2 : 1;
  const label = ['', 'Low', 'Medium', 'High', 'Critical'][b];
  return <span className={'sev s' + b} title={'Severity ' + v}>{label}</span>;
}

export const fmtValue = (v, t) => {
  if (v === null || v === undefined) { return '—'; }
  if (Array.isArray(v)) { return '[' + v.slice(0, 8).map(x => fmtValue(x, t)).join(', ') + (v.length > 8 ? ', …' : '') + ']'; }
  if (typeof v === 'number') {
    if (t?.decimals !== undefined) { return v.toFixed(t.decimals); }
    return Number.isInteger(v) ? String(v) : v.toPrecision(6).replace(/\.?0+$/, '');
  }
  if (typeof v === 'boolean') { return v ? 'true' : 'false'; }
  return String(v);
};

export const fmtTime = ms => (ms ? new Date(ms).toLocaleTimeString([], { hour12: false }) : '—');
export const fmtAgo = ms => { if (!ms) { return '—'; } const s = Math.max(0, (Date.now() - ms) / 1000); return s < 60 ? Math.round(s) + ' s' : s < 3600 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h'; };
export const fmtDuration = s => { s = Math.max(0, +s || 0); if (s < 60) { return s.toFixed(0) + ' s'; } if (s < 3600) { return (s / 60).toFixed(1) + ' min'; } if (s < 86400) { return (s / 3600).toFixed(1) + ' h'; } return (s / 86400).toFixed(1) + ' d'; };

/* Parse a text input into a number / bool / JSON where it looks like one. */
export function parseLoose(s) {
  if (typeof s !== 'string') { return s; }
  const t = s.trim();
  if (t === '') { return undefined; }
  if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t)) { return +t; }
  if (t === 'true' || t === 'false') { return t === 'true'; }
  if (/^[[{"]/.test(t)) { try { return JSON.parse(t); } catch { return s; } }
  return s;
}

export function download(url) { const a = document.createElement('a'); a.href = url; a.download = ''; document.body.appendChild(a); a.click(); a.remove(); }
