/**
 * The background location task.
 *
 * `defineTask` must run at module top level and the module must be imported before
 * the task can fire — `app/_layout.tsx` imports it for side effects only. Defining
 * it inside a component or an effect means the OS delivers a batch to a task name
 * it cannot resolve, and the points are gone with no error anywhere.
 *
 * THIS RUNS IN A SEPARATE JS CONTEXT. It shares no memory with the React tree: no
 * hooks, no context, no component state, no imports that reach into any of those.
 * SQLite is the only handoff, and the writer must own its own database handle.
 *
 * Phase 2 wires this to `appendPoints`. It is log-only for now, which is what
 * CHECKPOINT 0 and CHECKPOINT 2 verify against.
 */
import type * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { TRACK_TASK } from './constants';

interface TrackTaskData {
  locations: Location.LocationObject[];
}

// The executor must return a promise — TaskManager awaits it, and that await is
// what keeps the process alive long enough for the write in Phase 2 to land.
TaskManager.defineTask<TrackTaskData>(TRACK_TASK, async ({ data, error }) => {
  if (error) {
    // Swallowed on purpose: there is no UI in this context to show it, and throwing
    // here takes the task down for the rest of the recording.
    console.warn('[track] task error', error.message);
    return;
  }

  // `locations` is an ARRAY. Once deferredUpdates* is set the OS coalesces fixes and
  // delivers them in batches; code written for a single object silently drops most
  // of the track and looks like it is working.
  const locations = data?.locations ?? [];
  if (locations.length === 0) return;

  const first = locations[0];
  const last = locations[locations.length - 1];
  console.log(
    `[track] batch of ${locations.length}`,
    `first=${first.coords.latitude.toFixed(5)},${first.coords.longitude.toFixed(5)}`,
    `last=${last.coords.latitude.toFixed(5)},${last.coords.longitude.toFixed(5)}`,
    `acc=${last.coords.accuracy?.toFixed(0) ?? '?'}m`,
  );
});
