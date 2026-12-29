import { useEffect, useState } from 'react';
import { setVolumes } from '../audio/engine';

export interface Settings {
  name: string;
  fontSize: number;
  fontColor: string;
  background: string;
  volume: number;
  musicVolume: number;
  muted: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  autoScrollLog: boolean;
  confirmPlay: boolean;
  zoomOnTap: boolean;
  botSpeed: 'SLOW' | 'NORMAL' | 'FAST';
}

export const DEFAULT_SETTINGS: Settings = {
  name: 'You',
  fontSize: 16,
  fontColor: '#e8eef4',
  background: '#0f1419',
  volume: 0.5,
  musicVolume: 0.5,
  muted: false,
  reducedMotion: false,
  highContrast: false,
  autoScrollLog: true,
  confirmPlay: false,
  zoomOnTap: true,
  botSpeed: 'NORMAL',
};

const KEY = 'killer-escape-settings';

function load(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // Settings just last for this visit.
    }
    const root = document.documentElement;
    root.style.fontSize = `${settings.fontSize}px`;
    root.style.setProperty('--text', settings.fontColor);
    root.style.setProperty('--bg', settings.background);
    // Halfway on the slider is the normal volume.
    setVolumes({ effects: settings.muted ? 0 : settings.volume * 2, music: settings.muted ? 0 : settings.musicVolume * 2 });
    root.classList.toggle('reduced-motion', settings.reducedMotion);
    root.classList.toggle('high-contrast', settings.highContrast);
  }, [settings]);
  return [settings, (change: Partial<Settings>) => setSettings((s) => ({ ...s, ...change }))] as const;
}

export type ChangeSettings = ReturnType<typeof useSettings>[1];
