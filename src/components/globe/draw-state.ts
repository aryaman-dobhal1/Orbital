/** What the population layer currently draws, for picking and counts. */
export const drawState = {
  /** Reference time (ms) of the two-body pack on the GPU. */
  packT: 0,
  /** Per-object draw state (see lib/catalog/visibility.ts). */
  state: null as Float32Array | null,
  version: 0,
};
