import { QualityMode } from './Quality';

export interface Settings {
  volume: number;        // 0–1
  showHints: boolean;    // keyboard controls badge
  showTouchControls: boolean;
  /** Graphics quality: 'auto' decides from device + live FPS. */
  quality: QualityMode;
  /** One-time touch-controls onboarding overlay already shown? */
  touchHintSeen: boolean;
  /** Small FPS counter in the corner (to judge performance on a device). */
  showFps: boolean;
}

const SETTINGS_KEY = 'verdant-chronicles-settings';

function getDefaults(): Settings {
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  return { volume: 1, showHints: true, showTouchControls: touch, quality: 'auto', touchHintSeen: false, showFps: false };
}

export const SettingsSystem = {
  load(): Settings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return getDefaults();
      const p = JSON.parse(raw) as Partial<Settings>;
      const d = getDefaults();
      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      return {
        volume:    p.volume    ?? d.volume,
        showHints: p.showHints ?? d.showHints,
        // On touch devices always default to true unless the user explicitly turned it off
        showTouchControls: isTouch
          ? (p.showTouchControls ?? true)
          : (p.showTouchControls ?? false),
        quality: p.quality ?? d.quality,
        touchHintSeen: p.touchHintSeen ?? d.touchHintSeen,
        showFps: p.showFps ?? d.showFps,
      };
    } catch {
      return getDefaults();
    }
  },

  save(s: Settings): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    } catch { /* ignore */ }
  },
};
