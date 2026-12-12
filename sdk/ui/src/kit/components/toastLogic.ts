/* Pure toast state reducer (kept free of React/MUI so it is unit-tested without a DOM). */
import type { ReactNode } from 'react';

export type ToastKind = 'success' | 'error' | 'warning' | 'info' | 'loading';
export interface ToastAction { label: string; onClick: () => void }
export interface ToastOptions { id?: string; title?: ReactNode; /** ms; 0 keeps it until dismissed. Defaults: 5000 (error 8000, loading sticky). */ duration?: number; action?: ToastAction; dismissible?: boolean }
export interface ToastData extends ToastOptions { id: string; kind: ToastKind; message: ReactNode }
export type ToastReducerAction = { type: 'add'; toast: ToastData } | { type: 'update'; id: string; patch: Partial<ToastData> } | { type: 'remove'; id?: string };
export const MAX_VISIBLE = 5;
const CAP = MAX_VISIBLE + 3;

/** Drops the oldest toasts beyond the cap, but never a sticky loading toast (its later update() would otherwise be a silent no-op). */
export function capToasts(list: ToastData[], cap = CAP): ToastData[] {
  let extra = list.length - cap; if (extra <= 0) return list;
  const out: ToastData[] = [];
  for (const t of list) { if (extra > 0 && t.kind !== 'loading') { extra--; continue; } out.push(t); }
  return out;
}

export function toastReducer(state: ToastData[], a: ToastReducerAction): ToastData[] {
  switch (a.type) {
    case 'add': return capToasts([...state.filter((t) => t.id !== a.toast.id), a.toast]);
    case 'update': return state.map((t) => {
      if (t.id !== a.id) return t;
      const next: ToastData = { ...t, ...a.patch };
      // leaving the loading state: the sticky/undismissible settings of toast.loading must not outlive it unless the patch sets them
      if (t.kind === 'loading' && a.patch.kind && a.patch.kind !== 'loading') {
        if (!('duration' in a.patch)) delete next.duration;
        if (!('dismissible' in a.patch)) delete next.dismissible;
      }
      return next;
    });
    case 'remove': return a.id ? state.filter((t) => t.id !== a.id) : [];
  }
}
