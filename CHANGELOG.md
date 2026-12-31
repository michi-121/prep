# Changelog

All notable changes to Prep. Newest first. Each release: Added / Changed / Fixed / Removed, one line per change a user would notice.

## [2.4.0] — 2026-12-31
### Added
- Settings has the release history beside the update check: every version so far, each opening to what it brought.
### Fixed
- Lists that drop down from a button unroll with their words standing still. Before, the words slid down, or up on closing, and looked bolder for a moment.
- Changes under an opened version are set in, as they were meant to be.

## [2.3.1] — 2026-12-31
### Changed
- Every dropdown opens in the app's own look, also in the exercises, the chat and the overlay. So do the subject suggestions.
- Scrollbars are slim and rounded, the same in all windows and in the app's colours.

### Fixed
- The button that opens a menu at the top of a page no longer seems to nudge when pressed.

## [2.3.0] — 2026-12-31
### Added
- "Practise next" can be put away: "Not today" hides it until tomorrow, "Turn off" for good. Settings → Packs brings it back.
### Changed
- "Practise next" says what it is, and each topic says how it went instead of only showing a coloured dot.
### Fixed
- The app's icon is gone from the title bar, as it was meant to be.

## [2.2.1] — 2026-12-30
### Fixed
- Files tab: picking a file no longer makes the page jump and flicker when it is scrolled down.
- "Practise next" only suggests exercises from packs you have started.
- After an update Windows shows the new icon in the taskbar, not the old one it had stored.

## [2.2.0] — 2026-12-30
### Added
- "Practise next" above your packs: the objectives that need it most, nearest exam first. Click one to go to its exercise.
### Changed
- A calendar of Prep's own for the exam date, also with the arrow keys.
- A new icon.
- On Windows 11 the title bar has the app's own colour, light or dark, without the icon and name.
- The library stays quick with many packs: after an answer only that pack is read again.
- Uses less disk space: browser parts it never needed are no longer downloaded.

## [2.1.0] — 2026-12-15

### Added
- Files tab: "save as PDF" for Markdown files, such as one you saved from the chat, and "save a copy…" for any file.
- The exported exercises also open on a phone that shows the file without running it (a preview, a mail or chat app): you see every exercise and can open its solution. A note says to open the file in a browser to check your answers.

### Changed
- PDFs and the exported exercises are in the colours you chose in Settings → Look.

## [2.0.0] — 2026-12-14

### Changed
- Prep has a new address. If you have version 1.1.0 or older, don't install this over it yourself: update inside the app to 1.1.0 first, then press "get version". That brings your data along.

## [1.1.0] — 2026-12-14

### Changed
- Prep is moving to a new address. The next version has to be downloaded once by hand: Prep tells you when it is there, gets your data ready for it and opens the download page. After that, updates install from the app again.

## [1.0.1] — 2026-12-07

### Changed
- The number of exercises now counts the answers you give, and each choice is a ceiling: fewer about 40–60, normal about 80–120, more about 150–200. Before, "normal" could mean more than 200. New pack and Settings show the range.
- Exercises leave out easy filler (questions that only ask a definition, give the answer away or repeat another one) and spend the answers on applying, calculating and spotting traps. Tables are shorter. Packs made before keep their exercises.

## [1.0.0] — 2026-12-05

The first stable version.

### Added
- Settings → Look → Colorway: six colour sets for the app (plum, ink, lagoon, berry, slate, espresso), each in light and dark. Eye comfort keeps its own warm colours.

## [0.6.0] — 2026-12-01

### Added
- Get materials from a website: name it and say what you need and what not. Prep goes through its pages and makes one short document, word for word, with only the files you need. Change what you want without a new search, then add the result to a new pack.
- New pack → "From a website" opens Prep's own browser, with tabs, back, forward, reload, an address bar and the chat beside the page. Sign in to websites there. Some sign-ins, such as Google's, usually don't work in it. You can sign out of all websites in Prep at any time.
- Watch a search in that browser while it goes from page to page. Pages that only show something with scripts can now often be read too. This loads pages a second time and runs their scripts with your sign-in. Close the browser, and that only happens for pages that show nothing without their scripts.
- New pack: "Add folder" lets you choose a folder, then which of its files to add.
- New pack: set a file to "context" if it should only show Claude the course, the level or what matters, such as an old exam. It gets no part of the guide or exercises of its own. Older versions of Prep can't open packs with such files.
- Find a pack by its title, subject or folder, also when it is in a folder. Find a setting by what it is about.

