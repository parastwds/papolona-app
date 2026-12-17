import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Crown, Gem, Handshake, HeartHandshake } from 'lucide-react-native';

import AppBottomModal from '@/components/AppBottomModal';
import { font, hp, wp } from '@/utils/responsive';
import { getErrorMessage } from '@/services/api';
import {
  contactCreativeInvestor,
  formatPrice,
  type CreativeInvestorStatus,
} from '@/services/session';

const SHEET_ARTWORK = require('@assets/onboarding_bg.png');

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

// What a Creative Investor may do, a line each.
const RIGHTS = [
  'Readings at every level, every series length',
  'Convert and sell NFTs, no provisional stage',
  'Offer your own art as editions',
  'Bid in the Collectors’ auctions',
  'No monthly fee and no terms to meet',
  'Priority for collaborating with Papolona',
];

type Props = {
  status: CreativeInvestorStatus;
  onDonate: () => void;
};

/**
 * Creative Investor on the Membership screen. For a Creative Investor: until when, what is open to them
 * and a priority collaboration proposal. For other members: the ways to become one (gifts within 12
 * months, with progress, or Mark Dolamore original art) and a message to the team.
 */
const CreativeInvestor = ({ status, onDonate }: Props) => {
  const [writing, setWriting] = useState(false);
  const [organisation, setOrganisation] = useState('');
  const [role, setRole] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const money = (amountCents: number) =>
    formatPrice({ amountCents, currency: status.currency });
  const threshold = money(status.thresholdCents);
  // The same amount either way: a gift, or Mark Dolamore original art.
  const artThreshold = money(status.artThresholdCents ?? status.thresholdCents);
  // Kept in pennies at all times (not the gift's currency).
  const minimum = status.minWalletCents
    ? `${status.minWalletCents.toLocaleString('en-US')} pennies`
    : null;
  const progress = Math.min(1, status.donatedCents / status.thresholdCents);
  const valid = organisation.trim().length >= 2 && message.trim().length >= 20;

  const open = () => {
    setSent(false);
    setError('');
    setWriting(true);
  };

  const send = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await contactCreativeInvestor({
        organisation: organisation.trim(),
        role: role.trim(),
        message: message.trim(),
      });
      setSent(true);
      setMessage('');
    } catch (err) {
      setError(getErrorMessage(err, 'Your message did not go through.'));
    } finally {
      setBusy(false);
    }
  };

  const sheet = (
    <AppBottomModal
      visible={writing}
      onClose={() => setWriting(false)}
      background={SHEET_ARTWORK}
    >
      <Text accessibilityRole="header" style={styles.sheetTitle}>
        {status.active ? 'Propose a collaboration' : 'Write to Papolona'}
      </Text>
      {sent ? (
        <>
          <Text style={styles.sheetText}>
            Thank you. The Papolona team will reply by email
            {status.active ? ', with priority' : ''}.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setWriting(false)}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>Done</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.sheetText}>
            {status.active
              ? 'Running the Papolona experiment in your company or institution, a project, a partnership: tell us what you have in mind. Creative Investors are answered first.'
              : `Interested in an Enigma Prism original or other Mark Dolamore art worth ${threshold} or more, or in what Creative Investors do? Tell us a little about you.`}
          </Text>
          <TextInput
            accessibilityLabel="Company or institution"
            value={organisation}
            onChangeText={setOrganisation}
            placeholder="Company or institution"
            placeholderTextColor={COLORS.faint}
            maxLength={160}
            style={styles.input}
          />
          <TextInput
            accessibilityLabel="Your role"
            value={role}
            onChangeText={setRole}
            placeholder="Your role (e.g. CEO, founder, chair)"
            placeholderTextColor={COLORS.faint}
            maxLength={120}
            style={styles.input}
          />
          <TextInput
            accessibilityLabel="Your message"
            value={message}
            onChangeText={setMessage}
            placeholder="Your message (at least 20 characters)"
            placeholderTextColor={COLORS.faint}
            maxLength={3000}
            multiline
            textAlignVertical="top"
            style={[styles.input, styles.message]}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !valid || busy, busy }}
            disabled={!valid || busy}
            onPress={send}
            style={({ pressed }) => [
              styles.button,
              !valid && !busy && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {busy ? (
              <ActivityIndicator color={COLORS.onGold} />
            ) : (
              <Text style={styles.buttonText}>Send</Text>
            )}
          </Pressable>
        </>
      )}
    </AppBottomModal>
  );

  if (status.active) {
    return (
      <>
        <View style={[styles.card, styles.cardActive]}>
          <View style={styles.cardHead}>
            <View style={styles.icon}>
              <Crown size={20} color={COLORS.onGold} strokeWidth={1.8} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Creative Investor</Text>
              {status.until ? (
                <Text style={styles.cardText}>
                  Until {formatDate(status.until)}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.rights}>
            {RIGHTS.map(text => (
              <Text key={text} style={styles.right}>
                · {text}
              </Text>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={open}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <View style={styles.buttonRow}>
              <Handshake size={17} color={COLORS.onGold} strokeWidth={1.9} />
              <Text style={styles.buttonText}>Propose a collaboration</Text>
            </View>
          </Pressable>
          <Text style={styles.note}>
            Renew it before it ends by giving {threshold} again or buying Mark
            Dolamore original art worth {artThreshold}.
            {minimum ? ` Keep at least ${minimum} in your wallet.` : ''}
          </Text>
        </View>
        {sheet}
      </>
    );
  }

  return (
    <>
      <View style={styles.card}>
        <Text style={styles.intro}>
          The motivated upgrade: for {status.months} months everything in
          Papolona is open to you, with no fee, and you have priority for
          collaborating with Papolona, for example running the Papolona
          experiment among your company’s executives or your institution’s
          researchers. One person per company or institution.
          {minimum ? ` You keep a minimum balance of ${minimum}.` : ''}
        </Text>
        <Text style={styles.either}>Either one of these is enough:</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Donate ${threshold} to Papolona within 12 months. ${money(
            status.donatedCents,
          )} donated so far.`}
          onPress={onDonate}
          style={({ pressed }) => [styles.way, pressed && styles.pressed]}
        >
          <HeartHandshake size={18} color={COLORS.gold} strokeWidth={1.7} />
          <View style={styles.flex}>
            <Text style={styles.wayTitle}>Donate {threshold} to Papolona</Text>
            <Text style={styles.wayText}>
              Within 12 months, in one gift or several.
              {status.donatedCents > 0
                ? ` ${money(status.donatedCents)} donated so far.`
                : ''}
            </Text>
            {status.donatedCents > 0 ? (
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${progress * 100}%` }]} />
              </View>
            ) : null}
          </View>
          <Text style={styles.link}>Donate</Text>
        </Pressable>

        <View style={styles.or} accessibilityLabel="or">
          <View style={styles.orLine} />
          <Text style={styles.orText}>OR</Text>
          <View style={styles.orLine} />
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={open}
          style={({ pressed }) => [
            styles.way,
            styles.wayAfterOr,
            pressed && styles.pressed,
          ]}
        >
          <Gem size={18} color={COLORS.gold} strokeWidth={1.7} />
          <View style={styles.flex}>
            <Text style={styles.wayTitle}>Buy Mark Dolamore original art</Text>
            <Text style={styles.wayText}>
              An Enigma Prism original, or art worth {artThreshold} or more.
            </Text>
          </View>
          <Text style={styles.link}>Ask</Text>
        </Pressable>
      </View>
      {sheet}
    </>
  );
};

