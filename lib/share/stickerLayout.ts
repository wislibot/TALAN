/**
 * The sticker — the card with its background removed and cropped to its own ink.
 *
 * Skia-free for the same reason `lineStyle.ts` is: `card.tsx` imports
 * `@shopify/react-native-skia` at module scope, which `scripts/track-check.ts` cannot load
 * under node, and these are exactly the numbers worth asserting.
 *
 * Same WIDTH as the card on purpose, so every x-constant in `card.tsx` — the route group's
 * translate, the three stat column centres — is reused unchanged. Only the y-values move.
 *
 * WHY THE CROP EXISTS
 *
 * `projectTrack` fits a route with one scale for both axes and then CENTRES it. That is right
 * for shape fidelity and wrong for packing: a wide, short route — which most walks are — fills
 * the 704px of usable width but only ~180px of the usable height, and the centring leaves the
 * remainder as dead space ABOVE and BELOW it. A real export measured 480px of nothing between
 * the route and the stats, 39% of the canvas, on an image whose entire point is having no
 * background. Worse for the user placing it: the transparent bounding box is the drag target in
 * Instagram's editor, so the touch area was three times the size of the visible art.
 *
 * The gap is not a constant, which is why this is a bug and not a preference — it ranged from
 * 218px on a tight loop to 511px on a long ridge. A slider would have to be re-adjusted on
 * every single walk.
 */
import { CASING_W, MARKER_CASING_W, MARKER_R } from './lineStyle';

export const STICKER_W = 1080;

/**
 * What every sticker used to be, and the most any sticker now comes out at.
 *
 * NOT enforced by clamping. Cutting the canvas at this height would leave the stats and the
 * wordmark where they are and crop them off the bottom with no error. The bound holds because
 * `projectTrack` keeps every point inside the padded box, and `track-check` sweeps route
 * shapes from 100:1 to 1:100 to prove it — a caller that breaks that gets a taller sticker,
 * never a cut one.
 */
export const STICKER_H = 1240;

/** The square the route is fitted into, and the padding inside it. Shared with `card.tsx`. */
export const ROUTE_SIZE = 880;
export const ROUTE_PAD = 88;

/** No Instagram safe area: a sticker has no frame to be safe inside. */
export const STICKER_ROUTE_TOP = 0;
export const STICKER_STAT_VALUE_Y = 1010;
export const STICKER_STAT_LABEL_Y = 1060;
export const STICKER_BRAND_Y = 1180;

/**
 * How far visible ink reaches past the polyline's own vertices.
 *
 * `projectTrack` returns path points, not the drawn result. Cropping to those would shave the
 * start ring and the end disc, because the MARKERS reach further than the line does: the line's
 * casing is 28 wide (14 a side) but a marker is r18 with a 14-wide casing stroke, so 25.
 */
export const INK_PAD = Math.max(CASING_W / 2, MARKER_R + MARKER_CASING_W / 2);

/**
 * The space between the last pixel of route and the top of the stat glyphs.
 *
 * Derived, not chosen. A route that filled the box vertically already ended its ink at
 * `ROUTE_SIZE - ROUTE_PAD + INK_PAD` and the values already sat at `STICKER_STAT_VALUE_Y`, so
 * this is the gap the layout had all along — the crop reproduces it rather than inventing a new
 * one. Asserted against its own derivation in `track-check`, so moving a baseline cannot
 * silently change the visible spacing.
 */
export const STICKER_INK_GAP = STICKER_STAT_VALUE_Y - (ROUTE_SIZE - ROUTE_PAD) - INK_PAD;

/** Space kept below the wordmark, matching what the fixed layout left. */
const BOTTOM_CLEARANCE = STICKER_H - STICKER_BRAND_Y;

/** Internal spacings, preserved exactly from the fixed layout. */
const LABEL_OFFSET = STICKER_STAT_LABEL_Y - STICKER_STAT_VALUE_Y;
const BRAND_OFFSET = STICKER_BRAND_Y - STICKER_STAT_VALUE_Y;

/**
 * Heights are rounded up to a multiple of this.
 *
 * A continuous height would give three walks in one week three different apparent scales in a
 * story feed. Quantising costs at most 119px of dead space — against the 480px it replaces —
 * and the remainder always lands BELOW the wordmark, never back in the route-to-stats gap.
 */
const HEIGHT_STEP = 120;

export interface StickerLayout {
  /** Shift applied to the route group, moving its ink to the top of the canvas. */
  routeDy: number;
  valueY: number;
  labelY: number;
  brandY: number;
  height: number;
}

/**
 * Where everything sits, for this particular route.
 *
 * `pts` are the projected path points from `projectTrack`, in route-box coordinates. Pass an
 * empty array for a track with nothing drawable: the result is a valid stats-and-wordmark
 * sticker rather than a special case at the call site.
 */
export function stickerLayout(pts: { x: number; y: number }[]): StickerLayout {
  let inkTop = 0;
  let inkBottom = 0;

  if (pts.length >= 2) {
    let top = pts[0].y;
    let bottom = pts[0].y;
    for (const p of pts) {
      if (p.y < top) top = p.y;
      if (p.y > bottom) bottom = p.y;
    }
    inkTop = top - INK_PAD;
    inkBottom = bottom + INK_PAD;
  }

  // `floor`, not `round`: the shift must never exceed the real ink top, or the top of the route
  // is cropped away. Clamped at zero so a tall route — whose ink already starts near the top —
  // is never pushed DOWN into the stats.
  const routeDy = Math.max(0, Math.floor(inkTop));

  const valueY = inkBottom - routeDy + STICKER_INK_GAP;
  const brandY = valueY + BRAND_OFFSET;

  return {
    routeDy,
    valueY,
    labelY: valueY + LABEL_OFFSET,
    brandY,
    height: Math.ceil((brandY + BOTTOM_CLEARANCE) / HEIGHT_STEP) * HEIGHT_STEP,
  };
}

/**
 * 30px would close up. A 4px casing stroke bites 2px in from every side, and Noto Sans TC's
 * counters at 30px are only 4–5px across, so the Han glyphs fill in and turn to blobs. At 36px
 * they are 5–6px and survive the stroke.
 */
export const STICKER_LABEL_SIZE = 36;

/**
 * White text on nothing at all.
 *
 * A blurred drop shadow cannot do this job: convolving a half-plane gives exactly 50% of the
 * source alpha right at the glyph edge, so even rgba(0,0,0,0.70) lands about 0.35 effective —
 * sRGB 166, white-on-that 3.37:1. That passes large-text 3:1 for the 104px values and FAILS
 * 4.5:1 for the labels, and no alpha up to 1.0 can fix it; it would need 1.07.
 *
 * So the text is dilated and then filled, which is the same argument `lineStyle.ts` makes for
 * the route line applied to type. At the glyph edge the casing is solid rgba(0,0,0,0.55) over
 * white — sRGB 115, white against it 4.74:1 — which holds against the brightest pixel any
 * photograph can put behind it.
 */
export const TEXT_CASING = 'rgba(0,0,0,0.55)';

/** Stroke width per text size. Wider text needs a wider dilation to read as an outline. */
export const TEXT_CASING_W = { value: 8, mark: 6, word: 5, label: 4 };
