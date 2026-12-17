import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import type { Item } from '@/lib/items';
import { thumbSource } from '@/lib/thumbs';
import { colors, palette, space } from '@/theme/tokens';
import { CardThumb, CollectibleCard } from '@/ui/CollectibleCard';
import { PixelButton } from '@/ui/PixelButton';
import { Sheet } from '@/ui/Sheet';
import { T } from '@/ui/T';

interface Props {
  readonly item: Item;
  readonly visible: boolean;
  readonly onClose: () => void;
}

export function ShareCardSheet({ item, visible, onClose }: Props) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const share = async () => {
    setBusy(true);
    setError(null);
    try {
      const uri = await captureRef(card, { format: 'png', quality: 1, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: item.name });
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : 'The card image could not be shared.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title="Share card"
      onRequestClose={onClose}
      footer={
        <>
          <PixelButton label={busy ? 'Preparing…' : 'Share image'} disabled={busy} onPress={() => void share()} />
          <PixelButton label="Close" kind="ghost" sound="back" onPress={onClose} />
        </>
      }
    >
      <View ref={card} collapsable={false} style={styles.capture}>
        <CollectibleCard
          name={item.name}
          serial={item.serial}
          rating={item.rating}
          fallback={item.ratingStatus === 'fallback'}
          shimmer={false}
          art={<CardThumb source={thumbSource(item)} label={item.name} />}
        />
        <T variant="label" color={colors.textMuted} align="center">
          Caught with Gotcha IRL
        </T>
      </View>
      {error ? (
        <T variant="small" color={palette.amber}>
          {error}
        </T>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  capture: { backgroundColor: palette.ink, padding: space.md, gap: space.sm },
});
