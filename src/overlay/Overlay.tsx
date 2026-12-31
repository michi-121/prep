// The hotkey overlay: a compact frame over whatever is on the screen. One
// header line (the modes as tabs, the pack as a button with a list, "⋯", open
// in the main window, close) and the mode's body below: Practise.tsx,
// Read.tsx (the guide), Runs.tsx or Drop.tsx. Practise stays while another
// mode is shown, with its round and what was typed. The frame is from Flashcards.
//
// Showing and hiding are animated here, not by the OS: Rust shows the window
// with the panel still invisible and sends "overlay-open"; on "overlay-close"
// the panel plays its exit and, once a frame without it has been painted,
// tells Rust the window can go. So every show starts from an empty frame.
//
// The window is as tall as the panel's content (useFitWindow): Rust zooms it
// for the screen it is on and never makes it shorter than that, so nothing
// in the panel has to be scrolled to. The header's menu floats over the
// panel; the panel grows to hold it on a short screen.

import { listen } from '@tauri-apps/api/event';
import { useCallback, useEffect, useRef, useState, type AnimationEvent, type RefObject } from 'react';

import { DialogHost } from '@/components/Dialogs';
import { Presence, usePresence } from '@/components/motion/Presence';
import { useDataVersion } from '@/lib/app/events';
import { tabStops } from '@/lib/app/focus';
import { formatHotkey, isMacPlatform } from '@/lib/app/hotkey';
import {
  hideOverlay,
  openMain,
  OVERLAY_MODES,
  overlayClosed,
  overlayFit,
  overlayState,
  type OverlayMode,
} from '@/lib/app/native';
import { useSettings } from '@/lib/app/settings';
import { listPacks, overlayPackFrom, type PackRow } from '@/lib/store/packs';

import { Drop } from './Drop';
import { Practise } from './Practise';
import { Read, type Wanted } from './Read';
import { Runs } from './Runs';
import { useGuide } from './useGuide';

const WORDS: Record<OverlayMode, { label: string; hint: string }> = {
  practise: { label: 'Practise', hint: 'A few questions from a pack' },
  guide: { label: 'Guide', hint: 'Read a pack’s study guide' },
  runs: { label: 'Runs', hint: 'Packs being made' },
  drop: { label: 'Drop', hint: 'Start a pack from files' },
};
const MODES = OVERLAY_MODES.map((id) => ({ id, ...WORDS[id] }));
const SHORTCUT = isMacPlatform() ? '⌘' : 'Ctrl+';

/** The .ov padding round the panel, top and bottom together. */
const FRAME_PAD = 12;
/** How long a shorter panel has to stay shorter before the window follows. */
const SHRINK_AFTER_MS = 180;

/**
 * Tell Rust how tall the panel's content is, whenever that changes. Taller
 * goes at once (nothing may be cut off); shorter waits a beat, so a step that
 * swaps one body for the next does not make the window bounce.
 */
function useFitWindow(panelRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    let frame = 0;
    let shrink = 0;
    let sent = 0;
    const send = (h: number) => {
      sent = h;
      void overlayFit(h).catch(() => {});
    };
    const measure = () => {
      frame = 0;
      // The panel is as tall as its content until the window holds it back;
      // then the scrolling part says by how much. offsetHeight, not the
      // bounding box: the open animation turns and scales the panel.
      // An open header menu floats over the body; on a short screen the
      // panel grows to hold it (the window follows), so it is never cut off.
      const pop = panel.querySelector<HTMLElement>('.ov__pop:not([hidden], [data-state="out"])');
      const popNeed = pop ? pop.offsetTop + pop.scrollHeight + 10 : 0;
      panel.style.minHeight = popNeed ? `${popNeed}px` : '';
      const scroller = panel.querySelector<HTMLElement>('.ov__body:not([hidden])');
      const hidden = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : 0;
      const h = panel.offsetHeight + hidden + FRAME_PAD + 1;
      window.clearTimeout(shrink);
      if (h === sent) return;
      if (h > sent) send(h);
      else shrink = window.setTimeout(() => send(h), SHRINK_AFTER_MS);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const resized = new ResizeObserver(schedule);
    resized.observe(panel);
    const changed = new MutationObserver(schedule);
    changed.observe(panel, { subtree: true, childList: true, characterData: true, attributes: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(shrink);
      resized.disconnect();
      changed.disconnect();
      window.removeEventListener('resize', schedule);
    };
  }, [panelRef]);
}

