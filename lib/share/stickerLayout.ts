/**
 * The sticker — the card with its background removed and its frame cropped away.
 *
 * Skia-free for the same reason `lineStyle.ts` is: `card.tsx` imports
 * `@shopify/react-native-skia` at module scope, which `scripts/track-check.ts` cannot load
 * under node, and these are exactly the numbers worth asserting.
 *
 * Same WIDTH as the card on purpose, so every x-constant in `card.tsx` — the route group's
 * translate, the three stat column centres — is reused unchanged. Only the y-values are new.
 *
 * ponytail: the height is fixed. `projectTrack` fits with one scale for both axes and centres
 * the result, so a wide route leaves up to ~150px of dead transparent space above and below
 * itself inside the 880 box. The upgrade is ~6 lines — measure the route's real ink extent and
 * sit the stats a fixed gap below it — but it makes the preview's aspectRatio dynamic, so it
 * waits until somebody minds the padding.
 */
export const STICKER_W = 1080;
export const STICKER_H = 1240;

/** No Instagram safe area: a sticker has no frame to be safe inside. */
export const STICKER_ROUTE_TOP = 0;
export const STICKER_STAT_VALUE_Y = 1010;
export const STICKER_STAT_LABEL_Y = 1060;
export const STICKER_BRAND_Y = 1180;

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
