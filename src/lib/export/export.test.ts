// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';

import { describe, expect, it, vi } from 'vitest';

import { fillCard } from '@/engine/testFill';
import { maxPoints, solution } from '@/lib/pack/grade';
import { settledLanguage } from '@/lib/pack/language';
import { exercisesSchema, glossarySchema } from '@/lib/pack/schema';

import { flashcardsFile } from './cards';
import { exercisesHtml, scriptCode, scriptJson } from './html';

const read = (name: string) => JSON.parse(readFileSync(`fixtures/bicycles/out/${name}`, 'utf8'));
const file = exercisesSchema.parse(read('exercises.json'));
const all = file.sections.flatMap((s) => s.exercises);
const points = all.reduce((n, ex) => n + maxPoints(ex), 0);

/** The page's scripts, as a browser finds them: each ends at the first "</script". */
const scriptsOf = (html: string) =>
  [...html.matchAll(/<script(?: type="application\/json" id="prep-data")?>([\s\S]*?)<\/script/gi)].map((m) => m[1]);

/** Runs an exported page in this one. */
function open(html: string) {
  const [data, code] = scriptsOf(html);
  const holder = document.createElement('script');
  holder.type = 'application/json';
  holder.id = 'prep-data';
  holder.textContent = data;
  document.body.replaceChildren(holder);
  new Function(code)();
}

const $ = (sel: string, from: ParentNode = document) => from.querySelector<HTMLElement>(sel)!;
const card = (id: string) => $(`[data-ex="${id}"]`);

