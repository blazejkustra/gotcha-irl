import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { parseInline, parseMarkdown, type Block } from '@/legal/markdown';
import { fonts, palette, space } from '@/theme/tokens';
import { Screen } from '@/ui/Screen';
import { StateView } from '@/ui/StateView';
import { T } from '@/ui/T';
import { TopBar } from '@/ui/TopBar';

const DOCS = {
  privacy: { title: 'Privacy', module: require('../../../legal/privacy.md') },
  terms: { title: 'Terms', module: require('../../../legal/terms.md') },
  credits: { title: 'Credits', module: require('../../../legal/credits.md') },
} as const;

type DocKey = keyof typeof DOCS;

function isDocKey(value: string | undefined): value is DocKey {
  return value !== undefined && value in DOCS;
}

async function readBundledText(moduleId: number): Promise<string> {
  const asset = Asset.fromModule(moduleId);
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error('Document missing from the app.');
  return new File(asset.localUri).text();
}

function Inline({ text }: { readonly text: string }) {
  return (
    <>
      {parseInline(text).map((span, index) => (
        <Text
          key={index}
          style={[span.bold && styles.bold, span.url && styles.link]}
          onPress={span.url ? () => void Linking.openURL(span.text) : undefined}
          accessibilityRole={span.url ? 'link' : undefined}
        >
          {span.text}
        </Text>
      ))}
    </>
  );
}

function BlockView({ block }: { readonly block: Block }) {
  switch (block.kind) {
    case 'h1':
      return (
        <T variant="title" accessibilityRole="header">
          {block.text}
        </T>
      );
    case 'h2':
      return (
        <T variant="heading" color={palette.mint} accessibilityRole="header" style={styles.h2}>
          {block.text}
        </T>
      );
    case 'h3':
      return (
        <T variant="bodyStrong" accessibilityRole="header" style={styles.h3}>
          {block.text}
        </T>
      );
    case 'li':
      return (
        <View style={styles.li}>
          <T variant="body" color={palette.mint}>
            ▪
          </T>
          <T variant="body" style={styles.liText}>
            <Inline text={block.text} />
          </T>
        </View>
      );
    case 'p':
      return (
        <T variant="body">
          <Inline text={block.text} />
        </T>
      );
  }
}

export default function LegalDoc() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const key = isDocKey(doc) ? doc : null;
  const [state, setState] = useState<{ blocks: Block[] } | { error: string } | null>(null);

  useEffect(() => {
    if (!key) return;
    readBundledText(DOCS[key].module).then(
      (text) => setState({ blocks: parseMarkdown(text) }),
      (error: unknown) => setState({ error: error instanceof Error ? error.message : 'Could not open this document.' }),
    );
  }, [key]);

  if (!key) {
    return (
      <Screen>
        <TopBar title="Not found" />
        <StateView kind="empty" title="No such document" />
      </Screen>
    );
  }

  return (
    <Screen edges={['top']}>
      <TopBar title={DOCS[key].title} />
      {state === null ? <StateView kind="loading" title="Opening" /> : null}
      {state && 'error' in state ? <StateView kind="error" title="Could not open" message={state.error} /> : null}
      {state && 'blocks' in state ? (
        <ScrollView contentContainerStyle={styles.content}>
          {state.blocks.map((block, index) => (
            <BlockView key={index} block={block} />
          ))}
        </ScrollView>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl * 2 },
  h2: { marginTop: space.md },
  h3: { marginTop: space.sm },
  li: { flexDirection: 'row', gap: space.sm, paddingLeft: space.xs },
  liText: { flex: 1 },
  bold: { fontFamily: fonts.monoBold },
  link: { color: palette.sky, textDecorationLine: 'underline' },
});

