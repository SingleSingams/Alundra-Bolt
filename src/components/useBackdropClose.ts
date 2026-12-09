import { useRef } from 'react';
import type React from 'react';

/**
 * Props for a modal's dimmed backdrop: it closes only when the press also
 * *started* on the backdrop. A click that merely ends there (a touch that
 * opened the screen and lifts afterwards, a drag out of the card) keeps the
 * screen open.
 */
export function useBackdropClose(onClose: () => void) {
  const pressedHere = useRef(false);
  return {
    onPointerDown: (e: React.PointerEvent) => { pressedHere.current = e.target === e.currentTarget; },
    onClick: (e: React.MouseEvent) => {
      const close = pressedHere.current && e.target === e.currentTarget;
      pressedHere.current = false;
      if (close) onClose();
    },
  };
}
