// Typed wrappers around the Rust commands in src-tauri/src/lib.rs. Every
// rejection comes back as an ApiError.

import { invoke, type InvokeArgs, type InvokeOptions } from '@tauri-apps/api/core';

import type { Sort } from '@/lib/app/library';
import type { CHAT_EFFORTS } from '@/lib/app/models';
import { asciiJson } from '@/lib/app/paste';
import type { SourceRole } from '@/lib/pack/materials';
import type { AMOUNTS, DEPTHS, PackRequest } from '@/lib/pack/schema';
import type { RawPack } from '@/lib/pack/validate';
import type { Change, RunTexts } from '@/lib/runner/prompts';
import { asApiError } from '@/lib/store/errors';

async function call<T>(cmd: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
  try {
    return await invoke<T>(cmd, args, options);
  } catch (err) {
    throw asApiError(err);
  }
}

export type ThemeChoice = 'system' | 'light' | 'dark';
/** The app's colours, the default first: COLORWAYS in settings.rs, drawn by styles/tokens.css. */
export const COLORWAYS = ['plum', 'ink', 'lagoon', 'berry', 'slate', 'espresso'] as const;
export type Colorway = (typeof COLORWAYS)[number];
export type OverlaySize = 'small' | 'normal' | 'large';
/** How much the screens animate: calm keeps the feedback, off keeps nothing. */
export type MotionChoice = 'full' | 'calm' | 'off';
/** The overlay's tabs, in their order: OVERLAY_MODES in settings.rs. */
export const OVERLAY_MODES = ['practise', 'guide', 'runs', 'drop'] as const;
export type OverlayMode = (typeof OVERLAY_MODES)[number];
/** What a pack is dragged out as: KINDS in dragout.rs. */
export const DRAG_KINDS = ['files', 'pack'] as const;
export type DragKind = (typeof DRAG_KINDS)[number];
export type Effort = 'medium' | 'high';
export type ChatEffort = (typeof CHAT_EFFORTS)[number];

/** settings.rs, field for field. */
export type Settings = {
  // overlay
  hotkey: string;
  overlaySize: OverlaySize;
  overlayHideOnBlur: boolean;
  overlayTopmostWatch: boolean;
  // claude
  /** Where Claude Code is; null finds it. Chosen in a native dialog, never typed. */
  claudePath: string | null;
  /** "opus", "sonnet", "fable" or a full model name. */
  model: string;
  effort: Effort;
  repairRounds: number;
  timeoutMinutes: number;
  /** Minutes without output before a run counts as stuck. */
  stallMinutes: number;
  /** Whether Claude Code gets the API settings found on this computer; null until chosen. */
  useEnvSignIn: boolean | null;
  keepRunLogs: boolean;
  // chat
  /** As `model`, for questions in a pack's chat. */
  chatModel: string;
  chatEffort: ChatEffort;
  /** The panel beside a pack, and its width in CSS px. */
  chatOpen: boolean;
  chatWidth: number;
  // new packs
  packLanguage: string;
  termsLanguage: string | null;
  depth: (typeof DEPTHS)[number];
  exerciseAmount: (typeof AMOUNTS)[number];
  autoExport: boolean;
  dragOut: DragKind;
  // practice
  shuffleOptions: boolean;
  examMode: boolean;
  overlayRound: number;
  // look
  theme: ThemeChoice;
  eyeComfort: boolean;
  colorway: Colorway;
  motion: MotionChoice;
  /** Percent (zoom.ts). */
  docZoom: number;
  docWide: boolean;
  librarySort: Sort;
  /** The subjects folded up in it (library.ts, Group's key). */
  libraryFolded: string[];
  /** "Practise next" above the packs, and the day it was put away for (YYYYMMDD, or ""). */
  practiseNext: boolean;
  practiseHiddenOn: string;
  // data
  /** Where packs are; null is Documents/Prep. Chosen in a native dialog, never typed. */
  packsDir: string | null;
  autoBackup: boolean;
  backupsKept: number;
  // system
  checkUpdates: boolean;
  /** Start with the computer; null until the app has read it from the OS. */
  autostart: boolean | null;
  // Changed through setOverlayPref; a save of the rest leaves them as they are.
  /** The pack the overlay practises; null until one is picked. */
  overlayPack: string | null;
  overlayMode: OverlayMode;
  /** The version whose What's new was last seen; "" on a first start. */
  lastSeenVersion: string;
  /** The version that started last (Rust decides by it whether a start shows the window). */
  lastRunVersion: string;
};

