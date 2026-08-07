/**
 * DatePickerSheet — the calendar bottom sheet from the Route step. Month header with
 * prev/next, weekday row, and a day grid; the selected day is an accent disc.
 *
 * Days before today are greyed and unpressable, and the grid opens on the current
 * month rather than a fixed one. This is a safety constraint, not a nicety: a trip
 * whose return date is already past starts life overdue, which on a dead-man's switch
 * means alerting the user's 留守人 the moment they tap "Start trip".
 *
 * FLAGGED: kept as a custom calendar rather than the platform date picker so it matches
 * the prototype's dark styling exactly (a native picker would look foreign here).
 */
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStrings } from '@/i18n';
import { makeStyles } from '@/state/ThemeContext';
import { radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function formatDate(y: number, m: number, d: number): string {
  return `${MON[m]} ${d}, ${y}`;
}

/** "Mmm D, YYYY HH:MM" — the date form plus a 24h clock. */
export function formatDateTime(y: number, m: number, d: number, hh: number, mm: number): string {
  return `${formatDate(y, m, d)} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Parses our own format. The time is optional so values stored before times existed
 * still read back — those simply land at midnight, which is what they always meant.
 */
export function parseDate(formatted: string): Date | null {
  const m = /^([A-Za-z]{3}) (\d{1,2}), (\d{4})(?: (\d{2}):(\d{2}))?$/.exec(formatted.trim());
  if (!m) return null;
  const month = MON.indexOf(m[1]);
  if (month < 0) return null;
  return new Date(Number(m[3]), month, Number(m[2]), Number(m[4] ?? 0), Number(m[5] ?? 0));
}

/** The date part alone, for fields too narrow to show date and time on one line. */
export function dateOnly(formatted: string): string {
  return formatted.replace(/\s+\d{2}:\d{2}$/, '').trim();
}

/** The clock part, or null when the value carries only a date. */
export function timeOf(formatted: string): { hh: number; mm: number } | null {
  const m = /(\d{2}):(\d{2})$/.exec(formatted.trim());
  return m ? { hh: Number(m[1]), mm: Number(m[2]) } : null;
}

/** Drops the clock so two values can be compared as calendar days. */
function atMidnight(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Trip length in days, counted inclusively — a same-day trip is 1 day, and
 * Jul 15 → Jul 17 is 3 days. Compared at day granularity, so a 06:00 start and an
 * 18:00 return on the same day is still one day rather than a fraction.
 */
export function daysBetween(start: string, end: string): number | null {
  const a = parseDate(start);
  const b = parseDate(end);
  if (!a || !b) return null;
  const diff = Math.round((atMidnight(b).getTime() - atMidnight(a).getTime()) / 86400000) + 1;
  return diff > 0 ? diff : null;
}

/** Local midnight today — the floor for every date this wizard accepts. */
function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * True when both dates parse and `end` falls on an earlier day than `start`.
 * Separate from daysBetween(), which folds "out of order" and "unparseable" into the
 * same null and so cannot tell a real ordering problem from a blank field.
 */
export function isBeforeDay(end: string, start: string): boolean {
  const a = parseDate(end);
  const b = parseDate(start);
  if (!a || !b) return false;
  // Compared as days: returning at 06:00 on the day you left is early in the morning,
  // not an out-of-order plan, and should not be rejected as one.
  return atMidnight(a).getTime() < atMidnight(b).getTime();
}

/** The month a value sits in, falling back to the current month when there is none. */
function monthOf(value: string): { y: number; m: number } {
  const d = parseDate(value) ?? new Date();
  return { y: d.getFullYear(), m: d.getMonth() };
}

interface DatePickerSheetProps {
  visible: boolean;
  /** currently selected value, as "Mmm D, YYYY" or "Mmm D, YYYY HH:MM" */
  value: string;
  onSelect: (formatted: string) => void;
  onClose: () => void;
  /** Hour the time step opens on when the value carries no time of its own. */
  defaultHour?: number;
}

/** Minutes move in quarters — finer than that is false precision for a trip plan. */
const MINUTE_STEP = 15;

export function DatePickerSheet({ visible, value, onSelect, onClose, defaultHour = 6 }: DatePickerSheetProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const [cursor, setCursor] = useState(() => monthOf(value));
  // Picking a day advances to the clock rather than closing: a deadline accurate only
  // to the day is what makes an evening return look overdue from midnight.
  const [step, setStep] = useState<'day' | 'time'>('day');
  const [pending, setPending] = useState<{ y: number; m: number; d: number } | null>(null);
  const [clock, setClock] = useState(() => timeOf(value) ?? { hh: defaultHour, mm: 0 });

  // Re-anchor each time the sheet opens: on the selected date's month if there is one,
  // otherwise the current month. The sheet stays mounted between visits, so without
  // this the grid would still sit wherever the last visit left it — including on the
  // *other* field's month, since Starts and Return by share this component.
  useEffect(() => {
    if (!visible) return;
    setCursor(monthOf(value));
    setStep('day');
    setPending(null);
    setClock(timeOf(value) ?? { hh: defaultHour, mm: 0 });
  }, [visible, value, defaultHour]);

  const today = startOfToday();
  const first = new Date(cursor.y, cursor.m, 1).getDay();
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: first }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  // Nothing before this month is selectable, so paging back to an all-dead grid is a
  // blind alley — stop at the current month instead.
  const atFloor =
    cursor.y < today.getFullYear() ||
    (cursor.y === today.getFullYear() && cursor.m <= today.getMonth());

  const shift = (delta: number) =>
    setCursor((c) => {
      const next = new Date(c.y, c.m + delta, 1);
      return { y: next.getFullYear(), m: next.getMonth() };
    });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close date picker" />
      <View style={[styles.panel, { paddingBottom: insets.bottom + 22 }]}>
        <View style={styles.grabber} />

        {step === 'time' && pending ? (
          <View style={styles.timeStep}>
            <View style={styles.head}>
              <Pressable
                onPress={() => setStep('day')}
                accessibilityRole="button"
                accessibilityLabel={s.trip.backToCalendar}
                style={styles.nav}>
                <Text style={styles.navText}>‹</Text>
              </Pressable>
              <Text style={styles.month}>{formatDate(pending.y, pending.m, pending.d)}</Text>
              {/* Balances the back button so the date stays centred — deliberately not
                  styles.nav, which would draw an empty button that invites a tap. */}
              <View style={styles.navSpacer} />
            </View>

            <Text style={styles.timeLabel}>{s.trip.timeLabel}</Text>

            <View style={styles.clockRow}>
              <Spinner
                label={s.trip.hour}
                value={String(clock.hh).padStart(2, '0')}
                onDown={() => setClock((t) => ({ ...t, hh: (t.hh + 23) % 24 }))}
                onUp={() => setClock((t) => ({ ...t, hh: (t.hh + 1) % 24 }))}
              />
              <Text style={styles.colon}>:</Text>
              <Spinner
                label={s.trip.minute}
                value={String(clock.mm).padStart(2, '0')}
                onDown={() => setClock((t) => ({ ...t, mm: (t.mm + 60 - MINUTE_STEP) % 60 }))}
                onUp={() => setClock((t) => ({ ...t, mm: (t.mm + MINUTE_STEP) % 60 }))}
              />
            </View>

            <Pressable
              onPress={() => {
                onSelect(formatDateTime(pending.y, pending.m, pending.d, clock.hh, clock.mm));
                onClose();
              }}
              accessibilityRole="button"
              style={styles.done}>
              <Text style={styles.doneText}>{s.common.done}</Text>
            </Pressable>
          </View>
        ) : (
        <>
        <View style={styles.head}>
          <Pressable
            onPress={() => shift(-1)}
            disabled={atFloor}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            accessibilityState={{ disabled: atFloor }}
            style={[styles.nav, atFloor && styles.navDisabled]}>
            <Text style={styles.navText}>‹</Text>
          </Pressable>
          <Text style={styles.month}>{MONTHS[cursor.m]} {cursor.y}</Text>
          <Pressable onPress={() => shift(1)} accessibilityRole="button" accessibilityLabel="Next month" style={styles.nav}>
            <Text style={styles.navText}>›</Text>
          </Pressable>
        </View>

        <View style={styles.dow}>
          {DOW.map((d, i) => <Text key={`${d}${i}`} style={styles.dowText}>{d}</Text>)}
        </View>

        <View style={styles.grid}>
          {cells.map((d, i) => {
            if (d === null) return <View key={`e${i}`} style={styles.cell} />;
            const formatted = formatDate(cursor.y, cursor.m, d);
            const selected = value.startsWith(formatted);
            // Today is still fair game — a trip can start the morning you plan it.
            const past = new Date(cursor.y, cursor.m, d).getTime() < today.getTime();
            return (
              <Pressable
                key={d}
                disabled={past}
                onPress={() => { setPending({ y: cursor.y, m: cursor.m, d }); setStep('time'); }}
                accessibilityRole="button"
                accessibilityLabel={formatted}
                accessibilityState={{ selected, disabled: past }}
                style={styles.cell}>
                <View style={[styles.day, selected && styles.daySel]}>
                  <Text style={[styles.dayText, past && styles.dayTextPast, selected && styles.dayTextSel]}>{d}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        </>
        )}
      </View>
    </Modal>
  );
}

/** One column of the clock: a big readout with generous +/- targets either side. */
function Spinner({
  label, value, onUp, onDown,
}: { label: string; value: string; onUp: () => void; onDown: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.spinner}>
      <Pressable onPress={onUp} accessibilityRole="button" accessibilityLabel={`${label} up`} style={styles.spinBtn}>
        <Text style={styles.spinBtnText}>+</Text>
      </Pressable>
      <Text style={styles.spinValue}>{value}</Text>
      <Pressable onPress={onDown} accessibilityRole="button" accessibilityLabel={`${label} down`} style={styles.spinBtn}>
        <Text style={styles.spinBtnText}>−</Text>
      </Pressable>
      <Text style={styles.spinLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  panel: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: c.bg,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 14,
  },
  grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: c.line, alignSelf: 'center', marginVertical: 11 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, paddingBottom: 14 },
  month: { fontFamily: fonts.bold, fontSize: 16, color: c.tprim },

  timeStep: { paddingBottom: 6 },
  timeLabel: { fontFamily: fonts.regular, fontSize: 13, color: c.tsec, textAlign: 'center', marginTop: 2 },
  clockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 14 },
  colon: { fontFamily: fonts.bold, fontSize: 30, color: c.tmut, marginBottom: 22 },
  spinner: { alignItems: 'center', gap: 6 },
  // 56pt targets: this gets tapped with cold hands, sometimes gloved.
  spinBtn: {
    width: 78, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  spinBtnText: { fontFamily: fonts.bold, fontSize: 24, color: c.tprim },
  spinValue: { fontFamily: fonts.bold, fontSize: 34, color: c.tprim, letterSpacing: 1 },
  spinLabel: { fontFamily: fonts.medium, fontSize: 12, color: c.tmut },
  done: {
    marginTop: 20, minHeight: 54, borderRadius: radius.md, backgroundColor: c.acc,
    alignItems: 'center', justifyContent: 'center',
  },
  doneText: { fontFamily: fonts.bold, fontSize: 16, color: c.accInk },
  nav: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: c.card,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  navText: { fontFamily: fonts.medium, fontSize: 18, color: c.tprim, lineHeight: 22 },
  navSpacer: { width: 36, height: 36 },
  navDisabled: { opacity: 0.4 },

  dow: { flexDirection: 'row', marginBottom: 6 },
  dowText: { flex: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 11, color: c.tmut },

  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', padding: 1 },
  day: { width: '100%', height: '100%', borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  daySel: { backgroundColor: c.acc },
  dayText: { fontFamily: fonts.regular, fontSize: 14, color: c.tprim },
  // Deliberately below the AA floor the rest of the palette holds to: these days are
  // inert, and WCAG 1.4.3 exempts disabled controls. Reading as unavailable at a
  // glance matters more here than reading as text.
  dayTextPast: { color: c.tmut, opacity: 0.55 },
  dayTextSel: { fontFamily: fonts.bold, color: '#fff' },
}));
