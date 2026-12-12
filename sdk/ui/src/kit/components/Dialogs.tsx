/* Dialogs: PendingButton, ConfirmDialog (danger + typed confirmation), AlertDialog, FormDialog (dirty guard, async submit, error banner),
 * FullScreenDialog, plus the promise-based ConfirmProvider / useConfirm() / useDialogs(). MUI Dialog supplies the focus trap, Esc,
 * focus restore and aria-modal; we add labelling, initial focus, enter semantics and guards. */
import { createContext, useCallback, useContext, useId, useMemo, useReducer, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import Box from '@mui/material@5.18.0/Box';
import Button from '@mui/material@5.18.0/Button';
import type { ButtonProps } from '@mui/material@5.18.0/Button';
import CircularProgress from '@mui/material@5.18.0/CircularProgress';
import Dialog from '@mui/material@5.18.0/Dialog';
import DialogActions from '@mui/material@5.18.0/DialogActions';
import DialogContent from '@mui/material@5.18.0/DialogContent';
import DialogTitle from '@mui/material@5.18.0/DialogTitle';
import TextField from '@mui/material@5.18.0/TextField';
import Typography from '@mui/material@5.18.0/Typography';
import { Icon, IconAction } from './icons';
import type { IconName } from './icons';
import { sv, toStatus } from './hooks';
import type { Tone } from './hooks';
import { emptyQueue, queueReducer } from './dialogQueue';
import type { DialogQueue, QueueAction, QueueItem } from './dialogQueue';

/* ------------------------------------------------------------------ PendingButton */
export interface PendingButtonProps extends Omit<ButtonProps, 'onClick'> {
  /** May return a promise: the button shows a spinner and ignores clicks until it settles. Thrown errors propagate to `onError`. */
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<unknown>;
  /** Force the pending look (e.g. while a parent form submits). */
  pending?: boolean;
  pendingLabel?: ReactNode;
  onError?: (e: unknown) => void;
}
export function PendingButton({ onClick, pending, pendingLabel, onError, children, disabled, startIcon, ...rest }: PendingButtonProps) {
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  const isPending = pending || busy;
  const handle = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (isPending || !onClick) return;
    try {
      const r = onClick(e);
      if (r && typeof (r as Promise<unknown>).then === 'function') { setBusy(true); await r; }
    } catch (err) { if (onError) onError(err); else throw err; }
    finally { if (live.current) setBusy(false); }
  };
  return (
    <Button {...rest} disabled={disabled || isPending} aria-busy={isPending || undefined} onClick={handle}
      startIcon={isPending ? <CircularProgress size={16} color="inherit" thickness={5} aria-hidden /> : startIcon}
      sx={[isPending ? { '&.Mui-disabled': { opacity: 0.85 } } : {}, ...(Array.isArray(rest.sx) ? rest.sx : [rest.sx || {}])] as any}>
      {isPending && pendingLabel ? pendingLabel : children}
    </Button>
  );
}

/* ------------------------------------------------------------------ shared pieces */
function ErrorBanner({ children }: { children: ReactNode }) {
  const c = sv('error');
  return <Box role="alert" sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', p: 1.25, mb: 2, borderRadius: 1, backgroundColor: c.soft, border: `1px solid ${c.border}`, borderLeft: `5px solid ${c.border}`, fontSize: 14 }}><Icon name="error" size={20} color={c.fg} /><div>{children}</div></Box>;
}
function TitleBar({ id, icon, tone, children, onClose, disabled }: { id: string; icon?: IconName; tone?: Tone; children: ReactNode; onClose?: () => void; disabled?: boolean }) {
  const c = tone ? sv(toStatus(tone)) : null;
  return (
    <DialogTitle id={id} component="h2" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, pr: 1.5 }}>
      {icon ? <Box sx={{ display: 'grid', placeItems: 'center', width: 36, height: 36, borderRadius: '50%', flex: 'none', backgroundColor: c ? c.soft : 'var(--mes-bg-table-header)', color: c ? c.fg : 'text.primary' }}><Icon name={icon} size={20} /></Box> : null}
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
      {onClose ? <IconAction icon="close" label="Close dialog" onClick={onClose} disabled={disabled} /> : null}
    </DialogTitle>
  );
}

