import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { ConsentSheet } from '@/components/ConsentSheet';
import { RenameSheet } from '@/components/RenameSheet';
import { ShareCardSheet } from '@/components/ShareCardSheet';
import { SplatViewer } from '@/components/SplatViewer';
import { noticeHaptic, revealHaptic } from '@/feedback/haptics';
import { play, revealSound } from '@/feedback/sfx';
import { useItem } from '@/hooks/useItems';
import { useSettings } from '@/hooks/useSettings';
import { useSplatUri } from '@/hooks/useSplatUri';
import { deleteItem, getItem, renameItem, type Item } from '@/lib/items';
import { updateSettings } from '@/lib/settings';
import { rateExistingItem } from '@/pipeline/processor';
import { colors, palette, space } from '@/theme/tokens';
import { CollectibleCard } from '@/ui/CollectibleCard';
import { PixelButton } from '@/ui/PixelButton';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { T } from '@/ui/T';
import { TopBar } from '@/ui/TopBar';

type Panel = 'rename' | 'share' | 'consent' | null;

interface RatingRun {
  readonly busy: boolean;
  readonly error: string | null;
}

function canRate(item: Item) {
  return !item.isDemo && item.framePaths.length >= 3 && item.ratingStatus !== 'rated';
}

function confirmDelete(item: Item) {
  Alert.alert(`Delete ${item.name}?`, 'The 3D model and card are removed from this phone. This cannot be undone.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete',
      style: 'destructive',
      onPress: () => {
        void play('delete');
        void deleteItem(item.id).then(() => router.back());
      },
    },
  ]);
}

async function celebrateRating(itemId: string) {
  const fresh = await getItem(itemId);
  if (!fresh?.rating) return;
  void play(revealSound(fresh.rating.rarity));
  void revealHaptic(fresh.rating.rarity);
}

function ItemViewer({ item, crt }: { readonly item: Item; readonly crt: boolean }) {
  const uri = useSplatUri(item);
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <StateView kind="error" title="3D model missing" message="The splat file for this collectible could not be read." />;
  }
  if (!uri) return <StateView kind="loading" title="Loading 3D" />;
  return (
    <SplatViewer
      uri={uri}
      upAxis={item.upAxis}
      crt={crt}
      spin
      interactive
      style={StyleSheet.absoluteFill}
      accessibilityLabel={`3D model of ${item.name}`}
      onError={() => setFailed(true)}
    />
  );
}

export default function ItemDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { item } = useItem(id);
  const settings = useSettings();
  const reduceMotion = useReducedMotion();
  const [panel, setPanel] = useState<Panel>(null);
  const [rating, setRating] = useState<RatingRun>({ busy: false, error: null });

  if (item === undefined || !settings) {
    return (
      <Screen>
        <TopBar title="" />
        <StateView kind="loading" title="Opening collectible" />
      </Screen>
    );
  }
  if (item === null) {
    return (
      <Screen>
        <TopBar title="Not found" />
        <StateView kind="empty" title="This collectible is gone" message="It may have been deleted." />
      </Screen>
    );
  }

  const rateNow = async () => {
    setRating({ busy: true, error: null });
    try {
      const outcome = await rateExistingItem(item.id);
      if (outcome === 'person') {
        void noticeHaptic('warning');
        setRating({ busy: false, error: 'Gotcha IRL rates objects only, and these frames look like a person.' });
        return;
      }
      await celebrateRating(item.id);
      setRating({ busy: false, error: null });
    } catch (error) {
      void play('error');
      void noticeHaptic('error');
      setRating({ busy: false, error: error instanceof Error ? error.message : 'Rating failed. Try again.' });
    }
  };

  const startRating = () => {
    if (settings.aiConsent === 'granted') void rateNow();
    else setPanel('consent');
  };

  return (
    <Screen edges={['top']}>
      <TopBar title={item.name} />
      <ScrollView contentContainerStyle={styles.content}>
        <CollectibleCard
          name={item.name}
          serial={item.serial}
          rating={item.rating}
          fallback={item.ratingStatus === 'fallback'}
          shimmer={false}
          art={<ItemViewer item={item} crt={settings.crt && !reduceMotion} />}
        />
        <T variant="small" color={colors.textMuted} align="center">
          Drag to orbit · pinch to zoom · two fingers to pan · double tap to reset
        </T>
        {canRate(item) ? (
          <View style={styles.rateBox}>
            <PixelButton
              label={rating.busy ? 'Rating…' : item.ratingStatus === 'fallback' ? 'Try rating again' : 'Rate with AI'}
              disabled={rating.busy}
              onPress={startRating}
            />
            {rating.error ? (
              <T variant="small" color={palette.amber}>
                {rating.error}
              </T>
            ) : null}
          </View>
        ) : null}
        <View style={styles.actions}>
          <PixelButton label="Share card" kind="secondary" onPress={() => setPanel('share')} />
          <PixelButton label="Rename" kind="secondary" onPress={() => setPanel('rename')} />
          <PixelButton label="Delete" kind="danger" sound={null} onPress={() => confirmDelete(item)} />
        </View>
      </ScrollView>
      <RenameSheet
        key={item.name}
        visible={panel === 'rename'}
        initialName={item.name}
        onClose={() => setPanel(null)}
        onSave={(name) => {
          setPanel(null);
          void renameItem(item.id, name);
        }}
      />
      <ShareCardSheet item={item} visible={panel === 'share'} onClose={() => setPanel(null)} />
      <ConsentSheet
        visible={panel === 'consent'}
        onAgree={() => {
          setPanel(null);
          void updateSettings({ aiConsent: 'granted' }).then(rateNow);
        }}
        onDecline={() => {
          setPanel(null);
          void updateSettings({ aiConsent: 'declined' });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 2 },
  rateBox: { gap: space.sm },
  actions: { gap: space.md },
});