describe('the exported HTML', () => {
  it('gives every exercise of the fixture full marks with its solution', () => {
    open(exercisesHtml({ file, language: 'de-CH', shuffle: true }));
    expect($('h1').textContent).toBe(file.title);
    for (const ex of all) {
      if (ex.kind === 'open') {
        $('[data-do="solution"]', card(ex.id)).click();
        $('[data-grade="2"]', card(ex.id)).click();
      } else {
        fillCard(card(ex.id), ex, solution(ex));
        $('[data-do="check"]', card(ex.id)).click();
      }
      const max = maxPoints(ex);
      expect($('.ex-result', card(ex.id)).textContent, ex.id).toBe(`${max} / ${max} richtig`);
    }
    expect(points).toBeGreaterThan(0);
    expect($('.ex-meter__fill').style.width).toBe('100%');
  });

  it('resets everything only on the second click', () => {
    vi.useFakeTimers();
    try {
      open(exercisesHtml({ file, language: 'de-CH', shuffle: false }));
      const ex = all.find((e) => e.kind !== 'open')!;
      fillCard(card(ex.id), ex, solution(ex));
      $('[data-do="check"]', card(ex.id)).click();
      const reset = $('[data-do="reset-all"]');
      reset.click();
      expect(reset.textContent).toBe('Wirklich alles? Nochmals klicken');
      vi.advanceTimersByTime(3100);
      expect(reset.textContent).toBe('Alles zurücksetzen');
      expect(card(ex.id).dataset.tone).toBe('right');
      reset.click();
      reset.click();
      expect(card(ex.id).dataset.tone).toBe('none');
    } finally {
      vi.useRealTimers();
    }
  });

  it('needs nothing from outside', () => {
    const html = exercisesHtml({ file, language: 'de-CH', shuffle: true });
    const [styles] = /<style>[\s\S]*?<\/style>/.exec(html)!;
    expect(styles).toContain('.ex-card');
    expect(styles).toContain('--pp-accent:');
    expect(styles).not.toMatch(/@import|url\(/i);
    expect(html.slice(0, html.indexOf('<style>'))).not.toMatch(/<link|<script/i);
    expect(html).toContain("default-src 'none'");
    expect(html).toContain('<html lang="de-CH">');
  });

  it('shows the exercises and their solutions where no script runs', () => {
    const html = exercisesHtml({ file, language: 'en-GB', shuffle: true });
    const page = new DOMParser().parseFromString(html, 'text/html');
    const shown = page.getElementById('prep-static')!;
    expect(shown.querySelectorAll('.ex-card')).toHaveLength(all.length);
    expect(shown.querySelector('.page-note')!.textContent).toContain('open the file in a browser');
    for (const c of shown.querySelectorAll('.ex-card')) {
      const box = c.querySelector<HTMLInputElement>('.ex-reveal')!;
      expect(c.querySelector(`label[for="${box.id}"]`), c.getAttribute('data-ex')!).not.toBeNull();
      expect(c.querySelector('button')).toBeNull();
    }
    expect(html.indexOf('Open this file in a web browser')).toBeLessThan(200);

    const [data, code] = scriptsOf(html);
    const holder = Object.assign(document.createElement('script'), { type: 'application/json', id: 'prep-data' });
    holder.textContent = data;
    document.body.replaceChildren(document.importNode(shown, true), holder);
    new Function(code)();
    expect(document.getElementById('prep-static')).toBeNull();
    expect(document.querySelectorAll('.ex-card')).toHaveLength(all.length);
  });

  it('has the app’s colours', () => {
    expect(exercisesHtml({ file, language: 'de-CH', shuffle: true, colorway: 'lagoon' })).toContain(
      '<html lang="de-CH" data-colorway="lagoon">',
    );
    expect(exercisesHtml({ file, language: 'de-CH', shuffle: true, colorway: 'plum' })).toContain('<html lang="de-CH">');
    expect(exercisesHtml({ file, language: 'de-CH', shuffle: true, colorway: '"><x' })).toContain('<html lang="de-CH">');
  });

  it('keeps text of the pack inside its script', () => {
    const title = '</script><script>alert(1)</script><!--<script> $& "x"';
    const html = exercisesHtml({ file: { ...file, title }, language: 'en-GB', shuffle: false });
    expect(html).not.toContain('<script>alert');
    expect(scriptsOf(html)).toHaveLength(2);
    expect(JSON.parse(scriptsOf(html)[0]).file.title).toBe(title);
    expect(scriptJson('<')).toBe('"\\u003c"');

    const code = 'return ["</script>", "<!--", "<SCRIPT", 1 < 2]';
    expect(scriptCode(code)).not.toMatch(/<\/?script|<!--/i);
    expect(new Function(scriptCode(code))()).toEqual(new Function(code)());
  });
});

describe('the cards for Flashcards', () => {
  it('have the term, its other language and the definition', () => {
    const glossary = glossarySchema.parse(read('glossary.json'));
    const made = JSON.parse(flashcardsFile('Velo', 'W&G', glossary));
    expect(made).toMatchObject({ format: 'flashcards', version: 1 });
    expect(made.sets).toHaveLength(1);
    expect(made.sets[0]).toMatchObject({ title: 'Velo', folder: 'W&G' });
    expect(made.sets[0].cards).toHaveLength(glossary.terms.length);
    expect(made.sets[0].cards[0]).toEqual({ term: 'Rahmen (frame)', definition: glossary.terms[0].definition });
    expect(JSON.parse(flashcardsFile('T', '', glossary)).sets[0].folder).toBeNull();
  });

  it('have a folder name Flashcards takes, however long the subject is', () => {
    const glossary = glossarySchema.parse(read('glossary.json'));
    const folder = (subject: string) => JSON.parse(flashcardsFile('T', subject, glossary)).sets[0].folder;
    expect(folder('x'.repeat(100))).toBe('x'.repeat(60));
    expect(folder(`${'x'.repeat(59)} more`)).toBe('x'.repeat(59));
  });
});

it('settles "auto" by what was written', () => {
  expect(settledLanguage('auto', file)).toBe(file.language);
  expect(settledLanguage('auto', null)).toBe('auto');
  expect(settledLanguage('en-GB', file)).toBe('en-GB');
});
