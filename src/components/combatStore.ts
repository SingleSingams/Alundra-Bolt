import { useSyncExternalStore } from 'react';
import type { CombatState } from '../game/constants';

/**
 * Fury + skill cooldowns arrive up to 10x per second. Like the minimap, they
 * bypass GameCanvas state: only the small components that show them (fury
 * bar, skill buttons) subscribe and re-render.
 */
type Listener = () => void;
let current: CombatState | null = null;
const listeners = new Set<Listener>();

export const combatStore = {
  get: (): CombatState | null => current,
  set(data: CombatState | null): void {
    current = data;
    for (const l of listeners) l();
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => { listeners.delete(l); };
  },
};

export function useCombatState(): CombatState | null {
  return useSyncExternalStore(combatStore.subscribe, combatStore.get, combatStore.get);
}
