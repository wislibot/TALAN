import { useCallback, useEffect, useState } from 'react';

import { deleteRegion, downloadRegion, getRegionStatus } from '../lib/offlineManager';
import type { OfflineRegionDef, OfflineRegionStatus } from '../types';

const INITIAL: OfflineRegionStatus = {
  state: 'absent',
  percentage: 0,
  bytes: 0,
  tileCount: 0,
};

export interface OfflineRegionController {
  /** Live status of the region's offline pack. */
  status: OfflineRegionStatus;
  /** True while a download or delete is in flight. */
  busy: boolean;
  /** Last error message, if any. */
  error: string | null;
  /** Download (or re-download) the region. */
  download: () => Promise<void>;
  /** Delete the region's offline pack. */
  remove: () => Promise<void>;
}

/**
 * React binding over {@link downloadRegion}/{@link deleteRegion}: tracks one
 * region's offline pack, exposes its live status (so the UI can show on-device
 * size before and after), and drives the download/delete actions.
 */
export function useOfflineRegion(region: OfflineRegionDef): OfflineRegionController {
  const [status, setStatus] = useState<OfflineRegionStatus>(INITIAL);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getRegionStatus(region));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [region]);

  // Load any existing pack status on mount / region change. The fetch is async,
  // so state is only set after the await — never synchronously in the effect.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const next = await getRegionStatus(region);
        if (!cancelled) {
          setStatus(next);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [region]);

  const download = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      await downloadRegion(region, setStatus);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus((current) => ({ ...current, state: 'error' }));
    } finally {
      setBusy(false);
    }
  }, [region, refresh]);

  const remove = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      await deleteRegion(region);
      setStatus(INITIAL);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [region]);

  return { status, busy, error, download, remove };
}
