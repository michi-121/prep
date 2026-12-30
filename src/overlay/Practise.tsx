// The overlay's Practise tab: a round of single items from a pack's exercises
// (src/engine/items.ts), one at a time. What is checked is saved as in the
// main window, which then shows it.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { ItemView } from '@/engine/item';
import { drawRound, moreToCome, type Item } from '@/engine/items';
import { announceDataChange, useDataVersion } from '@/lib/app/events';
import { openMain, readExercises, type Settings } from '@/lib/app/native';
import { maxPoints } from '@/lib/pack/grade';
import { explainedIn } from '@/lib/pack/guidePages';
import { settledLanguage, uiWords } from '@/lib/pack/language';
import { exercisesSchema } from '@/lib/pack/schema';
import { readOutput } from '@/lib/pack/validate';
import { asApiError } from '@/lib/store/errors';
import type { PackRow } from '@/lib/store/packs';
import { loadPractice, saveCheck } from '@/lib/store/practice';

import type { Wanted } from './Read';
import type { Guide } from './useGuide';

type Round = { seed: string; items: Item[] };

type Props = {
  pack: PackRow;
  settings: Settings;
  /** The overlay is up with nothing over the question: it may take the focus. */
  ready: boolean;
  /** Where this tab's part of the "⋯" menu goes. */
  menu: HTMLElement | null;
  closeMenu: () => void;
  /** Another mode is shown; the round stays as it is. */
  hidden: boolean;
  /** null while it is read. */
  guide: Guide | null;
  /** Read about the question in the guide. */
  onRead: (place: Wanted) => void;
};

