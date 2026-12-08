import * as Phaser from 'phaser';
import { Quality } from './Quality';

const TEXT_POOL_SIZE = 12;

export class JuiceHelper {
  private isFreezeFraming = false;
  private textPool: Phaser.GameObjects.Text[] = [];
  /** Set by MainScene while a modal pauses the world — freeze frames must
   *  not fight that pause (they would resume a deliberately paused scene). */
  worldPaused = false;

  constructor(private scene: Phaser.Scene) {}

  /** Pooled floating text: no per-hit Text allocation + GPU texture upload. */
  private obtainText(): Phaser.GameObjects.Text {
    for (const t of this.textPool) {
      if (!t.visible) return t;
    }
    const t = this.scene.add.text(0, 0, '', {
      fontFamily: 'ui-monospace, monospace',
      fontSize: '13px',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 3,
      resolution: 2,
    });
    t.setOrigin(0.5, 1);
    t.setDepth(9991);
    t.setVisible(false);
    if (this.textPool.length < TEXT_POOL_SIZE) this.textPool.push(t);
    return t;
  }

  private launchText(worldX: number, worldY: number, label: string, color: string, size = 13): void {
    const text = this.obtainText();
    this.scene.tweens.killTweensOf(text);
    text.setText(label);
    text.setColor(color);
    text.setFontSize(size);
    text.setPosition(worldX, worldY);
    text.setAlpha(1);
    text.setVisible(true);
    this.scene.tweens.add({
      targets: text,
      y: worldY - 42,
      alpha: 0,
      duration: 620,
      ease: 'Sine.easeOut',
      onComplete: () => text.setVisible(false),
    });
  }

  spawnParticleBurst(
    x: number, y: number,
    color: number,
    count: number,
    spread: number,
    lifetime: number
  ): void {
    // Low tier: halve the particles — bursts stay readable, cost drops.
    const n = Quality.tier() === 'low' ? Math.max(3, Math.floor(count / 2)) : count;
    for (let i = 0; i < n; i++) {
      const angle = (Math.PI * 2 * i) / n + Phaser.Math.FloatBetween(-0.4, 0.4);
      const speed = Phaser.Math.FloatBetween(spread * 0.35, spread);
      const sq = this.scene.add.image(x, y, 'particle-sq');
      sq.setTint(color);
      sq.setDepth(9990);
      this.scene.tweens.add({
        targets: sq,
        x: x + Math.cos(angle) * speed,
        y: y + Math.sin(angle) * speed - spread * 0.15,
        alpha: 0,
        scaleX: 0,
        scaleY: 0,
        duration: lifetime,
        ease: 'Sine.easeOut',
        onComplete: () => sq.destroy(),
      });
    }
  }

  showFloatingText(worldX: number, worldY: number, label: string, color = '#fde68a'): void {
    this.launchText(worldX, worldY, label, color);
  }

  /** A big one-word call-out ("Perfekt!"). */
  showCallout(worldX: number, worldY: number, label: string, color: string): void {
    this.launchText(worldX, worldY, label, color, 20);
  }

  showDamageNumber(worldX: number, worldY: number, amount: number, isHeal: boolean): void {
    this.launchText(worldX, worldY, isHeal ? `+${amount}` : `-${amount}`, isHeal ? '#4ade80' : '#f87171');
  }

  /** Hit number: crits big and golden, finishers a bit larger. */
  showHitNumber(worldX: number, worldY: number, amount: number, crit: boolean, heavy = false): void {
    const jitter = Phaser.Math.Between(-8, 8);
    if (crit) this.launchText(worldX + jitter, worldY - 4, `${amount}!`, '#fde047', 19);
    else this.launchText(worldX + jitter, worldY, `${amount}`, heavy ? '#fdba74' : '#fecaca', heavy ? 16 : 13);
  }

  flashScreen(): void {
    // Camera flash is GPU-cheap (no fullscreen Graphics rect + per-pixel fill).
    this.scene.cameras.main.flash(90, 255, 255, 255, false);
  }

  triggerFreezeFrame(durationMs: number): void {
    if (this.isFreezeFraming) return;
    // Freeze frames are a 'high' tier nicety and must never interfere with a
    // deliberate world pause (dialogs, menus).
    if (Quality.tier() === 'low' || this.worldPaused) return;
    this.isFreezeFraming = true;
    window.setTimeout(() => {
      // Always undo OUR scene pause — the world pause (dialogs) uses
      // physics.world.pause(), not scene.pause(), so this never conflicts.
      this.scene.scene.resume();
      this.isFreezeFraming = false;
    }, durationMs);
    this.scene.scene.pause();
  }
}
