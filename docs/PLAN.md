# Build plan

Milestones in order. Each ends with something the owner can run and a short "Done when".
Tick the boxes as you go and keep this file true. Commit after every milestone
(`feat: M3 runner`), and add the user-visible changes to `CHANGELOG.md` under
`## [Unreleased]`.

Already here (do not rewrite, build on it):
- `src/lib/pack/` — the pack contract: `schema.ts` (zod), `grade.ts`, `calc.ts`,
  `language.ts`, `validate.ts` (`checkPack`), and `pack.test.ts` (20 tests, all pass).
- `src/lib/runner/prompts.ts` — the texts each run sends.
- `resources/prep-plugin/` — the Claude skill (`SKILL.md`, `formats.md`).
- `fixtures/` — a complete real pack (since the first public commit an invented one, `bicycles`) (request + all five outputs; the
  source PDFs are in `sources/` locally and git-ignored).
- `docs/reference/` — the hand-made Lerndoku (HTML + PDF) and the exercise page this app
  generalises.

## M0 · Spike: the CLI on this machine (½ day, no UI)
- [x] `scripts/spike-runner.ts` (`npm run spike`): copies the fixture's `request.json` and `sources`
      into a temp pack folder, runs the exact command from `docs/RUNNER.md` §2 (Node
      `child_process.spawn`, prompt on stdin from `generateTexts`), prints the stream
      events as one line each, writes `stream.jsonl`, then runs `checkPack` on the result.
- [ ] Answer every checkbox in RUNNER.md §8 and write the answers there.
- [ ] Run it twice with `language: de-CH` and once with `en-GB` on the same sources;
      `checkPack` passes (or the repair prompt fixes it in one round).
      *Done so far (2026-11-28): one de-CH run with Opus, no repair needed: 35 exercises,
      0 errors, 2 warnings, 615 s. Left: one more de-CH run and the en-GB run.*
**Done when** a real pack comes out of the CLI and passes `checkPack`, and RUNNER.md has
no open questions.

## M1 · Scaffold from Flashcards (1 day)
- [x] Vite + React 19 + TS + Tauri v2, `package.json` like Flashcards (add
      `markdown-it`, `markdown-it-container`, `pdfjs-dist`, `zod`; dev: vitest, @types).
      Dev port **1450**. Identifier **`com.michi-121.prep`**, product name **Prep**,
      publisher `michi-121`. Version `0.1.0` in the three places.
- [x] Copy the styles and shared components listed in `docs/DESIGN.md`; Prep's accent.
- [x] `lib.rs`: main + overlay windows built in Rust with the navigation guard, tray,
      single instance, global hotkey (`CommandOrControl+Alt+P`), `settings.rs`, `db.rs`
      (rusqlite, `db_select`/`db_batch`, `schema/001_init.sql` with the tables in SPEC →
      Data), `open_link` allow-list, login item, update check + updater, What's new.
- [x] The updater key (see CLAUDE.md → Releasing): its public half goes into
      `plugins.updater.pubkey`, empty until then, and `install_update` refuses without it.
- [x] CSP as Flashcards plus `worker-src 'self'` (pdf.js).
- [x] `npm test` runs `src/lib/pack/pack.test.ts` green; `cargo test` green.
- [ ] The owner looks at it once: the window, the hotkey and the overlay's animation, the
      tray's click and menu. (Checked so far: the hidden app over CDP, and headless
      screenshots of the pages.)
**Done when** `npm run tauri:dev` shows an empty library and Settings with every section,
the hotkey opens an empty overlay frame, and the tray works.

## M2 · Packs on disk (1 day)
- [x] Rust: packs folder (setting, default `Documents\Prep`, created on first use);
      `create_pack(meta) -> id` (slug, folders, copies sources picked in a dialog or
      dropped — dropped files arrive as paths from Tauri's drag-drop event *in Rust*, never
      from the UI), `pack_files(id)`, `read_pack_file(id, rel)` (bytes/text, inside-the-pack
      check), `write_request(id, json)` (validated with serde), `rescan_packs()`,
      `delete_pack(id)` (to the OS trash), `reveal_in_folder(id, rel?)`, `open_file(id, rel)`.
