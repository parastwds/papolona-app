import React, { useMemo, useRef, useState } from 'react';
import {
  Animated,
  GestureResponderEvent,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { Hexagon, X } from 'lucide-react-native';

import { font, hp, wp } from '@/utils/responsive';
import { artworkFor, emblemKeyFor, gridFor } from '../artworks';

type Props = {
  // The series' own artwork key: each emblem's butterfly is cycled from it.
  artworkKey: string;
  // How many readings the series takes: 3, 6, 12 or 24 (its grid follows).
  length: number;
  // The emblems earned so far (tile indexes); leave out for a complete set.
  revealedTiles?: number[];
  // Outlines the newest emblem (the last of revealedTiles).
  highlightLatest?: boolean;
  // Readings that failed: a placeholder in their place (see failedTilesOf).
  failedTiles?: number[];
  // A frame around the set; off where the set sits in a frame of its own.
  framed?: boolean;
  // The tallest the set may be: a long set (eight rows of three) then draws
  // smaller, still three wide. Leave out to let it grow lengthwise.
  maxHeight?: number;
};

/**
 * A series' butterfly emblems, one for each reading the judge passed, three to
 * a row and as many rows as the series needs (24 is eight rows of three). A
 * complete set is one NFT. Readings still to come show as faint hexagons; a
 * reading that failed shows the butterfly it would have earned as a dim grey
 * silhouette, crossed out in red.
 */
const EmblemSet = ({
  artworkKey,
  length,
  revealedTiles,
  highlightLatest = false,
  framed = true,
  maxHeight,
  failedTiles,
}: Props) => {
  const failed = new Set(failedTiles ?? []);
  const { rows, cols, widthShare } = gridFor(length);
  const earned = revealedTiles
    ? new Set(revealedTiles)
    : new Set(Array.from({ length }, (_, i) => i));
  const latest =
    highlightLatest && revealedTiles?.length
      ? revealedTiles[revealedTiles.length - 1]
      : undefined;
  const iconSize = 16;
  // With a height cap, the set measures the width it has and sizes itself:
  // a row of three as wide as fits, and no taller in all than maxHeight.
  const [available, setAvailable] = useState(0);
  const capped = maxHeight !== undefined;
  const capWidth = capped ? (maxHeight * cols) / rows : Infinity;
  const setWidth = Math.min(available * widthShare, capWidth);

  const set = (
    <View
      accessibilityRole="image"
      accessibilityLabel={`${earned.size} of ${length} butterfly emblems${
        failed.size ? `, ${failed.size} failed` : ''
      }`}
      style={[
        styles.set,
        framed && styles.framed,
        // Square cells; a single or twin is narrower, centred.
        capped
          ? { width: setWidth, height: (setWidth * rows) / cols }
          : { width: `${widthShare * 100}%`, aspectRatio: cols / rows },
      ]}
    >
      {Array.from({ length: rows }, (_, r) => (
        <View key={r} style={styles.row}>
          {Array.from({ length: cols }, (__, c) => {
            const index = r * cols + c;
            const has = earned.has(index);
            return (
              <View
                key={c}
                style={[styles.cell, index === latest && styles.latest]}
              >
                {has ? (
                  <Image
                    source={artworkFor(emblemKeyFor(artworkKey, index))}
                    contentFit="contain"
                    style={styles.butterfly}
                  />
                ) : failed.has(index) ? (
                  // A reading that failed its coherence test: the emblem it
                  // would have earned, as a grey shadow, crossed out.
                  <View style={styles.failedCell}>
                    <Image
                      source={artworkFor(emblemKeyFor(artworkKey, index))}
                      contentFit="contain"
                      tintColor={FAILED_GREY}
                      style={styles.failedButterfly}
                    />
                    <View style={styles.failedMark}>
                      <X size={10} color="#1A0E0C" strokeWidth={3} />
                    </View>
                  </View>
                ) : (
                  <Hexagon
                    size={iconSize}
                    color="rgba(217, 199, 126, 0.3)"
                    strokeWidth={1.4}
                  />
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );

  if (!capped) return set;
  return (
    <View
      style={styles.measure}
      onLayout={event => setAvailable(event.nativeEvent.layout.width)}
    >
      {available > 0 ? set : null}
    </View>
  );
};

export default EmblemSet;

// The grey of a failed reading's butterfly silhouette.
const FAILED_GREY = '#8A8F86';

// The emblem images are small; past 200% of the full-screen set their softness shows (the
// client's limit). A double-tap goes straight to it, and a second one back out.
const VIEWER_MAX_ZOOM = 2;
const DOUBLE_TAP_MS = 280;

const touchDistance = (event: GestureResponderEvent) => {
  const [a, b] = event.nativeEvent.touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
};

/**
 * A set of emblems full screen, on black, to see each butterfly closely: pinch or double-tap to
 * zoom (up to 200%), drag to look around; the set can't be dragged off screen.
 */
export const EmblemSetViewer = ({
  artworkKey,
  length,
  revealedTiles,
  label,
  onClose,
}: {
  artworkKey: string;
  length: number;
  revealedTiles?: number[];
  label: string;
  onClose: () => void;
}) => {
  const { width, height } = useWindowDimensions();
  const { rows, cols, widthShare } = gridFor(length);
  // As large as fits the screen, keeping the grid's shape: the width a full row
  // of three would have, so a single or twin is drawn at the same size.
  const setWidth = Math.min(
    width - wp(24),
    (height * 0.75 * cols) / rows / widthShare,
  );

  const zoom = useRef(new Animated.Value(1)).current;
  const panX = useRef(new Animated.Value(0)).current;
  const panY = useRef(new Animated.Value(0)).current;
  // The set's drawn size, for how far it may be dragged when zoomed.
  const setSize = useRef({ width: setWidth, height: setWidth });

  const responder = useMemo(() => {
    const state = {
      zoom: 1,
      x: 0,
      y: 0,
      startZoom: 1,
      startX: 0,
      startY: 0,
      startDistance: 0,
      pinching: false,
      lastTap: 0,
    };
    // How far the zoomed set may move before its edge would pass the screen's edge.
    const clamp = (
      value: number,
      size: number,
      viewport: number,
      z: number,
    ) => {
      const max = Math.max(0, (size * z - viewport) / 2);
      return Math.min(max, Math.max(-max, value));
    };
    const clampX = (x: number, z: number) =>
      clamp(x, setSize.current.width, width, z);
    const clampY = (y: number, z: number) =>
      clamp(y, setSize.current.height, height, z);

    const settle = (toZoom: number, toX: number, toY: number) => {
      state.zoom = toZoom;
      state.x = clampX(toX, toZoom);
      state.y = clampY(toY, toZoom);
      Animated.parallel(
        (
          [
            [zoom, state.zoom],
            [panX, state.x],
            [panY, state.y],
          ] as const
        ).map(([value, toValue]) =>
          Animated.spring(value, {
            toValue,
            friction: 7,
            useNativeDriver: false,
          }),
        ),
      ).start();
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        state.startZoom = state.zoom;
        state.startX = state.x;
        state.startY = state.y;
        state.pinching = false;
      },
      onPanResponderMove: (event, gesture) => {
        if (event.nativeEvent.touches.length >= 2) {
          if (!state.pinching) {
            state.pinching = true;
            state.startDistance = touchDistance(event);
            state.startZoom = state.zoom;
          }
          const next = Math.min(
            VIEWER_MAX_ZOOM,
            Math.max(
              0.8,
              (state.startZoom * touchDistance(event)) / state.startDistance,
            ),
          );
          state.zoom = next;
          zoom.setValue(next);
        } else if (!state.pinching && state.zoom > 1) {
          state.x = clampX(state.startX + gesture.dx, state.zoom);
          state.y = clampY(state.startY + gesture.dy, state.zoom);
          panX.setValue(state.x);
          panY.setValue(state.y);
        }
      },
      onPanResponderRelease: (_event, gesture) => {
        const isTap =
          !state.pinching &&
          Math.abs(gesture.dx) < 6 &&
          Math.abs(gesture.dy) < 6;
        if (isTap) {
          const now = Date.now();
          if (now - state.lastTap < DOUBLE_TAP_MS) {
            state.lastTap = 0;
            if (state.zoom > 1.05) settle(1, 0, 0);
            else settle(VIEWER_MAX_ZOOM, 0, 0);
            return;
          }
          state.lastTap = now;
        }
        if (state.zoom < 1.05) settle(1, 0, 0);
        else settle(state.zoom, state.x, state.y);
      },
      onPanResponderTerminationRequest: () => false,
    });
  }, [zoom, panX, panY, width, height]);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.viewer} {...responder.panHandlers}>
        <Animated.View
          onLayout={event => {
            setSize.current = {
              width: event.nativeEvent.layout.width,
              height: event.nativeEvent.layout.height,
            };
          }}
          style={{
            width: setWidth,
            transform: [
              { translateX: panX },
              { translateY: panY },
              { scale: zoom },
            ],
          }}
        >
          <EmblemSet
            artworkKey={artworkKey}
            length={length}
            revealedTiles={revealedTiles}
            framed={false}
          />
        </Animated.View>
        {/* Under the set, fading out as it is zoomed (the set grows over it). */}
        <Animated.View
          pointerEvents="none"
          style={{
            opacity: zoom.interpolate({
              inputRange: [1, 1.15],
              outputRange: [1, 0],
              extrapolate: 'clamp',
            }),
          }}
        >
          <Text style={styles.viewerLabel}>{label}</Text>
          <Text style={styles.viewerHint}>Pinch or double-tap to zoom</Text>
        </Animated.View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        hitSlop={10}
        style={styles.close}
      >
        <X size={26} color="#F1EEE0" strokeWidth={1.8} />
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  set: { alignSelf: 'center', backgroundColor: '#000' },
  // The full width a capped set may use, measured before it is drawn.
  measure: { width: '100%', alignItems: 'center' },
  framed: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(232, 213, 138, 0.3)',
    borderRadius: 12,
    padding: 4,
  },
  row: { flex: 1, flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  latest: { borderWidth: 1.5, borderColor: '#E8D58A', borderRadius: 6 },
  butterfly: { width: '90%', height: '90%' },
  failedCell: {
    width: '90%',
    height: '90%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  failedButterfly: { width: '100%', height: '100%', opacity: 0.35 },
  // A small red disc with a cross, on the silhouette's lower right.
  failedMark: {
    position: 'absolute',
    right: '4%',
    bottom: '8%',
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#E2A09A',
  },
  viewer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#000',
  },
  close: { position: 'absolute', top: hp(48), right: wp(20), padding: 6 },
  viewerLabel: {
    marginTop: hp(16),
    paddingHorizontal: wp(20),
    color: '#F1EEE0',
    fontFamily: 'serif',
    fontSize: font(18),
    textAlign: 'center',
  },
  viewerHint: {
    marginTop: hp(8),
    color: '#A8B09A',
    fontSize: font(14),
    textAlign: 'center',
  },
});
