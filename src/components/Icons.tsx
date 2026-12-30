/* Line glyphs, as in Flashcards: one 24px grid, one stroke weight, round caps
   and joins, in currentColor so each takes the colour of the text beside it. */

import type { ReactNode } from 'react';

function Frame({ size, children }: { size: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** A graduation cap: the app, as on its icon (app-icon.svg). */
export function IconPack({ size = 20 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="m12 5 9.5 4.7L12 14.5 2.5 9.7z" />
      <path d="M6.5 12.2v3.9c2.9 2.5 8.1 2.5 11 0v-3.9M21.5 9.7v5.8" />
    </Frame>
  );
}

/** A speech bubble with lines: the chat. */
export function IconChat({ size = 18 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="M20 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3v4l5-4h8a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1z" />
      <path d="M7.5 8.5h9M7.5 12.5h5.5" />
    </Frame>
  );
}

export function IconTrash({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5" />
    </Frame>
  );
}

export function IconSend({ size = 17 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </Frame>
  );
}

export function IconStop({ size = 17 }: { size?: number }) {
  return (
    <Frame size={size}>
      <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />
    </Frame>
  );
}

export function IconFolder({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z" />
    </Frame>
  );
}

export function IconFolderPlus({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z" />
      <path d="M12 10v6M9 13h6" />
    </Frame>
  );
}

export function IconPlus({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="M12 5v14M5 12h14" />
    </Frame>
  );
}

export function IconClose({ size = 14 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Frame>
  );
}

export function IconCalendar({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <rect x="4" y="5" width="16" height="16" rx="2.5" />
      <path d="M4 10h16M8.5 3v4M15.5 3v4" />
    </Frame>
  );
}

export function IconChevronLeft({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="m15 5-7 7 7 7" />
    </Frame>
  );
}

export function IconChevronRight({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="m9 5 7 7-7 7" />
    </Frame>
  );
}

export function IconSearch({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </Frame>
  );
}

export function IconGlobe({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z" />
    </Frame>
  );
}

export function IconReload({ size = 16 }: { size?: number }) {
  return (
    <Frame size={size}>
      <path d="M20 12a8 8 0 1 1-2.5-5.8L20 8.5" />
      <path d="M20 3.5v5h-5" />
    </Frame>
  );
}

export function IconSettings({ size = 18 }: { size?: number }) {
  return (
    <Frame size={size}>
      {/* Turned as a group inside the svg (app.css), so it is painted, never moved as a layer. */}
      <g className="cog-g">
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        <circle cx="12" cy="12" r="3" />
      </g>
    </Frame>
  );
}
