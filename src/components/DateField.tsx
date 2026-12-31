// A date to pick: a button that says it, and a month to pick it from. As in
// Dash, instead of the browser's own calendar, which has its own look.

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { dayOf, keyMove, monthDays, moveMonth } from '@/lib/app/calendar';
import { examDay, formatDate, localDate } from '@/lib/app/format';

import { IconCalendar, IconChevronLeft, IconChevronRight } from './Icons';
import { Presence } from './motion/Presence';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Of the calendar, with some air: .df__cal in app.css. */
const SIZE = { width: 280, height: 350 };

type Props = {
  label: string;
  /** YYYY-MM-DD, or "" for none. */
  value: string;
  onChange: (date: string) => void;
  /** Opens below the button and makes room for itself, where floating would be cut off. */
  inline?: boolean;
};

export function DateField({ label, value, onChange, inline = false }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const day = examDay(value);
  /** Where there is room for it: above the button, or to its left. */
  const [place, setPlace] = useState({ up: false, end: false });

  function toggle() {
    const at = button.current?.getBoundingClientRect();
    if (at && !open) {
      const { clientWidth, clientHeight } = document.documentElement;
      const below = clientHeight - at.bottom;
      setPlace({ up: below < SIZE.height && at.top > below, end: at.left + SIZE.width > clientWidth });
    }
    setOpen(!open);
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div
      ref={box}
      className="rt-field df"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        // Only this closes, not the dialog it is in.
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onBlur={(e) => {
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <span className="rt-field__label" id={`${id}-label`}>
        {label} <span className="rt-small">{day ? day.text : 'optional'}</span>
      </span>
      <button
        ref={button}
        id={`${id}-button`}
        type="button"
        className={`rt-input df__button${value ? '' : ' is-empty'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-button`}
        onClick={toggle}
      >
        <IconCalendar />
        {day ? formatDate(value) : 'pick a day'}
      </button>
      <Presence when={open} motion={inline ? 'fold' : 'drop'} className={inline ? undefined : `df__float${place.up ? ' is-up' : ''}${place.end ? ' is-end' : ''}`}>
        <Calendar
          label={label}
          value={value}
          onPick={(date) => {
            onChange(date);
            close();
          }}
        />
      </Presence>
    </div>
  );
}

function Calendar({ label, value, onPick }: { label: string; value: string; onPick: (date: string) => void }) {
  const today = localDate();
  /** The day the keys are at; its month is the one shown. */
  const [at, setAt] = useState(() => (dayOf(value) ? value : today));
  /** The side the month came in from; none for the first one. */
  const [from, setFrom] = useState<'left' | 'right'>();
  const grid = useRef<HTMLDivElement>(null);
  /** The focus goes along with the keys, not with the arrow buttons. */
  const follow = useRef(true);

  useEffect(() => {
    if (follow.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
    follow.current = false;
  }, [at]);

  const month = at.slice(0, 7);
  function go(to: string) {
    // Four digits for the year.
    if (!dayOf(to) || to < '1900-01-01') return;
    if (to.slice(0, 7) !== month) setFrom(to > at ? 'right' : 'left');
    setAt(to);
  }

  function onKeyDown(e: KeyboardEvent) {
    const to = keyMove(at, e.key);
    if (!to) return;
    e.preventDefault();
    follow.current = true;
    go(to);
  }

  const title = (dayOf(at) ?? new Date()).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  return (
    <div className="df__cal" role="dialog" aria-label={label}>
      <div className="df__head">
        <button type="button" className="df__turn" aria-label="Previous month" onClick={() => go(moveMonth(at, -1))}>
          <IconChevronLeft />
        </button>
        <span key={month} className="df__month fx-appear" aria-live="polite">
          {title}
        </span>
        <button type="button" className="df__turn" aria-label="Next month" onClick={() => go(moveMonth(at, 1))}>
          <IconChevronRight />
        </button>
      </div>
      <div className="df__week" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w[0]}</span>
        ))}
      </div>
      <div className="df__days">
        <div key={month} ref={grid} className="df__grid" data-from={from} onKeyDown={onKeyDown}>
          {monthDays(at).map((day, i) =>
            day === null ? (
              <span key={i} />
            ) : (
              <button
                key={day}
                type="button"
                className={`df__day${day === value ? ' is-picked' : ''}${day === today ? ' is-today' : ''}${
                  day < today ? ' is-past' : ''
                }`}
                tabIndex={day === at ? 0 : -1}
                aria-label={formatDate(day)}
                aria-pressed={day === value}
                aria-current={day === today ? 'date' : undefined}
                onClick={() => onPick(day)}
              >
                {Number(day.slice(8))}
              </button>
            ),
          )}
        </div>
      </div>
      <div className="df__foot">
        <button type="button" className="df__act" onClick={() => onPick(today)}>
          today
        </button>
        <button type="button" className="df__act is-quiet" disabled={!value} onClick={() => onPick('')}>
          no date
        </button>
      </div>
    </div>
  );
}
