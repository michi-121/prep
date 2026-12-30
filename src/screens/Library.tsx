// The library: every pack as a little stack of paper, by subject, with how
// well its exercises went. Packs can be in folders: drag one onto a folder, or
// inside it onto "All packs" to take it out. Dragged out of the window, a pack
// is its PDF and HTML file. Files dropped anywhere on it start a new pack; a pack
// file is added.

import {
  addTransitionType,
  startTransition,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { ClaudeSetup, claudeReady, useClaudeStatus } from '@/components/ClaudeSetup';
import { ask } from '@/components/Dialogs';
import { ExamDate } from '@/components/ExamDate';
import { Find } from '@/components/Find';
import { HeadMenu } from '@/components/HeadMenu';
import { IconChevronLeft, IconChevronRight, IconFolder, IconFolderPlus, IconPlus } from '@/components/Icons';
import { LanguageStamp } from '@/components/LanguageStamp';
import Link from '@/components/Link';
import { Presence } from '@/components/motion/Presence';
import { useFlip } from '@/components/motion/useFlip';
import { useCurrentRun, useDataVersion } from '@/lib/app/events';
import { fits, wordsOf } from '@/lib/app/find';
import { examDay } from '@/lib/app/format';
import {
  folderIn,
  groupPacks,
  setShownFolder,
  SORTS,
  sortPacks,
  withFolder,
  type Group,
  type Sort,
} from '@/lib/app/library';
import { isMade, useLooks, type Look } from '@/lib/app/looks';
import { takeDropped, useFileDrop } from '@/lib/app/materials';
import {
  movePacksFolder,
  openDroppedPacks,
  openPackFile,
  openPacksFolder,
  type CurrentRun,
  type Settings,
} from '@/lib/app/native';
import { usePackDrag } from '@/lib/app/packDrag';
import { prepareDrag } from '@/lib/export/drag';
import { useSettings } from '@/lib/app/settings';
import { practiseNext } from '@/lib/pack/next';
import { asApiError } from '@/lib/store/errors';
import { filePack, listFolders, makeFolder, removeFolder, renameFolder, type Folder } from '@/lib/store/folders';
import { listPacks, type PackRow } from '@/lib/store/packs';
import { latestRuns, packState, type PackState, type RunRow } from '@/lib/store/runs';

import { PractiseNext } from './PractiseNext';

/** How long the pointer rests on a pack before its files are made, in ms: not
    for every one it passes. */
const REST = 120;

/** The colour of what is said about a pack, where it means something. */
const COLOURS: Partial<Record<PackState['kind'], string>> = {
  missing: 'rt-rust',
  failed: 'rt-rust',
  review: 'rt-gold',
  waiting: 'rt-gold',
};

/** "2/4": the task Claude is at. */
function position(live: CurrentRun | null): string {
  if (!live || live.tasks.length === 0) return '';
  const done = live.tasks.filter((t) => t.status === 'completed').length;
  return ` ${Math.min(done + 1, live.tasks.length)}/${live.tasks.length}`;
}

/** The score as a bar, and a dot for each objective. Nothing is shown before anything was made. */
function Progress({ score, objectives }: Pick<Look, 'score' | 'objectives'>) {
  if (!score || score.all === 0) return null;
  const right = objectives.filter((tone) => tone === 'right').length;
  return (
    <>
      <span className="pk-score" role="img" aria-label={`${score.got} of ${score.all} points`}>
        <span className="pk-score__bar">
          <span style={{ width: `${(score.got / score.all) * 100}%` }} />
        </span>
        {score.got}/{score.all}
      </span>
      {objectives.length > 0 && (
        <span
          className="pk-dots"
          role="img"
          aria-label={`${right} of ${objectives.length} objectives all right`}
          title={`${right} of ${objectives.length} objectives all right`}
        >
          {objectives.map((tone, i) => (
            <span key={i} className={`cv-dot is-${tone}`} />
          ))}
        </span>
      )}
    </>
  );
}

type StackProps = {
  pack: PackRow;
  /** The folder it is in, when that isn't clear. */
  place?: string;
  run: RunRow | undefined;
  live: CurrentRun | null;
  /** Not read yet, or nothing to read. */
  look: Look | undefined;
  /** It wasn't there when the library was last shown. */
  isNew: boolean;
  dragged: boolean;
  onPress: (e: PointerEvent<HTMLElement>) => void;
  /** The pointer rests on it: it may be dragged. */
  onRest: () => void;
};

function PackStack({ pack, place, run, live, look, isNew, dragged, onPress, onRest }: StackProps) {
  const rest = useRef(0);
  useEffect(() => () => window.clearTimeout(rest.current), []);
  const ready = isMade(pack);
  const state = packState(pack.status, run);

  const top = look?.top;
  const looks = [
    !ready && 'is-empty',
    state.kind === 'making' && 'is-making',
    isNew && 'is-new',
    dragged && 'is-dragged',
    COLOURS[state.kind] && `is-${state.kind}`,
  ];
  return (
    <Link
      href={`/packs/${pack.id}`}
      className={['pk-tile', ...looks].filter(Boolean).join(' ')}
      draggable={false}
      title="Open it, or drag it onto a folder, the desktop or another app"
      onPointerDown={onPress}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') rest.current = window.setTimeout(onRest, REST);
      }}
      onPointerLeave={() => window.clearTimeout(rest.current)}
    >
      <span className="pk-stack" aria-hidden="true">
        {ready && <span className="pk-stack__under" />}
        {ready && <span className="pk-stack__under" />}
        <span className="pk-stack__top">
          <span className="pk-stack__title">{top?.title ?? pack.title}</span>
          {top?.sections.map((s, i) => (
            <span key={i} className="pk-stack__line">
              {s}
            </span>
          ))}
        </span>
      </span>
      <span className="pk-tile__stamp">
        <LanguageStamp language={pack.language} terms={pack.termsLanguage} />
      </span>
      <span className="pk-tile__info">
        <span className="pk-tile__name">{pack.title}</span>
        <span className="pk-tile__facts">
          {place && (
            <span className="pk-tile__place">
              <IconFolder size={13} />
              {place}
            </span>
          )}
          <ExamDate date={pack.examDate} />
          {state.kind !== 'ready' && (
            <span className={COLOURS[state.kind]}>
              {state.text}
              {position(live)}
            </span>
          )}
        </span>
        {look && <Progress {...look} />}
      </span>
    </Link>
  );
}

