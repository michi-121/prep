// A pack's exercises: the engine (src/engine) in the app, with what the
// student does saved, filters and exam mode.

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { ask } from '@/components/Dialogs';
import { Confetti } from '@/components/motion/Confetti';
import { Presence } from '@/components/motion/Presence';
import { Elapsed } from '@/components/RunBand';
import { Engine, FILTERS, type Filter } from '@/engine/engine';
import { announceDataChange, useDataVersion } from '@/lib/app/events';
import { motionLevel } from '@/lib/app/theme';
import type { Answers } from '@/lib/pack/grade';
import type { SavedExercise } from '@/lib/pack/results';
import type { Exercise, ExercisesFile } from '@/lib/pack/schema';
import { asApiError } from '@/lib/store/errors';
import { loadPractice, resetExercises, saveAnswers, saveCheck } from '@/lib/store/practice';

/** How long after the last key typed answers are saved. */
const SAVE_AFTER = 400;

const NOTHING: Record<Filter, string> = {
  all: 'There are no exercises.',
  unchecked: 'You have checked every exercise.',
  mistakes: 'No mistakes in what you have checked.',
};

/** What was saved for a pack's exercises, read before they are shown. */
export type Opened = { packId: string; file: ExercisesFile; saved: ReadonlyMap<string, SavedExercise> };

type Props = {
  packId: string;
  file: ExercisesFile;
  /** Read just now, so the exercises are there at once. Null reads it here. */
  opened: Opened | null;
  /** The pack's, with "auto" settled. */
  language: string;
  shuffle: boolean;
  /** When exam mode was turned on, in milliseconds; null while it is off. */
  examSince: number | null;
  onExam: (on: boolean) => void;
  /** An exercise to go to; `onWent` once it is there. */
  to: string | null;
  onWent: () => void;
  /** The exercise being worked on or read, by its id. */
  onView: (id: string) => void;
  /** Ask Claude about an exercise. */
  onAsk: (ex: Exercise) => void;
  /** Results were saved or reset. */
  onSaved: () => void;
};

/** How far down the window an exercise has to start to be the one being read. */
const READING_SHARE = 0.4;