### Changed
- Settings has five tabs instead of one long page.
- Save a pack as a file under Export, and open one from the library's ⋯ menu. Both were in Settings → data.
- A pack's ⋯ menu is in groups. Web imports is only in the bar at the top when there are some.

### Removed
- The browser extension, which was never released. Prep's own browser takes its place. At its first start, this version removes its connection to your browsers. Files already in Web imports stay. If you added the extension to a browser yourself, remove it there too.

## [0.5.1] — 2026-11-30

### Added
- Web imports is in the bar at the top, with how many files are waiting.

### Fixed
- When the browser extension hasn't been released yet, its setup says so.

## [0.5.0] — 2026-11-30

### Added
- Edit a pack's title, subject and exam date: ⋯ → Edit details. Your scores, guide and exercises stay as they are.
- Ask for a file in the chat, such as a summary or a word list. You can look at it, save it to the pack or somewhere else, and save Markdown files as PDF. Nothing is saved until you click. This is new: if Claude writes a file as normal text, without save buttons, ask for it again as a file.

## [0.4.1] — 2026-11-30

### Added
- Browser extension for Chrome and Edge (not published yet, and Brave, Vivaldi, Opera and Chromium are not tested yet): choose pages and files on websites where you are signed in, and send them to Prep. Settings → browser extension has a step-by-step guide, and also updates, repairs and removes it.
- Web imports: files from the extension wait here until you add them to a new pack or delete them. Each shows where it is from.
- Drop folders and ZIP files on New pack, then choose which files to add.

### Changed
- Before a new version changes anything, Prep backs up its database and settings. If it can't, it leaves the database as it is. Daily backups are now always on.
- If this computer has API settings for Claude, such as ANTHROPIC_API_KEY, Prep asks whether to use them before it starts Claude, because using them can cost money. If you had already turned on the API key, it stays on.
- A pack's exercises open about as fast as its other tabs.

### Fixed
- Settings → Test no longer says "your subscription" when a token, an API key or another server is used.

## [0.3.0] — 2026-11-30

### Added
- Drag a pack from the library out of the window to share it: onto the desktop, into a folder, a mail or a chat. It arrives as two files anyone can open: the study guide as a PDF and the exercises as HTML (on a Mac only the HTML file). Settings → data can make it a .preppack file instead. Dragging it onto a folder in Prep still puts it there.
- Drag any file of a pack out of the window, from its Files tab. A PDF or HTML file you have just exported can also be dragged from the "Saved" message.
- Paste files into New pack and the overlay's Drop tab with Ctrl+V (⌘V on a Mac): files you copied in Explorer or Finder, and pictures such as screenshots.

### Changed
- Saving a pack as a .preppack file is much faster, because files that are already compressed, such as PDFs, are stored as they are.
- New installations keep 2 backups instead of 7. If you already use Prep, your number stays the same. You can change it in Settings → data.

### Fixed
- Opening a pack's exercises no longer makes the page jump, and nothing moves sideways any more between short and long screens.

## [0.2.0] — 2026-11-29

### Added
- Folders in the library. "New folder" makes one, and a pack you make inside a folder goes into it. Each folder shows how many packs it has and when the next exam is. Inside it, you can rename or remove it; its packs stay.
- Drag a pack onto a folder to put it there, or onto "New folder" to make one for it. Inside a folder, drag it onto "All packs" to take it out. Escape cancels. A pack's ⋯ menu can do it too.
- Drop .preppack files on the library to add their packs. Inside a folder, they go into that folder.

### Changed
- Going back from a pack, New pack or Settings returns to the folder you were in.

## [0.1.1] — 2026-11-29

### Added
- Choose in the chat how long Claude thinks before it answers: low, medium or high effort, beside the model. Low is the fastest.

## [0.1.0] — 2026-11-29

