/* ────────────────────────────────────────────────────────────────────────────
 * Formato de las figuras
 *
 * Un gzip con una cabecera JSON y las listas de números detrás, colocadas para
 * que compriman bien: diferencias en vez de valores, y los bytes altos
 * separados de los bajos. Aquí se deshace todo eso.
 * ──────────────────────────────────────────────────────────────────────── */

export type Reader = ReturnType<typeof reader>;

export function reader(raw: ArrayBuffer) {
  const bytes = new Uint8Array(raw);
  const size = new DataView(raw).getUint32(0, true);
  let at = 4 + size;

  return {
    head: JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size))) as unknown,

    /** Diferencias con signo, con los bytes altos aparte. */
    running(n: number, put: (i: number, value: number) => void) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const z = (bytes[at + i] as number) | ((bytes[at + n + i] as number) << 8);
        sum += z & 1 ? -((z + 1) >> 1) : z >> 1;
        put(i, sum);
      }
      at += n * 2;
    },

    /** Diferencias de un byte, que dan la vuelta al pasar de 255. */
    small(n: number, put: (i: number, value: number) => void) {
      let sum = 0;
      for (let i = 0; i < n; i++) put(i, (sum = (sum + (bytes[at + i] as number)) & 255));
      at += n;
    },

    bytes(n: number): Uint8Array {
      at += n;
      return bytes.slice(at - n, at);
    },

    /* Cada índice dice cuánto falta para el vértice más alto visto hasta ahora:
       cero es «el siguiente», que es lo que toca casi siempre. */
    triangles(n: number): Uint32Array {
      const out = new Uint32Array(n * 3);
      let high = 0;
      for (let i = 0; i < n * 3; i++) {
        const back = (bytes[at + i] as number) | ((bytes[at + n * 3 + i] as number) << 8);
        out[i] = high - back;
        if (back === 0) high++;
      }
      at += n * 6;
      return out;
    },
  };
}

/** Descarga un archivo de figura y le quita el gzip. */
export async function fetchPacked(url: string): Promise<ArrayBuffer> {
  const file = await fetch(url);
  if (!file.ok || !file.body) throw new Error(`No se ha podido leer ${url}`);
  return new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
