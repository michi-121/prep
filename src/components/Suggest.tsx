// A text field with suggestions under it, in the app's own look (controls.css,
// .sug). The browser's own <datalist> can't be styled. What is typed always
// counts; a suggestion only fills it in. The same file in Flashcards and Prep.

import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type Ref } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> & {
  value: string;
  onValue: (value: string) => void;
  options: readonly string[];
  ref?: Ref<HTMLInputElement>;
};

export function Suggest({ value, onValue, options, onKeyDown, onBlur, onClick, ...rest }: Props) {
  const [open, setOpen] = useState(false);
  /** Typed since it opened: only then does the text narrow the list. */
  const [typed, setTyped] = useState(false);
  const [at, setAt] = useState(-1);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  const words = value.trim().toLowerCase();
  const shown = typed && words ? options.filter((o) => o.toLowerCase().includes(words) && o !== value) : options;
  const up = open && shown.length > 0;

  useEffect(() => {
    const el = list.current;
    const field = el?.previousElementSibling;
    if (!up || !el || !field) return;
    const r = field.getBoundingClientRect();
    const below = innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const over = below < 150 && above > below;
    el.classList.toggle('is-up', over);
    el.style.left = `${r.left}px`;
    el.style.width = `${r.width}px`;
    el.style.maxHeight = `${Math.min(260, over ? above : below)}px`;
    el.style.top = over ? 'auto' : `${r.bottom + 5}px`;
    el.style.bottom = over ? `${innerHeight - r.top + 5}px` : 'auto';
    el.showPopover?.();
    // It stands still while the page moves, so it goes.
    const away = (e: Event) => {
      if (!el.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('scroll', away, true);
    window.addEventListener('resize', away);
    return () => {
      window.removeEventListener('scroll', away, true);
      window.removeEventListener('resize', away);
    };
  }, [up]);

  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const show = (narrow: boolean) => {
    setOpen(true);
    setTyped(narrow);
    setAt(-1);
  };
  const pick = (option: string) => {
    onValue(option);
    setOpen(false);
  };

  return (
    <>
      <input
        {...rest}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={up}
        aria-controls={up ? id : undefined}
        aria-activedescendant={up && at >= 0 ? `${id}-${at}` : undefined}
        onChange={(e) => {
          onValue(e.target.value);
          show(true);
        }}
        onClick={(e) => {
          onClick?.(e);
          if (!up) show(false);
        }}
        onBlur={(e) => {
          setOpen(false);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!up) show(false);
            else setAt((at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + shown.length) % shown.length);
          } else if (up && e.key === 'Enter' && at >= 0) {
            e.preventDefault();
            e.stopPropagation();
            pick(shown[at]);
          } else if (up && e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          } else onKeyDown?.(e);
        }}
      />
      {up && (
        // In a <label> a click would go on to the field; a press would take its focus.
        <ul
          ref={list}
          id={id}
          className="sug fx-drop"
          popover="manual"
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {shown.map((option, i) => (
            <li key={option} id={`${id}-${i}`} role="option" aria-selected={i === at} onClick={() => pick(option)}>
              {option}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
