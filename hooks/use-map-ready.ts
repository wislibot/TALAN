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
 * Success is `onDidFinishLoadingStyle` and nothing else. That is not a hedge, it
 * is the *same* condition the native queue is gated on, so it answers exactly the
 * question being asked: did the children get attached?
 *
 * An earlier version of this hook also accepted `onDidFinishLoadingMap` and
 * `onDidFinishRenderingMap` as success, on the theory that more signals meant less
 * chance of a false failure. That was wrong and it silently disabled this entire
 * mechanism. `onDidFinishRenderingMap` fires when a *frame* finishes rendering
 * (MLRNMapView.kt:734, from MapView.OnDidFinishRenderingMapListener) — and a blank
 * map still renders frames, immediately and forever. So the one event guaranteed to
 * fire in the broken case was being treated as proof that nothing was broken.
 *
 * Failure has two triggers:
 *
 *   • `onDidFailLoadingMap`, the documented signal.
 *   • A timeout, because the failure callback firing for a style *fetch* error
 *     specifically is not something I have confirmed on a device. If it does fire,
 *     the timeout never matters. If it does not, the timeout is the only thing
 *     standing between a hiker and a blank card.
 *
 * The timeout is generous: a slow first load on a trailhead's one bar of signal
 * must not be mistaken for failure. It is also recoverable in both directions — a
 * style that arrives late clears `failed`, and `retry()` remounts the map for the
 * case where MapLibre has stopped trying on its own.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const STYLE_TIMEOUT_MS = 12000;

export interface MapReadyState {
  /** True once the map has loaded — children are attached and drawing. */
  loaded: boolean;
  /** True when the style failed, or took long enough that it may as well have. */
  failed: boolean;
  /** Spread onto `<Map {...mapEvents}>`. */
  mapEvents: {
    onDidFinishLoadingStyle: () => void;
    onDidFailLoadingMap: () => void;
  };
  /**
   * Remount key for `<Map>`. MapLibre does not reliably re-request a style it has
   * already given up on, so recovery means building a new map rather than waiting.
   */
  attempt: number;
  /** Start over: clears `failed`, bumps `attempt`, restarts the timeout. */
  retry: () => void;
}

export function useMapReady(): MapReadyState {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };

  // Re-armed per attempt, so a retry gets a fresh window rather than inheriting
  // the expired one.
  useEffect(() => {
    timer.current = setTimeout(() => setFailed(true), STYLE_TIMEOUT_MS);
    return clear;
  }, [attempt]);

  const onDidFinishLoadingStyle = useCallback(() => {
    clear();
    setLoaded(true);
    // A style that arrives late still counts, so a map that loads after the
    // timeout replaces the sketch rather than being stuck behind it.
    setFailed(false);
  }, []);

  const onDidFailLoadingMap = useCallback(() => {
    clear();
    setFailed(true);
  }, []);

  const retry = useCallback(() => {
    clear();
    setLoaded(false);
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  return {
    loaded,
    failed,
    attempt,
    retry,
    mapEvents: { onDidFinishLoadingStyle, onDidFailLoadingMap },
  };
}
