import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Maximize2 } from 'lucide-react-native';

import AppBottomModal from '@/components/AppBottomModal';
import AppButton from '@/components/AppButton';
import TabBackground from '@/components/TabBackground';
import { SCREENS } from '@/constants/screens';
import { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { useAdoption, useMembership } from '@/services/queries';
import { queryKeys } from '@/services/queryKeys';
import {
  adoptSeries,
  formatPrice,
  requestAdoptionReveal,
  type AdoptionDetail,
} from '@/services/session';
import ScreenHeader, { GOLD } from '@/features/artwork/component/ScreenHeader';
import SeriesReadings from '@/features/artwork/component/SeriesReadings';
import MessageRequestSheet from '@/features/messages/component/MessageRequestSheet';
import PennyBalance from '@/features/pennies/component/PennyBalance';
import { readingLevelOf, tierOf } from '@/features/series/artworks';
import EmblemSet, {
  EmblemSetViewer,
} from '@/features/series/component/EmblemSet';
import { font, hp, wp } from '@/utils/responsive';

type Props = NativeStackScreenProps<RootStackParamList, 'Adoption'>;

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

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/** "Level 1" for an emblem series. */
const levelOf = (d: AdoptionDetail) => {
  const level = readingLevelOf(d.series.rarity);
  return level ? `Level ${level.level}` : tierOf(d.series).label;
};

/** Where the viewer stands, in a sentence. */
function statusText(d: AdoptionDetail, canConvert: boolean) {
  const owner = d.owner.name;
  if (d.adopted)
    return 'You adopted this series: it is your NFT now, in your Gallery.';
  if (d.mine) {
    if (!d.protectedUntil) return 'This series is not open to adoption.';
    const keep = canConvert
      ? 'Convert it to keep it yours.'
      : 'As an Explorer you can’t convert it: upgrade to Creator or Collector to convert it and keep it yours.';
    return d.open
      ? `Open to adoption: Collectors see its emblems (not its readings) and can ask to adopt it. ${keep}`
      : `Protected until ${formatDate(
          d.protectedUntil,
        )}. After that, Collectors can see its emblems and adopt it for its conversion fee. ${keep}`;
  }
  const r = d.request;
  if (r?.status === 'cancelled' || r?.status === 'adopted') {
    return r.status === 'adopted'
      ? 'You adopted this series.'
      : 'This series has been adopted by another Collector.';
  }
  if (!d.open) {
    if (d.protectedUntil && new Date(d.protectedUntil) > new Date()) {
      return `Protected until ${formatDate(
        d.protectedUntil,
      )}. Collectors can adopt it after that, unless ${owner} converts it first.`;
    }
    if (d.series.convertedAt) return `An NFT owned by ${owner}.`;
    return d.series.status === 'active'
      ? `${owner} is still making this series.`
      : 'This series is not open to adoption.';
  }
  if (!r) {
    if (!d.isCollector) {
      return 'Only Collector members and Creative Investors can adopt a series. Its emblems are shown to everyone.';
    }
    return `Ask ${owner} to see its readings. They have ${d.noticeHours} hours to answer; then, whatever they decide, you can adopt it for its conversion fee, unless they convert it first.`;
  }
  switch (r.status) {
    case 'pending':
      return `You asked on ${formatWhen(
        r.createdAt,
      )}. ${owner} has until ${formatWhen(
        r.expiresAt,
      )} to answer. If they don’t, you can adopt it then.`;
    case 'approved':
      return `${owner} revealed the readings to you. Read them, then adopt the series if you wish.`;
    case 'denied':
      return `${owner} kept the readings private. You can still adopt it, from its emblems and overall judgement.`;
    default:
      return `${owner} didn’t answer within ${d.noticeHours} hours. You can adopt it, from its emblems and overall judgement.`;
  }
}

/**
 * A series open to adoption: its emblems, who made it, its overall judgement
 * and, when its owner allowed it, its readings. A Collector first asks to see
 * the readings (the owner has 24 hours to answer), then may adopt it for its
 * conversion fee: it becomes their NFT, and its maker earns a royalty when it
 * sells later. Its owner sees here how long it stays protected.
 */
const Adoption = ({ navigation, route }: Props) => {
  const { seriesId } = route.params;
  const queryClient = useQueryClient();
  const query = useAdoption(seriesId);
  const membership = useMembership();
  const [zoomed, setZoomed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.adoptionAll });
    queryClient.invalidateQueries({ queryKey: ['members'] });
  };

  const ask = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const updated = await requestAdoptionReveal(seriesId);
      queryClient.setQueryData(queryKeys.adoption(seriesId), updated);
      refresh();
    } catch (error) {
      setMessage(
        getErrorMessage(
          error,
          'Could not send your request. Please try again.',
        ),
      );
      query.refetch();
    } finally {
      setBusy(false);
    }
  };

  const adopt = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const { series } = await adoptSeries(seriesId);
      setConfirming(false);
      refresh();
      queryClient.invalidateQueries({ queryKey: queryKeys.seriesAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.penniesAll });
      queryClient.invalidateQueries({ queryKey: queryKeys.membership });
      // Straight to the NFT, now in the Collector's Gallery.
      navigation.replace(SCREENS.seriesDetail, { seriesId: series.id });
    } catch (error) {
      setMessage(
        getErrorMessage(error, 'Could not adopt it. Please try again.'),
      );
      query.refetch();
    } finally {
      setBusy(false);
    }
  };

  const renderBody = () => {
    if (query.isPending)
      return <ActivityIndicator color={GOLD} style={styles.center} />;
    if (query.isError) {
      return (
        <Text style={[styles.body, styles.message]}>
          {getErrorMessage(query.error, 'Could not open this series.')}
        </Text>
      );
    }
    const d = query.data;
    const { series } = d;
    const fee = d.conversionPrice ? formatPrice(d.conversionPrice) : '';
    const facts: [string, React.ReactNode, (() => void)?][] = [];
    if (series.reference) {
      facts.push([
        'Reference',
        <Text style={[styles.factValue, styles.reference]}>
          {series.reference}
        </Text>,
      ]);
    }
    if (d.maker) {
      const maker = d.maker;
      facts.push([
        'Made by',
        <Text style={styles.factValue}>
          {d.mine && !d.adopted ? 'You' : maker.name}
        </Text>,
        d.mine && !d.adopted
          ? undefined
          : () =>
              navigation.navigate(SCREENS.memberProfile, {
                userId: maker.id,
                name: maker.name,
              }),
      ]);
    }
    facts.push(['Level', <Text style={styles.factValue}>{levelOf(d)}</Text>]);
    facts.push([
      'Readings',
      <Text style={styles.factValue}>{series.length}</Text>,
    ]);
    if (series.completedAt) {
      facts.push([
        'Completed',
        <Text style={styles.factValue}>{formatDate(series.completedAt)}</Text>,
      ]);
    }
    if (d.protectedUntil) {
      facts.push([
        d.open ? 'Open since' : 'Protected until',
        <Text style={styles.factValue}>{formatDate(d.protectedUntil)}</Text>,
      ]);
    }
    if (fee && !d.adopted)
      facts.push([
        'Conversion fee',
        <Text style={styles.priceValue}>{fee}</Text>,
      ]);

    const hiddenNote = d.canRequest
      ? `Ask ${d.owner.name} to reveal them: they decide within ${d.noticeHours} hours.`
      : d.request?.status === 'pending'
      ? `Waiting for ${d.owner.name} to answer.`
      : `${d.owner.name} has not revealed them to you.`;

    return (
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel="Open the emblems full screen"
          onPress={() => setZoomed(true)}
          style={({ pressed }) => [
            styles.frame,
            d.adopted && styles.frameNft,
            pressed && styles.pressed,
          ]}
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
          {facts.map(([label, value, onPress], i) => (
            <View key={label}>
              {i > 0 ? <View style={styles.divider} /> : null}
              <Pressable
                accessibilityRole={onPress ? 'button' : undefined}
                disabled={!onPress}
                onPress={onPress}
                style={({ pressed }) => [
                  styles.factRow,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.factLabel}>{label}</Text>
                <View style={styles.factValueWrap}>{value}</View>
                {onPress ? (
                  <ChevronRight size={18} color="#6F8274" strokeWidth={1.6} />
                ) : null}
              </Pressable>
            </View>
          ))}
        </View>

        <Text style={[styles.body, styles.status]}>
          {statusText(d, membership.data?.canProfit !== false)}
        </Text>

        {d.canRequest ? (
          <AppButton
            title="Ask to see the readings"
            onPress={ask}
            disabled={busy}
            loading={busy}
            variant="primary"
            style={styles.button}
            textStyle={styles.buttonText}
          />
        ) : null}
        {d.canAdopt ? (
          <AppButton
            title={`Adopt for ${fee}`}
            onPress={() => {
              setMessage('');
              setConfirming(true);
            }}
            variant="primary"
            style={styles.button}
            textStyle={styles.buttonText}
          />
        ) : null}
        {d.mine ? (
          <AppButton
            title="Open in your Gallery"
            onPress={() =>
              navigation.navigate(SCREENS.seriesDetail, { seriesId: series.id })
            }
            variant="outline"
            style={styles.secondaryButton}
            textStyle={styles.secondaryText}
          />
        ) : null}
        {/* The notice is a time to talk: a Collector can write to the owner. */}
        {!d.mine && d.open && d.isCollector ? (
          <AppButton
            title={`Message ${d.owner.name}`}
            onPress={() => setMessaging(true)}
            variant="outline"
            style={styles.secondaryButton}
            textStyle={styles.secondaryText}
          />
        ) : null}
        {message && !confirming ? (
          <Text style={[styles.error, styles.status]}>{message}</Text>
        ) : null}

        <Text accessibilityRole="header" style={styles.subheading}>
          The readings
        </Text>
        <SeriesReadings
          readings={d.readings}
          hidden={!d.readings}
          judgement={d.judgement}
          hiddenNote={hiddenNote}
        />

        <MessageRequestSheet
          member={
            messaging
              ? { id: d.owner.id, name: d.owner.name, avatarUrl: null }
              : null
          }
          initialText={`Hello ${d.owner.name}, I'd like to adopt your ${levelOf(
            d,
          )} series${series.reference ? ` ${series.reference}` : ''}.`}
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
              name: d.owner.name,
            });
          }}
        />

        <AppBottomModal
          visible={confirming}
          onClose={() => setConfirming(false)}
          background={SHEET_ARTWORK}
        >
          <Text accessibilityRole="header" style={styles.sheetTitle}>
            Adopt this {levelOf(d)} series?
          </Text>
          <Text style={styles.sheetText}>
            You pay its conversion fee and it becomes your NFT, in your Gallery
            under My Papolona gallery.
            {d.maker ? ` ${d.maker.name}` : ' Its maker'} stays its maker and
            earns {d.royaltyPercent}% each time it sells.
          </Text>
          <View style={styles.fee}>
            <Text style={styles.factLabel}>Conversion fee</Text>
            <Text style={styles.priceValue}>{fee}</Text>
          </View>
          <PennyBalance
            needed={d.conversionPrice?.amountCents}
            onBuy={() => setConfirming(false)}
          />
          {message ? <Text style={styles.error}>{message}</Text> : null}
          <AppButton
            title={`Adopt for ${fee}`}
            onPress={adopt}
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
            label={`${levelOf(d)} series`}
            onClose={() => setZoomed(false)}
          />
        )}
      </ScrollView>
    );
  };

  const title = query.data
    ? query.data.adopted
      ? 'Adopted'
      : query.data.open
      ? 'Open to adoption'
      : query.data.protectedUntil &&
        new Date(query.data.protectedUntil) > new Date()
      ? 'Protected'
      : `${levelOf(query.data)} series`
    : 'Series';

  return (
    <TabBackground deep blurred={confirming}>
      <SafeAreaView style={styles.flex} edges={['bottom']}>
        <ScreenHeader title={title} onBack={() => navigation.goBack()} />
        {renderBody()}
      </SafeAreaView>
    </TabBackground>
  );
};

export default Adoption;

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
    minHeight: wp(320),
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(232, 213, 138, 0.3)',
    borderRadius: 20,
    backgroundColor: '#000',
  },
  frameNft: { borderWidth: 2, borderColor: '#D9C77E' },
  pressed: { opacity: 0.9 },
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
  factLabel: { width: wp(118), color: MUTED, fontSize: font(14) },
  factValueWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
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
  subheading: {
    marginTop: hp(28),
    marginBottom: 4,
    color: CREAM,
    fontFamily: 'serif',
    fontSize: font(20),
  },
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
});