### Added
- Exam prep packs from course materials: a study guide and self-correcting exercises, written by Claude Code on your subscription.
- A language for every pack (Swiss German, German, English, French, Italian, Spanish, or the same as the materials) and an optional second language for technical terms.
- The app itself: a main window, a tray icon, and an overlay on Ctrl+Alt+P (⌘⌥P on a Mac).
- Settings for the overlay, Claude, new packs, practice, the look (light, dark, eye comfort, motion), backups and updates.
- New pack: drop or add PDFs, pictures, text, Word and PowerPoint files, and choose the language, depth and exam date. Claude then makes the pack.
- While Claude works, the pack shows its checklist, what it is doing, the time and a log. The tray and the overlay's Runs tab show it too, and you can end it from all three: Cancel throws the whole pack away (to the recycle bin), Stop for now keeps it so you can continue later. A pack that has been made is never thrown away by this.
- Every pack is checked when Claude is done. Claude gets the problems back to fix; if some are left, they are listed and you can have it try once more.
- Packs are made one after another. When your Claude limit is used up, Prep waits and continues by itself.
- A run that was stopped or failed can be continued from where it was, and the message says what went wrong (not signed in, no internet and so on).
- Notifications when a pack is ready, needs a look, failed or waits for your limit. On Windows, clicking one opens the pack.
- The overlay opens with its own animation: loose sheets come together as a pack.
- A setup card when Claude Code is missing or not signed in, and its status, a test and its location in Settings.
- The library shows your packs as stacks of paper and notices folders you rename, copy, remove or put back.
- The study guide in the app, with its contents beside it. It grows while Claude writes it.
- Exercises that check themselves: multiple choice, true or false, tables, calculations (with or without the unit) and short answers, gaps, and open questions with a model answer. Your answers and score are kept. Show only what you haven't checked or got wrong, or turn on exam mode, which hides the solutions until you check and shows the time.
- Coverage shows, for each learning objective and term, where the guide explains it, which exercises practise it and how they went. Anything missing is marked.
- Files shows everything in a pack, with previews of PDFs (scans too), pictures, text, Markdown and JSON.
- Check lists the problems and warnings, what Claude added from general knowledge, questions for your teacher, and every run with its log.
- Export the study guide as a PDF and the exercises as one HTML file that works offline, also on a phone. Both can be made by themselves when a pack is ready (Settings; on a Mac only the HTML file).
- Export the glossary as cards for Flashcards.
- Zoom in a pack, from 50 to 300%, and a full-width view for large screens. Ctrl with +, − or 0 and Ctrl with the mouse wheel work too. Prep remembers both.
- Practise in the overlay, one question at a time: your mistakes, mixed with what you haven't checked, so you get through everything. Enter checks and goes on, and your score in the main window follows. Start it from a pack too, with "practise in overlay".
- Read the study guide in the overlay, section by section, and search all of it. "Guide" beside a question opens the part that explains it, and you come back to the same question and round.
- Start a pack from the overlay: drop files in its Drop tab, check the title, language and depth, and Claude makes it. Drop stays open while you drag files in.
- A ⋯ menu in the overlay: a new round, this exercise or the study guide in the main window, a new pack, and settings.
- Ask Claude about what you are learning, in a chat beside every pack (Ctrl+L, or "Ask Claude"). It knows which section, exercise, or page of a file you are looking at, how your exercises went and when the exam is, and can read the whole pack but never change it. You can also pin or pick what a question is about.
- Mark a passage anywhere in a pack or in an answer and choose "Ask Claude". It stays underlined until you have asked. Exercises and objectives have an Ask Claude button too.
- Highlight passages of the study guide in yellow, green or pink, and ask Claude about them. They are listed beside the guide and stay on the right words when the guide changes.
- Answers appear while Claude writes them, in the pack's language. Their links open the section, exercise or page they come from. You can stop an answer, get a new one, change an earlier question and copy answers.
- Ready questions that fit what you are looking at, such as "Give me a hint", "Why was I wrong?" or "Quiz me". In exam mode, Claude is told to give hints instead of solutions.
- Keep several chats per pack. Answers go on while the chat is closed. Drag its edge to change its width, and choose its model in the chat or in Settings.
- Menus, dialogs, messages, the chat and solutions now close with an animation too, and tabs and questions move in. Settings has calm and off.
- Change a finished pack: say what should be different in the guide, the exercises or both, or choose another language and Claude translates all of it. "Make again" starts over from your materials.
- Undo the last changes to a pack, up to 10. A change that was stopped can be continued or undone.
- When an exercise changes, its old result no longer counts. The other exercises keep theirs.
- The library groups your packs by subject, which you can fold up, and sorts them by exam, recent use or name. Each pack shows its score and a dot for every learning objective. New packs drop onto the pile.
- Save a pack as a .preppack file, to keep or pass on, and open one as a new pack (Settings → data).
- A tray icon that fits light and dark taskbars.
- A pack can be deleted to the recycle bin.
- Settings: open the packs folder or move it somewhere else.
- A daily backup of your scores and your list of packs.