export default CreativeInvestor;

const COLORS = {
  gold: '#E8D58A',
  goldSolid: '#D9C77E',
  onGold: '#172016',
  cream: '#F1EEE0',
  muted: 'rgba(220, 224, 214, 0.72)',
  faint: 'rgba(220, 224, 214, 0.5)',
  hairline: 'rgba(161, 190, 148, 0.2)',
  red: '#E2A09A',
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },
  card: {
    gap: hp(12),
    paddingVertical: hp(14),
    paddingHorizontal: wp(14),
    borderWidth: 1,
    borderColor: COLORS.hairline,
    borderRadius: 16,
    backgroundColor: 'rgba(8, 14, 10, 0.6)',
  },
  cardActive: { borderColor: COLORS.gold },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: wp(12) },
  icon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: COLORS.goldSolid,
  },
  cardTitle: {
    color: COLORS.gold,
    fontFamily: 'serif',
    fontSize: font(19),
  },
  cardText: { marginTop: 2, color: COLORS.muted, fontSize: font(13) },
  rights: { gap: hp(4) },
  right: { color: COLORS.cream, fontSize: font(14), lineHeight: font(20) },
  intro: { color: COLORS.muted, fontSize: font(14), lineHeight: font(21) },
  way: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(12),
    paddingTop: hp(12),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.hairline,
  },
  wayAfterOr: { paddingTop: 0, borderTopWidth: 0 },
  either: { color: COLORS.cream, fontSize: font(14), fontWeight: '600' },
  or: { flexDirection: 'row', alignItems: 'center', gap: wp(10) },
  orLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.hairline,
  },
  orText: {
    color: COLORS.gold,
    fontSize: font(12),
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  wayTitle: { color: COLORS.cream, fontSize: font(15), fontWeight: '600' },
  wayText: {
    marginTop: 2,
    color: COLORS.muted,
    fontSize: font(13),
    lineHeight: font(18),
  },
  track: {
    height: 4,
    marginTop: hp(8),
    borderRadius: 2,
    backgroundColor: 'rgba(217, 199, 126, 0.18)',
    overflow: 'hidden',
  },
  fill: { height: 4, borderRadius: 2, backgroundColor: COLORS.goldSolid },
  link: { color: COLORS.gold, fontSize: font(14), fontWeight: '600' },
  note: { color: COLORS.faint, fontSize: font(12), lineHeight: font(17) },
  button: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: hp(4),
    borderRadius: 23,
    backgroundColor: COLORS.goldSolid,
  },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: wp(8) },
  buttonText: { color: COLORS.onGold, fontSize: font(15), fontWeight: '700' },
  disabled: { opacity: 0.45 },
  sheetTitle: { color: COLORS.cream, fontFamily: 'serif', fontSize: font(22) },
  sheetText: {
    marginTop: hp(6),
    marginBottom: hp(14),
    color: COLORS.muted,
    fontSize: font(13),
    lineHeight: font(19),
  },
  input: {
    marginBottom: hp(10),
    paddingVertical: hp(11),
    paddingHorizontal: wp(14),
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.4)',
    borderRadius: 14,
    color: COLORS.cream,
    fontSize: font(15),
    backgroundColor: 'rgba(8, 14, 10, 0.7)',
  },
  message: { minHeight: hp(110) },
  error: { marginBottom: hp(8), color: COLORS.red, fontSize: font(13) },
});
