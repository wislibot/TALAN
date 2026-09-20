/**
 * The share composer — where a recorded track becomes an image somebody posts.
 *
 * The preview is not a mock-up of the card. It IS the card: the screen renders the real
 * 1080x1920 PNG and displays that file. A separately laid-out preview would be a second
 * implementation of the design, and the two would drift in exactly the way that is invisible
 * until somebody has already posted the wrong one.
 *
 * The trim control is here rather than buried in settings for a reason worth stating. A route
 * published to the feed can have its privacy changed afterwards; an image cannot. Once the PNG
 * is in a Story or forwarded through LINE it is beyond recall, and no later change to a setting
 * touches it. So the trim is on screen, at its safe default, at the moment of sharing.
 */
import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { formatDistance, formatDuration, formatSessionDate } from '@/components/record/RecordStats';
import { useToast } from '@/components/ui/Toast';
import { useStrings } from '@/i18n';
import { renderShareCard, type RenderedCard, type ShareFormat } from '@/lib/share/card';
import { LINE_COLORS, LINE_STYLES, type LineColor } from '@/lib/share/lineStyle';
import { getPointsSince, getSessionProfile, getSessionStats, type TrackSession } from '@/lib/tracking/db';
import { boundsOfCoords } from '@/lib/tracking/project';
import { DEFAULT_TRIM_M, prepareRoute, type Coord } from '@/lib/tracking/simplify';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/** The same choices the publish flow offers, so the two never disagree about a walk. */
const TRIM_CHOICES = [0, 100, 200, 500];

type Background = 'photo' | 'elevation';

