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

import { makeStyles } from '@/state/ThemeContext';
import { radius } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function formatDate(y: number, m: number, d: number): string {
  return `${MON[m]} ${d}, ${y}`;
}

/** Parses our own "Mmm D, YYYY" format. Explicit rather than relying on Date.parse. */
export function parseDate(formatted: string): Date | null {
  const m = /^([A-Za-z]{3}) (\d{1,2}), (\d{4})$/.exec(formatted.trim());
  if (!m) return null;
  const month = MON.indexOf(m[1]);
  if (month < 0) return null;
  return new Date(Number(m[3]), month, Number(m[2]));
}

/**
 * Trip length in days, counted inclusively — a same-day trip is 1 day, and
 * Jul 15 → Jul 17 is 3 days. Returns null if either date is missing/unparseable.
 */
export function daysBetween(start: string, end: string): number | null {
  const a = parseDate(start);
  const b = parseDate(end);
  if (!a || !b) return null;
  const diff = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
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
  return a.getTime() < b.getTime();
}

/** The month a value sits in, falling back to the current month when there is none. */
function monthOf(value: string): { y: number; m: number } {
  const d = parseDate(value) ?? new Date();
  return { y: d.getFullYear(), m: d.getMonth() };
}

interface DatePickerSheetProps {
  visible: boolean;
  /** currently selected value, as "Mmm D, YYYY" */
  value: string;
  onSelect: (formatted: string) => void;
  onClose: () => void;
}

export function DatePickerSheet({ visible, value, onSelect, onClose }: DatePickerSheetProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [cursor, setCursor] = useState(() => monthOf(value));

  // Re-anchor each time the sheet opens: on the selected date's month if there is one,
  // otherwise the current month. The sheet stays mounted between visits, so without
  // this the grid would still sit wherever the last visit left it — including on the
  // *other* field's month, since Starts and Return by share this component.
  useEffect(() => {
    if (visible) setCursor(monthOf(value));
  }, [visible, value]);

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
            const selected = value === formatted;
            // Today is still fair game — a trip can start the morning you plan it.
            const past = new Date(cursor.y, cursor.m, d).getTime() < today.getTime();
            return (
              <Pressable
                key={d}
                disabled={past}
                onPress={() => { onSelect(formatted); onClose(); }}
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
      </View>
    </Modal>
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
  nav: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: c.card,
    borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center',
  },
  navText: { fontFamily: fonts.medium, fontSize: 18, color: c.tprim, lineHeight: 22 },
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