export type OverlayPrefs = Pick<Settings, 'overlayPack' | 'overlayMode'>;

export const getSettings = () => call<Settings>('get_settings');
export const saveSettings = (settings: Settings) => call<Settings>('save_settings', { settings });
/** One of the overlay's choices; either window may make it. */
export const setOverlayPref = <K extends keyof OverlayPrefs>(key: K, value: OverlayPrefs[K]) =>
  call<Settings>('set_overlay_pref', { pref: { key, value } });
/** Turns the login item on or off and remembers it; resolves to whether the OS now has it on. */
export const setAutostart = (on: boolean) => call<boolean>('set_autostart', { on });
export const suspendHotkey = () => call<void>('suspend_hotkey');
export const resumeHotkey = () => call<void>('resume_hotkey');

export type AppInfo = {
  version: string;
  dataDir: string;
  /** The packs folder in use, chosen or not. */
  packsDir: string;
  platform: 'windows' | 'macos' | 'linux';
  /** A development build. */
  dev: boolean;
};
export const appInfo = () => call<AppInfo>('app_info');

/**
 * `notes`: the newest release's notes, its CHANGELOG section. `missed`: every
 * version the update brings, newest first, each with its notes (empty when
 * there is nothing newer).
 */
export type UpdateInfo = {
  current: string;
  latest: string | null;
  newer: boolean;
  notes: string | null;
  missed: { version: string; notes: string }[];
};
export const checkUpdate = () => call<UpdateInfo>('check_update');
/** Downloads, checks the signature, installs and restarts; progress comes as "update-progress". */
export const installUpdate = () => call<void>('install_update');
export const markVersionSeen = (version: string) => call<Settings>('mark_version_seen', { version });
export const openDownloadPage = () => call<void>('open_download_page');
export const openLink = (url: string) => call<void>('open_link', { url });
export const openDataFolder = () => call<void>('open_data_folder');
export const backupNow = (stamp: string) => call<string>('backup_now', { stamp });

// ---- files for a new pack (materials.rs)

/** A file picked, dropped or pasted for a new pack. Its path stays in Rust, which has a list for each window. */
export type Material = {
  id: number;
  name: string;
  /** The extension, in lower case. */
  kind: string;
  size: number;
  /** A presentation's slides; a PDF's pages are counted here (pdf.ts). */
  pages: number | null;
  /** The start of its text; empty for PDFs and pictures. */
  sample: string;
};
/** Every file in the list, and why some of the new ones are not in it. */
export type Staged = { files: Material[]; problems: string[] };
export const pickMaterials = () => call<Staged>('pick_materials');
/** Picks folders; what is in them comes as `tree`, as from dropped ones. */
export const pickFolders = () => call<Staged>('pick_folders');
/** Adds the files just dropped ("materials-dropped"). */
export const stageDropped = () => call<Staged>('stage_dropped');
/** Adds a pasted file, which Rust keeps a copy of until the pack is made. */
export const stagePasted = (name: string, bytes: Uint8Array) =>
  call<Staged>('stage_pasted', bytes, { headers: { 'x-name': asciiJson(name) } });
/** The largest file a pack takes: MAX_READ in packs.rs. */
export const MAX_FILE_MB = 100;
export const stagedMaterials = () => call<Material[]>('staged_materials');
export const unstageMaterial = (id: number) => call<Material[]>('unstage_material', { id });
export const stagedPdf = (id: number) => call<ArrayBuffer>('staged_pdf', { id });