/** Mounted once per pack (its key). */
export function Practise({ pack, settings, ready, menu, closeMenu, hidden, guide, onRead }: Props) {
  /** exercises.json; undefined while it loads, null when the pack has none. */
  const [text, setText] = useState<string | null | undefined>(undefined);
  const [round, setRound] = useState<Round | null>(null);
  const [at, setAt] = useState(0);
  const [got, setGot] = useState(0);
  /** The place in the round of the question checked last. */
  const [checkedAt, setCheckedAt] = useState(-1);
  /** Goes up for a new round. */
  const [nth, setNth] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const version = useDataVersion();
  const host = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const again = useRef<HTMLButtonElement>(null);
  const view = useRef<ItemView | null>(null);
  // As they are when a round or an item starts; a change doesn't restart it.
  const now = useRef({ settings, ready });
  now.current = { settings, ready };

  // Again when packs change: a run may have written new exercises. The same
  // text changes nothing.
  useEffect(() => {
    let current = true;
    readExercises(pack.id)
      .then((t) => current && setText(t))
      .catch((err) => current && setError(asApiError(err, 'Could not read the exercises.').message));
    return () => {
      current = false;
    };
  }, [pack.id, version]);

  const file = useMemo(() => readOutput(text ?? null, exercisesSchema), [text]);
  const language = settledLanguage(pack.language, file);
  const words = uiWords(language);

  useEffect(() => {
    if (!file) return;
    let current = true;
    loadPractice(pack.id, file)
      .then((saved) => {
        if (!current) return;
        const seed = `${pack.id}/${Date.now()}`;
        const all = file.sections.flatMap((s) => s.exercises);
        setRound({ seed, items: drawRound(all, saved, now.current.settings.overlayRound, seed) });
        setAt(0);
        setGot(0);
        setCheckedAt(-1);
        setError(null);
      })
      .catch((err) => current && setError(asApiError(err, 'Your answers could not be read.').message));
    return () => {
      current = false;
    };
  }, [pack.id, file, nth]);

  const item = round?.items[at];

  useEffect(() => {
    if (!round || !item || !host.current) return;
    const { shuffleOptions, examMode } = now.current.settings;
    const shown = new ItemView(item, {
      words: uiWords(language),
      language,
      seed: shuffleOptions ? `${round.seed}/${at}` : null,
      examMode,
      explain: !moreToCome(round.items, at),
      onCheck: (results, answers) => {
        setCheckedAt(at);
        setGot((n) => n + results.reduce((sum, r) => sum + r.got, 0));
        saveCheck(pack.id, item.ex, results, answers)
          .then(() => announceDataChange(pack.id))
          .catch((err) => setError(asApiError(err, 'Your answer could not be saved.').message));
      },
      onNext: () => setAt((n) => n + 1),
    });
    view.current = shown;
    host.current.replaceChildren(shown.el);
    if (body.current) body.current.scrollTop = 0;
    if (now.current.ready) shown.focus();
    return () => {
      view.current = null;
      shown.el.remove();
    };
  }, [pack.id, round, item, at, language]);

  // In exam mode only once it is checked: the guide has the answers.
  const mayRead = !settings.examMode || checkedAt === at;
  const place = useMemo(
    () => (item && guide ? explainedIn(guide.coverage, guide.pages, item.ex) : null),
    [item, guide],
  );

  const over = round !== null && round.items.length > 0 && !item;

  // Opened, or a menu closed: back to the question, unless the focus is there.
  useEffect(() => {
    if (!ready || body.current?.contains(document.activeElement)) return;
    if (over) again.current?.focus();
    else view.current?.focus();
  }, [ready, over]);

  useEffect(() => {
    if (!ready) return;
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      // Shift+Enter is a new line in an open question.
      if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
      if (document.querySelector('.dlg')) return;
      if (['0', '1', '2'].includes(e.key)) {
        if (!e.repeat && view.current?.gradeSelf(e.key)) e.preventDefault();
        return;
      }
      if (e.key !== 'Enter') return;
      // Held down, it would run through the whole round.
      if (e.repeat) return e.preventDefault();
      // A button does its own thing.
      if (e.target instanceof Element && e.target.closest('button')) return;
      if (!view.current) return;
      // Before the focus moves: the key must not press the button it goes to.
      e.preventDefault();
      view.current.enter();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ready]);

  const openExercise = (id?: string) =>
    void openMain(`/packs/${pack.id}/exercises${id ? `?to=${id}` : ''}`).catch(() => {});

  function newRound() {
    closeMenu();
    setNth((n) => n + 1);
  }

  const notice =
    error && !round
      ? { title: 'This did not work', text: error }
      : text === null
        ? { title: 'No exercises', text: 'This pack was made without exercises. Pick another one above.' }
        : text !== undefined && !file
          ? { title: 'The exercises can’t be shown', text: 'The file has mistakes. The pack’s Check tab lists them.' }
          : round && round.items.length === 0
            ? { title: 'No exercises', text: 'There is nothing to practise in this pack.' }
            : null;

  if (notice) {
    return (
      <div className="ov__body ov__center" role="tabpanel" aria-label="Practise" hidden={hidden}>
        <p className="ov__big">{notice.title}</p>
        <p className="ov__text">{notice.text}</p>
      </div>
    );
  }

  return (
    <div
      ref={body}
      className={`ov__body ov-practise${over ? ' ov__center' : ''}`}
      role="tabpanel"
      aria-label="Practise"
      hidden={hidden}
      lang={language === 'auto' ? undefined : language}
    >
      {menu &&
        round &&
        createPortal(
          <>
            <button type="button" role="menuitem" className="ov__popitem" onClick={newRound}>
              <span className="ov__popitem-main">New round</span>
            </button>
            {item && (
              <button
                type="button"
                role="menuitem"
                className="ov__popitem"
                onClick={() => {
                  closeMenu();
                  openExercise(item.ex.id);
                }}
              >
                <span className="ov__popitem-main">Open this exercise</span>
                <span className="ov__popitem-side">{item.ex.id}</span>
              </button>
            )}
          </>,
          menu,
        )}
      {error && (
        <p className="rt-small rt-rust" role="alert">
          {error}
        </p>
      )}
      {item && round && (
        <div className="ov-item__head">
          <h2 key={`${round.seed}/${at}`} className="fx-appear">
            <span className="ex-id">{item.ex.id}</span> · {item.ex.title}
          </h2>
          {place && mayRead && (
            <button
              type="button"
              className="rt-linkbtn ov-item__read fx-appear"
              title={`Read about it: ${place.title}`}
              onClick={() => onRead({ page: place.page, anchor: place.anchor, from: item.ex.id })}
            >
              guide
            </button>
          )}
          <span className="ov-item__at">
            {at + 1}/{round.items.length}
          </span>
        </div>
      )}
      <div ref={host} className="ex ov-item" hidden={!item} />
      {over && (
        <>
          <p className="ov__big" role="status">
            {words.correctOf(got, round.items.reduce((n, i) => n + maxPoints(i.part), 0))}
          </p>
          <button ref={again} type="button" className="rt-btn rt-btn--primary" onClick={newRound}>
            {words.newRound}
          </button>
        </>
      )}
    </div>
  );
}
