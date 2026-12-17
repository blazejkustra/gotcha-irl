import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors, palette, space } from '@/theme/tokens';
import { PixelButton } from '@/ui/PixelButton';
import { Sheet } from '@/ui/Sheet';
import { T } from '@/ui/T';

interface Props {
  readonly visible: boolean;
  readonly onAgree: () => void;
  readonly onDecline: () => void;
}

function Point({ title, children }: { readonly title: string; readonly children: string }) {
  return (
    <View style={styles.point}>
      <T variant="heading" color={palette.mint}>
        {title}
      </T>
      <T variant="body">{children}</T>
    </View>
  );
}

export function ConsentSheet({ visible, onAgree, onDecline }: Props) {
  return (
    <Sheet
      visible={visible}
      title="Rate it with AI?"
      onRequestClose={onDecline}
      footer={
        <>
          <PixelButton label="Agree and rate" onPress={onAgree} sound="scanComplete" testID="consent-agree" />
          <PixelButton label="Not now" kind="ghost" onPress={onDecline} sound="back" testID="consent-decline" />
        </>
      }
    >
      <Point title="What is sent">
        3 to 4 still frames picked from your scan photos, as JPEG images of at most 768 pixels. Your other photos
        and the 3D model stay on your iPhone and your own Mac.
      </Point>
      <Point title="Who gets it">
        Our rating server passes the frames to Anthropic, the company behind the Claude AI model, which writes the
        rating. Our server keeps no copy.
      </Point>
      <Point title="Why">
        To name the object and give it a rarity tier, stats and flavor text. Photos of people are never rated or saved.
      </Point>
      <T variant="small" color={colors.textMuted}>
        Nothing is sent until you agree. You can turn AI rating off any time in Settings. If you choose Not now, the
        collectible is saved without a rating.
      </T>
      <PixelButton
        label="Read the privacy policy"
        kind="ghost"
        compact
        onPress={() => router.push('/legal/privacy')}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  point: { gap: space.xs },
});
