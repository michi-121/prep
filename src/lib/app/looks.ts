// What the library shows of each pack beyond its row: the top of its guide and
// how its exercises went. A pack is read again only when it changed.

import { useEffect, useRef, useState } from 'react';

import { coverageRows } from '@/lib/pack/coverage';
import { glance, type Glance } from '@/lib/pack/glance';
import type { Weak } from '@/lib/pack/next';
import { fileScore, type SavedExercise, type Tone } from '@/lib/pack/results';
import { coverageSchema, exercisesSchema } from '@/lib/pack/schema';
import { readOutput, type RawPack } from '@/lib/pack/validate';
import type { PackRow } from '@/lib/store/packs';
import { loadPractice } from '@/lib/store/practice';

import { usePackVersions } from './events';
import { readPackOutputs } from './native';

export type Look = {
  top: Glance | null;
  /** null without exercises. */
  score: { got: number; all: number } | null;
  /** How each objective went. */
  objectives: Tone[];
  /** The objectives still to practise. */
  weak: Weak[];
  /** Something in it was checked. */
  started: boolean;
};

export const isMade = (pack: PackRow) => pack.status === 'ready' || pack.status === 'review';

async function lookAt(packId: string, raw: RawPack): Promise<Look> {
  const exercises = readOutput(raw.exercises, exercisesSchema);
  const coverage = readOutput(raw.coverage, coverageSchema);
  // Without it, as if nothing was checked.
  const none = new Map<string, SavedExercise>();
  const saved = exercises ? await loadPractice(packId, exercises).catch(() => none) : none;
  const objectives = exercises && coverage ? coverageRows(coverage, new Set(), exercises, saved).objectives : [];
  return {
    top: raw.guide?.trim() ? glance(raw.guide) : null,
    score: exercises && fileScore(exercises, saved),
    objectives: objectives.map((o) => o.tone),
    weak: objectives.flatMap((o) => {
      const first = o.exercises.find((ex) => ex.tone !== 'right');
      return o.id && first && o.tone !== 'right' ? [{ id: o.id, text: o.text, tone: o.tone, exercise: first.id }] : [];
    }),
    started: objectives.some((o) => o.tone !== 'none'),
  };
}

/** As last shown, for the next time the library opens: it is there at once and then brought up to date. */
const last = new Map<string, Look>();

/** Many arrive together: one drawing for all that came within this, in ms. */
const TOGETHER = 30;

export function useLooks(packs: PackRow[] | null): ReadonlyMap<string, Look> {
  const versionOf = usePackVersions();
  const [looks, setLooks] = useState<ReadonlyMap<string, Look>>(() => new Map(last));
  /** The version of each pack that was asked for last. */
  const asked = useRef(new Map<string, string>());
  const timer = useRef(0);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearTimeout(timer.current);
      timer.current = 0;
      asked.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!packs) return;
    const show = () => {
      if (!mounted.current || timer.current) return;
      timer.current = window.setTimeout(() => {
        timer.current = 0;
        setLooks(new Map(last));
      }, TOGETHER);
    };
    for (const pack of packs) {
      const version = isMade(pack) ? versionOf(pack.id) : 'none';
      if (asked.current.get(pack.id) === version) continue;
      asked.current.set(pack.id, version);
      if (!isMade(pack)) {
        if (last.delete(pack.id)) show();
        continue;
      }
      const keep = (look: Look | null) => {
        // A later one is on its way.
        if (asked.current.get(pack.id) !== version) return;
        if (look) last.set(pack.id, look);
        else last.delete(pack.id);
        show();
      };
      readPackOutputs(pack.id)
        .then((raw) => lookAt(pack.id, raw))
        // Its title is on the sheet.
        .then(keep, () => keep(null));
    }
  }, [packs, versionOf]);

  return looks;
}
