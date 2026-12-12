/*
 * rowUpdate: persisting a cell edit through a column's `valueSetter` + the table's `processRowUpdate`. Pure TypeScript.
 *
 * Several cells of ONE row can be saved in a row (a row-edit save, a paste or a fill over two setter columns). The setter of the second cell must start
 * from the row the first one produced, not from the row as it was before the batch; otherwise a processRowUpdate that stores the whole row writes the
 * old value of the first cell back. `latest` holds, per row key, the newest row of the running batch.
 */
export type LatestRows<R> = Map<string, R>;

export async function saveWithSetter<R>(
  latest: LatestRows<R> | undefined,
  rowKey: string,
  row: R,
  value: unknown,
  setter: (value: unknown, row: R) => R,
  processRowUpdate: (newRow: R, oldRow: R) => R | void | Promise<R | void>,
): Promise<R> {
  const base = latest?.get(rowKey) ?? row;
  const next = setter(value, base);
  const saved = await processRowUpdate(next, base);
  const result = (saved ?? next) as R;
  latest?.set(rowKey, result);
  return result;
}
