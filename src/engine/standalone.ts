// The exported HTML: the same engine, without the app around it. Works
// offline and stores nothing. lib/export/html.ts makes the page it runs in.

import { uiWords } from '@/lib/pack/language';
import type { ExercisesFile } from '@/lib/pack/schema';

import { h } from './dom';
import { Engine } from './engine';

/** What html.ts puts into the page. */
export type PageData = {
  file: ExercisesFile;
  /** The pack's, with "auto" settled. */
  language: string;
  shuffle: boolean;
  /** Settings → look; on <html> already, as data-colorway. */
  colorway?: string;
};

/** How long "Reset all" waits for its second click. */
const SURE_MS = 3000;

function start(): void {
  const data = JSON.parse(document.getElementById('prep-data')?.textContent ?? '') as PageData;
  const words = uiWords(data.language);
  // For viewers without a script (static.ts).
  document.getElementById('prep-static')?.remove();

  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const stamp = () => document.documentElement.setAttribute('data-theme', dark.matches ? 'dark' : 'light');
  stamp();
  dark.addEventListener('change', stamp);

  const root = h('div', { class: 'ex' });
  const reset = h('button', { type: 'button', class: 'ex-btn ex-btn--small', 'data-do': 'reset-all' }, words.resetAll);
  document.body.append(
    h('main', { class: 'page' }, h('header', { class: 'page-head ex' }, h('h1', {}, data.file.title), reset), root),
  );

  const engine = new Engine(root, data.file, {
    language: data.language,
    // Nothing is kept, so every visit may have its own order.
    seed: data.shuffle ? String(Date.now()) : null,
    examMode: false,
    saved: new Map(),
    motion: () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'full'),
  });

  let timer = 0;
  const calm = () => {
    window.clearTimeout(timer);
    timer = 0;
    reset.textContent = words.resetAll;
  };
  reset.addEventListener('click', () => {
    if (timer) {
      calm();
      engine.resetAll();
      return;
    }
    reset.textContent = words.resetSure;
    timer = window.setTimeout(calm, SURE_MS);
  });
}

start();
