import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { Maximize2 } from 'lucide-react-native';

import AppBottomModal from '@/components/AppBottomModal';
import AppButton from '@/components/AppButton';
import TabBackground from '@/components/TabBackground';
import { SCREENS } from '@/constants/screens';
import { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { useIsExplorer, useListing } from '@/services/queries';
import { queryKeys } from '@/services/queryKeys';
import { buyListing, cancelListing, placeBid } from '@/services/session';
import ScreenHeader, { GOLD } from '@/features/artwork/component/ScreenHeader';
import MessageRequestSheet from '@/features/messages/component/MessageRequestSheet';
import PennyBalance from '@/features/pennies/component/PennyBalance';
import { tierOf } from '@/features/series/artworks';
import RarityMark from '@/features/series/component/RarityMark';
import EmblemSet, {
  EmblemSetViewer,
} from '@/features/series/component/EmblemSet';
import { font, hp, wp } from '@/utils/responsive';
import { auctionTimeLeft, inAuction, listingPrice } from './Marketplace';

type Props = NativeStackScreenProps<RootStackParamList, 'Listing'>;

const SHEET_ARTWORK = require('@assets/onboarding_bg.png');
const GUTTER = wp(20);
const CREAM = '#F1EEE0';
const MUTED = '#B4B8AB';
const HAIRLINE = 'rgba(161, 190, 148, 0.2)';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

// "14:30": when the next Dutch-auction drop comes.
const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Whole pennies typed in the bid field ("12,500" → 12500), or null. */
const parsePennies = (text: string) => {
  const n = Number(text.replace(/[,\s]/g, ''));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * One NFT for sale: the emblem, what it is, who sells it and its price.
 * Papolona offers it to Collectors first: during its Collectors' auction they
 * bid (each bid beating the highest) and the highest bid wins when it closes.
 * Without bids it then opens to everyone, who can buy it outright in pennies
 * and it moves to their Gallery. A bid holds the bidder's pennies until they are
 * outbid. The seller sees their share and the
 * leading bid, and can take it off sale while nobody has bid.
 */
const ListingDetail = ({ navigation, route }: Props) => {
  const { id } = route.params;
  const queryClient = useQueryClient();
  const query = useListing(id);
  // Explorers buy nothing from other members: they are told why.
  const explorer = useIsExplorer();
  // A Dutch auction's price drops every few minutes: fetch it again when it does.
  const nextDropAt = query.data?.auction?.nextDropAt ?? null;
  useEffect(() => {
    if (!nextDropAt) return;
    const wait = Math.max(
      1000,
      new Date(nextDropAt).getTime() - Date.now() + 1000,
    );
    const timer = setTimeout(
      () =>
        queryClient.invalidateQueries({
          queryKey: queryKeys.marketListing(id),
        }),
      wait,
    );
    return () => clearTimeout(timer);
  }, [nextDropAt, id, queryClient]);
  const [zoomed, setZoomed] = useState(false);
  // Writing to the seller: a message request.
  const [messaging, setMessaging] = useState(false);
  // The sheet open over the listing: buying outright, or placing a bid.
  const [sheet, setSheet] = useState<'buy' | 'bid' | null>(null);
  const confirming = sheet !== null;
  const setConfirming = (open: boolean) => setSheet(open ? 'buy' : null);
  const [bidText, setBidText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  // Pennies change hands: the balance shown everywhere.
  const refreshPennies = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.penniesAll });
    queryClient.invalidateQueries({ queryKey: queryKeys.membership });
  };

  const bid = async () => {
    const cents = parsePennies(bidText);
    if (busy || cents === null) return;
    setBusy(true);
    setMessage('');
    try {
      const listing = await placeBid(id, cents);
      queryClient.setQueryData(queryKeys.marketListing(id), listing);
      queryClient.invalidateQueries({ queryKey: queryKeys.marketAll });
      refreshPennies();
      setSheet(null);
      setMessage('');
    } catch (error) {
      setMessage(
        getErrorMessage(error, 'Could not place your bid. Please try again.'),
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.marketListing(id) });
    } finally {
      setBusy(false);
    }
  };

  const afterChange = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.marketAll });
    queryClient.invalidateQueries({ queryKey: queryKeys.seriesAll });
    refreshPennies();
  };

  const buy = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const { series } = await buyListing(id);
      setConfirming(false);
      afterChange();
      // Straight to the NFT, now in the buyer's Gallery.
      navigation.replace(SCREENS.seriesDetail, { seriesId: series.id });
    } catch (error) {
      setMessage(getErrorMessage(error, 'Could not buy it. Please try again.'));
      afterChange();
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await cancelListing(id);
      afterChange();
      navigation.goBack();
    } catch (error) {
      setMessage(
        getErrorMessage(error, 'Could not take it off sale. Please try again.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const renderBody = () => {
    if (query.isPending) {
      return <ActivityIndicator color={GOLD} style={styles.center} />;
    }
    if (query.isError) {
      return (
        <Text style={[styles.body, styles.message]}>
          {getErrorMessage(query.error, 'Could not open this listing.')}
        </Text>
      );
    }
    const listing = query.data;
    const { series } = listing;
    const rarity = tierOf(series);
    const price = listingPrice(listing);
    const open = listing.status === 'active';
    const auction = listing.auction;
    const auctioning = inAuction(listing);
    // A Dutch auction (listings from before were ascending: bids).
    const isDutch = auction?.kind === 'dutch';
    const money = (cents: number) =>
      listingPrice({ priceCents: cents, currency: listing.currency });
    const minBid = auction ? money(auction.minNextBidCents ?? 0) : price;

    const facts: [string, React.ReactNode][] = [
      ...(series.reference
        ? ([
            [
              'Reference',
              <Text style={[styles.factValue, styles.reference]}>
                {series.reference}
              </Text>,
            ],
          ] as [string, React.ReactNode][])
        : []),
      [
        'Category',
        <View key="c" style={styles.factInline}>
          <RarityMark rarity={series.rarity} length={series.length} size={14} />
          <Text style={[styles.factValue, { color: rarity.color }]}>
            {rarity.label}
          </Text>
        </View>,
      ],
      ['Readings', <Text style={styles.factValue}>{series.length}</Text>],
      [
        'Seller',
        <Text style={styles.factValue}>
          {listing.mine ? 'You' : listing.seller.name}
        </Text>,
      ],
    ];
    if (auctioning && auction && isDutch) {
      // During the Dutch auction: its price now, the next drop, where it started, its floor, when it ends.
      facts.push(['Price now', <Text style={styles.priceValue}>{price}</Text>]);
      if (auction.nextDropAt && auction.nextPriceCents != null) {
        facts.push([
          'Next drop',
          <Text style={styles.factValue}>
            {money(auction.nextPriceCents)} at {formatTime(auction.nextDropAt)}
          </Text>,
        ]);
      }
      facts.push(
        [
          'Started at',
          <Text style={styles.factValue}>
            {money(auction.startPriceCents ?? 0)}
          </Text>,
        ],
        [
          'Floor',
          <Text style={styles.factValue}>
            {money(auction.floorPriceCents ?? 0)}
          </Text>,
        ],
      );
      if (auction.collectorsUntil) {
        facts.push([
          'Ends',
          <Text style={styles.factValue}>
            {formatDate(auction.collectorsUntil)} · {auctionTimeLeft(listing)}
          </Text>,
        ]);
      }
    } else if (auctioning && auction) {
      // During the Collectors' auction: the starting price, the bids and when it closes.
      facts.push(
        ['Starting price', <Text style={styles.factValue}>{price}</Text>],
        [
          'Top bid',
          <Text
            style={
              auction.highestBidCents != null
                ? styles.priceValue
                : styles.factValue
            }
          >
            {auction.highestBidCents != null
              ? `${money(auction.highestBidCents)}${
                  auction.highestBidMine ? ' (yours)' : ''
                }`
              : 'No bids yet'}
          </Text>,
        ],
        ['Bids', <Text style={styles.factValue}>{auction.bidCount}</Text>],
      );
      if (listing.mine && auction.highestBidder) {
        facts.push([
          'Leading',
          <Text style={styles.factValue}>{auction.highestBidder.name}</Text>,
        ]);
      }
      if (auction.collectorsUntil) {
        facts.push([
          'Closes',
          <Text style={styles.factValue}>
            {formatDate(auction.collectorsUntil)} · {auctionTimeLeft(listing)}
          </Text>,
        ]);
      }
    } else {
      facts.push([
        listing.status === 'sold' ? 'Sold for' : 'Price',
        <Text style={styles.priceValue}>{price}</Text>,
      ]);
    }
    if (listing.mine && listing.buyer) {
      facts.push([
        'Bought by',
        <Text style={styles.factValue}>{listing.buyer.name}</Text>,
      ]);
    }
    // While the auction runs, the seller's share isn't known yet.
    if (
      listing.mine &&
      listing.sellerProceedsCents !== undefined &&
      !auctioning
    ) {
      facts.push([
        open ? 'You receive' : 'You received',
        <Text style={styles.factValue}>
          {listingPrice({
            priceCents: listing.sellerProceedsCents,
            currency: listing.currency,
          })}
        </Text>,
      ]);
    }

    return (
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel="Open the emblem full screen"
          onPress={() => setZoomed(true)}
          style={({ pressed }) => [styles.frame, pressed && styles.pressed]}
        >
          <View style={styles.setWrap}>
            <EmblemSet
              artworkKey={series.artworkKey}
              length={series.length}
              framed={false}
              maxHeight={wp(400)}
            />
          </View>
          <View style={styles.zoomHint}>
            <Maximize2 size={16} color={CREAM} strokeWidth={1.8} />
          </View>
        </Pressable>

        <View style={styles.facts}>
          {facts.map(([label, value], i) => (
            <View key={label}>
              {i > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.factRow}>
                <Text style={styles.factLabel}>{label}</Text>
                {value}
              </View>
            </View>
          ))}
        </View>

        {!open ? (
          <Text style={[styles.body, styles.status]}>
            {listing.status === 'sold'
              ? `Sold${
                  listing.soldAt ? ` on ${formatDate(listing.soldAt)}` : ''
                }.${listing.mine ? ' It now belongs to the buyer.' : ''}`
              : listing.status === 'parked'
              ? `Parked: no Collector bought it during its auction. It stays ${
                  listing.mine ? 'yours' : 'with its owner'
                }, and members can make offers.`
              : 'No longer for sale.'}
          </Text>
        ) : listing.mine ? (
          <>
            <Text style={[styles.body, styles.status]}>
              {auctioning && isDutch
                ? `Papolona, as your agent, is offering your NFT to Collector members in a Dutch auction until ${
                    auction?.collectorsUntil
                      ? formatDate(auction.collectorsUntil)
                      : 'it ends'
                  }: its price drops every 10 minutes from ${money(
                    auction?.startPriceCents ?? 0,
                  )} to ${money(
                    auction?.floorPriceCents ?? 0,
                  )}, and the first Collector to buy pays the price of that moment. Unsold after 7 days, it is parked: it stays yours, and members can make offers. Papolona keeps half of the sale.`
                : auctioning
                ? `Papolona, as your agent, is offering your NFT to Collector members in an auction until ${
                    auction?.collectorsUntil
                      ? formatDate(auction.collectorsUntil)
                      : 'it closes'
                  }: the highest bid then wins. With no bids it opens to everyone at ${price}. Papolona keeps half of the sale.`
                : 'Your NFT is for sale to everyone. Papolona keeps half of the sale.'}
            </Text>
            {auction && auction.bidCount > 0 ? (
              <Text style={[styles.body, styles.status]}>
                Collectors have bid, so it stays in the auction until it closes.
              </Text>
            ) : (
              <AppButton
                title="Take off sale"
                onPress={withdraw}
                disabled={busy}
                loading={busy}
                variant="outline"
                style={styles.secondaryButton}
                textStyle={styles.secondaryText}
              />
            )}
          </>
        ) : auctioning && !isDutch ? (
          <>
            <Text style={[styles.body, styles.status]}>
              {auction?.highestBidMine
                ? 'You have the highest bid. If nobody outbids you before the auction closes, the NFT is yours at your bid.'
                : 'Collectors’ auction: Papolona offers this NFT to Collector members first. Each bid must beat the highest so far, and the highest bid when it closes wins.'}
            </Text>
            {auction?.canBid ? (
              <AppButton
                title={`Bid ${minBid} or more`}
                onPress={() => {
                  setMessage('');
                  setBidText(String(auction.minNextBidCents ?? ''));
                  setSheet('bid');
                }}
                variant="primary"
                style={styles.button}
                textStyle={styles.buttonText}
              />
            ) : null}
          </>
        ) : auction && !auction.canBuy ? (
          explorer && !listing.mine ? (
            <Text style={[styles.body, styles.status]}>
              Explorers can't buy other members' art. Upgrade to Creator or
              Collector to buy.
            </Text>
          ) : null
        ) : (
          <>
            {auctioning && isDutch ? (
              <Text style={[styles.body, styles.status]}>
                Dutch auction for Collectors: the price drops every 10 minutes,
                and the first Collector to buy gets it at the price of that
                moment.
              </Text>
            ) : null}
            <AppButton
              title={`Buy ${auctioning ? 'now ' : ''}for ${price}`}
              onPress={() => {
                setMessage('');
                setConfirming(true);
              }}
              variant="primary"
              style={styles.button}
              textStyle={styles.buttonText}
            />
          </>
        )}
        {/* A buyer can write to the NFT's owner: a message request they accept or decline. */}
        {open && !listing.mine ? (
          <AppButton
            title={`Message ${listing.seller.name}`}
            onPress={() => setMessaging(true)}
            variant="outline"
            style={styles.secondaryButton}
            textStyle={styles.secondaryText}
          />
        ) : null}
        {/* For sale, its readings are open to everyone: questions and interpretations included. */}
        {open ? (
          <AppButton
            title="Read its readings"
            onPress={() =>
              navigation.navigate(SCREENS.wallTile, { id: series.id })
            }
            variant="outline"
            style={styles.secondaryButton}
            textStyle={styles.secondaryText}
          />
        ) : null}
        {message && !confirming ? (
          <Text style={[styles.error, styles.status]}>{message}</Text>
        ) : null}

        <MessageRequestSheet
          member={
            messaging
              ? {
                  id: listing.seller.id,
                  name: listing.seller.name,
                  avatarUrl: null,
                }
              : null
          }
          initialText={`Hello ${listing.seller.name}, I'm interested in your ${
            rarity.label
          } NFT${
            series.reference ? ` ${series.reference}` : ''
          } on the marketplace.`}
          onClose={() => setMessaging(false)}
          onSent={thread => {
            setMessaging(false);
            navigation.navigate(SCREENS.conversation, {
              threadId: thread.id,
              name: thread.other.name,
            });
          }}
          onExisting={threadId => {
            setMessaging(false);
            navigation.navigate(SCREENS.conversation, {
              threadId,
              name: listing.seller.name,
            });
          }}
        />

        <AppBottomModal
          visible={sheet === 'bid'}
          onClose={() => setSheet(null)}
          background={SHEET_ARTWORK}
        >
          <Text accessibilityRole="header" style={styles.sheetTitle}>
            Bid on this {rarity.label}
          </Text>
          <Text style={styles.sheetText}>
            If yours is the highest bid when the auction closes
            {auction?.collectorsUntil
              ? ` on ${formatDate(auction.collectorsUntil)}`
              : ''}
            , the NFT is yours for your bid. It then moves to your Gallery,
            under My Papolona gallery. Your bid holds its pennies; if someone
            outbids you, they come back to you.
          </Text>
          <View style={styles.fee}>
            <Text style={styles.factLabel}>Your bid</Text>
            <View style={styles.bidField}>
              <TextInput
                value={bidText}
                onChangeText={setBidText}
                keyboardType="number-pad"
                accessibilityLabel="Your bid in pennies"
                style={styles.bidInput}
                selectionColor={GOLD}
              />
              <Text style={styles.priceValue}>pennies</Text>
            </View>
          </View>
          <Text style={styles.note}>At least {minBid}.</Text>
          <PennyBalance
            needed={parsePennies(bidText) ?? undefined}
            onBuy={() => setSheet(null)}
          />
          {message ? <Text style={styles.error}>{message}</Text> : null}
          <AppButton
            title="Place bid"
            onPress={bid}
            disabled={busy || parsePennies(bidText) === null}
            loading={busy}
            variant="primary"
            style={styles.button}
            textStyle={styles.buttonText}
          />
        </AppBottomModal>

        <AppBottomModal
          visible={sheet === 'buy'}
          onClose={() => setConfirming(false)}
          background={SHEET_ARTWORK}
        >
          <Text accessibilityRole="header" style={styles.sheetTitle}>
            Buy this {rarity.label}?
          </Text>
          <Text style={styles.sheetText}>
            It becomes yours and moves to your Gallery, under My Papolona
            gallery. You can sell it again later as an active member.
            {auctioning && isDutch
              ? ' You pay the price at the moment you buy: if it drops before then, you pay less.'
              : ''}
          </Text>
          <View style={styles.fee}>
            <Text style={styles.factLabel}>
              {auctioning && isDutch ? 'Price now' : 'Price'}
            </Text>
            <Text style={styles.priceValue}>{price}</Text>
          </View>
          <PennyBalance
            needed={listing.priceCents}
            onBuy={() => setConfirming(false)}
          />
          {message ? <Text style={styles.error}>{message}</Text> : null}
          <AppButton
            title={`Buy for ${price}`}
            onPress={buy}
            disabled={busy}
            loading={busy}
            variant="primary"
            style={styles.button}
            textStyle={styles.buttonText}
          />
        </AppBottomModal>

        {zoomed && (
          <EmblemSetViewer
            artworkKey={series.artworkKey}
            length={series.length}
            label={`${rarity.label} NFT`}
            onClose={() => setZoomed(false)}
          />
        )}
      </ScrollView>
    );
  };

  return (
    <TabBackground deep blurred={confirming}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScreenHeader
          title={
            query.data
              ? `${tierOf(query.data.series).label} ${
                  query.data.status === 'sold'
                    ? 'sold'
                    : query.data.status !== 'active'
                    ? '· off sale'
                    : inAuction(query.data)
                    ? 'at auction'
                    : 'for sale'
                }`
              : 'For sale'
          }
          onBack={() => navigation.goBack()}
        />
        {renderBody()}
      </SafeAreaView>
    </TabBackground>
  );
};

export default ListingDetail;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { marginTop: hp(40) },
  message: { marginTop: hp(24), paddingHorizontal: GUTTER },
  content: {
    paddingTop: hp(16),
    paddingHorizontal: GUTTER,
    paddingBottom: hp(40),
  },
  frame: {
    width: '100%',
    // At least this tall; a longer set (three to a row) makes it taller.
    minHeight: wp(320),
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(232, 213, 138, 0.3)',
    borderRadius: 20,
    backgroundColor: '#000',
  },
  pressed: { opacity: 0.9 },
  fill: { width: '100%', height: '100%' },
  // The set of emblems, centred in the frame.
  setWrap: { flex: 1, justifyContent: 'center', padding: 8 },
  zoomHint: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  facts: {
    marginTop: hp(16),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: HAIRLINE },
  factRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  factInline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  factLabel: { width: wp(108), color: MUTED, fontSize: font(14) },
  factValue: { flexShrink: 1, color: CREAM, fontSize: font(15) },
  reference: { color: GOLD, fontWeight: '600', letterSpacing: 1 },
  priceValue: { color: GOLD, fontSize: font(18), fontWeight: '600' },
  body: { color: MUTED, fontSize: font(14), lineHeight: font(21) },
  status: { marginTop: hp(16) },
  error: { marginTop: hp(10), color: '#F0A29A', fontSize: font(14) },
  button: { marginTop: hp(20), backgroundColor: '#D9C77E' },
  buttonText: { color: '#172016' },
  secondaryButton: { marginTop: hp(14) },
  secondaryText: { color: GOLD },
  sheetTitle: { color: CREAM, fontFamily: 'serif', fontSize: font(22) },
  sheetText: {
    marginTop: hp(8),
    color: MUTED,
    fontSize: font(14),
    lineHeight: font(20),
  },
  fee: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: hp(16),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
  },
  note: { marginTop: hp(12), color: MUTED, fontSize: font(12) },
  bidField: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bidInput: {
    minWidth: wp(110),
    paddingVertical: hp(6),
    paddingHorizontal: wp(10),
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.45)',
    color: GOLD,
    fontSize: font(18),
    fontWeight: '600',
    textAlign: 'right',
  },
});
