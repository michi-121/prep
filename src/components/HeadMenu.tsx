// A button with a small menu: "Export" and "⋯" of a pack, "⋯" of the library.

import { Fragment, useEffect, useRef, useState } from 'react';

import { Presence } from './motion/Presence';

export type HeadItem = { label: string; hint?: string; danger?: boolean; disabled?: boolean; run: () => void;
  /** A new kind of things begins here. */
  line?: boolean;
};

type Props = {
  /** Its name; the button shows `face` instead when there is one. */
  label: string;
  face?: string;
  items: HeadItem[];
  /** What the button says while it can't be used. */
  busy?: string | false;
  disabled?: boolean;
  /** It opens to the left: the button is at the right edge. */
  end?: boolean;
};

export function HeadMenu({ label, face, items, busy = false, disabled = false, end = false }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const entries = () => [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    entries()[0]?.focus();
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      } else if (e.key === 'Tab') {
        setOpen(false);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const all = entries();
        const at = all.indexOf(document.activeElement as HTMLElement);
        all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={box} className={`xm${end ? ' xm--end' : ''}`}>
      <button
        ref={button}
        type="button"
        className="rt-btn rt-btn--sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={face ? label : undefined}
        title={face ? label : undefined}
        disabled={disabled || !!busy || items.length === 0}
        onClick={() => setOpen(!open)}
      >
        {busy || face || (
          <>
            {label}
            <span className="fx-arrow" aria-hidden="true">
              ▾
            </span>
          </>
        )}
      </button>
      <Presence when={open} motion="drop" className="xm-menu" role="menu" aria-label={label}>
          {items.map((item, i) => (
            <Fragment key={item.label}>
            {item.line && i > 0 && <div className="xm-line" role="separator" />}
            <button
              type="button"
              role="menuitem"
              className={`xm-item${item.danger ? ' is-danger' : ''}`}
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                button.current?.focus();
                item.run();
              }}
            >
              {item.label}
              {item.hint && <span className="xm-item__hint">{item.hint}</span>}
            </button>
            </Fragment>
          ))}
      </Presence>
    </div>
  );
}
