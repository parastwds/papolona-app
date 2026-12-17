import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';

import { SCREENS } from '@/constants/screens';
import type { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { useOffers } from '@/services/queries';
import { queryKeys } from '@/services/queryKeys';
import { answerOffer, formatPennies, type Offer } from '@/services/session';
import { tierOf } from '@/features/series/artworks';
import EmblemSet from '@/features/series/component/EmblemSet';
import { font, hp, wp } from '@/utils/responsive';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const STATUS: Record<Offer['status'], string> = {
  pending: 'Waiting',
  accepted: 'Accepted',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  cancelled: 'Cancelled: the NFT went on sale',
};

/**
 * In Notifications: offers on the user's NFTs, each with Accept and Decline,
 * then the user's own offers waiting (with Withdraw) and recently answered.
 * Nothing shows when there are none.
 */
const OffersPanel = () => {
  const navigation = useNavigation<Nav>();
  const queryClient = useQueryClient();
  const offers = useOffers();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const received = offers.data?.received ?? [];
  const sent = (offers.data?.sent ?? []).slice(0, 10);
  if (!received.length && !sent.length) return null;

  const answer = async (offer: Offer, action: 'accept' | 'decline' | 'withdraw') => {
    setBusy(`${offer.id}:${action}`);
    setError('');
    try {
      queryClient.setQueryData(queryKeys.offers, await answerOffer(offer.id, action));
      // Pennies and NFTs changed hands.
      queryClient.invalidateQueries({ queryKey: queryKeys.penniesAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.membership });
      queryClient.invalidateQueries({ queryKey: queryKeys.seriesAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.marketAll });
    } catch (err) {
      setError(getErrorMessage(err, 'That did not go through. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const chip = (offer: Offer, action: 'accept' | 'decline' | 'withdraw', label: string, primary = false) => (
    <Pressable
      key={action}
      accessibilityRole="button"
      accessibilityLabel={`${label} the offer of ${formatPennies(offer.amount)}`}
      disabled={busy !== null}
      onPress={() => answer(offer, action)}
      style={({ pressed }) => [styles.chip, primary && styles.chipPrimary, pressed && styles.pressed]}
    >
      {busy === `${offer.id}:${action}` ? (
        <ActivityIndicator size="small" color={primary ? '#172016' : GOLD} />
      ) : (
        <Text style={[styles.chipText, primary && styles.chipTextPrimary]}>{label}</Text>
      )}
    </Pressable>
  );

  const row = (offer: Offer, mine: boolean) => (
    <View key={offer.id} style={styles.row}>
      <View style={styles.thumb}>
        <EmblemSet artworkKey={offer.series.artworkKey} length={offer.series.length} framed={false} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.text}>
          {mine ? (
            <>
              Your offer of <Text style={styles.amount}>{formatPennies(offer.amount)}</Text> to{' '}
              <Text style={styles.name}>{offer.owner.name}</Text>
            </>
          ) : (
            <>
              <Text
                style={styles.name}
                onPress={() =>
                  navigation.navigate(SCREENS.memberProfile, { userId: offer.buyer.id, name: offer.buyer.name })
                }
              >
                {offer.buyer.name}
              </Text>{' '}
              offers <Text style={styles.amount}>{formatPennies(offer.amount)}</Text>
            </>
          )}
          {` for ${mine ? 'their' : 'your'} ${tierOf(offer.series).label}`}
          {offer.series.reference ? ` ${offer.series.reference}` : ''}.
        </Text>
        {offer.message ? <Text style={styles.message}>“{offer.message}”</Text> : null}
        {/* An investor's offer on a Level 1 not yet an NFT: accepted once its maker is a Creator and has converted it. */}
        {!mine && !offer.series.convertedAt ? (
          <Text style={styles.status}>
            Upgrade to Creator and convert this Level 1 into an NFT to accept: Explorers can't profit from it.
          </Text>
        ) : null}
        {mine && offer.status !== 'pending' ? (
          <Text style={[styles.status, offer.status === 'accepted' && styles.statusOk]}>{STATUS[offer.status]}</Text>
        ) : null}
        <View style={styles.actions}>
          {mine
            ? offer.status === 'pending'
              ? [chip(offer, 'withdraw', 'Withdraw')]
              : null
            : [chip(offer, 'accept', 'Accept', true), chip(offer, 'decline', 'Decline')]}
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.wrap}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {received.length ? (
        <Text style={styles.note}>
          Accepting sells the NFT for the pennies offered; Papolona keeps half, as
          for any sale. Selling is for active members.
        </Text>
      ) : null}
      {received.map(o => row(o, false))}
      {sent.map(o => row(o, true))}
    </View>
  );
};

export default OffersPanel;

const GOLD = '#E8D58A';

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { paddingHorizontal: wp(20) },
  note: { marginBottom: hp(4), color: '#979C8F', fontSize: font(12), lineHeight: font(18) },
  error: { marginBottom: hp(8), color: '#E2A09A', fontSize: font(13) },
  row: {
    flexDirection: 'row',
    gap: wp(12),
    paddingVertical: hp(12),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(161, 190, 148, 0.2)',
  },
  thumb: {
    width: wp(56),
    aspectRatio: 1,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    padding: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D9C77E',
    backgroundColor: '#000',
  },
  text: { color: '#B4B8AB', fontSize: font(14), lineHeight: font(20) },
  name: { color: '#F1EEE0', fontWeight: '600' },
  amount: { color: GOLD, fontWeight: '700' },
  message: { marginTop: hp(4), color: '#F1EEE0', fontSize: font(13), fontStyle: 'italic' },
  status: { marginTop: hp(4), color: '#979C8F', fontSize: font(12) },
  statusOk: { color: GOLD },
  actions: { flexDirection: 'row', gap: wp(8), marginTop: hp(10) },
  chip: {
    minHeight: 34,
    minWidth: wp(84),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    borderWidth: 1,
    borderColor: 'rgba(217, 199, 126, 0.6)',
  },
  chipPrimary: { backgroundColor: '#D9C77E', borderColor: '#D9C77E' },
  chipText: { color: GOLD, fontSize: font(13), fontWeight: '600' },
  chipTextPrimary: { color: '#172016' },
  pressed: { opacity: 0.75 },
});
