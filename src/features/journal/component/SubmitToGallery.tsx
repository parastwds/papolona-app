import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { font, hp, wp } from '@/utils/responsive';
import { getErrorMessage } from '@/services/api';
import { queryKeys } from '@/services/queryKeys';
import { publishSeries, type NftSeries } from '@/services/session';

const GOLD = '#E8D58A';

/**
 * Once an approved reading completes its Single, Twin or series: "Submit to my
 * gallery" keeps it for safekeeping and joins it to the collective artwork, To
 * The Moon And Back. Says so once it is there.
 */
const SubmitToGallery = ({
  series,
  onSubmitted,
}: {
  series: NftSeries;
  onSubmitted: (series: NftSeries) => void;
}) => {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (series.status !== 'completed') return null;

  if (series.publishedAt) {
    return (
      <Text style={styles.done}>
        In your gallery and on the collective artwork.
      </Text>
    );
  }

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const submitted = await publishSeries(series.id);
      queryClient.invalidateQueries({ queryKey: queryKeys.seriesAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.artworkAll });
      onSubmitted(submitted);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not submit it. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Keeps it in your gallery and joins it to the collective artwork."
        disabled={busy}
        onPress={submit}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        {busy ? (
          <ActivityIndicator color="#172016" />
        ) : (
          <Text style={styles.text}>Submit to my gallery</Text>
        )}
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </>
  );
};

export default SubmitToGallery;

const styles = StyleSheet.create({
  button: {
    minHeight: hp(44),
    marginTop: hp(12),
    paddingHorizontal: wp(16),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: GOLD,
  },
  pressed: { opacity: 0.8 },
  text: { color: '#172016', fontSize: font(15), fontWeight: '700' },
  done: {
    marginTop: hp(10),
    color: GOLD,
    fontSize: font(13),
    lineHeight: font(19),
  },
  error: {
    marginTop: hp(6),
    color: '#E58C7A',
    fontSize: font(12),
    textAlign: 'center',
  },
});
