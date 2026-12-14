import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  ListRenderItemInfo,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  ArrowLeft,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  ChevronUp,
} from 'lucide-react-native';

import { SCREENS } from '@/constants/screens';
import { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { useWall } from '@/services/queries';
import type { WallTile } from '@/services/session';
import { tierOf } from '@/features/series/artworks';
import EmblemSet from '@/features/series/component/EmblemSet';
import { font, hp, wp } from '@/utils/responsive';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import BackdropFade, { type BackdropDim } from '../component/BackdropFade';
import {
  MOON_KM,
  MoonDistance,
  MoonTrack,
  ROUND_TRIP_KM,
} from '../component/MoonJourney';
import { WallEmpty } from '../component/WallGrid';

type Props = NativeStackScreenProps<RootStackParamList, 'CollectiveArtwork'>;

// The moon above, the city below, and the dark between them for the artwork.
const BACKGROUND = require('@assets/moon_and_back_bg.webp');
const GOLD = '#E8D58A';
const CREAM = '#F1EEE0';
const MUTED = '#B4B8AB';
// The emblems' column: this share of the screen's width, leaving room at the side for the loop.
const COLUMN_SHARE = 0.6;
// The moon fills this share of the screen's height, from the top (the picture scales with the height).
const MOON_SHARE = 0.185;
// The city's skyline fills this share of the screen's height, from the bottom.
const CITY_SHARE = 0.155;
// The title sits this far below the top, to lie within the moon's disc.
const TITLE_DROP = 14;
// The header and the distance line, which sit over the moon.
const HEADER_HEIGHT = TITLE_DROP + 56 + 28;
// In the picture, the moon's top edge is this share of the height down from the top.
const MOON_TOP = 0.054;
// The bar of controls, which floats over the city.
const BAR_HEIGHT = 56;
// The veil over the picture: none on the moon, a fifth below it. (The picture's own middle is
// already dark and clear of wisps, so the emblems and the loop need no heavier veil.)
const DIM: BackdropDim = [
  { at: 0.13, opacity: 0 },
  { at: 0.25, opacity: 0.2 },
];
// How much of the artwork's top and bottom dissolves into the picture.
// Whole points, like the area's own edges, so the strips meet them exactly.
const TOP_FADE = Math.round(hp(56));
const BOTTOM_FADE = Math.round(hp(90));
// Two taps on a set within this long are a double tap, which opens it.
const DOUBLE_TAP_MS = 320;
// How long the dot rests at 770,000 km, home again, before the journey starts over at 0.
const HOME_HOLD_MS = 1400;

const monthOf = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('en-GB', {
        month: 'long',
        year: 'numeric',
      })
    : null;

/** A round control in the bar under the artwork. */
const Control = ({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
}) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={onPress}
    hitSlop={8}
    style={({ pressed }) => [styles.control, pressed && styles.pressed]}
  >
    {children}
  </Pressable>
);

/**
 * To The Moon And Back: the collaborative artwork. Every emblem set members have made public, in one
 * column that opens at the top, under the moon, on the newest, and runs down to the city and the
 * first one published (the launch).
 *
 * Scrolling is the journey. Down through the whole artwork is the way out, 0 to 385,000 km: the dot
 * goes down one side of the loop. Scrolling back up is the way home, on to 770,000 km: the dot climbs
 * the other side, and at the top it is back where it started, at 0.
 *
 * One tap on a set outlines it and brings it to the middle; a double tap opens it, with all its details.
 */
