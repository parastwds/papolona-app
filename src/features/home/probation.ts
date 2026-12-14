import type { ProbationProgress } from '@/services/session';

// The apprenticeship in words, the same on every screen: `singlesRequired`
// Singles, then `twinsRequired` Twins, every reading passed by the judge.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "4 of 10 Singles · 0 of 10 Twins" */
export const probationShort = (p: ProbationProgress) =>
  `${p.singlesDone} of ${p.singlesRequired} Singles · ${p.twinsDone} of ${p.twinsRequired} Twins`;

/** "Singles 4/10 · Twins 0/10": for one short line, such as under the name on Profile. */
export const probationCompact = (p: ProbationProgress) =>
  `Singles ${p.singlesDone}/${p.singlesRequired} · Twins ${p.twinsDone}/${p.twinsRequired}`;

/** "10 Singles, then 10 Twins, every reading passed" */
export const probationRule = (p: ProbationProgress) =>
  `${p.singlesRequired} Singles, then ${p.twinsRequired} Twins, every reading passed`;

/** What is left before the apprentice can graduate, in a sentence. */
export function probationNext(p: ProbationProgress) {
  if (p.complete) return 'Your apprenticeship is complete.';
  if (p.stage === 'single') {
    const left = p.singlesRequired - p.singlesDone;
    return `${plural(left, 'more Single')} to complete, then ${plural(
      p.twinsRequired,
      'Twin',
    )}.`;
  }
  const left = p.twinsRequired - p.twinsDone;
  // Halfway through a Twin: its second reading is next.
  if (p.current?.length === 2 && p.current.readingsDone === 1) {
    return `Your Twin’s second reading is next. ${plural(
      left,
      'more Twin',
    )} to complete.`;
  }
  return `${plural(left, 'more Twin')} to complete: two readings in a row, both passed.`;
}
