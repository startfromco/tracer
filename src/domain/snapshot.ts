// Snapshots (SOURCE §11.3, ADR-0003): full-page PNGs taken during a Recording.
import type { PageVisitRef } from './page-visits'

/** One Snapshot, stored in `snapshots` (SOURCE §16.1). */
export interface Snapshot {
  id: string
  recordingId: string
  /** The tab's top-level URL when it was taken. */
  url: string
  /** Epoch milliseconds when it was taken. */
  at: number
  /** The Page Visit it was taken during. */
  page?: PageVisitRef
  width: number
  height: number
  /** Another extension's frame blocked a full-page capture, so only the visible area was taken. */
  visibleAreaOnly?: true
  png: Blob
}

/** A Route change reported further than this from the background's clock takes no Snapshot. */
export const ROUTE_CLOCK_SKEW_MS = 60_000

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Width and height from the IHDR chunk, which always comes first; undefined if `bytes` is not a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes.length < 24 || PNG_SIGNATURE.some((byte, i) => bytes[i] !== byte)) return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}
