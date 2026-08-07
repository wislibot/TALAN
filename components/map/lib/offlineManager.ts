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
  // Generous ceiling so a dense detail box never trips the default tile cap.
  OfflineManager.setTileCountLimit(50000);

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
