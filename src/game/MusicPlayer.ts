/**
 * The soundtrack (ElevenLabs Music, public/assets/music) and the ambient
 * loops (ElevenLabs SFX, public/assets/sfx/amb-*): streamed <audio> elements,
 * never decoded into memory. Tracks loop with a crossfade between two
 * elements (the generated pieces are not sample-exact loops), zone changes
 * crossfade too. Voice-over ducks the music. A blocked autoplay retries on
 * the first tap/key. If a file can't play, `fallback` (the old procedural
 * music) takes over.
 */
import type { ZoneId } from './constants';

export type MusicTrack = 'title' | 'village' | 'lake' | 'forest' | 'dungeon' | 'interior' | 'boss' | 'finale';
export type Ambience = 'village' | 'forest' | 'lake' | 'dungeon';

/** `loopEnd`: where the crossfade back to the start begins (fading tails). */
export const MUSIC_TRACKS: Record<MusicTrack, { file: string; loopEnd?: number; loop?: boolean; gain?: number }> = {
  title:    { file: 'title', loopEnd: 85 },
  village:  { file: 'village' },
  lake:     { file: 'lake', loopEnd: 86 },
  forest:   { file: 'forest' },
  dungeon:  { file: 'dungeon' },
  interior: { file: 'interior', loopEnd: 87 },
  boss:     { file: 'boss', gain: 0.9 },
  finale:   { file: 'finale', loop: false },
};

export const ZONE_MUSIC: Record<ZoneId, { track: MusicTrack; ambience: Ambience | null }> = {
  grasslands:       { track: 'village', ambience: 'village' },
  lakeside:         { track: 'lake', ambience: 'lake' },
  forest:           { track: 'forest', ambience: 'forest' },
  dungeon:          { track: 'dungeon', ambience: 'dungeon' },
  dungeon_interior: { track: 'interior', ambience: 'dungeon' },
  boss_room:        { track: 'boss', ambience: null },
};

const MUSIC_LEVEL = 0.42;    // music under the effects
const AMBIENCE_LEVEL = 0.32;
/** Under a voice line: music and ambience step well back (voice clips are normalised to -16 LUFS). */
const DUCK_MUSIC = 0.25;
const DUCK_AMBIENCE = 0.4;
const XFADE_S = 4;           // loop crossfade
const SWITCH_MS = 1600;      // track change

class MusicPlayerClass {
  private els: HTMLAudioElement[] = [];
  private active = 0;
  private current: MusicTrack | null = null;
  private amb: HTMLAudioElement | null = null;
  private ambKey: Ambience | null = null;
  private volume = 1;
  private duckLevel = 1;
  private paused = false;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private fades = new Map<HTMLAudioElement, ReturnType<typeof setInterval>>();
  private looping = false;
  private fallback: (() => void) | null = null;
  private unlockArmed = false;
  private visibilityHooked = false;

  /** True while real music files are in use (procedural layers stay off). */
  get isPlaying(): boolean { return this.current !== null; }

