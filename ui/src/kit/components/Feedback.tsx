/* Feedback: Toast system (ToastProvider + useToast), InlineStatus, EmptyState, ErrorState, Skeleton helpers, LoadingState,
 * ProgressBar, ProgressRing, Spinner, BusyOverlay. */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import Typography from '@mui/material@5.18.0/Typography';
import type { SxProps, Theme } from '@mui/material@5.18.0/styles';
import { Icon, IconAction } from './icons';
import type { IconName } from './icons';
import { focusRing, sv, toStatus, useReducedMotion, useSizes } from './hooks';
import type { Tone } from './hooks';
import { MAX_VISIBLE, toastReducer } from './toastLogic';
import type { ToastData, ToastKind, ToastOptions } from './toastLogic';

/* ------------------------------------------------------------------ Toasts */
export type { ToastAction, ToastData, ToastKind, ToastOptions } from './toastLogic';
export interface ToastApi {
  (message: ReactNode, opts?: ToastOptions & { kind?: ToastKind }): string;
  success: (message: ReactNode, opts?: ToastOptions) => string;
  error: (message: ReactNode, opts?: ToastOptions) => string;
  warning: (message: ReactNode, opts?: ToastOptions) => string;
  info: (message: ReactNode, opts?: ToastOptions) => string;
  /** Sticky spinner toast; resolve it with toast.update(id, {...}) or toast.promise. */
  loading: (message: ReactNode, opts?: ToastOptions) => string;
  update: (id: string, patch: Partial<Omit<ToastData, 'id'>>) => void;
  dismiss: (id?: string) => void;
  /** Shows `loading`, then success/error when the promise settles. Returns the original promise (rethrows on error). */
  promise: <T>(p: Promise<T>, msgs: { loading: ReactNode; success: ReactNode | ((v: T) => ReactNode); error: ReactNode | ((e: unknown) => ReactNode) }, opts?: ToastOptions) => Promise<T>;
}
const ToastCtx = createContext<ToastApi | null>(null);
let seq = 0;

export function ToastProvider({ children, position = 'bottom-right' }: { children: ReactNode; position?: 'bottom-right' | 'bottom-left' | 'top-right' | 'bottom-center' }) {
  const [toasts, dispatch] = useReducer(toastReducer, []);
  const api = useMemo<ToastApi>(() => {
    const add = (message: ReactNode, kind: ToastKind, opts: ToastOptions = {}) => {
      const id = opts.id || `t${++seq}`;
      dispatch({ type: 'add', toast: { ...opts, id, kind, message } });
      return id;
    };
    const fn = ((message: ReactNode, opts: ToastOptions & { kind?: ToastKind } = {}) => add(message, opts.kind || 'info', opts)) as ToastApi;
    fn.success = (m, o) => add(m, 'success', o); fn.error = (m, o) => add(m, 'error', o); fn.warning = (m, o) => add(m, 'warning', o); fn.info = (m, o) => add(m, 'info', o);
    fn.loading = (m, o) => add(m, 'loading', { duration: 0, dismissible: false, ...o });
    fn.update = (id, patch) => dispatch({ type: 'update', id, patch });
    fn.dismiss = (id) => dispatch({ type: 'remove', id });
    fn.promise = (p, msgs, opts) => {
      const id = add(msgs.loading, 'loading', { duration: 0, dismissible: false, ...opts });
      p.then((v) => dispatch({ type: 'update', id, patch: { kind: 'success', message: typeof msgs.success === 'function' ? (msgs.success as any)(v) : msgs.success, duration: opts?.duration ?? 4000, dismissible: true } }),
        (e) => dispatch({ type: 'update', id, patch: { kind: 'error', message: typeof msgs.error === 'function' ? (msgs.error as any)(e) : msgs.error, duration: opts?.duration ?? 8000, dismissible: true } }));
      return p;
    };
    return fn;
  }, []);
  const visible = toasts.slice(-MAX_VISIBLE);
  const hidden = toasts.length - visible.length;
  const pos = position === 'top-right' ? { top: 16, right: 16 } : position === 'bottom-left' ? { bottom: 16, left: 16 } : position === 'bottom-center' ? { bottom: 16, left: '50%', transform: 'translateX(-50%)' } : { bottom: 16, right: 16 };
  const errors = visible.filter((t) => t.kind === 'error');
  const others = visible.filter((t) => t.kind !== 'error');
  const list = (items: ToastData[], label: string, live: 'polite' | 'assertive') => (
    <Box role={live === 'assertive' ? 'alert' : 'status'} aria-live={live} aria-label={label} aria-relevant="additions text" sx={{ display: 'flex', flexDirection: position.startsWith('top') ? 'column' : 'column-reverse', gap: 1, alignItems: 'stretch' }}>
      {[...items].reverse().map((t) => <ToastItem key={t.id} toast={t} onClose={() => dispatch({ type: 'remove', id: t.id })} />)}
    </Box>
  );
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <Box component="section" aria-label="Notifications" sx={{ position: 'fixed', zIndex: 'var(--mes-z-snackbar)' as any, width: 'min(400px, calc(100vw - 32px))', display: 'flex', flexDirection: position.startsWith('top') ? 'column' : 'column-reverse', gap: 1, pointerEvents: 'none', ...pos, '& > *': { pointerEvents: 'auto' } }}>
        {list(others, 'Status messages', 'polite')}
        {list(errors, 'Error messages', 'assertive')}
        {hidden > 0 ? <Typography variant="caption" sx={{ textAlign: 'center', color: 'text.secondary', backgroundColor: 'var(--mes-bg-raised)', border: '1px solid var(--mes-divider)', borderRadius: 999, py: 0.25 }}>+{hidden} older</Typography> : null}
      </Box>
    </ToastCtx.Provider>
  );
}

