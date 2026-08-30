/**
 * Projecting a track into a rectangle, for anything that draws it without a map.
 *
 * Two surfaces need this and they must not disagree: `RouteSketch`, the offline card that
 * draws real geometry when MapLibre cannot render, and the share card, which draws the same
 * geometry onto a 1080x1920 canvas. A second hand-rolled copy of this maths is how the two
 * end up describing the same walk differently.
 *
 * It lives beside `simplify` and `smooth` rather than under the share card because it is the
 * same kind of thing they are — pure geometry over track coordinates, no React, no Expo, no
 * platform. That is also what lets `scripts/track-check.ts` run it under node, which matters
 * more here than usual: a wrong projection does not throw. It draws a line, and the line looks
 * like a route, and only somebody who knows the real shape of the walk can tell it is wrong.
 *
 * That is not hypothetical. An earlier version inside `RouteSketch` took `y` from Mercator but
 * `x` from raw degrees. Those differ by 180/PI, about 57, so a single shared scale was matching
 * a radian-based height against a degree-based width and flattening every route into a
 * horizontal streak. It looked plausible for a ridge walk and absurd for a loop, and it was
 * caught by eye rather than by a test. Hence the tests below it now.
 */
import type { Coord } from './simplify';

/** `[west, south, east, north]`, the same order the map module uses. */
export type Bounds = [number, number, number, number];

/** The rectangle to draw into, and the chrome to keep clear of, in the caller's own units. */
export interface ProjectBox {
  width: number;
  height: number;
  padTop: number;
  padRight: number;
  padBottom: number;
  padLeft: number;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Web Mercator, so north-south is not stretched relative to east-west.
 *
 * Both axes have to come out of the *same* projection — see the note above about what happens
 * when they do not. The latitude clamp is Mercator's own limit: the projection goes to
 * infinity at the poles, and 85.0511 is where the world becomes square.
 */
export function mercatorX(lng: number): number {
  return (lng * Math.PI) / 180;
}

export function mercatorY(lat: number): number {
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const r = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(r) + 1 / Math.cos(r));
}

/**
 * Fit `coords` into `box`, preserving the track's real shape.
 *
 * `bounds` is passed in rather than derived because callers already have it — the map module
 * carries it on every track and `getSessionExtent` returns it for a recording — and because a
 * caller sometimes wants a *padded* box deliberately, so that the line is not drawn hard
 * against its own extremes.
 *
 * Coordinates outside `bounds` are projected faithfully rather than clipped: they land outside
 * the box, which is visible, whereas silently clamping them would draw a route that stops at a
 * wall it never reached.
 */
export function projectTrack(coords: Coord[], bounds: Bounds, box: ProjectBox): Point[] {
  const [west, south, east, north] = bounds;

  const xLeft = mercatorX(west);
  const yTop = mercatorY(north);

  // A track whose points all round to one coordinate would otherwise divide by zero and render
  // nothing at all. Floored, it renders a dot, which is the truth about that recording.
  const spanX = Math.max(mercatorX(east) - xLeft, 1e-12);
  const spanY = Math.max(yTop - mercatorY(south), 1e-12);

  // Floored so a small box with large padding still yields something drawable rather than a
  // negative width that silently inverts the drawing.
  const boxW = Math.max(box.width - box.padLeft - box.padRight, 1);
  const boxH = Math.max(box.height - box.padTop - box.padBottom, 1);

  // ONE scale for both axes. Two scales would fill the box exactly and distort the route, and a
  // distorted route is a misleading one — it changes how steep a zigzag looks and how tight a
  // switchback reads.
  const scale = Math.min(boxW / spanX, boxH / spanY);

  // Centred inside the padded box rather than inside the whole rectangle, so the drawing sits
  // away from the caller's chrome instead of merely being smaller than it.
  const offsetX = box.padLeft + (boxW - spanX * scale) / 2;
  const offsetY = box.padTop + (boxH - spanY * scale) / 2;

  return coords.map(([lng, lat]) => ({
    x: offsetX + (mercatorX(lng) - xLeft) * scale,
    y: offsetY + (yTop - mercatorY(lat)) * scale,
  }));
}

/** The enclosing `[west, south, east, north]` of a set of coordinates, or null if there are none. */
export function boundsOfCoords(coords: Coord[]): Bounds | null {
  if (coords.length === 0) return null;
  let [west, south] = coords[0];
  let [east, north] = coords[0];
  for (const [lng, lat] of coords) {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }
  return [west, south, east, north];
}
