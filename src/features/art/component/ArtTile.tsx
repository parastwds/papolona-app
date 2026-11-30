import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { formatPennies, type Artwork } from '@/services/session';
import { font } from '@/utils/responsive';

/**
 * A Creator's artwork in a grid: the image, square on black, then its title,
 * its price per edition and how many editions are left (or the viewer's own
 * edition numbers, `note` instead when given).
 */
const ArtTile = ({
  artwork,
  width,
  onPress,
  note,
}: {
  artwork: Artwork;
  width: number;
  onPress: () => void;
  note?: string;
}) => {
  const soldOut = artwork.editionsLeft === 0;
  const status =
    note ??
    (artwork.status === 'withdrawn'
      ? 'Withdrawn'
      : soldOut
      ? 'Sold out'
      : `${artwork.editionsLeft} of ${artwork.editionSize} left`);
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={`${artwork.title} by ${artwork.creator.name}, ${formatPennies(
        artwork.priceCents,
      )} an edition, ${status}. Open.`}
      onPress={onPress}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}
    >
      <View style={[styles.frame, { height: width }]}>
        <Image source={{ uri: artwork.imageUrl }} contentFit="cover" transition={200} style={styles.image} />
        <View style={styles.tag}>
          <Text style={styles.tagText}>EDITION</Text>
        </View>
      </View>
      <Text style={styles.title} numberOfLines={1}>
        {artwork.title}
      </Text>
      <Text style={styles.price} numberOfLines={1}>
        {formatPennies(artwork.priceCents)}
      </Text>
      <Text style={styles.status} numberOfLines={1}>
        {status}
      </Text>
    </Pressable>
  );
};

export default memo(ArtTile);

const GOLD = '#E8D58A';

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    overflow: 'hidden',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(232, 213, 138, 0.3)',
    backgroundColor: '#000',
  },
  image: { width: '100%', height: '100%' },
  tag: {
    position: 'absolute',
    top: 5,
    left: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    backgroundColor: 'rgba(11, 18, 13, 0.8)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(232, 213, 138, 0.6)',
  },
  tagText: { color: GOLD, fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  title: { marginTop: 8, color: '#F1EEE0', fontSize: font(13), fontWeight: '600' },
  price: { marginTop: 2, color: GOLD, fontSize: font(13), fontWeight: '600' },
  status: { marginTop: 1, color: '#B4B8AB', fontSize: font(12) },
  pressed: { opacity: 0.8 },
});
