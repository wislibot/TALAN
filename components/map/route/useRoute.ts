import { useMemo } from 'react';

import type { RouteTrack } from '../types';
import { parseGpx } from './gpx';

/**
 * A route to show on the map: its identity plus the raw GPX document as a
 * string. Kept as a string (rather than a file path) so it ships in the JS
 * bundle and needs no native file-system module — it works fully offline.
 */
export interface RouteSource {
  id: string;
  name: string;
  gpx: string;
}

export interface RouteState {
  /** The parsed route, or null if the GPX could not be parsed. */
  track: RouteTrack | null;
  /** Parse error message, if any. */
  error: string | null;
}

/**
 * Parses a {@link RouteSource}'s GPX into a {@link RouteTrack}. Parsing is
 * synchronous and cheap, so it's memoised on the source rather than run in an
 * effect.
 */
export function useRoute(source: RouteSource): RouteState {
  return useMemo<RouteState>(() => {
    try {
      const track = parseGpx(source.gpx, { id: source.id, name: source.name });
      return { track, error: null };
    } catch (e) {
      return { track: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [source]);
}

/**
 * Parses a list of {@link RouteSource}s into {@link RouteTrack}s for a picker.
 * Sources that fail to parse are skipped (rather than breaking the whole list).
 */
export function useRouteList(sources: RouteSource[]): RouteTrack[] {
  return useMemo<RouteTrack[]>(() => {
    const tracks: RouteTrack[] = [];
    for (const source of sources) {
      try {
        tracks.push(parseGpx(source.gpx, { id: source.id, name: source.name }));
      } catch {
        // Skip an unparseable route; the rest of the list still works.
      }
    }
    return tracks;
  }, [sources]);
}
