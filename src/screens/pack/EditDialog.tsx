// "Edit details…": a pack's title, subject and exam date. Claude isn't needed
// for it, and the content and scores stay as they are.

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';

import { DateField } from '@/components/DateField';
import { Presence } from '@/components/motion/Presence';
import { tabStops } from '@/lib/app/focus';
import { editPack } from '@/lib/app/native';
import { asApiError } from '@/lib/store/errors';
import { listSubjects, type PackRow } from '@/lib/store/packs';

type Props = { pack: PackRow; open: boolean; onClose: () => void };

export function EditDialog({ pack, open, onClose }: Props) {
  const id = useId();
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [examDate, setExamDate] = useState('');
  const [subjects, setSubjects] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  // As the pack is when it opens. Not again while it is open: that would take
  // away what was typed.
  const now = useRef(pack);
  now.current = pack;
  useEffect(() => {
    if (!open) return;
    setTitle(now.current.title);
    setSubject(now.current.subject);
    setExamDate(now.current.examDate ?? '');
    setError(null);
    listSubjects().then(setSubjects).catch(() => {});
    const before = document.activeElement;
    form.current?.querySelector('input')?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus();
    };
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await editPack(pack.id, { title, subject, examDate: examDate || null });
      onClose();
    } catch (err) {
      setError(asApiError(err, 'The details could not be saved.').message);
    }
    setSaving(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    } else if (e.key === 'Tab' && form.current) {
      const stops = tabStops(form.current);
      const last = e.shiftKey ? stops[0] : stops.at(-1);
      if (document.activeElement !== last) return;
      e.preventDefault();
      (e.shiftKey ? stops.at(-1) : stops[0])?.focus();
    }
  }

  const side = document.getElementById('side');
  if (!side) return null;
  return createPortal(
    <Presence when={open} motion="own" className="dlg-backdrop" role="presentation" onKeyDown={onKeyDown}>
      <form
        ref={form}
        className="dlg dlg--form rt-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        onSubmit={(e) => void submit(e)}
      >
        <h2 id={`${id}-title`} className="dlg__title">
          Edit details
        </h2>
        <label className="rt-field">
          <span className="rt-field__label">title</span>
          <input className="rt-input" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="rt-field">
          <span className="rt-field__label">
            subject <span className="rt-small">optional</span>
          </span>
          <input
            className="rt-input"
            maxLength={100}
            list={`${id}-subjects`}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <datalist id={`${id}-subjects`}>
            {subjects.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </label>
        <DateField label="exam date" value={examDate} onChange={setExamDate} inline />
        <p className="rt-small dlg__info">
          The guide, exercises and scores stay as they are, and so does the folder’s name. To change the language, use
          “Change language…”.
        </p>
        <Presence when={error} motion="fold">
          {(why) => (
            <div className="rt-note rt-note--err" role="alert">
              {why}
            </div>
          )}
        </Presence>
        <div className="rt-btnrow dlg__actions">
          <button type="button" className="rt-btn rt-btn--sm" onClick={onClose}>
            cancel
          </button>
          <button type="submit" className="rt-btn rt-btn--sm rt-btn--primary" disabled={!title.trim() || saving}>
            {saving ? 'saving…' : 'save'}
          </button>
        </div>
      </form>
    </Presence>,
    side,
  );
}