export function useToast(): ToastApi {
  const c = useContext(ToastCtx);
  if (!c) throw new Error('useToast must be used inside <ToastProvider>');
  return c;
}

const TOAST_ICON: Record<ToastKind, IconName> = { success: 'check-circle', error: 'error', warning: 'warning', info: 'info', loading: 'refresh' };
const TOAST_STATUS = { success: 'ok', error: 'error', warning: 'warning', info: 'info', loading: 'info' } as const;

function ToastItem({ toast, onClose }: { toast: ToastData; onClose: () => void }) {
  const reduced = useReducedMotion();
  const duration = toast.duration ?? (toast.kind === 'error' ? 8000 : toast.kind === 'loading' ? 0 : 5000);
  const [paused, setPaused] = useState(false);
  const remaining = useRef(duration);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const closeRef = useRef(onClose); closeRef.current = onClose;
  // restart the clock when the toast changes shape (loading -> success)
  useEffect(() => { remaining.current = duration; }, [duration, toast.kind]);
  useEffect(() => {
    clearTimeout(timer.current);
    if (!duration || paused) return undefined;
    started.current = Date.now();
    timer.current = setTimeout(() => closeRef.current(), remaining.current);
    return () => { clearTimeout(timer.current); remaining.current = Math.max(400, remaining.current - (Date.now() - started.current)); };
  }, [duration, paused, toast.kind]);
  const c = sv(TOAST_STATUS[toast.kind]);
  const { touch } = useSizes();
  const dismissible = toast.dismissible !== false;
  return (
    <Box className="fz-enter" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setPaused(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && dismissible) { e.stopPropagation(); onClose(); } }}
      sx={{ position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'flex-start', gap: 1.25, p: 1.5, pr: dismissible ? 0.75 : 1.5, backgroundColor: 'var(--mes-bg-raised)', color: 'text.primary', border: '1px solid', borderColor: c.border, borderLeft: `6px solid ${c.border}`, borderRadius: 'var(--mes-radius-card)', boxShadow: 'var(--mes-lift-2)', minHeight: touch ? 64 : 48 }}>
      <Box sx={{ color: c.fg, display: 'flex', pt: '1px' }}>
        {toast.kind === 'loading' ? <Spinner size={20} /> : <Icon name={TOAST_ICON[toast.kind]} size={22} />}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {toast.title ? <Typography variant="subtitle2">{toast.title}</Typography> : null}
        <Typography variant="body2" component="div">{toast.message}</Typography>
      </Box>
      {toast.action ? <Button size="small" onClick={() => { toast.action!.onClick(); onClose(); }} sx={{ flex: 'none', alignSelf: 'center', color: 'var(--mes-primary-text)', fontWeight: 700 }}>{toast.action.label}</Button> : null}
      {dismissible ? <IconAction icon="close" label="Dismiss notification" size="small" iconSize={16} onClick={onClose} sx={{ flex: 'none' }} /> : null}
      {duration > 0 && !reduced ? <Box aria-hidden sx={{ position: 'absolute', left: 0, bottom: 0, height: 3, width: '100%', backgroundColor: c.graphic, opacity: 0.55, transformOrigin: 'left', animation: `fz-toast-bar ${duration}ms linear forwards`, animationPlayState: paused ? 'paused' : 'running', '@keyframes fz-toast-bar': { from: { transform: 'scaleX(1)' }, to: { transform: 'scaleX(0)' } } }} /> : null}
    </Box>
  );
}

