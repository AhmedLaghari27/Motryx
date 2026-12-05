/** Adds the id if missing, removes it if present. Returns a new list, order preserved. */
export function toggleId(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

/** Moves one id a step earlier or later. Returns an equal list at either end. */
export function moveId(list: readonly string[], id: string, step: -1 | 1): string[] {
  const next = [...list];
  const from = next.indexOf(id);
  const to = from + step;
  const other = next[to];
  if (from === -1 || other === undefined) return next;
  next[to] = id;
  next[from] = other;
  return next;
}
