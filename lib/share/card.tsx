/**
 * The share card — one 1080x1920 PNG, rendered off-screen.
 *
 * WHY SKIA AND NOT `react-native-view-shot`
 *
 * view-shot is the obvious choice and it is the wrong one. Its Android implementation
 * snapshots the view's bitmap at the view's *layout size in device pixels* and then calls
 * `Bitmap.createScaledBitmap` to whatever size you asked for. A 1080x1920 export taken from a
 * phone-width preview is therefore an upscale of a ~400pt view: soft type, soft line, on the
 * one artefact in the app whose entire job is to look good in somebody else's feed.
 *
 * `makeOffscreenSurface` allocates a real 1080x1920 surface with no view attached, so the
 * output is independent of the screen it was made on. Two phones produce the same file.
 *
 * WHY THE FONTS ARE LOADED BY HAND
 *
 * React Native's `<Text>` quietly falls back to the OS face (PingFang TC / Noto CJK) for 踏嵐.
 * Skia does not — it has no fallback chain, and an unmapped glyph draws nothing at all. The
 * app deliberately bundles only Manrope to keep startup light (see `app/_layout.tsx`), so the
 * CJK face is loaded here, on demand, the first time somebody opens the composer.
 */
import {
  Circle,
  Group,
  Image as SkiaImage,
  LinearGradient,
  Path,
  Rect,
  Skia,
  Text as SkiaText,
  drawAsImage,
  loadData,
  vec,
  type SkFont,
  type SkImage,
  type SkTypeface,
} from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';

import {
  ROUTE_PAD,
  ROUTE_SIZE,
  STICKER_BRAND_Y,
  STICKER_LABEL_SIZE,
  STICKER_STAT_LABEL_Y,
  STICKER_STAT_VALUE_Y,
  TEXT_CASING,
  TEXT_CASING_W,
  stickerLayout,
  type StickerLayout,
} from '@/lib/share/stickerLayout';
import {
  CASING_W,
  CORE_W,
  HALO_W,
  LINE_STYLES,
  MARKER_CASING_W,
  MARKER_DISC_R,
  MARKER_R,
  MARKER_RING_W,
  type LineColor,
} from '@/lib/share/lineStyle';
import { projectTrack, type Bounds } from '@/lib/tracking/project';
import type { Coord } from '@/lib/tracking/simplify';

export const CARD_W = 1080;
export const CARD_H = 1920;

/**
 * Instagram's own UI covers the top and bottom of a Story. The figures come from Meta's ads
 * spec rather than its sharing docs — the sharing docs give no safe area at all — so treat
 * them as measured-not-quoted until the registration-mark test in the plan is done.
 */
const SAFE_TOP = 250;

/** The square the route is fitted into, below the top safe area. */
const ROUTE_TOP = SAFE_TOP;

/**
 * The elevation silhouette sits behind the route and shares its baseline, filling the space a
 * route leaves empty — an L-shaped walk uses barely a third of its square. Anchored to the
 * route rather than the card's bottom edge on purpose: down there it cut straight through the
 * wordmark, and Instagram's own UI covers that band anyway.
 */
const SILHOUETTE_H = 430;

const MARGIN = 80;
const CONTENT_W = CARD_W - MARGIN * 2;

const TITLE_Y = 1240;
const SUB_Y = 1300;
const STAT_VALUE_Y = 1420;
const STAT_LABEL_Y = 1470;
const BRAND_Y = 1650;
const HANDLE_Y = 1712;

/**
 * Where the scrim starts, and why it ramps as hard as it does.
 *
 * The first version began at the half-way line and reached only 0.35 alpha by the title. That
 * is fine over a photograph of a mountain and useless over a bright one: tested against a
 * near-white image, white title text on the scrimmed result measured about 1.6:1, which is
 * illegible. Contrast has to be checked against the BRIGHTEST pixel a caption can land on, not
 * a typical one.
 *
 * These stops put roughly 0.72 alpha under the title line, so white text clears 4.5:1 even
 * where the underlying photo is pure white. It is still a gradient confined to the lower half
 * rather than a flat wash over the whole frame — a flat wash is what makes a card look cheap.
 */
const SCRIM_TOP = 1000;

const HANDLE = 'talan.app';

