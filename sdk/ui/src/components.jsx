import React, { createContext, useContext, useEffect, useId, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import { SurfaceCard, MetricGrid, KpiTile, StatCard, CalloutBanner, Sparkline as KitSparkline } from './kit/components/Cards';
import { Pill, StatusPill as KitStatusPill } from './kit/components/Pill';
import { StatusDot, StatusBadge } from './kit/components/Status';
import { SegmentedControl, TreeView } from './kit/components/Navigation';
import { EmptyState, ProgressBar, InlineStatus } from './kit/components/Feedback';
import { CopyButton, RelativeTime } from './kit/components/Data';
import { ConfirmDialog, PendingButton, ConfirmProvider, FormDialog, useConfirm } from './kit/components/Dialogs';
import { SplitPane } from './kit/components/Panels';
import { url } from './lib/live.js';
import { Icon } from './kit/components/icons';

/*
 * The simulator's building blocks: the shared-ui kit (./kit, vendored from D:\dev\shared-ui) plus thin
 * wrappers that keep the page code short. Colors come from the kit's --mes-* tokens, so light and dark
 * both follow the KitTheme mode.
 */
export { SurfaceCard, MetricGrid, KpiTile, StatCard, CalloutBanner, Pill, StatusDot, StatusBadge, SegmentedControl, TreeView, EmptyState, ProgressBar, InlineStatus, CopyButton, RelativeTime, ConfirmDialog, PendingButton, SplitPane, Icon, useConfirm };

/* status words -> kit tones */
const TONE = { run: 'ok', ok: 'ok', bound: 'ok', existing: 'ok', stop: 'error', bad: 'error', alarm: 'error', warn: 'warning', proposed: 'warning', mock: 'warning', info: 'info', mes: 'info', active: 'info', neutral: 'neutral', auto: 'neutral', unbound: 'neutral' };
export const Badge = ({ kind = 'neutral', children, title }) => <span title={title}><Pill tone={TONE[kind] || 'neutral'} size="sm">{children}</Pill></span>;
/* a status pill from a free-text state (Running, Faulted, Starved…), toned by the kit's toneFor */
export const StatePill = ({ state, label, size = 'sm' }) => <KitStatusPill status={state} label={label ?? state} size={size} />;

const BANNER = { error: 'error', warn: 'warning', ok: 'success', info: 'info' };
export function Banner({ kind = 'info', title, children, action }) {
  return <CalloutBanner tone={BANNER[kind] || 'info'} title={title} action={action}>{children}</CalloutBanner>;
}

/* A section card that fills its grid cell, so cards in a row line up. */
export function Card({ title, hint, right, children, pad = true, sx }) {
  return (
    <SurfaceCard title={title} subtitle={hint ? <Box component="span" sx={{ display: 'block', whiteSpace: 'normal' }}>{hint}</Box> : null} actions={right} flush={!pad} sx={{ height: '100%', ...sx }}>
      {children}
    </SurfaceCard>
  );
}

/* Equal-height card grid (auto-fit: two cards share a row instead of leaving a third column empty); `Span` children take two columns once there is room for three. */
export function CardGrid({ children, min = 380, sx }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`, gap: 2, alignItems: 'stretch', containerType: 'inline-size', ...sx }}>
      {children}
    </Box>
  );
}
export const Span = ({ children, cols = 2 }) => (
  <Box sx={{ minWidth: 0, [`@container (min-width: ${380 * 3 + 32}px)`]: { gridColumn: `span ${cols}` } }}>{children}</Box>
);

/* The page's toolbar: the page title (Space Grotesk, as the launch panel's device heading), its description and its actions.
   The top bar names the device, so the title here says which page this is. */
export function PageHead({ title, question, actions }) {
  return (
    <Box sx={{ mt: 1, mb: 1.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', rowGap: 1 }}>
        <Typography component="h2" sx={{ m: 0, fontFamily: 'var(--mes-font-display)', fontWeight: 700, fontSize: { xs: 19, sm: 22 }, lineHeight: 1.15, letterSpacing: '-0.02em', color: 'text.primary', flex: '1 1 auto', minWidth: 0 }}>{title}</Typography>
        {actions && <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flex: 'none', ml: 'auto', flexWrap: 'wrap', maxWidth: '100%' }}>{actions}</Box>}
      </Box>
      {question && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 980, fontSize: 13 }}>{question}</Typography>}
    </Box>
  );
}

/* Buttons: primary = contained, default = outlined, text = text, danger = contained error. */
export function Btn({ kind, small, children, ...rest }) {
  const p = kind === 'primary' ? { variant: 'contained', color: 'primary' } : kind === 'text' ? { variant: 'text' } : kind === 'danger' ? { variant: 'contained', color: 'error' } : { variant: 'outlined' };
  return <Button size={small ? 'small' : 'medium'} {...p} {...rest}>{children}</Button>;
}

export const MONO = { fontFamily: 'var(--mes-font-mono, "Roboto Mono", ui-monospace, monospace)', fontSize: 12.5 };

/* ariaLabel names an input that has no visible label (table-cell editors); a bare placeholder is used otherwise */
export function TextIn({ label, hint, value, onChange, type = 'text', mono, width, sx, inputProps, ariaLabel, ...rest }) {
  const aria = label ? undefined : ariaLabel || rest.placeholder;
  return (
    <TextField size="small" fullWidth={!width} label={label} helperText={hint} type={type} value={value ?? ''} onChange={onChange}
      InputLabelProps={{ shrink: true }} inputProps={{ ...(mono ? { style: MONO } : {}), ...(aria ? { 'aria-label': aria } : {}), ...inputProps }} sx={{ ...(width ? { width } : {}), ...sx }} {...rest} />
  );
}

/* options: strings, or { value, label } */
export function SelectIn({ label, hint, value, onChange, options = [], blank, width, sx, ariaLabel, ...rest }) {
  return (
    <TextField select size="small" fullWidth={!width} label={label} helperText={hint} value={value ?? ''} onChange={onChange} InputLabelProps={{ shrink: true }}
      SelectProps={!label && ariaLabel ? { SelectDisplayProps: { 'aria-label': ariaLabel } } : undefined} sx={{ ...(width ? { width } : {}), ...sx }} {...rest}>
      {blank && <MenuItem value=""><em>—</em></MenuItem>}
      {options.map(o => { const v = o?.value ?? o; return <MenuItem key={String(v)} value={v}>{o?.label ?? o}</MenuItem>; })}
    </TextField>
  );
}

export function Toggle({ label, checked, onChange, ...rest }) {
  return <FormControlLabel control={<Switch size="small" checked={!!checked} onChange={onChange} {...rest} />} label={label} componentsProps={{ typography: { fontSize: 13 } }} />;
}

export function JsonArea({ value, onChange, minRows = 8, label }) {
  return <TextField multiline fullWidth minRows={minRows} label={label} value={value} onChange={onChange} InputLabelProps={{ shrink: true }} inputProps={{ spellCheck: false, style: MONO }} />;
}

export function FormGrid({ children, min = 200 }) {
  return <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`, gap: 2, alignItems: 'start' }}>{children}</Box>;
}
export const Wide = ({ children }) => <Box sx={{ gridColumn: '1 / -1' }}>{children}</Box>;

