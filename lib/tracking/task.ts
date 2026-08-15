/**
 * The background location task.
 *
 * `defineTask` must run at module top level and the module must be imported before
 * the task can fire — `app/_layout.tsx` imports it for side effects only. Defining
 * it inside a component or an effect means the OS delivers a batch to a task name it
 * cannot resolve, and the points are gone with no error anywhere.
 *
 * THIS RUNS IN A SEPARATE JS CONTEXT. It shares no memory with the React tree: no
 * hooks, no context, no component state. That is why it asks SQLite which session is
 * open rather than being told — there is nobody here to tell it. `db.ts` memoises
 * its connection per context, so this gets its own handle to the same file, which is
 * what WAL is there for.
 */
import type * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { TRACK_TASK } from './constants';
import { appendPoints, getOpenSession } from './db';
import type { RawFix } from './filter';

interface TrackTaskData {
  locations: Location.LocationObject[];
}

/**
 * Flatten a platform fix into the shape the fold understands.
 *
 * The guards are not defensive padding. Android and iOS both report **-1** for a
 * speed or accuracy they do not have, and a naive pass-through turns that into
 * "moving at -1 m/s" (so: stationary, always) and "accurate to -1 m" (so: better
 * than perfect, always trusted). Absent has to arrive as null, because null is the
 * case the classifier reasons about.
 */
function toRawFix(loc: Location.LocationObject): RawFix {
  const c = loc.coords;
  return {
    at: loc.timestamp,
    lat: c.latitude,
    lng: c.longitude,
    altM: typeof c.altitude === 'number' && Number.isFinite(c.altitude) ? c.altitude : null,
    accM: typeof c.accuracy === 'number' && c.accuracy > 0 ? c.accuracy : null,
    speedMs: typeof c.speed === 'number' && c.speed >= 0 ? c.speed : null,
  };
}

// The executor must return a promise — TaskManager awaits it, and that await is what
// keeps the process alive long enough for the write below to land.
TaskManager.defineTask<TrackTaskData>(TRACK_TASK, async ({ data, error }) => {
  if (error) {
    // Swallowed on purpose: there is no UI in this context to show it, and throwing
    // takes the task down for the rest of the recording.
    console.warn('[track] task error', error.message);
    return;
  }

  // `locations` is an ARRAY. Once deferredUpdates* is set the OS coalesces fixes and
  // delivers them in batches; code written for a single object silently drops most
  // of the track and looks like it is working.
  const locations = data?.locations ?? [];
  if (locations.length === 0) return;

  try {
    const session = await getOpenSession();
    if (!session) {
      // The service outlived its session — an app kill between stopping the session
      // and stopping the service, most likely. Nothing to append to; dropping the
      // batch is correct, and Phase 5's recovery is what notices.
      console.warn(`[track] ${locations.length} fixes with no open session — dropped`);
      return;
    }
    if (session.status !== 'recording') {
      // Paused. The service may still be running; the track must not grow.
      return;
    }

    const res = await appendPoints(session.id, locations.map(toRawFix));
    console.log(
      `[track] +${res.accepted} kept, ${res.dropped} dropped ` +
        `(+${res.distanceAddedM.toFixed(0)}m, +${res.ascentAddedM.toFixed(0)}m asc)`,
    );
  } catch (e) {
    // A failed write must not kill the task, or one bad batch ends the recording.
    console.warn('[track] append failed', String(e));
  }
});
