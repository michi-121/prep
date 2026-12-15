// The page a guide is printed from, in a hidden window (src-tauri/src/print.rs).
// Always light. No requestAnimationFrame here: hidden windows get no frames.

import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/400-italic.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-sans/600-italic.css';
import './styles/tokens.css';
import './styles/preflight.css';
import './styles/guide.css';
import './styles/print.css';

import { COLORWAYS, printPage, printReady } from './lib/app/native';
import { renderGuide } from './lib/pack/markdown';
import { asApiError } from './lib/store/errors';

const FACES = ['400', '500', '600', 'italic 400', 'italic 600'].map((face) => `${face} 10pt "IBM Plex Sans"`);

/** A text as a CSS string. */
const cssString = (text: string) =>
  `"${text.replace(/["\\]/g, '\\$&').replace(/[\n\r\f\0]/g, ' ')}"`;

/** "Title · page n / m". Through the CSSOM: the CSP has no say there. */
function addFooter(title: string): void {
  const last = document.styleSheets[document.styleSheets.length - 1];
  const style = 'font: 8pt "IBM Plex Sans", sans-serif; color: #5d5850;';
  last.insertRule(
    `@page { @bottom-left { content: ${cssString(title)}; ${style} }
             @bottom-right { content: counter(page) " / " counter(pages); ${style} } }`,
    last.cssRules.length,
  );
}

async function show(): Promise<void> {
  const { title, subject, language, guide, colorway } = await printPage();
  document.title = title;
  // The app's colours (theme.ts); plum is the plain tokens.
  if (colorway !== COLORWAYS[0] && (COLORWAYS as readonly string[]).includes(colorway)) {
    document.documentElement.setAttribute('data-colorway', colorway);
  }
  if (language !== 'auto') document.documentElement.lang = language;
  document.getElementById('guide')!.innerHTML = renderGuide(guide, language)
    .map((s) => `<section>${s.html}</section>`)
    .join('');
  addFooter(subject ? `${title} · ${subject}` : title);
  // With the text, so every part of a face it needs is there.
  await Promise.all(FACES.map((face) => document.fonts.load(face, guide)));
  await document.fonts.ready;
}

show().then(
  () => printReady(null),
  (err) => printReady(asApiError(err, 'The guide could not be laid out.').message),
);
