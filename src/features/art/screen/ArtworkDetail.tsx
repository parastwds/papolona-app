import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';

import AppButton from '@/components/AppButton';
import { SCREENS } from '@/constants/screens';
import type { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { useArtwork, useIsExplorer } from '@/services/queries';
import { queryKeys } from '@/services/queryKeys';
import { buyArtEdition, formatPennies, withdrawArtwork } from '@/services/session';
import PennyBalance from '@/features/pennies/component/PennyBalance';
import ProfileSubScreen, { SUB_COLORS, SubSection, subText } from '@/features/profile/component/ProfileSubScreen';
import { font, hp } from '@/utils/responsive';

type Props = NativeStackScreenProps<RootStackParamList, 'Artwork'>;

/**
 * A Creator's artwork, sold as a numbered edition: the image, what it is, its
 * price and how many editions are left. Anyone buys the next edition in
 * pennies; the Creator withdraws it (no more editions sell).
 */
const ArtworkDetail = ({ navigation, route }: Props) => {
  const { id } = route.params;
  const queryClient = useQueryClient();
  const query = useArtwork(id);
  const explorer = useIsExplorer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [bought, setBought] = useState<number | null>(null);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.artAll });
    queryClient.invalidateQueries({ queryKey: ['members', 'profile'] });
    queryClient.invalidateQueries({ queryKey: queryKeys.penniesAll });
    queryClient.invalidateQueries({ queryKey: queryKeys.membership });
  };

  const run = async (action: () => Promise<void>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
      refresh();
    } catch (err) {
      setError(getErrorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const a = query.data;
  const body = () => {
    if (query.isPending) return <ActivityIndicator color={SUB_COLORS.gold} />;
    if (query.isError || !a) {
      return <Text style={subText.error}>{getErrorMessage(query.error, 'Could not open this artwork.')}</Text>;
    }
    const ratio = a.imageWidth && a.imageHeight ? a.imageWidth / a.imageHeight : 1;
    const open = a.status === 'published' && a.editionsLeft > 0;
    return (
      <>
        <View style={styles.frame}>
          <Image
            source={{ uri: a.imageUrl }}
            contentFit="contain"
            transition={200}
            style={[styles.image, { aspectRatio: Math.max(0.5, Math.min(2, ratio)) }]}
          />
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          {a.title}
        </Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => navigation.navigate(SCREENS.memberProfile, { userId: a.creator.id, name: a.creator.name })}
        >
          <Text style={styles.creator}>by {a.creator.name}</Text>
        </Pressable>
        {a.description ? <Text style={[subText.body, styles.description]}>{a.description}</Text> : null}

        <View style={styles.facts}>
          {[
            ['Price', `${formatPennies(a.priceCents)} an edition`],
            ['Edition', `${a.editionSize} ${a.editionSize === 1 ? 'copy' : 'copies'}, numbered`],
            ['Left', a.status === 'withdrawn' ? 'Withdrawn' : a.editionsLeft ? `${a.editionsLeft} of ${a.editionSize}` : 'Sold out'],
            ...(a.myEditions.length ? [['Yours', a.myEditions.map(n => `No. ${n}`).join(', ')]] : []),
          ].map(([label, value]) => (
            <View key={label} style={styles.fact}>
              <Text style={styles.factLabel}>{label}</Text>
              <Text style={styles.factValue}>{value}</Text>
            </View>
          ))}
        </View>

        {bought !== null ? (
          <Text style={styles.thanks}>
            Edition No. {bought} is yours. You will find it in your Gallery, under Art editions.
          </Text>
        ) : null}
        {error ? <Text style={[subText.error, styles.gap]}>{error}</Text> : null}

        {a.mine ? (
          a.status === 'published' ? (
            <>
              <Text style={[subText.note, styles.gap]}>
                {a.editionsSold} sold. Withdrawing stops new editions; those sold stay with their buyers.
              </Text>
              <AppButton
                title="Withdraw this artwork"
                onPress={() =>
                  run(async () => {
                    await withdrawArtwork(a.id);
                  }, 'Could not withdraw it.')
                }
                loading={busy}
                disabled={busy}
                variant="outline"
                style={styles.quiet}
                textStyle={styles.quietText}
              />
            </>
          ) : null
        ) : open && explorer ? (
          <Text style={[subText.note, styles.gap]}>
            Explorers can't buy other members' art. Upgrade to Creator or Collector to buy an edition.
          </Text>
        ) : open ? (
          <>
            <PennyBalance needed={a.priceCents} />
            <AppButton
              title={`Buy edition No. ${a.editionsSold + 1} · ${formatPennies(a.priceCents)}`}
              onPress={() =>
                run(async () => {
                  const result = await buyArtEdition(a.id);
                  queryClient.setQueryData(queryKeys.artwork(a.id), result.artwork);
                  setBought(result.edition.number);
                }, 'The edition was not bought. Please try again.')
              }
              loading={busy}
              disabled={busy}
              variant="primary"
              style={styles.button}
              textStyle={styles.buttonText}
            />
            <Text style={[subText.note, styles.center]}>
              {a.creator.name} receives half; Papolona keeps half, as for any sale.
            </Text>
          </>
        ) : null}
      </>
    );
  };

  return (
    <ProfileSubScreen title={a?.title ?? 'Artwork'}>
      <SubSection>{body()}</SubSection>
    </ProfileSubScreen>
  );
};

export default ArtworkDetail;

const styles = StyleSheet.create({
  frame: { borderRadius: 14, overflow: 'hidden', backgroundColor: '#000', borderWidth: 1, borderColor: 'rgba(232, 213, 138, 0.3)' },
  image: { width: '100%' },
  title: { marginTop: hp(16), color: SUB_COLORS.cream, fontFamily: 'serif', fontSize: font(26) },
  creator: { marginTop: hp(2), color: SUB_COLORS.gold, fontSize: font(15), fontWeight: '600' },
  description: { marginTop: hp(10) },
  facts: { marginTop: hp(14) },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: hp(9),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: SUB_COLORS.hairline,
  },
  factLabel: { color: SUB_COLORS.muted, fontSize: font(14) },
  factValue: { flex: 1, color: SUB_COLORS.cream, fontSize: font(14), fontWeight: '600', textAlign: 'right' },
  thanks: { marginTop: hp(14), color: SUB_COLORS.gold, fontSize: font(15), lineHeight: font(22) },
  gap: { marginTop: hp(12) },
  center: { textAlign: 'center' },
  button: { marginTop: hp(16), marginBottom: hp(8), backgroundColor: SUB_COLORS.goldSolid },
  buttonText: { color: SUB_COLORS.onGold },
  quiet: { marginTop: hp(12), borderColor: 'rgba(217, 199, 126, 0.6)' },
  quietText: { color: SUB_COLORS.gold },
});