// ---- packs (packs.rs)

/** A request whose files are still the ones in the list. */
export type NewPack = Omit<PackRequest, 'format' | 'version' | 'sources'> & {
  sources: { id: number; role: SourceRole }[];
};
/** Resolves to the new pack's id. When the overlay makes one, the main window starts its run. */
export const createPack = (pack: NewPack) => call<string>('create_pack', { pack });
/** Development builds only. */
export const loadExamplePack = () => call<string>('load_example_pack');
/** Look for changed pack folders; "data-changed" follows when there are any. */
export const rescanPacks = () => call<void>('rescan_packs');
/** The folder goes to the recycle bin, the scores are gone. */
/** Without Claude; everything else about the pack stays. */
export const editPack = (id: string, details: { title: string; subject: string; examDate: string | null }) =>
  call<void>('edit_pack', { id, details });
/** A file from a chat: in the pack, or where a dialog says. Its name, or null when cancelled. */
export const saveChatFile = (id: string, name: string, text: string, inPack: boolean) =>
  call<string | null>('save_chat_file', { id, name, text, inPack });
/** A Markdown file as a PDF in the pack; null where the print panel takes over. */
export const saveChatPdf = (id: string, name: string, text: string, language: string) =>
  call<string | null>('save_chat_pdf', { id, name, text, language });
/** A copy of one of a pack's files, where a native dialog says; false when cancelled. */
export const saveFileCopy = (id: string, rel: string) => call<boolean>('save_file_copy', { id, rel });
export const deletePack = (id: string) => call<void>('delete_pack', { id });

/** `path` is the file's place in the pack, like "sources/Notes.pdf"; `modified` is in milliseconds. */
export type PackEntry = { path: string; size: number; modified: number };
export const packFiles = (id: string) => call<PackEntry[]>('pack_files', { id });
export const readPackFile = (id: string, rel: string) => call<ArrayBuffer>('read_pack_file', { id, rel });
/** exercises.json, or null. Like readGuide, the overlay may call it too. */
export const readExercises = (id: string) => call<string | null>('read_exercises', { id });
/** guide.md and coverage.json; null for one that isn't there. */
export type PackGuide = { guide: string | null; coverage: string | null };
export const readGuide = (id: string) => call<PackGuide>('read_guide', { id });
export const openFile = (id: string, rel: string) => call<void>('open_file', { id, rel });
/** Without `rel`, opens the pack's folder. */
export const revealInFolder = (id: string, rel?: string) => call<void>('reveal_in_folder', { id, rel: rel ?? null });

// ---- exports (export.rs, print.rs)

export type PdfPart = { name: string; title: string; subject: string; language: string };
export type HtmlPart = { name: string; html: string };
/** Resolves to its place in the pack; null when the system's print panel took over (macOS). */
export const exportPdf = (pdf: PdfPart & { id: string }) => call<string | null>('export_pdf', pdf);
/** Resolves to its place in the pack. */
export const exportHtml = (id: string, name: string, html: string) => call<string>('export_html', { id, name, html });
/** Asks for a place in a native dialog; false when cancelled. */
export const exportCards = (name: string, json: string) => call<boolean>('export_cards', { name, json });
/** Saves a pack as a .preppack file, asking where; false when cancelled. */
export const savePackFile = (id: string) => call<boolean>('save_pack_file', { id });
/** Adds a pack from a .preppack file, asking which; resolves to its id, or null when cancelled. */
export const openPackFile = () => call<string | null>('open_pack_file');
/** `key` names the files a pack would be dragged out as now; `ready`: they are there. */
export type PackDragFiles = { key: string; kind: DragKind; ready: boolean };
export const packDrag = (id: string) => call<PackDragFiles>('pack_drag', { id });
/** Make them (lib/export/drag.ts). */
export const makeDragFiles = (id: string, key: string, pdf: PdfPart | null, html: HtmlPart | null) =>
  call<void>('make_drag_files', { id, key, pdf, html });
