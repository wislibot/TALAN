import {
  OfflineManager,
  type OfflinePack,
  type OfflinePackStatus,
} from '@maplibre/maplibre-react-native';

import { MAP_STYLE_URL } from '../constants';
import type { OfflineRegionDef, OfflineRegionStatus } from '../types';

/**
 * Thin wrapper around MapLibre's native OfflineManager so the React layer never
 * touches the native singleton directly. Each region maps to exactly one
 * offline pack, keyed by `metadata.regionId`.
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

function toRegionStatus(status: OfflinePackStatus): OfflineRegionStatus {
  const complete = status.state === 'complete' || status.percentage >= 100;
  return {
    state: complete ? 'complete' : 'downloading',
    percentage: status.percentage,
    bytes: status.completedResourceSize,
    tileCount: status.completedTileCount,
  };
}

async function findPack(region: OfflineRegionDef): Promise<OfflinePack | undefined> {
  const packs = await OfflineManager.getPacks();
  return packs.find((pack) => pack.metadata?.regionId === region.id);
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
    return (await OfflineManager.getPacks()).length > 0;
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
  return toRegionStatus(await pack.status());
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
  OfflineManager.setTileCountLimit(TILE_COUNT_LIMIT);

  await new Promise<void>((resolve, reject) => {
    OfflineManager.createPack(
      {
        mapStyle: MAP_STYLE_URL,
        bounds: region.bounds,
        minZoom: region.minZoom,
        maxZoom: region.maxZoom,
        metadata: { regionId: region.id, name: region.name },
      },
      (pack, status) => {
        onProgress(toRegionStatus(status));
        if (status.state === 'complete' || status.percentage >= 100) {
          OfflineManager.removeListener(pack.id);
          resolve();
        }
      },
      (pack, error) => {
        OfflineManager.removeListener(pack.id);
        reject(new Error(error.message));
      },
    ).catch(reject);
  });
}

/** Removes a region's offline pack if present. */
export async function deleteRegion(region: OfflineRegionDef): Promise<void> {
  const pack = await findPack(region);
  if (pack) {
    await OfflineManager.deletePack(pack.id);
  }
}
