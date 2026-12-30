/* Avisos breves. Se piden desde cualquier sitio con `toast('…')` y los pinta
   un único componente, así que ninguna pantalla tiene que pasarlos de mano en
   mano. Solo hay uno a la vez: el nuevo sustituye al anterior. */

export type ToastAction = { label: string; run: () => void };
export type ToastItem = { id: number; text: string; action?: ToastAction };

let current: ToastItem | null = null;
let seq = 0;
const listeners = new Set<() => void>();

function set(next: ToastItem | null) {
  current = next;
  for (const l of listeners) l();
}

export function toast(text: string, action?: ToastAction): void {
  seq += 1;
  set({ id: seq, text, ...(action ? { action } : {}) });
}

export function dismissToast(id: number): void {
  if (current?.id === id) set(null);
}

export function getToast(): ToastItem | null {
  return current;
}

export function subscribeToast(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
