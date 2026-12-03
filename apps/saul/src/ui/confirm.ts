/** Explicit, synchronous confirmation for operations that replace or remove saved data. */
export function confirmAction(message: string): boolean {
  return window.confirm(message);
}
