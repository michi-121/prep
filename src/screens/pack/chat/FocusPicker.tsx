// What the next question is about: whatever is on the screen, or a part of
// the pack picked from a list with a search.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import { Presence } from '@/components/motion/Presence';
import { focusGroups, focusKey, focusLabel, WHOLE_PACK, type Focus, type Parts } from '@/lib/chat/context';

type Props = {
  focus: Focus;
  /** It stays, whatever is on the screen. */
  fixed: boolean;
  parts: Parts;
  /** null follows what is on the screen. */
  onPick: (focus: Focus | null) => void;
};

export function FocusPicker({ focus, fixed, parts, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const label = focusLabel(focus);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const pick = (next: Focus | null) => {
    onPick(next);
    close();
  };

  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    const stops = [...(box.current?.querySelectorAll<HTMLElement>('.ct-pick input, .ct-pick__item') ?? [])];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      // Not the panel too.
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      stops[Math.min(Math.max(at + (e.key === 'ArrowDown' ? 1 : -1), 0), stops.length - 1)]?.focus();
    } else if (e.key === 'Enter' && at === 0) {
      // From the search: the first one found.
      e.preventDefault();
      stops[1]?.click();
    }
  };

  const groups = useMemo(() => focusGroups(parts, search), [parts, search]);
  const item = (key: string, text: string, next: Focus | null, current: boolean) => (
    <button
      key={key}
      type="button"
      className={`ct-pick__item${current ? ' is-current' : ''}`}
      aria-current={current ? 'true' : undefined}
      onClick={() => pick(next)}
    >
      {text}
    </button>
  );

  return (
    <div
      ref={box}
      className="ct-focus"
      onKeyDown={onKey}
      onBlur={(e) => {
        // Tabbed out of it.
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={`ct-focus__btn${fixed ? ' is-fixed' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={fixed ? label : `${label} (follows what you look at)`}
        onClick={() => {
          if (open) return close();
          // Not when it closes: the list would change while it goes.
          setSearch('');
          setOpen(true);
        }}
      >
        <span className="ct-focus__about">About</span>
        <span className="ct-focus__label">{label}</span>
        <span className="fx-arrow" aria-hidden="true">
          ▾
        </span>
      </button>
      <button
        type="button"
        className="rt-linkbtn ct-focus__pin"
        title={fixed ? 'Follow what you look at again' : 'Keep this, whatever you look at'}
        onClick={() => onPick(fixed ? null : focus)}
      >
        {fixed ? 'unpin' : 'pin'}
      </button>
      <Presence when={open} motion="drop" className="ct-pick is-up" role="dialog" aria-label="What the question is about">
          <input
            className="rt-input"
            type="search"
            placeholder="Find a section, exercise or file…"
            aria-label="Find a section, exercise or file"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="ct-pick__list">
            {!search.trim() && (
              <>
                {item('follow', 'What I’m looking at', null, !fixed)}
                {item('pack', focusLabel(WHOLE_PACK), WHOLE_PACK, fixed && focus.kind === 'pack')}
              </>
            )}
            {groups.map((g) => (
              <div key={g.title}>
                <div className="rt-label ct-pick__title">{g.title}</div>
                {g.items.map((f) => item(focusKey(f), focusLabel(f), f, fixed && focusKey(f) === focusKey(focus)))}
              </div>
            ))}
            {groups.length === 0 && search.trim() && <p className="ct-note">Nothing found.</p>}
          </div>
      </Presence>
    </div>
  );
}
