import { describe, it, expect, beforeEach } from 'vitest';
import { SettingsSystem, Settings } from '../SettingsSystem';
import { Quality } from '../Quality';

const base: Settings = {
  volume: 1, showHints: true, showTouchControls: false,
  quality: 'auto', touchHintSeen: false, showFps: false,
};

describe('SettingsSystem', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns defaults when no settings saved', () => {
    const s = SettingsSystem.load();
    expect(s.volume).toBe(1);
    expect(s.showHints).toBe(true);
    expect(typeof s.showTouchControls).toBe('boolean');
    expect(s.quality).toBe('auto');
    expect(s.touchHintSeen).toBe(false);
  });

  it('saves and loads all settings', () => {
    SettingsSystem.save({ ...base, volume: 0.5, showHints: false, showTouchControls: true, quality: 'low', touchHintSeen: true, showFps: true });
    const loaded = SettingsSystem.load();
    expect(loaded.volume).toBe(0.5);
    expect(loaded.showHints).toBe(false);
    expect(loaded.showTouchControls).toBe(true);
    expect(loaded.quality).toBe('low');
    expect(loaded.touchHintSeen).toBe(true);
  });

  it('uses defaults for missing fields in partial data (old settings blob)', () => {
    localStorage.setItem('verdant-chronicles-settings', JSON.stringify({ volume: 0.3 }));
    const s = SettingsSystem.load();
    expect(s.volume).toBe(0.3);
    expect(s.showHints).toBe(true);
    expect(s.quality).toBe('auto');
  });

  it('volume clamps are preserved on save/load', () => {
    SettingsSystem.save({ ...base, volume: 0 });
    expect(SettingsSystem.load().volume).toBe(0);
    SettingsSystem.save({ ...base, volume: 1 });
    expect(SettingsSystem.load().volume).toBe(1);
  });

  it('returns defaults on corrupt JSON', () => {
    localStorage.setItem('verdant-chronicles-settings', '!!!bad');
    const s = SettingsSystem.load();
    expect(s.volume).toBe(1);
    expect(s.showHints).toBe(true);
  });
});

describe('Quality tier decision', () => {
  it('desktop + real GPU → high', () => {
    expect(Quality.decideInitialTier({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      rendererName: 'NVIDIA GeForce RTX 3060',
    })).toBe('high');
  });

  it('mobile UA → low', () => {
    expect(Quality.decideInitialTier({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) Mobile',
      rendererName: 'Adreno 740',
    })).toBe('low');
  });

  it('software renderer → low even on desktop', () => {
    expect(Quality.decideInitialTier({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
      rendererName: 'Google SwiftShader',
    })).toBe('low');
  });

  it('explicit mode overrides auto tier', () => {
    Quality.setMode('high');
    expect(Quality.tier()).toBe('high');
    Quality.setMode('low');
    expect(Quality.tier()).toBe('low');
    Quality.setMode('auto');
  });

  it('fps report only downgrades in auto mode', () => {
    Quality.setMode('high');
    Quality.reportAverageFps(20);
    expect(Quality.tier()).toBe('high'); // explicit high: no downgrade
    Quality.setMode('auto');
  });
});
