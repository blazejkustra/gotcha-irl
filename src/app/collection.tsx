import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { RARITIES, type Rarity } from '@shared/rating';
import { JobStrip } from '@/components/JobStrip';
import { useItems } from '@/hooks/useItems';
import { useOpenJobs } from '@/hooks/useJob';
import { useSettings } from '@/hooks/useSettings';
import { loadDemoCollection } from '@/lib/demo';
import { filterItems, sortItems, type Item, type SortKey } from '@/lib/items';
import { border, colors, palette, rarityColors, space } from '@/theme/tokens';
import { Chip } from '@/ui/Chip';
import { CollectionTile } from '@/ui/CollectionTile';
import { PixelButton } from '@/ui/PixelButton';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { T } from '@/ui/T';

type Filter = Rarity | 'All' | 'Unrated';
const FILTERS: readonly Filter[] = ['All', ...RARITIES, 'Unrated'];
const SORTS: readonly { key: SortKey; label: string }[] = [
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'rarity', label: 'Rarest' },
];

function filterTint(filter: Filter) {
  if (filter === 'All') return palette.mint;
  if (filter === 'Unrated') return palette.slate;
  return rarityColors[filter];
}

function rarestOf(items: readonly Item[]): Rarity | null {
  const ranks = items.map((item) => (item.rating ? RARITIES.indexOf(item.rating.rarity) : -1));
  const best = Math.max(-1, ...ranks);
  return best >= 0 ? RARITIES[best]! : null;
}

function Header({ items }: { readonly items: readonly Item[] }) {
  const rarest = rarestOf(items);
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <T variant="display" accessibilityRole="header">
          Collection
        </T>
        <T variant="small" color={colors.textMuted}>
          {items.length === 1 ? '1 caught' : `${items.length} caught`}
          {rarest ? ` · best: ${rarest}` : ''}
        </T>
      </View>
      <Pressable
        onPress={() => router.push('/settings')}
        accessibilityRole="button"
        accessibilityLabel="Settings"
        hitSlop={8}
        style={styles.settingsButton}
      >
        <T variant="label">Settings</T>
      </Pressable>
    </View>
  );
}

function EmptyCollection() {
  const [loading, setLoading] = useState(false);
  return (
    <View style={styles.empty}>
      <StateView
        kind="empty"
        title="Nothing caught yet"
        message="Scan an object around you, or load the 5 demo collectibles to look around first."
      />
      <PixelButton
        label={loading ? 'Loading demo…' : 'Load demo collection'}
        kind="secondary"
        disabled={loading}
        onPress={() => {
          setLoading(true);
          void loadDemoCollection().finally(() => setLoading(false));
        }}
      />
    </View>
  );
}

export default function Collection() {
  const { items, error, reload } = useItems();
  const jobs = useOpenJobs();
  const settings = useSettings();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<Filter>('All');
  const [sort, setSort] = useState<SortKey>('newest');

  const visible = useMemo(() => sortItems(filterItems(items ?? [], filter), sort), [items, filter, sort]);
  const shimmer = !reduceMotion;

  const renderControls = () => (
    <View style={styles.controls}>
      <JobStrip jobs={jobs} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {FILTERS.map((option) => (
          <Chip
            key={option}
            label={option}
            selected={filter === option}
            tint={filterTint(option)}
            onPress={() => setFilter(option)}
            accessibilityLabel={`Show ${option === 'All' ? 'all rarities' : option}`}
          />
        ))}
      </ScrollView>
      <View style={styles.sortRow}>
        <T variant="small" color={colors.textMuted}>
          Sort
        </T>
        {SORTS.map((option) => (
          <Chip
            key={option.key}
            label={option.label}
            selected={sort === option.key}
            tint={palette.sky}
            onPress={() => setSort(option.key)}
            accessibilityLabel={`Sort by ${option.label.toLowerCase()}`}
          />
        ))}
      </View>
    </View>
  );

  const renderBody = () => {
    if (error) {
      return <StateView kind="error" title="Could not open your collection" message={error.message} actionLabel="Try again" onAction={reload} />;
    }
    if (!items || !settings) return <StateView kind="loading" title="Opening collection" />;
    if (items.length === 0) {
      return (
        <ScrollView contentContainerStyle={styles.emptyScroll}>
          <JobStrip jobs={jobs} />
          <EmptyCollection />
        </ScrollView>
      );
    }
    return (
      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.column}
        contentContainerStyle={styles.grid}
        ListHeaderComponent={renderControls()}
        ListEmptyComponent={<StateView kind="empty" title={`No ${filter} finds yet`} message="Try another filter." />}
        renderItem={({ item }) => (
          <View style={styles.cell}>
            <CollectionTile
              item={item}
              shimmer={shimmer}
              onPress={() => router.push({ pathname: '/item/[id]', params: { id: item.id } })}
            />
          </View>
        )}
      />
    );
  };

  return (
    <Screen edges={['top']}>
      <Header items={items ?? []} />
      <View style={styles.body}>{renderBody()}</View>
      <View style={[styles.dock, { paddingBottom: insets.bottom + space.sm }]}>
        <PixelButton label="Scan an object" onPress={() => router.push('/scan')} sound="shutter" testID="collection-scan" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    borderBottomWidth: border.width,
    borderBottomColor: colors.border,
    gap: space.md,
  },
  headerText: { flex: 1, gap: space.xxs },
  settingsButton: {
    borderWidth: border.width,
    borderColor: colors.border,
    backgroundColor: colors.panel,
    paddingHorizontal: space.md,
    minHeight: 36,
    justifyContent: 'center',
  },
  body: { flex: 1 },
  controls: { gap: space.md, paddingBottom: space.md },
  chips: { gap: space.sm, paddingRight: space.lg },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  grid: { padding: space.lg, paddingBottom: space.xxl * 3, gap: space.md },
  column: { gap: space.md },
  cell: { flex: 1, maxWidth: '50%' },
  emptyScroll: { padding: space.lg, gap: space.lg },
  empty: { gap: space.lg },
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: colors.scrim,
    borderTopWidth: border.width,
    borderTopColor: colors.border,
  },
});
