# Prep

Exam prep packs from your course materials, for Windows and macOS.

Drop in your learning objectives, textbook solutions and handouts, pick the language, and
Prep has Claude write a concise **study guide** (PDF) and **self-correcting exercises**
(in the app, and as one HTML file that works offline on your phone). Every file of a pack
is right there in the app, and a hotkey brings up a small practice card over whatever you
are doing.

Built with Tauri v2 (Rust), React and TypeScript. The writing is done by
[Claude Code](https://claude.com/claude-code): Prep runs the `claude` command that you
installed and signed in to on your computer, unchanged. Prep is a free, independent project.
It is not made, endorsed or supported by Anthropic.

## What it does

- **Packs from your materials.** PDFs, images, text, Word and PowerPoint files. Prep
  reads the learning objectives first and makes sure every one is covered by the guide
  and by exercises.
- **Your language.** Choose the language of each pack (Swiss German, German, English,
  French, Italian, Spanish, or the same as the materials), plus an optional second
  language for technical terms. Prep checks the result and has it fixed if anything
  slipped into another language.
- **Exercises that correct themselves.** Multiple choice, true/false, tables, calculations
  (every number is recomputed), fill-in-the-gaps and open questions with a model answer.
  Your score and mistakes are kept.
- **Change it any time.** Say what should be different, translate the pack, or have it made
  again. Every change can be undone, and scores only start over for exercises that changed.
- **Ask while you learn.** A chat beside every pack: Claude knows the section, exercise or
  page you are looking at and how your exercises went, and links its answers to your
  materials.
- **Your packs at a glance.** By subject and exam date, in folders if you like, each with its score and how you are
  doing on every learning objective.
- **Hotkey overlay.** <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>P</kbd>
  (<kbd>⌘</kbd>+<kbd>⌥</kbd>+<kbd>P</kbd>): practise a few items from a pack, read its guide,
  watch a pack being made, or drop or paste a PDF to start a new one.
- **Exports.** Study guide as PDF, exercises as one HTML file, glossary as a set for the
  Flashcards app. Drag a pack out of the window to share its PDF and HTML file. A whole
  pack can be saved as one `.preppack` file and opened on another computer.

## Install

1. Download the installer from the
   [latest release](https://github.com/michi-121/prep/releases/latest): `x64-setup.exe` for
   Windows, `arm64.dmg` for Macs with Apple silicon, `x64.dmg` for Intel Macs. They are not
   signed with a Microsoft or Apple certificate, so your computer will ask whether you trust
   them. Each has its SHA-256 sum beside it.
2. Install [Claude Code](https://claude.com/claude-code), run `claude` once in a terminal and
   sign in with `/login`. Opening and practising packs works without it.

You can use any sign-in Claude Code offers. For apps made by others, Anthropic
[prefers](https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account) an
API key from the Claude Console or a supported cloud provider, paid for by use. Your use of
Claude is billed to you and is under your own agreement with Anthropic or that provider.
Prep never sees your password. If it finds API settings such as `ANTHROPIC_API_KEY` on your
computer, it asks whether to use them before it starts Claude.

You need to be 18 or older to use Claude. Guides, exercises and chat answers are written by
AI and can be wrong: check them against your materials. Only add materials you may use this
way, and follow your school's rules on AI.

Prep then offers updates itself, and checks their signature before installing.

## Privacy

- Packs are ordinary folders on your computer (Documents\Prep by default).
- Your materials go only to Claude, through Claude Code, under your own account.
  Claude runs with file access to the pack's folder only, without a shell, web access or
  other tools.
- The update check asks GitHub for the newest version and nothing else.
- Prep only opens a website when you name one to get materials from. You sign in on the
  website's own page, in Prep's browser, where you can also open other websites. The sign-in is kept on your computer until you sign out
  in Prep or it ends, and never goes to Claude. The names of what is found and the text of pages
  that may fit go to Claude.

## Development

See [CLAUDE.md](CLAUDE.md) and [docs/PLAN.md](docs/PLAN.md).
