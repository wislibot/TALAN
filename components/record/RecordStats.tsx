/**
 * The numbers, at two levels of detail.
 *
 * `PrimaryStat` is what the `peek` sheet shows — one figure, large enough to read at
 * arm's length in bad light. `StatGrid` is the `half` sheet: everything, for a glance
 * at a junction.
 *
 * Distance leads rather than pace. Pace is the headline for running; for a Taiwanese
 * hike the questions are "how far in" and "how much climbing left", and pace on a
 * 3,000 m scramble is noise. Elevation is the second-class citizen everywhere else
 * and a primary concern here.
 *
 * That argument is true of scrambles and false of a flat 5 km along a river, which is
 * why exactly ONE cell now follows the activity the walker picked. Five of the six are
 * identical for every type, and hike and walk are byte-identical to what shipped before
 * the label existed, so the default path has no visual diff. Sunset and Altitude never
 * move whatever the activity is — they are safety instruments, not sport trivia.
 *
 * Values use the mono type tokens. They change every second, and proportional digits
 * make a number jitter sideways as it counts — mono keeps the columns still.
 */
import * as Clipboard from 'expo-clipboard';
import * as SunCalc from 'suncalc';
import { Pressable, Text, View } from 'react-native';

import { useToast } from '@/components/ui/Toast';
import { useStrings } from '@/i18n';
import { formatPace, formatSpeed } from '@/lib/tracking/activity';
import type { TrackSession } from '@/lib/tracking/db';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { type } from '@/theme/typography';

