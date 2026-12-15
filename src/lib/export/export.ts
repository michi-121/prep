// Making a pack's exports (docs/SPEC.md, Exports), from its menu and by
// itself when a pack is ready. Rust decides where they go.

import {
  appInfo,
  exportCards,
  exportHtml,
  exportPdf,
  getSettings,
  readPackOutputs,
  type HtmlPart,
  type Settings,
  type PdfPart,
} from '@/lib/app/native';
import { settledLanguage, uiWords } from '@/lib/pack/language';
import { exercisesSchema, glossarySchema, requestSchema } from '@/lib/pack/schema';
import { readOutput, type RawPack } from '@/lib/pack/validate';
import { getPack, type PackRow } from '@/lib/store/packs';

import { flashcardsFile } from './cards';
import { exercisesHtml } from './html';

type Pack = Pick<PackRow, 'id' | 'title' | 'subject' | 'language'>;

/** What of Settings an exported page depends on. */
export type PageLook = Pick<Settings, 'shuffleOptions' | 'colorway'>;

/** What Rust needs to print the study guide, which it reads itself. */
export function pdfOf(pack: Pack, raw: RawPack): PdfPart {
  const language = settledLanguage(pack.language, readOutput(raw.exercises, exercisesSchema));
  const name = `${pack.title} – ${uiWords(language).guideName}`;
  return { name, title: pack.title, subject: pack.subject, language };
}

/** The exercises as a web page; null without any that can be read. */
export function htmlOf(pack: Pack, raw: RawPack, look: PageLook): HtmlPart | null {
  const file = readOutput(raw.exercises, exercisesSchema);
  if (!file) return null;
  const language = settledLanguage(pack.language, file);
  return {
    name: `${pack.title} – ${uiWords(language).exercisesName}`,
    html: exercisesHtml({ file, language, shuffle: look.shuffleOptions, colorway: look.colorway }),
  };
}

/** Resolves to its place in the pack; null when the system's print panel took over (macOS). */
export function makePdf(pack: Pack, raw: RawPack): Promise<string | null> {
  return exportPdf({ id: pack.id, ...pdfOf(pack, raw) });
}

/** Resolves to its place in the pack. */
export async function makeHtml(pack: Pack, raw: RawPack, look: PageLook): Promise<string> {
  const page = htmlOf(pack, raw, look);
  if (!page) throw new Error('This pack has no exercises that can be exported.');
  return exportHtml(pack.id, page.name, page.html);
}

/** Asks where to; false when that was cancelled. */
export async function makeCards(pack: Pack, raw: RawPack): Promise<boolean> {
  const glossary = readOutput(raw.glossary, glossarySchema);
  if (!glossary) throw new Error('This pack has no glossary that can be exported.');
  return exportCards(`${pack.title} – Flashcards`, flashcardsFile(pack.title, pack.subject, glossary));
}

/** Settings → new packs → export when ready. Both are tried, even when one fails. */
export async function autoExport(packId: string): Promise<void> {
  const settings = await getSettings();
  if (!settings.autoExport) return;
  const [pack, raw, info] = await Promise.all([getPack(packId), readPackOutputs(packId), appInfo()]);
  if (!pack) return;
  const wanted = readOutput(raw.request, requestSchema)?.outputs;
  const jobs: Promise<unknown>[] = [];
  // Elsewhere a print panel would open by itself.
  if (wanted?.guide && raw.guide?.trim() && info.platform === 'windows') jobs.push(makePdf(pack, raw));
  if (wanted?.exercises) jobs.push(makeHtml(pack, raw, settings));
  for (const job of await Promise.allSettled(jobs)) {
    if (job.status === 'rejected') console.error('Export when ready:', job.reason);
  }
}
