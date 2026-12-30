// New pack (docs/SPEC.md): the materials, then one screen of choices. What
// was filled in is kept while the window lives, so a look at Settings or the
// library loses nothing. "Make pack" saves the pack and queues its first run.

import { addTransitionType, startTransition, useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { DateField } from '@/components/DateField';
import { Choice, LanguageSelect, TermsSelect } from '@/components/Fields';
import { IconChevronLeft, IconClose, IconPlus } from '@/components/Icons';
import { FileTree } from '@/components/FileTree';
import { LanguageStamp } from '@/components/LanguageStamp';
import Link from '@/components/Link';
import { OpenWebsite } from '@/components/OpenWebsite';
import { Presence } from '@/components/motion/Presence';
import { useFlip } from '@/components/motion/useFlip';
import { formatSize } from '@/lib/app/format';
import { folderIn, libraryHref } from '@/lib/app/library';
import {
  pickFiles,
  pickFolder,
  refreshFiles,
  removeFile,
  takeDropped,
  useFileDrop,
  useFilePaste,
  useMaterials,
  type PdfState,
} from '@/lib/app/materials';
import { createPack, type Material, type Settings } from '@/lib/app/native';
import { useSettings } from '@/lib/app/settings';
import { useImportCount } from '@/lib/app/useImportCount';
import { languageRefOf } from '@/lib/pack/language';
import { guessRole, guessTitle, languageHint, type SourceRole } from '@/lib/pack/materials';
import { AMOUNT_ANSWERS, SOURCE_ROLES } from '@/lib/pack/schema';
import { makePack } from '@/lib/runner/start';
import { asApiError } from '@/lib/store/errors';
import { filePack } from '@/lib/store/folders';
import { listSubjects } from '@/lib/store/packs';

/** What the user chose. Anything not in here follows Settings or a guess. */
type Draft = {
  title?: string;
  subject?: string;
  language?: string;
  terms?: string | null;
  depth?: Settings['depth'];
  amount?: Settings['exerciseAmount'];
  guide?: boolean;
  exercises?: boolean;
  examDate?: string;
  wishes?: string;
  /** By file id. */
  roles: Record<number, SourceRole>;
};

const EMPTY: Draft = { roles: {} };
let kept = EMPTY;

function pagesText(file: Material, pdf: PdfState | undefined): string | null {
  const count = typeof pdf === 'object' ? pdf.pages : file.pages;
  if (count === null) return null;
  const unit = file.kind === 'pptx' ? 'slide' : 'page';
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function FileRow({
  file,
  pdf,
  role,
  onRole,
  disabled,
}: {
  file: Material;
  pdf: PdfState | undefined;
  role: SourceRole;
  onRole: (role: SourceRole) => void;
  disabled: boolean;
}) {
  const facts = [formatSize(file.size), pagesText(file, pdf)].filter(Boolean).join(' · ');
  return (
    <li className="np-file" data-flip={file.id}>
      <span className="np-file__text">
        <span className="np-file__name">{file.name}</span>
        <span className="np-file__facts">
          {facts}
          {pdf === 'locked' && <span className="rt-rust"> · needs a password, so Claude can&apos;t read it</span>}
          {pdf === 'unreadable' && <span className="rt-rust"> · may be damaged</span>}
        </span>
      </span>
      <select
        className="np-role"
        aria-label={`What ${file.name} is`}
        value={role}
        disabled={disabled}
        onChange={(e) => onRole(e.target.value as SourceRole)}
      >
        {SOURCE_ROLES.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="np-remove"
        aria-label={`Remove ${file.name}`}
        title="Remove"
        disabled={disabled}
        onClick={() => void removeFile(file.id)}
      >
        <IconClose />
      </button>
    </li>
  );
}

function Form({ settings }: { settings: Settings }) {
  const navigate = useNavigate();
  const folder = folderIn(useSearchParams()[0]);
  const id = useId();
  const { files, pdfs, problems, adding, tree } = useMaterials();
  const imports = useImportCount();
  const [draft, setDraft] = useState(kept);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [making, setMaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dragging = useFileDrop(() => !making && void takeDropped());
  useFilePaste(!making);
  const list = useRef<HTMLUListElement>(null);
  useFlip(list);

  useEffect(() => {
    // After a reload of the page; otherwise it is the list we have.
    refreshFiles().catch(() => {});
    listSubjects().then(setSubjects).catch(() => {});
  }, []);

  function change(changes: Partial<Draft>) {
    kept = { ...kept, ...changes };
    setDraft(kept);
    setError(null);
  }

  const roleOf = (f: Material) => draft.roles[f.id] ?? guessRole(f.name);
  const title = draft.title ?? guessTitle(files.map((f) => ({ name: f.name, role: roleOf(f) })).filter((f) => f.role !== 'context'));
  const language = draft.language ?? settings.packLanguage;
  const chosenTerms = draft.terms === undefined ? settings.termsLanguage : draft.terms;
  const terms = chosenTerms === language ? null : chosenTerms;
  const guide = draft.guide ?? true;
  const exercises = draft.exercises ?? true;
  const samples = files.map((f) => {
    const pdf = pdfs[f.id];
    return typeof pdf === 'object' ? pdf.sample : f.sample;
  });
  const hint = languageHint(samples, language);

  const todo =
    files.length === 0
      ? 'Add at least one file.'
      : files.every((f) => roleOf(f) === 'context')
        ? 'Add at least one file that isn’t only context.'
      : !title.trim()
        ? 'Give the pack a title.'
        : !guide && !exercises
          ? 'Choose the study guide, the exercises or both.'
          : null;

  async function make() {
    setMaking(true);
    setError(null);
    try {
      const made = await createPack({
        title,
        subject: draft.subject ?? '',
        language: languageRefOf(language),
        termsLanguage: terms ? languageRefOf(terms) : null,
        depth: draft.depth ?? settings.depth,
        exerciseAmount: draft.amount ?? settings.exerciseAmount,
        outputs: { guide, exercises },
        wishes: draft.wishes ?? '',
        examDate: draft.examDate || null,
        sources: files.map((f) => ({ id: f.id, role: roleOf(f) })),
      });
      kept = EMPTY;
      // It can be gone by now. The pack is then in none.
      if (folder !== null) await filePack(made, folder).catch(() => {});
      // The pack is there even when this fails; its screen can start it too.
      await makePack(made).catch(() => {});
      await refreshFiles().catch(() => {});
      startTransition(() => {
        addTransitionType('nav-forward');
        // Back goes to the library, not to an empty form.
        void navigate(`/packs/${made}`, { replace: true });
      });
    } catch (err) {
      setError(asApiError(err, 'Could not make the pack.').message);
      setMaking(false);
    }
  }

  return (
    <form
      className="np-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!todo && !making && !adding) void make();
      }}
    >
      <section className="pp-panel">
        <div className="pp-panel__title">materials</div>
        {files.length > 0 && (
          <ul ref={list} className="np-files">
            {files.map((f) => (
              <FileRow
                key={f.id}
                file={f}
                pdf={pdfs[f.id]}
                role={roleOf(f)}
                onRole={(role) => change({ roles: { ...draft.roles, [f.id]: role } })}
                disabled={making}
              />
            ))}
          </ul>
        )}
        <div className={`np-drop${dragging ? ' is-over' : ''}${files.length ? ' is-small' : ''}`}>
          <p>{dragging ? 'Drop them anywhere' : 'Drop or paste learning objectives, solutions, handouts or notes here'}</p>
          <div className="rt-btnrow">
            <button type="button" className="rt-btn rt-btn--sm" disabled={adding || making} onClick={() => void pickFiles()}>
              <IconPlus />
              {adding ? 'Adding…' : 'Add files'}
            </button>
            <button type="button" className="rt-btn rt-btn--sm" disabled={adding || making} onClick={() => void pickFolder()}>
              <IconPlus />
              Add folder
            </button>
            <OpenWebsite button>From a website</OpenWebsite>
          </div>
          <p className="rt-small">PDF, pictures, text, Word and PowerPoint. You can also drop folders and ZIP files.</p>
          {files.length > 0 && (
            <p className="rt-small">
              Set an old exam or a summary to “context”: Claude then only uses it for the level and what matters.
            </p>
          )}
          {imports > 0 && (
            <p className="rt-small">
              <Link href="/packs/imports">
                {imports === 1 ? '1 file from websites is' : `${imports} files from websites are`} in Web imports
              </Link>
            </p>
          )}
        </div>
        {tree.length > 0 && <FileTree key={tree[0].id} entries={tree} staged={files.length} disabled={adding || making} />}
        <Presence when={problems.length > 0 && problems} motion="fold">
          {(shown) => (
            <div className="rt-note rt-note--warn np-problems" role="status">
              {shown.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          )}
        </Presence>
      </section>

      <section className="pp-panel np-two">
        <label className="rt-field">
          <span className="rt-field__label">title</span>
          <input
            className="rt-input"
            maxLength={200}
            placeholder="e.g. Insurance"
            value={title}
            onChange={(e) => change({ title: e.target.value })}
          />
        </label>
        <label className="rt-field">
          <span className="rt-field__label">subject</span>
          <input
            className="rt-input"
            maxLength={100}
            list={`${id}-subjects`}
            placeholder="e.g. W&G"
            value={draft.subject ?? ''}
            onChange={(e) => change({ subject: e.target.value })}
          />
          <datalist id={`${id}-subjects`}>
            {subjects.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
      </section>

      <section className="pp-panel">
        <div className="pp-panel__head">
          <div className="pp-panel__title">language</div>
          <LanguageStamp language={language} terms={terms} />
        </div>
        <div className="np-two">
          <label className="rt-field">
            <span className="rt-field__label">write the pack in</span>
            <LanguageSelect label="Write the pack in" value={language} onChange={(v) => change({ language: v })} />
          </label>
          <label className="rt-field">
            <span className="rt-field__label">technical terms also in</span>
            <TermsSelect
              label="Technical terms also in"
              value={terms}
              without={language}
              onChange={(v) => change({ terms: v })}
            />
          </label>
        </div>
        <Presence when={hint} motion="fold">
          {(text) => (
            <p className="np-hint" role="status">
              {text}
            </p>
          )}
        </Presence>
      </section>

      <section className="pp-panel">
        <div className="pp-panel__title">what to make</div>
        <div className="np-checks">
          <label className="np-check">
            <input type="checkbox" checked={guide} onChange={(e) => change({ guide: e.target.checked })} />
            Study guide
          </label>
          <label className="np-check">
            <input type="checkbox" checked={exercises} onChange={(e) => change({ exercises: e.target.checked })} />
            Exercises
          </label>
        </div>
        <div className="np-choices">
          <div className="rt-field">
            <span className="rt-field__label">depth</span>
            <Choice
              label="Depth"
              value={draft.depth ?? settings.depth}
              onChange={(depth) => change({ depth })}
              options={[
                ['compact', 'compact'],
                ['normal', 'normal'],
                ['thorough', 'thorough'],
              ]}
            />
          </div>
          {exercises && (
            <div className="rt-field fx-appear">
              <span className="rt-field__label">number of exercises</span>
              <Choice
                label="Number of exercises"
                value={draft.amount ?? settings.exerciseAmount}
                onChange={(amount) => change({ amount })}
                options={[
                  ['fewer', 'fewer'],
                  ['normal', 'normal'],
                  ['more', 'more'],
                ]}
              />
              <p className="rt-small">about {AMOUNT_ANSWERS[draft.amount ?? settings.exerciseAmount]} answers to give</p>
            </div>
          )}
          <DateField
            label="exam date"
            value={draft.examDate ?? ''}
            onChange={(examDate) => change({ examDate })}
          />
        </div>
        <label className="rt-field">
          <span className="rt-field__label">
            wishes <span className="rt-small">optional, in any language</span>
          </span>
          <textarea
            className="rt-input np-wishes"
            rows={3}
            maxLength={4000}
            placeholder="e.g. not too detailed, focus on calculations, exam is in English"
            value={draft.wishes ?? ''}
            onChange={(e) => change({ wishes: e.target.value })}
          />
        </label>
      </section>

      <Presence when={error} motion="fold">
        {(text) => (
          <div className="rt-note rt-note--err" role="alert">
            {text}
          </div>
        )}
      </Presence>
      <div className="np-foot">
        {todo && <span className="rt-small">{todo}</span>}
        <button type="submit" className="rt-btn rt-btn--primary" disabled={todo !== null || making || adding}>
          {making ? 'making…' : 'make pack'}
        </button>
      </div>
    </form>
  );
}

export function NewPack() {
  const { settings } = useSettings();
  return (
    <main className="rt-boot np">
      <Link href={libraryHref()} className="rt-backlink">
        <IconChevronLeft />
        Packs
      </Link>
      <div className="rt-pagehead pp-pagehead">
        <h1>new pack</h1>
      </div>
      {settings ? <Form settings={settings} /> : <div className="pp-skel" style={{ height: 200 }} />}
    </main>
  );
}