- [x] DOCX/PPTX → `.txt` on import (zip + quick-xml, paragraphs/slides in order).
- [x] Settings → data: the packs folder (Open, Move…).
- [x] Library screen and New pack screen per SPEC (no run yet: "Make pack" creates the
      folder + request.json and shows the pack).
- [x] Load the example fixture as a pack ("Settings → data → Load example pack", dev builds
      only) so M4 has real content without a run.
- [x] Checked in the bundled build over CDP: a simulated drop of the three PDFs plus Word
      and PowerPoint files, a restart, renamed/copied/missing folders, deleting through the
      dialog into the real recycle bin, the library in dark and light. A real move from C:
      to D: (`packs_move_to_another_drive_for_real`, an ignored test).
- [ ] The owner tries once what can't be automated: a drag from Explorer, Add files, Move…
      (its dialog), Open, Show in folder.

**Done when** you can make a pack from three PDFs, see it in the library, restart, and
it is still there; the folder on disk matches SPEC → Data.

## M3 · The runner (2 days)
- [x] First: does `--resume` still find a session after its pack folder was renamed or
      moved (M2 allows both)? Yes, also on another drive (RUNNER §9). A session that is
      gone starts a new one.
- [x] `claude.rs`: find + version (§1), spawn (§2) with Job Object / process group, stdin
      prompt, system file, env cleaning, stream reader → `run-progress` + `stream.jsonl`,
      cancel, stall/total timeout, queue (one at a time, persisted in `runs`).
- [x] Tray: the running pack and Cancel in the menu, its step in the tooltip; Quit asks
      while a run is going. Add `tauri-plugin-notification`.
- [x] UI: run band with the task checklist (RUNNER.md §3), current step, elapsed, log; tray + overlay
      Runs tab; notifications.
- [x] After a run: `read_pack_outputs` → `checkPack` → repair loop → status (RUNNER §4).
- [x] Failure handling table RUNNER §5, including "waiting for the limit" with a timer.
- [x] Settings → claude: status, Test (§7), path, model, effort, repair rounds, timeout, API-key switch.
- [x] First-run card.
- [x] Checked in the hidden bundled build over CDP. With a stand-in for `claude` (a
      `.cmd`): New pack to ready with one repair, errors left → "needs a look" → Try to
      fix, limit → waits → goes on in its session, model fallback, gone session, refused
      runs (API key, MCP, wrong folder), cancel from the overlay, Prep killed mid-run (no
      process left; interrupted → Continue), the guards. With the real CLI (haiku): Test,
      the network cut mid-run through a local proxy (retries show, a clear message after 3
      minutes), Continue in the same session, Cancel (no process left).
- [x] **The full real run in the app** (2026-11-29, Opus, de-CH with en-GB terms, on the
      subscription: `apiKeySource` "none"). example → ready, 0 errors, 3 warnings, no repair.
      Not in one go: Prep exited 79 s into the run (the owner clicked Quit while trying the
      tray, so as it should), and Continue finished it in the same session
      (31 turns, 602 s). An earlier try was stopped when the computer was low on memory.
- [x] The checklist stayed empty after Continue: Claude updates the tasks of the run before
      (ids 1 to 5), which a new `Watch` didn't know. They are kept with the session now
      (`runs.tasks`). Checked with the stand-in: Prep killed mid-run → Continue, a repair, a
      gone session. Not yet seen with a real resumed run, and going on after the limit only
      through the same code.
- [x] Quit asks in the main window: Enter, Esc and Keep going keep going (in the Windows
      dialog Enter quit). Checked with the stand-in; the tray's own click was not.
- [x] the owner tried the test app and signed M3 off ("all good", 2026-11-29). Its data shows
      the first Cancel (now Stop for now), Continue and Quit. It shows no notification run
      and no Choose… in the last two builds, so both are checked again in M7.
