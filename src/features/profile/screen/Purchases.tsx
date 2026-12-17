import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import {
  BadgeCheck,
  Gem,
  Heart,
  ShoppingBag,
  Wallet,
} from 'lucide-react-native';
import EmblemSet from '@/features/series/component/EmblemSet';

import { getErrorMessage } from '@/services/api';
import { usePurchases } from '@/services/queries';
import { formatPrice, type Purchase } from '@/services/session';
import { tierOf } from '@/features/series/artworks';
import { font, hp, wp } from '@/utils/responsive';
import ProfileSubScreen, {
  SubSection,
  SUB_COLORS as COLORS,
  subText,
} from '../component/ProfileSubScreen';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/** What a purchase was, in words: "Dozen NFT, bought from Rey R.". */
const describe = (p: Purchase) => {
  const label = p.series ? tierOf(p.series).label : '';
  switch (p.purpose) {
    case 'nft_purchase':
      return {
        title: `${label} NFT`.trim(),
        text: p.seller
          ? `Bought from ${p.seller}`
          : 'Bought on the marketplace',
      };
    case 'conversion':
      return {
        title: 'NFT conversion',
        text: label ? `Your ${label} emblem` : 'An emblem',
      };
    case 'adoption':
      return {
        title: `${label} NFT adopted`.trim(),
        text: 'Its conversion fee',
      };
    case 'stone':
      return {
        title: 'Sensitisation Package',
        text: 'Posted to your billing address',
      };
    case 'membership':
      return { title: 'Membership', text: 'First month' };
    case 'donation':
      return { title: 'Gift to Papolona', text: 'Thank you for your support' };
    case 'wallet_deposit':
      return { title: 'Wallet deposit', text: 'Added to your wallet' };
    case 'collector_fee':
      return { title: 'Collector fee', text: 'For the current period' };
    case 'penny_pack':
      return { title: 'Papolona pennies', text: 'A penny pack' };
    default:
      return { title: 'Payment', text: '' };
  }
};

/** One purchase: the NFT's artwork (or an icon), what it was, when, and what it cost. */
const PurchaseRow = ({ purchase }: { purchase: Purchase }) => {
  const { title, text } = describe(purchase);
  const price = formatPrice({
    amountCents: purchase.amountCents,
    currency: purchase.currency,
  });
  const Icon =
    purchase.purpose === 'stone'
      ? Gem
      : purchase.purpose === 'donation'
      ? Heart
      : purchase.purpose === 'wallet_deposit' ||
        purchase.purpose === 'penny_pack'
      ? Wallet
      : BadgeCheck;
  return (
    <View
      accessible
      accessibilityLabel={`${title}, ${text}, ${formatDate(
        purchase.createdAt,
      )}, ${price}`}
      style={styles.purchase}
    >
      <View style={styles.thumb}>
        {purchase.series ? (
          <EmblemSet
            artworkKey={purchase.series.artworkKey}
            length={purchase.series.length}
            framed={false}
          />
        ) : (
          <Icon size={20} color={COLORS.gold} strokeWidth={1.6} />
        )}
      </View>
      <View style={styles.flex}>
        <Text style={subText.rowTitle}>{title}</Text>
        <Text style={subText.rowDescription} numberOfLines={1}>
          {text ? `${text} · ` : ''}
          {formatDate(purchase.createdAt)}
        </Text>
      </View>
      <Text style={styles.amount}>{price}</Text>
    </View>
  );
};

/** Everything the user paid for, newest first; demo payments for now. */
const PurchaseList = () => {
  const purchases = usePurchases();
  if (purchases.isPending) return <ActivityIndicator color={COLORS.gold} />;
  if (purchases.isError) {
    return (
      <Text style={subText.error}>
        {getErrorMessage(purchases.error, 'Could not load your purchases.')}
      </Text>
    );
  }
  if (purchases.data.length > 0) {
    return (
      <View style={styles.purchases}>
        {purchases.data.map(p => (
          <PurchaseRow key={p.id} purchase={p} />
        ))}
        <Text style={[subText.rowDescription, styles.demo]}>
          Demo payments: nobody was charged.
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.empty}>
      <View style={styles.icon}>
        <ShoppingBag size={28} color={COLORS.gold} strokeWidth={1.5} />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        No purchases yet
      </Text>
      <Text style={[subText.rowDescription, styles.text]}>
        Your memberships, package, NFT conversions and NFTs you buy will be
        listed here.
      </Text>
    </View>
  );
};

/**
 * Purchases, from the Profile tab: everything the member paid for (penny packs, the package, NFT
 * conversions, NFTs bought, gifts). Their membership has its own screen (MyMembership).
 */
const Purchases = () => (
  <ProfileSubScreen title="Purchases">
    <SubSection title="Your purchases" prominent>
      <PurchaseList />
    </SubSection>
  </ProfileSubScreen>
);

export default Purchases;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  empty: { alignItems: 'center', paddingTop: hp(20) },
  fill: { width: '100%', height: '100%' },
  purchases: { gap: hp(12) },
  purchase: { flexDirection: 'row', alignItems: 'center', gap: wp(12) },
  // 48 wide, and taller for a longer set (three to a row).
  thumb: {
    width: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 10,
    backgroundColor: '#000',
  },
  amount: { color: COLORS.gold, fontSize: font(15), fontWeight: '600' },
  demo: { marginTop: hp(4), textAlign: 'center' },
  icon: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 32,
    backgroundColor: COLORS.tonal,
  },
  title: {
    marginTop: hp(18),
    color: COLORS.cream,
    fontFamily: 'serif',
    fontSize: font(20),
  },
  text: { marginTop: hp(8), textAlign: 'center', maxWidth: 300 },
});
