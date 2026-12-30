// Every file of a pack, by folder, and a look into the one picked. They can be
// dragged out of the window.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { JsonTree } from '@/components/JsonTree';
import { PdfView } from '@/components/PdfView';
import { pressFile } from '@/lib/app/fileDrag';
import { decodeText, groupFiles, imageType, isExportedPage, isOpenable, MAX_TEXT, previewOf, shownFile } from '@/lib/app/files';
import { formatSize, formatWhen } from '@/lib/app/format';
import {
  openExport,
  openFile,
  readPackFile,
  revealInFolder,
  saveChatPdf,
  saveFileCopy,
  type PackEntry,
} from '@/lib/app/native';
import { renderGuide } from '@/lib/pack/markdown';
import { asApiError } from '@/lib/store/errors';

import { followAnchor } from './Guide';

function Picture({ data, path, onShown }: { data: ArrayBuffer; path: string; onShown: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = URL.createObjectURL(new Blob([data], { type: imageType(path) }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [data, path]);
  return url && <img className="fl-image" src={url} alt="" onLoad={onShown} onError={onShown} />;
}

function Markdown({ text, language }: { text: string; language: string }) {
  const html = useMemo(() => ({ __html: renderGuide(text, language).map((s) => s.html).join('') }), [text, language]);
  return <div className="guide" onClick={followAnchor} dangerouslySetInnerHTML={html} />;
}

function Json({ text }: { text: string }) {
  const parsed = useMemo(() => {
    try {
      return { value: JSON.parse(text) as unknown };
    } catch {
      return null;
    }
  }, [text]);
  // Half written, or with a mistake: as it is.
  return parsed ? <JsonTree value={parsed.value} /> : <pre className="fl-text">{text}</pre>;
}

/** Of a PDF. */
type PageProps = { page: number; onPage: (page: number) => void };

type ContentProps = PageProps & {
  path: string;
  data: ArrayBuffer;
  language: string;
  zoom: number;
  /** It has its height. */
  onShown: () => void;
};

function Content({ path, data, language, zoom, page, onPage, onShown }: ContentProps) {
  const kind = previewOf(path);
  const text = useMemo(() => (kind === 'pdf' || kind === 'image' ? '' : decodeText(data)), [kind, data]);
  useLayoutEffect(() => {
    if (kind !== 'pdf' && kind !== 'image') onShown();
  }, [kind, onShown]);
  switch (kind) {
    case 'pdf':
      return <PdfView data={data} zoom={zoom} page={page} onPage={onPage} onShown={onShown} />;
    case 'image':
      return <Picture data={data} path={path} onShown={onShown} />;
    case 'markdown':
      return <Markdown text={text} language={language} />;
    case 'json':
      return <Json text={text} />;
    default:
      return <pre className="fl-text">{text}</pre>;
  }
}

type PreviewProps = PageProps & {
  packId: string;
  file: PackEntry;
  language: string;
  zoom: number;
  onError: (message: string | null) => void;
  onShown: () => void;
};

function Preview({ packId, file, language, zoom, page, onPage, onError, onShown }: PreviewProps) {
  const { path, size, modified } = file;
  const kind = previewOf(path);
  const tooLong = kind !== 'pdf' && kind !== 'image' && size > MAX_TEXT;
  const readable = kind !== null && !tooLong;
  const [data, setData] = useState<ArrayBuffer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setProblem(null);
    if (!readable) return;
    readPackFile(packId, path)
      .then((bytes) => current && setData(bytes))
      .catch((err) => current && setProblem(asApiError(err, 'Could not read this file.').message));
    return () => {
      current = false;
    };
    // `modified`: it was written again.
  }, [packId, path, modified, readable]);

  // A message instead of the file.
  useLayoutEffect(() => {
    if (problem || !readable) onShown();
  }, [problem, readable, onShown]);

  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const perform = (action: Promise<void>) => {
    onError(null);
    action.catch((err) => onError(asApiError(err).message));
  };

  /** Saving takes a while (a PDF is printed) and says how it went. */
  const save = async (work: () => Promise<string | null>) => {
    onError(null);
    setSaid(null);
    setBusy(true);
    try {
      setSaid(await work());
    } catch (err) {
      onError(asApiError(err, 'It could not be saved.').message);
    }
    setBusy(false);
  };

  const name = path.split('/').pop() ?? path;
  const asPdf = () =>
    save(async () => {
      const saved = await saveChatPdf(packId, name, decodeText(data!), language);
      return saved ? `Saved as ${saved}.` : 'Choose PDF in the print window.';
    });
  const copy = () => save(async () => ((await saveFileCopy(packId, path)) ? 'Saved.' : null));

  return (
    <section className="pp-panel fl-preview" aria-label={path}>
      <div className="fl-head">
        <div className="fl-head__text">
          <h2 className="fl-head__name">{path}</h2>
          <div className="fl-facts">
            {formatSize(size)} · {formatWhen(new Date(modified))}
          </div>
        </div>
        {isExportedPage(path) && (
          <button type="button" className="rt-btn rt-btn--sm" onClick={() => perform(openExport(packId, path))}>
            open in browser
          </button>
        )}
        {isOpenable(path) && (
          <button type="button" className="rt-btn rt-btn--sm" onClick={() => perform(openFile(packId, path))}>
            open
          </button>
        )}
        {kind === 'markdown' && (
          <button type="button" className="rt-btn rt-btn--sm" disabled={busy || !data} onClick={() => void asPdf()}>
            save as PDF
          </button>
        )}
        <button type="button" className="rt-btn rt-btn--sm" disabled={busy} onClick={() => void copy()}>
          save a copy…
        </button>
        <button type="button" className="rt-btn rt-btn--sm" onClick={() => perform(revealInFolder(packId, path))}>
          show in folder
        </button>
      </div>
      {said && (
        <p className="fl-facts" role="status">
          {said}
        </p>
      )}
      {problem ? (
        <div className="rt-empty">{problem}</div>
      ) : !readable ? (
        <div className="rt-empty">
          {tooLong ? 'This file is too large to show here.' : 'Prep can’t show this kind of file.'}
        </div>
      ) : data ? (
        <div className={`fl-content${kind === 'pdf' ? '' : ' is-zoomed'}`}>
          <Content
            path={path}
            data={data}
            language={language}
            zoom={zoom}
            page={page}
            onPage={onPage}
            onShown={onShown}
          />
        </div>
      ) : (
        <div className="pp-skel pp-loading" style={{ height: 200 }} />
      )}
    </section>
  );
}

