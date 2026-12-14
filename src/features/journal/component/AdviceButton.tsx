import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { font, hp, wp } from '@/utils/responsive';
import { getErrorMessage } from '@/services/api';
import { queryKeys } from '@/services/queryKeys';
import { takeAdvice, type Reading } from '@/services/session';

const GOLD = '#E8D58A';

/**
 * Under a failed reading whose advice is not paid for: "Get Papolona's advice
 * · 10 pennies". Paying shows why it failed and how to improve it. Nothing when
 * there is no advice to take (a pass, or advice already taken).
 */
const AdviceButton = ({
  reading,
  onTaken,
}: {
  reading: Reading;
  // The reading again, its feedback now shown.
  onTaken: (reading: Reading) => void;
}) => {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const advice = reading.advice;
  if (!advice || advice.taken) return null;

  const take = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await takeAdvice(reading.id);
      queryClient.invalidateQueries({ queryKey: queryKeys.penniesAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.readings });
      onTaken(result.reading);
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          'Papolona could not be reached. Please try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Get Papolona's advice for ${advice.price} pennies`}
        disabled={busy}
        onPress={take}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        {busy ? (
          <ActivityIndicator color={GOLD} />
        ) : (
          <Text style={styles.text}>
            Get Papolona’s advice · {advice.price} pennies
          </Text>
        )}
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </>
  );
};

export default AdviceButton;

const styles = StyleSheet.create({
  button: {
    minHeight: hp(44),
    marginTop: hp(12),
    paddingHorizontal: wp(16),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.6)',
  },
  pressed: { opacity: 0.75 },
  text: { color: GOLD, fontSize: font(14), fontWeight: '600' },
  error: {
    marginTop: hp(6),
    color: '#E58C7A',
    fontSize: font(12),
    textAlign: 'center',
  },
});
