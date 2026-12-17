import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react-native';

import AppBottomModal from '@/components/AppBottomModal';
import AppButton from '@/components/AppButton';
import { SCREENS } from '@/constants/screens';
import type { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { queryKeys } from '@/services/queryKeys';
import { answerOffer, formatPennies, makeOffer, type NftSeries } from '@/services/session';
import { tierOf } from '@/features/series/artworks';
import EmblemSet from '@/features/series/component/EmblemSet';
import PennyBalance from '@/features/pennies/component/PennyBalance';
import { font, hp, wp } from '@/utils/responsive';

/** Whole pennies typed in the field ("12,000"), or null. */
const parsePennies = (text: string) => {
  const n = Number(text.replace(/[,\s]/g, ''));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * An NFT seen on another member's profile: make them an offer in pennies (with
 * a few words), or see and withdraw the one waiting. An NFT on the marketplace
 * is bought there instead. The offer holds its pennies until the owner answers.
 */
const OfferSheet = ({
  nft,
  ownerName,
  myOffer,
  onClose,
}: {
  nft: NftSeries | null;
  ownerName: string;
  myOffer?: { id: string; amount: number };
  onClose: () => void;
}) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const [amountText, setAmountText] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  // Each NFT starts from Papolona's suggested price for its level.
  useEffect(() => {
    if (!nft) return;
    setAmountText(String(nft.suggestedResalePrice?.amountCents ?? ''));
    setMessage('');
    setError('');
    setSent(false);
  }, [nft]);

  if (!nft) return null;
  const amount = parsePennies(amountText);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.offers });
    queryClient.invalidateQueries({ queryKey: ['members', 'profile'] });
    queryClient.invalidateQueries({ queryKey: queryKeys.penniesAll });
    queryClient.invalidateQueries({ queryKey: queryKeys.membership });
  };

  const run = async (action: () => Promise<unknown>, fallback: string, after?: () => void) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
      refresh();
      after?.();
    } catch (err) {
      setError(getErrorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const renderBody = () => {
    if (nft.listing) {
      return (
        <>
          <Text style={styles.text}>
            {ownerName} has put this NFT up for sale: buy it or bid on it on the
            marketplace.
          </Text>
          <AppButton
            title="Open the listing"
            onPress={() => {
              onClose();
              navigation.navigate(SCREENS.listing, { id: nft.listing!.id });
            }}
            variant="primary"
            style={styles.button}
            textStyle={styles.buttonText}
          />
        </>
      );
    }
    if (myOffer && !sent) {
      return (
        <>
          <Text style={styles.text}>
            Your offer of {formatPennies(myOffer.amount)} is waiting for {ownerName}
            ’s answer. Its pennies are held until then; withdraw it and they come
            back to you.
          </Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AppButton
            title="Withdraw my offer"
            onPress={() => run(() => answerOffer(myOffer.id, 'withdraw'), 'Could not withdraw it.', onClose)}
            loading={busy}
            disabled={busy}
            variant="outline"
            style={styles.quiet}
            textStyle={styles.quietText}
          />
        </>
      );
    }
    if (sent) {
      return (
        <>
          <Text style={styles.text}>
            {ownerName} has your offer: its pennies are held until they accept
            or decline. You will find it in Notifications.
          </Text>
          <AppButton
            title="Done"
            onPress={onClose}
            variant="primary"
            style={styles.button}
            textStyle={styles.buttonText}
          />
        </>
      );
    }
    return (
      <>
        <Text style={styles.text}>
          {nft.convertedAt
            ? `Offer ${ownerName} pennies for this NFT. Your offer holds the pennies until they answer: if they accept, the NFT is yours; if they decline, the pennies come back.`
            : `Offer ${ownerName} pennies to commercialise this Level 1 series. They are an Explorer: they can accept once they upgrade to Creator and convert it into an NFT. Your offer holds the pennies until they answer.`}
        </Text>
        <View style={styles.field}>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="number-pad"
            accessibilityLabel="Your offer in pennies"
            style={styles.amount}
            selectionColor={GOLD}
          />
          <Text style={styles.unit}>pennies</Text>
        </View>
        {nft.suggestedResalePrice ? (
          <Text style={styles.note}>
            Papolona suggests {formatPennies(nft.suggestedResalePrice.amountCents)} for this level.
          </Text>
        ) : null}
        <TextInput
          value={message}
          onChangeText={setMessage}
          placeholder={`A few words for ${ownerName} (optional)`}
          placeholderTextColor="rgba(205, 214, 198, 0.42)"
          multiline
          maxLength={500}
          textAlignVertical="top"
          accessibilityLabel="Your message"
          style={styles.message}
        />
        <PennyBalance needed={amount ?? undefined} onBuy={onClose} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <AppButton
          title={amount ? `Offer ${formatPennies(amount)}` : 'Make an offer'}
          onPress={() =>
            amount &&
            run(() => makeOffer(nft.id, amount, message.trim()), 'Your offer did not go through.', () => setSent(true))
          }
          loading={busy}
          disabled={busy || !amount}
          variant="primary"
          style={styles.button}
          textStyle={styles.buttonText}
        />
      </>
    );
  };

  return (
    <AppBottomModal visible onClose={onClose}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>
          {`${tierOf(nft).label}${nft.convertedAt ? ' NFT' : ''} by ${ownerName}`}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={10}>
          <X size={22} color={CREAM} strokeWidth={1.8} />
        </Pressable>
      </View>
      <View style={styles.frame}>
        <EmblemSet artworkKey={nft.artworkKey} length={nft.length} framed={false} maxHeight={hp(150)} />
      </View>
      {nft.reference ? <Text style={styles.reference}>{nft.reference}</Text> : null}
      {renderBody()}
    </AppBottomModal>
  );
};

export default OfferSheet;

const CREAM = '#F1EEE0';
const GOLD = '#E8D58A';
const MUTED = '#B4B8AB';

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: hp(12) },
  title: { flex: 1, color: CREAM, fontFamily: 'serif', fontSize: font(21) },
  frame: { padding: 6, borderRadius: 12, borderWidth: 2, borderColor: '#D9C77E', backgroundColor: '#000' },
  reference: { marginTop: hp(8), color: GOLD, fontSize: font(13), letterSpacing: 0.6 },
  text: { marginTop: hp(12), color: MUTED, fontSize: font(14), lineHeight: font(21) },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: hp(14) },
  amount: {
    flex: 1,
    paddingVertical: hp(8),
    paddingHorizontal: wp(12),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.45)',
    color: GOLD,
    fontSize: font(20),
    fontWeight: '700',
  },
  unit: { color: MUTED, fontSize: font(15) },
  note: { marginTop: hp(6), color: '#A1BE94', fontSize: font(13) },
  message: {
    minHeight: hp(70),
    marginTop: hp(12),
    paddingHorizontal: wp(12),
    paddingVertical: hp(8),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(161, 190, 148, 0.32)',
    color: CREAM,
    fontSize: font(14),
  },
  error: { marginTop: hp(8), color: '#E2A09A', fontSize: font(13) },
  button: { marginTop: hp(16), backgroundColor: '#D9C77E' },
  buttonText: { color: '#172016' },
  quiet: { marginTop: hp(16), borderColor: 'rgba(217, 199, 126, 0.6)' },
  quietText: { color: GOLD },
});
