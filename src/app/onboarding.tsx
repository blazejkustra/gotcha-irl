import { useRef, useState, type ComponentRef } from "react";
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { router } from "expo-router";
import { useSettings } from "@/hooks/useSettings";
import { loadDemoCollection } from "@/lib/demo";
import { DEMO_CATALOG } from "@/lib/demoCatalog";
import { updateSettings } from "@/lib/settings";
import { SplatViewer } from "@/components/SplatViewer";
import { useDemoSplatUri } from "@/hooks/useSplatUri";
import { colors, palette, space } from "@/theme/tokens";
import { CardThumb, CollectibleCard } from "@/ui/CollectibleCard";
import { PixelButton } from "@/ui/PixelButton";
import { ScanRing } from "@/ui/ScanRing";
import { Screen } from "@/ui/Screen";
import { T } from "@/ui/T";

const HERO = DEMO_CATALOG[0]!;
const RING_PREVIEW = Array.from({ length: 36 }, (_, index) => index < 26);

function PageText({
  title,
  body,
}: {
  readonly title: string;
  readonly body: string;
}) {
  return (
    <View style={styles.text}>
      <T variant="display" accessibilityRole="header">
        {title}
      </T>
      <T variant="body" color={colors.textMuted}>
        {body}
      </T>
    </View>
  );
}

function CatchPage({ active }: { readonly active: boolean }) {
  const uri = useDemoSplatUri(HERO.slug);
  return (
    <>
      <View style={styles.stage}>
        {uri && active ? (
          <SplatViewer
            uri={uri}
            upAxis={HERO.upAxis}
            spin
            interactive={false}
            crt
            style={StyleSheet.absoluteFill}
            accessibilityLabel="A spinning 3D cash register caught with Gotcha IRL"
          />
        ) : null}
      </View>
      <PageText
        title="Catch real things"
        body="Turn the objects around you into 3D collectibles you can spin, zoom and keep."
      />
    </>
  );
}

function WalkPage() {
  return (
    <>
      <View style={[styles.stage, styles.center]}>
        <ScanRing size={220} covered={RING_PREVIEW} activeIndex={26} />
        <View style={styles.ringLabel}>
          <T variant="title" color={palette.mint}>
            72%
          </T>
          <T variant="small" color={colors.textMuted}>
            around
          </T>
        </View>
      </View>
      <PageText
        title="Walk one slow circle"
        body="Keep the object in the middle while you walk around it. The ring fills from where your phone really is, and tips pop up if you rush or it gets too dark."
      />
    </>
  );
}

function RatePage() {
  return (
    <>
      <View style={styles.cardStage} pointerEvents="none">
        <View style={styles.cardPreview}>
          <CollectibleCard
            compact
            name={HERO.rating.name}
            serial={1}
            rating={HERO.rating}
            art={<CardThumb source={HERO.thumb} label={HERO.rating.name} />}
          />
        </View>
      </View>
      <PageText
        title="Rated like a trading card"
        body="AI names your find and rates it from Common to Mythic, with stats and flavor text. You choose whether frames are sent for rating."
      />
    </>
  );
}

export default function Onboarding() {
  const { width } = useWindowDimensions();
  const settings = useSettings();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = useState(0);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(event.nativeEvent.contentOffset.x / width));
  };

  const next = () =>
    scroller.current?.scrollTo({ x: (page + 1) * width, animated: true });

  const startScanning = async () => {
    await updateSettings({ onboarded: true });
    router.replace("/collection");
    router.push("/scan");
  };

  const exploreDemo = async () => {
    setLoadingDemo(true);
    if (!settings?.demoSeeded) await loadDemoCollection();
    await updateSettings({ onboarded: true });
    router.replace("/collection");
  };

  const last = page === 2;

  return (
    <Screen>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        style={styles.pager}
      >
        <View style={[styles.page, { width }]}>
          <CatchPage active={page === 0} />
        </View>
        <View style={[styles.page, { width }]}>
          <WalkPage />
        </View>
        <View style={[styles.page, { width }]}>
          <RatePage />
        </View>
      </ScrollView>
      <View
        style={styles.dots}
        accessible
        accessibilityLabel={`Page ${page + 1} of 3`}
      >
        {[0, 1, 2].map((index) => (
          <View
            key={index}
            style={[styles.dot, index === page && styles.dotActive]}
          />
        ))}
      </View>
      <View style={styles.actions}>
        {last ? (
          <>
            <PixelButton
              label="Start scanning"
              onPress={() => void startScanning()}
              testID="onboarding-start"
            />
            <PixelButton
              label={loadingDemo ? "Loading demo…" : "Explore the demo"}
              kind="secondary"
              disabled={loadingDemo}
              onPress={() => void exploreDemo()}
              testID="onboarding-demo"
            />
          </>
        ) : (
          <PixelButton label="Next" onPress={next} testID="onboarding-next" />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pager: { flex: 1 },
  page: {
    flex: 1,
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    gap: space.xl,
  },
  stage: { flex: 1, minHeight: 240 },
  center: { alignItems: "center", justifyContent: "center" },
  ringLabel: { position: "absolute", alignItems: "center" },
  cardStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  cardPreview: { width: 220 },
  text: { gap: space.md, paddingBottom: space.md },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: space.sm,
    paddingVertical: space.md,
  },
  dot: { width: 10, height: 10, backgroundColor: palette.slate },
  dotActive: { backgroundColor: palette.mint, width: 26 },
  actions: {
    paddingHorizontal: space.xl,
    paddingBottom: space.md,
    gap: space.md,
  },
});
