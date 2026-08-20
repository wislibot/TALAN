import Mapbox from '@rnmapbox/maps';

import { MAPBOX_STYLE_OUTDOORS } from '../constants';
import type { OfflineRegionDef, OfflineRegionStatus } from '../types';

/**
 * Thin wrapper around the native offline manager so the React layer never touches the
 * native singleton directly. Each region maps to exactly one offline pack.
 *
 * Ported from MapLibre with one structural change worth knowing: **Mapbox keys packs by
 * `name`, not by an opaque id**. `deletePack`, `getPack` and `unsubscribe` all take the
 * name, so the region id goes in as the pack name and `metadata` is now only carried for
 * the human-readable label. That also removes the `getPacks()` scan `findPack` did.
 *
 * Bounds order differs too — Mapbox wants `[[neLng, neLat], [swLng, swLat]]` where the
 * app stores `[west, south, east, north]`. `toMapboxBounds` is the one place that
 * converts, and getting it wrong downloads the wrong side of the planet in silence.
 */

const ABSENT: OfflineRegionStatus = {
  state: 'absent',
  percentage: 0,
  bytes: 0,
  tileCount: 0,
};

/**
 * Ceiling on tiles in a single pack. MapLibre's own default is 6,000, which a
 * dense detail box trips easily.
 *
 * This is not a size the app should ever actually approach. At the ~30 KB/tile
 * measured in `regionSize.ts` it works out to roughly 1.4 GB, and it exists as a
 * backstop against a runaway bounding box rather than as a budget — for scale,
 * the whole of Taiwan at z10–14 is ~31,000 tiles (~900 MB), and a single trail
 * with a kilometre of padding is between 9 and 130.
 *
 * Anything approaching this number means the region is wrong, not that the user
 * wants a gigabyte. `estimateRegion()` is what should stop them first, with a
 * number they can see, rather than letting the native layer refuse silently.
 */
export const TILE_COUNT_LIMIT = 50000;

/** Human-readable byte size, e.g. `0 B`, `512 KB`, `12.3 MB`. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'] as const;
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  const rounded = exponent === 0 ? value : Math.round(value * 10) / 10;
  return `${rounded} ${units[exponent]}`;
}

/** `[west, south, east, north]` to Mapbox's `[[neLng, neLat], [swLng, swLat]]`. */
function toMapboxBounds(
  bounds: OfflineRegionDef['bounds'],
): [GeoJSON.Position, GeoJSON.Position] {
  const [west, south, east, north] = bounds;
  return [
    [east, north],
    [west, south],
  ];
}

interface PackStatus {
  state: string | number;
  percentage: number;
  completedResourceSize: number;
  completedTileCount: number;
}

function toRegionStatus(status: PackStatus): OfflineRegionStatus {
  // Mapbox reports state as a numeric enum (2 = complete) where MapLibre used a string,
  // so the percentage is the reliable half of this test rather than the belt-and-braces
  // half it used to be.
  const complete = status.state === 'complete' || status.state === 2 || status.percentage >= 100;
  return {
    state: complete ? 'complete' : 'downloading',
    percentage: status.percentage,
    bytes: status.completedResourceSize,
    tileCount: status.completedTileCount,
  };
}

/** Packs are named by region id, so this is a direct lookup rather than a scan. */
function findPack(region: OfflineRegionDef) {
  return Mapbox.offlineManager.getPack(region.id);
}

/**
 * Does the device already hold any offline pack?
 *
 * Used to decide whether a size estimate should include the shared fonts and
 * sprites. They are fetched once and reused, so the first download is ~17 MB and
 * the next one is a rounding error — quoting the full figure every time would
 * scare people off downloads that are effectively free.
 */
export async function hasAnyPack(): Promise<boolean> {
  try {
    return (await Mapbox.offlineManager.getPacks()).length > 0;
  } catch {
    // Unknown. Assume not, so the estimate errs high rather than low.
    return false;
  }
}

/** Current on-device status for a region, or an `absent` snapshot. */
export async function getRegionStatus(region: OfflineRegionDef): Promise<OfflineRegionStatus> {
  const pack = await findPack(region);
  if (!pack) {
    return ABSENT;
  }
  return toRegionStatus((await pack.status()) as unknown as PackStatus);
}

/**
 * Downloads a region for offline use, reporting progress until the pack is
 * complete. Any existing pack for the region is removed first so MapLibre does
 * not reject a duplicate. Resolves once the download finishes.
 */
export async function downloadRegion(
  region: OfflineRegionDef,
  onProgress: (status: OfflineRegionStatus) => void,
): Promise<void> {
  await deleteRegion(region);
  Mapbox.offlineManager.setTileCountLimit(TILE_COUNT_LIMIT);

  await new Promise<void>((resolve, reject) => {
    Mapbox.offlineManager
      .createPack(
        {
          name: region.id,
          styleURL: MAPBOX_STYLE_OUTDOORS,
          bounds: toMapboxBounds(region.bounds),
          minZoom: region.minZoom,
          maxZoom: region.maxZoom,
          metadata: { name: region.name },
        },
        (pack, status) => {
          const next = toRegionStatus(status as unknown as PackStatus);
          onProgress(next);
          if (next.state === 'complete') {
            Mapbox.offlineManager.unsubscribe(pack.name);
            resolve();
          }
        },
        (pack, error) => {
          Mapbox.offlineManager.unsubscribe(pack.name);
          reject(new Error(String(error?.message ?? error)));
        },
      )
      .catch(reject);
  });
}

/** Removes a region's offline pack if present. */
export async function deleteRegion(region: OfflineRegionDef): Promise<void> {
  const pack = await findPack(region);
  if (pack) {
    await Mapbox.offlineManager.deletePack(region.id);
  }
}

/**
 * Throw away everything MapLibre cached just from being looked at.
 *
 * There are two caches, and only one of them is the one the download button
 * fills. The **ambient** cache holds every tile the map has ever rendered,
 * automatically, whether or not anyone asked for it. Deleting a pack does not
 * touch it — MapLibre only removes what that pack uniquely owned.
 *
 * That is why deleting an offline map can appear to change nothing: the tiles
 * were already cached from panning around the trail before the download, and
 * they stay cached afterwards. Measured on a real device: a database holding 14
 * tiles across two packs also held 8 ambient tiles nobody had asked for.
 *
 * Two consequences worth being clear about:
 *
 *   • For **testing**, an offline check is meaningless without calling this
 *     first. Otherwise the map renders from tiles the pack never provided.
 *   • For **users**, ambient caching quietly makes unprepared areas work — until
 *     it evicts them, because it is a bounded LRU. A safety app cannot let that
 *     masquerade as being ready. Only a downloaded pack is a promise.
 */
export async function clearAmbientCache(): Promise<void> {
  await Mapbox.offlineManager.clearAmbientCache();
}

/**
 * Cap the ambient cache so its behaviour is at least predictable.
 *
 * Left unset it grows to MapLibre's own default and evicts on its own schedule,
 * which makes "does this area work offline?" unanswerable. Small on purpose:
 * this cache is a convenience, and downloaded packs are what the app actually
 * stands behind.
 */
export async function setAmbientCacheLimit(bytes: number): Promise<void> {
  await Mapbox.offlineManager.setMaximumAmbientCacheSize(bytes);
}