/* ------------------------------------------------------------------ InlineStatus */
export function InlineStatus({ tone = 'info', children, loading, icon, sx }: { tone?: Tone; children: ReactNode; loading?: boolean; icon?: IconName; sx?: SxProps<Theme> }) {
  const s = toStatus(tone);
  const c = sv(s);
  const ic: IconName = icon || (s === 'ok' ? 'check-circle' : s === 'error' ? 'error' : s === 'warning' ? 'warning' : 'info');
  return (
    <Box role={s === 'error' ? 'alert' : 'status'} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, color: c.fg, fontSize: 13, fontWeight: 500, ...(sx as object) }}>
      {loading ? <Spinner size={16} /> : <Icon name={ic} size={16} />}<span>{children}</span>
    </Box>
  );
}

/* ------------------------------------------------------------------ Empty / Error */
export type EmptyVariant = 'empty' | 'search' | 'inbox' | 'data' | 'error';
function Illustration({ variant }: { variant: EmptyVariant }) {
  const stroke = 'var(--mes-border-strong)', fill = 'var(--mes-bg-table-header)', accent = variant === 'error' ? 'var(--mes-status-error-graphic)' : 'var(--mes-primary-graphic)';
  return (
    <svg width="132" height="104" viewBox="0 0 132 104" aria-hidden focusable="false">
      <ellipse cx="66" cy="94" rx="46" ry="6" fill={stroke} opacity="0.25" />
      {variant === 'search' ? (<>
        <rect x="20" y="14" width="76" height="62" rx="6" fill={fill} stroke={stroke} strokeWidth="2" />
        <path d="M32 30h40M32 42h52M32 54h30" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
        <circle cx="90" cy="64" r="16" fill="var(--mes-bg-card)" stroke={accent} strokeWidth="4" /><path d="M102 76l14 14" stroke={accent} strokeWidth="5" strokeLinecap="round" />
      </>) : variant === 'inbox' ? (<>
        <path d="M22 54l14-30h60l14 30v28a4 4 0 01-4 4H26a4 4 0 01-4-4V54z" fill={fill} stroke={stroke} strokeWidth="2" strokeLinejoin="round" />
        <path d="M22 54h28a16 16 0 0032 0h28" fill="none" stroke={stroke} strokeWidth="2" /><path d="M66 12v22M58 26l8 8 8-8" stroke={accent} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </>) : variant === 'data' ? (<>
        <rect x="18" y="62" width="18" height="24" rx="2" fill={fill} stroke={stroke} strokeWidth="2" /><rect x="44" y="44" width="18" height="42" rx="2" fill={fill} stroke={stroke} strokeWidth="2" />
        <rect x="70" y="28" width="18" height="58" rx="2" fill={fill} stroke={stroke} strokeWidth="2" strokeDasharray="4 3" /><path d="M96 24l12-12M96 12l12 12" stroke={accent} strokeWidth="4" strokeLinecap="round" />
      </>) : variant === 'error' ? (<>
        <path d="M66 12l48 76H18L66 12z" fill={fill} stroke={stroke} strokeWidth="2" strokeLinejoin="round" /><path d="M66 38v26" stroke={accent} strokeWidth="6" strokeLinecap="round" /><circle cx="66" cy="76" r="3.5" fill={accent} />
      </>) : (<>
        <rect x="26" y="20" width="80" height="64" rx="6" fill={fill} stroke={stroke} strokeWidth="2" /><path d="M26 38h80" stroke={stroke} strokeWidth="2" />
        <circle cx="36" cy="29" r="2.5" fill={stroke} /><circle cx="45" cy="29" r="2.5" fill={stroke} /><path d="M46 62h40" stroke={stroke} strokeWidth="3" strokeLinecap="round" strokeDasharray="1 8" /><path d="M66 50v24M54 62h24" stroke={accent} strokeWidth="4" strokeLinecap="round" />
      </>)}
    </svg>
  );
}
export interface EmptyStateProps { title: ReactNode; description?: ReactNode; variant?: EmptyVariant; action?: { label: string; onClick: () => void; icon?: IconName }; secondaryAction?: { label: string; onClick: () => void }; compact?: boolean; sx?: SxProps<Theme> }
export function EmptyState({ title, description, variant = 'empty', action, secondaryAction, compact, sx }: EmptyStateProps) {
  return (
    <Box role="status" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1, py: compact ? 3 : 6, px: 2, ...(sx as object) }}>
      {compact ? null : <Illustration variant={variant} />}
      <Typography variant="h6" component="h3">{title}</Typography>
      {description ? <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420 }}>{description}</Typography> : null}
      {action || secondaryAction ? (
        <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
          {action ? <Button variant="contained" onClick={action.onClick} startIcon={action.icon ? <Icon name={action.icon} size={18} /> : undefined}>{action.label}</Button> : null}
          {secondaryAction ? <Button variant="outlined" onClick={secondaryAction.onClick}>{secondaryAction.label}</Button> : null}
        </Box>
      ) : null}
    </Box>
  );
}
export function ErrorState({ title = 'Something went wrong', message, details, onRetry, retryLabel = 'Try again', compact, sx }: { title?: ReactNode; message?: ReactNode; details?: string; onRetry?: () => void; retryLabel?: string; compact?: boolean; sx?: SxProps<Theme> }) {
  return (
    <Box role="alert" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1, py: compact ? 3 : 6, px: 2, ...(sx as object) }}>
      {compact ? <Icon name="error" size={32} color="var(--mes-status-error-fg)" /> : <Illustration variant="error" />}
      <Typography variant="h6" component="h3">{title}</Typography>
      {message ? <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 460 }}>{message}</Typography> : null}
      {details ? <Box component="details" sx={{ maxWidth: 520, textAlign: 'left', fontSize: 12, color: 'text.secondary' }}><summary style={{ cursor: 'pointer', minHeight: 48, display: 'flex', alignItems: 'center' }}>Technical details</summary><Box component="pre" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'var(--mes-font-mono)', mt: 0.5 }}>{details}</Box></Box> : null}
      {onRetry ? <Button variant="contained" onClick={onRetry} startIcon={<Icon name="refresh" size={18} />} sx={{ mt: 1 }}>{retryLabel}</Button> : null}
    </Box>
  );
}

