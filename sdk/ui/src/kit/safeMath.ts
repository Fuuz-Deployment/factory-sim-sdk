/* Safe replacements for the argument-spread calls that overflow the call stack once the array has more than roughly 120,000 elements
   (RangeError: Maximum call stack size exceeded): Math.min(...a), Math.max(...a), out.push(...big), String.fromCharCode(...bytes),
   [].concat(...arrays), fn.apply(null, big). Found by tools/scaleLab.cjs, the chart QA and the table QA (planPaste at ~120k rows).
   Product code must not spread data-sized or user-sized arrays into a call: use these, or mark a provably tiny fixed-size case with a
   `// small-fixed` comment on the same line (enforced by lints/noSpread.test.ts). NaN entries are skipped; empty input gives
   Infinity / -Infinity like Math.min() / Math.max(). Self-contained (no imports) so any module can import it. */
export function minOf(a: ArrayLike<number>): number { let m = Infinity; for (let i = 0; i < a.length; i++) { const v = a[i]; if (v < m) m = v; } return m; }
export function maxOf(a: ArrayLike<number>): number { let m = -Infinity; for (let i = 0; i < a.length; i++) { const v = a[i]; if (v > m) m = v; } return m; }
/** target.push(...items) without the argument limit. Returns the new length. */
export function pushAll<T>(target: T[], items: ArrayLike<T> | Iterable<T>): number {
  if ('length' in (items as ArrayLike<T>)) { const a = items as ArrayLike<T>; for (let i = 0; i < a.length; i++) target.push(a[i]); } else for (const x of items as Iterable<T>) target.push(x);
  return target.length;
}
/** [].concat(...arrays) without the argument limit. */
export function concatAll<T>(arrays: ArrayLike<ArrayLike<T>>): T[] { const out: T[] = []; for (let i = 0; i < arrays.length; i++) pushAll(out, arrays[i]); return out; }
/** String.fromCharCode(...bytes) without the argument limit (chunked). */
export function bytesToString(bytes: ArrayLike<number>): string { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, Array.prototype.slice.call(bytes, i, i + 8192) as number[]); return s; } // small-fixed: 8192-element chunks
/** Number of nodes (or only leaves) in a tree whose nodes have an optional `children` array. Iterative: deep trees cannot overflow the stack. */
export function countTree(root: { children?: unknown[] } | null | undefined, leavesOnly = false): number {
  if (!root) return 0; let n = 0; const st: { children?: unknown[] }[] = [root];
  while (st.length) { const c = st.pop()!; const k = c.children; if (k && k.length) { if (!leavesOnly) n++; for (let i = 0; i < k.length; i++) st.push(k[i] as { children?: unknown[] }); } else n++; }
  return n;
}
export const countLeaves = (root: { children?: unknown[] } | null | undefined) => countTree(root, true);
export const countNodes = (root: { children?: unknown[] } | null | undefined) => countTree(root, false);