export const makeDragPack = (id: string, key: string) => call<void>('make_drag_pack', { id, key });
/**
 * Lets the system drag them, while the button is held; resolves when the drag
 * is over. Dropped on this window, they come back as "pack-back", with the
 * place as [x, y].
 */
export const dragPackOut = (key: string) => call<void>('drag_pack_out', { key });
/** The same for a copy of one of a pack's files. */
export const dragFileOut = (id: string, rel: string) => call<void>('drag_file_out', { id, rel });
/** `others`: other files were dropped too, for stageDropped. */
export type DroppedPacks = { ids: string[]; problems: string[]; others: boolean };
/** Adds the packs in the .preppack files just dropped ("materials-dropped"). */
export const openDroppedPacks = () => call<DroppedPacks>('open_dropped_packs');
/** An exported web page, in the browser. */
export const openExport = (id: string, rel: string) => call<void>('open_export', { id, rel });

/** For print.html only: what it is to show, and that it is laid out. */
export type PrintPage = { title: string; subject: string; language: string; guide: string; colorway: string };
export const printPage = () => call<PrintPage>('print_page');
export const printReady = (problem: string | null) => call<void>('print_ready', { problem });

export const openPacksFolder = () => call<void>('open_packs_folder');
/** `left`: old copies that could not go to the recycle bin. */
export type Moved = { packs: number; left: string[] };
/** Asks for a folder and moves every pack there; null when cancelled. */
export const movePacksFolder = () => call<Moved | null>('move_packs_folder');

// ---- runs (runs.rs, runner.rs)

/** What a run can be for: KINDS in runs.rs. */
export const RUN_KINDS = ['generate', 'repair', 'revise', 'continue'] as const;
export type RunKind = (typeof RUN_KINDS)[number];

export type RunTask = { id: string; subject: string; status: 'pending' | 'in_progress' | 'completed' };
/** The run going on (runner.rs, Current). */
export type CurrentRun = {
  runId: string;
  packId: string;
  title: string;
  /** Never made: cancelling can throw all of it away. */
  unmade: boolean;
  /** Milliseconds since 1970. */
  startedAt: number;
  tasks: RunTask[];
  step: string;
  /** The latest thing Claude wrote. */
  said: string;
  /** `at` is in seconds since the start. */
  log: { at: number; text: string; problem: boolean }[];
  /** Goes up with every file written. */
  writes: number;
};

/** Queues a run; resolves to its id. */
export const startRun = (packId: string, kind: RunKind, texts: RunTexts) =>
  call<string>('start_run', { packId, kind, texts });
/** history.rs, Entry. `at` is written as Rust writes times. */
export type LastChange = { at: string; kind: 'revise' | 'generate'; change: Change };
/** Keeps the pack as it is, and queues a run that changes it or makes it anew. */
export const changePack = (
  id: string,
  kind: LastChange['kind'],
  change: Change,
  languages: Pick<PackRequest, 'language' | 'termsLanguage'> | null,
  texts: RunTexts,
) => call<string>('change_pack', { id, kind, change, languages, texts });
/** The last change that can be undone, or null. */
export const lastChange = (id: string) => call<LastChange | null>('last_change', { id });
/** Undoes the change made `at`; refused when there has been another one. */
export const undoChange = (id: string, at: string) => call<void>('undo_change', { id, at });
/** Stops a run or takes it out of the queue; either window may. */
export const cancelRun = (id: string) => call<void>('cancel_run', { id });
/** Cancels completely: stops Claude, and the pack goes to the recycle bin. Refused once it has been made. */
export const discardPack = (id: string) => call<void>('discard_pack', { id });
/** Its changes come as "run-progress" (events.ts, useCurrentRun). */
export const currentRun = () => call<CurrentRun | null>('current_run');
export const readPackOutputs = (id: string) => call<RawPack>('read_pack_outputs', { id });
/** `repair`: the texts for a repair run, when there are errors. */
export type CheckReport = { errors: string[]; warnings: string[]; repair: RunTexts | null };
export const finishCheck = (id: string, report: CheckReport) => call<void>('finish_check', { id, report });
export const failCheck = (id: string, why: string) => call<void>('fail_check', { id, why });
/** Shows the log of a run in its folder. */
export const showRunLog = (id: string) => call<void>('show_run_log', { id });