export default function ShareCardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const toast = useToast();

  const [session, setSession] = useState<TrackSession | null>(null);
  const [rawCoords, setRawCoords] = useState<Coord[]>([]);
  const [profile, setProfile] = useState<number[] | null>(null);
  const [trimM, setTrimM] = useState(DEFAULT_TRIM_M);
  const [format, setFormat] = useState<ShareFormat>('card');
  const [background, setBackground] = useState<Background>('elevation');
  const [lineColor, setLineColor] = useState<LineColor>('white');
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  // The whole render result, not just the URI: a sticker's height depends on its route, and
  // the preview box has to be shaped from the file that actually exists.
  const [card, setCard] = useState<RenderedCard | null>(null);
  const [rendering, setRendering] = useState(true);
  /** Every existing call site and disabled-guard reads this, unchanged. */
  const cardUri = card?.uri ?? null;
  // 9:16 before the first render lands, which is the card's own shape.
  const previewAspect = card ? card.width / card.height : 9 / 16;
  // A sticker runs from 9:16 down to 2.25:1. A fixed 8x12 grid only had square cells at
  // one of those, and at the short end drew horizontal stripes instead of a checkerboard.
  const checkRows = Math.max(1, Math.round(8 / previewAspect));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    let alive = true;

    void (async () => {
      const [stats, points, prof] = await Promise.all([
        getSessionStats(id).catch(() => null),
        getPointsSince(id, -1).catch(() => []),
        getSessionProfile(id).catch(() => null),
      ]);
      if (!alive) return;
      setSession(stats);
      // Flagged fixes are dropped, matching `RouteSketch` and the publish flow: a line
      // somebody looks at should not bend through a fix the recorder distrusted.
      setRawCoords(points.filter((pt) => pt.valid === 1).map((pt) => [pt.lng, pt.lat] as Coord));
      if (prof && prof.samples.length > 1) setProfile(prof.samples);
    })();

    return () => {
      alive = false;
    };
  }, [id]);

  /** Exactly what will be drawn — the same `prepareRoute` the feed publishes through. */
  const route = useMemo(
    () => (rawCoords.length > 1 ? prepareRoute(rawCoords, trimM) : null),
    [rawCoords, trimM],
  );

  const elapsedMs =
    session?.ended_at != null ? Math.max(0, session.ended_at - session.started_at) : 0;

  const stats = useMemo(
    () => [
      { value: formatDistance(session?.distance_m ?? 0), label: s.record.distance },
      { value: `${Math.round(session?.ascent_m ?? 0)} m`, label: s.record.ascent },
      { value: formatDuration(elapsedMs), label: s.record.elapsed },
    ],
    [session, elapsedMs, s.record.distance, s.record.ascent, s.record.elapsed],
  );

  const title = session?.name || (session ? formatSessionDate(session.started_at) : '');
  const subtitle = session ? formatSessionDate(session.started_at) : '';

  // Re-rendered whenever anything that appears on the card changes. The render is the preview,
  // so there is nothing else to keep in step.
  useEffect(() => {
    if (!session) return;
    let alive = true;
    setRendering(true);

    void (async () => {
      const coords = route?.coords ?? [];
      const bounds = boundsOfCoords(coords);
      try {
        const rendered = await renderShareCard({
          coords,
          bounds: bounds ?? [0, 0, 0, 0],
          title,
          subtitle,
          stats,
          photoUri: background === 'photo' ? photoUri : null,
          profile: background === 'elevation' ? profile : null,
          lineColor,
          format,
        });
        if (alive) setCard(rendered);
      } catch {
        if (alive) toast(s.shareCard.renderFailed);
      } finally {
        if (alive) setRendering(false);
      }
    })();

    return () => {
      alive = false;
    };
    // `stats` and `route` are memoised, so this runs on real changes rather than every render.
    // lineColor belongs in here: leave it out and the toggle silently does nothing.
    // format belongs in here for the same reason lineColor does.
  }, [session, route, stats, title, subtitle, background, lineColor, format, photoUri, profile, toast, s.shareCard.renderFailed]);

  const onPickPhoto = useCallback(async () => {
    // The out-of-process picker, not full library access: it returns one image without the app
    // ever holding permission to read the rest, which is both the privacy answer and what
    // Apple's data-minimisation guideline asks for.
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      exif: false,
    });
    if (res.canceled || !res.assets[0]) return;
    setPhotoUri(res.assets[0].uri);
    setBackground('photo');
  }, []);

  const onShare = useCallback(async () => {
    if (!cardUri) return;
    setBusy(true);
    try {
      // Our render, never the picked photo. Re-encoding is what dropped the original's GPS
      // EXIF, so this file is the only copy that is safe to hand to another app.
      await Sharing.shareAsync(cardUri, {
        mimeType: 'image/png',
        dialogTitle: s.shareCard.share,
      });
    } catch {
      toast(s.shareCard.shareFailed);
    } finally {
      setBusy(false);
    }
  }, [cardUri, toast, s.shareCard.share, s.shareCard.shareFailed]);

  const onCopy = useCallback(async () => {
    if (!cardUri) return;
    setBusy(true);
    try {
      const b64 = await new File(cardUri).base64();
      // expo-clipboard sniffs the first eight characters (ClipboardImage.kt): anything that is
      // not a PNG header gets re-compressed as JPEG, and the transparency composites onto
      // black. Bare base64 only — a data: prefix would fail the same sniff.
      if (!b64.startsWith('iVBORw0K')) throw new Error('not a PNG');
      await Clipboard.setImageAsync(b64);
      // Android 13+ shows its own clipboard confirmation; a second toast on top of it is noise.
      if (Platform.OS !== 'android' || Number(Platform.Version) <= 32) toast(s.shareCard.copied);
    } catch {
      toast(s.shareCard.copyFailed);
    } finally {
      setBusy(false);
    }
  }, [cardUri, toast, s.shareCard.copied, s.shareCard.copyFailed]);

  const onSave = useCallback(async () => {
    if (!cardUri) return;
    setBusy(true);
    try {
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (!perm.granted) {
        toast(s.shareCard.noPhotoAccess);
        return;
      }
      await MediaLibrary.saveToLibraryAsync(cardUri);
      toast(s.shareCard.saved);
    } catch {
      toast(s.shareCard.saveFailed);
    } finally {
      setBusy(false);
    }
  }, [cardUri, toast, s.shareCard.noPhotoAccess, s.shareCard.saved, s.shareCard.saveFailed]);

  const hasRoute = (route?.coords.length ?? 0) > 1;
  const sticker = format === 'sticker';

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 },
        ]}>
        <View style={styles.bar}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel={s.common.back}
            hitSlop={12}>
            <Icon name="back" size={22} color={c.tprim} />
          </Pressable>
          <View style={styles.pill}>
            <Text style={styles.pillText}>{s.shareCard.heading}</Text>
          </View>
        </View>

        {/* Shaped from the rendered file. A sticker's height varies with its route, and a box
            built from a fixed constant would letterbox the artwork — showing checkerboard bars
            for dead space the export does not actually contain. Shaped from whatever file is
            ON SCREEN, not from the format picked: while the next render is in flight the old
            one is still showing, and the box has to fit that one. */}
        <View style={[styles.preview, { aspectRatio: previewAspect }]}>
          {/* The checkerboard is how every image editor says "nothing here", and it is the
              fastest way to show a non-designer that the background really is absent rather
              than merely dark. */}
          {sticker ? (
            <View style={styles.checker} pointerEvents="none">
              {Array.from({ length: 8 * checkRows }, (_, i) => (
                <View
                  key={i}
                  style={[
                    styles.checkSq,
                    { height: `${100 / checkRows}%` },
                    ((i >> 3) + i) % 2 === 0 && styles.checkSqAlt,
                  ]}
                />
              ))}
            </View>
          ) : null}
          {cardUri ? (
            <Image source={{ uri: cardUri }} style={styles.previewImage} resizeMode="contain" />
          ) : null}
          {rendering ? (
            <View style={styles.previewBusy}>
              <ActivityIndicator color={c.acc} />
            </View>
          ) : null}
        </View>

        {!hasRoute ? <Text style={styles.warn}>{s.shareCard.noRoute}</Text> : null}

        <Text style={styles.label}>{s.shareCard.format}</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {(['card', 'sticker'] as ShareFormat[]).map((fk) => {
            const active = format === fk;
            return (
              <Pressable
                key={fk}
                onPress={() => setFormat(fk)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.segment, active && styles.segmentOn]}>
                <Text style={[styles.segmentText, active && styles.segmentTextOn]}>
                  {fk === 'card' ? s.shareCard.formatCard : s.shareCard.formatSticker}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {sticker ? <Text style={styles.hint}>{s.shareCard.stickerHint}</Text> : null}

        {/* A sticker has no background, so the control that picks one is not disabled — it is
            gone. A dead control is a question the screen cannot answer. */}
        {sticker ? null : (
          <>
        <Text style={styles.label}>{s.shareCard.background}</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {(['photo', 'elevation'] as Background[]).map((b) => {
            const active = background === b;
            return (
              <Pressable
                key={b}
                onPress={() => (b === 'photo' && !photoUri ? void onPickPhoto() : setBackground(b))}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={[styles.segment, active && styles.segmentOn]}>
                <Text style={[styles.segmentText, active && styles.segmentTextOn]}>
                  {b === 'photo' ? s.shareCard.photo : s.shareCard.elevation}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {background === 'photo' ? (
          <Pressable onPress={() => void onPickPhoto()} accessibilityRole="button" style={styles.secondary}>
            <Icon name="camera" size={17} color={c.tprim} />
            <Text style={styles.secondaryText}>{s.shareCard.choosePhoto}</Text>
          </Pressable>
        ) : null}
          </>
        )}

        {/* Sits with Background rather than with the trim: these two are the look controls,
            and the trim stays next to its permanence warning because it is a privacy control.
            The swatch reads its colour from LINE_STYLES, the same table the renderer uses —
            c.acc is #1F7A3D in the light palette while the card always draws #3FA35A, and a
            swatch that lies about the output is worse than no swatch at all. */}
        <Text style={styles.label}>{s.shareCard.lineColor}</Text>
        <View style={styles.segmented} accessibilityRole="radiogroup">
          {LINE_COLORS.map((k) => {
            const active = lineColor === k;
            const name = k === 'white' ? s.shareCard.lineWhite : s.shareCard.lineGreen;
            return (
              <Pressable
                key={k}
                onPress={() => setLineColor(k)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={name}
                style={[styles.segment, styles.lineChip, active && styles.segmentOn]}>
                {/* The name is always beside the swatch, so colour is never the only cue. */}
                <View style={[styles.swatch, { backgroundColor: LINE_STYLES[k].core }]} />
                <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{name}</Text>
              </Pressable>
            );
          })}
        </View>

        {hasRoute ? (
          <>
            <Text style={styles.label}>{s.report.trimLabel}</Text>
            <Text style={styles.hint}>{s.report.trimHint}</Text>
            <View style={styles.trimRow} accessibilityRole="radiogroup">
              {TRIM_CHOICES.map((m) => {
                const active = trimM === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setTrimM(m)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    style={[styles.trim, active && styles.trimOn]}>
                    <Text style={[styles.trimText, active && styles.trimTextOn]}>
                      {m === 0 ? s.report.trimOff : `${m}m`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.warn}>{s.shareCard.permanent}</Text>
          </>
        ) : null}

        {/* The emphasis inverts on a sticker, and it is not a style preference.
            Saving is the only route with no third party in it — expo-media-library streams
            the file into MediaStore without decoding it, so the alpha arrives intact. The
            share sheet is honest for "send it to my laptop" and lossy for the destinations
            somebody would pick from a sticker: WhatsApp and the Instagram feed re-encode to
            JPEG and composite the transparency onto black. */}
        <Pressable
          onPress={() => void (sticker ? onSave() : onShare())}
          disabled={!cardUri || busy}
          accessibilityRole="button"
          style={[styles.primary, (!cardUri || busy) && styles.disabled]}>
          <Icon name={sticker ? 'download' : 'share'} size={17} color={c.accInk} />
          <Text style={styles.primaryText}>{sticker ? s.shareCard.save : s.shareCard.share}</Text>
        </Pressable>

        {sticker ? (
          <Pressable
            onPress={() => void onCopy()}
            disabled={!cardUri || busy}
            accessibilityRole="button"
            style={[styles.secondary, (!cardUri || busy) && styles.disabled]}>
            <Icon name="copy" size={17} color={c.tprim} />
            <Text style={styles.secondaryText}>{s.shareCard.copy}</Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => void (sticker ? onShare() : onSave())}
          disabled={!cardUri || busy}
          accessibilityRole="button"
          style={[styles.secondary, (!cardUri || busy) && styles.disabled]}>
          <Icon name={sticker ? 'share' : 'download'} size={17} color={c.tprim} />
          <Text style={styles.secondaryText}>{sticker ? s.shareCard.share : s.shareCard.save}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 16, gap: 12 },

  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  pill: {
    height: 24,
    paddingHorizontal: 10,
    borderRadius: radius.round,
    backgroundColor: tint(c.tmut, 0.14),
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { ...type.captionMedium, color: c.tsec },

  // 9:16, so the preview is the exported file's own shape rather than a crop of it.
  preview: {
    aspectRatio: 9 / 16,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: { width: '100%', height: '100%' },
  /**
   * The transparency checker.
   *
   * DARK on purpose, and not from the palette. The sticker is white artwork with a thin
   * dark casing, so a light checker — the design-tool default, and what this tried first —
   * renders it as pale outlines on pale squares and shows the user nothing at all. The
   * preview's job is to display the artwork, not to match the app's chrome.
   *
   * Sized in percentages rather than aspectRatio: `width: '12.5%'` with `aspectRatio: 1`
   * resolved to zero height here, so the squares were laid out but invisible.
   */
  checker: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#3C403D',
  },
  /** Eight columns; the row count follows the box's shape so the squares stay square. */
  checkSq: { width: '12.5%' },
  checkSqAlt: { backgroundColor: '#2E322F' },
  previewBusy: { position: 'absolute' },

  label: { ...type.labelSemibold, color: c.tprim, marginTop: 4 },
  hint: { ...type.caption, color: c.tmut },
  warn: { ...type.caption, color: c.warning },

  segmented: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
  },
  segmentOn: { backgroundColor: tint(c.acc), borderColor: c.acc },
  segmentText: { ...type.label, color: c.tsec },
  lineChip: { flexDirection: 'row', gap: 8 },
  // c.card is #FFFFFF in the light palette, so without the border the white swatch is invisible.
  swatch: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: c.line },
  segmentTextOn: { color: c.acc },

  trimRow: { flexDirection: 'row', gap: 8 },
  trim: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
  },
  trimOn: { backgroundColor: tint(c.acc), borderColor: c.acc },
  trimText: { ...type.label, color: c.tsec },
  trimTextOn: { color: c.acc },

  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: c.acc,
    marginTop: 8,
  },
  primaryText: { ...type.bodySemibold, color: c.accInk },

  secondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
  },
  secondaryText: { ...type.labelSemibold, color: c.tprim },

  disabled: { opacity: 0.5 },
}));
