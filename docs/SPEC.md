# Prep – product spec

Prep turns course materials (learning objectives, textbook solutions, class handouts,
notes) into an **exam prep pack**: a concise study guide (PDF) and self-correcting
exercises (in the app and as one offline HTML file). Claude does the writing through the
Claude Code CLI with the user's own sign-in (`docs/RUNNER.md`); Prep shows every file,
lets you practise, and exports.

Fourth sibling of Dash, Lingo and Flashcards: same shape (Tauri v2 tray app with a main
window and a hotkey overlay), same look, same hardening and release flow. Flashcards is the
reference: when in doubt, do what Flashcards does.

## Principles

- **Local.** Packs are folders on disk the user can open in Explorer. Prep talks to the
  network only through the `claude` process it runs, GitHub (its own updates) and a website the
  user names ("From a website"). In its own browser, the user can open any website. It opens no
  port. Claude's no-network flags stay as they are.
- **The language is chosen, not guessed.** Every pack has an output language, picked when
  it is made (default from Settings), written into `request.json`, put into the prompt
  and the system prompt, checked after the run, and repaired if wrong. The app UI is
  English like its siblings; everything *inside* a pack (guide, exercises, and the
  exercise buttons) is in the pack's language.
- **Claude writes data, the app owns the presentation.** Claude writes Markdown and JSON
  in a fixed format; the app renders, grades, makes the PDF and the HTML. A pack can't
  break the app, and every pack looks the same.
- **Everything is checked.** Schema, answers vs. options, recomputed numbers, coverage of
  every objective, language. Problems go back to Claude automatically.
- **Show the files.** Every file of a pack — sources, Claude's notes, outputs, exports — is
  listed and previewable in the app.

## Words

- **Pack**: one subject/exam. A folder with `request.json`, `sources/`, `work/`, `out/`,
  `export/`, `pack.json`.
- **Run**: one job for `claude` on a pack: `generate`, `repair`, `revise` or `continue`
  (go on with a run that stopped early).
- **Objective**: a learning objective (`LZ1`…), from the materials or derived.

## Main window (1080×780, min 720×520)

App bar as in Flashcards: title "Prep" with its icon, spacer, update chip, cog. Routes
under a hash router: `/packs`, `/packs/new`, `/packs/:id/{guide|exercises|coverage|files|check}`,
`/settings`.

### First run (no Claude Code, or not signed in)
A card instead of the library: three steps with status dots — "Claude Code installed
(version)", "Signed in", (if API settings were found) whether to use them, "Packs folder" (default `Documents\Prep`, change
button). "Test" re-checks. The library appears when all three are green; a pack can still
be *opened* without Claude.

