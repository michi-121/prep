// What a pack is dragged out of the library as (Settings → data): its study
// guide as a PDF and its exercises as a web page, or all of it as a .preppack.
// Made before the pack is outside the window, so the system's drag can start at
// once. Rust keeps the files until the pack changes (dragout.rs).

import { appInfo, getSettings, makeDragFiles, makeDragPack, packDrag, readPackOutputs } from '@/lib/app/native';
import { getPack } from '@/lib/store/packs';

import { htmlOf, pdfOf } from './export';

/** Being made, by pack. */
const making = new Map<string, Promise<string>>();

async function make(packId: string): Promise<string> {
  // First: what is read after it is never older than the key says.
  const { key, kind, ready } = await packDrag(packId);
  if (ready) return key;
  if (kind === 'pack') {
    await makeDragPack(packId, key);
    return key;
  }
  const [pack, raw, settings, info] = await Promise.all([
    getPack(packId),
    readPackOutputs(packId),
    getSettings(),
    appInfo(),
  ]);
  if (pack?.status !== 'ready' && pack?.status !== 'review') {
    throw new Error('This pack isn’t made yet, so there is no PDF or HTML file to drag out.');
  }
  // Elsewhere a print panel would open.
  const pdf = raw.guide?.trim() && info.platform === 'windows' ? pdfOf(pack, raw) : null;
  const html = htmlOf(pack, raw, settings);
  if (!pdf && !html) {
    throw new Error('There is nothing in this pack to drag out as a file. Settings → data can drag out whole packs instead.');
  }
  await makeDragFiles(packId, key, pdf, html);
  return key;
}

/** Makes the files when they aren't there yet; resolves to their key, for dragPackOut. */
export function prepareDrag(packId: string): Promise<string> {
  const going = making.get(packId);
  if (going) return going;
  const made = make(packId).finally(() => making.delete(packId));
  making.set(packId, made);
  return made;
}
