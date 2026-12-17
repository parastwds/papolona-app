import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';

import { SCREENS } from '@/constants/screens';
import { RootStackParamList } from '@/navigation/types';
import { getErrorMessage } from '@/services/api';
import { useMembership } from '@/services/queries';
import { queryKeys } from '@/services/queryKeys';
import { membershipPrice, type Membership } from '@/services/session';
import MembershipPicker from '@/features/membership/component/MembershipPicker';
import MembershipTerms from '@/features/membership/component/MembershipTerms';
import CreativeInvestor from '@/features/membership/component/CreativeInvestor';
import { font, hp, wp } from '@/utils/responsive';
import ProfileSubScreen, {
  SubSection,
  SUB_COLORS as COLORS,
  subText,
} from '../component/ProfileSubScreen';

/**
 * The member's membership: which one, its price, and switching to another (each switch to a paid one is
 * charged again). Apprentices see when it opens; members who never chose are asked to.
 */
const MembershipSection = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const membership = useMembership();
  const [changing, setChanging] = useState(false);

  if (membership.isPending) return <ActivityIndicator color={COLORS.gold} />;
  if (membership.isError) {
    return (
      <Text style={subText.error}>
        {getErrorMessage(membership.error, 'Could not load your membership.')}
      </Text>
    );
  }

  const data = membership.data;
  if (!data.isMember) {
    return (
      <View style={styles.box}>
        <Text style={subText.rowTitle}>No membership yet</Text>
        <Text style={subText.rowDescription}>
          {data.canJoin
            ? 'Your apprenticeship is complete: choose Explorer, Creator or Collector.'
            : 'You choose Explorer, Creator or Collector once your apprenticeship is complete.'}
        </Text>
        {data.canJoin ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate(SCREENS.membership)}
            hitSlop={8}
            style={styles.link}
          >
            <Text style={styles.linkText}>Choose your membership</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const current = data.membershipTypes?.find(t => t.id === data.membershipType);
  const saved = (updated: Membership) => {
    queryClient.setQueryData(queryKeys.membership, updated);
    queryClient.invalidateQueries({ queryKey: queryKeys.currentUser });
    setChanging(false);
  };

  if (current && !changing) {
    return (
      <View>
        {data.allocated ? (
          <Text style={[subText.rowDescription, styles.lead]}>
            {`You had not bought a member's NFT in the last 30 days, so Papolona bought one for you at its starting price, ${data.allocated.priceCents.toLocaleString(
              'en-US',
            )} pennies. It is in your Gallery.`}
          </Text>
        ) : null}
        {data.collectorUnfunded ? (
          <Text style={[subText.rowDescription, styles.lead]}>
            You did not reach the Collector minimum in time, so you are an
            Explorer again. Your pennies are still yours.
          </Text>
        ) : data.demotedFrom ? (
          <Text style={[subText.rowDescription, styles.lead]}>
            {`Your ${
              data.membershipTypes?.find(t => t.id === data.demotedFrom)
                ?.title ?? data.demotedFrom
            } membership has ended: its terms were not met in the last period.${
              data.forfeitedCents
                ? ` Your ${data.forfeitedCents.toLocaleString(
                    'en-US',
                  )} pennies went to Papolona as a donation.`
                : ''
            } You can choose it again at any time.`}
          </Text>
        ) : null}
        {/* A former full Creator: a new Level 1 or higher series brings it back. */}
        {data.creatorLapsed ? (
          <Text style={[subText.rowDescription, styles.lead]}>
            {`You were a full Creator. Start a new Level 1 or higher series with at least ${(
              data.creatorMinWalletCents ?? 0
            ).toLocaleString('en-US')} pennies in your wallet to be one again.`}
          </Text>
        ) : null}
        <View style={[styles.box, styles.row]}>
          <View style={styles.flex}>
            <Text style={subText.rowTitle}>{current.title}</Text>
            <Text style={subText.rowDescription}>
              {current.tagline} · {membershipPrice(current)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Change your membership from ${current.title}`}
            onPress={() => setChanging(true)}
            hitSlop={10}
          >
            <Text style={styles.linkText}>Change</Text>
          </Pressable>
        </View>
        {/* What a Creator or Collector must do each period, and their wallet. */}
        {data.standing?.required ? (
          <View style={styles.terms}>
            <MembershipTerms membership={data} onUpdated={saved} />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View>
      {!current ? (
        <Text style={[subText.rowDescription, styles.lead]}>
          Choose the membership that best represents your role in Papolona.
        </Text>
      ) : null}
      <MembershipPicker
        membership={data}
        mode="change"
        onDone={saved}
        onEditBilling={() => navigation.navigate(SCREENS.billingInfo)}
      />
      {current ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setChanging(false)}
          hitSlop={8}
          style={styles.keep}
        >
          <Text style={styles.linkText}>Keep {current.title}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

/** Creative Investor, for members: their status, or the ways to become one. */
const CreativeInvestorSection = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const membership = useMembership();
  const status = membership.data?.isMember
    ? membership.data.creativeInvestor
    : undefined;
  if (!status) return null;
  return (
    <SubSection title="Creative Investor" prominent>
      <CreativeInvestor
        status={status}
        onDonate={() => navigation.navigate(SCREENS.donate)}
      />
    </SubSection>
  );
};

/**
 * Membership, from the Profile tab: the member's membership, with switching and its terms, and Creative
 * Investor. Purchases have their own screen.
 */
const MyMembership = () => (
  <ProfileSubScreen title="Membership">
    <SubSection title="Membership status" prominent>
      <MembershipSection />
    </SubSection>
    <CreativeInvestorSection />
  </ProfileSubScreen>
);

export default MyMembership;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: {
    gap: 4,
    paddingVertical: hp(14),
    paddingHorizontal: wp(14),
    borderWidth: 1,
    borderColor: COLORS.outline,
    borderRadius: 14,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: wp(12) },
  link: { alignSelf: 'flex-start', marginTop: hp(6) },
  linkText: { color: COLORS.gold, fontSize: font(14), fontWeight: '600' },
  lead: { marginBottom: hp(12) },
  keep: { alignSelf: 'center', marginTop: hp(12) },
  terms: { marginTop: hp(16) },
});