/* ------------------------------------------------------------------ Skeletons + Spinner + loading */
export function Skeleton({ width = '100%', height = 14, circle, sx }: { width?: number | string; height?: number | string; circle?: boolean; sx?: SxProps<Theme> }) {
  return <Box className="fz-skeleton" aria-hidden sx={{ width: circle ? height : width, height, borderRadius: circle ? '50%' : undefined, flex: 'none', ...(sx as object) }} />;
}
export function SkeletonText({ lines = 3, lastWidth = '60%', gap = 1 }: { lines?: number; lastWidth?: string; gap?: number }) {
  return <Box role="status" aria-label="Loading" sx={{ display: 'grid', gap }}>{Array.from({ length: lines }, (_, i) => <Skeleton key={i} width={i === lines - 1 && lines > 1 ? lastWidth : '100%'} />)}</Box>;
}
export function SkeletonTable({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  const { row } = useSizes();
  return (
    <Box role="status" aria-label="Loading table" sx={{ border: '1px solid var(--mes-divider)', borderRadius: 'var(--mes-radius-card)', overflow: 'hidden', backgroundColor: 'var(--mes-bg-card)' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 2, px: 1.5, height: row, alignItems: 'center', backgroundColor: 'var(--mes-bg-table-header)' }}>{Array.from({ length: columns }, (_, c) => <Skeleton key={c} height={10} width="50%" />)}</Box>
      {Array.from({ length: rows }, (_, r) => <Box key={r} sx={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 2, px: 1.5, height: row, alignItems: 'center', borderTop: '1px solid var(--mes-divider)' }}>{Array.from({ length: columns }, (_, c) => <Skeleton key={c} height={12} width={`${55 + ((r * 7 + c * 13) % 40)}%`} />)}</Box>)}
    </Box>
  );
}
export function Spinner({ size = 24, label, color = 'currentColor' }: { size?: number; label?: string; color?: string }) {
  return (
    <Box component="span" role={label ? 'status' : undefined} aria-label={label} sx={{ display: 'inline-flex', color }}>
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false" style={{ animation: 'fz-spin 0.9s linear infinite' }}>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" opacity="0.2" /><path d="M21 12a9 9 0 00-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </Box>
  );
}
export function LoadingState({ label = 'Loading...', variant = 'spinner', minHeight = 160 }: { label?: string; variant?: 'spinner' | 'skeleton'; minHeight?: number }) {
  return variant === 'skeleton' ? <Box sx={{ minHeight }}><SkeletonText lines={4} /></Box> : (
    <Box role="status" sx={{ minHeight, display: 'grid', placeItems: 'center', alignContent: 'center', gap: 1.5, color: 'text.secondary' }}><Spinner size={32} color="var(--mes-primary-graphic)" /><Typography variant="body2">{label}</Typography></Box>
  );
}