/**
 * A folder lying open: its back with the tab, a sheet standing in it for each
 * pack (up to three) and the front. An empty one holds a dashed sheet. Drawn
 * in a 160 × 100 box.
 */
function FolderPicture({ packs }: { packs: number }) {
  const n = Math.min(3, packs);
  const place = (k: number) => ({ '--k': k }) as CSSProperties;
  return (
    <span className="pk-folder" aria-hidden="true">
      <svg viewBox="0 0 160 100" preserveAspectRatio="none">
        <path d="M0 11 Q0 3 8 3 H45 Q50 3 53.5 6.5 L57 10 Q60 13 65 13 H152 Q160 13 160 21 V92 Q160 100 152 100 H8 Q0 100 0 92 Z" />
      </svg>
      {n === 0 ? (
        <span className="pk-folder__sheet is-empty" style={place(2)} />
      ) : (
        // Back to front: the front one is always in the third place.
        Array.from({ length: n }, (_, i) => <span key={i} className="pk-folder__sheet" style={place(3 - n + i)} />)
      )}
      <svg className="pk-folder__front" viewBox="0 0 160 100" preserveAspectRatio="none">
        <path d="M3 58 Q4 52 10 52 H150 Q156 52 157 58 L160 92 Q160 100 152 100 H8 Q0 100 0 92 Z" />
      </svg>
    </span>
  );
}

