// "Practise next": the objectives that need it most, over the packs that have
// been started. The nearest exam first, and within it what went wrong before
// what wasn't tried. A pack never opened to practise is not nagged about, even
// with its exam today: its tile shows the date.

import { examDay } from '@/lib/app/format';

import type { Tone } from './results';

/** An objective with exercises that are not all right yet. */
export type Weak = {
  id: string;
  text: string;
  tone: Exclude<Tone, 'right'>;
  /** The exercise to go to: its first that isn't all right. */
  exercise: string;
};

export type NextUp<P> = Weak & { pack: P };

/** Days that count like waiting so much longer for the exam. */
const LATER: Record<Weak['tone'], number> = { wrong: 0, partly: 3, none: 6 };
/** Where a pack without an exam comes in, in days. */
const NO_EXAM = 45;
/** One pack doesn't take the whole list. */
const PER_PACK = 2;

export function practiseNext<P extends { examDate: string | null }>(
  packs: { pack: P; weak: Weak[]; started: boolean }[],
  most = 4,
  today = new Date(),
): NextUp<P>[] {
  const all = packs.flatMap(({ pack, weak, started }) => {
    const day = examDay(pack.examDate, today);
    if (day?.past || !started) return [];
    return weak.map((w) => ({ ...w, pack, at: (day?.days ?? NO_EXAM) + LATER[w.tone] }));
  });
  const taken = new Map<P, number>();
  return all
    .sort((a, b) => a.at - b.at) // equal ones stay in the pack's order
    .filter(({ pack }) => {
      const n = taken.get(pack) ?? 0;
      taken.set(pack, n + 1);
      return n < PER_PACK;
    })
    .slice(0, most)
    .map(({ at: _, ...next }) => next);
}
