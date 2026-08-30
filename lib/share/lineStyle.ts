/**
 * How the route is stroked on the share card.
 *
 * Deliberately free of any Skia import. `card.tsx` pulls in @shopify/react-native-skia at
 * module scope, which `scripts/track-check.ts` cannot load under node — and these values are
 * exactly the ones worth asserting, so they live where the check can reach them.
 *
 * THE PROBLEM THIS SOLVES
 *
 * A white line vanishes on a pale photo: measured against cloud it is 1.12:1, which is not a
 * line, it is a suggestion. The obvious fix is "draw it in the brand green instead", and that
 * is worse — #3FA35A is a mid-tone, so it scores 1.83:1 on pale rock and 1.36:1 on dry grass.
 * Swapping one colour for another only moves which photo defeats it.
 *
 * What actually works is layering, because the two failure modes are complementary:
 *
 *   the dark casing  covers BRIGHT backgrounds and fails on dark ones
 *   white            covers DARK backgrounds and fails on bright ones
 *
 * The white line already is the white half, so casing + core is enough. Green is neither half,
 * so it needs a white halo between core and casing — and then the green core only ever has to
 * contrast against that halo (3.18:1), never against the sky.
 *
 * Which is why the brand green is NOT lightened here. The instinct that a bright background
 * needs a bright line is backwards once the halo exists: a lifted #5CC97A scores 2.08 against
 * the halo and reads as mush, while the real #3FA35A is the one that separates.
 */

/**
 * One footprint for every colourway, so changing colour never reflows the drawing.
 *
 * 16/28 rather than a slimmer 12/20 because of the feed grid, not the full-screen view. At a
 * third of screen width a 16px core survives Instagram's re-encode as ~6 device px; the old
 * 8px core landed at ~3 px inside a ~1 px rim, which is the exact thin-light-on-thin-dark
 * pattern JPEG rings and smears. The wider footprint is also what makes room for three rings:
 * at 20 total the halo would be 2px a side and would not survive at all.
 */
export const CASING_W = 28;
export const HALO_W = 24;
export const CORE_W = 16;

/** Marker geometry. Outer reach is r18 + 14/2 = 25, inside ROUTE_BOX's 88px padding. */
export const MARKER_R = 18;
export const MARKER_RING_W = 8;
export const MARKER_DISC_R = 15;
export const MARKER_CASING_W = 14;

export type LineColor = 'white' | 'green';

export interface LineStyle {
  casing: string;
  /** Only the green line needs one — see the note above. */
  halo: string | null;
  core: string;
  /**
   * The start ring and end disc.
   *
   * The card carries exactly ONE green group: either the line or its two terminals, never
   * both. The older rule was "the accent appears exactly twice", which counted uses and
   * stopped meaning anything the moment the accent could be a 700px line. Counting groups
   * keeps the intent — green is scarce, and green always means "the route" — and it keeps the
   * terminals from dissolving into a line of their own colour.
   */
  marker: string;
}

export const LINE_STYLES: Record<LineColor, LineStyle> = {
  white: { casing: 'rgba(0,0,0,0.55)', halo: null, core: '#FFFFFF', marker: '#3FA35A' },
  green: { casing: 'rgba(0,0,0,0.55)', halo: '#FFFFFF', core: '#3FA35A', marker: '#FFFFFF' },
};

export const LINE_COLORS: LineColor[] = ['white', 'green'];