/** A section of the guide in the main window, which Rust takes up to 200 characters for. */
function guideRoute(id: string, section: string): string {
  const guide = `/packs/${id}/guide`;
  const route = `${guide}?to=${encodeURIComponent(section)}`;
  return section && route.length < 200 ? route : guide;
}

export function Overlay() {
  const { settings, setPref } = useSettings();
  const [packs, setPacks] = useState<PackRow[] | null>(null);
  /** The header menu that is open: the packs, or "⋯". */
  const [menu, setMenu] = useState<'packs' | 'more' | null>(null);
  /** Where the mode puts its own part of "⋯". */
  const [moreSlot, setMoreSlot] = useState<HTMLElement | null>(null);
  const [phase, setPhase] = useState<'gone' | 'in' | 'out'>('gone');
  /** The close being played, 0 when none. */
  const closing = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const version = useDataVersion();
  useFitWindow(panelRef);

  const mode = MODES.find((m) => m.id === settings?.overlayMode) ?? MODES[0];
  // Only packs that have been made have anything to practise.
  const made = (packs ?? []).filter((p) => p.status === 'ready' || p.status === 'review');
  const pack = overlayPackFrom(settings?.overlayPack ?? null, made);
  const closeMenu = useCallback(() => setMenu(null), []);
  const { guide, error: guideError } = useGuide(pack, version);
  /** The place in the guide asked for in Practise, with the pack it is in. */
  const [wanted, setWanted] = useState<(Wanted & { pack: string }) | null>(null);
  // Back at the questions, which may go on from there.
  if (wanted && mode.id === 'practise') setWanted(null);
  const [guidePage, setGuidePage] = useState('');
  // Once it was there, Practise stays for its pack.
  const [practised, setPractised] = useState<string | null>(null);
  if (mode.id === 'practise' && pack && practised !== pack.id) setPractised(pack.id);
  const more = useRef<HTMLDivElement>(null);
  const moreState = usePresence(menu === 'more', more).state;
  // The body that comes with the overlay is written in; one that takes its
  // place later just moves in.
  const bodyKey = `${mode.id}/${pack?.id}`;
  const [first, setFirst] = useState({ key: bodyKey, changed: false });
  if (first.key !== bodyKey) setFirst({ key: bodyKey, changed: phase === 'in' });

  useEffect(() => {
    listPacks()
      .then(setPacks)
      .catch(() => setPacks([]));
  }, [version]);

  // Subscribed once: listen() is async, and an "overlay-open" that landed
  // between two subscriptions would leave the panel playing its exit.
  useEffect(() => {
    const opened = listen('overlay-open', () => {
      closing.current = 0;
      setMenu(null);
      setFirst((f) => ({ ...f, changed: false }));
      setPhase('in');
    });
    const closed = listen<number>('overlay-close', (e) => {
      closing.current = e.payload;
      setPhase('out');
    });
    // Loaded after the hotkey already opened it: show without waiting.
    overlayState()
      .then(([open]) => {
        if (open) setPhase((p) => (p === 'gone' ? 'in' : p));
      })
      .catch(() => {});
    return () => {
      void opened.then((f) => f());
      void closed.then((f) => f());
    };
  }, []);

  function onPanelAnimationEnd(e: AnimationEvent<HTMLDivElement>) {
    // ov-fade-out is the exit when the system asks for less motion.
    if (e.target !== e.currentTarget || (e.animationName !== 'ov-out' && e.animationName !== 'ov-fade-out')) return;
    const gen = closing.current;
    if (!gen) return;
    // Two frames: the empty one has to reach the screen before the window
    // hides, or the next show would start from the panel.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (closing.current === gen) void overlayClosed(gen).catch(() => {});
      }),
    );
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Tab goes round what is in the panel and never leaves the page: past
      // the last button WebView2 hands focus to the window frame, the window
      // loses focus, and the overlay hides. The header is not in the round
      // (Ctrl+1 to 4 switch modes, Esc hides).
      if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.defaultPrevented) {
        e.preventDefault();
        const panel = panelRef.current;
        if (!panel) return;
        // An open dialog keeps Tab to itself.
        const stops = tabStops(panel.querySelector<HTMLElement>('.dlg') ?? panel);
        if (stops.length === 0) return;
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const step = e.shiftKey ? -1 : 1;
        const next = at === -1 ? (e.shiftKey ? stops.length - 1 : 0) : (at + step + stops.length) % stops.length;
        stops[next].focus();
        return;
      }
      if (e.key === 'Escape') {
        if (menu) setMenu(null);
        else void hideOverlay().catch(() => {});
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && MODES[Number(e.key) - 1]) {
        e.preventDefault();
        // Not from under an open dialog: its answer would land on a body
        // that is gone.
        if (panelRef.current?.querySelector('.dlg')) return;
        setMenu(null);
        setPref('overlayMode', MODES[Number(e.key) - 1].id);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu, setPref]);

  // A press anywhere else in the panel closes the open menu.
  useEffect(() => {
    if (!menu) return;
    function onDown(e: PointerEvent) {
      if (!(e.target as Element | null)?.closest('.ov__pop, .ov__setbtn, .ov__more')) setMenu(null);
    }
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [menu]);

  const hotkey = settings ? formatHotkey(settings.hotkey, isMacPlatform()) : '';

  function openInMain(route: string) {
    setMenu(null);
    void openMain(route).catch(() => {});
  }

  /** What "open in the main window" shows: the same there. */
  const here =
    mode.id === 'drop'
      ? '/packs/new'
      : mode.id === 'practise' && pack
        ? `/packs/${pack.id}/exercises`
        : mode.id === 'guide' && pack
          ? guideRoute(pack.id, guidePage)
          : '/packs';

  /** Says something in the middle of the body. */
  const say = (title: string, text: string) => (
    <div className="ov__body ov__center" role="tabpanel" aria-label={mode.label}>
      <p className="ov__big">{title}</p>
      <p className="ov__text">{text}</p>
    </div>
  );

  function body() {
    if (!settings || packs === null) return <div className="ov__body" />;
    if (mode.id === 'runs') return <Runs />;
    if (mode.id === 'drop') return <Drop settings={settings} onMade={() => setPref('overlayMode', 'runs')} />;
    if (!pack) {
      return mode.id === 'guide'
        ? say('Nothing to read yet', 'Once a pack is made, its study guide shows up here.')
        : say('Nothing to practise yet', 'Once a pack is made, its questions show up here, one at a time.');
    }
    if (mode.id === 'practise') return null;
    if (guideError) return say('This did not work', guideError);
    if (!guide) return <div className="ov__body" />;
    if (guide.pages.length === 0) {
      return say('No study guide', 'This pack was made without a study guide. Pick another one above.');
    }
    return (
      <Read
        key={pack.id}
        packId={pack.id}
        pages={guide.pages}
        language={guide.language}
        wanted={wanted?.pack === pack.id ? wanted : null}
        ready={phase === 'in' && menu === null}
        onBack={() => setPref('overlayMode', 'practise')}
        onPage={setGuidePage}
      />
    );
  }

  const shown = body();

  return (
    <div className="rt-page pp-page ov" data-phase={phase} data-changed={first.changed ? '' : undefined}>
      <div className="ov__stack">
        {/* The loose sheets of the opening animation, under the panel. */}
        <div className="ov__sheet" aria-hidden="true" />
        <div className="ov__sheet" aria-hidden="true" />
        <div className="ov__panel" ref={panelRef} onAnimationEnd={onPanelAnimationEnd}>
          <header className="ov__head" data-tauri-drag-region>
            {/* The modes as plain tabs: one click, and Ctrl+1 to 4. */}
            <div className="ov__tabs" role="tablist" aria-label="Mode">
              {MODES.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  tabIndex={-1}
                  role="tab"
                  aria-selected={mode.id === m.id}
                  className={`ov__tab${mode.id === m.id ? ' is-on' : ''}`}
                  title={`${m.hint} (${SHORTCUT}${i + 1})`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setPref('overlayMode', m.id);
                    setMenu(null);
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <span className="ov__spacer" data-tauri-drag-region />
            {pack && (
              <button
                type="button"
                tabIndex={-1}
                className={`ov__setbtn${menu === 'packs' ? ' is-open' : ''}`}
                aria-expanded={menu === 'packs'}
                aria-haspopup="menu"
                title="Practise another pack"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMenu((open) => (open === 'packs' ? null : 'packs'))}
              >
                <span className="ov__setbtn-name">{pack.title}</span>
                <svg width="9" height="6" viewBox="0 0 10 6" aria-hidden="true">
                  <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              className={`ov__icon ov__more${menu === 'more' ? ' is-on' : ''}`}
              title="More"
              aria-label="More"
              aria-expanded={menu === 'more'}
              aria-haspopup="menu"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setMenu((open) => (open === 'more' ? null : 'more'))}
            >
              <svg width="14" height="4" viewBox="0 0 14 4" aria-hidden="true">
                <circle cx="2" cy="2" r="1.4" fill="currentColor" />
                <circle cx="7" cy="2" r="1.4" fill="currentColor" />
                <circle cx="12" cy="2" r="1.4" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              tabIndex={-1}
              className="ov__icon"
              title="Open in the main window"
              aria-label="Open in the main window"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => openInMain(here)}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M14 4h6v6M20 4l-8.5 8.5M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              tabIndex={-1}
              className="ov__icon"
              title={`Hide (Esc or ${hotkey})`}
              aria-label="Hide"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void hideOverlay().catch(() => {})}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </header>

          <Presence when={menu === 'packs'} motion="own" className="fx-drop ov__pop" role="menu" aria-label="Packs">
              {made.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={p.id === pack?.id}
                  className={`ov__popitem${p.id === pack?.id ? ' is-on' : ''}`}
                  onClick={() => {
                    setPref('overlayPack', p.id);
                    if (mode.id !== 'practise' && mode.id !== 'guide') setPref('overlayMode', 'practise');
                    setMenu(null);
                  }}
                >
                  <span className="ov__popitem-main">{p.title}</span>
                  <span className="ov__popitem-side">{p.subject}</span>
                </button>
              ))}
          </Presence>

          {/* Always there, hidden when closed: the mode puts its own part in. */}
          <div
            ref={more}
            className="fx-drop ov__pop"
            role="menu"
            aria-label="More"
            hidden={moreState === 'gone'}
            data-state={moreState}
            inert={moreState === 'out'}
          >
            <div className="ov__popslot" ref={setMoreSlot} />
            {pack && (
              <button
                type="button"
                role="menuitem"
                className="ov__popitem"
                onClick={() => openInMain(`/packs/${pack.id}/guide`)}
              >
                <span className="ov__popitem-main">Open the study guide</span>
              </button>
            )}
            <button type="button" role="menuitem" className="ov__popitem" onClick={() => openInMain('/packs/new')}>
              <span className="ov__popitem-main">New pack…</span>
            </button>
            <button type="button" role="menuitem" className="ov__popitem" onClick={() => openInMain('/settings')}>
              <span className="ov__popitem-main">Settings</span>
            </button>
          </div>

          {settings && pack && practised === pack.id && (
            <Practise
              key={pack.id}
              pack={pack}
              settings={settings}
              hidden={mode.id !== 'practise'}
              ready={phase === 'in' && menu === null && mode.id === 'practise'}
              menu={mode.id === 'practise' ? moreSlot : null}
              closeMenu={closeMenu}
              guide={guide}
              onRead={(place) => {
                setWanted({ ...place, pack: pack.id });
                setPref('overlayMode', 'guide');
              }}
            />
          )}
          {shown}
          {/* In the panel, so Tab (kept to the panel) reaches its buttons. */}
          <DialogHost />
        </div>
      </div>
    </div>
  );
}
