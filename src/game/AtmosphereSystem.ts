import * as Phaser from 'phaser';
import { ZoneId } from './constants';
import { Quality } from './Quality';

/**
 * HD-2.5D atmosphere: camera post-processing (color grade, vignette)
 * plus per-zone ambient particles and light halos. All postFX calls are guarded —
 * on the Canvas renderer they are simply skipped.
 */

interface ZoneGrade {
  /** color matrix tint austerity: [brightness, saturation] */
  brightness: number;
  saturate: number;
  /** additional hue-ish overlay color + alpha painted over the whole world */
  overlay: number;
  overlayAlpha: number;
  /** ambient particle style */
  particles: 'pollen' | 'leaves' | 'dust' | 'embers' | null;
  particleTint: number;
}

const ZONE_GRADES: Record<ZoneId, ZoneGrade> = {
  lakeside:         { brightness: 1.05, saturate: 0.16, overlay: 0xbfe3ff, overlayAlpha: 0.05, particles: 'pollen', particleTint: 0xe0f2fe },
  grasslands:       { brightness: 1.06, saturate: 0.18, overlay: 0xffd9a0, overlayAlpha: 0.06, particles: 'pollen', particleTint: 0xfff3c4 },
  forest:           { brightness: 0.97, saturate: 0.12, overlay: 0x86efac, overlayAlpha: 0.05, particles: 'leaves', particleTint: 0x86c06a },
  dungeon:          { brightness: 0.90, saturate: -0.08, overlay: 0x94a3b8, overlayAlpha: 0.08, particles: 'dust',   particleTint: 0xcbd5e1 },
  dungeon_interior: { brightness: 0.85, saturate: -0.12, overlay: 0x6d7ba8, overlayAlpha: 0.10, particles: 'dust',   particleTint: 0xa5b4fc },
  boss_room:        { brightness: 0.88, saturate: 0.10, overlay: 0x9333ea, overlayAlpha: 0.10, particles: 'embers', particleTint: 0xc084fc },
};

export class AtmosphereSystem {
  private overlayRect: Phaser.GameObjects.Rectangle | null = null;
  private emitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private halos: Phaser.GameObjects.Image[] = [];
  private cameraFXApplied = false;
  /** Colour-grade filter of the 'Schön' tier (null on the low tier / Canvas). */
  private grade: Phaser.Filters.ColorMatrix | null = null;
  private currentZone: ZoneId | null = null;
  private unsubQuality: (() => void) | null = null;
  /** Software WebGL (SwiftShader & co): even sparse particles cost real FPS. */
  private softwareGL = false;

  constructor(private scene: Phaser.Scene) {}

