import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, fontWeight, radius, spacing } from '@/components/map/theme/tokens';
import type { OfflineRegionController } from '../hooks/useOfflineRegion';
import { formatBytes } from '../lib/offlineManager';
import type { DownloadState, OfflineRegionDef } from '../types';

interface OfflinePanelProps {
  region: OfflineRegionDef;
  controller: OfflineRegionController;
}

const BADGE: Record<DownloadState, { label: string; color: string }> = {
  absent: { label: 'Not downloaded', color: colors.textSecondary },
  downloading: { label: 'Downloading…', color: colors.accent },
  complete: { label: 'Offline ready', color: colors.success },
  error: { label: 'Failed', color: colors.danger },
};

/**
 * Bottom card that drives the single-region offline download: shows the region,
 * its on-device size (0 before, the pack size after — the spike's "before/after
 * storage" requirement), a progress bar, and download/delete actions.
 */
export function OfflinePanel({ region, controller }: OfflinePanelProps) {
  const { status, busy, error, download, remove } = controller;
  const badge = BADGE[status.state];
  const isDownloading = status.state === 'downloading';
  const isComplete = status.state === 'complete';

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text style={styles.title}>{region.name}</Text>
          <Text style={styles.subtitle}>{region.subtitle}</Text>
        </View>
        <View style={[styles.badge, { borderColor: badge.color }]}>
          <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
        </View>
      </View>

      <View style={styles.statsRow}>
        <Stat label="On device" value={formatBytes(status.bytes)} />
        <Stat label="Tiles" value={isComplete || isDownloading ? String(status.tileCount) : '—'} />
        <Stat label="Zoom" value={`z${region.minZoom}–z${region.maxZoom}`} />
      </View>

      {isDownloading ? (
        <View style={styles.progressBlock}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.round(status.percentage)}%` }]} />
          </View>
          <Text style={styles.progressLabel}>{Math.round(status.percentage)}%</Text>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={styles.actions}>
        {isComplete ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => void remove()}
            disabled={busy}
            style={({ pressed }) => [
              styles.button,
              styles.dangerButton,
              pressed && styles.dangerButtonPressed,
              busy && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.dangerLabel}>Delete offline pack</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => void download()}
            disabled={busy}
            style={({ pressed }) => [
              styles.button,
              styles.accentButton,
              pressed && styles.accentButtonPressed,
              busy && styles.buttonDisabled,
            ]}
          >
            {busy ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <Text style={styles.accentLabel}>
                {status.state === 'error' ? 'Retry download' : 'Download region'}
              </Text>
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  headerText: {
    flexShrink: 1,
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    marginTop: 2,
  },
  badge: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
  stat: {
    flex: 1,
  },
  statValue: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    color: colors.textPrimary,
  },
  statLabel: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  progressBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  progressTrack: {
    flex: 1,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.track,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  progressLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.textSecondary,
    width: 42,
    textAlign: 'right',
  },
  error: {
    fontSize: fontSize.sm,
    color: colors.danger,
  },
  actions: {
    flexDirection: 'row',
  },
  button: {
    flex: 1,
    height: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  accentButton: {
    backgroundColor: colors.accent,
  },
  accentButtonPressed: {
    backgroundColor: colors.accentPressed,
  },
  accentLabel: {
    color: colors.textInverse,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  dangerButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  dangerButtonPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  dangerLabel: {
    color: colors.danger,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
});
