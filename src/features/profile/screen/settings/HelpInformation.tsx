import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ChevronDown, ChevronRight } from 'lucide-react-native';

import { font, hp, wp } from '@/utils/responsive';
import { SCREENS } from '@/constants/screens';
import { RootStackParamList } from '@/navigation/types';
import { useProbation } from '@/services/queries';
import ProfileSubScreen, {
  ComingSoon,
  GUTTER,
  RowDivider,
  SUB_COLORS,
  SUB_RIPPLE,
  SubSection,
  subText,
} from '../../component/ProfileSubScreen';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const HOW_IT_WORKS = [
  'Ask a question in the Journal, or ask for advice for the day.',
  'Draw your clue: six letters from quantum random numbers. There is no daily limit: interpret each clue, then ask your next question.',
  'Interpret it: split the letters into meaningful parts (words, abbreviations, names, words from any language), say what each means and combine them into one message for your question. Write it or speak it.',
  'The AI judge reads your interpretation once. It judges the craft of interpreting, not your beliefs.',
  'Rate how eerie and how satisfying the reading felt, and write notes and photos about your day at any time.',
  'Home shows your progress over days, months and years.',
];

/** The row that names a help topic: opens it in place, or leads to its own screen. */
const TopicRow = ({
  title,
  open,
  onPress,
}: {
  title: string;
  // Given for a topic that opens in place; left out for one that leads elsewhere.
  open?: boolean;
  onPress: () => void;
}) => {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={open === undefined ? undefined : { expanded: open }}
      onPress={onPress}
      android_ripple={SUB_RIPPLE}
      style={({ pressed }) => [styles.topicRow, pressed && styles.pressed]}
    >
      <Text style={[subText.rowTitle, styles.topicTitle]}>{title}</Text>
      <Chevron size={18} color="#6F8274" strokeWidth={1.6} />
    </Pressable>
  );
};

/** A help topic that opens in place. */
const Topic = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <TopicRow title={title} open={open} onPress={() => setOpen(o => !o)} />
      {open ? <View style={styles.topicBody}>{children}</View> : null}
    </View>
  );
};