/** `packs`: the ones in it, the next exam first. */
function FolderTile({ folder, packs, over }: { folder: Folder; packs: PackRow[]; over: boolean }) {
  const exam = packs.find((p) => examDay(p.examDate)?.past === false);
  return (
    <Link
      href={withFolder('/packs', folder.id)}
      className={`pk-tile pk-tile--folder${over ? ' is-over' : ''}`}
      draggable={false}
      data-drop={folder.id}
    >
      <FolderPicture packs={packs.length} />
      <span className="pk-tile__info">
        <span className="pk-tile__name">{folder.name}</span>
        <span className="pk-tile__facts">
          <span>{packs.length === 0 ? 'no packs yet' : packs.length === 1 ? '1 pack' : `${packs.length} packs`}</span>
          {exam && <ExamDate date={exam.examDate} />}
        </span>
      </span>
    </Link>
  );
}

type GroupProps = {
  group: Group<PackRow>;
  /** It needs no heading: it is the only group in a folder, or the only one and without a subject. */
  plain: boolean;
  folded: boolean;
  onFold: () => void;
  tile: (pack: PackRow) => React.ReactNode;
};

function PackGroup({ group, plain, folded, onFold, tile }: GroupProps) {
  const list = useRef<HTMLDivElement>(null);
  const body = useId();
  useFlip(list);
  return (
    <section className="pk-group" data-flip={group.key} aria-label={group.subject || 'No subject'}>
      {!plain && (
        <button type="button" className="pk-group__head" aria-expanded={!folded} aria-controls={body} onClick={onFold}>
          <IconChevronRight size={14} />
          <span className="pk-group__name">{group.subject || 'No subject'}</span>
          <span className="pk-group__count">{group.packs.length}</span>
        </button>
      )}
      <div id={body}>
        <Presence when={plain || !folded} motion="fold">
          <div ref={list} className="pk-list">
            {group.packs.map(tile)}
          </div>
        </Presence>
      </div>
    </section>
  );
}

/** The packs when the library was last shown, so a new one can be told. */
let seen: Set<string> | null = null;