/* ------------------------------------------------------------------ ConfirmDialog */
export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Typed confirmation: the user must type this exact text (e.g. "DELETE") before the confirm button enables. */
  confirmText?: string;
  /** May be async; on throw the error shows in the dialog and it stays open. */
  onConfirm: () => void | Promise<unknown>;
  onCancel: () => void;
}
export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel = 'Cancel', danger, confirmText, onConfirm, onCancel }: ConfirmDialogProps) {
  const uid = useId();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ok = !confirmText || typed === confirmText;
  const run = async () => {
    if (!ok || busy) return;
    setBusy(true); setError(null);
    try { await onConfirm(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={(_, r) => { if (!busy) onCancel(); }} aria-labelledby={`${uid}-t`} aria-describedby={`${uid}-d`} maxWidth="xs" fullWidth TransitionProps={{ onExited: () => { setTyped(''); setError(null); } }}
      PaperProps={{ role: danger ? 'alertdialog' : 'dialog' }}>
      <TitleBar id={`${uid}-t`} icon={danger ? 'alert-triangle' : 'help'} tone={danger ? 'error' : 'info'}>{title}</TitleBar>
      <DialogContent id={`${uid}-d`}>
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        {body ? <Typography variant="body2" component="div" sx={{ color: 'text.primary' }}>{body}</Typography> : null}
        {confirmText ? (
          <TextField fullWidth autoFocus sx={{ mt: 2 }} label={`Type ${confirmText} to confirm`} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" inputProps={{ 'aria-label': `Type ${confirmText} to confirm`, autoCapitalize: 'off', spellCheck: false }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void run(); } }} />
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Button variant="outlined" onClick={onCancel} disabled={busy} autoFocus={!confirmText && !!danger}>{cancelLabel}</Button>
        <PendingButton variant="contained" color={danger ? 'error' : 'primary'} disabled={!ok} pending={busy} onClick={run} autoFocus={!confirmText && !danger}
          sx={danger ? { backgroundColor: 'var(--mes-status-error-bg)', color: 'var(--mes-status-error-ink)', border: '1px solid var(--mes-status-error-border)', '&:hover': { backgroundColor: 'var(--mes-status-error-bg)', filter: 'brightness(0.92)' } } : undefined}>
          {confirmLabel || (danger ? 'Delete' : 'Confirm')}
        </PendingButton>
      </DialogActions>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ AlertDialog */
export interface AlertDialogProps { open: boolean; title: ReactNode; body?: ReactNode; tone?: 'info' | 'success' | 'warning' | 'error'; okLabel?: string; onClose: () => void }
const ALERT_ICON: Record<string, IconName> = { info: 'info', success: 'check-circle', warning: 'warning', error: 'error' };
export function AlertDialog({ open, title, body, tone = 'info', okLabel = 'OK', onClose }: AlertDialogProps) {
  const uid = useId();
  return (
    <Dialog open={open} onClose={onClose} aria-labelledby={`${uid}-t`} aria-describedby={`${uid}-d`} maxWidth="xs" fullWidth PaperProps={{ role: 'alertdialog' }}>
      <TitleBar id={`${uid}-t`} icon={ALERT_ICON[tone]} tone={tone}>{title}</TitleBar>
      {body ? <DialogContent id={`${uid}-d`}><Typography variant="body2" component="div" sx={{ color: 'text.primary' }}>{body}</Typography></DialogContent> : null}
      <DialogActions sx={{ px: 3, pb: 2 }}><Button variant="contained" onClick={onClose} autoFocus>{okLabel}</Button></DialogActions>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ dirty guard (shared with SlidePanel) */
/** `request()` closes immediately when clean, otherwise opens a "Discard changes?" confirm. Render `node` once. */
export function useDirtyGuard(dirty: boolean | undefined, close: () => void, opts: { title?: string; body?: ReactNode; discardLabel?: string } = {}) {
  const [asking, setAsking] = useState(false);
  const request = useCallback(() => { if (dirty) setAsking(true); else close(); }, [dirty, close]);
  const node = (
    <ConfirmDialog open={asking} danger title={opts.title || 'Discard unsaved changes?'} body={opts.body || 'You have changes that have not been saved. If you close now they will be lost.'} confirmLabel={opts.discardLabel || 'Discard changes'} cancelLabel="Keep editing"
      onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); close(); }} />
  );
  return { request, node, asking };
}

/* ------------------------------------------------------------------ FormDialog */
export interface FormDialogProps {
  open: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Submit handler (Enter in a field also submits). May be async; a thrown Error shows in the banner and keeps the dialog open. On success the dialog calls onClose(). */
  onSubmit: () => void | Promise<unknown>;
  onClose: () => void;
  submitLabel?: string;
  cancelLabel?: string;
  /** Unsaved changes: closing asks for confirmation first. */
  dirty?: boolean;
  submitDisabled?: boolean;
  /** Extra error text from the parent (e.g. server validation). */
  error?: ReactNode;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Extra footer content on the left (e.g. a Delete button). */
  footerStart?: ReactNode;
}
export function FormDialog({ open, title, subtitle, children, onSubmit, onClose, submitLabel = 'Save', cancelLabel = 'Cancel', dirty, submitDisabled, error, size = 'sm', footerStart }: FormDialogProps) {
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const guard = useDirtyGuard(dirty, onClose);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || submitDisabled) return;
    setBusy(true); setErr(null);
    try { await onSubmit(); onClose(); } catch (x) { setErr(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); }
  };
  const banner = error || err;
  return (
    <>
      <Dialog open={open} onClose={() => { if (!busy) guard.request(); }} aria-labelledby={`${uid}-t`} maxWidth={size} fullWidth TransitionProps={{ onExited: () => setErr(null) }}>
        <form onSubmit={submit} noValidate={false}>
          <TitleBar id={`${uid}-t`} onClose={() => guard.request()} disabled={busy}>
            {title}{subtitle ? <Typography variant="caption" color="text.secondary" component="div">{subtitle}</Typography> : null}
          </TitleBar>
          <DialogContent dividers sx={{ pt: 2 }}>
            {banner ? <ErrorBanner>{banner}</ErrorBanner> : null}
            {children}
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 1.5, gap: 1 }}>
            {footerStart ? <Box sx={{ mr: 'auto' }}>{footerStart}</Box> : null}
            <Button variant="outlined" onClick={() => guard.request()} disabled={busy}>{cancelLabel}</Button>
            <PendingButton type="submit" variant="contained" pending={busy} disabled={submitDisabled} pendingLabel="Saving...">{submitLabel}</PendingButton>
          </DialogActions>
        </form>
      </Dialog>
      {guard.node}
    </>
  );
}

/* ------------------------------------------------------------------ FullScreenDialog */
export interface FullScreenDialogProps { open: boolean; title: ReactNode; onClose: () => void; /** Header right side (Save button etc.). */ actions?: ReactNode; children: ReactNode; dirty?: boolean }
export function FullScreenDialog({ open, title, onClose, actions, children, dirty }: FullScreenDialogProps) {
  const uid = useId();
  const paperRef = useRef<HTMLDivElement>(null);
  const guard = useDirtyGuard(dirty, onClose);
  return (
    <>
      <Dialog fullScreen open={open} onClose={() => guard.request()} aria-labelledby={`${uid}-t`}
        PaperProps={{ tabIndex: -1, ref: paperRef } as any} TransitionProps={{ onEntered: () => paperRef.current?.focus({ preventScroll: true }) }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 1, borderBottom: '1px solid var(--mes-divider)', backgroundColor: 'var(--mes-bg-card)', position: 'sticky', top: 0, zIndex: 2 }}>
          <IconAction icon="close" label="Close" onClick={() => guard.request()} />
          <Typography id={`${uid}-t`} variant="h6" component="h2" sx={{ flex: 1, minWidth: 0 }} noWrap>{title}</Typography>
          {actions}
        </Box>
        <Box sx={{ flex: 1, overflow: 'auto', p: { xs: 2, md: 3 }, backgroundColor: 'var(--mes-bg-page)' }}>{children}</Box>
      </Dialog>
      {guard.node}
    </>
  );
}

