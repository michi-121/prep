# Prep – design

Prep should look like it was made by the same hand as Flashcards, Dash and Lingo: warm
paper, ink text, IBM Plex, colour only where it means something. Start from Flashcards'
files and change as little as possible.

## Copy from Flashcards (then adapt)

| from `C:\dev\flashcards\` | to `prep\` | change |
|---|---|---|
| `src/styles/tokens.css` | same | prefix `--fc-*` → `--pp-*`; accent (below) |
| `src/styles/base.css`, `preflight.css`, `globals.css`, `index.css` | same | none |
| `src/styles/motion.css` | same | keep only what Prep uses; `data-motion` rules as is |
| `src/styles/overlay.css` | same | the frame (panel, header, tabs, popovers); drop study-screen tightening |
| `src/components/Dialogs.tsx` (`ask`) | same | none — never `window.confirm` |
| `src/components/motion/*` (CountUp, Confetti, useFlip) | same | Confetti only on a perfect section, calm/off respected |
| `src/components/WhatsNew.tsx`, `lib/app/changelog.ts`, `background.ts`, `theme.ts`, `hotkey.ts`, `events.ts`, `settings.tsx` | same | names |
| `src/screens/Settings.tsx` (`Section`, `Row`, `Switch`, `NumberField`, choice chips) | same | Prep's sections |
| `src/overlay/Overlay.tsx` (frame, header, fit, open/close animation, MemoryRouter) | same | Prep's modes |
| `app-icon.svg` | same | Prep's glyph |
| `src-tauri/src/lib.rs` (windows, nav guard, tray, hotkey, overlay fit, updater, login item, `print_to_pdf`, `open_link`), `settings.rs`, `db.rs` | same | Prep's commands; see PLAN |

## Colour

Keep every `--rt-*` token. Prep's own accent, not green (= correct) or rust (= wrong):
a **plum ink**, so a pack reads as "paper + fountain pen".

| set | `--pp-accent` | `--pp-accent-soft` |
|---|---|---|
| light | `#6b4a7a` | `#efe7f2` |
| dark | `#c3a6d3` | `#2a2230` |
| light + eye comfort | `#7f5a2c` (bronze, as Flashcards) | `#eadbbd` |
| dark + eye comfort | `#cf9d5c` | `#2d2519` |

Meaning, everywhere: accent = main action / selected / progress; `--rt-teal` = right;
`--rt-rust` = wrong, delete, a gap in coverage; `--rt-gold` = needs review, exam tip.

Language stamps: a small rounded box, mono caps (`DE`, `EN`, `FR`, `IT`, `ES`, `AUTO`),
ink border, slightly rotated (−4°) like a rubber stamp; the terms language as a lower-case
superscript (`DE·en`). Same stamp in the library, the pack header and New pack.

## Type
IBM Plex Sans for text, IBM Plex Mono for numbers in scores, stamps, file sizes and the run
log. Sizes as Flashcards. The guide uses Plex Sans at 15 px / 1.55 on screen and 10 pt
in print.

## Screens (rough layout)

```
Library
┌──────────────────────────────────────────────────────────────┐
│ ▤ Prep                                       update 1.1   ⚙  │
├──────────────────────────────────────────────────────────────┤
│ Packs                                  [ sort: exam ▾ ] [+ New pack]
│ Technik ─────────────────────────────────────────────────── ▾ │
│  ┌─────────┐╮  ┌─────────┐╮  ┌ ─ ─ ─ ─ ┐                      │
│  │ DE·en   ││  │ EN      ││  │ making… │   ← shimmer, 3/5     │
│  │Versiche-││  │Marketing││  │ Recht   │                      │
│  │rungen   ││  │ mix     ││  │         │                      │
│  └─────────┘╯  └─────────┘╯  └ ─ ─ ─ ─ ┘                      │
│  ▓▓▓▓▓░░ 142/218  ●●●○●●◐●     in 6 days                      │
└──────────────────────────────────────────────────────────────┘

Pack view
┌──────────────────────────────────────────────────────────────┐
│ ← Packs   Versicherungen  DE·en  W&G · exam Fri   ✓ ready    │
│ [Practise in overlay] [Export ▾] [Change…] [⋯]               │
│ Guide · Exercises · Coverage · Files · Check                 │
├───────────────┬──────────────────────────────────────────────┤
│ 1 Risiko      │ # Versicherungen – Lerndoku                   │
│ 2 Einteilung  │ ## 1 Risiko und Funktionsweise                │
│ 3 Haftpflicht │ ┃ Risiko = Wahrscheinlichkeit × Ausmass       │
│ …             │ ┃ …                                           │
└───────────────┴──────────────────────────────────────────────┘

Run band (under the header while Claude works)
┌──────────────────────────────────────────────────────────────┐
│ ● Making the pack · 6:42        ✓ Read the sources            │
│   Writing the exercises         ✓ Write the guide             │
│                                 ◐ Write the exercises         │
│   [log]                [Cancel] ○ Check the files             │
└──────────────────────────────────────────────────────────────┘

Overlay (Practise)
╭──────────────────────────────────────────────╮
│ Practise · Runs · Drop   [Versicherungen ▾] ⋯ ⤢ ✕ │
├──────────────────────────────────────────────┤
│ D1 · Vom Gang zum Tempo                 3/10 │
│ Kettenblatt 48 Zähne, Ritzel 16 Zähne,       │
│ Radumfang 2 m.                               │
│ Entfaltung      [ 6           ] m            │
│                                   [Prüfen ↵] │
╰──────────────────────────────────────────────╯
```

## The guide (screen and print)

The reference is a study guide made by hand (`docs/reference/`, only on the owner's computer).
Match its feel with the tokens:

- `##` sections: a full-width bar in `--pp-accent` with paper-coloured text (print: same).
- `###`: accent text with a hairline under it.
- Tables: header row on `--rt-panel-2`, hairline borders, zebra rows; `break-inside: avoid`.
- `::: formula`: rust left border 3 px on `--rt-note-err-bg`, title bold rust.
- `::: tip`: gold left border on `--rt-note-warn-bg`, label "Exam tip" in the pack's
  language (`uiWords(lang).examTip`) before the text.
- `::: box`: accent left border on `--pp-accent-soft`, title bold.
- `::: columns`: CSS grid, equal columns, 4 mm gap; each column a `box`.
- `::: checklist`: rows with a hollow square, hairline between rows.
- `{{term}}`: `--rt-ink-faint`, italic, 0.9em, in parentheses.
- Print: A4, 15 mm margins, 10 pt, no forced page breaks (they leave gaps), headings
  `break-after: avoid`, footer "Title · page n / m".

Renderer: `markdown-it` with `html: false, breaks: true, linkify: false, typographer:
false`, `markdown-it-container` for the five blocks (unknown names render as plain text),
a tiny inline rule for `{{…}}`, no pictures, links only to anchors in the guide, heading ids from `slug()` in `src/lib/pack/slug.ts`
(the same function coverage anchors are checked with).

## Exercises

The reference is `docs/reference/uebungen.html` (only on the owner's computer; open it in a
browser and click through: this is the behaviour to keep). Build one engine in `src/engine/` as **plain TypeScript
+ DOM** (no React), so the same code runs in the app (mounted in a React wrapper that
saves attempts) and inside the exported HTML. Grading is `src/lib/pack/grade.ts`.

- Card per exercise: header (id · title, points), lead in a case box, hint in a formula
  box, the fields, then a button row: **Check** (primary), **Show solution**, **Reset**,
  and the result "3 / 4 correct" right-aligned (teal all, gold ≥ half, rust less).
- Check marks each field: teal border + soft teal fill / rust + soft rust fill. A mark
  goes away when its answer is changed; the result stays until the next Check.
- The gaps' word list is in alphabetical order.
- Show solution toggles: the correct value beside each field ("✓ 10'000 CHF"), a dashed
  teal outline on the right mc option / tf button, and the explanation box.
- Number inputs right-aligned, `inputmode="decimal"`, unit after. Typed numbers are
  parsed by `parseNumber` (apostrophes, `.-`, `CHF`, comma decimals).
- Open questions: textarea → "Model answer" reveals the model and the rubric, then three
  self-grade buttons (2/1/0).
- Sticky top bar: score text + thin progress bar + section chips (horizontal scroll on
  narrow widths). Exported HTML: same bar, "Reset all" with click-twice confirm.
- Words from `uiWords(pack.language)`; numbers shown with the language's separators
  (`de-CH`/`fr-CH`/`it-CH`: `18'000`, `62,5`; `en`: `18,000`, `62.5`).
- Mobile (exported HTML on a phone): fields stack, tables scroll sideways, header ≤ 2 lines.

## Chat
The panel is `--rt-panel` with a hairline on its left, no second card in it. Questions are
accent-soft bubbles on the right with what they were about on top; answers are plain text
across the panel, with the guide's CSS at 14 px and quiet headings. What a question is about
has a dashed border while it follows the screen, a solid accent one when it was picked. The
messages take part in the pack's zoom (80 to 160%), the controls don't. Thin scrollbars: the
page's own is right beside them.

## Highlights
Three marker colours, `--pp-mark-yellow`, `-green` and `-pink`, see-through and warm with eye
comfort. They mean nothing by themselves. The passage asked about is accent-soft with an
accent underline, over whatever highlight it is in.

## Motion (Settings → Motion: full / calm / off, `data-motion` on `<html>`)
- Library: packs glide when sorted (useFlip); a new pack drops onto its pile.
- Run band: checklist ticks with a short stroke animation; the guide tab fades in new
  sections as they arrive.
- Exercises: Check shakes a wrong field once (calm: no shake), counts the score up
  (CountUp); a section fully right → small confetti (full only).
- Overlay: Prep's own, "the pack comes together" (overlay.css): the panel and two loose
  sheets rise, fan out and square up, a plum pen line runs under the header, the body is
  written in. Closing, it comes apart and sinks. Calm: the panel rises by itself. Each
  sibling has its own (Dash liquid, Lingo ink, Flashcards a flip): never share one.
- **Whatever comes with an animation goes with one** (the owner, 2026-11-29): `Presence`
  (`components/motion/`) keeps it until its exit is over. Coming takes 180 to 300 ms, going 140
  to 260 ms: quicker, but long enough to be seen. "pop" for what floats, "fold" for what makes
  room for itself (notes, logs, hints). Nothing that goes can be used any more.
- Nothing may bring a scrollbar or break lines anew while it moves: in a box that scrolls,
  come in from the side or the top, never from below or the right.
- Chat: slides in and out from the right (calm: fades). The page is laid out once and then
  glides to its new place. The list of chats comes down like a blind. A question rises from
  the input and the answer follows; each stays one element from being sent to being saved.
- Tabs: the new one fades up, the line under its name is drawn from the middle.
- Highlights: a marker runs along the lines (calm: fades); a removed one fades. Like ink: the
  text keeps its colour.
- Prep's browser (browser.css): as the window opens, the bar comes down, the chat comes from its
  side and the start page rises after them; closing, they leave the same way. Tabs grow and
  shrink, and the mark of the one in front slides to the next. The chat leaves before the page
  takes its room. A page on its way is a shimmering outline, and the line under the bar runs to
  the end once it is there. In a search, each new address rises into its place, the number of
  pages rolls, and a light runs down each page that was read (full only).
- Lists whose items leave: `useLeaving` (tabs, what was found).
- Solutions open and close (exercises.css, also in the exported HTML; an older web view just
  shows them). The overlay's next question comes in from the right, and so does the next
  section of its guide (the one before from the left).
- Never make input wait for an animation.

## Icon
A graduation cap in light lines on a dark tile, the tassel in the accent (`app-icon.svg`); the
tray's is the cap alone in one colour (`src-tauri/tray.svg`).
