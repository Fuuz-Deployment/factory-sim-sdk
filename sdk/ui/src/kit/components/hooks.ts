/* Small shared hooks + helpers for the component kit. Internal plumbing: screens normally import the components, not this. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MesStatus } from '../theme/DenseTheme';
import { useMes } from '../theme/DenseTheme';

export const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/** True when the OS asks for reduced motion. Never throws (matchMedia can be missing in sandboxes). */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => { try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } });
  useEffect(() => {
    let mq: MediaQueryList | undefined;
    try { mq = window.matchMedia?.('(prefers-reduced-motion: reduce)'); } catch { return undefined; }
    if (!mq) return undefined;
    const on = () => setReduced(mq!.matches);
    mq.addEventListener?.('change', on);
    return () => mq!.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

/** Controlled/uncontrolled value in one hook. */
export function useControllable<T>(value: T | undefined, defaultValue: T, onChange?: (v: T) => void): [T, (v: T) => void] {
  const [inner, setInner] = useState<T>(defaultValue);
  const controlled = value !== undefined;
  const set = useCallback((v: T) => { if (!controlled) setInner(v); onChange?.(v); }, [controlled, onChange]);
  return [controlled ? (value as T) : inner, set];
}

/** Density-derived pixel sizes (compact 30/32/24, comfortable 40/40/32, touch 56/56/48). */
export function useSizes() {
  const mes = useMes();
  const d = mes.density[mes.densityName];
  return { row: d.rowHeight as number, control: d.controlHeight as number, target: d.minTarget as number, touch: mes.densityName === 'touch', density: mes.densityName };
}

export function safeGet(key: string): string | null { try { return window.localStorage.getItem(key); } catch { return null; } }
export function safeSet(key: string, value: string) { try { window.localStorage.setItem(key, value); } catch { /* storage may be blocked (sandbox, private window) */ } }

import { copyText } from '../clipboard';
export { copyText };

export type Tone = MesStatus | 'success' | 'warn' | 'danger';
/** Maps friendly tone names onto the 10 MES statuses. */
export function toStatus(t: Tone | undefined): MesStatus {
  if (t === 'success') return 'ok';
  if (t === 'warn') return 'warning';
  if (t === 'danger') return 'error';
  return t || 'neutral';
}
/** CSS-variable colors for a status (resolve per theme + mode automatically). */
export const sv = (s: MesStatus) => ({
  fg: `var(--mes-status-${s}-fg)`, bg: `var(--mes-status-${s}-bg)`, border: `var(--mes-status-${s}-border)`,
  ink: `var(--mes-status-${s}-ink)`, soft: `var(--mes-status-${s}-soft)`, graphic: `var(--mes-status-${s}-graphic)`,
});

export const focusRing = { '&:focus-visible': { outline: '3px solid var(--mes-focus)', outlineOffset: 2 } } as const;
export const focusRingInset = { '&:focus-visible': { outline: '3px solid var(--mes-focus)', outlineOffset: -3 } } as const;
export const visuallyHidden = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 } as const;

/** Stable hash of a string to a non-negative int (used for avatar/tag colors). */
export function hashString(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** Tracks element size with ResizeObserver. */
export function useElementSize<T extends HTMLElement>(): [React.RefObject<T>, { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => setSize((s) => (s.width === el.clientWidth && s.height === el.clientHeight ? s : { width: el.clientWidth, height: el.clientHeight }));
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/** Runs `fn` every `ms` while `active`. */
export function useInterval(fn: () => void, ms: number | null) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => { if (ms == null) return undefined; const id = setInterval(() => saved.current(), ms); return () => clearInterval(id); }, [ms]);
}

/** Screen-reader announcement helper: returns [message, announce]; render the message into an aria-live region. */
export function useAnnouncer(): [string, (m: string) => void] {
  const [msg, setMsg] = useState('');
  const announce = useCallback((m: string) => { setMsg(''); setTimeout(() => setMsg(m), 20); }, []);
  return [msg, announce];
}