  /** One-time camera FX. Call once after camera setup. */
  applyCameraFX(): void {
    if (this.cameraFXApplied) return;
    this.cameraFXApplied = true;

    // Decide the quality tier from the real renderer, then react to changes
    // (settings toggle or live FPS downgrade).
    const renderer = this.rendererName();
    this.softwareGL = /swiftshader|llvmpipe|softpipe|software/i.test(renderer);
    Quality.initAuto(renderer);
    // The first zone was loaded before the tier was known: re-start its
    // particles at the real tier's density (or not at all on software GL).
    if (this.currentZone) this.startParticles(ZONE_GRADES[this.currentZone]);
    this.unsubQuality = Quality.onChange(() => this.onTierChange());
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubQuality?.();
      this.unsubQuality = null;
    });

    if (Quality.tier() === 'low') return;
    this.addCameraFilters();
  }

  /**
   * 'Schön' tier: a per-zone colour grade + a soft vignette — two one-tap
   * passes. The old tilt-shift (Phaser's Bokeh: 100 texture reads per pixel,
   * mediump maths, alpha 0 output) smeared the whole screen into green mush
   * on real phones, so it is gone for good.
   */
  private addCameraFilters(): void {
    const cam = this.scene.cameras.main;
    try {
      // Phaser 4 filter API; `external` = screen-space, after camera zoom.
      const fx = cam.filters?.external;
      if (!fx) return;
      this.grade = fx.addColorMatrix();
      fx.addVignette(0.5, 0.5, 0.9, 0.22);
      if (this.currentZone) this.applyGrade(ZONE_GRADES[this.currentZone]);
    } catch {
      // Renderer without filter support (Canvas) — visuals degrade gracefully.
      this.grade = null;
    }
  }

  private removeCameraFilters(): void {
    this.grade = null;
    try {
      this.scene.cameras.main.filters?.external.clear();
    } catch { /* ignore */ }
  }

  /** Gentle per-zone grade (high tier only): a touch of saturation, contrast and brightness. */
  private applyGrade(g: ZoneGrade): void {
    if (!this.grade) return;
    this.grade.colorMatrix
      .saturate(g.saturate * 0.6)
      .contrast(0.05, true)
      .brightness(1 + (g.brightness - 1) * 0.6, true);
  }

  private onTierChange(): void {
    if (Quality.tier() === 'low') this.removeCameraFilters();
    else this.addCameraFilters();
    // particles restart at the new tier's density
    if (this.currentZone) this.startParticles(ZONE_GRADES[this.currentZone]);
  }

  private rendererName(): string {
    try {
      const renderer = this.scene.game.renderer;
      const gl = (renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl;
      if (!gl) return 'software'; // Canvas renderer — treat as low tier
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return info
        ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));
    } catch {
      return '';
    }
  }

  /** Per-zone grade + ambient particles. Call from loadZone(). */
  applyZone(zone: ZoneId): void {
    const grade = ZONE_GRADES[zone];
    this.currentZone = zone;

    // Screen-space color overlay (cheap "color grade" that also works on Canvas).
    // scrollFactor(0) + oversized rect: GPU fill cost is only the viewport.
    if (!this.overlayRect) {
      this.overlayRect = this.scene.add.rectangle(0, 0, 4096, 4096, grade.overlay, grade.overlayAlpha);
      this.overlayRect.setOrigin(0, 0);
      this.overlayRect.setScrollFactor(0);
      this.overlayRect.setDepth(5000);
      this.overlayRect.setBlendMode(Phaser.BlendModes.OVERLAY);
    } else {
      this.overlayRect.setFillStyle(grade.overlay, grade.overlayAlpha);
    }

    this.applyGrade(grade);
    this.startParticles(grade);
  }

  private startParticles(grade: ZoneGrade): void {
    this.emitter?.destroy();
    this.emitter = null;
    if (!grade.particles || !this.scene.textures.exists('particle-soft')) return;
    // Phones (low tier) still get a sparse version — an empty, motionless
    // world reads as lifeless; only software GL skips them entirely.
    const low = Quality.tier() === 'low';
    if (low && this.softwareGL) return;
    const sparse = low ? 2.4 : 1; // frequency multiplier (higher = fewer)

    // Screen-space ambient particles across the actual viewport (+margin) —
    // not a fixed oversized band that mostly falls off a phone screen.
    const vw = this.scene.scale.width;
    const vh = this.scene.scale.height;
    const base: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {
      x: { min: -80, max: vw + 80 },
      y: { min: -80, max: vh + 80 },
      tint: grade.particleTint,
      blendMode: Phaser.BlendModes.ADD,
    };

    let config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;
    switch (grade.particles) {
      case 'pollen':
        config = {
          ...base,
          lifespan: 9000, frequency: 220 * sparse, quantity: 1,
          alpha: { values: [0, 0.5, 0], interpolation: 'linear' },
          scale: { min: 0.25, max: 0.5 },
          speedX: { min: 4, max: 14 }, speedY: { min: -6, max: 6 },
        };
        break;
      case 'leaves':
        config = {
          ...base,
          lifespan: 8000, frequency: 260 * sparse, quantity: 1,
          alpha: { values: [0, 0.55, 0], interpolation: 'linear' },
          scale: { min: 0.3, max: 0.6 },
          speedX: { min: -18, max: -6 }, speedY: { min: 8, max: 22 },
          rotate: { min: 0, max: 360 },
        };
        break;
      case 'dust':
        config = {
          ...base,
          lifespan: 11000, frequency: 300 * sparse, quantity: 1,
          alpha: { values: [0, 0.32, 0], interpolation: 'linear' },
          scale: { min: 0.2, max: 0.45 },
          speedX: { min: -4, max: 4 }, speedY: { min: -4, max: 4 },
        };
        break;
      case 'embers':
        config = {
          ...base,
          lifespan: 6500, frequency: 150 * sparse, quantity: 1,
          alpha: { values: [0, 0.65, 0], interpolation: 'linear' },
          scale: { min: 0.25, max: 0.55 },
          speedX: { min: -6, max: 6 }, speedY: { min: -26, max: -10 },
        };
        break;
    }

    this.emitter = this.scene.add.particles(0, 0, 'particle-soft', config);
    this.emitter.setScrollFactor(0);
    this.emitter.setDepth(6000);
  }

  /** Warm pulsing light halo (campfires, lanterns). Returned image is auto-tracked. */
  addLightHalo(x: number, y: number, radius: number, color: number, alpha = 0.5): Phaser.GameObjects.Image {
    const halo = this.scene.add.image(x, y, 'light-halo');
    halo.setDisplaySize(radius * 2, radius * 2);
    halo.setTint(color);
    halo.setAlpha(alpha);
    halo.setBlendMode(Phaser.BlendModes.ADD);
    halo.setDepth(4500);
    this.scene.tweens.add({
      targets: halo,
      alpha: { from: alpha * 0.75, to: alpha },
      scaleX: { from: halo.scaleX * 0.94, to: halo.scaleX * 1.05 },
      scaleY: { from: halo.scaleY * 0.94, to: halo.scaleY * 1.05 },
      yoyo: true,
      repeat: -1,
      duration: 900 + Math.random() * 500,
      ease: 'Sine.easeInOut',
    });
    this.halos.push(halo);
    return halo;
  }

  /** Destroy zone-scoped objects (halos). Call from clearZoneContent(). */
  clearZone(): void {
    for (const halo of this.halos) halo.destroy();
    this.halos.length = 0;
  }
}
