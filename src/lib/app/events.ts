// Cross-window notices. Both windows read the same database, so after a write
// one window tells the other to read again. Rust tells both when packs change.

import { emit, listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useCallback, useEffect, useState } from 'react';

import { currentRun, type CurrentRun, type Settings } from './native';

const DATA_CHANGED = 'data-changed';

function label(): string {
  try {
    return getCurrentWebviewWindow().label;
  } catch {
    return 'unknown';
  }
}

/** `pack`: only what was practised in this one changed. */
export function announceDataChange(pack?: string): void {
  void emit(DATA_CHANGED, { from: label(), pack }).catch(() => {});
}

/** Runs `cb` when another window or Rust changed the data. */
export function onDataChanged(cb: (pack?: string) => void): () => void {
  const me = label();
  const off = listen<{ from: string; pack?: string }>(DATA_CHANGED, (e) => {
    if (e.payload?.from !== me) cb(e.payload?.pack);
  });
  return () => void off.then((f) => f()).catch(() => {});
}

/** A number that goes up whenever another window or Rust changes the data. */
export function useDataVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => onDataChanged(() => setVersion((v) => v + 1)), []);
  return version;
}

/** As useDataVersion, for each pack: one pack's change leaves the others' as it is. */
export function usePackVersions(): (id: string) => string {
  const [versions, setVersions] = useState<{ all: number; one: Record<string, number> }>({ all: 0, one: {} });
  useEffect(
    () =>
      onDataChanged((pack) =>
        setVersions(({ all, one }) =>
          pack === undefined ? { all: all + 1, one } : { all, one: { ...one, [pack]: (one[pack] ?? 0) + 1 } },
        ),
      ),
    [],
  );
  return useCallback((id) => `${versions.all}.${versions.one[id] ?? 0}`, [versions]);
}

/** The run going on, kept current; null when there is none. */
export function useCurrentRun(): CurrentRun | null {
  const [run, setRun] = useState<CurrentRun | null>(null);
  useEffect(() => {
    let news = false;
    const off = listen<CurrentRun | null>('run-progress', (e) => {
      news = true;
      setRun(e.payload);
    });
    // Asked once listening, so no change falls in between; what came
    // meanwhile is newer than the answer.
    void off
      .then(currentRun)
      .then((r) => !news && setRun(r))
      .catch(() => {});
    return () => void off.then((f) => f()).catch(() => {});
  }, []);
  return run;
}

export function onSettingsChanged(cb: (s: Settings) => void): () => void {
  const off = listen<Settings>('settings-changed', (e) => cb(e.payload));
  return () => void off.then((f) => f()).catch(() => {});
}
