// One pack: its head, the run going on or what came of the last one, and its
// tabs (src/screens/pack/).

import { addTransitionType, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import { ask } from '@/components/Dialogs';
import { DocTools } from '@/components/DocTools';
import { ExamDate } from '@/components/ExamDate';
import { HeadMenu, type HeadItem } from '@/components/HeadMenu';
import { IconChevronLeft } from '@/components/Icons';
import { LanguageStamp } from '@/components/LanguageStamp';
import Link from '@/components/Link';
import { RunBand, runWords } from '@/components/RunBand';
import { Presence } from '@/components/motion/Presence';
import { useCurrentRun, useDataVersion } from '@/lib/app/events';
import {
  COLORWAYS,
  deletePack,
  discardPack,
  lastChange,
  openExport,
  openFile,
  packFiles,
  readPackOutputs,
  revealInFolder,
  savePackFile,
  setOverlayPref,
  showOverlay,
  undoChange,
  type LastChange,
  type PackEntry,
} from '@/lib/app/native';
import { formatWhen } from '@/lib/app/format';
import { libraryHref } from '@/lib/app/library';
import { useSettings } from '@/lib/app/settings';
import { pressFile } from '@/lib/app/fileDrag';
import { isExportedPage, previewOf, shownFile } from '@/lib/app/files';
import { useDocView } from '@/lib/app/zoom';
import { findExercise, WHOLE_PACK, type Focus, type Parts, type Target } from '@/lib/chat/context';
import { makeCards, makeHtml, makePdf } from '@/lib/export/export';
import { settledLanguage } from '@/lib/pack/language';
import { renderGuide } from '@/lib/pack/markdown';
import { coverageSchema, exercisesSchema, requestSchema, type ExercisesFile } from '@/lib/pack/schema';
import { checkPack, readOutput, type RawPack } from '@/lib/pack/validate';
import { continuePack, fixPack, makePack, remakePack, revisePack } from '@/lib/runner/start';
import { asApiError } from '@/lib/store/errors';
import { filePack, listFolders, makeFolder } from '@/lib/store/folders';
import type { Highlight } from '@/lib/store/highlights';
import { getPack, type PackRow } from '@/lib/store/packs';
import { loadPractice } from '@/lib/store/practice';
import { isActive, latestRun, packState, type RunRow } from '@/lib/store/runs';

import { ChangeDialog, type ChangeAt } from './pack/ChangeDialog';
import { EditDialog } from './pack/EditDialog';
import { ChatSide, type AskAbout } from './pack/chat/ChatSide';
import { Check } from './pack/Check';
import { Coverage } from './pack/Coverage';
import { Exercises, type Opened } from './pack/Exercises';
import { Files } from './pack/Files';
import { Guide } from './pack/Guide';
import { useHighlights } from './pack/highlight/useHighlights';

const TABS = ['guide', 'exercises', 'coverage', 'files', 'check'] as const;
type Tab = (typeof TABS)[number];

/** Claude's writes come in bursts: read once they pause (docs/RUNNER.md §3). */
const READ_AFTER = 1000;

/** The same files read again keep their object, so nothing is drawn again. */
function sameOutputs(a: RawPack | null, b: RawPack): boolean {
  return !!a && (Object.keys(b) as (keyof RawPack)[]).every((k) => a[k] === b[k]);
}

/** What the pack was asked to have; everything when that can't be read. */
function wantedOutputs(raw: RawPack | null): { guide: boolean; exercises: boolean } {
  return readOutput(raw?.request ?? null, requestSchema)?.outputs ?? { guide: true, exercises: true };
}

type Action = { label: string; start: (id: string) => Promise<void> };
type Notice = { tone: '' | 'warn' | 'err'; text: string; action?: Action; undo?: boolean };

/**
 * What came of the last run when it needs something from the user.
 * `changing`: it was part of the last change, which can be undone.
 */
function noticeFor(pack: PackRow, run: RunRow | null, problems: number, changing: boolean): Notice | null {
  // From the start only when that is what it was: never over a pack that has
  // been made and only lost its session (undoing a change does that).
  const fromStart = !pack.hasSession && (pack.status === 'new' || run?.kind === 'generate');
  const again: Action = fromStart
    ? { label: 'try again', start: makePack }
    : { label: 'continue', start: continuePack };
  switch (packState(pack.status, run).kind) {
    case 'missing':
      return {
        tone: 'warn',
        text: 'This pack’s folder is missing. Put it back into the packs folder and the pack works again.',
      };
    case 'new':
      return {
        tone: '',
        text: 'Your files are saved. Claude can make the pack from them.',
        action: { label: 'make pack', start: makePack },
      };
    case 'failed':
      return { tone: 'err', text: run?.error ?? 'The run did not work.', action: again, undo: changing };
    case 'stopped':
      return {
        tone: 'warn',
        text:
          run?.status === 'interrupted'
            ? 'Prep was closed while Claude was working. What it wrote so far is kept.'
            : 'You stopped this. What Claude wrote so far is kept.',
        action: again,
        undo: changing,
      };
    case 'review':
      return {
        tone: 'warn',
        text:
          problems === 0
            ? 'The check found problems that Claude could not fix.'
            : `The check found ${problems === 1 ? 'a problem' : `${problems} problems`} that Claude could not fix.`,
        action: { label: 'try to fix', start: fixPack },
      };
    default:
      return null;
  }
}

export function PackScreen() {
  const { id = '', tab: wanted } = useParams();
  const tab: Tab = TABS.find((t) => t === wanted) ?? 'guide';
  const { settings } = useSettings();
  const navigate = useNavigate();
  const version = useDataVersion();
  /** undefined while it loads, null when there is no such pack. */
  const [pack, setPack] = useState<PackRow | null | undefined>(undefined);
  const [run, setRun] = useState<RunRow | null>(null);
  const [files, setFiles] = useState<PackEntry[]>([]);
  const [raw, setRaw] = useState<RawPack | null>(null);
  /** Why `raw` can't be read. */
  const [unreadable, setUnreadable] = useState<string | null>(null);
  /** When exam mode was turned on; null while it is off. Kept while other tabs are open. */
  const [examSince, setExamSince] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  /** Of the PDF shown in Files. */
  const [page, setPage] = useState(1);
  /** The part of the guide and the exercise last looked at, for the chat. */
  const [sectionId, setSectionId] = useState('');
  const [exerciseId, setExerciseId] = useState('');
  const [askAbout, setAskAbout] = useState<AskAbout | null>(null);
  const [practised, setPractised] = useState(0);
  /** Picked in the guide's list: the bar shows at it. */
  const [wantedHighlight, setWantedHighlight] = useState<{ id: number } | null>(null);
  const [starting, setStarting] = useState(false);
  const going = useCurrentRun();
  const live = going?.packId === id ? going : null;
  const writes = live?.writes ?? 0;
  const [read, setRead] = useState(0);
  const [focused, setFocused] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [changeAt, setChangeAt] = useState<ChangeAt | null>(null);
  const [editing, setEditing] = useState(false);
  /** The last change that can be undone. */
  const [changed, setChanged] = useState<LastChange | null>(null);
  const [exporting, setExporting] = useState(false);
  /** What was just exported: places in the pack. */
  const [exported, setExported] = useState<string[]>([]);
  const view = useDocView();
  const [search, setSearch] = useSearchParams();
  const asking = useRef(false);
  const highlights = useHighlights(id, setError);

  // Back from another program, perhaps with files changed.
  useEffect(() => {
    const again = () => setFocused((n) => n + 1);
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);

  // Claude wrote a file.
  useEffect(() => {
    if (writes === 0) return;
    const timer = setTimeout(() => setRead((n) => n + 1), READ_AFTER);
    return () => clearTimeout(timer);
  }, [writes]);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const [found, latest] = await Promise.all([getPack(id), latestRun(id)]);
        const there = found && found.status !== 'missing';
        const list = there ? await packFiles(id) : [];
        const last = there ? await lastChange(id) : null;
        // The pack opens without them: its files can still be looked at.
        let outputs: RawPack | null = null;
        let problem: string | null = null;
        if (there) {
          try {
            outputs = await readPackOutputs(id);
          } catch (err) {
            problem = asApiError(err, 'The pack’s files can’t be read.').message;
          }
        }
        if (!current) return;
        setPack(found);
        setRun(latest);
        setFiles(list);
        setChanged(last);
        setRaw((old) => (outputs && sameOutputs(old, outputs) ? old : outputs));
        setUnreadable(problem);
      } catch (err) {
        if (current) setError(asApiError(err, 'Could not read the pack.').message);
      }
    })();
    return () => {
      current = false;
    };
  }, [id, version, focused, read]);

  // Settings → Practice → exam mode, for each pack opened. Once: turning it
  // off here holds.
  const examAtFirst = settings?.examMode;
  useEffect(() => {
    if (examAtFirst !== undefined) setExamSince(examAtFirst ? Date.now() : null);
  }, [id, examAtFirst]);

  const made = pack?.status === 'ready' || pack?.status === 'review';
  const active = isActive(run) && pack?.status !== 'missing' ? run : null;
  // Half-written files have no problems yet, they are just not done.
  const settled = made && !active;
  const checked = useMemo(() => (raw && settled ? checkPack(raw) : null), [raw, settled]);
  // Each by its own text: a change in one file leaves the others' tabs alone.
  const [guideText, exercisesText, coverageText] = [raw?.guide ?? null, raw?.exercises ?? null, raw?.coverage ?? null];
  const exercises = useMemo(() => readOutput(exercisesText, exercisesSchema), [exercisesText]);
  const coverage = useMemo(() => readOutput(coverageText, coverageSchema), [coverageText]);
  const wants = useMemo(() => wantedOutputs(raw), [raw]);
  const language = settledLanguage(pack?.language ?? 'auto', exercises);
  const sections = useMemo(() => renderGuide(guideText ?? '', language), [guideText, language]);

  // Coming to the exercises, the tab before stays until what was saved for
  // them is read. Without it they were empty first, and the page jumped.
  const [opened, setOpened] = useState<(Omit<Opened, 'saved'> & { saved: Opened['saved'] | null }) | null>(null);
  const shownTab = useRef<Tab | null>(null);
  const isOpened = opened?.packId === id && opened.file === exercises;
  const shown =
    tab === 'exercises' && exercises && !isOpened && shownTab.current !== null ? shownTab.current : tab;
  useEffect(() => {
    shownTab.current = shown;
  }, [shown]);
  // Read ahead, so that nothing waits for it at the click. Read again after
  // the exercises were left and when the overlay changed something; until then
  // the old is gone, never shown. While they are open, they keep up themselves.
  const onExercises = tab === 'exercises';
  const readFor = useRef<ExercisesFile | null>(null);
  useEffect(() => {
    if (onExercises && exercises && readFor.current === exercises) return;
    readFor.current = null;
    setOpened(null);
    if (!exercises) return;
    let current = true;
    // It says so itself when it can't be read.
    void loadPractice(id, exercises)
      .catch(() => null)
      .then((saved) => {
        if (!current) return;
        readFor.current = exercises;
        setOpened({ packId: id, file: exercises, saved });
      });
    return () => {
      current = false;
    };
  }, [onExercises, id, exercises, version]);

  // For the chat: what there is to ask about, and what is on the screen.
  const parts = useMemo<Parts>(
    () => ({ sections, exercises, coverage, files: files.map((f) => f.path) }),
    [sections, exercises, coverage, files],
  );
  const viewed = useMemo<Focus>(() => {
    if (tab === 'guide') {
      const section = sections.find((s) => s.id && s.id === sectionId);
      if (section) return { kind: 'section', id: section.id, title: section.title };
    } else if (tab === 'exercises') {
      const ex = findExercise(exercises, exerciseId);
      if (ex) return { kind: 'exercise', id: ex.id, title: ex.title };
    } else if (tab === 'files') {
      const path = shownFile(files, picked)?.path;
      if (path) return { kind: 'file', path, page: previewOf(path) === 'pdf' ? page : null };
    }
    return WHOLE_PACK;
  }, [tab, sections, sectionId, exercises, exerciseId, files, picked, page]);

  function pickFile(path: string, at = 1) {
    setPicked(path);
    setPage(at);
  }

  /** A link in an answer. */
  function openTarget(target: Target) {
    if (target.kind === 'file') {
      pickFile(target.path, target.page ?? 1);
      void navigate(`/packs/${id}/files`, { replace: true });
    } else {
      const where = target.kind === 'section' ? 'guide' : 'exercises';
      void navigate(`/packs/${id}/${where}?to=${encodeURIComponent(target.id)}`, { replace: true });
    }
  }

  async function forgetHighlight(h: Highlight) {
    const text = h.anchor.text.length > 80 ? `${h.anchor.text.slice(0, 80)}…` : h.anchor.text;
    const ok = await ask.confirm(`“${text}” isn’t in the guide any more. Remove this highlight?`, { ok: 'remove' });
    if (ok) highlights.remove(h.id);
  }

  async function start(action: Action) {
    setStarting(true);
    await perform(action.start(id));
    setStarting(false);
  }

  async function perform(action: Promise<void>) {
    setError(null);
    try {
      await action;
    } catch (err) {
      setError(asApiError(err).message);
    }
  }

  /** Makes exports one after another. What worked is listed, also when a later one fails. */
  async function exportAll(jobs: (() => Promise<string | null>)[]) {
    setExporting(true);
    setExported([]);
    setError(null);
    const made: string[] = [];
    try {
      for (const job of jobs) {
        const path = await job();
        if (path) made.push(path);
      }
    } catch (err) {
      setError(asApiError(err, 'The export did not work.').message);
    }
    setExported(made);
    setExporting(false);
  }

  /** To keep or to pass on, for another Prep. It says itself where it is. */
  function packFileItem(p: PackRow): HeadItem {
    return {
      label: 'Pack file…',
      hint: 'opens in Prep',
      disabled: run?.status === 'running',
      run: () => void perform(savePackFile(p.id).then(() => {})),
    };
  }

  function exportItems(p: PackRow): HeadItem[] {
    if (!made) return [];
    return [...fileItems(p), { ...packFileItem(p), line: true }];
  }

  function fileItems(p: PackRow): HeadItem[] {
    if (!raw) return [];
    const pdf = () => makePdf(p, raw);
    const html = () => makeHtml(p, raw, settings ?? { shuffleOptions: true, colorway: COLORWAYS[0] });
    const items: HeadItem[] = [];
    if (guideText?.trim()) items.push({ label: 'PDF', hint: 'the study guide', run: () => void exportAll([pdf]) });
    if (exercises) items.push({ label: 'HTML', hint: 'the exercises, works offline', run: () => void exportAll([html]) });
    if (items.length === 2) items.push({ label: 'Both', hint: 'PDF and HTML', run: () => void exportAll([pdf, html]) });
    if (raw.glossary) {
      const cards = () => makeCards(p, raw).then(() => null);
      items.push({ label: 'Flashcards', hint: 'the glossary as cards', run: () => void exportAll([cards]) });
    }
    return items;
  }

  async function remake(p: PackRow) {
    const ok = await ask.confirm(
      `Make “${p.title}” again from its materials? Claude writes everything anew, and your scores start over. You can undo this.`,
      { ok: 'make again', safe: true },
    );
    if (ok) await start({ label: '', start: remakePack });
  }

  async function undo(last: LastChange) {
    const what = last.kind === 'generate' ? 'Undo making this pack again?' : 'Undo the last change?';
    const ok = await ask.confirm(
      `${what} The pack goes back to how it was on ${formatWhen(last.at)}, before it. What Claude has written since then is deleted.`,
      { danger: true, ok: 'undo', safe: true },
    );
    if (!ok) return;
    setStarting(true);
    await perform(undoChange(id, last.at));
    setStarting(false);
  }

  /** About it, its content, its files, and deleting it. */
  function moreItems(p: PackRow): HeadItem[] {
    const there = p.status !== 'missing';
    const busy = !!active || starting;
    const items: HeadItem[] = [];
    if (there) items.push({ label: 'Edit details…', hint: 'title, subject, exam date', disabled: busy, run: () => setEditing(true) });
    items.push({ label: p.folderId === null ? 'Put in a folder…' : 'Move to a folder…', run: () => void perform(file(p)) });
    if (made) {
      items.push({ label: 'Change language…', line: true, disabled: busy, run: () => setChangeAt('language') });
      items.push({ label: 'Make again…', hint: 'from the materials', disabled: busy, run: () => void remake(p) });
      if (changed) {
        items.push({ label: 'Undo last change…', hint: formatWhen(changed.at), disabled: busy, run: () => void undo(changed) });
      }
    }
    if (there) {
      // Once it is made, it is under Export.
      if (!made) items.push({ ...packFileItem(p), label: 'Save as pack file…', line: true });
      items.push({ label: 'Open folder', hint: 'on disk', line: made, run: () => void perform(revealInFolder(p.id)) });
    }
    items.push({
      label: there ? 'Delete pack…' : 'Remove from list…',
      danger: true,
      line: true,
      // Not while Claude works in its folder.
      disabled: run?.status === 'running',
      run: () => void remove(p),
    });
    return items;
  }

  /** What dragging it in the library does. */
  async function file(p: PackRow) {
    const folders = await listFolders();
    const name = await ask.prompt(
      `Put “${p.title}” in this folder, or a new one. Leave it empty for none.`,
      folders.find((f) => f.id === p.folderId)?.name,
      folders.map((f) => f.name),
    );
    if (name === null) return;
    await filePack(p.id, name.trim() ? await makeFolder(name) : null);
    setRead((n) => n + 1);
  }

  async function practise(p: PackRow) {
    await setOverlayPref('overlayPack', p.id);
    await setOverlayPref('overlayMode', 'practise');
    await showOverlay();
  }

  const leave = useCallback(() => {
    startTransition(() => {
      addTransitionType('nav-back');
      void navigate(libraryHref(), { replace: true });
    });
  }, [navigate]);

  /** Cancel completely: one question, then Claude stops and the pack is gone. */
  const cancelAll = useCallback(
    async (p: PackRow) => {
      if (asking.current) return;
      asking.current = true;
      const ok = await ask.confirm(
        `Cancel “${p.title}”? Claude stops and this pack goes to the recycle bin. Your own files stay where they are.`,
        { danger: true, ok: 'cancel pack', cancel: 'keep going', safe: true },
      );
      asking.current = false;
      if (!ok) return;
      setDeleting(true);
      setError(null);
      try {
        await discardPack(p.id);
        leave();
      } catch (err) {
        setError(asApiError(err, 'Could not cancel the pack.').message);
        setDeleting(false);
      }
    },
    [leave],
  );

  // "Cancel this pack…" in the tray, and Cancel in the overlay. Asked once:
  // coming back here later must not ask again.
  const wantsCancel = search.get('cancel') === '1';
  useEffect(() => {
    if (!wantsCancel || !pack) return;
    setSearch({}, { replace: true });
    if (pack.status === 'new' && !deleting) void cancelAll(pack);
  }, [wantsCancel, pack, deleting, setSearch, cancelAll]);

  async function remove(p: PackRow) {
    const message =
      p.status === 'missing'
        ? `Remove “${p.title}” from the list? Your scores, highlights and chats for it will be deleted.`
        : `Delete “${p.title}”? Its folder goes to the recycle bin. Your scores, highlights and chats for it will be deleted.`;
    const ok = await ask.confirm(message, { danger: true, ok: p.status === 'missing' ? 'remove' : 'delete' });
    if (!ok) return;
    setDeleting(true);
    setError(null);
    try {
      await deletePack(p.id);
      leave();
    } catch (err) {
      setError(asApiError(err, 'Could not delete the pack.').message);
      setDeleting(false);
    }
  }

  // A link from another tab to a section or an exercise; gone once followed.
  const to = search.get('to');
  const went = useCallback(() => setSearch({}, { replace: true }), [setSearch]);

  const problems = checked?.errors.length ?? 0;
  const changing = !!changed && !!run?.queuedAt && run.queuedAt >= changed.at;
  const notice = pack ? noticeFor(pack, run, problems, changing) : null;
  const step = active && runWords(active, live).step;

  /** What a tab says when its file isn't there. */
  function nothing(what: string, wanted: boolean, text: string | null) {
    if (unreadable) return <div className="rt-note rt-note--err">{unreadable}</div>;
    if (active && wanted) {
      return (
        <div className="pk-wait">
          {step && <p className="rt-small">{step}</p>}
          <div className="pp-skel" style={{ width: '45%', height: 28 }} />
          <div className="pp-skel" style={{ height: 90 }} />
          <div className="pp-skel" style={{ height: 160 }} />
        </div>
      );
    }
    if (!wanted) return <div className="rt-empty">This pack was made without {what}.</div>;
    if (text !== null && made) {
      return (
        <div className="rt-note rt-note--warn">
          The {what} can&apos;t be shown: the file has mistakes.{' '}
          <Link href={`/packs/${id}/check`} replace>
            See the problems
          </Link>
        </div>
      );
    }
    return <div className="rt-empty">{what[0].toUpperCase() + what.slice(1)}: not made yet.</div>;
  }

  function content(p: PackRow) {
    switch (shown) {
      case 'guide':
        if (!guideText?.trim()) return nothing('study guide', wants.guide, null);
        return (
          <Guide
            sections={sections}
            language={language}
            // Not one for the exercises, when it only stays for them.
            to={shown === tab ? to : null}
            onWent={went}
            onView={setSectionId}
            highlights={highlights.list}
            onHighlight={(h) => setWantedHighlight({ id: h })}
            onForget={(h) => void forgetHighlight(h)}
          />
        );
      case 'exercises':
        if (!exercises) return nothing('exercises', wants.exercises, exercisesText);
        if (!settings) return null;
        return (
          <Exercises
            packId={p.id}
            file={exercises}
            opened={opened?.saved ? { ...opened, saved: opened.saved } : null}
            language={language}
            shuffle={settings.shuffleOptions}
            examSince={examSince}
            onExam={(on) => setExamSince(on ? Date.now() : null)}
            to={to}
            onWent={went}
            onView={setExerciseId}
            onSaved={() => setPractised((n) => n + 1)}
            onAsk={(ex) => setAskAbout({ focus: { kind: 'exercise', id: ex.id, title: ex.title }, quote: '', picked: true })}
          />
        );
      case 'coverage':
        if (!coverage) return nothing('coverage', true, coverageText);
        return (
          <Coverage
            packId={p.id}
            file={coverage}
            guide={sections}
            exercises={exercises}
            wants={wants}
            language={language}
            onAsk={(objective, title) =>
              setAskAbout({ focus: { kind: 'objective', id: objective, title }, quote: '', picked: true })
            }
          />
        );
      case 'files':
        return (
          <Files
            packId={p.id}
            files={files}
            language={language}
            zoom={view.zoom}
            since={live?.startedAt ?? null}
            picked={picked}
            onPick={pickFile}
            page={page}
            onPage={setPage}
            onError={setError}
          />
        );
      case 'check':
        return (
          <>
            {unreadable && <div className="rt-note rt-note--err">{unreadable}</div>}
            <Check
              packId={p.id}
              checked={checked}
              language={language}
              // The notice above may offer it already.
              onFix={active || notice?.action ? null : () => void start({ label: 'try to fix', start: fixPack })}
              fixing={starting}
              version={version}
            />
          </>
        );
    }
  }

  return (
    <main className="rt-boot">
      <Link href={libraryHref()} className="rt-backlink">
        <IconChevronLeft />
        Packs
      </Link>
      <Presence when={error} motion="fold">
        {(text) => (
          <div className="rt-note rt-note--err" role="alert">
            {text}
          </div>
        )}
      </Presence>
      {pack === undefined ? (
        !error && <div className="pp-skel" style={{ height: 160 }} />
      ) : pack === null ? (
        // Also for a moment after deleting, until the library is there.
        !deleting && <div className="rt-empty">This pack isn&apos;t in your list any more.</div>
      ) : (
        <>
          <div className="rt-pagehead pk-head">
            <h1>{pack.title}</h1>
            <LanguageStamp language={pack.language} terms={pack.termsLanguage} />
          </div>
          <div className="rt-metarow">
            {pack.subject && <span>{pack.subject}</span>}
            <ExamDate date={pack.examDate} />
            {packState(pack.status, run).kind === 'ready' && <span className="rt-teal">ready</span>}
            {packState(pack.status, run).kind === 'review' && <span className="rt-gold">needs a look</span>}
          </div>
          <div className="rt-btnrow pk-actions">
            {made && exercises && (
              <button type="button" className="rt-btn rt-btn--sm" onClick={() => void perform(practise(pack))}>
                practise in overlay
              </button>
            )}
            {made && (
              // Not while Claude works in its folder.
              <HeadMenu
                label="Export"
                items={exportItems(pack)}
                busy={exporting && 'exporting…'}
                disabled={deleting || run?.status === 'running'}
              />
            )}
            {made && (
              <button
                type="button"
                className="rt-btn rt-btn--sm"
                disabled={deleting || starting || !!active}
                onClick={() => setChangeAt('text')}
              >
                Change…
              </button>
            )}
            <HeadMenu label="More" face="⋯" items={moreItems(pack)} busy={deleting && 'deleting…'} />
          </div>
          <Presence when={exported.length > 0 && exported} motion="fold">
            {(paths) => (
            <div className="rt-note pk-note" role="status">
              {paths.map((path) => (
                <p key={path} className="pk-export">
                  <span>
                    Saved{' '}
                    <span
                      className="pk-export__file"
                      title="Drag it onto the desktop or into another app"
                      onPointerDown={(e) =>
                        pressFile(e, pack.id, path, (err) =>
                          setError(asApiError(err, 'Could not drag the file out.').message),
                        )
                      }
                    >
                      {path.slice(path.indexOf('/') + 1)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="rt-linkbtn"
                    onClick={() => void perform(isExportedPage(path) ? openExport(pack.id, path) : openFile(pack.id, path))}
                  >
                    open
                  </button>
                  <button type="button" className="rt-linkbtn" onClick={() => void perform(revealInFolder(pack.id, path))}>
                    show in folder
                  </button>
                </p>
              ))}
            </div>
            )}
          </Presence>
          <Presence when={active} motion="fold">
            {(band) => (
              <RunBand
                run={band}
                live={live?.runId === band.id ? live : null}
                onError={setError}
                onCancel={() => void cancelAll(pack)}
                cancelling={deleting}
              />
            )}
          </Presence>
          <Presence when={notice} motion="fold">
            {(shown) => (
            <div className={`rt-note pk-note${shown.tone ? ` rt-note--${shown.tone}` : ''}`}>
              <p>
                {shown.text}{' '}
                {problems > 0 && tab !== 'check' && (
                  <Link href={`/packs/${pack.id}/check`} replace>
                    {problems === 1 ? 'See it' : 'See them'}
                  </Link>
                )}
              </p>
              {shown.action && (
                <div className="rt-btnrow pk-note__do">
                  <button
                    type="button"
                    className="rt-btn rt-btn--sm rt-btn--primary"
                    disabled={starting || deleting}
                    onClick={() => shown.action && void start(shown.action)}
                  >
                    {starting ? 'starting…' : shown.action.label}
                  </button>
                  {shown.undo && changed && (
                    <button
                      type="button"
                      className="rt-linkbtn"
                      disabled={starting || deleting}
                      onClick={() => void undo(changed)}
                    >
                      undo the change
                    </button>
                  )}
                  {/* Stopped or failed before it was ever made. */}
                  {pack.status === 'new' && run && (
                    <button
                      type="button"
                      className="rt-linkbtn"
                      disabled={starting || deleting}
                      onClick={() => void remove(pack)}
                    >
                      delete it
                    </button>
                  )}
                </div>
              )}
            </div>
            )}
          </Presence>
          {pack.status !== 'missing' && (
            <>
              <div className="pk-tabs">
              <nav className="pk-tabs__nav" aria-label="Pack">
                {TABS.map((t) => (
                  <Link
                    key={t}
                    href={`/packs/${pack.id}/${t}`}
                    replace
                    className={`pk-tab${t === tab ? ' is-active' : ''}`}
                    aria-current={t === tab ? 'page' : undefined}
                  >
                    {t}
                    {t === 'check' && problems > 0 && <span className="pk-tab__count">{problems}</span>}
                  </Link>
                ))}
              </nav>
              <DocTools {...view} />
              </div>
              <div key={shown} className={`dv dv--${shown}`}>
                {content(pack)}
              </div>
              <ChangeDialog
                key={`change ${pack.id}`}
                pack={pack}
                has={wants}
                open={made ? changeAt : null}
                onClose={() => setChangeAt(null)}
                onStart={(wanted) => revisePack(pack.id, wanted)}
              />
              <EditDialog key={`edit ${pack.id}`} pack={pack} open={editing} onClose={() => setEditing(false)} />
              <ChatSide
                key={pack.id}
                pack={pack}
                language={language}
                parts={parts}
                viewed={viewed}
                examMode={examSince !== null}
                practised={practised + version}
                request={askAbout}
                highlights={highlights}
                wantedHighlight={wantedHighlight}
                onOpen={openTarget}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}
