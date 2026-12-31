// In-app stand-ins for window.confirm and window.prompt, which WKWebView on
// macOS does not reliably show. `ask.confirm()` / `ask.prompt()` return
// promises; <DialogHost/> (mounted once per window) draws them.

import { useEffect, useRef, useState } from 'react';

import { Suggest } from '@/components/Suggest';
import { Presence } from './motion/Presence';

type ConfirmOptions = {
  danger?: boolean;
  ok?: string;
  cancel?: string;
  /** Enter cancels: the cancel button has the focus. */
  safe?: boolean;
};

type Request =
  | ({ kind: 'confirm'; message: string; resolve: (v: boolean) => void } & ConfirmOptions)
  | { kind: 'prompt'; message: string; initial: string; options: string[]; resolve: (v: string | null) => void };

let show: ((r: Request) => void) | null = null;

export const ask = {
  confirm(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
    return new Promise((resolve) =>
      show ? show({ kind: 'confirm', message, ...opts, resolve }) : resolve(false),
    );
  },
  /** `options` are suggested; anything else can be typed too. */
  prompt(message: string, initial = '', options: string[] = []): Promise<string | null> {
    return new Promise((resolve) =>
      show ? show({ kind: 'prompt', message, initial, options, resolve }) : resolve(null),
    );
  },
};

export function DialogHost() {
  /** null while there is none; the one answered last still shows while it goes. */
  const [req, setReq] = useState<Request | null>(null);
  const [text, setText] = useState('');
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    show = (r) => {
      setReq(r);
      setText(r.kind === 'prompt' ? r.initial : '');
    };
    return () => {
      show = null;
    };
  }, []);

  useEffect(() => {
    if (!req) return;
    if (req.kind === 'prompt') inputRef.current?.select();
    else (req.safe ? cancelRef : okRef).current?.focus();
  }, [req]);

  const close = (ok: boolean) => {
    if (!req) return;
    if (req.kind === 'confirm') req.resolve(ok);
    else req.resolve(ok ? text : null);
    setReq(null);
  };

  return (
    <Presence
      when={req}
      motion="own"
      className="dlg-backdrop"
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && close(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close(false);
        }
      }}
    >
      {(shown) => (
      <div className="dlg rt-panel" role="alertdialog" aria-modal="true" aria-label={shown.message}>
        <p className="dlg__msg">{shown.message}</p>
        {shown.kind === 'prompt' && (
          <>
            <Suggest
              ref={inputRef}
              className="rt-input"
              aria-label={shown.message}
              options={shown.options}
              value={text}
              onValue={setText}
              onKeyDown={(e) => e.key === 'Enter' && close(true)}
            />
          </>
        )}
        <div className="rt-btnrow dlg__actions">
          <button ref={cancelRef} type="button" className="rt-btn rt-btn--sm" onClick={() => close(false)}>
            {(shown.kind === 'confirm' && shown.cancel) || 'cancel'}
          </button>
          <button
            ref={okRef}
            type="button"
            className={`rt-btn rt-btn--sm ${shown.kind === 'confirm' && shown.danger ? 'rt-btn--danger' : 'rt-btn--primary'}`}
            onClick={() => close(true)}
          >
            {shown.kind === 'confirm' ? (shown.ok ?? 'ok') : 'save'}
          </button>
        </div>
      </div>
      )}
    </Presence>
  );
}
