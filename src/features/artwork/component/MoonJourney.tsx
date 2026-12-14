import React, { useEffect, useMemo, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import { font } from '@/utils/responsive';

/**
 * The journey of To The Moon And Back: scrolling down through the artwork is the way out (0 to
 * 385,000 km at its far end), scrolling back up is the way home (to 770,000 km), and home is 0 again.
 */
export const MOON_KM = 385_000;
export const ROUND_TRIP_KM = MOON_KM * 2;

const GOLD = '#E8D58A';
const CREAM = '#F1EEE0';
const TRACK_WIDTH = 22;
const DOT = 9;

const km = (value: number) => `${Math.round(value).toLocaleString('en-US')} km`;

/**
 * The dot's path around the loop as distance → position. It starts at the top of the loop, goes
 * down the left side to the foot (halfway) and climbs the right side to where it started.
 */
const pathAround = (height: number) => {
  const r = TRACK_WIDTH / 2;
  const leg = Math.max(1, height - TRACK_WIDTH);
  const quarter = (Math.PI * r) / 2;
  const perimeter = 2 * leg + 4 * quarter;
  const distances: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (s: number, x: number, y: number) => {
    distances.push((s / perimeter) * ROUND_TRIP_KM);
    xs.push(x);
    // Worked out from the foot upwards, then turned over: the dot starts at the top.
    ys.push(height - y);
  };
  const ARC_STEPS = 6;
  // (Before turning over.) Foot of the loop, round to the left side.
  for (let i = 0; i < ARC_STEPS; i++) {
    const a = (i / ARC_STEPS) * (Math.PI / 2);
    add(a * r, r - r * Math.sin(a), height - r + r * Math.cos(a));
  }
  // Up the left side, then over the top.
  add(quarter, 0, height - r);
  for (let i = 0; i <= ARC_STEPS * 2; i++) {
    const a = (i / (ARC_STEPS * 2)) * Math.PI;
    add(quarter + leg + a * r, r - r * Math.cos(a), r - r * Math.sin(a));
  }
  // Down the right side, and round to the foot.
  for (let i = 0; i <= ARC_STEPS; i++) {
    const a = (i / ARC_STEPS) * (Math.PI / 2);
    add(
      3 * quarter + 2 * leg + a * r,
      r + r * Math.cos(a),
      height - r + r * Math.sin(a),
    );
  }
  return { distances, xs, ys };
};

/** The thin loop at the side of the artwork, with the dot that travels it as the user scrolls. */
export const MoonTrack = ({ distance }: { distance: Animated.Value }) => {
  const [height, setHeight] = useState(0);
  const path = useMemo(() => (height > 0 ? pathAround(height) : null), [height]);

  return (
    <View pointerEvents="none" style={styles.trackColumn}>
      <Text style={styles.trackLabel}>0 km</Text>
      <View
        style={styles.track}
        onLayout={event => setHeight(event.nativeEvent.layout.height)}
      >
        {path ? (
          <Animated.View
            style={[
              styles.dot,
              {
                transform: [
                  {
                    translateX: distance.interpolate({
                      inputRange: path.distances,
                      outputRange: path.xs,
                      extrapolate: 'clamp',
                    }),
                  },
                  {
                    translateY: distance.interpolate({
                      inputRange: path.distances,
                      outputRange: path.ys,
                      extrapolate: 'clamp',
                    }),
                  },
                ],
              },
            ]}
          />
        ) : null}
      </View>
      <Text style={styles.trackLabel}>385,000 km</Text>
    </View>
  );
};

/** "Travelled 120,000 km · Remaining 650,000 km", kept current as the dot moves. */
export const MoonDistance = ({ distance }: { distance: Animated.Value }) => {
  const [travelled, setTravelled] = useState(0);
  useEffect(() => {
    // Whole thousands, so the text changes a few times a second, not every frame.
    const id = distance.addListener(({ value }) =>
      setTravelled(Math.round(value / 1000) * 1000),
    );
    return () => distance.removeListener(id);
  }, [distance]);

  return (
    <View
      accessible
      accessibilityLabel={`Distance travelled ${km(travelled)}, distance remaining ${km(
        ROUND_TRIP_KM - travelled,
      )}`}
      style={styles.distance}
    >
      <Text style={styles.distanceText}>
        Travelled <Text style={styles.distanceValue}>{km(travelled)}</Text>
      </Text>
      <Text style={styles.distanceText}>
        Remaining{' '}
        <Text style={styles.distanceValue}>
          {km(ROUND_TRIP_KM - travelled)}
        </Text>
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  trackColumn: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  track: {
    flex: 1,
    width: TRACK_WIDTH,
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.45)',
    borderRadius: TRACK_WIDTH / 2,
  },
  trackLabel: {
    color: GOLD,
    fontSize: font(10),
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  // Centred on the loop's line: the path is measured from the track's outer edge.
  dot: {
    position: 'absolute',
    left: -DOT / 2 - 1,
    top: -DOT / 2 - 1,
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: '#FFF3B8',
    shadowColor: GOLD,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  distance: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  distanceText: {
    color: CREAM,
    fontSize: font(12),
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowRadius: 4,
  },
  distanceValue: {
    color: GOLD,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
