import type { ProbationProgress } from '@/services/session';

// The apprenticeship in words, the same on every screen: `singlesRequired`
// Singles, then `twinsRequired` Twins (ideally within 28 days), the
// questionnaire, then a Level 1 series.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "4 of 10 Singles · 0 of 10 Twins", or the step after them. */
export const probationShort = (p: ProbationProgress) =>
  p.stage === 'single' || p.stage === 'twin'
    ? `${p.singlesDone} of ${p.singlesRequired} Singles · ${p.twinsDone} of ${p.twinsRequired} Twins`
    : STEP[p.stage];

/** "Singles 4/10 · Twins 0/10", or the step after them: for one short line. */
export const probationCompact = (p: ProbationProgress) => {
  if (p.stage === 'single' || p.stage === 'twin') {
    return `Singles ${p.singlesDone}/${p.singlesRequired} · Twins ${
      p.twinsDone
    }/${p.twinsRequired}${p.practiceLate ? ' · past 28 days' : ''}`;
  }
  if (p.stage === 'level1' && p.current?.length === 3) {
    return `Level 1 · ${p.current.readingsDone} of 3 passed`;
  }
  return STEP[p.stage];
};

const STEP: Record<ProbationProgress['stage'], string> = {
  single: '',
  twin: '',
  questionnaire: 'Next: the questionnaire',
  level1: 'Next: your Level 1 series',
  complete: 'Apprenticeship complete',
};

/** "10 Singles, then 10 Twins (within 28 days), the questionnaire, then a Level 1 series" */
export const probationRule = (p: ProbationProgress) =>
  `${p.singlesRequired} Singles, then ${p.twinsRequired} Twins (within ${p.practiceDays} days), the questionnaire, then a Level 1 series`;

/** What is left before the apprentice can choose a membership, in a sentence. */
export function probationNext(p: ProbationProgress) {
  switch (p.stage) {
    case 'complete':
      return 'Your apprenticeship is complete.';
    case 'questionnaire':
      return 'Your Singles and Twins are done. Answer the questionnaire to continue.';
    case 'level1': {
      const done = p.current?.length === 3 ? p.current.readingsDone : 0;
      return done
        ? `Your Level 1 series: ${done} of 3 readings passed. Complete it to graduate.`
        : 'Last step: a Level 1 series, three readings in a row, all passed.';
    }
    case 'single': {
      const left = p.singlesRequired - p.singlesDone;
      return `${plural(left, 'more Single')} to complete, then ${plural(
        p.twinsRequired,
        'Twin',
      )}.`;
    }
    default: {
      const left = p.twinsRequired - p.twinsDone;
      if (p.current?.length === 2 && p.current.readingsDone === 1) {
        return `Your Twin’s second reading is next. ${plural(
          left,
          'more Twin',
        )} to complete.`;
      }
      return `${plural(
        left,
        'more Twin',
      )} to complete: two readings in a row, both passed.`;
    }
  }
}
