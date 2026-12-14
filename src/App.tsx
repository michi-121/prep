// The main window: the library, a pack's screens and Settings under a hash
// router, with the app bar on top.

import { listen } from '@tauri-apps/api/event';
import { ViewTransition, useEffect, useState, type ReactNode } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';

import { DialogHost, ask } from '@/components/Dialogs';
import { IconPack, IconSettings } from '@/components/Icons';
import Link from '@/components/Link';
import { Presence } from '@/components/motion/Presence';
import { Moving } from '@/components/Moving';
import { WhatsNew } from '@/components/WhatsNew';
import { latestUpdate, onUpdate } from '@/lib/app/background';
import { quitApp, type UpdateInfo } from '@/lib/app/native';
import { SettingsProvider } from '@/lib/app/settings';
import { useImportCount } from '@/lib/app/useImportCount';
import { ImportsScreen } from '@/screens/Imports';
import { Library } from '@/screens/Library';
import { NewPack } from '@/screens/NewPack';
import { PackScreen } from '@/screens/Pack';
import { SettingsScreen } from '@/screens/Settings';

/** Rust's tray menu and the overlay ask for a screen with a `navigate` event. */
function NavigationListener() {
  const navigate = useNavigate();
  useEffect(() => {
    const off = listen<string>('navigate', (e) => {
      const route = e.payload;
      if (typeof route === 'string' && /^\/(packs|settings)([/?#][\w/?=&#%-]*)?$/.test(route)) void navigate(route);
    });
    return () => void off.then((f) => f());
  }, [navigate]);
  return null;
}

/** Quit in the tray while Claude works: its payload is the pack being made. */
function QuitQuestion() {
  useEffect(() => {
    const off = listen<string>('ask-quit', (e) => {
      void ask
        .confirm(`Quit and stop making “${e.payload}”? You can continue it later.`, {
          danger: true,
          ok: 'quit',
          cancel: 'keep going',
          safe: true,
        })
        .then((yes) => (yes ? quitApp() : undefined))
        .catch(() => {});
    });
    return () => void off.then((f) => f());
  }, []);
  return null;
}

function AppBar() {
  const [update, setUpdate] = useState<UpdateInfo | null>(latestUpdate());
  // The cog turns one tooth (60°) when the pointer comes onto it, and always
  // finishes: it then looks exactly as at rest, so leaving has nothing to
  // undo and nothing can jump.
  const [turning, setTurning] = useState(false);
  useEffect(() => onUpdate(setUpdate), []);
  const imports = useImportCount();
  return (
    <div className="pp-bar">
      <Link href="/packs" className="pp-bar__title app-bar__home">
        <IconPack size={18} />
        Prep
      </Link>
      <span className="pp-bar__spacer" />
      {update?.newer && (
        <Link href="/settings#updates" className="app-bar__update" title={`Version ${update.latest} is out`}>
          update {update.latest}
        </Link>
      )}
      {/* Only when something waits there. */}
      <Presence when={imports} motion="pop">
        {(n) => (
          <Link href="/packs/imports" className="rt-btn rt-btn--sm" title="Files from websites that aren’t in a pack yet">
            Web imports ({n})
          </Link>
        )}
      </Presence>
      <Link
        href="/settings"
        className="app-bar__settings"
        title="Settings"
        aria-label="Settings"
        onPointerEnter={() => setTurning(true)}
      >
        <span className={`app-bar__cog${turning ? ' is-turning' : ''}`} onAnimationEnd={() => setTurning(false)}>
          <IconSettings size={20} />
        </span>
      </Link>
    </div>
  );
}

/** A pack's tabs are one screen: changing them is no move. */
function screenOf(pathname: string): string {
  const pack = /^\/packs\/[^/]+/.exec(pathname);
  return pack ? pack[0] : pathname;
}

/**
 * Moving between screens is a view transition (Link tags its direction): the
 * old screen slides off, the new one in from the side it lies on.
 */
function PageMotion({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <ViewTransition
      key={screenOf(pathname)}
      default="none"
      enter={{ 'nav-forward': 'vt-in-forward', 'nav-back': 'vt-in-back', default: 'vt-in' }}
      exit={{ 'nav-forward': 'vt-out-forward', 'nav-back': 'vt-out-back', default: 'vt-out' }}
    >
      <div className="fx-page">{children}</div>
    </ViewTransition>
  );
}

export function App() {
  return (
    <SettingsProvider>
      <HashRouter>
        <NavigationListener />
        <QuitQuestion />
        <div className="rt-page pp-page">
          <div className="pp-app">
            <AppBar />
            <Moving />
            <WhatsNew />
            <PageMotion>
              <Routes>
                <Route path="/packs" element={<Library />} />
                <Route path="/packs/new" element={<NewPack />} />
                <Route path="/packs/imports" element={<ImportsScreen />} />
                <Route path="/packs/:id/:tab?" element={<PackScreen />} />
                <Route path="/settings" element={<SettingsScreen />} />
                <Route path="*" element={<Navigate to="/packs" replace />} />
              </Routes>
            </PageMotion>
          </div>
          {/* The chat: not in the screen, whose entrance would move it. */}
          <div id="side" />
          <DialogHost />
        </div>
      </HashRouter>
    </SettingsProvider>
  );
}