/* ------------------------------------------------------------------ promise API */
export interface ConfirmOptions { title: ReactNode; body?: ReactNode; danger?: boolean; confirmLabel?: string; cancelLabel?: string; confirmText?: string }
export interface AlertOptions { title: ReactNode; body?: ReactNode; tone?: 'info' | 'success' | 'warning' | 'error'; okLabel?: string }
export interface DialogsApi { confirm: (o: ConfirmOptions) => Promise<boolean>; alert: (o: AlertOptions) => Promise<void> }
const DialogsCtx = createContext<DialogsApi | null>(null);

type ConfirmReq = ConfirmOptions & QueueItem & { resolve: (v: boolean) => void };
type AlertReq = AlertOptions & QueueItem & { resolve: () => void };
let dialogSeq = 0;
export function ConfirmProvider({ children }: { children: ReactNode }) {
  // requests queue (FIFO): a second confirm()/alert() while one is open waits instead of replacing it, so no promise is orphaned
  const [cq, cDispatch] = useReducer(queueReducer as (s: DialogQueue<ConfirmReq>, a: QueueAction<ConfirmReq>) => DialogQueue<ConfirmReq>, emptyQueue<ConfirmReq>());
  const [aq, aDispatch] = useReducer(queueReducer as (s: DialogQueue<AlertReq>, a: QueueAction<AlertReq>) => DialogQueue<AlertReq>, emptyQueue<AlertReq>());
  const api = useMemo<DialogsApi>(() => ({
    confirm: (o) => new Promise<boolean>((resolve) => cDispatch({ type: 'enqueue', item: { ...o, qid: ++dialogSeq, resolve } })),
    alert: (o) => new Promise<void>((resolve) => aDispatch({ type: 'enqueue', item: { ...o, qid: ++dialogSeq, resolve } })),
  }), []);
  const c = cq.active, a = aq.active;
  const settle = (v: boolean) => { if (!c || !c.open) return; c.resolve(v); cDispatch({ type: 'settle', qid: c.qid }); };
  return (
    <DialogsCtx.Provider value={api}>
      {children}
      {c ? <ConfirmDialog key={c.qid} open={c.open} title={c.title} body={c.body} danger={c.danger} confirmLabel={c.confirmLabel} cancelLabel={c.cancelLabel} confirmText={c.confirmText} onConfirm={() => settle(true)} onCancel={() => settle(false)} /> : null}
      {a ? <AlertDialog key={a.qid} open={a.open} title={a.title} body={a.body} tone={a.tone} okLabel={a.okLabel} onClose={() => { if (!a.open) return; a.resolve(); aDispatch({ type: 'settle', qid: a.qid }); }} /> : null}
    </DialogsCtx.Provider>
  );
}
export function useDialogs(): DialogsApi {
  const c = useContext(DialogsCtx);
  if (!c) throw new Error('useDialogs/useConfirm must be used inside <ConfirmProvider>');
  return c;
}
/** `const confirm = useConfirm(); if (await confirm({ title: 'Delete WO-1042?', danger: true })) ...` */
export function useConfirm() { return useDialogs().confirm; }
