/* ────────────────────────────────────────────────────────────────────────────
 * Copias automáticas
 *
 * El histórico vive en localStorage porque es síncrono y no falla sin
 * cobertura. Aquí se guarda, aparte y en otro almacén del navegador
 * (IndexedDB), una copia entera al terminar cada entreno y justo antes de
 * cualquier cosa que pueda llevarse datos por delante: actualizar la app,
 * importar, borrar o recuperar otra copia.
 *
 * No sustituye a descargar el archivo —si se pierde el móvil se pierden las
 * dos—, pero cubre lo que de verdad suele pasar: un toque de más.
 * ──────────────────────────────────────────────────────────────────────── */

export type SnapshotReason = 'entreno' | 'actualizar' | 'importar' | 'borrar' | 'recuperar';

export type SnapshotInfo = {
  /** Momento en que se hizo. Es también su identificador. */
  at: number;
  reason: SnapshotReason;
  sessions: number;
  bytes: number;
};

export const REASON_LABEL: Record<SnapshotReason, string> = {
  entreno: 'Al terminar un entreno',
  actualizar: 'Antes de actualizar la app',
  importar: 'Antes de importar',
  borrar: 'Antes de borrar',
  recuperar: 'Antes de recuperar otra copia',
};

/** Una por día de entreno, siete como mucho; y tres de cada uno de los demás
 *  motivos, que son los que se echan en falta semanas después. */
const KEEP: Record<SnapshotReason, number> = { entreno: 7, actualizar: 3, importar: 3, borrar: 3, recuperar: 3 };

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** Qué copias sobran después de guardar una nueva. */
export function toDrop(list: SnapshotInfo[]): number[] {
  const drop: number[] = [];
  for (const reason of Object.keys(KEEP) as SnapshotReason[]) {
    const own = list.filter((s) => s.reason === reason).sort((a, b) => b.at - a.at);
    const kept: SnapshotInfo[] = [];
    for (const s of own) {
      const repeated = reason === 'entreno' && kept.some((k) => sameDay(k.at, s.at));
      if (repeated || kept.length >= KEEP[reason]) drop.push(s.at);
      else kept.push(s);
    }
  }
  return drop;
}

/* ── IndexedDB ───────────────────────────────────────────────────────────── */

const DB_NAME = 'gym-tracking';
/** El índice va aparte para poder enseñar la lista sin leer cada copia. */
const INDEX = 'indice';
const BODY = 'copias';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('sin IndexedDB'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(INDEX, { keyPath: 'at' });
      req.result.createObjectStore(BODY);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('no se ha podido abrir'));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (tx: IDBTransaction) => IDBRequest<T> | null): Promise<T | null> {
  const db = await open();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction([INDEX, BODY], mode);
      const req = fn(tx);
      tx.oncomplete = () => resolve(req ? req.result : null);
      tx.onerror = () => reject(tx.error ?? new Error('falló la copia'));
      tx.onabort = () => reject(tx.error ?? new Error('copia cancelada'));
    });
  } finally {
    db.close();
  }
}

export async function listSnapshots(): Promise<SnapshotInfo[]> {
  try {
    const list = await run<SnapshotInfo[]>('readonly', (tx) => tx.objectStore(INDEX).getAll());
    return (list ?? []).sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

export async function readSnapshot(at: number): Promise<string | null> {
  try {
    return await run<string>('readonly', (tx) => tx.objectStore(BODY).get(at) as IDBRequest<string>);
  } catch {
    return null;
  }
}

/** Guarda una copia y tira las que sobran. Nunca lanza: que no haya sitio para
 *  la copia no puede impedir guardar el entreno. */
export async function saveSnapshot(reason: SnapshotReason, json: string, sessions: number, at = Date.now()): Promise<boolean> {
  try {
    const info: SnapshotInfo = { at, reason, sessions, bytes: json.length };
    await run('readwrite', (tx) => {
      tx.objectStore(INDEX).put(info);
      tx.objectStore(BODY).put(json, at);
      return null;
    });
    const drop = toDrop(await listSnapshots());
    if (drop.length) {
      await run('readwrite', (tx) => {
        for (const id of drop) {
          tx.objectStore(INDEX).delete(id);
          tx.objectStore(BODY).delete(id);
        }
        return null;
      });
    }
    return true;
  } catch {
    return false;
  }
}

/** Borra todas las copias automáticas. Solo a petición expresa. */
export async function clearSnapshots(): Promise<void> {
  try {
    await run('readwrite', (tx) => {
      tx.objectStore(INDEX).clear();
      tx.objectStore(BODY).clear();
      return null;
    });
  } catch {
    /* no había nada que borrar */
  }
}