export function Exercises({
  packId,
  file,
  opened,
  language,
  shuffle,
  examSince,
  onExam,
  to,
  onWent,
  onView,
  onAsk,
  onSaved,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [visible, setVisible] = useState(1);
  const [perfect, setPerfect] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const version = useDataVersion();
  const exam = examSince !== null;
  // A new engine starts with it; after that, setExam below.
  const examNow = useRef(exam);
  examNow.current = exam;
  const now = useRef({ onAsk, onSaved });
  now.current = { onAsk, onSaved };
  /** Saves what was typed and not saved yet. */
  const flush = useRef<() => void>(() => {});
  /** `opened`, until anything is saved after it was read. */
  const first = useRef(opened);

  // Before the screen is drawn: with `opened`, it is never drawn without them.
  useLayoutEffect(() => {
    let current = true;
    let mounted: Engine | null = null;
    const waiting = new Map<string, { ex: Exercise; answers: Answers; timer: number }>();

    const failed = (err: unknown) => {
      if (current) setError(asApiError(err, 'Your answers could not be saved.').message);
    };
    const drop = (id: string) => {
      window.clearTimeout(waiting.get(id)?.timer);
      waiting.delete(id);
    };
    const save = (id: string) => {
      const typed = waiting.get(id);
      drop(id);
      if (typed) saveAnswers(packId, typed.ex, typed.answers).catch(failed);
    };
    flush.current = () => [...waiting.keys()].forEach(save);
    /** The event reaches only the other window. */
    const saved = () => {
      announceDataChange(packId);
      now.current.onSaved();
    };

    const build = (found: Opened['saved']) => {
      if (!current || !root.current) return;
      mounted = new Engine(root.current, file, {
        language,
        seed: shuffle ? packId : null,
        examMode: examNow.current,
        saved: found,
        motion: motionLevel,
        inSteps: true,
        onAnswers: (ex, answers) => {
          first.current = null;
          drop(ex.id);
          waiting.set(ex.id, { ex, answers, timer: window.setTimeout(() => save(ex.id), SAVE_AFTER) });
        },
        onCheck: (ex, results, answers) => {
          first.current = null;
          // It has the answers too. All of them, or emptied ones would stay.
          drop(ex.id);
          saveAnswers(packId, ex, answers).catch(failed);
          saveCheck(packId, ex, results, answers).then(saved).catch(failed);
        },
        onReset: (ids) => {
          first.current = null;
          ids.forEach(drop);
          resetExercises(packId, ids).then(saved).catch(failed);
        },
        onAsk: (ex) => {
          // So Claude gets the answers as they are.
          flush.current();
          now.current.onAsk(ex);
        },
        onPerfectSection: () => setPerfect((n) => n + 1),
      });
      setFilter('all');
      setVisible(mounted.setFilter('all'));
      setEngine(mounted);
    };
    const { current: read } = first;
    if (read?.packId === packId && read.file === file) build(read.saved);
    else {
      loadPractice(packId, file)
        .then(build)
        .catch((err) => current && setError(asApiError(err, 'Your answers could not be read.').message));
    }

    return () => {
      flush.current();
      current = false;
      mounted?.destroy();
      setEngine(null);
    };
  }, [packId, file, language, shuffle]);

  useEffect(() => engine?.setExam(exam), [engine, exam]);

  // The exercise last clicked or typed in, while any of it can be seen; else
  // the one being scrolled through.
  useEffect(() => {
    const list = root.current;
    if (!engine || !list) return;
    let used: HTMLElement | null = null;
    const look = () => {
      const box = used?.getBoundingClientRect();
      let at = box && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight ? used : null;
      if (!at) {
        const cards = [...list.querySelectorAll<HTMLElement>('[data-ex]')].filter((c) => !c.hidden);
        const line = window.innerHeight * READING_SHARE;
        at = cards.findLast((c) => c.getBoundingClientRect().top < line) ?? cards[0] ?? null;
      }
      onView(at?.dataset.ex ?? '');
    };
    const use = (e: Event) => {
      used = (e.target as Element).closest<HTMLElement>('[data-ex]') ?? used;
      look();
    };
    look();
    list.addEventListener('focusin', use);
    list.addEventListener('pointerdown', use);
    window.addEventListener('scroll', look, { passive: true });
    return () => {
      list.removeEventListener('focusin', use);
      list.removeEventListener('pointerdown', use);
      window.removeEventListener('scroll', look);
    };
  }, [engine, filter, onView]);

  // The overlay checks exercises too.
  useEffect(() => {
    if (!engine || version === 0) return;
    let current = true;
    first.current = null;
    flush.current();
    loadPractice(packId, file)
      .then((saved) => current && engine.load(saved))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [engine, packId, file, version]);

  const show = (next: Filter) => {
    setFilter(next);
    if (!engine) return;
    setVisible(engine.setFilter(next));
    // Other exercises, at once: they come up together.
    if (next === filter || motionLevel() === 'off') return;
    root.current?.animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], {
      duration: 260,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    });
  };

  useEffect(() => {
    if (!engine || !to) return;
    setFilter('all');
    setVisible(engine.setFilter('all'));
    engine.reveal(to);
    onWent();
  }, [engine, to, onWent]);

  async function resetAll() {
    const ok = await ask.confirm('Reset all exercises of this pack? Your answers are cleared and the score starts at 0.', {
      danger: true,
      ok: 'reset all',
      safe: true,
    });
    if (!ok || !engine) return;
    engine.resetAll();
    show('all');
  }

  return (
    <div className="xt">
      <div className="xt-tools">
        <div className="pp-tabs" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              className={`pp-tab${f === filter ? ' is-active' : ''}`}
              aria-pressed={f === filter}
              disabled={!engine}
              onClick={() => show(f)}
            >
              {f}
            </button>
          ))}
        </div>
        <span className="pp-bar__spacer" />
        {examSince !== null && (
          <span className="fx-appear">
            <Elapsed since={examSince} />
          </span>
        )}
        <label className="np-check" title="Hides the solutions until you check, and shows the time">
          <input type="checkbox" checked={exam} onChange={(e) => onExam(e.target.checked)} />
          Exam mode
        </label>
        <button type="button" className="rt-linkbtn" disabled={!engine} onClick={() => void resetAll()}>
          reset all
        </button>
      </div>
      <Presence when={error} motion="fold">
        {(text) => (
          <div className="rt-note rt-note--err" role="alert">
            {text}
          </div>
        )}
      </Presence>
      {!engine && !error && <div className="pp-skel pp-loading" style={{ height: 240 }} />}
      <div ref={root} className="ex" lang={language === 'auto' ? undefined : language} />
      {engine && visible === 0 && <div className="rt-empty">{NOTHING[filter]}</div>}
      {perfect > 0 && (
        <div className="xt-confetti">
          <Confetti key={perfect} size="small" seed={perfect} />
        </div>
      )}
    </div>
  );
}