export function Library() {
  const { settings, save } = useSettings();
  /** Chosen here: shown at once, also when it can't be kept. */
  const [chosen, setChosen] = useState<Partial<Pick<Settings, 'librarySort' | 'libraryFolded'>>>({});
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [query, setQuery] = useState('');
  const [packs, setPacks] = useState<PackRow[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  /** Goes up to read everything again after a change made here. */
  const [changes, setChanges] = useState(0);
  const [runs, setRuns] = useState(new Map<string, RunRow>());
  const [error, setError] = useState<string | null>(null);
  /** Why the packs can't be read; gone once they can. */
  const [unread, setUnread] = useState<string | null>(null);
  const version = useDataVersion();
  const looks = useLooks(packs);
  const next = useMemo(
    () =>
      practiseNext(
        (packs ?? []).flatMap((pack) => {
          const look = looks.get(pack.id);
          return look && isMade(pack) ? [{ pack, ...look }] : [];
        }),
      ),
    [packs, looks],
  );
  const live = useCurrentRun();
  const claude = useClaudeStatus();
  const needsSetup =
    claude.status !== null && settings !== null && !claudeReady(claude.status, settings.useEnvSignIn);
  const { recheck } = claude;
  const list = useRef<HTMLDivElement>(null);
  const folderList = useRef<HTMLDivElement>(null);
  useFlip(list);
  useFlip(folderList);
  const results = useRef<HTMLDivElement>(null);
  useFlip(results);
  // One that was removed shows all packs.
  const folder = folders.find((f) => f.id === folderIn(params)) ?? null;
  const folderId = folder?.id ?? null;

  // Back from installing or signing in.
  useEffect(() => {
    if (!needsSetup) return;
    window.addEventListener('focus', recheck);
    return () => window.removeEventListener('focus', recheck);
  }, [needsSetup, recheck]);

  // The way back here, once it is known whether the folder is there.
  useEffect(() => {
    if (packs) setShownFolder(folderId);
  }, [packs, folderId]);

  function go(to: string) {
    startTransition(() => {
      addTransitionType('nav-forward');
      void navigate(to);
    });
  }

  /** Pack files are added, to the folder shown; anything else is for a new pack. */
  async function takeFiles() {
    setError(null);
    const { ids, problems, others } = await openDroppedPacks();
    for (const id of ids) if (folderId !== null) await filePack(id, folderId);
    if (others) void takeDropped();
    if (problems.length > 0) {
      setChanges((n) => n + 1);
      setError([...problems, ...(others ? ['The other files are in New pack.'] : [])].join(' '));
    } else if (others) {
      go(withFolder('/packs/new', folderId));
    } else if (ids.length === 1) {
      go(`/packs/${ids[0]}`);
    } else {
      setChanges((n) => n + 1);
    }
  }

  /** The same from a dialog. */
  async function openFile() {
    setError(null);
    const id = await openPackFile();
    if (!id) return;
    if (folderId !== null) await filePack(id, folderId);
    go(`/packs/${id}`);
  }

  const dragging = useFileDrop(() => void perform(takeFiles(), 'Could not open what was dropped.'));

  async function perform(action: Promise<void>, problem: string) {
    try {
      await action;
    } catch (err) {
      setError(asApiError(err, problem).message);
      // What is shown may not be what was kept.
      setChanges((n) => n + 1);
    }
  }

  /** An empty folder, shown at once so a pack can be made in it; or one for `packId`, which goes into it. */
  async function newFolder(packId?: string) {
    const name = await ask.prompt(packId ? 'Name of the new folder for this pack' : 'Name of the new folder');
    if (!name?.trim()) return;
    setError(null);
    const id = await makeFolder(name);
    if (packId) {
      await filePack(packId, id);
      setChanges((n) => n + 1);
    } else {
      setFolders(await listFolders());
      go(withFolder('/packs', id));
    }
  }

  async function rename(f: Folder) {
    const name = await ask.prompt('Name of this folder', f.name);
    if (!name?.trim()) return;
    setError(null);
    await renameFolder(f.id, name);
    setFolders(await listFolders());
  }

  async function remove(f: Folder) {
    const ok = await ask.confirm(`Remove the folder “${f.name}”? Its packs stay, outside any folder.`, { ok: 'remove' });
    if (!ok) return;
    setError(null);
    await removeFolder(f.id);
    setChanges((n) => n + 1);
    void navigate('/packs', { replace: true });
  }

  async function move(packId: string, to: number | null) {
    setError(null);
    // Shown at once.
    setPacks((all) => all && all.map((p) => (p.id === packId ? { ...p, folderId: to } : p)));
    await filePack(packId, to);
    // A list read meanwhile can be from before.
    setChanges((n) => n + 1);
  }

  const { drag, press } = usePackDrag(
    (packId, target) => {
      if (target === 'new') void perform(newFolder(packId), 'Could not make the folder.');
      else void perform(move(packId, target === 'none' ? null : Number(target)), 'Could not move the pack.');
    },
    (err) => setError(asApiError(err, 'Could not drag the pack out.').message),
  );

  /** So a drag out of the window needs no wait. Not whole packs: they can be large. */
  function makeReady(pack: PackRow) {
    if (settings?.dragOut !== 'files' || !isMade(pack) || live?.packId === pack.id) return;
    // A drag says what is wrong.
    prepareDrag(pack.id).catch(() => {});
  }

  useEffect(() => {
    let current = true;
    Promise.all([listPacks(), latestRuns(), listFolders()])
      .then(([rows, latest, found]) => {
        if (!current) return;
        const before = seen;
        seen = new Set(rows.map((p) => p.id));
        // Kept while it is shown: without its class a tile would stop midway.
        if (before) setFresh((old) => new Set([...old, ...rows.map((p) => p.id).filter((id) => !before.has(id))]));
        setPacks(rows);
        setRuns(latest);
        setFolders(found);
        setUnread(null);
      })
      .catch((err) => current && setUnread(asApiError(err, 'Could not read your packs.').message));
    return () => {
      current = false;
    };
  }, [version, changes]);

  const sort: Sort = chosen.librarySort ?? settings?.librarySort ?? 'exam';
  const folded = chosen.libraryFolded ?? settings?.libraryFolded ?? [];
  const groups = useMemo(() => {
    const here = (packs ?? []).filter((p) => p.folderId === folderId);
    return groupPacks(sortPacks(here, sort), sort);
  }, [packs, sort, folderId]);

  // In all folders, wherever one is.
  const words = useMemo(() => wordsOf(query), [query]);
  const folderName = (p: PackRow) => folders.find((f) => f.id === p.folderId)?.name ?? '';
  const isSearching = words.length > 0 && packs !== null;
  const found = isSearching
    ? sortPacks(packs.filter((p) => fits(words, p.title, p.subject, folderName(p))), sort)
    : [];

  function stack(p: PackRow, place?: string) {
    return (
      <PackStack
        key={p.id}
        pack={p}
        place={place}
        run={runs.get(p.id)}
        live={live?.packId === p.id ? live : null}
        look={looks.get(p.id)}
        isNew={fresh.has(p.id)}
        dragged={drag?.packId === p.id}
        onPress={(e) => press(e, p.id)}
        onRest={() => makeReady(p)}
      />
    );
  }

  function choose(changes: typeof chosen) {
    const all = { ...chosen, ...changes };
    setChosen(all);
    if (settings) void save({ ...settings, ...all }).catch(() => {});
  }

  function fold(key: string) {
    const closing = !folded.includes(key);
    // Only subjects there still are, here or in a folder, so the list doesn't
    // grow for good.
    const all = groupPacks(packs ?? [], sort);
    const rest = folded.filter((f) => f !== key && all.some((g) => g.key === f));
    choose({ libraryFolded: closing ? [...rest, key] : rest });
  }

  return (
    <main className="rt-boot">
      <div className="rt-pagehead pp-pagehead">
        <h1>packs</h1>
        <span className="pp-bar__spacer" />
        {packs && !folder && (
          <button
            type="button"
            className={`rt-btn rt-btn--sm${drag?.over === 'new' ? ' is-over' : ''}`}
            title="Make a folder. You can also drop a pack here to put it in a new one."
            data-drop="new"
            onClick={() => void perform(newFolder(), 'Could not make the folder.')}
          >
            <IconFolderPlus />
            New folder
          </button>
        )}
        <HeadMenu
          label="More"
          face="⋯"
          end
          items={[
            {
              label: 'Open a pack file…',
              hint: 'shared with you',
              run: () => void perform(openFile(), 'Could not open the pack.'),
            },
            {
              label: 'Open packs folder',
              hint: 'on disk',
              run: () => void perform(openPacksFolder(), 'Could not open the folder.'),
            },
          ]}
        />
        <Link href={withFolder('/packs/new', folderId)} className="rt-btn rt-btn--sm rt-btn--primary">
          <IconPlus />
          New pack
        </Link>
      </div>
      {packs && packs.length > 1 && (
        <div className="pk-find">
          <Find label="Find a pack" value={query} onChange={setQuery} />
          <div className="pp-tabs" role="group" aria-label="Sort by">
            {SORTS.map((s) => (
              <button
                key={s}
                type="button"
                className={`pp-tab${s === sort ? ' is-active' : ''}`}
                aria-pressed={s === sort}
                onClick={() => choose({ librarySort: s })}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}
      {/* Packs that are there can be opened without Claude. */}
      {needsSetup && claude.status && (
        <ClaudeSetup
          key={settings?.packsDir}
          status={claude.status}
          checking={claude.checking}
          onTest={recheck}
          onMoveFolder={() =>
            void movePacksFolder().catch((err) => setError(asApiError(err, 'Could not move the packs.').message))
          }
        />
      )}
      <Presence when={error ?? unread} motion="fold">
        {(text) => <div className="rt-note rt-note--err">{text}</div>}
      </Presence>
      {isSearching && (
        <section aria-label="Found packs">
          <div className="rt-label" role="status">
            {found.length === 0 ? 'nothing found' : found.length === 1 ? '1 pack found' : `${found.length} packs found`}
          </div>
          <div ref={results} className="pk-list">
            {found.map((p) => stack(p, folderName(p)))}
          </div>
        </section>
      )}
      {!isSearching && folder && (
        <div className="pk-crumbs">
          <Link
            href="/packs"
            className={`pk-crumbs__back${drag?.over === 'none' ? ' is-over' : ''}`}
            title="Drop a pack here to take it out of the folder"
            draggable={false}
            data-drop="none"
          >
            <IconChevronLeft />
            All packs
          </Link>
          <h2 className="pk-crumbs__here">
            <IconFolder size={17} />
            <span>{folder.name}</span>
          </h2>
          <span className="pp-bar__spacer" />
          <button
            type="button"
            className="rt-linkbtn"
            onClick={() => void perform(rename(folder), 'Could not rename the folder.')}
          >
            rename
          </button>
          <button
            type="button"
            className="rt-linkbtn"
            onClick={() => void perform(remove(folder), 'Could not remove the folder.')}
          >
            remove folder
          </button>
        </div>
      )}
      {!isSearching && !folder && <PractiseNext list={next} />}
      {packs && !isSearching && !folder && folders.length > 0 && (
        <section className="pk-folders" aria-label="Folders">
          <div className="rt-label">folders</div>
          <div ref={folderList} className="pk-list">
            {folders.map((f) => (
              <FolderTile
                key={f.id}
                folder={f}
                packs={packs.filter((p) => p.folderId === f.id)}
                over={drag?.over === String(f.id)}
              />
            ))}
          </div>
          {groups.length > 0 && (
            <div className="rt-label pk-folders__rest">
              not in a folder <span>· drag a pack onto a folder to put it there</span>
            </div>
          )}
        </section>
      )}
      {isSearching ? null : packs === null ? (
        !unread &&
        <div className="pp-loading">
          <div className="pp-skel" style={{ height: 160 }} />
        </div>
      ) : folder && groups.length === 0 ? (
        <div className="rt-empty pk-folders__none">
          Nothing in this folder yet. <Link href={withFolder('/packs/new', folder.id)}>Make a pack</Link> here, or go to{' '}
          <Link href="/packs">all packs</Link> and drag one onto the folder.
        </div>
      ) : packs.length === 0 && needsSetup ? null : packs.length === 0 ? (
        <div className="pp-emptylib">
          <div className="pp-emptylib__sheets">
            <div className="pp-emptylib__sheet" aria-hidden="true" />
            <div className="pp-emptylib__sheet">
              {settings && <LanguageStamp language={settings.packLanguage} terms={settings.termsLanguage} />}
            </div>
          </div>
          <p className="pp-emptylib__title">No packs yet</p>
          <p className="pp-emptylib__text">
            A pack is a study guide and exercises that correct themselves, made from your learning objectives, textbook
            solutions and handouts. Drop the files here to start one.
          </p>
        </div>
      ) : (
        // Another folder's packs are not these, moved.
        <div key={folderId} ref={list} className="pk-groups">
          {groups.map((group) => (
            <PackGroup
              key={group.key}
              group={group}
              plain={groups.length === 1 && (!group.key || folder !== null)}
              folded={folded.includes(group.key)}
              onFold={() => fold(group.key)}
              tile={(p) => stack(p)}
            />
          ))}
        </div>
      )}
      <Presence when={dragging} motion="own" className="pk-dropveil" aria-hidden="true">
        <span>Drop files to start a new pack, or a pack file to add it</span>
      </Presence>
    </main>
  );
}
