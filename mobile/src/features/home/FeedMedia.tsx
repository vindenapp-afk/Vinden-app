import { type ComponentRef, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@hatch/ui";
import { FIcon } from "../../components/FIcon";
import { HOME } from "./homeUi";

function Photo({
  uri,
  width,
  index,
  onOpen,
  onRatio,
}: {
  uri: string;
  width: number;
  index: number;
  onOpen: () => void;
  onRatio?: (ratio: number) => void;
}) {
  const [ratio, setRatio] = useState(1.5);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <View
      style={{
        width,
        aspectRatio: ratio,
        backgroundColor: "#f3f4f6",
        overflow: "hidden",
      }}
    >
      {failed ? (
        <View style={styles.failure}>
          <FIcon name="image" size={32} color={HOME.muted} />
          <Text style={{ color: HOME.muted, fontSize: 13 }}>
            Image unavailable
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={"Retry image " + (index + 1)}
            onPress={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
            style={styles.retry}
          >
            <Text
              style={{
                color: HOME.blueText,
                fontFamily: "Graphik-Medium",
                fontSize: 13,
              }}
            >
              Try again
            </Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={"Open post image " + (index + 1)}
          style={{ flex: 1 }}
        >
          <Image
            key={attempt}
            source={{ uri }}
            accessibilityLabel={"Post image " + (index + 1)}
            style={{ width: "100%", height: "100%" }}
            resizeMode="contain"
            onError={() => setFailed(true)}
            onLoad={({ nativeEvent }) => {
              const applySize = (w: number, h: number) => {
                if (w > 0 && h > 0) {
                  const next = Math.max(0.6, Math.min(1.8, w / h));
                  setRatio(next);
                  onRatio?.(next);
                }
              };
              const source = nativeEvent?.source;
              if (source?.width && source.height) applySize(source.width, source.height);
              else Image.getSize(uri, applySize, () => {});
            }}
          />
        </Pressable>
      )}
    </View>
  );
}

export function FeedMedia({
  uris,
  onOpen,
}: {
  uris: string[];
  onOpen: () => void;
}) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const carousel = useRef<ComponentRef<typeof ScrollView>>(null);
  const goTo = (next: number) => {
    setPage(next);
    carousel.current?.scrollTo({ x: width * next, animated: true });
  };
  return (
    <View
      onLayout={({ nativeEvent }) =>
        setWidth(Math.max(0, nativeEvent.layout.width - 2))
      }
      style={styles.frame}
    >
      {width > 0 ? (
        uris.length === 1 ? (
          <Photo
            key={uris[0]}
            uri={uris[0]}
            width={width}
            index={0}
            onOpen={onOpen}
          />
        ) : (
          <ScrollView
            ref={carousel}
            style={{ height: width / (ratios[page] || 1.5) }}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={({ nativeEvent }) =>
              setPage(Math.round(nativeEvent.contentOffset.x / width))
            }
          >
            {uris.map((uri, index) => (
              <Photo
                key={uri + index}
                uri={uri}
                width={width}
                index={index}
                onOpen={onOpen}
                onRatio={(ratio) =>
                  setRatios((old) =>
                    old[index] === ratio ? old : { ...old, [index]: ratio },
                  )
                }
              />
            ))}
          </ScrollView>
        )
      ) : (
        <View style={{ aspectRatio: 1.5 }} />
      )}
      {uris.length > 1 ? (
        <View pointerEvents="none" style={styles.counter}>
          <Text
            style={{
              fontSize: 12,
              color: "#ffffff",
              fontFamily: "Graphik-Medium",
            }}
          >
            {Math.min(page + 1, uris.length)} / {uris.length}
          </Text>
        </View>
      ) : null}
      {uris.length > 1 ? (
        <View style={styles.carouselActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous image"
            accessibilityState={{ disabled: page === 0 }}
            disabled={page === 0}
            onPress={() => goTo(page - 1)}
            style={[styles.carouselAction, { opacity: page === 0 ? 0.35 : 1 }]}
          >
            <FIcon name="arrowLeft" size={20} color={HOME.dark} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next image"
            accessibilityState={{ disabled: page === uris.length - 1 }}
            disabled={page === uris.length - 1}
            onPress={() => goTo(page + 1)}
            style={[
              styles.carouselAction,
              { opacity: page === uris.length - 1 ? 0.35 : 1 },
            ]}
          >
            <FIcon name="arrowRight" size={20} color={HOME.dark} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  carouselActions: {
    position: "absolute",
    bottom: 8,
    right: 8,
    flexDirection: "row",
    gap: 8,
  },
  carouselAction: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.95)",
  },
  frame: {
    marginHorizontal: HOME.side,
    marginTop: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: HOME.line,
    overflow: "hidden",
    backgroundColor: "#f3f4f6",
  },
  counter: {
    position: "absolute",
    right: 10,
    top: 10,
    borderRadius: 8,
    backgroundColor: "rgba(28,32,36,0.7)",
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  failure: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  retry: { minHeight: 44, paddingHorizontal: 16, justifyContent: "center" },
});
