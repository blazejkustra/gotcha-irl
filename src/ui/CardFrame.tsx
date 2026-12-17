import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import type { Rarity } from '@shared/rating';
import { mythicSpectrum, palette, rarityColors } from '@/theme/tokens';

interface Props {
  readonly rarity: Rarity | null;
  readonly width: number;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}

function frameColors(rarity: Rarity | null) {
  if (rarity === 'Mythic') {
    const [top, right, bottom, left] = mythicSpectrum;
    return { borderTopColor: top, borderRightColor: right, borderBottomColor: bottom, borderLeftColor: left };
  }
  return { borderColor: rarity ? rarityColors[rarity] : palette.slate };
}

export function CardFrame({ rarity, width, style, children }: Props) {
  return <View style={[{ borderWidth: width, backgroundColor: palette.ink }, frameColors(rarity), style]}>{children}</View>;
}
