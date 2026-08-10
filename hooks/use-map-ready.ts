/**
 * Did the map style actually load?
 *
 * Needed because MapLibre fails silently here. Every child of `<Map>` — sources,
 * layers, and the camera — is held in a queue that is drained inside the style's
 * success callback (`MLRNMapView.addQueuedFeatures`, called from within
 * `mapLibreMap.getStyle { … }`). There is no corresponding failure path, so when
 * the style URL cannot be fetched nothing is ever added and the map renders as an
 * empty view: no basemap, and no route either, even though the route geometry is
 * bundled with the app and needs no network at all.
 *
 * Two triggers for failure, deliberately:
 *
 *   • `onDidFailLoadingMap`, which is the documented signal.
 *   • A timeout, because I have not confirmed on a device that the failure callback
 *     fires for a style *fetch* error specifically. If it does, the timeout never
 *     matters. If it does not, the timeout is the only thing standing between a
 *     hiker and a blank card.
 *
 * And **three** signals for success, which is the more important asymmetry. The
 * timeout's failure mode is replacing a perfectly good map with a sketch, so it
 * must be hard to trip by accident: any of `onDidFinishLoadingStyle`,
 * `onDidFinishLoadingMap` or `onDidFinishRenderingMap` cancels it. Missing one
 * callback then costs nothing, where relying on a single one would turn a wrong
 * guess about which fires into a visible regression on every working map.
 *
 * The timeout is generous for the same reason. A slow first load on a trailhead's
 * one bar of signal must not be mistaken for failure — showing the fallback and
 * then swapping to a real map a moment later is worse than simply waiting.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const STYLE_TIMEOUT_MS = 12000;

export interface MapReadyState {
  /** True once the map has loaded — children are attached and drawing. */
  loaded: boolean;
  /** True when the style failed, or took long enough that it may as well have. */
  failed: boolean;
  /**
   * Spread onto `<Map {...mapEvents}>`. Wires all three success callbacks plus the
   * failure one, so no single missing event can strand the map on the fallback.
   */
  mapEvents: {
    onDidFinishLoadingStyle: () => void;
    onDidFinishLoadingMap: () => void;
    onDidFinishRenderingMap: () => void;
    onDidFailLoadingMap: () => void;
  };
}

export function useMapReady(): MapReadyState {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => {
    timer.current = setTimeout(() => setFailed((f) => f || true), STYLE_TIMEOUT_MS);
    return clear;
  }, []);

  const succeed = useCallback(() => {
    clear();
    setLoaded(true);
    // A style that arrives late still counts. Recovering is always allowed, so a
    // map that loads after the timeout replaces the sketch rather than being stuck
    // behind it.
    setFailed(false);
  }, []);

  const onDidFailLoadingMap = useCallback(() => {
    clear();
    setFailed(true);
  }, []);

  return {
    loaded,
    failed,
    mapEvents: {
      onDidFinishLoadingStyle: succeed,
      onDidFinishLoadingMap: succeed,
      onDidFinishRenderingMap: succeed,
      onDidFailLoadingMap,
    },
  };
}
