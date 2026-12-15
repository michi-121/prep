// The exercises as one HTML file that works offline: the engine, its styles
// and the pack's exercises, all inside it.

import engine from '@/engine/dist/engine.iife.js?raw';
import type { PageData } from '@/engine/standalone';
import { staticExercises } from '@/engine/static';
import { COLORWAYS } from '@/lib/app/native';
import exercises from '@/styles/exercises.css?raw';
import preflight from '@/styles/preflight.css?raw';
import standalone from '@/styles/standalone.css?raw';
import tokens from '@/styles/tokens.css?raw';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => ENTITIES[c]);

/** JSON that can't end the script it is in, or start a comment there. */
export const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

/** The same for code, where a "<" may be an operator: only in what HTML looks for. */
export const scriptCode = (code: string) => code.replace(/<(?=!--|\/?script)/gi, '\\x3C');

/** Nothing from outside, whatever is in the pack. */
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

export function exercisesHtml(data: PageData): string {
  const lang = data.language === 'auto' ? '' : ` lang="${escapeHtml(data.language)}"`;
  // The app's colours (theme.ts); plum is the plain tokens.
  const colorway = COLORWAYS.find((c) => c !== COLORWAYS[0] && c === data.colorway);
  const look = colorway ? ` data-colorway="${colorway}"` : '';
  // The comment is for apps that show the file as text.
  return `<!doctype html>
<!-- Open this file in a web browser (Safari, Chrome, Firefox, Edge) to practise. -->
<html${lang}${look}>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(data.file.title)}</title>
<style>
${[tokens, preflight, exercises, standalone].join('\n')}
</style>
</head>
<body>
${staticExercises(data)}
<script type="application/json" id="prep-data">${scriptJson(data)}</script>
<script>${scriptCode(engine)}</script>
</body>
</html>
`;
}