/** Help: how Papolona works, probation, the Pyramid Art story, and what is still to come. */
const HelpInformation = () => {
  const navigation = useNavigation<Nav>();
  const probation = useProbation();
  const singles = probation.data?.singlesRequired ?? 10;
  const twins = probation.data?.twinsRequired ?? 10;

  return (
    <ProfileSubScreen title="Help & information">
      <SubSection bleed>
        <Topic title="How Papolona works">
          {HOW_IT_WORKS.map((step, index) => (
            <View key={step} style={styles.step}>
              <Text style={styles.stepNumber}>{index + 1}</Text>
              <Text style={[subText.body, styles.stepText]}>{step}</Text>
            </View>
          ))}
        </Topic>
        <RowDivider inset="gutter" />
        <Topic title="Apprenticeship & publishing">
          <Text style={subText.body}>
            Every new account starts as an apprentice: {singles} Singles, then{' '}
            {twins} Twins, within 28 days: not done by then, they start again
            from zero. After 60 days without a reading you are advised to start
            again. A Single is one reading, a Twin two in a row, every reading
            approved for poetic coherence; a failed reading starts its Single or
            Twin over. Then you answer the questionnaire and complete a Level 1
            series (three readings), and choose your membership, which graduates
            you: your certificate comes by email. A Creator starts provisional;
            converting a Level 1 series into an NFT makes them a full Creator.
          </Text>
          <Text style={subText.body}>
            Members may start a series of readings: Single (1) and Twin (2) for
            practice, or Level 1 (3), Level 2 (6), Level 3 (12) and Level 4
            (24). Every reading Papolona passes in a series earns a butterfly
            emblem; single and twin emblems are practice and cannot become NFTs.
            A completed Level 1 to 4 series, with all its emblems, can be
            converted into one NFT: Level 1 $90, Level 2 $180, Level 3 $540,
            Level 4 $2,160. Emblems from an unfinished series stay in your
            gallery but cannot be converted.
          </Text>
          <Text style={subText.body}>
            Active members have received the Sensitisation Package (the
            meditation stone, original Enigma Prism art by Mark Dolamore,
            initiation materials and a retreat stay at Château de Puycharnaud)
            and convert at least one emblem every 60 days. The retreat at
            Château de Puycharnaud is by application, from the Marketplace. Only
            active members can sell NFTs on the marketplace in Discover, where
            anyone can buy them; Papolona keeps half of each sale. Payments are
            demo payments for now.
          </Text>
          <Text style={subText.body}>
            Each completed emblem is private until you make it public with the
            switch on its page: it then joins To The Moon And Back, a public
            wall of members' emblems in Discover. It's free, and the meanings of
            its readings become visible to anyone who opens it. You can make it
            private again at any time. An NFT you put up for sale is always
            public, until you withdraw it from sale.
          </Text>
        </Topic>
        <RowDivider inset="gutter" />
        <Topic title="Memberships">
          <Text style={subText.body}>
            Explorer: free after graduation. Single, Twin and Level 1 readings,
            with at least one Level 1 completed every 30 days. Explorers keep
            their emblems but cannot convert, sell or buy other members' art.
            Investors can make offers on an Explorer's Level 1 series; the
            Explorer profits once they upgrade to Creator.
          </Text>
          <Text style={subText.body}>
            Creator: keeps at least 5,000 pennies. Readings at every level once
            full. Creators convert their completed series into certified NFTs
            and sell them through Papolona, converting at least one series every
            30 days.
          </Text>
          <Text style={subText.body}>
            Collector: keeps at least 100,000 pennies (7 days to fund it after
            choosing Collector) and buys a member's NFT every 30 days, or
            Papolona buys one for them. Practice readings are optional.
          </Text>
          <Text style={subText.body}>
            A Creator or Collector who does not meet these terms returns to
            Explorer. A former Creator is one again by starting a new Level 1 or
            higher series with the minimum in their wallet.
          </Text>
        </Topic>
        <RowDivider inset="gutter" />
        <Topic title="Our constitution">
          <Text style={subText.body}>
            Papolona exists to turn personal insight into collective value.
            These articles set out how members and Papolona share in what is
            made together.
          </Text>
          {[
            [
              '1. Co-origination',
              'Every Papolona-certified NFT has two originators: the member, whose readings and interpretations give it meaning, and the Papolona ecosystem, which provides the method, the quantum clue source, AI validation, certification, the marketplace and long-term stewardship. Neither exists in its marketable form without the other.',
            ],
            [
              '2. Papolona as agent',
              'Papolona acts as the member’s agent. Every sale of a certified NFT, whether at auction, at a fixed price or by an accepted offer, is completed through Papolona.',
            ],
            [
              '3. Equal shares',
              'The proceeds of every sale are shared equally: half to the member who sells, half to the ecosystem. The same applies to editions of a Creator’s own artwork sold through Papolona.',
            ],
            [
              '4. Fair prices',
              'Papolona recommends a minimum price for each level. The seller sets the final price, provided it is not lower than that minimum.',
            ],
            [
              '5. Collectors first',
              'A new NFT is first offered to Collector members in an auction lasting 30 days. If no Collector bids, it is then offered to everyone at its asking price.',
            ],
            [
              '6. Freedom to promote',
              'Members are free to promote their own work, inside Papolona and beyond it.',
            ],
            [
              '7. Stewardship',
              'Papolona’s half is reinvested in the ecosystem, as set out under “Where Papolona’s share goes”, and its use will be published and reviewed.',
            ],
          ].map(([title, text]) => (
            <View key={title} style={styles.article}>
              <Text style={[subText.rowTitle, styles.articleTitle]}>
                {title}
              </Text>
              <Text style={subText.body}>{text}</Text>
            </View>
          ))}
        </Topic>
        <RowDivider inset="gutter" />
        <Topic title="Where Papolona's share goes">
          <Text style={subText.body}>
            Papolona's half is not a commission. It is reinvested in the
            ecosystem that makes every NFT possible:
          </Text>
          {[
            'Operating, securing and developing the platform',
            'Supporting and guiding members',
            'Research into the Papolona method',
            'Funding member projects selected through collective guidance',
            'A reserve that keeps the ecosystem sustainable',
          ].map(item => (
            <View key={item} style={styles.step}>
              <Text style={styles.stepNumber}>•</Text>
              <Text style={[subText.body, styles.stepText]}>{item}</Text>
            </View>
          ))}
          <Text style={subText.body}>
            Papolona will publish how this share is allocated, who decides on
            its use and how those decisions are reviewed.
          </Text>
        </Topic>
        <RowDivider inset="gutter" />
        <TopicRow
          title="Pyramid Art story"
          onPress={() => navigation.navigate(SCREENS.pyramidArtStory)}
        />
      </SubSection>

      <SubSection title="Still to come">
        <ComingSoon
          title="General conditions"
          text="The terms of use and privacy policy will be published here once their final wording is ready."
        />
        <View style={styles.soonGap} />
        <ComingSoon
          title="Contact support"
          text="A way to reach the Papolona team will be added here once the support channel is set up."
        />
      </SubSection>
    </ProfileSubScreen>
  );
};

export default HelpInformation;

const styles = StyleSheet.create({
  article: { gap: hp(4) },
  articleTitle: { color: '#E8D58A' },
  topicRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(16),
    paddingHorizontal: GUTTER,
  },
  topicTitle: { flex: 1 },
  pressed: { backgroundColor: 'rgba(232, 213, 138, 0.07)' },
  topicBody: {
    gap: hp(12),
    paddingHorizontal: GUTTER,
    paddingTop: hp(4),
    paddingBottom: hp(20),
  },
  step: { flexDirection: 'row', gap: wp(8) },
  // The steps happen in this order, so each carries its number.
  stepNumber: {
    width: 20,
    color: SUB_COLORS.gold,
    fontSize: font(15),
    lineHeight: font(23),
    fontWeight: '600',
  },
  stepText: { flex: 1 },
  soonGap: { height: hp(20) },
});