### Library (`/packs`)
- Packs as little paper stacks (like Flashcards' decks): the first heading of the guide on
  the top sheet, a language stamp in the corner (`DE`, `EN`, `FR` …, with the second-
  language one small: `DE·en`), subject, exam date ("in 6 days" in rust when < 3 days).
- Under each: practice bar (points got / all points of the pack), a row of dots, one per
  objective, coloured by how well its exercises went (as in Coverage).
- A pack being made shows its checklist position and a slow shimmer; failed/needs-review
  packs carry a rust or gold mark.
- "Find a pack" looks through all packs, also those in folders, by title, subject and folder
  (`find.ts`). Found ones show their folder. Its ⋯ menu opens a pack file and the packs folder.
- Grouped by subject, whatever its case (collapsible; the packs without one last). The group
  with the first pack comes first. Sort: exam date, recent (changed or practised), name.
  Both are kept.
- Folders (one level, by name) come first, then the packs in none. A folder's tile shows how
  many packs it has and the next exam. Opened (`/packs?folder=<id>`), it shows its packs,
  "All packs", rename and remove (its packs stay). A single subject in it has no heading.
  Back from another screen leads to the folder shown last.
- A pack is dragged onto a folder, onto "New folder", or inside a folder onto "All packs"
  (Escape cancels; near the window's edge the page scrolls). "Put in a folder…" in a pack's
  ⋯ menu does the same from the keyboard. Folders only arrange the library: nothing moves on
  disk, and a pack keeps its subject.
- Dragged out of the window (8 px over its edge, 40 px at the top, for the title bar), a pack
  is the files Export → Both makes, or its `.preppack` (Settings → data), and the system goes
  on with the drag. On macOS there is no PDF, because only the print panel can make one. The
  PDF and HTML are made when the pointer rests on a pack (120 ms), or at the latest when the
  drag starts; the `.preppack` only then, since it can be large. They are used again until
  what they are made from changes. Let go before they are made, nothing is dropped and the
  library says so; so it does when Claude is working on the pack or it isn't made yet.
  Brought back into the window, they are never added, but a folder still takes the pack. They
  are in the app's cache, used for 6 days and kept for 7: what they were dropped on may still
  be reading them.
- "New pack" button, and dropping files anywhere on the library opens New pack with them.
  Started in a folder, the pack goes into it. Dropped `.preppack` files are added as packs
  instead, also to the folder shown.

### New pack (`/packs/new`)
One screen, top to bottom:
1. **Materials**: drop zone, pasting, "Add files" and "Add folder" (native dialogs, Rust), and
   "From a website" beside them. Web imports only appear, here and in the app bar, when there are some. Pasted can be copied
   files and pictures such as screenshots, also while a text field has the focus, unless
   there is text to paste too. Added folders and dropped folders and ZIP files are shown as a list by folder:
   the user chooses, files that can't be used say why, and more than fit can't be added. (The overlay
   says to use New pack for them.) Files from websites: Web imports (below). Accepted: PDF, PNG/JPG,
   TXT/MD, DOCX/PPTX (Prep extracts their text to `.txt`). Each file gets a role chip
   (objectives / solutions / handout / notes / other / context), guessed from the name ("Lernziele",
   "Learning objectives", "Lösungen", "solution" …) and changeable. `context`
   is never guessed: such a file only shows Claude the level and the focus, and not every file
   can be one. Size and page count shown.
2. **Title** (guessed from the files, editable) and **Subject** (combobox of existing ones).
3. **Language** — the important one, never hidden behind "advanced":
   - "Write the pack in": select (Deutsch (Schweiz), Deutsch (Deutschland), English (UK),
     English (US), Français (Suisse), Italiano (Svizzera), Español, "Same as the
     materials"). Default from Settings.
   - "Technical terms also in": none / any of the above. Default from Settings.
   - Hint under it when the guessed material language differs ("Your materials look
     English; the pack will be in Deutsch (Schweiz).") — a cheap guess from file names and
     extracted text; never changes the choice by itself.
4. **What to make**: Study guide ☑, Exercises ☑. **Depth**: compact / normal / thorough.
   **Exercises**: fewer / normal / more (about 40–60 / 80–120 / 150–200 answers to give). **Exam date** (optional).
5. **Wishes** (textarea, written in any language, passed verbatim): placeholder "e.g. not
   too detailed, focus on calculations, exam is in English".
6. "Make pack" → creates the folder, copies sources, writes `request.json`, queues a
   `generate` run, goes to the pack's guide tab (which shows the run).

### From a website
"From a website" on New pack opens Prep's browser at once. The user names a website, in its field or in the message, and says what they need
and what not. Prep goes through its pages, shows how far it is, and makes one document of the
parts that fit, word for word, with only the files that are needed. It is a chat: another wish
needs no new search. There are **no lists of sources**. The browser has a window of
its own, with tabs, an address bar and the chat beside the page. One signs in there, and can watch the
search go from page to page. "Add to the new pack" puts what is chosen into Web imports and
New pack. "Sign out of all websites" deletes the sign-ins. Design: `docs/SITES.md`.

### Web imports (`/packs/imports`)
Files from "From a website", until they are deleted, also after a restart. Each shows its
size, date, page title and site (the link is kept without secrets). Shown on top: the space they
use, of 2 GB. Chosen files are added to New pack and stay here; more than still fit in a pack
(40) can't be added, and it says how many to deselect. Only the user starts Claude.

### Pack view (`/packs/:id/…`)
Header: title, subject, language stamp, exam date, status. Actions: **Practise in overlay**,
**Export ▾** (PDF, HTML, both, Glossary → Flashcards), **Change…** (revise),
**⋯** (Edit details… (title, subject, exam date; without Claude, and its folder keeps its name), Change language…, Make again…, Undo last change…, Put in a folder…, Open folder, Delete pack…). A pack
that was never made has only the last two.

While a run is going, a band under the header: checklist from Claude's task list, the current
step ("Reading Lösungen.pdf (pages 1–20)"), elapsed time, Cancel (asks, then throws the pack away), "stop for now" (keeps it); a pack
that was made before only has Stop; a "log" toggle shows
the raw progress lines.

Beside the tabs: smaller, the zoom in percent (a click: back to 100), larger (50–300%), and
**full width**. They apply to every tab and are kept. Also Ctrl (⌘) with +, − or 0, and Ctrl
with the wheel. Text and page grow together, the lists beside them don't; a PDF page is
drawn again at the new size and scrolls sideways when it is wider than its place.

Tabs:
- **Guide**: the rendered `guide.md` (left: sticky table of contents from `##`; right: the
  page, max 760 px, the same CSS as the PDF). Re-renders live while Claude writes it.
  "Export PDF". A missing guide shows the skeleton with what the run is doing.
- **Exercises**: the exercise engine (`docs/DESIGN.md` → Exercises): sticky score bar,
  section chips, cards with Check / Show solution / Reset in the pack language. Filters:
  all · unchecked · mistakes. "Exam mode" switch: hides Show solution until Check was
  pressed, shows a timer. Attempts are saved (SQLite), so the score and "mistakes" persist
  and feed the overlay.
- **Coverage**: one row per objective — text, guide sections (links), exercises (chips
  coloured by result). Then the term list the same way. Gaps (an objective without guide
  section or exercise) in rust. This is the "am I ready" view.
- **Files**: the pack folder as a tree: `sources/`, `work/`, `out/`, `export/`, plus
  `request.json`, `pack.json`. Per file: size, modified, and a preview pane — PDF (pdf.js,
  page thumbnails + page), images, Markdown (rendered) / text, JSON (pretty, collapsible),
  HTML exports (as source text; "Open in browser" for the real thing). Buttons: Open
  (default app), Show in folder. New/changed files during a run get a dot.
- **Check**: the last pack check: errors (with "Try to fix" → repair run), warnings,
  `result.json`'s supplemented items and teacher questions, run history (kind, model,
  duration, turns, tokens, outcome; log link).

### Chat (beside a pack)
"Ask Claude", at the bottom right of every pack, or Ctrl+L (⌘L), opens a panel on the right.
It stays open or closed, and as wide as it was dragged (300–900 px). From 980 px the pack
moves aside for it; in a smaller window it lies over the pack.
- **What a question is about** is shown above the input. It follows the screen: the guide
  section being read, the exercise being worked on, the file (and PDF page) shown, else the
  whole pack. Pin keeps it; a click on it picks any section, exercise, objective or material,
  with a search. Each question shows what it was about; a click opens that.
- **Mark a passage** in any tab or in an answer → "Ask Claude" (or Ctrl+L): it goes with
  the next question, and stays underlined until that is asked. Every exercise ("Ask Claude", in the pack's language) and objective has
  a button too. Those also count for one question only.
- Claude gets that part, the student's answers and results, the exam date, and can read the
  whole pack, but changes nothing. It answers in the pack's language unless asked otherwise.
  With exam mode on it is told to give hints, not solutions of unchecked exercises.
- **Answers** appear as they are written, with what Claude is reading and the time. They
  look like the guide. Links open the section, exercise, or file at its page; links to
  anything the pack doesn't have are plain text. Copy, and the model that answered.
- **Ready questions** fit what the question is about ("Why was I wrong?" after mistakes).
- **Files**: asked for one, Claude writes a file (.md, .txt or .csv) in its answer. It is a card with a
  preview, "save to pack" (in `files/`, never over another file), "save as…" and, for Markdown,
  "save as PDF". Nothing is saved before a click, and the chat itself still only reads.
- Enter sends, Shift+Enter is a new line, ↑ in the empty input changes the last question,
  Esc leaves what is open (the search, the list, changing), then the panel. Stop keeps what
  there is. Any question can be changed, which replaces all after it; the last one can get a
  new answer. The model and the effort are picked under the input.
- Several chats per pack (the title opens the list: open, rename, delete). The one used last
  opens again. Answers go on while the panel is closed or another screen is open; the button
  shows that, and then that there is a new one. What was typed stays until Prep ends.

### Highlights (in the guide)
Marking a passage of the guide shows a small bar: three colours and "Ask Claude". A colour
highlights it, and the bar stays, so asking about it is the next click. A click on a highlight
shows the bar again: another colour, ask, remove. A new highlight takes the place of those it
lies over completely. All of them are listed under the guide's contents; one picked there is
scrolled to and its bar gets the focus.
They are found by their text and what is around it, so they stay on the right words when
Claude changes the guide. One whose text is gone is crossed out in the list, never put on
other words; a click removes it, after asking. They are only in the app, not in the exports.

### Change… (revise)
Dialog: textarea "What should change?", scope checkboxes (guide / exercises), and the
language selects (a new language = translate everything; "Change language…" opens the same
dialog there). Starts a `revise` run on the same session. What was typed stays when the
dialog is closed without starting.

**Make again…** asks, then starts over from the materials: a `generate` run in a new session,
with Claude's files removed first. The pack still counts as made, so Cancel can't throw it
away.

**Undo.** Before either, `work/.history/<time>/` gets request.json, pack.json, the files Claude
writes and what was asked for; the last 10 are kept. "Undo last change…" (also where a change
that was stopped or failed says so) asks, then puts all of it back: files, languages, status
and check. It also drops the session, because Claude remembers the changed pack, and the runs
since then count as `undone`. It works when materials were deleted since. Not while the pack
has a run that isn't over. A change that can't be started is put back at once.

**Scores follow the exercises.** Results are saved with a fingerprint of the exercise: its
questions and answers, not the title, hints or explanations. When it is another one now
(changed, translated, made again, repaired, edited by hand), they don't count, and the next
answer starts over. Until then, undoing brings them back.

### Settings (`/settings#<tab>`), in five tabs
"Find a setting" looks through all tabs, by a setting's name, hint, section and a few other words
(`Row`'s `find`). What is about one pack is on that pack, not here.
- **general** – look: theme (system/light/dark), eye comfort, motion (full/calm/off). System: start
  with the computer, check for updates, version + What's new.
- **packs** – new packs: write packs in (default Deutsch (Schweiz)); technical terms also in
  (default none); depth (normal); exercises (normal); export automatically when ready (on).
  Practice: shuffle multiple-choice options (on); exam mode by default (off).
- **claude** – making packs: status line (found at …, version, how it is signed in) + Test; Claude
  Code path (Auto / Choose…); model (Opus / Sonnet / Fable / custom name); effort
  (medium / high); repair rounds (0–3, default 2); timeout (minutes, 40); use
  the API settings found on this computer (not chosen, RUNNER §2); keep run logs (on).
  Chat: model (Opus / Sonnet / Fable / Haiku / custom name, Opus); effort (low / medium /
  high, default medium).
- **overlay** – hotkey (default `CommandOrControl+Alt+P`), size (small/normal/large), hide
  when I click away, stay on top of fullscreen apps, questions per round (10).
- **data** – files and backups: drag packs out as (PDF + HTML, or pack file); packs folder (Open,
  Move…); daily backup of the database (always, keep 2), and one with the settings before each
  new version starts (keep 5). Without that one, the database isn't changed.

A pack is saved as a `.preppack` with Export → Pack file (⋯ before it is made) and opened with the
library's ⋯ menu or by dropping it there: a zip with pack.json, request.json, `sources/`,
`work/`, `out/` and `files/`; no history, exports, session, scores, highlights or chats. An opened
one is always a new pack.

## Overlay (hotkey, 480×400 at normal size)

Same frame as Flashcards' overlay: transparent window, rounded panel, one header line
(mode tabs, the pack as a button with a popover list, "⋯", open in main window, close),
Esc hides, click-away hides (setting), except in Drop: a drag starts with a click in
another window. The list has the packs that have been made. "⋯": New round and Open this
exercise (Practise), Open the study guide, New pack…, Settings. Modes (Ctrl+1–4):

1. **Practise** — one item at a time from the chosen pack: an mc question, a tf
   statement, one table row, one form field with its lead, one cloze sentence. Answer →
   Enter checks → shows ✓/✗, the solution and the explanation → Enter next. Draws
   mistakes, but keeps 4 places of 10 for unchecked ones while there are any (or many
   mistakes would keep everything new out), then the rest; places one kind can't fill go to
   the next. A round is `overlay questions per round`.
   Attempts are the same as in the main window. Buttons in the pack's language.
   Items of one exercise keep their order; its explanation comes with the last of them in
   the round, because it has the others' answers. A table row is shown as a list per
   column. Enter checks nothing while the item is empty (a click on Check does), and
   Shift+Enter is a new line. Looking at the solution instead of checking saves nothing
   (not offered in exam mode). An open question shows its model answer, then 2, 1 or 0
   grades it, never Enter. A round ends with its points and New round.
   "Guide" beside a question reads about it (not in exam mode before it is checked): the
   section most of the exercise's objectives are in, then its terms (coverage.json). Nothing
   there when the pack doesn't say where. The round, its place and what was typed stay while
   another mode is shown.
2. **Guide** — the study guide, a section at a time: a list of the sections, ‹ and › (← →),
   and a search (Ctrl+F) over all of it, with the words marked; Enter opens the first hit,
   Esc ends the search. The place lights up for a moment. "Back to D1" when it came from a
   question. It keeps the section and the place in it for each pack while Prep runs, and is
   always as high: the text scrolls. No highlights and no chat: "open in the main window"
   goes to the same section.
3. **Runs** — the queue: running pack with its checklist and current step, Cancel and "stop for now"; queued
   packs; recent finished (Open, Export). The tray's "a pack is ready" also opens this.
4. **Drop** — a drop zone: drop or paste files → mini form (title, language select, depth) → Make
   pack. The whole New pack in 3 fields, for "the teacher just sent the PDF". The rest is
   as in Settings. Its files are not New pack's. Then it shows Runs.

## Tray
The icon is black, or white on a dark taskbar (Windows; looked at every 5 s), and a template
on macOS. Left click: open main window. Menu: Open Prep · New pack… · Practise (opens overlay) ·
(while running) "Making Velo · 3/5" + Stop for now + Cancel this pack… (only while it was never made) · Quit (asks when a run is going:
"Quit and stop making Velo?"). Tooltip mirrors the running step.

## Notifications
Pack ready / needs review / failed / waiting for the Claude limit (with time). Only when
the main window is not focused. Click → that pack (Windows; macOS: not yet).

## Exports
- **PDF** (`export/<Title> – Lerndoku.pdf`, name localised: "Study guide", "Guide d'étude"
  …): a hidden `print-<n>` window loads `print.html`, gets the guide from Rust (only that
  window does: `print.rs`), renders it with the print CSS and says it is ready, Rust prints it with WebView2 `PrintToPdf` (Flashcards' `print_to_pdf`, A4, 15 mm,
  backgrounds on, no header/footer) and closes the window. Page numbers via
  `@page { @bottom-right { content: counter(page) " / " counter(pages) } }`.
  macOS: the print panel (like Flashcards).
- **HTML** (`export/<Title> – Übungen.html`): one self-contained file = the exercise
  engine bundle (built as an IIFE, `?raw`) + its CSS + the pack's `exercises.json` inlined
  (`</script` escaped) + the pack language's UI words. Works offline, on a phone, no
  storage needed. Same engine as in the app, so it grades identically.
- **Glossary → Flashcards**: `glossary.json` as a Flashcards export file
  (`{"format":"flashcards","version":1,"sets":[{"title":"<Pack title>","folder":"<subject>","cards":[{"term":…,"definition":…}]}]}`,
  term = `term` (+ ` (alt)` when present)), saved through a dialog; Flashcards imports it
  with "Open shared set". (Format: `C:\dev\flashcards\src\lib\store\transfer.ts`.)

## Data

**On disk** (the packs folder, default `Documents\Prep`):
```
<packs>/<slug>/
  pack.json        app-owned: id, title, subject, language, termsLanguage, examDate, created, updated, status, sessionId, checks
  request.json     the job (formats.md)
  sources/         copies of the materials (+ extracted .txt)
  work/            Claude's notes, formats.md (copied in before each run); .history/ for undo
  out/             guide.md, exercises.json, coverage.json, glossary.json, result.json
  export/          the PDF and HTML
  files/           what the user kept from the chat
```
The folder is the truth for content; on start (and on window focus) Prep rescans the
packs folder: new folders with a `pack.json` are adopted, missing ones are marked missing.

**SQLite** (`prep.db` in the app data dir, rusqlite owned by Rust exactly like
Flashcards' `db.rs`: `db_select` / `db_batch`, bound parameters only, schema files in
`src-tauri/schema/`). The UI reads every table but writes only `attempts`, `practice`, `highlights`, `folders` and `filed`:
`packs`, `runs` and `chats` hold folder names and sessions Rust acts on, so Rust alone writes them (and `chat_messages`):
- `packs(id, slug, dir_name, title, subject, language, terms_language, exam_date, status, session_id, created_at, updated_at, last_opened_at)`
- `runs(id, pack_id, kind, status, session_id, model, queued_at, started_at, finished_at, wait_until, round, duration_ms, num_turns, input_tokens, output_tokens, cost_usd, error, log_dir, tasks)`
- `attempts(id, pack_id, exercise_id, slot, correct, answer, at)` — one row per checked
  slot; `correct` is the points it got (0 or 1, an open question 0 to 2); the latest per
  slot counts for the score, all of them for history.
- `practice(pack_id, exercise_id, state_json)` — the answers as they are now, checked or
  not, and the last attempt before a reset (attempts up to it don't count). Its shape is
  only in `src/lib/store/practice.ts`, with readers for old shapes.

- `highlights(id, pack_id, color, anchor_json, at)` — its JSON is only in
  `src/lib/store/highlights.ts`.
- `folders(id, name)` and `filed(pack_id, folder_id)` — the library's folders and which pack
  is in which. An id is never used twice.
- `imports`: Web imports, written by Rust alone. The files are in `imports/` in the app data dir.
  `import_transfers` and `pairings` were the browser extension's. They are emptied at each start,
  and stay so that older versions of Prep can open the database.
- `chats(id, pack_id, title, session_id, created_at, updated_at)` — the session is only there
  after a finished answer (RUNNER §10).
- `chat_messages(id, chat_id, role, text, context, status, error, wait_until, model, at)` —
  `context` is JSON; its shape is only in `src/lib/chat/context.ts`.

**settings.json** via `settings.rs` (tmp + rename; never localStorage), fields in
"Settings" above plus `lastSeenVersion`, `lastRunVersion`, `autostart`, `overlayPack`,
`overlayMode`, `docZoom` and `docWide` (the pack view's size), `librarySort` and
`libraryFolded`, and `chatOpen` and `chatWidth`.

## Security (as the siblings)
- Strict CSP (Flashcards' plus `worker-src 'self'` for pdf.js); no remote content; the
  guide renderer has HTML off; exercise strings render through the same inline-Markdown
  renderer (no `innerHTML` with pack text anywhere else).
- Pasted files are the only ones whose bytes come from the UI, because a copied picture has no
  path. Rust checks name, kind and size, and keeps them in `pasted/` in the app's cache until
  the pack is made, they are removed from the list, or Prep starts again.
- The UI never names a path: files go through Rust dialogs and pack-relative paths that
  Rust checks stay inside the pack folder (`canonicalize` + `starts_with`); links through
  `open_link`'s allow-list (claude.com, github.com/michi-121/prep).
- The overlay reads only a pack's `exercises.json`, `guide.md` and `coverage.json`, and makes packs only from its own
  dropped or picked files. It can end runs but not start them: the main window starts the
  first run of its packs, with its own texts, and only for a pack that never had a run.
- Claude runs with `--restricted` in the pack folder, no shell, no web, no MCP. In a chat it
  can only read. Only the main window can use the chat.
- Pack import (`.preppack`, `share.rs`): only `sources/`, `work/`, `out/` and `files/` are unpacked, into
  a new folder and never over a file. Names must be plain on every system (no "..", hidden
  files, streams or devices); links and names that differ only in case are refused. At most
  2000 files and 1 GB, counted as they come out. The two JSON files are checked and written
  anew. `export/` is never imported: Prep opens its own exported pages in the browser.
- Dropped folders and ZIP files (`tree.rs`): the page gets ids and names to show. Links are never
  followed. At most 2000 files and 8 levels. ZIPs: names as in a `.preppack`, no doubles, encrypted files or ZIPs
  in ZIPs. Only chosen files are unpacked, 100 MB each and 1 GB in all, counted as they come out.
- From a website (`docs/SITES.md`): only GET, only on the website the user named, and no redirect
  is followed in Rust. The browser's tabs have no way to call Prep and can't open its pages. Its
  search tab stays on that website. Cookies stay in Rust and in the browser's own profile.
- A change sends Rust the languages at most, never a whole request.
