// A PDF: small pictures of its pages, and the page picked.

import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';

import { LockedPdf, openPdf } from '@/lib/app/pdf';

/** Device pixels: sharp on a large screen, and a poster doesn't fill the memory. */
const MAX_SIDE = 4000;
const THUMB = 76;

type PageProps = { doc: PDFDocumentProxy; page: number; width: number; onShown?: () => void };

function PdfPage({ doc, page, width, onShown }: PageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    let task: RenderTask | null = null;
    setFailed(false);
    void (async () => {
      try {
        const found = await doc.getPage(page);
        if (!current || !canvas.current) return;
        const size = found.getViewport({ scale: 1 });
        const wanted = (width * window.devicePixelRatio) / size.width;
        const viewport = found.getViewport({ scale: Math.min(wanted, MAX_SIDE / Math.max(size.width, size.height)) });
        canvas.current.width = Math.round(viewport.width);
        canvas.current.height = Math.round(viewport.height);
        onShown?.();
        task = found.render({ canvas: canvas.current, viewport });
        await task.promise;
      } catch {
        // Also when it was cancelled, but then nobody is looking any more.
        if (current) {
          setFailed(true);
          onShown?.();
        }
      }
    })();
    return () => {
      current = false;
      task?.cancel();
    };
  }, [doc, page, width, onShown]);

  return (
    <>
      <canvas ref={canvas} className="pdf-canvas" style={{ width }} hidden={failed} role="img" aria-label={`Page ${page}`} />
      {failed && <span className="rt-small">Page {page} can&apos;t be shown.</span>}
    </>
  );
}

/** Drawn once it is scrolled into view: a book has hundreds. */
function Thumb({ doc, page, current, onPick }: { doc: PDFDocumentProxy; page: number; current: boolean; onPick: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!button.current || seen) return;
    const watch = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setSeen(true), {
      rootMargin: '200px',
    });
    watch.observe(button.current);
    return () => watch.disconnect();
  }, [seen]);
  return (
    <button
      ref={button}
      type="button"
      className={`pdf-thumb${current ? ' is-current' : ''}`}
      aria-label={`Page ${page}`}
      aria-current={current ? 'page' : undefined}
      onClick={onPick}
    >
      <span className="pdf-thumb__page">{seen && <PdfPage doc={doc} page={page} width={THUMB} />}</span>
      {page}
    </button>
  );
}

type Props = {
  data: ArrayBuffer;
  /** In percent: at 100 a page is as wide as its place. Pages are drawn at that size, so they stay sharp. */
  zoom: number;
  /** The page to show, from 1. A link may name one the file doesn't have. */
  page: number;
  onPage: (page: number) => void;
  /** It has its height, or can't be shown. */
  onShown?: () => void;
};

export function PdfView({ data, zoom, page: wanted, onPage: setPage, onShown }: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const page = doc ? Math.min(Math.max(wanted, 1), doc.numPages) : wanted;
  const [width, setWidth] = useState(0);
  const main = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    let close = () => {};
    setDoc(null);
    setError(null);
    // pdf.js hands the bytes to its worker, which empties the buffer.
    openPdf(data.slice(0))
      .then((pdf) => {
        if (!current) return pdf.close();
        close = pdf.close;
        setDoc(pdf.doc);
      })
      .catch((err) => {
        if (current) setError(err instanceof LockedPdf ? 'This PDF needs a password.' : 'This PDF can’t be read.');
      });
    return () => {
      current = false;
      close();
    };
  }, [data]);

  useEffect(() => {
    if (!main.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    watch.observe(main.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (error) onShown?.();
  }, [error, onShown]);

  if (error) return <div className="rt-empty">{error}</div>;
  return (
    <div className="pdf">
      {doc && doc.numPages > 1 && (
        <div className="pdf-thumbs">
          {Array.from({ length: doc.numPages }, (_, i) => i + 1).map((n) => (
            <Thumb key={n} doc={doc} page={n} current={n === page} onPick={() => setPage(n)} />
          ))}
        </div>
      )}
      <div ref={main} className="pdf-main">
        {doc && width > 0 ? (
          <div className="pdf-scroll">
            <PdfPage doc={doc} page={page} width={Math.round((width * zoom) / 100)} onShown={onShown} />
          </div>
        ) : (
           <div className="pp-skel" style={{ height: 320 }} />
        )}
        {doc && doc.numPages > 1 && (
          <div className="pdf-nav">
            <button type="button" className="rt-linkbtn" disabled={page === 1} onClick={() => setPage(page - 1)}>
              previous
            </button>
            <span>
              {page} / {doc.numPages}
            </span>
            <button type="button" className="rt-linkbtn" disabled={page === doc.numPages} onClick={() => setPage(page + 1)}>
              next
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
