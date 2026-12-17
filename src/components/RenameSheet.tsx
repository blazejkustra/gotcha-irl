import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { border, colors, fonts, maxFontScale, palette, space } from '@/theme/tokens';
import { PixelButton } from '@/ui/PixelButton';
import { Sheet } from '@/ui/Sheet';

const MAX_NAME = 48;

interface Props {
  readonly visible: boolean;
  readonly initialName: string;
  readonly onSave: (name: string) => void;
  readonly onClose: () => void;
}

export function RenameSheet({ visible, initialName, onSave, onClose }: Props) {
  const [name, setName] = useState(initialName);
  const trimmed = name.trim();
  return (
    <Sheet
      visible={visible}
      title="Rename"
      onRequestClose={onClose}
      footer={
        <>
          <PixelButton label="Save name" disabled={trimmed.length === 0} onPress={() => onSave(trimmed)} />
          <PixelButton label="Cancel" kind="ghost" sound="back" onPress={onClose} />
        </>
      }
    >
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={MAX_NAME}
        autoFocus
        selectTextOnFocus
        returnKeyType="done"
        onSubmitEditing={() => trimmed && onSave(trimmed)}
        accessibilityLabel="Collectible name"
        maxFontSizeMultiplier={maxFontScale}
        placeholder="Name your find"
        placeholderTextColor={colors.textMuted}
        selectionColor={palette.mint}
        style={styles.input}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  input: {
    borderWidth: border.width,
    borderColor: palette.mint,
    backgroundColor: palette.night,
    color: palette.bone,
    fontFamily: fonts.monoSemi,
    fontSize: 17,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
});
