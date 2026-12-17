import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, ChevronRight } from 'lucide-react-native';

import { font, hp, wp } from '@/utils/responsive';
import { useProbation } from '@/services/queries';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SCREENS } from '@/constants/screens';
import type { RootStackParamList } from '@/navigation/types';
import { queryKeys } from '@/services/queryKeys';
import { restartProbation, type ProbationProgress } from '@/services/session';
import { probationNext, probationRule, probationShort } from '../probation';

interface MembershipProgressProps {
  // Where readings are made: the Journal tab.
  onPress: () => void;
  // Once probation is complete: the membership screen (join, free).
  onOpenMembership: () => void;
}

/** One labelled bar: "Singles  4 of 10". */
export const ApprenticeshipBar = ({
  label,
  now,
  max,
}: {
  label: string;
  now: number;
  max: number;
}) => (
  <View style={styles.bar}>
    <View style={styles.barHead}>
      <Text style={styles.barLabel}>{label}</Text>
      <Text style={styles.barValue}>
        {now} of {max}
      </Text>
    </View>
    <View
      style={styles.track}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max, now: Math.min(now, max) }}
    >
      <View
        style={[
          styles.fill,
          { width: `${max > 0 ? Math.min(1, now / max) * 100 : 100}%` },
        ]}
      />
    </View>
  </View>
);

/** The apprenticeship's two parts, in order: its Singles, then its Twins. */
export const ApprenticeshipBars = ({ data }: { data: ProbationProgress }) => (
  <View>
    <ApprenticeshipBar
      label="Singles"
      now={data.singlesDone}
      max={data.singlesRequired}
    />
    <ApprenticeshipBar
      label="Twins"
      now={data.twinsDone}
      max={data.twinsRequired}
    />
  </View>
);

const DAY = 24 * 60 * 60 * 1000;

/**
 * How far a new user is towards membership: 10 Singles, then 10 Twins (within
 * 28 days, or back to zero), then the questionnaire. Each step leads where it
 * is done; then to choosing a membership. After 60 days without a reading,
 * they are advised to start again (a button does it).
 * Members see the series card instead (see Home). Hidden while it can't load.
 */
const MembershipProgress = ({
  onPress,
  onOpenMembership,
}: MembershipProgressProps) => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { data } = useProbation();
  const queryClient = useQueryClient();
  const [restarting, setRestarting] = useState(false);
  if (!data || data.status === 'member') return null;

  const restart = async () => {
    setRestarting(true);
    try {
      queryClient.setQueryData(queryKeys.probation, await restartProbation());
    } catch {
      // Left as it was: the card still offers it.
    } finally {
      setRestarting(false);
    }
  };

  const { complete, stage } = data;
  const practice = stage === 'single' || stage === 'twin';
  const open = () => {
    if (complete) onOpenMembership();
    else if (stage === 'questionnaire')
      navigation.navigate(SCREENS.questionnaire, { afterPractice: true });
    else onPress();
  };
  const action =
    stage === 'questionnaire'
      ? 'Answer the questionnaire'
      : complete
      ? 'Choose your membership'
      : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        complete
          ? 'Apprenticeship complete. Choose your membership.'
          : `Apprenticeship: ${probationShort(data)}. ${probationNext(
              data,
            )} Open the journal.`
      }
      onPress={open}
      style={({ pressed }) => [styles.section, pressed && styles.pressed]}
    >
      <View style={styles.topRow}>
        {complete && <BadgeCheck size={20} color="#E8D58A" strokeWidth={1.6} />}
        <Text accessibilityRole="header" style={styles.title}>
          {complete ? 'Apprenticeship complete' : 'Apprenticeship'}
        </Text>
        <ChevronRight size={18} color="#6F8274" strokeWidth={1.6} />
      </View>

      {practice ? <ApprenticeshipBars data={data} /> : null}
      {practice ? <Deadline data={data} /> : null}

      <Text style={styles.text}>
        {complete
          ? 'Choose your membership to graduate: Explorer, Creator or Collector. Your certificate comes by email.'
          : data.singlesDone === 0 && !data.current
          ? `Draw a clue in the Journal. A Single is one reading passed for poetic coherence; a Twin is two in a row. You graduate after ${probationRule(
              data,
            )}.`
          : probationNext(data)}
      </Text>
      {data.restarted ? (
        <Text style={[styles.text, styles.warn]}>
          {`Your ${data.practiceDays} days ran out, so your apprenticeship started again from zero.`}
        </Text>
      ) : null}
      {data.restartAdvised ? (
        <View style={styles.advice}>
          <Text style={[styles.text, styles.warn]}>
            {`You have not made a reading in ${data.inactiveDays} days. We advise returning to the start of your apprenticeship.`}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={restarting}
            onPress={restart}
            style={({ pressed }) => [
              styles.actionButton,
              (pressed || restarting) && styles.pressed,
            ]}
          >
            <Text style={styles.actionText}>
              {restarting ? 'Starting again…' : 'Start again'}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {action ? (
        <View style={styles.actionButton}>
          <Text style={styles.actionText}>{action}</Text>
        </View>
      ) : null}
    </Pressable>
  );
};

/** "Finish by 14 January: 9 days left, or start again from zero." */
const Deadline = ({ data }: { data: ProbationProgress }) => {
  const ends = new Date(data.practiceEndsAt);
  const left = Math.max(0, Math.ceil((ends.getTime() - Date.now()) / DAY));
  const date = ends.toLocaleDateString([], { day: 'numeric', month: 'long' });
  return (
    <Text style={[styles.text, left <= 3 && styles.warn]}>
      {`Finish your Singles and Twins by ${date}: ${left} day${
        left === 1 ? '' : 's'
      } left, or they start again from zero.`}
    </Text>
  );
};

export default MembershipProgress;

const styles = StyleSheet.create({
  section: { marginTop: hp(36) },
  pressed: { opacity: 0.8 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(8),
  },
  title: {
    flex: 1,
    color: '#F1EEE0',
    fontFamily: 'serif',
    fontSize: font(20),
  },
  bar: { marginTop: hp(12) },
  barHead: { flexDirection: 'row', justifyContent: 'space-between' },
  barLabel: { color: '#B4B8AB', fontSize: font(13) },
  barValue: { color: '#E8D58A', fontSize: font(13) },
  track: {
    height: 6,
    marginTop: hp(6),
    borderRadius: 3,
    backgroundColor: 'rgba(217, 199, 126, 0.18)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#D9C77E',
  },
  actionButton: {
    alignSelf: 'flex-start',
    marginTop: hp(12),
    paddingVertical: hp(10),
    paddingHorizontal: wp(18),
    borderRadius: 22,
    backgroundColor: '#D9C77E',
  },
  actionText: { color: '#172016', fontSize: font(14), fontWeight: '700' },
  text: {
    marginTop: hp(10),
    color: '#B4B8AB',
    fontSize: font(14),
    lineHeight: font(21),
  },
  warn: { color: '#E2A09A' },
  advice: { marginTop: hp(2) },
});