  private ensure(): void {
    if (this.els.length) return;
    for (let i = 0; i < 2; i++) {
      const a = new Audio();
      a.preload = 'auto';
      a.volume = 0;
      a.addEventListener('error', () => {
        // missing/undecodable file: hand over to the procedural music
        if (a === this.els[this.active] && this.fallback) {
          const fb = this.fallback;
          this.fallback = null;
          this.current = null;
          fb();
        }
      });
      this.els.push(a);
    }
    if (!this.visibilityHooked && typeof document !== 'undefined') {
      this.visibilityHooked = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.pauseAll();
        else this.resumeAll();
      });
    }
  }

  private target(track: MusicTrack | null): number {
    const g = track ? MUSIC_TRACKS[track].gain ?? 1 : 1;
    return Math.min(1, MUSIC_LEVEL * this.volume * this.duckLevel * g);
  }

  private ambTarget(): number {
    return Math.min(1, AMBIENCE_LEVEL * this.volume * (this.duckLevel < 1 ? DUCK_AMBIENCE : 1));
  }

  private fade(el: HTMLAudioElement, to: number, ms: number, done?: () => void): void {
    const prev = this.fades.get(el);
    if (prev) clearInterval(prev);
    const from = el.volume;
    const steps = Math.max(1, Math.round(ms / 50));
    let i = 0;
    const id = setInterval(() => {
      i++;
      el.volume = Math.max(0, Math.min(1, from + (to - from) * (i / steps)));
      if (i >= steps) {
        clearInterval(id);
        this.fades.delete(el);
        done?.();
      }
    }, 50);
    this.fades.set(el, id);
  }

  private start(el: HTMLAudioElement): void {
    el.play().catch(() => this.armUnlock());
  }

  /** Autoplay blocked (no gesture yet): try again on the first tap/key. */
  private armUnlock(): void {
    if (this.unlockArmed || typeof window === 'undefined') return;
    this.unlockArmed = true;
    const retry = () => {
      this.unlockArmed = false;
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
      if (this.paused) return;
      const el = this.els[this.active];
      if (this.current && el?.paused) this.start(el);
      if (this.amb?.paused && this.ambKey) this.amb.play().catch(() => {});
    };
    window.addEventListener('pointerdown', retry);
    window.addEventListener('keydown', retry);
  }

  /** Crossfade to a track (no-op if it already plays). */
  play(track: MusicTrack, fallback?: () => void): void {
    this.ensure();
    this.fallback = fallback ?? null;
    if (this.current === track) return;
    this.current = track;
    const spec = MUSIC_TRACKS[track];
    const old = this.els[this.active];
    this.active = 1 - this.active;
    const next = this.els[this.active];
    next.src = `assets/music/${spec.file}.mp3`;
    next.currentTime = 0;
    next.volume = 0;
    if (!this.paused) this.start(next);
    this.fade(next, this.target(track), SWITCH_MS);
    if (!old.paused) this.fade(old, 0, SWITCH_MS, () => old.pause());
    this.looping = false;
    if (!this.ticker) this.ticker = setInterval(() => this.tick(), 250);
  }

  /** Loop: crossfade into a fresh copy before the end. */
  private tick(): void {
    const track = this.current;
    if (!track || this.paused || this.looping) return;
    const spec = MUSIC_TRACKS[track];
    if (spec.loop === false) return;
    const el = this.els[this.active];
    if (!el.duration || !isFinite(el.duration)) return;
    const end = Math.min(spec.loopEnd ?? el.duration, el.duration);
    if (el.currentTime < end - XFADE_S) return;
    this.looping = true;
    const other = this.els[1 - this.active];
    other.src = el.src;
    other.currentTime = 0;
    other.volume = 0;
    this.start(other);
    this.fade(other, this.target(track), XFADE_S * 1000, () => { this.looping = false; });
    this.fade(el, 0, XFADE_S * 1000, () => el.pause());
    this.active = 1 - this.active;
  }

  /** Zone music + its ambience bed. */
  playZone(zone: ZoneId, fallback?: () => void): void {
    const z = ZONE_MUSIC[zone];
    this.play(z.track, fallback);
    this.ambience(z.ambience);
  }

  ambience(key: Ambience | null): void {
    if (key === this.ambKey) return;
    this.ambKey = key;
    const old = this.amb;
    if (old) this.fade(old, 0, SWITCH_MS, () => { old.pause(); old.removeAttribute('src'); old.load(); });
    this.amb = null;
    if (!key) return;
    const a = new Audio(`assets/sfx/amb-${key}.mp3`);
    a.loop = true;
    a.volume = 0;
    this.amb = a;
    if (!this.paused) a.play().catch(() => this.armUnlock());
    this.fade(a, this.ambTarget(), SWITCH_MS);
  }

  /** Fade everything out (boss defeated → Mira's song alone). */
  stop(ms = 1500): void {
    this.current = null;
    for (const el of this.els) if (!el.paused) this.fade(el, 0, ms, () => el.pause());
    this.ambience(null);
  }

  /** Voice-over / story song: music steps back. */
  duck(on: boolean): void {
    this.duckLevel = on ? DUCK_MUSIC : 1;
    const el = this.els[this.active];
    if (el && this.current) this.fade(el, this.target(this.current), on ? 300 : 700);
    if (this.amb) this.fade(this.amb, this.ambTarget(), on ? 300 : 700);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    const el = this.els[this.active];
    if (el && this.current && !this.looping) this.fade(el, this.target(this.current), 200);
    if (this.amb) this.fade(this.amb, this.ambTarget(), 200);
  }

  private pauseAll(): void {
    this.paused = true;
    for (const el of this.els) el.pause();
    this.amb?.pause();
  }

  private resumeAll(): void {
    this.paused = false;
    const el = this.els[this.active];
    if (this.current && el) this.start(el);
    if (this.amb) this.amb.play().catch(() => {});
  }
}

export const MusicPlayer = new MusicPlayerClass();