/** Latin faces, and the one CJK face, at the sizes the card actually uses. */
interface CardFonts {
  /** Kept so a stat value too wide for its column can be rebuilt smaller. */
  latinSemiFace: SkTypeface;
  title: SkFont;
  sub: SkFont;
  statValue: SkFont;
  statLabel: SkFont;
  mark: SkFont;
  word: SkFont;
  handle: SkFont;
  /** Same sizes again in Noto Sans TC, for any string containing Han characters. */
  cjkTitle: SkFont;
  cjkSub: SkFont;
  cjkStatLabel: SkFont;
  /** The sticker's labels, larger because a casing stroke eats into them — see stickerLayout. */
  statLabel36: SkFont;
  cjkStatLabel36: SkFont;
}

/**
 * Two exports from one scene.
 *
 * `card` is the finished 1080x1920 post. `sticker` is the same drawing with the background
 * left unpainted and the frame cropped away, for somebody who wants to place it on their own
 * photo themselves — which is the whole reason it exists.
 */
export type ShareFormat = 'card' | 'sticker';

export interface ShareCardStat {
  value: string;
  label: string;
}

export interface ShareCardInput {
  /** Already trimmed and simplified by the caller — this function does no privacy work. */
  coords: Coord[];
  bounds: Bounds;
  title: string;
  subtitle: string;
  /** Exactly three, because four does not fit and two looks thin. */
  stats: ShareCardStat[];
  /** A picked photo, or null for the Talan-drawn background. */
  photoUri: string | null;
  /** Normalised 0..1 elevation series, drawn as a silhouette on the photo-less background. */
  profile: number[] | null;
  /** Required rather than defaulted: there is one caller, and a default hides a missed thread. */
  lineColor: LineColor;
  format: ShareFormat;
}

/** Han, Hiragana, Katakana. Noto Sans TC carries Latin too, so a mixed string renders whole. */
const CJK = /[぀-ヿ㐀-䶿一-鿿豈-﫿]/;

let cache: CardFonts | null = null;

/** Bumped per render so a new file never lands on a URI the share sheet still holds open. */
let renderSeq = 0;

/**
 * The render before last, deleted once a newer one exists.
 *
 * The preview re-renders on every change to the trim or the background, so a minute of
 * fiddling leaves a dozen files behind — and a photo-backed card is megabytes, not kilobytes.
 * The *previous* one is kept rather than deleted immediately because the share sheet may still
 * be holding its URI open; by the time a third render exists, that hand-off is long done.
 */
let stale: File | null = null;
let previous: File | null = null;

async function typeface(mod: number): Promise<SkTypeface> {
  const face = await loadData(mod, (d) => Skia.Typeface.MakeFreeTypeFaceFromData(d));
  if (!face) throw new Error('Could not load a card typeface');
  return face;
}

/**
 * Loaded once per app run and kept. The faces are a few hundred KB and rebuilding them on
 * every render would show as a stutter when the preview updates.
 */
async function fonts(): Promise<CardFonts> {
  if (cache) return cache;

  const [latin, latinSemi, cjk] = await Promise.all([
    typeface(require('@expo-google-fonts/manrope/700Bold/Manrope_700Bold.ttf')),
    typeface(require('@expo-google-fonts/manrope/600SemiBold/Manrope_600SemiBold.ttf')),
    typeface(require('@expo-google-fonts/noto-sans-tc/700Bold/NotoSansTC_700Bold.ttf')),
  ]);

  const built: CardFonts = {
    latinSemiFace: latinSemi,
    title: Skia.Font(latinSemi, 56),
    sub: Skia.Font(latinSemi, 32),
    statValue: Skia.Font(latinSemi, 104),
    statLabel: Skia.Font(latinSemi, 30),
    mark: Skia.Font(cjk, 64),
    word: Skia.Font(latin, 44),
    handle: Skia.Font(latinSemi, 28),
    cjkTitle: Skia.Font(cjk, 56),
    cjkSub: Skia.Font(cjk, 32),
    cjkStatLabel: Skia.Font(cjk, 30),
    statLabel36: Skia.Font(latinSemi, STICKER_LABEL_SIZE),
    cjkStatLabel36: Skia.Font(cjk, STICKER_LABEL_SIZE),
  };
  cache = built;
  return built;
}

/**
 * Pick a face by looking at the string.
 *
 * The correct answer is Skia's Paragraph API with a font provider, which resolves fallback per
 * glyph. This is the cheap answer that covers the real cases: a stat label is either
 * "Distance" or "距離" and never both, and a mixed title like "玉山 day 2" renders entirely in
 * Noto Sans TC, which carries Latin. Upgrade to Paragraph if a card ever needs two scripts
 * typeset side by side with their own metrics.
 */
function faceFor(text: string, latin: SkFont, han: SkFont): SkFont {
  return CJK.test(text) ? han : latin;
}

