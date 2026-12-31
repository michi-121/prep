// Things that go with an animation. React takes an element away at once, so
// there would be nothing left to animate. This keeps it, showing what it
// showed last, until its exit (motion.css: data-state="out") is over. It
// can't be used any more from the start, so nobody waits for an animation.

import { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from 'react';

import { motionLevel } from '@/lib/app/theme';

type Nothing = null | undefined | false | '' | 0;
/** "still": it was there from the start, or has come in. */
export type PresenceState = 'gone' | 'in' | 'still' | 'out';

/** Longer than any exit: a window that isn't drawn plays none. */
const AT_MOST = 800;

/**
 * Whether to draw something, for `data-state` on the element in `ref`, and
 * what it shows: `now`, or while it goes, what that was last. `appear`: also
 * comes in when it is there from the start.
 */
export function usePresence<T>(
  now: T | Nothing,
  ref: RefObject<HTMLElement | null>,
  appear = false,
): { state: PresenceState; value: T | null } {
  const there = !!now;
  const last = useRef<T | null>(null);
  if (there) last.current = now as T;
  const [state, setState] = useState<PresenceState>(!there ? 'gone' : appear ? 'in' : 'still');
  // While drawing, so there is no frame in between.
  if (there && (state === 'gone' || state === 'out')) setState('in');
  if (!there && (state === 'in' || state === 'still')) setState(motionLevel() === 'off' ? 'gone' : 'out');

  useLayoutEffect(() => {
    if (state !== 'in' && state !== 'out') return;
    let current = true;
    const done = () => {
      if (!current) return;
      current = false;
      setState(state === 'in' ? 'still' : 'gone');
    };
    // Asking for them also starts them. None, as without motion: done at once.
    const playing = ref.current?.getAnimations?.() ?? [];
    void Promise.allSettled(playing.map((a) => a.finished)).then(done);
    const timer = window.setTimeout(done, AT_MOST);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [state, ref]);

  return { state, value: there ? (now as T) : last.current };
}

/**
 * How it comes and goes (motion.css): "pop" for what floats, "fold" makes
 * room for itself, "own" has its own rules for data-state.
 */
type Motion = 'pop' | 'drop' | 'fold' | 'own';

type Props<T> = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
  when: T | Nothing;
  motion: Motion;
  appear?: boolean;
  /** A function gets what `when` was last, also while it goes. */
  children: ReactNode | ((value: T) => ReactNode);
};

export function Presence<T>({ when, motion, appear, children, className = '', ...rest }: Props<T>) {
  const box = useRef<HTMLDivElement>(null);
  const { state, value } = usePresence(when, box, appear);
  if (state === 'gone') return null;
  const content = typeof children === 'function' ? children(value as T) : children;
  return (
    <div
      ref={box}
      {...rest}
      className={`${className} ${motion === 'own' ? '' : `fx-${motion}`}`.trim()}
      data-state={state}
      inert={state === 'out'}
    >
      {motion === 'fold' ? <div className="fx-fold__in">{content}</div> : content}
    </div>
  );
}

/**
 * Lets an element go that its screen takes with it: a copy that can't be used
 * plays its exit. Call it while the element is still there.
 */
export function leaveCopy(el: HTMLElement | null): void {
  if (!el?.parentElement || motionLevel() === 'off') return;
  const copy = el.cloneNode(true) as HTMLElement;
  // A copy starts scrolled to the top.
  const scrolled = [...el.querySelectorAll('*')].map((part) => part.scrollTop);
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.dataset.state = 'out';
  el.parentElement.append(copy);
  copy.querySelectorAll('*').forEach((part, i) => {
    if (scrolled[i] > 0) part.scrollTop = scrolled[i];
  });
  const gone = () => copy.remove();
  void Promise.allSettled(copy.getAnimations().map((a) => a.finished)).then(gone);
  window.setTimeout(gone, AT_MOST);
}
