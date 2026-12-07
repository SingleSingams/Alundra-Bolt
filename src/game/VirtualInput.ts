/**
 * Shared state between the React touch controls and the Phaser game loop.
 *
 * Movement is an ANALOG vector (moveX/moveY in -1..1) fed by the floating
 * joystick; magnitude scales walk speed. Keyboard input is combined with it
 * inside Player.
 *
 * Button presses are LATCHED: a press sets a latch that stays on until the
 * game loop consumes it via `endFrame()`. This way a short tap that starts
 * and ends between two frames (common at low FPS on phones) is never lost.
 * Holding a button does not re-trigger — a new press is required.
 */
class VirtualInputClass {
  /** Analog movement vector from the virtual joystick, each -1..1. */
  moveX = 0;
  moveY = 0;

  private _jumpLatched = false;
  private _attackLatched = false;
  private _shootLatched = false;
  /** index of the skill button pressed (0..2), latched like the others */
  private _skillLatched: number | null = null;

  setMove(x: number, y: number): void {
    this.moveX = x;
    this.moveY = y;
  }

  pressJump()    { this._jumpLatched = true; }
  releaseJump()  { /* latch persists until consumed */ }
  pressAttack()  { this._attackLatched = true; }
  releaseAttack(){ /* latch persists until consumed */ }
  pressShoot()   { this._shootLatched = true; }
  releaseShoot() { /* latch persists until consumed */ }

  isJumpJustDown():   boolean { return this._jumpLatched; }
  isAttackJustDown(): boolean { return this._attackLatched; }
  isShootJustDown():  boolean { return this._shootLatched; }
  pressSkill(i: number) { this._skillLatched = i; }
  skillJustDown(): number | null { return this._skillLatched; }

  /** Consume latched presses. Call exactly once per game frame AFTER reading. */
  endFrame(): void {
    this._jumpLatched = false;
    this._attackLatched = false;
    this._shootLatched = false;
    this._skillLatched = null;
  }

  /**
   * Clear everything — analog vector AND latched presses. Called when a
   * modal (dialog/shop/crafting) opens or the touch controls unmount, so no
   * input survives into or out of a UI screen (stuck-walking bug).
   */
  reset(): void {
    this.moveX = 0;
    this.moveY = 0;
    this._jumpLatched = false;
    this._attackLatched = false;
    this._shootLatched = false;
    this._skillLatched = null;
  }
}

export const VirtualInput = new VirtualInputClass();
