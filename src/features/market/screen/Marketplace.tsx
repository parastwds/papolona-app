import React, { useCallback, useMemo } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ListRenderItemInfo,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';

import TabBackground from '@/components/TabBackground';
import { SCREENS } from '@/constants/screens';
import { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { useAdoptionList, useMarket, useMembership } from '@/services/queries';
import {
  formatPrice,
  type AdoptionItem,
  type Listing,
} from '@/services/session';
import ScreenHeader, { GOLD } from '@/features/artwork/component/ScreenHeader';
import { tierOf } from '@/features/series/artworks';
import EmblemTile, {
  EMBLEM_COLUMNS,
  EMBLEM_GAP,
  EMBLEM_GUTTER,
  useEmblemTileWidth,
} from '@/features/series/component/EmblemTile';
import { font, hp } from '@/utils/responsive';
import PackageOffers from '../component/PackageOffers';
import MerchSection from '../component/MerchSection';

type Props = NativeStackScreenProps<RootStackParamList, 'Marketplace'>;

const MUTED = '#B4B8AB';

export const listingPrice = (l: Pick<Listing, 'priceCents' | 'currency'>) =>
  formatPrice({ amountCents: l.priceCents, currency: l.currency });

const DAY = 24 * 60 * 60 * 1000;

/** True while the listing is in its Collectors' auction. */
export const inAuction = (l: Listing) => l.auction?.phase === 'collectors';

/** "12 days left", "1 day left", "Less than a day left": until the Collectors' auction closes. */
export const auctionTimeLeft = (l: Listing) => {
  const until = l.auction?.collectorsUntil;
  if (!until) return '';
  const days = Math.floor((new Date(until).getTime() - Date.now()) / DAY);
  if (days < 1) return 'Less than a day left';
  return `${days} ${days === 1 ? 'day' : 'days'} left`;
};

/** "89d left", "<1d left": for the narrow line under a tile. */
const auctionTimeLeftShort = (l: Listing) => {
  const until = l.auction?.collectorsUntil;
  if (!until) return '';
  const days = Math.floor((new Date(until).getTime() - Date.now()) / DAY);
  return days < 1 ? '<1d left' : `${days}d left`;
};

/**
 * Under a tile: the top bid (or starting bid) during the auction, as a bare number to fit three across,
 * else the price.
 */
export const listingNote = (l: Listing) => {
  if (!inAuction(l) || !l.auction) return listingPrice(l);
  // A Dutch auction: its price now, dropping.
  if (l.auction.kind === 'dutch')
    return `Now ${l.priceCents.toLocaleString('en')}`;
  return l.auction.highestBidCents != null
    ? `Top bid ${l.auction.highestBidCents.toLocaleString('en')}`
    : `Bid ${l.priceCents.toLocaleString('en')}`;
};

/**
 * The marketplace: every NFT members have put up for sale, newest first, three across (tap one to see it
 * and buy it), then the Sensitisation Package, the retreat (by application) and merchandise.
 */
const Marketplace = ({ navigation }: Props) => {
  const market = useMarket();
  const membership = useMembership();
  const size = useEmblemTileWidth();
  const listings = useMemo(
    () => market.data?.pages.flatMap(p => p.listings) ?? [],
    [market.data],
  );
  // Collectors see NFTs in their Collectors' auction too: those are bid on, in their own section above
  // the ones for sale at a price.
  const auctions = useMemo(() => listings.filter(inAuction), [listings]);
  const buyNow = useMemo(() => listings.filter(l => !inAuction(l)), [listings]);
  const auctionRows = Array.from(
    { length: Math.ceil(auctions.length / EMBLEM_COLUMNS) },
    (_, i) => auctions.slice(i * EMBLEM_COLUMNS, (i + 1) * EMBLEM_COLUMNS),
  );

  // Series open to adoption: shown to the Collectors who can adopt them.
  const adoption = useAdoptionList();
  const adoptable = adoption.data?.canAdopt ? adoption.data.items : [];
  // Three to a row, like the NFTs above.
  const adoptRows = Array.from(
    { length: Math.ceil(adoptable.length / EMBLEM_COLUMNS) },
    (_, i) => adoptable.slice(i * EMBLEM_COLUMNS, (i + 1) * EMBLEM_COLUMNS),
  );

  const renderAdoptable = (item: AdoptionItem) => (
    <EmblemTile
      key={item.series.id}
      artworkKey={item.series.artworkKey}
      rarity={item.series.rarity}
      length={item.series.length}
      width={size}
      owner={item.maker?.name}
      note={
        item.series.conversionPrice
          ? formatPrice(item.series.conversionPrice)
          : undefined
      }
      subnote="Open to adoption"
      accessibilityLabel={`${tierOf(item.series).label} series by ${
        item.maker?.name ?? 'a member'
      }, open to adoption for its conversion fee. Open.`}
      onPress={() =>
        navigation.navigate(SCREENS.adoption, { seriesId: item.series.id })
      }
    />
  );

  const renderListing = useCallback(
    (item: Listing) => (
      <EmblemTile
        key={item.id}
        artworkKey={item.series.artworkKey}
        rarity={item.series.rarity}
        length={item.series.length}
        width={size}
        owner={item.mine ? 'You' : item.seller.name}
        note={listingNote(item)}
        subnote={inAuction(item) ? auctionTimeLeftShort(item) : undefined}
        accessibilityLabel={`${tierOf(item.series).label} NFT by ${
          item.seller.name
        }, ${listingNote(item)}${
          inAuction(item)
            ? `, Collectors’ auction, ${auctionTimeLeft(item)}`
            : ''
        }. Open.`}
        onPress={() => navigation.navigate(SCREENS.listing, { id: item.id })}
      />
    ),
    [size, navigation],
  );
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Listing>) => renderListing(item),
    [renderListing],
  );

  // The packages stay on offer while the NFTs load or can't.
  const renderEmpty = () => {
    if (market.isPending) {
      return <ActivityIndicator color={GOLD} style={styles.empty} />;
    }
    if (market.isError) {
      return (
        <Text style={[styles.text, styles.empty]}>
          {getErrorMessage(market.error, 'Could not load the NFTs for sale.')}
        </Text>
      );
    }
    return <Text style={[styles.text, styles.empty]}>No NFTs for sale.</Text>;
  };

  const renderBody = () => {
    return (
      <FlatList
        data={buyNow}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        numColumns={EMBLEM_COLUMNS}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.content}
        onEndReached={() => {
          if (market.hasNextPage && !market.isFetchingNextPage)
            market.fetchNextPage();
        }}
        onEndReachedThreshold={0.6}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            {auctions.length > 0 ? (
              <View style={styles.auctionSection}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>
                  Auction
                </Text>
                <Text style={styles.text}>
                  {auctions.some(l => l.auction?.kind !== 'dutch')
                    ? 'Prices drop until a Collector buys; older listings take bids.'
                    : 'Prices drop until a Collector buys.'}
                </Text>
                {auctionRows.map((row, i) => (
                  <View key={i} style={[styles.row, styles.adoptRow]}>
                    {row.map(renderListing)}
                  </View>
                ))}
              </View>
            ) : null}
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              NFTs for sale
            </Text>
            {buyNow.length === 0 ? (
              auctions.length > 0 ? (
                <Text style={[styles.text, styles.empty]}>None right now.</Text>
              ) : (
                renderEmpty()
              )
            ) : null}
          </View>
        }
        // Under the NFTs: the more that load, the packages follow them.
        ListFooterComponent={
          <View>
            {market.isFetchingNextPage ? (
              <ActivityIndicator color={GOLD} style={styles.loading} />
            ) : null}
            {adoption.data?.canAdopt ? (
              <View>
                <Text
                  accessibilityRole="header"
                  style={[styles.sectionTitle, styles.packagesTitle]}
                >
                  Open to adoption
                </Text>
                {adoptable.length === 0 ? (
                  <Text style={[styles.text, styles.empty]}>
                    No series open to adoption.
                  </Text>
                ) : (
                  adoptRows.map((row, i) => (
                    <View key={i} style={[styles.row, styles.adoptRow]}>
                      {row.map(renderAdoptable)}
                    </View>
                  ))
                )}
              </View>
            ) : null}
            <Text
              accessibilityRole="header"
              style={[styles.sectionTitle, styles.packagesTitle]}
            >
              Initiation and retreat
            </Text>
            <View style={styles.packages}>
              {membership.data ? (
                <PackageOffers membership={membership.data} withRetreat />
              ) : membership.isError ? (
                <Text style={styles.text}>
                  {getErrorMessage(
                    membership.error,
                    'Could not load the packages.',
                  )}
                </Text>
              ) : (
                <ActivityIndicator color={GOLD} />
              )}
            </View>

            {/* Papolona merchandise: demo items, previews only. */}
            <Text
              accessibilityRole="header"
              style={[styles.sectionTitle, styles.packagesTitle]}
            >
              Merchandise
            </Text>
            <MerchSection />
          </View>
        }
      />
    );
  };

  return (
    <TabBackground deep>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScreenHeader title="Marketplace" onBack={() => navigation.goBack()} />
        {renderBody()}
      </SafeAreaView>
    </TabBackground>
  );
};

export default Marketplace;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingTop: hp(20),
    paddingHorizontal: EMBLEM_GUTTER,
    paddingBottom: hp(32),
    gap: hp(18),
  },
  row: { gap: EMBLEM_GAP },
  adoptRow: { flexDirection: 'row', marginTop: hp(14) },
  loading: { marginVertical: hp(12) },
  text: { color: MUTED, fontSize: font(14), lineHeight: font(21) },
  sectionTitle: {
    marginBottom: hp(6),
    color: '#F1EEE0',
    fontFamily: 'serif',
    fontSize: font(20),
  },
  packagesTitle: { marginTop: hp(18) },
  // The auction section sits apart from the NFTs for sale: a hairline under it.
  auctionSection: {
    marginBottom: hp(22),
    paddingBottom: hp(18),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(217, 199, 126, 0.35)',
  },
  packages: { marginTop: hp(14) },
  empty: { marginTop: hp(2) },
});
