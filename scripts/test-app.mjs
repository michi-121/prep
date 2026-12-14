// Prep as a test app (Windows): hidden, with its own identifier, data, packs
// folder and registry key, all removed at the end. Build it first:
//
//   npx tauri build --debug --no-bundle --config '{"identifier":"com.michi-121.prep.exttest"}'
//   node scripts/<test>.mjs <folder of that prep.exe> [folder for pictures]

import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const IDENTIFIER = 'com.michi-121.prep.exttest';
const PORT = 9341;
/** Under HKCU: its browsers' entries. */
export const KEY = `Software\\com.michi-121.prep.test-${randomUUID()}`;
const [bin, pictures] = process.argv.slice(2).map((p) => resolve(p));
const exe = join(bin, 'prep.exe');
const dirs = [process.env.APPDATA, process.env.LOCALAPPDATA].map((d) => join(d, IDENTIFIER));
/** Its data folder. */
export const dataDir = dirs[0];
const temp = mkdtempSync(join(tmpdir(), 'prep-e2e-'));
export const env = {
  ...process.env,
  PREP_DEV_BROWSER_ENTRIES: KEY,
  PREP_DEV_HIDDEN: '1',
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
};

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
export function check(what, ok, found) {
  if (!ok) throw new Error(`${what}: ${JSON.stringify(found)}`);
  console.log(`ok  ${what}`);
}
export async function until(what, test, ms = 20_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const found = await Promise.resolve().then(test).catch(() => null);
    if (found) return found;
    await sleep(150);
  }
  throw new Error(`timed out: ${what}`);
}

// ---- the app ------------------------------------------------------------------

/** Only the test app, found by where its program is. */
export function pids() {
  const script = `Get-CimInstance Win32_Process -Filter "Name='prep.exe'" | Where-Object { $_.ExecutablePath -eq '${exe.replaceAll("'", "''")}' } | ForEach-Object { $_.ProcessId }`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8' });
  return out.split(/\s+/).filter(Boolean).map(Number);
}

export async function stopApp() {
  for (const pid of pids()) {
    try {
      process.kill(pid);
    } catch {
      // It has just ended.
    }
  }
  await until('the app has ended', () => pids().length === 0);
}

/** Its main window, over the debugging port. */
export async function mainPage(path = /\/(index\.html)?$/) {
  const target = await until('the main window', async () => {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
    return list.find((t) => t.type === 'page' && path.test(new URL(t.url).pathname));
  });
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, failed) => {
    socket.onopen = done;
    socket.onerror = failed;
  });
  const waiting = new Map();
  let last = 0;
  socket.onmessage = (e) => {
    const message = JSON.parse(e.data);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  };
  const send = (method, params = {}) =>
    new Promise((done) => {
      waiting.set(++last, done);
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  const run = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails.exception ?? result.exceptionDetails));
    return result.result.value;
  };
  return {
    run,
    send,
    close: () => socket.close(),
    invoke: (cmd, args = {}) => run(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(cmd)}, ${JSON.stringify(args)})`),
    click: (text) =>
      until(`the button "${text}"`, () =>
        run(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)} && !b.disabled); b?.click(); return !!b; })()`),
      ),
    async picture(name) {
      if (!pictures) return;
      mkdirSync(pictures, { recursive: true });
      // A hidden window may draw nothing: then there is no picture.
      const shot = await Promise.race([send('Page.captureScreenshot', { format: 'png' }), sleep(5000)]);
      if (shot?.result?.data) writeFileSync(join(pictures, `${name}.png`), Buffer.from(shot.result.data, 'base64'));
      else console.log(`--  no picture of ${name}`);
    },
  };
}

export const startApp = () => spawn(exe, ['--hidden'], { env, stdio: 'ignore' }).unref();

/** Run a test with the app's folders ready, clean up, and end with its result. */
export async function runTest(test) {
  let failed = null;
  let safeToClean = false;
  try {
    if (!existsSync(exe) || dirs.some((d) => existsSync(d)) || pids().length > 0) {
      throw new Error('prep.exe is missing, or an earlier test left its app or data behind. Nothing was touched.');
    }
    safeToClean = true;
    // Before its first start: else it would look through the owner's dev packs.
    mkdirSync(dirs[0]);
    mkdirSync(join(temp, 'packs'));
    const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8'));
    const settings = { packsDir: join(temp, 'packs'), lastRunVersion: version, lastSeenVersion: version, checkUpdates: false };
    writeFileSync(join(dirs[0], 'settings.json'), JSON.stringify(settings));
    await test();
  } catch (err) {
    failed = err;
  } finally {
    if (safeToClean) {
      await stopApp().catch((err) => (failed ??= err));
      try {
        execFileSync('reg', ['delete', `HKCU\\${KEY}`, '/f'], { stdio: 'ignore' });
      } catch {
        // It was never made.
      }
      for (const dir of dirs) {
        // The web view's processes end a little after the app. What goes wrong
        // here must not hide what the test found.
        await until('the app’s folder could be deleted', () => {
          rmSync(dir, { recursive: true, force: true });
          return !existsSync(dir);
        }, 30_000).catch((err) => (failed ??= err));
      }
    }
    rmSync(temp, { recursive: true, force: true });
  }
  console.log(failed ? `FAILED: ${failed.message}` : 'PASS');
  process.exit(failed ? 1 : 0);
}
