import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Lock } from 'lucide-react-native';

import type { SeriesJudgement, WallReading } from '@/services/session';
import { CLUE_FONT } from '@/theme/fonts';
import { font, hp, wp } from '@/utils/responsive';
import { GOLD } from './ScreenHeader';

const CREAM = '#F1EEE0';
const MUTED = '#B4B8AB';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** "All 3 readings passed the judge, 1 of them on contest." */
export const judgementText = (j: SeriesJudgement) => {
  const all = `All ${j.passed} ${j.passed === 1 ? 'reading' : 'readings'} passed the judge`;
  return j.passedOnContest > 0
    ? `${all}, ${j.passedOnContest} of them on contest.`
    : `${all}.`;
};

type Props = {
  readings: WallReading[] | null;
  // The viewer may not read them: only the overall judgement shows.
  hidden: boolean;
  judgement?: SeriesJudgement;
  // Said under a hidden set: why it is private, and what can be done.
  hiddenNote?: string;
};

/**
 * A series' readings in full, one box each: the question asked, the clue, the
 * interpretation, how the judge read each part and the judge's feedback. When
 * they are private to the viewer, only the overall judgement.
 */
const SeriesReadings = ({ readings, hidden, judgement, hiddenNote }: Props) => {
  if (hidden || !readings) {
    return (
      <View style={styles.private}>
        <Lock size={20} color={GOLD} strokeWidth={1.6} />
        <Text style={styles.privateTitle}>The readings are private</Text>
        {judgement ? (
          <Text style={[styles.body, styles.centered]}>
            {judgementText(judgement)}
          </Text>
        ) : null}
        <Text style={[styles.body, styles.centered]}>
          {hiddenNote ??
            'Questions and interpretations are shown only when the reader allows it, or while the NFT is for sale.'}
        </Text>
      </View>
    );
  }
  if (readings.length === 0) {
    return (
      <Text style={[styles.body, styles.empty]}>
        No readings are recorded for this emblem.
      </Text>
    );
  }
  return (
    <>
      {judgement ? (
        <Text style={[styles.body, styles.empty]}>
          {judgementText(judgement)}
        </Text>
      ) : null}
      {readings.map((reading, index) => (
        <View key={reading.id} style={styles.reading}>
          <View style={styles.readingHead}>
            <Text style={styles.readingNumber}>
              {index + 1} of {readings.length}
            </Text>
            <Text style={styles.readingDate}>
              {formatDate(reading.generatedAt)}
            </Text>
          </View>
          {reading.question ? (
            <>
              <Text style={styles.label}>The question</Text>
              <Text style={styles.text}>{reading.question}</Text>
            </>
          ) : null}
          <Text style={styles.readingClue}>{reading.clue}</Text>
          {reading.interpretation ? (
            <>
              <Text style={styles.label}>Interpretation</Text>
              <Text style={styles.text}>{reading.interpretation}</Text>
            </>
          ) : null}
          {reading.parts.length > 0 ? (
            <>
              <Text style={styles.label}>The clue, part by part</Text>
              {reading.parts.map((part, i) => (
                <Text key={`${i}-${part.part}`} style={styles.text}>
                  <Text style={styles.part}>{part.part}</Text> {part.meaning}
                </Text>
              ))}
            </>
          ) : null}
          {reading.feedback ? (
            <>
              <Text style={styles.label}>The judge</Text>
              <Text style={styles.text}>{reading.feedback}</Text>
            </>
          ) : null}
        </View>
      ))}
    </>
  );
};

export default SeriesReadings;

const styles = StyleSheet.create({
  empty: { marginTop: hp(12) },
  centered: { textAlign: 'center' },
  private: {
    alignItems: 'center',
    gap: 6,
    marginTop: hp(14),
    paddingVertical: hp(20),
    paddingHorizontal: wp(16),
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(232, 213, 138, 0.3)',
    borderRadius: 16,
  },
  privateTitle: { color: CREAM, fontSize: font(15), fontWeight: '600' },
  // A quiet box per reading: a dark wash on the artwork and one thin edge.
  reading: {
    marginTop: hp(14),
    gap: 6,
    padding: wp(14),
    borderWidth: 1,
    borderColor: 'rgba(161, 190, 148, 0.22)',
    borderRadius: 14,
    backgroundColor: 'rgba(4, 10, 7, 0.55)',
  },
  readingHead: { flexDirection: 'row', justifyContent: 'space-between' },
  readingNumber: { color: MUTED, fontSize: font(12) },
  readingDate: { color: MUTED, fontSize: font(12) },
  readingClue: {
    color: CREAM,
    fontFamily: CLUE_FONT,
    fontSize: font(24),
    letterSpacing: 2,
  },
  label: {
    marginTop: 6,
    color: GOLD,
    fontSize: font(11),
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  part: { color: GOLD, fontWeight: '700' },
  text: { color: CREAM, fontSize: font(14), lineHeight: font(20) },
  body: { color: MUTED, fontSize: font(14), lineHeight: font(20) },
});
