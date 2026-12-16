import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Coins } from 'lucide-react-native';

import { font, hp, wp } from '@/utils/responsive';
import { SCREENS } from '@/constants/screens';
import { RootStackParamList } from '@/navigation/types';
import { Membership, PENNIES, formatPrice } from '@/services/session';

const CREAM = '#F1EEE0';
const GOLD = '#E8D58A';
const MUTED = '#B4B8AB';
const WARN = '#E2A09A';
const ON_GOLD = '#172016';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

type Props = {
  membership: Membership;
  // Kept for the screens that pass it: nothing here changes the membership now.
  onUpdated?: (membership: Membership) => void;
};

/**
 * What a Creator or Collector must do to keep their membership, and their
 * wallet. Both keep a minimum balance; every two months a Collector buys a
 * member's NFT and a Creator converts a series. Missing it returns them to
 * Explorer, pennies kept. Nothing for Explorers (or provisional Creators).
 */
const MembershipTerms = ({ membership }: Props) => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const standing = membership.standing;
  if (!standing?.required) return null;

  const currency = standing.currency ?? membership.wallet?.currency ?? PENNIES;
  const money = (amountCents: number) => formatPrice({ amountCents, currency });
  const balance = membership.wallet?.balanceCents ?? standing.walletCents ?? 0;
  const isCollector = standing.type === 'collector';
  const shortCents = Math.max(0, (standing.minWalletCents ?? 0) - balance);
  const openWallet = () => navigation.navigate(SCREENS.wallet);

  if (isCollector) {
    return (
      <View>
        <Text style={styles.due}>
          {`Keep a minimum balance of ${money(standing.minWalletCents ?? 0)}`}
        </Text>
        <Text style={[styles.text, !standing.met && styles.warn]}>
          {standing.awaitingListing
            ? `Your month ended on ${formatDate(
                standing.dueBy ?? '',
              )}, but no NFT is in the Collectors’ auction: your deadline waits until one is.`
            : `Every two months, buy a member's NFT${
                standing.dueBy ? ` (next by ${formatDate(standing.dueBy)})` : ''
              }. If you don't, Papolona buys one for you at its auction starting price. If your pennies can't cover it while keeping the minimum, they go to Papolona as a donation and you return to Explorer.`}
        </Text>

        <View style={styles.wallet}>
          <Coins size={18} color={GOLD} strokeWidth={1.6} />
          <Text style={styles.walletText}>Your pennies</Text>
          <Text style={styles.walletAmount}>{money(balance)}</Text>
        </View>
        <Text style={[styles.text, shortCents ? styles.warn : styles.ok]}>
          {shortCents
            ? `Add ${money(
                shortCents,
              )} to reach the minimum. Until then you can't buy.`
            : 'Your wallet holds the minimum.'}
        </Text>

        <View style={styles.buttons}>
          {shortCents ? (
            <Pressable
              accessibilityRole="button"
              onPress={openWallet}
              style={({ pressed }) => [
                styles.button,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.buttonText}>Top up</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={openWallet}
            style={({ pressed }) => [
              styles.button,
              shortCents > 0 && styles.buttonQuiet,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.buttonText,
                shortCents > 0 && styles.buttonTextQuiet,
              ]}
            >
              Buy pennies
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View>
      <Text style={[styles.due, !standing.met && styles.warn]}>
        {standing.dueBy
          ? `Review your membership by ${formatDate(standing.dueBy)}`
          : 'Review your membership'}
      </Text>
      <Text style={styles.text}>
        {`Every two months, convert at least one series (Level 1, 2, 3 or 4) into an NFT, and keep at least ${money(
          standing.minWalletCents ?? 0,
        )} in your wallet.`}
      </Text>
      <Text style={styles.text}>
        If the period ends without a conversion, your membership reverts to
        Explorer. You can review your membership at any time.
      </Text>

      <View style={styles.wallet}>
        <Coins size={18} color={GOLD} strokeWidth={1.6} />
        <Text style={styles.walletText}>Your pennies</Text>
        <Text style={styles.walletAmount}>{money(balance)}</Text>
      </View>
      {shortCents ? (
        <Text style={[styles.text, styles.warn]}>
          {`Add ${money(
            shortCents,
          )} to reach the minimum. Until then you can't spend.`}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Pressable
          accessibilityRole="button"
          onPress={openWallet}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>
            {shortCents ? 'Top up' : 'Buy pennies'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

export default MembershipTerms;

const styles = StyleSheet.create({
  due: { color: CREAM, fontFamily: 'serif', fontSize: font(19) },
  warn: { color: WARN },
  ok: { color: GOLD },
  text: {
    marginTop: hp(6),
    color: MUTED,
    fontSize: font(14),
    lineHeight: font(21),
  },
  wallet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(10),
    marginTop: hp(14),
    paddingVertical: hp(12),
    paddingHorizontal: wp(14),
    borderWidth: 1,
    borderColor: 'rgba(161, 190, 148, 0.25)',
    borderRadius: 12,
  },
  walletText: { flex: 1, color: CREAM, fontSize: font(15) },
  walletAmount: { color: GOLD, fontSize: font(16), fontWeight: '700' },
  buttons: { gap: hp(10), marginTop: hp(14) },
  button: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: wp(16),
    borderRadius: 24,
    backgroundColor: '#D9C77E',
  },
  buttonQuiet: {
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.55)',
    backgroundColor: 'transparent',
  },
  buttonText: { color: ON_GOLD, fontSize: font(15), fontWeight: '700' },
  buttonTextQuiet: { color: GOLD },
  pressed: { opacity: 0.8 },
});
