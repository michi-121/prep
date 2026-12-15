// The exercises for viewers that run no script, like a phone's file preview or
// a mail app: the engine lays them out once, when the page is exported, and
// they go into the page as HTML. "Show solution" is a checkbox there, so the
// solutions open without a script (standalone.css). In a browser the script
// takes all of it away and starts the engine itself.

import { uiWords } from '@/lib/pack/language';

import { h, uid } from './dom';
import { Engine } from './engine';
import type { PageData } from './standalone';

/** What the script takes away. */
export const STATIC_ID = 'prep-static';

export function staticExercises(data: PageData): string {
  const words = uiWords(data.language);
  const root = h('div', { class: 'ex ex-static' });
  new Engine(root, data.file, {
    language: data.language,
    seed: null,
    examMode: false,
    saved: new Map(),
    motion: () => 'off',
  });
  // Score and section buttons need the script.
  root.querySelector('.ex-bar')?.remove();
  for (const card of root.querySelectorAll<HTMLElement>('.ex-card')) {
    const open = card.dataset.kind === 'open';
    const id = uid();
    // Solved, and the checkbox before it all hides the solutions again (standalone.css).
    card.classList.add('is-solved');
    card.removeAttribute('tabindex');
    card.querySelector('.ex-self')?.remove();
    card.prepend(h('input', { type: 'checkbox', class: 'ex-reveal', id, hidden: true }));
    card
      .querySelector('.ex-foot')
      ?.replaceChildren(
        h('label', { class: open ? 'ex-btn ex-btn--main' : 'ex-btn', for: id }, open ? words.model : words.showSolution),
      );
  }
  return h(
    'div',
    { id: STATIC_ID },
    h(
      'main',
      { class: 'page' },
      h('p', { class: 'page-note' }, words.noScript),
      h('header', { class: 'page-head ex' }, h('h1', {}, data.file.title)),
      root,
    ),
  ).outerHTML;
}