/** Skia draws from the left; the stat columns and the wordmark are centred by hand. */
function centreX(text: string, font: SkFont, centre: number): number {
  return centre - font.measureText(text).width / 2;
}

/** 10% inside the square, so the endpoint dots are never clipped by their own radius. */
const ROUTE_BOX = {
  width: ROUTE_SIZE,
  height: ROUTE_SIZE,
  padTop: ROUTE_PAD,
  padRight: ROUTE_PAD,
  padBottom: ROUTE_PAD,
  padLeft: ROUTE_PAD,
};

/**
 * Project the route once, outside the scene.
 *
 * `Scene` used to do this itself, which was fine while the canvas was a constant. It is not:
 * the sticker's height is derived from where this route's ink actually ends, and that has to be
 * known BEFORE `drawAsImage` is told how tall to make the surface. So the projection moves up a
 * level and the points are handed down.
 */
export function projectRoute(coords: Coord[], bounds: Bounds): { x: number; y: number }[] {
  return coords.length >= 2 ? projectTrack(coords, bounds, ROUTE_BOX) : [];
}

function pathOf(pts: { x: number; y: number }[]): string {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

/** The elevation silhouette, closed into the bottom corners so it fills as a solid shape. */
function profilePath(profile: number[], w: number, h: number): string {
  const step = w / Math.max(profile.length - 1, 1);
  const top = profile.map((v, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)} ${(h - v * h).toFixed(1)}`);
  return `${top.join(' ')} L${w} ${h} L0 ${h} Z`;
}

/**
 * Text that carries its own contrast.
 *
 * On the card the scrim does this job and `w` is 0, so this renders exactly what it did
 * before — one fill. On the sticker there is nothing behind the glyphs at all, so they are
 * dilated in the route's own casing colour and then filled. See stickerLayout.ts for why a
 * drop shadow cannot do it.
 */
function Cased({
  x,
  y,
  text,
  font,
  color,
  w,
}: {
  x: number;
  y: number;
  text: string;
  font: SkFont;
  color: string;
  w: number;
}) {
  return (
    <>
      {w > 0 ? (
        <SkiaText
          x={x}
          y={y}
          text={text}
          font={font}
          style="stroke"
          strokeWidth={w}
          strokeJoin="round"
          strokeCap="round"
          color={TEXT_CASING}
        />
      ) : null}
      <SkiaText x={x} y={y} text={text} font={font} color={color} />
    </>
  );
}

function Scene({
  input,
  f,
  photo,
  pts,
  layout,
}: {
  input: ShareCardInput;
  f: CardFonts;
  photo: SkImage | null;
  pts: { x: number; y: number }[];
  /** Only meaningful for a sticker; the card's y-values are fixed. */
  layout: StickerLayout;
}) {
  const { title, subtitle, stats, profile, lineColor } = input;
  const L = LINE_STYLES[lineColor];
  const sticker = input.format === 'sticker';

  const route = pts.length >= 2 ? pathOf(pts) : null;

  const colW = CONTENT_W / 3;
  const centres = [0, 1, 2].map((i) => MARGIN + colW * i + colW / 2);

  /**
   * One type size for all three stats, chosen so the widest of them fits its column.
   *
   * 104px is the design size and it is what a short value gets. "2.00 km" is seven glyphs and
   * overruns a 307px column at that size, which on the first render put the distance and the
   * ascent literally touching — "2.00 km60 m". Scaling all three together rather than each one
   * independently keeps the row reading as a row; three different sizes would look like three
   * different kinds of number.
   */
  const widest = Math.max(...stats.slice(0, 3).map((st) => f.statValue.measureText(st.value).width));
  const room = colW - 24;
  const valueFont =
    widest > room ? Skia.Font(f.latinSemiFace, Math.floor(104 * (room / widest))) : f.statValue;

  const markFont = f.mark;
  const wordFont = f.word;
  const markW = markFont.measureText('踏嵐').width;
  const wordW = wordFont.measureText('Talan').width;
  const lockupX = (CARD_W - (markW + 20 + wordW)) / 2;

  return (
    <Group>
      {/* Not drawing this is the whole of the transparency work: an offscreen Skia surface
          starts cleared to transparent, and the PNG encoder already writes RGBA. */}
      {sticker ? null : photo ? (
        <>
          <SkiaImage image={photo} x={0} y={0} width={CARD_W} height={CARD_H} fit="cover" />
          {/* 10%, not the 40% wash that is the obvious move — a heavy flat wash is the single
              clearest tell of a cheap card. The local scrim below does the real work. */}
          <Rect x={0} y={0} width={CARD_W} height={CARD_H} color="rgba(0,0,0,0.10)" />
        </>
      ) : (
        <>
          <Rect x={0} y={0} width={CARD_W} height={CARD_H}>
            <LinearGradient start={vec(0, 0)} end={vec(0, CARD_H)} colors={['#1B3A2A', '#0B0D0C']} />
          </Rect>
          {/* The walk's own elevation, as the backdrop. No third-party map content, so nothing
              has to be attributed on an image somebody posts to Instagram.

              Opaque enough to actually read: at 0.16 under the photo scrim it was invisible,
              which is the same as not drawing it. */}
          {profile && profile.length > 1 ? (
            <Group transform={[{ translateY: ROUTE_TOP + ROUTE_SIZE - SILHOUETTE_H }]}>
              {/* Faded upward rather than filled flat. A solid fill draws a hard diagonal edge
                  across the card wherever the ground climbs steadily, which reads as a design
                  element somebody forgot to finish rather than as terrain. */}
              <Path path={profilePath(profile, CARD_W, SILHOUETTE_H)}>
                <LinearGradient
                  start={vec(0, 0)}
                  end={vec(0, SILHOUETTE_H)}
                  colors={['rgba(63,163,90,0.05)', 'rgba(63,163,90,0.30)']}
                />
              </Path>
            </Group>
          ) : null}
        </>
      )}

      {/* A multi-stop eased scrim over the bottom half. A two-stop linear ramp leaves a visible
          horizontal edge across the photo, which is the other classic tell.

          Photo only. The Talan background is already a dark gradient with plenty of contrast,
          and laying this on top of it just drowned the elevation silhouette. */}
      {photo && !sticker ? (
        <Rect x={0} y={SCRIM_TOP} width={CARD_W} height={CARD_H - SCRIM_TOP}>
          <LinearGradient
            start={vec(0, SCRIM_TOP)}
            end={vec(0, CARD_H)}
            positions={[0, 0.15, 0.35, 1]}
            colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.86)', 'rgba(0,0,0,0.94)']}
          />
        </Rect>
      ) : null}

      {route ? (
        <Group
          transform={[
            { translateX: (CARD_W - ROUTE_SIZE) / 2 },
            // Lifted so the route's own ink starts at the top of a sticker rather than
            // wherever `projectTrack` happened to centre it.
            { translateY: sticker ? -layout.routeDy : ROUTE_TOP },
          ]}>
          {/* Casing, halo and core: three COMPLETE passes over the whole path, widest first.
              Drawing per-segment instead would paint a later segment's casing across an
              earlier segment's core at every self-crossing, which on a loop leaves dark seams.
              Why the green line gets a halo and the white one does not is in lineStyle.ts. */}
          <Path path={route} style="stroke" strokeWidth={CASING_W} strokeCap="round" strokeJoin="round" color={L.casing} />
          {L.halo ? (
            <Path path={route} style="stroke" strokeWidth={HALO_W} strokeCap="round" strokeJoin="round" color={L.halo} />
          ) : null}
          <Path path={route} style="stroke" strokeWidth={CORE_W} strokeCap="round" strokeJoin="round" color={L.core} />

          {/* The markers get their own casing. Until now they had none at all, so they
              overhung the line's casing and sat on raw photograph — green on a bright slope
              is 3.18:1, one pale hillside away from invisible.
              Ring for the start, disc for the end: two identical dots tell you where a loop
              touched ground but not which way it went. */}
          <Circle cx={pts[0].x} cy={pts[0].y} r={MARKER_R} style="stroke" strokeWidth={MARKER_CASING_W} color={L.casing} />
          <Circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r={MARKER_R} color={L.casing} />
          <Circle cx={pts[0].x} cy={pts[0].y} r={MARKER_R} style="stroke" strokeWidth={MARKER_RING_W} color={L.marker} />
          <Circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r={MARKER_DISC_R} color={L.marker} />
        </Group>
      ) : null}

      {/* Dropped from the sticker. The date is redundant on a post that is itself
          timestamped, and the title is the one variable-length string on the canvas — a long
          CJK peak name would need its own auto-fit pass and would push the silhouette wider
          than the stats row, which is the only thing holding a frameless graphic together. */}
      {sticker ? null : (
        <>
          <SkiaText x={MARGIN} y={TITLE_Y} text={title} font={faceFor(title, f.title, f.cjkTitle)} color="#FFFFFF" />
          <SkiaText
            x={MARGIN}
            y={SUB_Y}
            text={subtitle}
            font={faceFor(subtitle, f.sub, f.cjkSub)}
            color="rgba(255,255,255,0.70)"
          />
        </>
      )}

      {stats.slice(0, 3).map((s, i) => {
        // Larger and fully opaque on a sticker. The 0.60 alpha was a second, redundant signal
        // of hierarchy that the card could afford because the scrim guaranteed contrast; over
        // an unknown photo it measures 2.80:1 and the 104:36 size ratio carries it alone.
        const labelFont = sticker
          ? faceFor(s.label, f.statLabel36, f.cjkStatLabel36)
          : faceFor(s.label, f.statLabel, f.cjkStatLabel);
        return (
          <Group key={s.label}>
            <Cased
              x={centreX(s.value, valueFont, centres[i])}
              y={sticker ? layout.valueY : STAT_VALUE_Y}
              text={s.value}
              font={valueFont}
              color="#FFFFFF"
              w={sticker ? TEXT_CASING_W.value : 0}
            />
            <Cased
              x={centreX(s.label, labelFont, centres[i])}
              y={sticker ? layout.labelY : STAT_LABEL_Y}
              text={s.label}
              font={labelFont}
              color={sticker ? '#FFFFFF' : 'rgba(255,255,255,0.60)'}
              w={sticker ? TEXT_CASING_W.label : 0}
            />
          </Group>
        );
      })}

      {/* The wordmark, in the home header's own order and proportion: 踏嵐 leads and is larger,
          Talan sits beside it on the same baseline. A bordered "Made with Talan" pill would say
          the same thing and look like an advert, which is the version people crop out. */}
      <Cased
        x={lockupX}
        y={sticker ? layout.brandY : BRAND_Y}
        text="踏嵐"
        font={markFont}
        color="#FFFFFF"
        w={sticker ? TEXT_CASING_W.mark : 0}
      />
      <Cased
        x={lockupX + markW + 20}
        y={sticker ? layout.brandY : BRAND_Y}
        text="Talan"
        font={wordFont}
        color="rgba(255,255,255,0.88)"
        w={sticker ? TEXT_CASING_W.word : 0}
      />
      {/* Card only: at sticker scale it is unreadable, and it is the one element that reads
          as an advert on somebody else's story. The wordmark already brands it. */}
      {sticker ? null : (
        <SkiaText
          x={centreX(HANDLE, f.handle, CARD_W / 2)}
          y={HANDLE_Y}
          text={HANDLE}
          font={f.handle}
          color="rgba(255,255,255,0.55)"
        />
      )}
    </Group>
  );
}

async function decode(uri: string | null): Promise<SkImage | null> {
  if (!uri) return null;
  try {
    const data = await Skia.Data.fromURI(uri);
    return Skia.Image.MakeImageFromEncoded(data);
  } catch {
    // A photo that will not decode falls back to the Talan background rather than failing the
    // whole render — the card is still worth having.
    return null;
  }
}

export interface RenderedCard {
  uri: string;
  width: number;
  height: number;
}

/**
 * Render the card and write it to the cache directory.
 *
 * Returns the `file://` URI **and the dimensions**. The caller hands the URI to the share sheet
 * or the media library — never the *picked* photo, since re-encoding a bitmap is what strips the
 * original's GPS EXIF and the render is the only copy safe to send anywhere. It needs the size
 * because a sticker's height depends on its route, and a preview box shaped from a stale
 * constant would letterbox the artwork and show dead space the file does not have.
 */
export async function renderShareCard(input: ShareCardInput): Promise<RenderedCard> {
  const [f, photo] = await Promise.all([fonts(), decode(input.photoUri)]);

  // Before the surface is sized, not inside the scene: the sticker's height IS a function of
  // where this route's ink lands.
  const pts = projectRoute(input.coords, input.bounds);
  const layout = stickerLayout(pts);
  const height = input.format === 'sticker' ? layout.height : CARD_H;

  const image = await drawAsImage(<Scene input={input} f={f} photo={photo} pts={pts} layout={layout} />, {
    width: CARD_W,
    height,
  });

  // PNG is the default encoding.
  const file = new File(Paths.cache, `talan-${input.format}-${(renderSeq += 1)}.png`);
  if (file.exists) file.delete();
  file.create();
  file.write(image.encodeToBytes());

  try {
    if (stale?.exists) stale.delete();
  } catch {
    // A file the OS already cleared out from under us is the outcome we wanted anyway.
  }
  stale = previous;
  previous = file;

  return { uri: file.uri, width: CARD_W, height };
}
