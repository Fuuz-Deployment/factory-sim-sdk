/* React side of limits.ts: useScaleCheck() for components, <ScaleNotice/> for the small in-component notice. */
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { resolveChartTheme, readableColor, type ChartTheme } from './charts/chartTheme';
import { checkScale, type ScaleResult } from './limits';

/**
 * Call once per component with the size of its data. Returns the ScaleResult (level 'ok' while n <= recommendedMax).
 * Warns once per instance in development and calls `onLimitExceeded` (see limits.ts / LIMITS.md).
 * `effectiveN` lets a component report the part it actually draws or works on.
 */
export function useScaleCheck(componentId: string, n: number, onLimitExceeded?: (r: ScaleResult) => void): ScaleResult {
  const instance = useRef<object>({});
  const cb = useRef(onLimitExceeded);
  cb.current = onLimitExceeded;
  return useMemo(() => checkScale(componentId, n, { instance: instance.current, onLimitExceeded: (r) => cb.current?.(r) }), [componentId, n]);
}

const BASE: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, margin: '2px 0', padding: '1px 8px', borderRadius: 10, fontSize: 11, lineHeight: '16px',
  maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', border: '1px solid',
};

/** Small unobtrusive notice (solid chip, ink >= 4.5:1 on its own fill in light and dark); renders nothing while the data is within the recommended size. */
export function ScaleNotice({ result, style }: { result: ScaleResult; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<ChartTheme>(() => resolveChartTheme(null));
  useLayoutEffect(() => { if (ref.current) setTheme(resolveChartTheme(ref.current)); }, [result.level]);
  if (result.level === 'ok' || !result.notice) return null;
  const hard = result.level === 'above-hard';
  const ink = hard ? readableColor(theme, theme.status.warning, theme.surface, 4.8) : readableColor(theme, theme.text, theme.surface, 7);
  return (
    <div ref={ref} role="note" data-scale-level={result.level} title={result.message} style={{ ...BASE, background: theme.surface, color: ink, borderColor: hard ? ink : theme.divider, fontFamily: theme.font, ...style }}>
      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none' }}><path fill="currentColor" d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 100 20 10 10 0 000-20z" /></svg>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{result.notice}</span>
    </div>
  );
}
