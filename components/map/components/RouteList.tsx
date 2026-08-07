import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, fontSize, fontWeight, radius, spacing } from '@/components/map/theme/tokens';
import { formatDistance } from '../route/gpx';
import type { TrailSummary } from '../types';

interface RouteListProps {
  items: TrailSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}

/**
 * A searchable, tappable list of trails. Picking one selects it (the map then
 * centres on the trail); the header's × closes the list.
 */
export function RouteList({ items, selectedId, onSelect, onClose }: RouteListProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((t) => t.search.includes(q));
  }, [items, query]);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Trails ({items.length})</Text>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close trail list"
          hitSlop={8}
        >
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.searchRow}>
        <Text style={styles.searchIcon}>🔍</Text>
        <TextInput
          style={styles.search}
          placeholder="Search trails…"
          placeholderTextColor={colors.textSecondary}
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
        />
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        initialNumToRender={12}
        ListEmptyComponent={<Text style={styles.empty}>No trails match “{query}”.</Text>}
        renderItem={({ item }) => {
          const selected = item.id === selectedId;
          return (
            <Pressable
              onPress={() => onSelect(item.id)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.item,
                selected && styles.itemSelected,
                pressed && styles.itemPressed,
              ]}
            >
              <View style={styles.itemText}>
                <Text
                  style={[styles.itemName, selected && styles.itemNameSelected]}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
                {item.lengthMeters > 0 ? (
                  <Text style={styles.itemStats}>{formatDistance(item.lengthMeters)}</Text>
                ) : null}
              </View>
              <Text style={[styles.chevron, selected && styles.chevronSelected]}>›</Text>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    maxHeight: 340,
    alignSelf: 'stretch',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  close: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
    paddingHorizontal: spacing.xs,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  searchIcon: {
    fontSize: fontSize.sm,
    marginRight: spacing.xs,
  },
  search: {
    flex: 1,
    paddingVertical: spacing.sm,
    color: colors.textPrimary,
    fontSize: fontSize.sm,
  },
  list: {
    flexGrow: 0,
  },
  empty: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginHorizontal: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderLeftWidth: 3,
    borderLeftColor: 'transparent',
  },
  itemSelected: {
    backgroundColor: colors.surfaceMuted,
    borderLeftColor: colors.accent,
  },
  itemPressed: {
    backgroundColor: colors.surfaceMuted,
  },
  itemText: {
    flexShrink: 1,
  },
  itemName: {
    color: colors.textPrimary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  itemNameSelected: {
    color: colors.accent,
  },
  itemStats: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  chevron: {
    color: colors.textSecondary,
    fontSize: fontSize.md,
  },
  chevronSelected: {
    color: colors.accent,
  },
});