/* a caption label above any child (for controls that are not text fields) */
export function Field({ label, children, wide, hint }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, minWidth: 0, ...(wide ? { gridColumn: '1 / -1' } : {}) }}>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      {children}
      {hint && <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>{hint}</Typography>}
    </Box>
  );
}

export function SectionTitle({ children, sx }) {
  return <Typography variant="overline" component="div" color="text.secondary" sx={{ mt: 2, mb: 0.5, display: 'block', ...sx }}>{children}</Typography>;
}

/* kit SegmentedControl with the old { value, label } options shape */
export function Segmented({ value, options, onChange, label }) {
  return <SegmentedControl aria-label={label} size="sm" value={value} onChange={onChange} options={options.map(o => ({ value: o.value, label: o.title ? <span title={o.title}>{o.label}</span> : o.label }))} />;
}

export function Modal({ title, children, onClose, foot, wide }) {
  const id = useId();
  return (
    <Dialog open onClose={onClose} maxWidth={wide ? 'lg' : 'sm'} fullWidth aria-labelledby={id}>
      <DialogTitle id={id}>{title}</DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{children}</DialogContent>
      {foot && <DialogActions sx={{ px: 3, py: 1.5 }}>{foot}</DialogActions>}
    </Dialog>
  );
}

/*
 * The kit's promise dialogs, plus a one-field prompt built on its FormDialog (the kit has confirm and alert,
 * not prompt). Wrap the app once in <DialogsProvider>; then
 *   const confirm = useConfirm();  if (await confirm({ title, body, danger: true })) …
 *   const prompt = usePrompt();    const v = await prompt({ title, label, value });  // null when canceled
 */