- [x] Cancel completely (the owner, 2026-11-29): Cancel on a pack that was never made asks
      once, stops Claude and puts the pack in the recycle bin (`discard_pack`); "Stop for
      now" keeps it. Pack screen, overlay, tray. A pack that has been made is refused in
      Rust too. Checked with the stand-in, except the tray's and the overlay's own clicks.
- [x] The overlay's own opening animation, "the pack comes together" (the owner, 2026-11-29;
      it was Flashcards' flip). Checked frame by frame, light and dark: nothing past the
      window. The owner found the first one (640 ms) a bit slow: now 400 ms, all of it done
      by 580 ms, closing 160 ms. He called that good.
- [x] Clicking a notification opens the pack: on Windows through
      `tauri-winrt-notification` (the plugin doesn't report clicks). Built; the click is
      not proven (next point). On macOS a click does nothing special.
**Done when** "Make pack" on the example sources produces a ready pack in the app without
touching a terminal, Cancel leaves no process behind, and pulling the network mid-run
ends in a clear message.

## M4 · Showing the pack (2 days)
- [x] Guide renderer (DESIGN → The guide) + TOC + live reload while a run writes (a
      second after the last write; only changed sections are drawn again).
- [x] Exercise engine in `src/engine/` (plain TS + DOM) + React wrapper saving `attempts`
      and `practice`; filters, exam mode; words from `uiWords`. Unit tests: render the
      fixture, fill the solution, every card shows full points.
- [x] Reset keeps the attempts as history: `practice` notes the last one, and those up to
      it don't count (`src/lib/store/practice.ts`). M6 saves its answers with `saveCheck`
      from there, so both windows count the same.
- [x] The gaps' word list is sorted by the alphabet: in the fixture the bank is in the
      order of the gaps, which gave the answers away.
- [x] Grading: what is shown as the solution is right when it is typed (C1 showed "Regress
      (Rückgriff)" and refused it); `1,234.5` and `1.234,5` are numbers, and `0,125` is
      an eighth, not 125.
- [x] Coverage tab, Check tab (errors/warnings/result notes/run history). The check is done
      again on the files as they are now.
- [x] Files tab with previews (pdf.js with a bundled worker, images as `blob:` URLs of
      the bytes from Rust, text/MD/JSON), Open, Show in folder. pdf.js needs its WebAssembly
      decoders for scans (fax, JBIG2, JPEG 2000): `vite.config.ts` puts them in `pdfjs/`,
      and its worker may load them under the CSP.
- [x] Checked in the hidden bundled build over CDP with the fixture pack, no run: all 33
      exercises filled in through the page (the form fields with the solution as it is
      shown), the score over tabs and a restart, reset, filters, exam mode, a check from
      "another window", Coverage's links, every kind of preview (a JPEG 2000 and a fax scan
      decoded), a guide that grows (progress events by hand), gaps and a broken
      `exercises.json`, the run history (rows by hand), dark, light, light eye comfort, and
      720 px wide. No console errors.
- [ ] Not checked: a real run writing the guide, a real log opened from the Check tab, dark
      eye comfort, a JBIG2 scan, macOS.
- [ ] The owner reads the guide and does a few exercises (the example pack is in the dev
      build, with nothing answered yet).
**Done when** the example fixture pack is fully usable in the app: read the guide, do all 33
exercises with correct grading, see coverage, browse every file.

## M5 · Exports (1 day)
- [x] PDF: hidden print window + `print_to_pdf` (Flashcards), localised file name.
- [x] Standalone HTML: build the engine as an IIFE (second Vite build, `vite build --config
      vite.engine.config.ts` → `src/engine/dist/engine.iife.js`, imported `?raw`), inline
      CSS + JSON + words. Test: export the fixture, load it in a headless browser
      (vitest + happy-dom or playwright), fill the solution, expect full score.
- [x] Files tab: "Open in browser" for HTML exports (only in `export/`).
- [x] Glossary → Flashcards file.
- [x] "Export automatically when ready" (not the PDF on macOS: its print panel would open
      by itself).
- [x] Zoom (the owner, 2026-11-29: documents are hard to read on some screens): 50 to 300%
      and full width for every tab of a pack, with Ctrl and +, − or 0 and Ctrl with the
      wheel. Kept in `settings.json` (`docZoom`, `docWide`). PDF pages are drawn again
      at the new size.
- [x] Checked in the hidden bundled build over CDP with the example pack, no Claude run:
      PDF and HTML from the menu (9 pages, compared page by page with the reference), what
      Rust refuses, the print window gone afterwards, "Export when ready" (a finished run
      put in by hand), zoom by keys and wheel and the full-width button at 1920 and 1080 px. The
      exported HTML in headless Edge at 390 px with no network: one exercise checked, no
      problems. All 33 get full marks in a test that runs the exported page (happy-dom).
- [x] Checked after that, the same way: zoomed pictures, a touchpad's pinch (sent as real
      wheel input: the document zooms, the window doesn't), light and both eye comforts at
      150%, the bold italic on the PDF's page 4. Flashcards' own import code, on its test
      database, takes the cards (31 of 31) and the longest texts Prep allows.
- [x] Found by it and fixed: a subject over 60 characters made Flashcards refuse the whole
      file (its folder names end there); a PDF preview at 100% had a scrollbar and lost its
      right edge.
- [x] Checked in the visible app (the owner said yes, 2026-11-29): "open" starts Acrobat and
      "open in browser" Chrome, both from the Files tab; the Flashcards save dialog,
      cancelled (no file, no error) and saved, and Flashcards' import code takes that file.
      The guide at 175% at 3440 px, normal and full width.
- [ ] Needs another device: a real phone, a real touchpad, macOS. Not clicked: "Open shared
      set" in Flashcards itself (it would add to the owner's real sets; its code was run).
- [ ] The owner says whether the zoom is comfortable to read with.
**Done when** the exported PDF looks like the hand-made study guide
and the HTML works offline on a phone.

## M6 · Overlay (1 day)
- [x] Practise mode (item picker: mistakes → unchecked → rest; one item per screen;
      Enter to check / next), Runs mode (M3), Drop mode (mini New pack).
- [x] Overlay sizing/fit and the open/close animation from Flashcards; Ctrl+1–3 (M1).
- [x] The "⋯" menu (SPEC → Overlay). "Practise in overlay" on a pack.
- [x] An exercise's explanation often has the answers of its other items (D1: all four).
      It waits until no other item of that exercise is left in the round.
- [x] Found by it and fixed: the main window kept the card last clicked in as it was,
      also while the overlay was in front, so its score missed answers to that exercise
      (`Engine.load`). A long body squeezed the overlay's header from 40 to 30 px.
- [x] Checked in the hidden bundled build over CDP, with its own identifier and packs
      folder and a stand-in for `claude` (no usage): a round of 10 with Enter, 6 / 16 in
      the overlay, in `attempts` and in the main window, whose focus was in a card of the
      pack; the next round drew all 8 items with mistakes first; looking at solutions
      saves nothing; Enter on an empty field and held down; an open question by keys
      (Enter never grades it); "⋯", Esc, Tab. Drop with the three PDFs: title, language
      hint, the run in Runs, cancelled; New pack's list stayed empty, and a drag over one
      window shows only there. What the overlay may not call is refused; a forged
      "make-pack" for a made pack starts nothing. Pictures of multiple choice, true or
      false, a table row, gaps and open questions, dark and light. No console errors.
- [ ] Not checked: the real hotkey over another app, the visible window growing with a
      long question, dragging from Explorer (the drop was simulated), Drop staying open
      when Explorer is clicked, Add files' dialog over the overlay, choosing from a list
      with Enter, a click on "practise in overlay", a real run started from Drop, eye
      comfort, macOS.
- [ ] The owner: Ctrl+Alt+P over another app, answer 10 items, look at the score in the main
      window; in Drop, drag a PDF in from Explorer.
- [ ] Runs: Export for a finished pack (SPEC) is not built. Open leads to the pack, where
      Export is. Build it, or take it out of the SPEC?
**Done when** Ctrl+Alt+P over any app lets you answer 10 items from a pack and the main
window's score reflects them.

## M6b · Chat (the owner, 2026-11-29)
A chat beside a pack, to ask about the topic, a file or a section (SPEC → Chat, RUNNER §10).
- [x] The flags tried first on the real CLI with haiku (RUNNER §10).
- [x] `chat.rs`, tables `chats` and `chat_messages`, settings, commands for the main window
      only; deleting and moving packs stops their answers first.
- [x] What a question is about (following the screen, pinned, picked, a marked passage, the
      buttons on exercises and objectives), the texts for Claude, links in answers.
- [x] The panel: streaming, stop, new answer, changing a question, several chats, ready
      questions, model, width, drafts, a sign of a new answer, Ctrl+L.
- [x] The tabs go by their own width (container queries), not the window's.
- [x] Checked in the hidden bundled build over CDP, with its own identifier and packs folder
      and a stand-in for `claude`: all of the above; a session that is gone; the limit; more
      tools than reading refused; a chat and a pack deleted while answered; Prep killed while
      answering (no process left, "ask again"); two chats at once; what the overlay may not
      call; 720 to 3440 px, dark, 150%. No console errors.
- [x] With the real CLI in the app (Opus): a wrong answer in D1 explained in Swiss German
      from an English button, and a follow-up with the right files and pages (looked up).
- [x] Found by it and fixed: a follow-up after changing the tab was answered about the
      section on the screen; the ready questions didn't notice a check; the texts of an
      answer stayed in the data folder after a crash.
- [ ] Not checked: the real usage limit, a chat during a real run, moving the packs folder
      while answering, whether Claude keeps to exam mode, a scanned PDF page, very long
      chats, copy (the clipboard is the owner's), macOS.
- [ ] The owner: open a pack, Ctrl+L, ask about a section; mark a passage → "Ask about this";
      check an exercise with a mistake → "Claude fragen" → "Why was I wrong?".

## M6c · Highlights and motion (the owner, 2026-11-29)
Highlight a passage and ask about it; nothing "just closes" any more (SPEC → Highlights,
DESIGN → Motion).
- [x] Highlights: the CSS Custom Highlight API, so the guide's HTML stays untouched; anchors by
      text and surroundings; the bar, the list, asking; step 005.
- [x] `Presence`, used for the chat (also when its pack is left), its list, picker, ready
      questions, quote and errors, dialogs, menus, notes, the run band and its log, What's
      new, the drop veil and the overlay's menus.
- [x] Checked in the hidden bundled build over CDP (stand-in for `claude`): highlights with
      real mouse input, over table cells, after a tab change and a reload, replaced, recoloured,
      removed, lost; animations stopped halfway, and then gone; opened again while
      closing; motion calm and off; dark, eye comfort at 150%, 720 px. No console errors.
- [x] Found by it and fixed: an old rule turned off the animation of everything directly on a
      screen; a question and its answer were each added twice; a highlight's entrance in the
      list brought a scrollbar for a moment; the marker paled the text under it.
- [ ] Not checked: how it feels at full speed (only stopped frames were looked at), the run
      band, What's new and the drop veil going, the exported HTML's solutions, macOS (no
      highlights before 17.2).
- [ ] The owner: highlight a sentence, then "Ask Claude"; open and close the chat, a menu, a
      dialog and a solution. Too slow, too fast, too much?

## M6d · The guide in the overlay (the owner, 2026-11-29)
- [x] The Guide tab (SPEC → Overlay): sections, search, and from a question to what explains
      it and back. Practise stays while another tab is shown.
- [x] `read_guide`: the overlay may now also read `guide.md` and `coverage.json`.
- [x] Which section explains an exercise was looked at for all 33 of the fixture. Counting
      terms first sent B2, F2 and G2 to the wrong one; objectives first is right for them.
      A2, A3 and A5 are nowhere in its coverage.json, so they have no link.
- [x] Checked in the hidden bundled build over CDP: the sections, search and its places, the
      same height for all, a round with half an answer kept through Guide and Runs, exam
      mode, what the overlay may read, dark. No console errors.
- [x] Found by it and fixed: a section without scrolling wasn't kept, and coming back to the
      tab would have jumped to the place an earlier question had asked for.
- [ ] Not checked: the real hotkey and window, a real pack in another language, macOS.
- [ ] The owner: in the overlay, Ctrl+2; search for a word; "guide" beside a question and back.

## M7 · Change, polish, release (1–2 days)
- [x] Change… (revise) with scope + language change, `.history` undo, Make again (SPEC →
      Change…). Continue says a stopped change again, also in a new session.
- [x] Found while building it and fixed: results were kept by the exercise's id only, so
      after a change old answers would have counted for another question (fingerprints).
      After undoing, "try again" would have made a finished pack anew: it lost its session.
- [x] Daily DB backup (M1).
- [x] `.preppack` export/import, with its rows in Settings → data. Without `export/`: Prep
      opens a pack's exported pages in the browser, so none may come from someone else.
- [x] Library: groups that fold, sort, score, objective dots, marks, a new pack drops in.
- [ ] Motion pass, and eye comfort and dark on every screen. (Done in all four looks: the
      library. The change dialog and Settings → data only in light eye comfort.)
- [x] The monochrome tray icon; README; CHANGELOG `0.1.0`; `release.yml`, `ci.yml` and
      `changelog_notes.py` from Flashcards. A fresh clone passes `npm ci`, the typecheck and
      the tests without the course PDFs; the workflows themselves have not run.
- [x] pdf.js 6.5.438: up to 6.2.107 a PDF could run JavaScript (GHSA-hq66-cqwq-w95j).
      `npm audit` finds nothing now.
- [x] Checked in the hidden bundled build over CDP, with its own identifier and packs folder
      and a stand-in for `claude` (no usage), by clicking: a change to A1 takes only A1's
      result out of the score and keeps its attempts; a change stopped, and continued with
      the same text in the same session; what was typed stays; the undo question, answered
      with cancel; the language dialog (not started); all three course PDFs with the new
      pdf.js; folding and sorting, kept; the new pack's animation stopped halfway; what the
      overlay may not call.
- [ ] Only in Rust tests, not clicked through in the app: undo and Make again (they remove
      files, and a safety check left that to the owner), `.preppack` (its dialogs are native).
- [ ] Not checked: a real change or translation by Claude, a change during the usage limit,
      scans (fax, JBIG2, JPEG 2000) with the new pdf.js, the tray icon on a real taskbar and
      when its mode changes, macOS.
- [ ] The owner: in a pack they can spare, Change…, then Undo last change…, then Make again… and
      undo that; save a pack as a file and open it; look at the tray icon.
- [x] The public repo with its `release` environment (only `v*` tags), the updater key, its
      two secrets and its public half. The public history starts with one commit: the one
      before has private course material (CLAUDE.md, Layout).
- [x] A typed unit made a right number wrong ("6 m"), unless it was a currency or %. Found
      by the new example pack.
- [x] First release: v0.1.0 (2026-11-29). All jobs passed, also the Rust tests on Linux. Of
      the published files, the sums and the updater signatures of all three systems were
      checked against the public key. Not installed yet, and no update from it yet.
- [x] v0.1.1: the chat's effort, picked beside the model (the owner, 2026-11-29). In the app
      with a stand-in for `claude`: it gets the new effort with the next question, in the same
      session; 300 px wide with exam mode. Released and checked as v0.1.0. On 404canvas.ch
      since then.
- [x] v0.2.0: folders in the library, as in Flashcards, dragging packs into them and out, and
      dropping `.preppack` files on the library (the owner, 2026-11-29). Dragging a pack out
      of the window as a file, as Flashcards does, is not there.
      In the hidden bundled build over CDP, with its own identifier and packs folder: every
      way to drag and Escape, a click still opens, edge scrolling, the folder's buttons, the
      ⋯ menu's question (cancelled), a restart, and a good, a broken and another file dropped
      together. Not checked: a real mouse and real file drops, making a pack in a folder, macOS.
- [x] Dragging packs, their files and new exports out of the window, and pasting materials
      (the owner, 2026-11-30). In v0.3.0. `drag` is a copy without its Linux part
      (`src-tauri/vendor/drag/Cargo.toml` says why).
- [x] The owner tried it and found it slow (2026-11-30). Measured in the hidden debug build:
      making the `.preppack` took 920 ms, now 40 ms. During our own drag no window heard
      anything before it was over, now after 5 ms (with a stand-in for the drag that keeps the
      main thread as busy). A pack is now its PDF and HTML file, made 0.5 s after the pointer
      comes to it, and the drag is asked for 8 ms after it leaves the window. The exercises
      tab was drawn empty first: the page went from 2870 to 780 px and its scrollbar went and
      came back. Now it is one step.
- [ ] The owner: drag a pack onto the desktop (a PDF and an HTML file) and, with the setting
      changed, as a pack file; out and back onto a folder; a file from a pack's Files tab onto
      the overlay's Drop tab, which lights up meanwhile; a file from Explorer onto it.
- [x] v0.3.0 (2026-11-30): the above, and 2 backups by default. All jobs passed, also both
      macOS builds of `drag`. The sums and updater signatures of all three systems were
      checked against the public key. On 404canvas.ch, which had stayed at v0.1.1. Not
      installed yet, and dragging was not tried on macOS.
- [ ] v0.1.0 installed, updating itself to v0.1.1.
**Done when** v0.1.0 installs from GitHub on Windows and updates itself to v0.1.1.

## M8 · From a website (the owner, 2026-12-01)
Name a website, say what you need, and get it into a new pack, with nothing to install
(`docs/SITES.md`). The extension stays, in case a sign-in doesn't work there.
- [x] The sign-in window, downloads with its sign-in, the extension's chat and search in Prep, the
      screen, and adding to New pack.
- [x] Tested in the real hidden app with an invented website (`scripts/site-e2e.mjs`): what was
      tested, found and not tested is in SITES.md.
- [x] Prep's own browser, following and reading a search in it (the owner, 2026-12-01). Tested as above.
- [x] New pack: "Add folder", and files that are only context. Unit tests only: not the native
      dialog, nor what Claude makes of context files in a real run.
- [x] The browser opens directly, without the screen before it, and has animations (the owner,
      2026-12-01).
- [x] Easier to find things (the owner, 2026-12-01): tabs and a search in Settings, a search in the
      library, pack files where packs are, grouped menus, and the ways to add material beside
      each other. Tested with `scripts/overview-e2e.mjs`. The extension stays as a way out, in
      Settings → data, until the owner has signed in to the real course site.
- [x] The browser extension is out of Prep (the owner, 2026-12-01). What it left on a computer goes
      at the first start: tested in the real hidden app, with an invented entry of Prep's and one
      of another program. The repo `prep-extension` stays as it is. In v0.6.0.
- [ ] The owner: look at the browser and how it moves: pages where they belong, also after resizing, hiding the chat
      and on another screen; a search that can be watched; closing the window.
- [ ] The owner: sign in to the real course site, search it, and add the result to a pack. Does the
      sign-in work, is everything there, and is it little enough? It decides about the extension.
- [ ] macOS.

## Later (not now)
- Web version like Flashcards' (exercise practice only; generation needs the CLI).
- Spaced repetition over exercise items.
- More output types from the same sources: a one-page cheat sheet, an exam simulation
  with a timer and mixed items across packs.