// ---- chats (chat.rs)

/** A question, and what to say to Claude (lib/chat/prompts.ts). */
export type ChatQuestion = {
  packId: string;
  /** null starts a new chat. */
  chatId: string | null;
  /** Asks this question again, perhaps changed; it and all after it go. */
  replace: number | null;
  text: string;
  /** JSON (lib/chat/context.ts). */
  context: string;
  prompt: string;
  freshPrompt: string;
  system: string;
};
/** An answer being written. Its changes come as "chat-progress". */
export type LiveChat = {
  chatId: string;
  packId: string;
  text: string;
  /** What Claude is reading, or "". */
  step: string;
  /** Milliseconds since 1970. */
  startedAt: number;
};
/** Resolves to the chat as soon as the question is saved. */
export const askChat = (question: ChatQuestion) => call<string>('ask_chat', { question });
export const liveChats = () => call<LiveChat[]>('live_chats');
/** What there is of the answer is kept. */
export const stopChat = (id: string) => call<void>('stop_chat', { id });
export const renameChat = (id: string, title: string) => call<void>('rename_chat', { id, title });
export const deleteChat = (id: string) => call<void>('delete_chat', { id });

/** claude.rs, Status: all that can be found out without using tokens. */
export type ClaudeStatus = {
  path: string | null;
  version: string | null;
  /** Found, is Claude Code, and new enough. */
  usable: boolean;
  /** null when it could not be asked. */
  signedIn: boolean | null;
  /** "claude.ai" for a subscription. */
  authMethod: string | null;
  /** "pro", "max" … */
  plan: string | null;
  /** The API settings found on this computer, such as ANTHROPIC_API_KEY (only their names). */
  envNames: string[];
  problem: string | null;
};
export const claudeStatus = () => call<ClaudeStatus>('claude_status');
/** What paid for it: `paidBy` in claudePays.ts; `apiKeySource` alone doesn't say. */
export type ClaudeTest = {
  version: string;
  model: string;
  apiKeySource: string;
  authMethod: string | null;
  /** Claude Code was sent to the server in ANTHROPIC_BASE_URL. */
  otherServer: boolean;
  durationMs: number;
};
/** Lets Claude answer once, which costs a few tokens. */
export const testClaude = () => call<ClaudeTest>('test_claude');
/** Asks for the program in a native dialog; false when cancelled. */
export const chooseClaude = () => call<boolean>('choose_claude');
/** Back to finding it. */
export const findClaude = () => call<void>('find_claude');

/** Ends Prep, and the run going on with it. Only after asking. */
export const quitApp = () => call<void>('quit_app');

// ---- the overlay window

export const hideOverlay = () => call<void>('hide_overlay');
/** The overlay page finished playing close number `gen`: the window may go. */
export const overlayClosed = (gen: number) => call<void>('overlay_closed', { gen });
/** The overlay page's content is `height` CSS px tall: Rust sizes the window to it. */
export const overlayFit = (height: number) => call<void>('overlay_fit', { height });
/** [is the overlay up, the latest open/close number] */
export const overlayState = () => call<[boolean, number]>('overlay_state');
export const showOverlay = () => call<void>('show_overlay');
export const openMain = (route?: string) => call<void>('open_main', { route: route ?? null });

/** YYYYMMDD-HHMMSS in local time, for backup file names. */
export function stampNow(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
