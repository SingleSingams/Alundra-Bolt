/**
 * Shared state between the React touch controls and the Phaser game loop.
 *
 * Button presses are LATCHED: a press sets a latch that stays on until the
 * game loop consumes it via `endFrame()`. This way a short tap that starts
 * and ends between two frames (common at low FPS on phones) is never lost.
 * Holding a button does not re-trigger — a new press is required.
 */
class VirtualInputClass {
  up = false;
  down = false;
  left = false;
  right = false;

  private _jumpLatched = false;
  private _attackLatched = false;
  private _shootLatched = false;

  pressJump()    { this._jumpLatched = true; }
  releaseJump()  { /* latch persists until consumed */ }
  pressAttack()  { this._attackLatched = true; }
  releaseAttack(){ /* latch persists until consumed */ }
  pressShoot()   { this._shootLatched = true; }
  releaseShoot() { /* latch persists until consumed */ }

  isJumpJustDown():   boolean { return this._jumpLatched; }
  isAttackJustDown(): boolean { return this._attackLatched; }
  isShootJustDown():  boolean { return this._shootLatched; }

  /** Consume latched presses. Call exactly once per game frame AFTER reading. */
  endFrame(): void {
    this._jumpLatched = false;
    this._attackLatched = false;
    this._shootLatched = false;
  }

  /**
   * Clear everything — held directions AND latched presses. Called when a
   * modal (dialog/shop/crafting) opens or the touch controls unmount, so no
   * input survives into or out of a UI screen (stuck-walking bug).
   */
  reset(): void {
    this.up = false;
    this.down = false;
    this.left = false;
    this.right = false;
    this._jumpLatched = false;
    this._attackLatched = false;
    this._shootLatched = false;
  }
}

export const VirtualInput = new VirtualInputClass();
