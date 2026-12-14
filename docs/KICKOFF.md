# Starting the build in Claude Code

Open a terminal in `C:\dev\prep`, run `git init`, `npm install`, `npm test` (20 tests should
pass), then `claude` and paste the message below. (If `npm install` stops with
"Cannot read properties of null (reading 'edgesOut')", an npm 10 bug: run
`npm install --legacy-peer-deps`, or add `legacy-peer-deps=true` to a `.npmrc`.) One milestone per session works best;
start the next session with "Continue with the next milestone in docs/PLAN.md."

---

We're building **Prep**, a new Tauri v2 desktop app, the fourth sibling of
`C:\dev\flashcards`, `C:\dev\dash` and `C:\dev\lingo`. Read, in this order:
`CLAUDE.md`, `docs/PLAN.md`, `docs/SPEC.md`, `docs/RUNNER.md`, `docs/DESIGN.md`,
`resources/prep-plugin/skills/exam-prep-pack/SKILL.md` and `formats.md`. Then look at
`C:\dev\flashcards\CLAUDE.md` and the Flashcards files `docs/DESIGN.md` says to copy:
Flashcards is the reference for structure, hardening, styles, overlay and release.

`src/lib/pack/` and `src/lib/runner/prompts.ts` are done and tested: build on them, and
don't change the formats without changing schema.ts, formats.md, the fixture and the
tests together.

Start with **M0** from `docs/PLAN.md`: run `npm run spike` (it uses my Claude
subscription; that's fine for M0, a full pack takes a while), answer the open checkboxes
in `docs/RUNNER.md` §8 from what you see, and fix the skill or prompts if the pack doesn't
pass `checkPack`. Run it once more with `-- --lang en-GB --terms none` to prove the
language follows the request. Then stop and tell me what you found before M1.

Rules for every milestone: work in small commits; keep `npm test`, `npm run typecheck` and
`cargo test` green; tick PLAN.md's boxes; add user-visible changes to CHANGELOG.md under
Unreleased; never drive the GUI while I might be using the PC; run dev builds under the
`com.michi-121.prep.dev` identifier.
