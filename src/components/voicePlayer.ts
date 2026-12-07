import { SettingsSystem } from '../game/SettingsSystem';
import { MusicPlayer } from '../game/MusicPlayer';

/**
 * Plays one voice-over clip at a time (intro narration, voiced dialog lines).
 * Starting a new clip stops the previous one; the volume follows the game's
 * volume setting.
 */
let current: HTMLAudioElement | null = null;

export const VoicePlayer = {
  play(src: string, onEnded?: () => void): void {
    VoicePlayer.stop();
    const volume = SettingsSystem.load().volume;
    if (volume <= 0) { onEnded?.(); return; }
    const audio = new Audio(src);
    audio.volume = Math.min(1, volume);
    audio.onended = () => { if (current === audio) { current = null; MusicPlayer.duck(false); } onEnded?.(); };
    current = audio;
    MusicPlayer.duck(true); // the voice sits on top of a quieter soundtrack
    // a blocked autoplay (no user gesture yet) just stays silent
    audio.play().catch(() => { if (current === audio) { current = null; MusicPlayer.duck(false); } });
  },

  stop(): void {
    if (!current) return;
    current.onended = null;
    current.pause();
    current.removeAttribute('src');
    current.load();
    current = null;
    MusicPlayer.duck(false);
  },
};