const CollectiveArtwork = ({ navigation }: Props) => {
  const wall = useWall();
  const { tiles, total } = useMemo(() => {
    const pages = wall.data?.pages ?? [];
    const seen = new Set<string>();
    const all = pages
      .flatMap(p => p.tiles)
      .filter(t => (seen.has(t.id) ? false : (seen.add(t.id), true)));
    return {
      tiles: all,
      total: Math.max(all.length, pages[pages.length - 1]?.total ?? 0),
    };
  }, [wall.data]);

  // Going down is going back in time: the month is shown above the first set of each earlier month.
  const months = useMemo(() => {
    const labels = new Map<string, string>();
    let previous = monthOf(tiles[0]?.publishedAt ?? null);
    for (const tile of tiles.slice(1)) {
      const month = monthOf(tile.publishedAt);
      if (month && month !== previous) labels.set(tile.id, month);
      previous = month ?? previous;
    }
    return labels;
  }, [tiles]);
  // The first set ever published: the last one, once every page is loaded.
  const launch = monthOf(tiles[tiles.length - 1]?.publishedAt ?? null);

  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The artwork starts under the moon, so its emblems dissolve into the dark at the moon's edge.
  // The picture is drawn a little lower, so the moon's top edge tucks just under the camera cutout
  // instead of hiding behind it.
  const pictureY = Math.round(
    Math.max(0, insets.top - 4 - height * MOON_TOP),
  );
  const moonGap = Math.round(
    Math.max(
      0,
      height * MOON_SHARE + pictureY - insets.top - HEADER_HEIGHT,
    ),
  );
  const columnWidth = Math.round(width * COLUMN_SHARE);
  const listRef = useRef<FlatList<WallTile>>(null);
  const offset = useRef(0);
  // The furthest the loaded part of the list scrolls: its bottom.
  const endOffset = useRef(0);

  // Kilometres travelled, 0 to 770,000: moves the dot and the distance line.
  const distance = useRef(new Animated.Value(0)).current;
  const journey = useRef({
    // 'out' on the way down the artwork, 'back' on the way home to the top.
    phase: 'out' as 'out' | 'back',
    // How far down the artwork the user is, 0 (the top) to 1 (the launch, at the bottom).
    progress: 0,
    // Home again: the dot rests at 770,000 km until this timer starts the journey over.
    home: undefined as ReturnType<typeof setTimeout> | undefined,
  }).current;
  useEffect(() => () => clearTimeout(journey.home), [journey]);

  // What is known of the whole artwork while only some of its pages are loaded.
  const known = useRef({ loaded: 0, total: 0, complete: false });
  known.current = {
    loaded: tiles.length,
    total,
    complete: !wall.hasNextPage,
  };

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      offset.current = contentOffset.y;
      endOffset.current = Math.max(
        0,
        contentSize.height - layoutMeasurement.height,
      );
      const { loaded, total: all, complete } = known.current;
      // The column's full height, estimated from the part loaded so far.
      const fullHeight =
        contentSize.height * (loaded > 0 ? Math.max(1, all / loaded) : 1);
      const range = fullHeight - layoutMeasurement.height;
      let progress =
        range > 1 ? Math.min(1, Math.max(0, contentOffset.y / range)) : 0;
      // The far end is only reached once every emblem has been seen.
      if (!complete) progress = Math.min(progress, 0.98);
      journey.progress = progress;

      const atFarEnd = complete && progress >= 0.999;
      const atHome = progress <= 0.001;
      if (journey.home && !atHome) {
        clearTimeout(journey.home);
        journey.home = undefined;
      }
      if (journey.phase === 'out') {
        if (atFarEnd) journey.phase = 'back';
        if (!journey.home) distance.setValue(progress * MOON_KM);
      } else if (atHome) {
        // To The Moon And Back: 770,000 km, then the journey starts again from 0.
        journey.phase = 'out';
        distance.setValue(ROUND_TRIP_KM);
        journey.home = setTimeout(() => {
          journey.home = undefined;
          distance.setValue(journey.progress * MOON_KM);
        }, HOME_HOLD_MS);
      } else {
        distance.setValue(MOON_KM + (1 - progress) * MOON_KM);
      }
    },
    [distance, journey],
  );

  const open = useCallback(
    (tile: WallTile) => navigation.navigate(SCREENS.wallTile, { id: tile.id }),
    [navigation],
  );

  // The set the user tapped: outlined, and brought to the middle of the scrolling area.
  const [selected, setSelected] = useState<string | null>(null);
  const tap = useRef({
    id: '',
    at: 0,
    // Waits out the double tap before scrolling, so the second tap lands on the same set.
    centre: undefined as ReturnType<typeof setTimeout> | undefined,
  }).current;
  useEffect(() => () => clearTimeout(tap.centre), [tap]);

  const onTap = useCallback(
    (tile: WallTile, index: number) => {
      const now = Date.now();
      clearTimeout(tap.centre);
      if (tap.id === tile.id && now - tap.at < DOUBLE_TAP_MS) {
        tap.id = '';
        open(tile);
        return;
      }
      tap.id = tile.id;
      tap.at = now;
      setSelected(tile.id);
      tap.centre = setTimeout(
        () =>
          listRef.current?.scrollToIndex({
            index,
            viewPosition: 0.5,
            animated: true,
          }),
        DOUBLE_TAP_MS,
      );
    },
    [open, tap],
  );

  const page = (direction: 1 | -1) =>
    listRef.current?.scrollToOffset({
      offset: Math.max(0, offset.current + direction * height * 0.5),
      animated: true,
    });

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<WallTile>) => {
      const maker = (item.creator ?? item.owner).name;
      const month = months.get(item.id);
      return (
        <View style={styles.item}>
          {/* Above the first set of each earlier month, on the way down. */}
          {month ? <Text style={styles.month}>{month}</Text> : null}
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel={`${tierOf(item).label} by ${maker}${
              item.convertedAt ? ', NFT' : ''
            }${item.reference ? `, reference ${item.reference}` : ''}`}
            accessibilityHint="Tap to outline it, double tap to open its details"
            accessibilityState={{ selected: item.id === selected }}
            onPress={() => onTap(item, index)}
            style={[
              styles.frame,
              { width: columnWidth },
              item.id === selected && styles.frameSelected,
            ]}
          >
            <EmblemSet
              artworkKey={item.artworkKey}
              length={item.length}
              framed={false}
            />
          </Pressable>
        </View>
      );
    },
    [columnWidth, months, onTap, selected],
  );

  // Where the artwork's area sits on the screen, for the fades at its edges.
  const [body, setBody] = useState({ y: 0, height: 0 });

  const renderBody = () => {
    if (wall.isPending)
      return <ActivityIndicator color={GOLD} style={styles.center} />;
    if (wall.isError) {
      return (
        <View style={styles.message}>
          <WallEmpty
            text={getErrorMessage(
              wall.error,
              'Could not load To The Moon And Back.',
            )}
          />
        </View>
      );
    }
    if (tiles.length === 0) {
      return (
        <View style={styles.message}>
          <WallEmpty text="Nothing here yet. Emblems members make public, and NFTs put up for sale, join To The Moon And Back." />
        </View>
      );
    }
    return (
      <>
        <FlatList
          ref={listRef}
          data={tiles}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          extraData={selected}
          // A set tapped before its neighbours are measured: nothing to scroll to yet.
          onScrollToIndexFailed={() => undefined}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: BOTTOM_FADE },
          ]}
          onScroll={onScroll}
          // The last scroll event can stop short of where the list comes to rest.
          onMomentumScrollEnd={onScroll}
          onScrollEndDrag={onScroll}
          scrollEventThrottle={16}
          onEndReached={() => {
            if (wall.hasNextPage && !wall.isFetchingNextPage)
              wall.fetchNextPage();
          }}
          onEndReachedThreshold={0.8}
          showsVerticalScrollIndicator={false}
          // At the bottom: more on the way, or the launch, the far end of the journey.
          ListFooterComponent={
            wall.hasNextPage ? (
              <ActivityIndicator color={GOLD} style={styles.loading} />
            ) : (
              <View style={styles.launch}>
                <Text style={styles.launchLabel}>LAUNCH</Text>
                {launch ? (
                  <Text style={styles.launchDate}>{launch}</Text>
                ) : null}
                <Text style={styles.launchHint}>
                  Scroll back up to come home
                </Text>
              </View>
            )
          }
        />
        {/* The artwork never covers the moon or the city: it dissolves into the dark before each. */}
        <BackdropFade
          source={BACKGROUND}
          dim={DIM}
          pictureY={pictureY}
          edge="top"
          screenY={body.y}
          height={TOP_FADE}
        />
        <BackdropFade
          source={BACKGROUND}
          dim={DIM}
          pictureY={pictureY}
          edge="bottom"
          screenY={body.y + body.height - BOTTOM_FADE}
          height={BOTTOM_FADE}
        />
        <View
          pointerEvents="none"
          style={[
            styles.trackSide,
            {
              width: (width - columnWidth) / 2,
              bottom: hp(4),
            },
          ]}
        >
          <MoonTrack distance={distance} />
        </View>
      </>
    );
  };

  return (
    <View style={styles.background}>
      <Image
        source={BACKGROUND}
        resizeMode="cover"
        style={[styles.picture, { top: pictureY }]}
      />
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="light-content"
      />
      <Svg
        pointerEvents="none"
        style={[styles.picture, { top: pictureY }]}
      >
        <Defs>
          <LinearGradient id="moonDim" x1="0" y1="0" x2="0" y2="1">
            {DIM.map(stop => (
              <Stop
                key={stop.at}
                offset={stop.at}
                stopColor="#000"
                stopOpacity={stop.opacity}
              />
            ))}
          </LinearGradient>
          {/* Moonlight on the top of the crescent, which the picture leaves dark. */}
          <RadialGradient
            id="moonLight"
            cx="50%"
            cy={`${MOON_TOP * 100 + 3}%`}
            rx="46%"
            ry="9%"
            gradientUnits="objectBoundingBox"
          >
            <Stop offset={0} stopColor="#FFF6C8" stopOpacity={0.3} />
            <Stop offset={1} stopColor="#FFF6C8" stopOpacity={0} />
          </RadialGradient>
          {/* The strip above the lowered picture runs into it without an edge. */}
          <LinearGradient id="topBlend" x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor="#020503" stopOpacity={1} />
            <Stop offset={1} stopColor="#020503" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#moonDim)" />
        <Rect width="100%" height="30%" fill="url(#moonLight)" />
        <Rect width="100%" height={24} fill="url(#topBlend)" />
      </Svg>
      <SafeAreaView style={styles.flex} edges={['top']}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <ArrowLeft size={22} color={CREAM} strokeWidth={1.7} />
          </Pressable>
          <Text
            accessibilityRole="header"
            style={styles.title}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            To The Moon And Back
          </Text>
          {/* Balances the back arrow, so the title is centred on the moon. */}
          <View style={styles.back} />
        </View>
        <View style={styles.distance}>
          <MoonDistance distance={distance} />
        </View>

        <View
          onLayout={event =>
            setBody({
              y: event.nativeEvent.layout.y,
              height: event.nativeEvent.layout.height,
            })
          }
          style={[
            styles.body,
            {
              marginTop: moonGap,
              marginBottom: Math.round(height * CITY_SHARE - pictureY),
            },
          ]}
        >
          {renderBody()}
        </View>

        {tiles.length > 0 ? (
          <View style={[styles.bar, { bottom: insets.bottom }]}>
            <Control
              label="Jump to the launch, at the bottom"
              onPress={() =>
                // Not scrollToEnd: that stops short of the list's own padding.
                listRef.current?.scrollToOffset({
                  offset: endOffset.current || height * 4,
                  animated: true,
                })
              }
            >
              <ChevronsDown size={20} color={CREAM} strokeWidth={1.8} />
            </Control>
            <Control label="Scroll down" onPress={() => page(1)}>
              <ChevronDown size={20} color={CREAM} strokeWidth={1.8} />
            </Control>
            <Control label="Scroll up" onPress={() => page(-1)}>
              <ChevronUp size={20} color={CREAM} strokeWidth={1.8} />
            </Control>
            <Control
              label="Jump to the top"
              onPress={() =>
                listRef.current?.scrollToOffset({ offset: 0, animated: true })
              }
            >
              <ChevronsUp size={20} color={CREAM} strokeWidth={1.8} />
            </Control>
          </View>
        ) : null}
      </SafeAreaView>
    </View>
  );
};

