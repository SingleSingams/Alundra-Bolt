import type { MinimapData } from '../game/constants';

/**
 * Minimap data arrives 4x per second. Routing it through React state would
 * re-render the whole GameCanvas tree each time; instead GameCanvas writes
 * it here and the minimap canvases subscribe and redraw imperatively.
 */
type Listener = () => void;

let current: MinimapData | null = null;
const listeners = new Set<Listener>();

export const minimapStore = {
  get(): MinimapData | null {
    return current;
  },
  set(data: MinimapData | null): void {
    current = data;
    for (const l of listeners) l();
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