const PromptCtx = createContext(null);
export function DialogsProvider({ children }) {
  const [req, setReq] = useState(null);
  const [text, setText] = useState('');
  const api = useMemo(() => o => new Promise(resolve => { setText(o.value ?? ''); setReq({ ...o, resolve }); }), []);
  const close = v => { req?.resolve(v); setReq(null); };
  return (
    <ConfirmProvider>
      <PromptCtx.Provider value={api}>
        {children}
        {req && (
          <FormDialog open title={req.title} subtitle={req.subtitle} submitLabel={req.submitLabel || 'OK'} size={req.multiline ? 'md' : 'xs'}
            onSubmit={() => { const v = text; req.resolve(v); setReq(null); }} onClose={() => close(null)}>
            <TextField autoFocus fullWidth size="small" label={req.label} value={text} onChange={e => setText(e.target.value)}
              helperText={req.hint} multiline={!!req.multiline} minRows={req.multiline ? 8 : undefined}
              inputProps={{ spellCheck: false, style: req.mono || req.multiline ? MONO : undefined }} />
          </FormDialog>
        )}
      </PromptCtx.Provider>
    </ConfirmProvider>
  );
}
export function usePrompt() {
  const p = useContext(PromptCtx);
  if (!p) { throw new Error('usePrompt must be used inside <DialogsProvider>'); }
  return p;
}

export function Errors({ error }) {
  if (!error) { return null; }
  const list = Array.isArray(error.details) && error.details.length
    ? error.details.map(d => (typeof d === 'string' ? d : `${d.path}: ${d.message}`))
    : [error.message];
  return <CalloutBanner tone="error">{list.length === 1 ? list[0] : <Box component="ul" sx={{ m: 0, pl: 2 }}>{list.map((m, i) => <li key={i}>{m}</li>)}</Box>}</CalloutBanner>;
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
  if (!values || values.length < 2) { return <Box component="span" sx={{ display: 'inline-block', width, height }} />; }
  return <KitSparkline data={values} width={width} height={height} fill={false} />;
}

/* ISA-18.2-ish severity bucket from a 1..1000 severity. */
export function Severity({ value }) {
  const v = +value || 0;
  const b = v >= 900 ? 4 : v >= 700 ? 3 : v >= 400 ? 2 : 1;
  const label = ['', 'Low', 'Medium', 'High', 'Critical'][b];
  const tone = ['', 'neutral', 'warning', 'error', 'error'][b];
  return <span title={'Severity ' + v}><Pill tone={tone} variant={b === 4 ? 'solid' : 'soft'} size="sm">{label}</Pill></span>;
}

export const fmtValue = (v, t) => {
  if (v === null || v === undefined) { return '—'; }
  if (Array.isArray(v)) { return '[' + v.slice(0, 8).map(x => fmtValue(x, t)).join(', ') + (v.length > 8 ? ', …' : '') + ']'; }
  if (typeof v === 'number') {
    if (t?.decimals !== undefined) { return v.toFixed(t.decimals); }
    return Number.isInteger(v) ? String(v) : v.toPrecision(6).replace(/\.?0+$/, '');
  }
  if (typeof v === 'boolean') { return v ? 'true' : 'false'; }
  if (typeof v === 'object') { return JSON.stringify(v); }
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

export function download(href) { const a = document.createElement('a'); a.href = url(href); a.download = ''; document.body.appendChild(a); a.click(); a.remove(); }

export function useTick(ms = 1000) { const [, set] = useState(0); useEffect(() => { const t = setInterval(() => set(x => x + 1), ms); return () => clearInterval(t); }, [ms]); }

/* Enterprise systems (meta.app.kind 'enterprise': the SAP simulators) are not devices: no tags, alarms, run state or
   rates in their pages, and outages instead of device faults. */
export const isEnterprise = meta => meta?.app?.kind === 'enterprise';
export const ENTERPRISE_OUTAGES = {
  notRunning: 'Application server stopped', powerOff: 'System down (port closed)', commLoss: 'Network drop (accept, then close)',
  refuse: 'Refuse new connections', latency: 'Slow responses', flap: 'Intermittent network', protocolError: 'Error responses'
};
