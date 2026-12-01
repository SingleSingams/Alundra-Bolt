import { describe, it, expect, beforeEach } from 'vitest';
import { VirtualInput } from '../VirtualInput';

function resetVirtualInput() {
  VirtualInput.reset();
}

describe('VirtualInput', () => {
  beforeEach(resetVirtualInput);

  describe('analog move vector', () => {
    it('starts at zero', () => {
      expect(VirtualInput.moveX).toBe(0);
      expect(VirtualInput.moveY).toBe(0);
    });

    it('setMove stores the vector', () => {
      VirtualInput.setMove(0.5, -0.25);
      expect(VirtualInput.moveX).toBe(0.5);
      expect(VirtualInput.moveY).toBe(-0.25);
      VirtualInput.setMove(0, 0);
    });
  });

  describe('jump JustDown', () => {
    it('returns false when not pressed', () => {
      expect(VirtualInput.isJumpJustDown()).toBe(false);
    });

    it('returns true on first frame after press', () => {
      VirtualInput.pressJump();
      expect(VirtualInput.isJumpJustDown()).toBe(true);
    });

    it('returns false on second frame while still held', () => {
      VirtualInput.pressJump();
      VirtualInput.endFrame();
      expect(VirtualInput.isJumpJustDown()).toBe(false);
    });

    it('returns false after release and endFrame', () => {
      VirtualInput.pressJump();
      VirtualInput.endFrame();
      VirtualInput.releaseJump();
      VirtualInput.endFrame();
      expect(VirtualInput.isJumpJustDown()).toBe(false);
    });

    it('re-triggers on a new press after release', () => {
      VirtualInput.pressJump();
      VirtualInput.endFrame();
      VirtualInput.releaseJump();
      VirtualInput.endFrame();
      VirtualInput.pressJump();
      expect(VirtualInput.isJumpJustDown()).toBe(true);
    });
  });

  describe('attack JustDown', () => {
    it('triggers only on the press frame', () => {
      VirtualInput.pressAttack();
      expect(VirtualInput.isAttackJustDown()).toBe(true);
      VirtualInput.endFrame();
      expect(VirtualInput.isAttackJustDown()).toBe(false);
    });
  });

  describe('shoot JustDown', () => {
    it('triggers only on the press frame', () => {
      VirtualInput.pressShoot();
      expect(VirtualInput.isShootJustDown()).toBe(true);
      VirtualInput.endFrame();
      expect(VirtualInput.isShootJustDown()).toBe(false);
    });
  });

  describe('independent buttons', () => {
    it('jump and attack do not interfere', () => {
      VirtualInput.pressJump();
      VirtualInput.pressAttack();
      expect(VirtualInput.isJumpJustDown()).toBe(true);
      expect(VirtualInput.isAttackJustDown()).toBe(true);
      VirtualInput.endFrame();
      expect(VirtualInput.isJumpJustDown()).toBe(false);
      expect(VirtualInput.isAttackJustDown()).toBe(false);
    });
  });

  describe('latch semantics (slow frames)', () => {
    it('a tap that starts AND ends between two frames is not lost', () => {
      // At 20-30 FPS a quick tap can press and release without the game
      // loop ever seeing the button down — the latch keeps it alive.
      VirtualInput.pressAttack();
      VirtualInput.releaseAttack();
      expect(VirtualInput.isAttackJustDown()).toBe(true);
      VirtualInput.endFrame();
      expect(VirtualInput.isAttackJustDown()).toBe(false);
    });

    it('holding does not re-trigger after being consumed', () => {
      VirtualInput.pressJump();
      VirtualInput.endFrame();
      // still held (no release) — must not fire again
      expect(VirtualInput.isJumpJustDown()).toBe(false);
    });
  });

  describe('reset()', () => {
    it('clears the move vector and latched presses', () => {
      VirtualInput.setMove(1, 0.3);
      VirtualInput.pressJump();
      VirtualInput.pressAttack();
      VirtualInput.pressShoot();
      VirtualInput.reset();
      expect(VirtualInput.moveX).toBe(0);
      expect(VirtualInput.moveY).toBe(0);
      expect(VirtualInput.isJumpJustDown()).toBe(false);
      expect(VirtualInput.isAttackJustDown()).toBe(false);
      expect(VirtualInput.isShootJustDown()).toBe(false);
    });

    it('a fresh press after reset works normally', () => {
      VirtualInput.pressJump();
      VirtualInput.reset();
      VirtualInput.pressJump();
      expect(VirtualInput.isJumpJustDown()).toBe(true);
    });
  });
});
