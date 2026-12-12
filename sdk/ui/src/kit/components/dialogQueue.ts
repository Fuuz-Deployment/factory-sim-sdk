/* Pure FIFO for promise dialogs (confirm / alert): a second request while one is open waits its turn instead of replacing it,
 * so every returned promise settles exactly once. Unit-tested without a DOM. */
export interface QueueItem { qid: number }
export interface DialogQueue<T extends QueueItem> { active: (T & { open: boolean }) | null; waiting: T[] }
export type QueueAction<T extends QueueItem> = { type: 'enqueue'; item: T } | { type: 'settle'; qid: number };

export const emptyQueue = <T extends QueueItem>(): DialogQueue<T> => ({ active: null, waiting: [] });

export function queueReducer<T extends QueueItem>(s: DialogQueue<T>, a: QueueAction<T>): DialogQueue<T> {
  if (a.type === 'enqueue') return s.active && s.active.open ? { ...s, waiting: [...s.waiting, a.item] } : { active: { ...a.item, open: true }, waiting: s.waiting };
  // settle: ignore stale / duplicate settles (double click on OK), otherwise advance to the next waiting request or close
  if (!s.active || !s.active.open || s.active.qid !== a.qid) return s;
  if (s.waiting.length) return { active: { ...s.waiting[0], open: true }, waiting: s.waiting.slice(1) };
  return { active: { ...s.active, open: false }, waiting: [] };
}