/** Where the list sticks: `top` of `.fl-list` in pack.css. */
const STICKS_AT = 14;

type Props = PageProps & {
  packId: string;
  files: PackEntry[];
  language: string;
  /** Percent. */
  zoom: number;
  /** When the run going on started, in milliseconds: files written since get a dot. */
  since: number | null;
  picked: string | null;
  onPick: (path: string) => void;
  onError: (message: string | null) => void;
};

export function Files({ packId, files, language, zoom, since, picked, onPick, page, onPage, onError }: Props) {
  const groups = groupFiles(files);
  const file = shownFile(files, picked);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);

  // Until the next file is there the page keeps its height. Shorter for a
  // moment, the browser would scroll it up, and the list with it.
  const pick = (path: string) => {
    const el = box.current;
    if (el && path !== file?.path) {
      // One read halfway down is left at its beginning, where the list sticks.
      const past = STICKS_AT - el.getBoundingClientRect().top;
      el.style.minHeight = `${el.offsetHeight}px`;
      if (past > 0 && list.current && getComputedStyle(list.current).position === 'sticky') {
        window.scrollBy({ top: -past, behavior: 'instant' });
      }
    }
    onPick(path);
  };
  const shown = useCallback(() => {
    const el = box.current;
    if (!el?.style.minHeight) return;
    // Room for a short one to stay where the page is now.
    const below = document.documentElement.scrollHeight - (el.getBoundingClientRect().bottom + window.scrollY);
    const needed = window.innerHeight - below - el.getBoundingClientRect().top;
    el.style.minHeight = window.scrollY > 0 ? `${Math.ceil(needed)}px` : '';
  }, []);

  if (!file) return <div className="rt-empty">This pack has no files.</div>;
  return (
    <div ref={box} className="fl">
      <nav ref={list} className="fl-list" aria-label="Files">
        {groups.map((group) => (
          <div key={group.title} className="fl-group">
            <div className="rt-label">{group.title}</div>
            {group.files.map((f) => {
              const fresh = since !== null && f.modified >= since;
              return (
                <button
                  key={f.path}
                  type="button"
                  className={`fl-file${f.path === file.path ? ' is-current' : ''}`}
                  aria-current={f.path === file.path ? 'true' : undefined}
                  title={`${f.path}\n\nOpen it, or drag it onto the desktop or another app`}
                  onClick={() => pick(f.path)}
                  onPointerDown={(e) =>
                    pressFile(e, packId, f.path, (err) => onError(asApiError(err, 'Could not drag the file out.').message))
                  }
                >
                  <span className="fl-file__name">{f.name}</span>
                  {fresh && <span className="fl-dot" role="img" aria-label="new" title="Written in this run" />}
                  <span className="fl-file__size">{formatSize(f.size)}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <Preview
        key={file.path}
        packId={packId}
        file={file}
        language={language}
        zoom={zoom}
        page={page}
        onPage={onPage}
        onError={onError}
        onShown={shown}
      />
    </div>
  );
}
