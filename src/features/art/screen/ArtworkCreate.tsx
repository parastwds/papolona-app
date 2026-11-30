import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { ImagePlus } from 'lucide-react-native';

import AppButton from '@/components/AppButton';
import { SCREENS } from '@/constants/screens';
import type { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { queryKeys } from '@/services/queryKeys';
import { createArtwork, formatPennies, uploadArtImage, type ArtImage } from '@/services/session';
import ProfileSubScreen, { SUB_COLORS, SubSection, subText } from '@/features/profile/component/ProfileSubScreen';
import { font, hp, wp } from '@/utils/responsive';

type Props = NativeStackScreenProps<RootStackParamList, 'ArtworkCreate'>;

const EDITION_SIZES = [1, 5, 10, 25, 50, 100];
const wholePennies = (text: string) => {
  const n = Number(text.replace(/[,\s]/g, ''));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * A full Creator offers their own artwork as a numbered edition: the image
 * (uploaded as it is chosen), a title and a few words, how many copies and the
 * price of each, in pennies.
 */
const ArtworkCreate = ({ navigation }: Props) => {
  const queryClient = useQueryClient();
  const [image, setImage] = useState<ArtImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [editionSize, setEditionSize] = useState(10);
  const [priceText, setPriceText] = useState('2000');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const price = wholePennies(priceText);
  const ready = Boolean(image && title.trim() && price && price >= 100);

  const pick = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (result.canceled) return;
    setUploading(true);
    setError('');
    try {
      setImage(await uploadArtImage(result.assets[0].uri));
    } catch (err) {
      setError(getErrorMessage(err, 'The image did not upload. Please try again.'));
    } finally {
      setUploading(false);
    }
  };

  const publish = async () => {
    if (!ready || !image || !price || busy) return;
    setBusy(true);
    setError('');
    try {
      const artwork = await createArtwork({ title: title.trim(), description: description.trim(), editionSize, priceCents: price, image });
      queryClient.invalidateQueries({ queryKey: queryKeys.artAll });
      navigation.replace(SCREENS.artwork, { id: artwork.id });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not offer it. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ProfileSubScreen title="Offer your art">
      <SubSection>
        <Text style={subText.body}>
          Offer your own artwork as a numbered edition. Members buy the editions
          in pennies from your profile; you receive half of each sale, and
          Papolona keeps half, as for any sale.
        </Text>
      </SubSection>

      <SubSection title="Image">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={image ? 'Change the image' : 'Choose an image'}
          disabled={uploading}
          onPress={pick}
          style={({ pressed }) => [styles.picker, pressed && styles.pressed]}
        >
          {uploading ? (
            <ActivityIndicator color={SUB_COLORS.gold} />
          ) : image ? (
            <Image source={{ uri: image.url }} contentFit="contain" style={styles.preview} />
          ) : (
            <View style={styles.empty}>
              <ImagePlus size={30} color={SUB_COLORS.gold} strokeWidth={1.5} />
              <Text style={styles.link}>Choose an image</Text>
              <Text style={subText.note}>JPG, PNG or WebP, up to 10 MB</Text>
            </View>
          )}
        </Pressable>
      </SubSection>

      <SubSection title="About it">
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Title"
          placeholderTextColor={SUB_COLORS.faint}
          maxLength={80}
          accessibilityLabel="Title"
          style={styles.input}
        />
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="A few words: medium, size, what it means to you (optional)"
          placeholderTextColor={SUB_COLORS.faint}
          maxLength={1000}
          multiline
          textAlignVertical="top"
          accessibilityLabel="Description"
          style={[styles.input, styles.multiline]}
        />
      </SubSection>

      <SubSection title="Edition">
        <Text style={subText.rowDescription}>How many numbered copies</Text>
        <View accessibilityRole="radiogroup" style={styles.sizes}>
          {EDITION_SIZES.map(n => {
            const on = editionSize === n;
            return (
              <Pressable
                key={n}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => setEditionSize(n)}
                style={({ pressed }) => [styles.size, on && styles.sizeOn, pressed && styles.pressed]}
              >
                <Text style={[styles.sizeText, on && styles.sizeTextOn]}>{n}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[subText.rowDescription, styles.gap]}>Price of each edition</Text>
        <View style={styles.priceRow}>
          <TextInput
            value={priceText}
            onChangeText={setPriceText}
            keyboardType="number-pad"
            accessibilityLabel="Price of each edition in pennies"
            style={[styles.input, styles.price]}
          />
          <Text style={styles.unit}>pennies</Text>
        </View>
        {price ? (
          <Text style={subText.note}>
            You receive {formatPennies(Math.floor(price / 2))} for each edition sold.
          </Text>
        ) : null}
        {error ? <Text style={[subText.error, styles.gap]}>{error}</Text> : null}
        <AppButton
          title={`Offer ${editionSize} ${editionSize === 1 ? 'copy' : 'copies'}`}
          onPress={publish}
          loading={busy}
          disabled={!ready || busy}
          variant="primary"
          style={styles.button}
          textStyle={styles.buttonText}
        />
      </SubSection>
    </ProfileSubScreen>
  );
};

export default ArtworkCreate;

const styles = StyleSheet.create({
  pressed: { opacity: 0.8 },
  picker: {
    minHeight: hp(220),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: SUB_COLORS.outline,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  preview: { width: '100%', height: hp(260) },
  empty: { alignItems: 'center', gap: 6 },
  link: { color: SUB_COLORS.gold, fontSize: font(15), fontWeight: '600' },
  input: {
    minHeight: 48,
    marginBottom: hp(10),
    paddingHorizontal: wp(14),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SUB_COLORS.outline,
    color: SUB_COLORS.cream,
    fontSize: font(16),
  },
  multiline: { minHeight: hp(100), paddingTop: hp(10) },
  // Three to a row, like every grid in the app.
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: wp(10), marginTop: hp(8) },
  size: {
    width: '31%',
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: SUB_COLORS.outline,
  },
  sizeOn: { borderColor: SUB_COLORS.gold, backgroundColor: SUB_COLORS.tonal },
  sizeText: { color: SUB_COLORS.cream, fontSize: font(17), fontWeight: '600' },
  sizeTextOn: { color: SUB_COLORS.gold },
  gap: { marginTop: hp(16) },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: hp(8) },
  price: { flex: 1, marginBottom: 0 },
  unit: { color: SUB_COLORS.muted, fontSize: font(15) },
  button: { marginTop: hp(18), marginBottom: hp(8), backgroundColor: SUB_COLORS.goldSolid },
  buttonText: { color: SUB_COLORS.onGold },
});
