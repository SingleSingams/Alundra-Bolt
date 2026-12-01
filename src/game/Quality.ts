/**
 * Performance quality tiers.
 *
 * 'high' — camera filters (tilt-shift/vignette), ambient particles,
 *          backdrop blur, freeze frames.
 * 'low'  — all of the above off/cheap. Target: stable FPS on mid-range
 *          Android phones and software-GL environments.
 *
 * The user setting is 'auto' | 'high' | 'low' (persisted via
 * SettingsSystem). In 'auto', the tier starts from device heuristics and
 * can only be DOWNGRADED live by the FPS probe (never upgraded — visible
 * quality must not flip-flop mid-session).
 */
export type QualityTier = 'high' | 'low';
export type QualityMode = 'auto' | QualityTier;

class QualityClass {
  private mode: QualityMode = 'auto';
  private autoTier: QualityTier = 'high';
  private listeners = new Set<(tier: QualityTier) => void>();

  /** Pure decision logic — unit-testable. */
  decideInitialTier(input: { userAgent: string; rendererName: string }): QualityTier {
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile/i.test(input.userAgent);
    const softwareGL = /swiftshader|llvmpipe|softpipe|software/i.test(input.rendererName);
    return mobileUA || softwareGL ? 'low' : 'high';
  }

  /** Initialize auto tier from the environment (call once at game start). */
  initAuto(rendererName: string): void {
    this.autoTier = this.decideInitialTier({
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      rendererName,
    });
    this.applyBodyClass();
  }

  setMode(mode: QualityMode): void {
    this.mode = mode;
    this.applyBodyClass();
    this.emit();
  }

  getMode(): QualityMode {
    return this.mode;
  }

  tier(): QualityTier {
    if (this.mode === 'auto') return this.autoTier;
    return this.mode;
  }

  /** FPS probe result: in auto mode, a sustained low average downgrades. */
  reportAverageFps(fps: number): void {
    if (this.mode !== 'auto' || this.autoTier === 'low') return;
    if (fps < 45) {
      this.autoTier = 'low';
      this.applyBodyClass();
      this.emit();
    }
  }

  onChange(fn: (tier: QualityTier) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn(this.tier());
  }

  private applyBodyClass(): void {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('perf-low', this.tier() === 'low');
  }
}

export const Quality = new QualityClass();
