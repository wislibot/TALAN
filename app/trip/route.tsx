/**
 * Trip setup — Step 1 "Route". Shows the chosen trail, a route preview (expandable to
 * fullscreen), elevation + weather conditions, and the trip-details form. Trip name and
 * both dates are required, and the return date must not precede the start date;
 * Continue surfaces a red warning naming whichever of those is unsatisfied.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon } from '@/components/Icon';
import { ConditionsRow } from '@/components/trip/ConditionsRow';
import { DatePickerSheet, dateOnly, isBeforeDay, timeOf } from '@/components/trip/DatePickerSheet';
import { FullscreenMap } from '@/components/trip/FullscreenMap';
import { RoutePreview } from '@/components/trip/RoutePreview';
import { StepLayout } from '@/components/trip/StepLayout';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { useTrip } from '@/state/TripContext';

import { fonts } from '@/theme/typography';

type DateTarget = 'start' | 'end' | null;

/** "a, b, and c" — mirrors the prototype's joinList(). */
function joinList(items: string[]): string {
  if (items.length < 3) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

export default function RouteStepScreen() {
  const colors = useColors();
  const styles = useStyles();
  const s = useStrings();
  const { trail: chosen, tripName, startDate, returnDate, patch } = useTrip();
  const localize = useLocalizeTrail();
  const trail = chosen ? localize(chosen) : chosen;

  const [mapOpen, setMapOpen] = useState(false);
  const [dateTarget, setDateTarget] = useState<DateTarget>(null);
  const [warnActive, setWarnActive] = useState(false);

  const missing = [
    !tripName.trim() && s.trip.missingName,
    !startDate && s.trip.missingStart,
    !returnDate && s.trip.missingReturn,
  ].filter(Boolean) as string[];

  // The picker refuses past days, so an out-of-order pair is the one remaining way to
  // set a deadline that has already expired — and a trip started that way is overdue
  // on arrival, alerting the 留守人 before anyone has left the trailhead.
  const returnBeforeStart = isBeforeDay(returnDate, startDate);
  const blocked = missing.length > 0 || returnBeforeStart;

  // A blank field outranks an ordering problem: while either date is still empty
  // there is nothing to order, and "please add …" is the more useful thing to say.
  const warning = !warnActive ? null
    : missing.length > 0 ? `${s.trip.warnPrefix}${joinList(missing)}${s.trip.warnSuffix}`
    : returnBeforeStart ? s.trip.warnReturnBeforeStart
    : null;

  const showInvalid = warnActive && blocked;

  const handleContinue = () => {
    if (blocked) {
      setWarnActive(true);
      return;
    }
    setWarnActive(false);
    router.push('/trip/contact');
  };

  return (
    <>
      <StepLayout active={0} ctaLabel={s.common.continue} onContinue={handleContinue} warning={warning}>
        <Text style={[styles.title, trail?.nameZh ? styles.titleWithZh : null]}>“{trail?.name ?? 'Trail'}”</Text>
        {/* In English, the Chinese name as well — it is what the signs at the trailhead say. */}
        {trail?.nameZh ? <Text style={styles.titleZh}>{trail.nameZh}</Text> : null}

        <RoutePreview trailId={trail?.trailId} onExpand={() => setMapOpen(true)} />
        <ConditionsRow trail={trail ?? undefined} />

        <View style={styles.details}>
          <Text style={styles.detailsLabel}>{s.trip.details}</Text>

          <View style={styles.field}>
            <Text style={styles.fieldLabel}>{s.trip.tripName}</Text>
            <TextInput
              value={tripName}
              onChangeText={(v) => patch({ tripName: v })}
              placeholder={s.trip.tripNamePlaceholder}
              placeholderTextColor={colors.tmut}
              accessibilityLabel={s.trip.tripName}
              style={[styles.input, showInvalid && !tripName.trim() && styles.inputInvalid]}
            />
          </View>

          {/* Start and return sit side by side — the pair reads as one range, and the
              trip length is derived from them rather than entered separately. */}
          <View style={styles.dateRow}>
            <DateField
              label={s.trip.starts}
              value={startDate}
              placeholder={s.trip.selectDate}
              invalid={showInvalid && !startDate}
              onPress={() => setDateTarget('start')}
            />
            <DateField
              label={s.trip.returnBy}
              value={returnDate}
              placeholder={s.trip.selectDate}
              invalid={showInvalid && (!returnDate || returnBeforeStart)}
              onPress={() => setDateTarget('end')}
            />
          </View>
        </View>
      </StepLayout>

      <FullscreenMap visible={mapOpen} onClose={() => setMapOpen(false)} trailId={trail?.trailId} />
      <DatePickerSheet
        visible={dateTarget !== null}
        // Alpine starts are pre-dawn and returns are before dark; opening on those
        // saves most people any tapping at all.
        defaultHour={dateTarget === 'start' ? 6 : 18}
        value={dateTarget === 'start' ? startDate : returnDate}
        onSelect={(formatted) => patch(dateTarget === 'start' ? { startDate: formatted } : { returnDate: formatted })}
        onClose={() => setDateTarget(null)}
      />
    </>
  );
}

function DateField({
  label, value, placeholder, invalid, onPress,
}: {
  label: string; value: string; placeholder: string; invalid: boolean; onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const clock = timeOf(value);
  const time = clock ? `${String(clock.hh).padStart(2, '0')}:${String(clock.mm).padStart(2, '0')}` : null;
  return (
    <View style={[styles.field, styles.dateField]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || placeholder}`}
        style={[styles.input, styles.dateInput, invalid && styles.inputInvalid]}>
        {/* Date and time are stacked: side by side these two fields are too narrow to
            hold "Mmm D, YYYY HH:MM" on one line, and it silently truncated. */}
        <View style={styles.dateValue}>
          <Text numberOfLines={1} style={value ? styles.dateText : styles.datePlaceholder}>
            {value ? dateOnly(value) : placeholder}
          </Text>
          {time ? <Text numberOfLines={1} style={styles.dateTime}>{time}</Text> : null}
        </View>
        <Icon name="calendar" size={18} color={colors.tmut} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  title: {
    fontFamily: fonts.bold, fontSize: 26, color: c.tprim, lineHeight: 30,
    marginTop: 8, marginBottom: 18, marginHorizontal: 2,
  },
  titleWithZh: { marginBottom: 4 },
  titleZh: { fontFamily: fonts.medium, fontSize: 15, color: c.tsec, marginBottom: 18, marginHorizontal: 4 },

  details: { gap: 16 },
  detailsLabel: { fontFamily: fonts.bold, fontSize: 18, color: c.tprim },
  field: { gap: 8 },
  fieldLabel: { fontFamily: fonts.semibold, fontSize: 13, color: c.tsec },
  input: {
    height: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.card,
    borderWidth: 1, borderColor: c.line, color: c.tprim,
    fontFamily: fonts.regular, fontSize: 15,
  },
  inputInvalid: { borderColor: c.danger },

  dateRow: { flexDirection: 'row', gap: 12 },
  dateField: { flex: 1, minWidth: 0 },
  dateInput: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingHorizontal: 12, height: 56 },
  dateValue: { flexShrink: 1, gap: 1 },
  dateText: { fontFamily: fonts.regular, fontSize: 15, color: c.tprim },
  datePlaceholder: { fontFamily: fonts.regular, fontSize: 15, color: c.tmut },
  dateTime: { fontFamily: fonts.semibold, fontSize: 12, color: c.acc },
}));
