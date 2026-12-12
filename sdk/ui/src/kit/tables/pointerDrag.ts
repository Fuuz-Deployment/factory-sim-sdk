/*
 * pointerDrag: window-level pointer drag tracking (column resize, header reorder) with the three ways a drag can end handled in one place.
 * Pure TypeScript (takes the event target, so tests pass a plain EventTarget; components pass `window`).
 *
 *   pointerup      the drag ends normally: onEnd(event, false)
 *   pointercancel  the browser took the pointer over (a touch gesture, an OS interruption): onEnd(event, true), listeners removed, so the move handler
 *                  can never keep steering the column until some later pointerup
 *   dispose()      the owner unmounted mid-drag: listeners removed, onEnd is NOT called (nothing may touch an unmounted table)
 */
export type PointerDragHandle = { dispose: () => void };

export function trackPointerDrag(
  target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>,
  onMove: (e: PointerEvent) => void,
  onEnd: (e: PointerEvent, cancelled: boolean) => void,
): PointerDragHandle {
  let live = true;
  const mv = (e: Event) => { if (live) onMove(e as PointerEvent); };
  const up = (e: Event) => { if (!live) return; dispose(); onEnd(e as PointerEvent, false); };
  const cancel = (e: Event) => { if (!live) return; dispose(); onEnd(e as PointerEvent, true); };
  function dispose() {
    if (!live) return;
    live = false;
    target.removeEventListener('pointermove', mv);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', cancel);
  }
  target.addEventListener('pointermove', mv);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', cancel);
  return { dispose };
}
