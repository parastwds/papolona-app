import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';

import { SCREENS } from '@/constants/screens';
import type { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { useAdoptionRequests } from '@/services/queries';
import { queryKeys } from '@/services/queryKeys';
import { answerAdoptionRequest } from '@/services/session';
import MemberAvatar from '@/features/messages/component/MemberAvatar';
import { readingLevelOf, tierOf } from '@/features/series/artworks';
import { font, hp, wp } from '@/utils/responsive';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * Collectors asking to see the readings of one of your unconverted series, each with Reveal and Keep
 * private. You have 24 hours to answer; either way they can then adopt it for its conversion fee, unless
 * you convert it first. Nothing shows when there are none.
 */
const AdoptionRequests = () => {
  const navigation = useNavigation<Nav>();
  const queryClient = useQueryClient();
  const requests = useAdoptionRequests();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (!requests.data?.requests.length) return null;

  const answer = async (id: string, approve: boolean) => {
    setBusy(`${id}:${approve}`);
    setError('');
    try {
      await answerAdoptionRequest(id, approve);
      await queryClient.invalidateQueries({ queryKey: queryKeys.adoptionAll });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not answer. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.intro}>
        Revealing shows them your questions and interpretations. Either way, once you answer or{' '}
        {requests.data.noticeHours} hours pass they can adopt the series for its conversion fee, unless you convert it
        first. You stay its maker and earn {requests.data.royaltyPercent}% each time it sells.
      </Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {requests.data.requests.map(r => {
        const level = readingLevelOf(r.series.rarity);
        const label = level ? `Level ${level.level}` : tierOf(r.series).label;
        return (
          <View key={r.id} style={styles.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${r.collector.name}'s profile`}
              onPress={() => navigation.navigate(SCREENS.memberProfile, { userId: r.collector.id, name: r.collector.name })}
            >
              <MemberAvatar name={r.collector.name} avatarUrl={r.collector.avatarUrl} size={40} />
            </Pressable>
            <View style={styles.flex}>
              <Text style={styles.text}>
                <Text style={styles.name}>{r.collector.name}</Text> would like to adopt your{' '}
                <Text
                  style={styles.link}
                  onPress={() => navigation.navigate(SCREENS.seriesDetail, { seriesId: r.series.id })}
                >
                  {label} series{r.series.reference ? ` ${r.series.reference}` : ''}
                </Text>{' '}
                and asks to see its readings.
              </Text>
              <Text style={styles.due}>Answer by {formatWhen(r.expiresAt)}</Text>
              <View style={styles.actions}>
                {[true, false].map(approve => (
                  <Pressable
                    key={String(approve)}
                    accessibilityRole="button"
                    accessibilityLabel={`${approve ? 'Reveal the readings to' : 'Keep the readings private from'} ${r.collector.name}`}
                    disabled={busy !== null}
                    onPress={() => answer(r.id, approve)}
                    style={({ pressed }) => [styles.chip, approve && styles.chipPrimary, pressed && styles.pressed]}
                  >
                    {busy === `${r.id}:${approve}` ? (
                      <ActivityIndicator size="small" color={approve ? '#172016' : '#E8D58A'} />
                    ) : (
                      <Text style={[styles.chipText, approve && styles.chipTextPrimary]}>
                        {approve ? 'Reveal' : 'Keep private'}
                      </Text>
                    )}
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
};

export default AdoptionRequests;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { paddingHorizontal: wp(20) },
  intro: { marginBottom: hp(4), color: '#B4B8AB', fontSize: font(13), lineHeight: font(19) },
  error: { marginVertical: hp(8), color: '#E2A09A', fontSize: font(13) },
  row: {
    flexDirection: 'row',
    gap: wp(12),
    paddingVertical: hp(12),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(161, 190, 148, 0.2)',
  },
  text: { color: '#B4B8AB', fontSize: font(14), lineHeight: font(20) },
  name: { color: '#F1EEE0', fontWeight: '600' },
  link: { color: '#E8D58A', fontWeight: '600' },
  due: { marginTop: hp(4), color: '#A1BE94', fontSize: font(12) },
  actions: { flexDirection: 'row', gap: wp(8), marginTop: hp(10) },
  chip: {
    minHeight: 34,
    minWidth: wp(96),
    paddingHorizontal: wp(12),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: 'rgba(217, 199, 126, 0.6)',
  },
  chipPrimary: { backgroundColor: '#D9C77E', borderColor: '#D9C77E' },
  chipText: { color: '#E8D58A', fontSize: font(13), fontWeight: '600' },
  chipTextPrimary: { color: '#172016' },
  pressed: { opacity: 0.75 },
});