/** `1.2 km` above a kilometre, `840 m` below it — never `0.84 km`. */
export function formatDistance(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} km` : `${Math.round(metres)} m`;
}

/** `h:mm:ss` past an hour, `m:ss` below. Leading zeroes only where they help. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/**
 * `2026/08/18 14:32` — the timestamp a saved track is identified by.
 *
 * Deliberately numeric and year-first rather than `Intl`-formatted. Month names would
 * need translating, and locale-aware ordering makes `08/18` and `18/08` both plausible
 * readings of the same string. Year-first is unambiguous in every locale the app
 * supports, and it sorts.
 */
export function formatSessionDate(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * A fix older than this is stale enough that the numbers beside it are history.
 *
 * The recorder writes `last_batch_at` on every batch it hears from the OS, including the
 * ones it drops — which is the only thing separating a hiker resting at a junction from a
 * foreground service Android has quietly killed.
 */
const STALE_FIX_MS = 60_000;

/** Under an hour of daylight, the sunset figure stops being trivia and starts being a decision. */
const DUSK_WARN_MS = 60 * 60_000;

/**
 * Sunset for where the walker actually is, computed offline.
 *
 * A clock time rather than a countdown: a countdown goes negative after dark and needs a
 * special case, a clock time never does. Labelled "sunset" and not "dark" on purpose — in
 * Taiwan's valleys the ridges bring real darkness well before sea-level sunset, so this is
 * the optimistic bound and must not be read as the pessimistic one.
 */
function sunsetAt(lat: number | null, lng: number | null, now: number): Date | null {
  if (lat == null || lng == null) return null;
  // Inside the polar circles sunset does not occur and suncalc returns an Invalid Date.
  // Taiwan will never hit that, but a null here is one line and a crash is not.
  const at = SunCalc.getTimes(new Date(now), lat, lng).sunset as Date | null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

function clockOf(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

interface StatsProps {
  session: TrackSession | null;
  /** Wall-clock elapsed, which the session row does not store. */
  elapsedMs: number;
}

export function PrimaryStat({ session, elapsedMs, live = false }: StatsProps & { live?: boolean }) {
  const styles = useStyles();
  const s = useStrings();

  /**
   * Is the recorder still being fed?
   *
   * This replaces the old "Points" cell, which was the count of rows written and could not
   * answer the question anyone actually had. It was a bad proxy too: the jitter gate drops
   * fixes from a stationary phone, so a resting hiker's count stops climbing exactly as if
   * the service had died. `last_batch_at` moves either way.
   */
  const stale = session?.last_batch_at == null || Date.now() - session.last_batch_at > STALE_FIX_MS;

  return (
    <View style={styles.primaryWrap}>
      <Text style={styles.primaryValue}>{formatDistance(session?.distance_m ?? 0)}</Text>
      <View style={styles.primaryMeta}>
        {live ? (
          <View
            style={[styles.dot, stale && styles.dotStale]}
            accessibilityLabel={stale ? s.record.barStopped : s.record.barRecording}
          />
        ) : null}
        <Text style={styles.primaryLabel}>
          {s.record.distance} · {formatDuration(elapsedMs)}
        </Text>
      </View>
    </View>
  );
}

/**
 * Where the walker is, in the form somebody reads down a phone to a rescue dispatcher.
 *
 * The app has known this number to five decimals since the first fix and has never shown it.
 * Five decimals is about a metre, which is far past what the fix is worth, but it is the
 * form 119 asks for and rounding it here would only invite a second question.
 */
export function PositionRow({ session }: { session: TrackSession | null }) {
  const styles = useStyles();
  const s = useStrings();
  const c = useColors();
  const toast = useToast();

  const lat = session?.last_lat ?? null;
  const lng = session?.last_lng ?? null;
  if (lat == null || lng == null) return null;

  const text = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  const age = session?.last_at == null ? 0 : Date.now() - session.last_at;

  return (
    <View style={styles.position}>
      <View style={styles.positionText}>
        <Text style={styles.positionLabel}>{s.record.position}</Text>
        <Text style={styles.positionValue} selectable>
          {text}
        </Text>
        {/* Only when it matters. A number read aloud as current, that is ten minutes old,
            sends people to the wrong place. */}
        {age > STALE_FIX_MS ? (
          <Text style={styles.positionStale}>
            {s.record.fixAge.replace('{t}', formatDuration(age))}
          </Text>
        ) : null}
      </View>
      <Pressable
        onPress={() => {
          void Clipboard.setStringAsync(text);
          toast(s.record.positionCopied);
        }}
        accessibilityRole="button"
        accessibilityLabel={s.record.copyPosition}
        hitSlop={12}
        style={styles.copy}>
        <Text style={[styles.copyText, { color: c.acc }]}>{s.record.copyPosition}</Text>
      </Pressable>
    </View>
  );
}

export function StatGrid({ session, elapsedMs }: StatsProps) {
  const styles = useStyles();
  const s = useStrings();

  const sunset = sunsetAt(session?.last_lat ?? null, session?.last_lng ?? null, Date.now());
  // Amber inside the last hour of light, which is roughly when the standard advice says to
  // be making the turn-back decision rather than starting to think about it.
  const dusk = sunset != null && sunset.getTime() - Date.now() < DUSK_WARN_MS;

  const cells: { label: string; value: string; warn?: boolean }[] = [
    { label: s.record.distance, value: formatDistance(session?.distance_m ?? 0) },
    { label: s.record.elapsed, value: formatDuration(elapsedMs) },
    { label: s.record.moving, value: formatDuration(session?.moving_ms ?? 0) },
    // The one cell that follows the activity. Units follow it too: min/km is what
    // runners read, km/h is what cyclists read, and walking gets neither.
    session?.activity === 'run'
      ? {
          label: s.record.pace,
          value: formatPace(session.distance_m, session.moving_ms),
        }
      : session?.activity === 'ride'
        ? {
            label: s.record.speed,
            value: formatSpeed(session.distance_m, session.moving_ms),
          }
        : { label: s.record.ascent, value: `${Math.round(session?.ascent_m ?? 0)} m` },
    {
      label: s.record.altitude,
      // Omitted rather than guessed when there is no reading — the app's rule is that
      // a figure the source does not carry does not appear.
      value: session?.last_alt_m == null ? '—' : `${Math.round(session.last_alt_m)} m`,
    },
    { label: s.record.sunset, value: sunset ? clockOf(sunset) : '—', warn: dusk },
  ];

  return (
    <View style={styles.grid}>
      {cells.map((cell) => (
        <View key={cell.label} style={styles.cell}>
          <Text style={[styles.cellValue, cell.warn && styles.cellValueWarn]}>{cell.value}</Text>
          <Text style={styles.cellLabel}>{cell.label}</Text>
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  primaryWrap: { paddingHorizontal: 20, paddingTop: 2, gap: 2 },
  primaryValue: { ...type.monoDisplay, color: c.tprim },
  primaryMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  primaryLabel: { ...type.caption, color: c.tsec },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.acc },
  dotStale: { backgroundColor: c.warning },

  position: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  positionText: { flex: 1, gap: 2 },
  positionLabel: { ...type.caption, color: c.tsec },
  positionValue: { ...type.mono, color: c.tprim },
  positionStale: { ...type.caption, color: c.warning },
  copy: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  copyText: { ...type.captionMedium },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    paddingTop: 4,
    rowGap: 18,
  },
  // Thirds, so six cells make two tidy rows on every phone width.
  cell: { width: '33.33%', gap: 2 },
  cellValue: { ...type.monoLarge, color: c.tprim },
  cellValueWarn: { color: c.warning },
  cellLabel: { ...type.caption, color: c.tmut },
}));