/* ------------------------------------------------------------------ Progress */
export interface ProgressBarProps { /** 0-100. Omit for indeterminate. */ value?: number; label?: ReactNode; showValue?: boolean; tone?: Tone; height?: number; 'aria-label'?: string }
export function ProgressBar({ value, label, showValue, tone, height = 8, ...rest }: ProgressBarProps) {
  const det = value != null;
  const v = det ? Math.max(0, Math.min(100, value!)) : 0;
  const color = tone ? sv(toStatus(tone)).graphic : 'var(--mes-primary-graphic)';
  return (
    <Box sx={{ width: '100%' }}>
      {label || showValue ? <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}><Typography variant="caption" sx={{ fontWeight: 500 }}>{label}</Typography>{showValue && det ? <Typography variant="caption" color="text.secondary">{Math.round(v)}%</Typography> : null}</Box> : null}
      <Box role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={det ? Math.round(v) : undefined} aria-label={rest['aria-label'] || (typeof label === 'string' ? label : 'Progress')}
        sx={{ position: 'relative', height, borderRadius: height, overflow: 'hidden', backgroundColor: 'var(--mes-divider)' }}>
        <Box sx={det ? { height: '100%', width: `${v}%`, backgroundColor: color, borderRadius: height, transition: 'width var(--mes-dur-slow) var(--mes-ease)' } : { position: 'absolute', top: 0, bottom: 0, width: '40%', backgroundColor: color, borderRadius: height, animation: 'fz-indeterminate 1.4s var(--mes-ease) infinite', '@keyframes fz-indeterminate': { '0%': { left: '-40%' }, '100%': { left: '100%' } } }} />
      </Box>
    </Box>
  );
}
export function ProgressRing({ value, size = 64, thickness = 6, tone, label, children }: { value: number; size?: number; thickness?: number; tone?: Tone; label?: string; children?: ReactNode }) {
  const v = Math.max(0, Math.min(100, value));
  const r = (size - thickness) / 2, circ = 2 * Math.PI * r;
  const color = tone ? sv(toStatus(tone)).graphic : 'var(--mes-primary-graphic)';
  return (
    <Box role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label || 'Progress'} sx={{ position: 'relative', width: size, height: size, display: 'inline-grid', placeItems: 'center', flex: 'none' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ position: 'absolute', transform: 'rotate(-90deg)' }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--mes-divider)" strokeWidth={thickness} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={thickness} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - v / 100)} style={{ transition: 'stroke-dashoffset var(--mes-dur-slow) var(--mes-ease)' }} />
      </svg>
      <Box sx={{ position: 'relative', fontSize: size * 0.24, fontWeight: 600 }}>{children ?? `${Math.round(v)}%`}</Box>
    </Box>
  );
}

/** Covers `children` with a scrim + spinner while `busy`; the content is made inert (no focus, no clicks) so nothing double-submits. */
export function BusyOverlay({ busy, label = 'Working...', children, sx }: { busy: boolean; label?: string; children: ReactNode; sx?: SxProps<Theme> }) {
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = inner.current; if (!el) return; if (busy) el.setAttribute('inert', ''); else el.removeAttribute('inert'); }, [busy]);
  return (
    <Box sx={{ position: 'relative', ...(sx as object) }} aria-busy={busy || undefined}>
      <div ref={inner} style={{ opacity: busy ? 0.45 : 1, transition: 'opacity var(--mes-dur-base) var(--mes-ease)' }}>{children}</div>
      {busy ? <Box role="status" sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', alignContent: 'center', gap: 1, backgroundColor: 'var(--mes-bg-scrim)', borderRadius: 'inherit', zIndex: 2, color: '#fff' }}><Spinner size={36} /><Typography variant="body2" sx={{ color: '#fff', fontWeight: 600 }}>{label}</Typography></Box> : null}
    </Box>
  );
}
