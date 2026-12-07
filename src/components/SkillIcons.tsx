import type { CombatSkillId } from '../game/constants';

/** Small hand-drawn skill glyphs (no image assets needed). */
export function SkillIcon({ id, size = 20 }: { id: CombatSkillId; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (id === 'whirlwind') {
    return (
      <svg {...common} stroke="#fde68a">
        <path d="M12 3a9 9 0 0 1 9 9" /><path d="M21 12a9 9 0 0 1-9 9" stroke="#fdba74" /><path d="M12 21a9 9 0 0 1-9-9" />
        <path d="M3 12a9 9 0 0 1 9-9" stroke="#fdba74" /><circle cx="12" cy="12" r="2.2" fill="#fde68a" />
      </svg>
    );
  }
  if (id === 'charge') {
    return (
      <svg {...common} stroke="#fef3c7">
        <path d="M4 12h11" /><path d="M11 6l7 6-7 6" /><path d="M3 7h5" stroke="#fdba74" /><path d="M3 17h5" stroke="#fdba74" />
      </svg>
    );
  }
  return (
    <svg {...common} stroke="#fde68a">
      <path d="M12 3v9" /><path d="M8 8l4 4 4-4" /><path d="M3 19c3-3 15-3 18 0" stroke="#fdba74" /><path d="M6 15.5c2-1.5 10-1.5 12 0" />
    </svg>
  );
}
