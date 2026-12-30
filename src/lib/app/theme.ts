// Light / dark / system, plus eye comfort, the colorway and how much things
// move — the app's look, chosen in Settings and shared by every window. The CSS
// keys off data-theme, data-eye, data-colorway and data-motion on <html>
// (styles/tokens.css, styles/motion.css).
//
// The CSP allows no inline script, so there is no head script: main.tsx and
// overlay.tsx call applyCachedTheme() before React renders, from a copy of the
// last choice kept in localStorage, and the real settings confirm it a moment
// later.

import { invoke } from '@tauri-apps/api/core';

import { COLORWAYS, type Colorway, type MotionChoice, type ThemeChoice } from './native';

const CACHE = 'prep:theme';
const DARK = '(prefers-color-scheme: dark)';

type Look = { theme: ThemeChoice; eye: boolean; motion: MotionChoice; colorway: Colorway };
let current: Look = { theme: 'system', eye: false, motion: 'full', colorway: COLORWAYS[0] };
let watching = false;

/** The Windows title bar in the page's background (src-tauri/src/titlebar.rs); nothing on a window without one. */
function tintTitleBar() {
  const paper = getComputedStyle(document.documentElement).getPropertyValue('--rt-paper').trim();
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(paper);
  if (!hex) return;
  invoke('tint_title_bar', { color: hex.slice(1).map((c) => parseInt(c, 16)) }).catch(() => {
    /* the bar stays as it was */
  });
}

function stamp() {
  const resolved =
    current.theme === 'system' ? (window.matchMedia(DARK).matches ? 'dark' : 'light') : current.theme;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  if (current.eye) root.setAttribute('data-eye', 'on');
  else root.removeAttribute('data-eye');
  // The default is the plain token sets, with no attribute.
  if (current.colorway === COLORWAYS[0]) root.removeAttribute('data-colorway');
  else root.setAttribute('data-colorway', current.colorway);
  if (current.motion === 'full') root.removeAttribute('data-motion');
  else root.setAttribute('data-motion', current.motion);
  tintTitleBar();
}

export function applyTheme(
  theme: ThemeChoice,
  eye: boolean,
  motion: MotionChoice = 'full',
  colorway: Colorway = COLORWAYS[0],
): void {
  current = { theme, eye, motion, colorway };
  stamp();
  try {
    localStorage.setItem(CACHE, JSON.stringify(current));
  } catch {
    /* storage unavailable: the settings call repaints anyway */
  }
  if (!watching) {
    watching = true;
    // Also with a theme of one's own: Windows paints the title bar anew.
    window.matchMedia(DARK).addEventListener('change', stamp);
  }
}

export function applyCachedTheme(): void {
  try {
    const raw = localStorage.getItem(CACHE);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Look>;
      applyTheme(
        v.theme === 'light' || v.theme === 'dark' ? v.theme : 'system',
        v.eye === true,
        v.motion === 'calm' || v.motion === 'off' ? v.motion : 'full',
        COLORWAYS.find((c) => c === v.colorway) ?? COLORWAYS[0],
      );
      return;
    }
  } catch {
    /* fall through */
  }
  applyTheme('system', false);
}

/** What the screens may animate right now: the setting, and the system's
 * "reduce motion" on top of it (which counts as off). */
export function motionLevel(): MotionChoice {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'off';
  return current.motion;
}
