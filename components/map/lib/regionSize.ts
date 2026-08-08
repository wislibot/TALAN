/**
 * How big is this region going to be, before you commit to downloading it?
 *
 * Nothing answered that question until now: the offline panel showed bytes only
 * *after* tiles started landing, which is the wrong moment — by then someone is
 * already spending their data allowance at a trailhead on a phone they need to
 * last three days.
 *
 * A pack is two very different things added together, and they behave nothing
 * alike:
 *
 *   • **Tiles** scale with the area and the zoom range. Exact count, approximate
 *     bytes.
 *   • **Shared resources** — the style, the sprite sheet, and the glyph ranges
 *     the style needs — are fetched once and reused by every pack afterwards.
 *     They dominate the first download and cost almost nothing on the second.
 *
 * Measured on device rather than assumed: two packs for different Taiwan trails,
 * one of 12 tiles and one of 10, both reported **17.3 MB**. Identical bytes for
 * different tile counts is the whole story — the tiles were never the expensive
 * part.
 */
import type { BoundingBox } from '../types';

/**
 * Average bytes per vector tile, measured against OpenFreeMap over Taiwan in
 * August 2026 by fetching z10–z14 tiles at three sample points:
 *
 *   Hehuanshan (alpine)   29.1 KB avg   (z10 60.8K → z14 14.7K)
 *   Alishan / Erwanping   34.2 KB avg   (z10 72.7K → z14 27.3K)
 *   Penghu coast          10.4 KB avg   (z10  5.7K → z14 13.2K)
 *
 * 30 KB sits at the top of that range on purpose. An estimate that comes in
 * under the real download is worse than one that comes in over: the first
 * strands somebody mid-download, the second only makes them pause.
 *
 * Note the shape of those numbers — low zooms are *larger* per tile because each
 * covers more ground, but there are 4^z fewer of them, so the tile total is
 * dominated by the highest zoom's count.
 */
const AVERAGE_TILE_BYTES = 30 * 1024;

/**
 * Style, sprites and glyphs — paid once, then shared by every later pack.
 *
 * This is ~98% of a small pack and it is almost entirely **fonts**. The Liberty
 * style asks for three stacks (Noto Sans Regular / Bold / Italic), and each glyph
 * range is a separate file. Measured directly:
 *
 *   Latin      U+0000–00FF    74.8 KB
 *   CJK        U+4E00–4EFF   187.8 KB
 *   CJK        U+4F00–4FFF   201.6 KB
 *   CJK        U+6000–60FF   199.1 KB
 *   Halfwidth  U+FF00–FFFF    86.0 KB
 *
 * CJK Unified Ideographs alone is 82 such ranges. At ~190 KB each across the
 * stacks a style actually renders, that lands at roughly the 17 MB both test
 * packs reported — which is where this figure comes from.
 *
 * A Latin-only region would be far cheaper, so this over-estimates outside Asia.
 * That is the safe direction, and it is the market Talan starts in.
 */
const SHARED_RESOURCE_BYTES = 17 * 1024 * 1024;

/** Web Mercator tile column for a longitude at zoom `z`. */
function tileX(lng: number, z: number): number {
  return Math.floor(((lng + 180) / 360) * 2 ** z);
}

/**
 * Web Mercator tile row for a latitude at zoom `z`.
 *
 * Clamped to ±85.05°, the projection's limit — beyond it the tangent goes to
 * infinity and the row index follows. No trail is up there, but a bad bbox can be.
 */
function tileY(lat: number, z: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const r = (clamped * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

export interface RegionEstimate {
  /** Exact number of tiles the pack will contain. */
  tiles: number;
  /** Approximate bytes for the tiles alone. */
  tileBytes: number;
  /**
   * Approximate bytes for fonts, sprites and the style. Zero when the device
   * already holds them from an earlier download.
   */
  sharedBytes: number;
  /** What this particular download will cost — the sum of the two above. */
  totalBytes: number;
}

export interface EstimateOptions {
  /**
   * True when the device already has at least one offline pack, so fonts and
   * sprites are already stored and this download only pays for tiles.
   */
  sharedAlreadyStored?: boolean;
}

/**
 * Tiles and approximate bytes for a bounding box across a zoom range, inclusive.
 *
 * `[west, south, east, north]`, matching MapLibre's own bounds order.
 */
export function estimateRegion(
  bounds: BoundingBox,
  minZoom: number,
  maxZoom: number,
  { sharedAlreadyStored = false }: EstimateOptions = {}
): RegionEstimate {
  const [west, south, east, north] = bounds;
  let tiles = 0;

  for (let z = Math.max(0, Math.floor(minZoom)); z <= Math.floor(maxZoom); z++) {
    const x1 = tileX(west, z);
    const x2 = tileX(east, z);
    // Latitude runs the other way from the row index: north is the smaller row.
    const y1 = tileY(north, z);
    const y2 = tileY(south, z);
    tiles += (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1);
  }

  const tileBytes = tiles * AVERAGE_TILE_BYTES;
  const sharedBytes = sharedAlreadyStored ? 0 : SHARED_RESOURCE_BYTES;
  return { tiles, tileBytes, sharedBytes, totalBytes: tileBytes + sharedBytes };
}