export default CollectiveArtwork;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { flex: 1, overflow: 'hidden' },
  background: { flex: 1, backgroundColor: '#020503' },
  // The picture and its veil: the screen's size, drawn from a little below the top.
  picture: {
    position: 'absolute',
    left: 0,
    width: '100%',
    height: '100%',
  },
  center: { marginTop: hp(40) },
  message: { paddingHorizontal: wp(20) },
  header: {
    minHeight: 56,
    marginTop: TITLE_DROP,
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(4),
    // The arrow's 48 touch area overhangs the gutter, so the arrow itself sits on it.
    paddingHorizontal: wp(20) - 13,
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    color: CREAM,
    fontFamily: 'serif',
    fontSize: font(24),
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowRadius: 6,
  },
  distance: { height: 28, paddingHorizontal: wp(20) },
  content: { paddingTop: hp(44), gap: hp(14) },
  loading: { marginVertical: hp(20) },
  item: { alignItems: 'center', gap: hp(10) },
  // Barely there, as the client asked; the same for every set, so the outline of the tapped one
  // is the only strong line. Both are one point wide, so outlining a set doesn't move anything.
  frame: {
    overflow: 'hidden',
    padding: 6,
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.2)',
    borderRadius: 14,
    backgroundColor: '#000',
  },
  frameSelected: { borderColor: 'rgba(232, 213, 138, 0.95)' },
  month: {
    color: MUTED,
    fontSize: font(11),
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  launch: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: 2,
    marginTop: hp(4),
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(161, 190, 232, 0.5)',
    borderRadius: 14,
    backgroundColor: 'rgba(2, 6, 4, 0.7)',
  },
  launchLabel: {
    color: GOLD,
    fontSize: font(11),
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  launchDate: { color: CREAM, fontSize: font(14) },
  launchHint: { color: MUTED, fontSize: font(11) },
  // The margin to the right of the emblems' column, where the loop stands.
  trackSide: {
    position: 'absolute',
    top: hp(4),
    right: 0,
    alignItems: 'center',
  },
  // Page down and up, and jumps to either end; clear, so the city shows through.
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: wp(20),
  },
  control: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.45)',
    borderRadius: 20,
    backgroundColor: 'rgba(2, 6, 4, 0.7)',
  },
  pressed: { opacity: 0.7 },
});
