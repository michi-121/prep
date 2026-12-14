// "Prep has moved": any version after this one is a new app to the system (a
// new identifier, see moving.rs), so it is downloaded once by hand instead of
// installed from here.

import { useEffect, useState } from 'react';

import { latestUpdate, onUpdate } from '@/lib/app/background';
import { startMove, type UpdateInfo } from '@/lib/app/native';
import { asApiError } from '@/lib/store/errors';

/** Starts the move. It ends the app, so `busy` only goes back on a failure. */
export function useMove() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function move() {
    setBusy(true);
    setProblem(null);
    try {
      await startMove();
    } catch (err) {
      setProblem(asApiError(err).message);
      setBusy(false);
    }
  }
  return { busy, problem, move };
}

export function Moving() {
  const [update, setUpdate] = useState<UpdateInfo | null>(latestUpdate());
  const [later, setLater] = useState(false);
  const { busy, problem, move } = useMove();
  useEffect(() => onUpdate(setUpdate), []);
  if (!update?.newer || later) return null;
  return (
    <section className="pp-news" aria-labelledby="pp-moving-title">
      <div className="pp-news__head">
        <div>
          <h2 id="pp-moving-title" className="pp-news__title">
            Prep has moved
          </h2>
          <p className="pp-news__sub">
            Version {update.latest} comes from a new address, so you download it once yourself. Your packs, scores, chats and settings come along, and
            later updates install from the app again.
          </p>
        </div>
        <div className="rt-btnrow">
          <button type="button" className="rt-btn rt-btn--sm" disabled={busy} onClick={() => setLater(true)}>
            later
          </button>
          <button type="button" className="rt-btn rt-btn--sm rt-btn--primary" disabled={busy} onClick={() => void move()}>
            {busy ? 'getting ready…' : `get version ${update.latest}`}
          </button>
        </div>
      </div>
      <p className="rt-small rt-ink-faint" role="status">
        {problem ?? 'This closes Prep, copies your data for the new version and opens the download page.'}
      </p>
    </section>
  );
}
