import { useEffect, useRef, useState, useCallback } from 'react';
import { cn } from '../lib/utils';
import {
  ZoneId,
  ZONES,
  MinimapData,
  QuestState,
  MaterialId,
  MATERIALS,
  SideQuestState,
  MAP_WIDTH,
  MAP_HEIGHT,
  MINIMAP_CHUNK_SIZE,
} from '../game/constants';
import { Backpack, Shield, X as CloseIcon } from 'lucide-react';
import { minimapStore } from './minimapStore';
import { useCombatState } from './combatStore';
import { SkillIcon } from './SkillIcons';
import { COMBAT_SKILLS, FURY_MAX, COMBO_XP_MULT } from '../game/constants';

// ─── Heart ───────────────────────────────────────────────────────────────────

type HeartAnimState = 'damage' | 'heal' | null;

function Heart({ filled, half, index, animState, size = 14 }: {
  filled: boolean; half?: boolean; index: number; animState: HeartAnimState; size?: number;
}) {
  return (
    <div
      className={cn(
        animState === 'damage' && 'heart-shake',
        animState === 'heal' && 'heart-bounce'
      )}
      style={{ transitionDelay: `${index * 30}ms` }}
    >
      <svg width={size} height={Math.round(size * 0.93)} viewBox="0 0 28 26" className={cn('transition-all duration-200', filled ? 'scale-100' : 'scale-90 opacity-35')}>
        <defs>
          <linearGradient id={`hf-${index}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={filled ? '#f87171' : '#4b5563'} />
            <stop offset="100%" stopColor={filled ? '#dc2626' : '#374151'} />
          </linearGradient>
        </defs>
        <path
          d="M14 23 C14 23 3 15 3 8.5 C3 5.4 5.4 3 8.5 3 C10.24 3 11.91 3.81 13 5.08 C14.09 3.81 15.76 3 17.5 3 C20.6 3 23 5.4 23 8.5 C23 15 14 23 14 23Z"
          fill={`url(#hf-${index})`}
          stroke={filled ? '#b91c1c' : '#374151'}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {filled && <ellipse cx="10" cy="8" rx="2.5" ry="1.5" fill="rgba(255,255,255,0.35)" transform="rotate(-20,10,8)" />}
        {half && (
          <path
            d="M14 23 C14 23 3 15 3 8.5 C3 5.4 5.4 3 8.5 3 C10.24 3 11.91 3.81 13 5.08 L14 23Z"
            fill={`url(#hf-${index})`}
          />
        )}
      </svg>
    </div>
  );
}

function PotionIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24">
      <rect x="10" y="4" width="4" height="5" fill="#166534" rx="1" />
      <rect x="9" y="3" width="6" height="3" fill="#92400e" rx="1" />
      <ellipse cx="12" cy="16" rx="6" ry="6" fill="#16a34a" />
      <ellipse cx="12" cy="15" rx="4" ry="4" fill="#4ade80" />
      <ellipse cx="10.5" cy="13" rx="1.5" ry="1" fill="#bbf7d0" opacity="0.7" />
    </svg>
  );
}

// ─── Inventory panel ─────────────────────────────────────────────────────────

function PotionSlot({ count, onUsePotion }: { count: number; onUsePotion?: () => void }) {
  const hasPotion = count > 0;
  return (
    <div
      onClick={hasPotion ? onUsePotion : undefined}
      className={cn(
        'relative rounded-lg border flex flex-col items-center justify-center gap-0.5 w-12 h-12 transition-all duration-200',
        hasPotion
          ? 'bg-emerald-900/80 border-emerald-400/70 shadow-[0_0_10px_rgba(74,222,128,0.4)] cursor-pointer active:scale-90'
          : 'bg-stone-900/50 border-stone-700/40 border-dashed'
      )}
    >
      <PotionIcon />
      {hasPotion && (
        <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white
          text-[9px] font-mono font-bold flex items-center justify-center border border-emerald-300/60">
          {count}
        </span>
      )}
      <span className={cn('text-[7px] font-bold whitespace-nowrap', hasPotion ? 'text-emerald-400' : 'text-stone-600')}>
        {hasPotion ? 'Tippen' : 'Leer'}
      </span>
    </div>
  );
}

// ─── Minimap ─────────────────────────────────────────────────────────────────

const CHUNKS_X = Math.ceil(MAP_WIDTH / MINIMAP_CHUNK_SIZE);
const CHUNKS_Y = Math.ceil(MAP_HEIGHT / MINIMAP_CHUNK_SIZE);

/** Explored-ground colour per zone on the map. */
const MAP_GROUND: Record<ZoneId, string> = {
  lakeside: '#4f8045',
  grasslands: '#4d7a33',
  forest: '#2e5428',
  dungeon: '#55606e',
  dungeon_interior: '#474b63',
  boss_room: '#56305f',
};

/** Draws the zone map: explored ground, the road, exits, people, chests,
 *  enemies, the quest target (pulsing) and Kael. */
function drawMinimap(ctx: CanvasRenderingContext2D, W: number, H: number, data: MinimapData | null, big: boolean) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(12,10,9,0.88)';
  ctx.fillRect(0, 0, W, H);
  if (!data) return;
  const k = W / 176; // 1 at the small map's backing size
  const explored = new Set(data.exploredChunks);
  const ground = MAP_GROUND[data.zone];
  const cw = W / CHUNKS_X, ch = H / CHUNKS_Y;
  for (let cy = 0; cy < CHUNKS_Y; cy++)
    for (let cx = 0; cx < CHUNKS_X; cx++) {
      // explored land in the zone's colour, the rest stays in the fog
      ctx.fillStyle = explored.has(`${cx},${cy}`) ? ground : 'rgba(28,25,23,0.9)';
      ctx.fillRect(Math.floor(cx * cw), Math.floor(cy * ch), Math.ceil(cw), Math.ceil(ch));
    }
  if (data.walls && data.wallSize) {
    // labyrinth / forest paths: the walls of the explored part, closed gates in amber
    const n = data.wallSize, tw = W / n, th = H / n;
    const perChunk = n / CHUNKS_X;
    // labyrinth stone or, in the path zones, deep forest
    ctx.fillStyle = data.zone === 'forest' || data.zone === 'lakeside' ? 'rgba(14,34,18,0.9)' : 'rgba(20,17,24,0.92)';
    for (let ty = 0; ty < n; ty++)
      for (let tx = 0; tx < n; tx++) {
        if (!data.walls[ty * n + tx]) continue;
        if (!explored.has(`${Math.floor(tx / perChunk)},${Math.floor(ty / perChunk)}`)) continue;
        ctx.fillRect(Math.floor(tx * tw), Math.floor(ty * th), Math.ceil(tw), Math.ceil(th));
      }
    for (const g of data.gates ?? []) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(g.nx * W - 3 * k, g.ny * H - 3 * k, 6 * k, 6 * k);
    }
    if (data.keyItem && explored.has(`${Math.floor(data.keyItem.nx * CHUNKS_X)},${Math.floor(data.keyItem.ny * CHUNKS_Y)}`)) {
      ctx.fillStyle = '#fde68a';
      ctx.beginPath(); ctx.arc(data.keyItem.nx * W, data.keyItem.ny * H, 3.5 * k, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    // the west-east road through the middle of every zone
    ctx.fillStyle = 'rgba(214,190,140,0.45)';
    ctx.fillRect(0, H * 0.5 + H * 0.012, W, Math.max(2, 3 * k));
  }

  const dot = (nx: number, ny: number, rad: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(nx * W, ny * H, rad * k, 0, Math.PI * 2); ctx.fill();
  };
  for (const ex of data.exits ?? []) {
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(ex.nx * W - 4 * k, ex.ny * H - 8 * k, 8 * k, 16 * k);
  }
  for (const c of data.chests) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(c.nx * W - 4 * k, c.ny * H - 3 * k, 8 * k, 6 * k);
  }
  if (data.waystone) {
    // the Wegkristall: a small diamond (bright once awakened)
    const x = data.waystone.nx * W, y = data.waystone.ny * H, r = 6 * k;
    ctx.fillStyle = data.waystone.awake ? '#67e8f9' : '#64748b';
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.7, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.7, y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#0c4a6e'; ctx.lineWidth = 1.2 * k; ctx.stroke();
  }
  for (const n of data.npcs ?? []) {
    // crafters & traders in orange (cyan belongs to the waystones)
    dot(n.nx, n.ny, 4, n.crafter ? '#fb923c' : '#60a5fa');
    // quest markers: ! new task, ✓ hand in (the "…" of running quests stays off the map)
    if (n.quest === 'offer' || n.quest === 'turnin') {
      const x = n.nx * W, y = n.ny * H - 9 * k;
      ctx.fillStyle = n.quest === 'offer' ? '#f59e0b' : '#16a34a';
      ctx.beginPath(); ctx.arc(x, y, 6 * k, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = n.quest === 'offer' ? '#3b1d04' : '#ffffff';
      ctx.font = `bold ${Math.round(9 * k)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(n.quest === 'offer' ? '!' : '✓', x, y + 0.5 * k);
    }
  }
  for (const e of data.enemies) dot(e.nx, e.ny, 3.2, '#ef4444');
  if (data.boss) dot(data.boss.nx, data.boss.ny, 6, '#a855f7');
  if (data.objective) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260);
    ctx.strokeStyle = `rgba(251,191,36,${0.55 + 0.45 * pulse})`;
    ctx.lineWidth = 2.5 * k;
    ctx.beginPath(); ctx.arc(data.objective.nx * W, data.objective.ny * H, (7 + 3 * pulse) * k, 0, Math.PI * 2); ctx.stroke();
  }
  dot(data.player.nx, data.player.ny, 9, 'rgba(253,230,138,0.28)');
  dot(data.player.nx, data.player.ny, 4.5, '#fefce8');
  ctx.strokeStyle = '#a16207'; ctx.lineWidth = 1.5 * k;
  ctx.beginPath(); ctx.arc(data.player.nx * W, data.player.ny * H, 4.5 * k, 0, Math.PI * 2); ctx.stroke();
  if (big) {
    ctx.strokeStyle = 'rgba(120,113,108,0.6)'; ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);
  }
}

/** Canvas that redraws whenever new minimap data arrives (no React render). */
function MinimapCanvas({ size, big = false }: { size: number; big?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => {
      const c = ref.current;
      const ctx = c?.getContext('2d');
      if (c && ctx) drawMinimap(ctx, c.width, c.height, minimapStore.get(), big);
    };
    draw();
    return minimapStore.subscribe(draw);
  }, [big]);
  return <canvas ref={ref} width={size * 2} height={size * 2} style={{ width: size, height: size }} className="block rounded-md" />;
}

// ─── Boss HP ─────────────────────────────────────────────────────────────────

function BossHpBar({ hp, maxHp, phase }: { hp: number; maxHp: number; phase: number }) {
  const pct = Math.max(0, hp / maxHp);
  const isP2 = phase >= 2;
  return (
    <div className="absolute top-12 left-1/2 -translate-x-1/2 pointer-events-none select-none w-72 max-w-[78vw]">
      {/* Nameplate */}
      <div className="text-center mb-1">
        <span className={cn(
          'inline-block px-4 py-0.5 rounded-sm font-serif text-xs tracking-[0.3em] uppercase',
          'bg-stone-950/90 border shadow-lg',
          isP2 ? 'text-fuchsia-300 border-fuchsia-800/60' : 'text-red-300 border-red-900/60',
        )}>
          {phase >= 3 ? 'Arthos' : 'Leere-Tyrann'}
        </span>
      </div>
      <div className="bg-stone-950/90 border border-stone-700/70 rounded-md px-2.5 py-1.5 shadow-2xl">
        <div className="w-full h-3 rounded-sm bg-stone-900 overflow-hidden border border-stone-800">
          <div
            className={cn('h-full transition-all duration-300', isP2
              ? 'bg-gradient-to-r from-purple-800 via-fuchsia-600 to-pink-500 shadow-[0_0_10px_rgba(217,70,239,0.7)]'
              : 'bg-gradient-to-r from-red-900 via-red-600 to-red-400 shadow-[0_0_10px_rgba(239,68,68,0.6)]'
            )}
            style={{ width: `${pct * 100}%` }}
          />
        </div>
        <div className="flex items-center justify-between mt-0.5">
          <span className={cn('text-[8px] tracking-widest uppercase', isP2 ? 'text-fuchsia-400 animate-pulse' : 'text-stone-600')}>
            {phase >= 3 ? 'Letzte Phase' : isP2 ? 'Phase 2' : 'Phase 1'}
          </span>
          <span className="text-[9px] font-mono text-stone-500">{hp}/{maxHp}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Control hints ────────────────────────────────────────────────────────────

function ControlBadge({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex gap-0.5">
        {keys.map((k) => (
          <kbd key={k} className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-stone-800/90 text-stone-200 rounded border border-stone-600 shadow-sm min-w-[20px] text-center leading-4">{k}</kbd>
        ))}
      </div>
      <span className="text-[11px] text-stone-300 font-medium">{label}</span>
    </div>
  );
}

// ─── HUD ─────────────────────────────────────────────────────────────────────

interface HUDProps {
  hp: number;
  maxHp: number;
  isJumping: boolean;
  /** Heiltrank count (the old 3-slot inventory became stats). */
  potions: number;
  gold: number;
  zone: ZoneId;
  xp: number;
  level: number;
  nextLevelXp: number | null;
  showHints: boolean;
  showTouchControls?: boolean;
  shieldCharges: number;
  bossHp: { hp: number; maxHp: number; phase: number } | null;
  combo?: number;
  quest?: QuestState | null;
  sideQuests?: SideQuestState[];
  materials?: Partial<Record<MaterialId, number>>;
  onUsePotion?: () => void;
  /** Reports the enlarged map so the game refreshes it faster while open. */
  onMapToggle?: (open: boolean) => void;
  /** opens the equipment screen; `newLoot` shows a dot on its button */
  onOpenInventory?: () => void;
  newLoot?: boolean;
  /** zones whose waystone is awake — the large map's fast-travel list */
  waystones?: ZoneId[];
  onTravel?: (zone: ZoneId) => void;
}

export function HUD({ hp, maxHp, potions, gold, zone, xp, level, nextLevelXp, showHints, showTouchControls, shieldCharges, bossHp, combo, quest, sideQuests, materials, onUsePotion, onMapToggle, onOpenInventory, newLoot, waystones = [], onTravel }: HUDProps) {
  const fullHearts = Math.floor(hp / 2);
  const hasHalf = hp % 2 === 1;
  const totalSlots = Math.ceil(maxHp / 2);
  const prevHpRef = useRef(hp);
  const [heartAnim, setHeartAnim] = useState<'damage' | 'heal' | null>(null);
  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  /** Quest card: one compact line; a tap shows act, where/why and side quests. */
  const [questOpen, setQuestOpen] = useState(false);
  useEffect(() => {
    if (!questOpen) return;
    const id = window.setTimeout(() => setQuestOpen(false), 12000);
    return () => window.clearTimeout(id);
  }, [questOpen]);
  // ready-to-hand-in quests first: they need a visit
  const activeSide = (sideQuests ?? []).filter(q => !q.done).sort((a, b) => Number(b.ready) - Number(a.ready));
  const xpPct = nextLevelXp ? Math.min(xp / nextLevelXp, 1) : 1;

  // side effects (onMapToggle → game event) stay outside the state updaters
  const toggleBag = useCallback(() => {
    setBagOpen(v => !v);
    if (mapOpen) { setMapOpen(false); onMapToggle?.(false); }
  }, [mapOpen, onMapToggle]);
  const toggleMap = useCallback(() => {
    setMapOpen(!mapOpen);
    onMapToggle?.(!mapOpen);
    setBagOpen(false);
  }, [mapOpen, onMapToggle]);

  useEffect(() => {
    const prev = prevHpRef.current;
    if (hp === prev) return;
    if (animTimerRef.current) clearTimeout(animTimerRef.current);
    setHeartAnim(hp < prev ? 'damage' : 'heal');
    animTimerRef.current = setTimeout(() => setHeartAnim(null), hp < prev ? 380 : 280);
    prevHpRef.current = hp;
  }, [hp]);

  const zoneMeta = ZONES[zone];

  return (
    <>
      {/* ── Top bar ── */}
      <div
        // z-50: above the touch-controls layer (z-40), whose joystick zone
        // covers the left half — otherwise a tap on the quest card would
        // grab the joystick instead
        className="absolute top-0 left-0 right-0 z-50 flex items-start justify-between pointer-events-none select-none"
        style={{ padding: 'max(0.5rem, env(safe-area-inset-top)) max(0.5rem, env(safe-area-inset-right)) 0 max(0.5rem, env(safe-area-inset-left))' }}
      >
        {/* Left column: compact status, then the one-line quest card below it */}
        <div className="flex flex-col items-start gap-1 max-w-[38vw]">
          <div className="bg-stone-900/70 backdrop-blur-sm border border-stone-700/50 rounded-lg px-1.5 py-1 shadow-lg">
            <div className="flex items-center gap-[1px]">
              {Array.from({ length: totalSlots }).map((_, i) => (
                <Heart
                  key={i}
                  index={i}
                  filled={i < fullHearts}
                  half={i === fullHearts && hasHalf}
                  animState={heartAnim}
                />
              ))}
              {Array.from({ length: shieldCharges }).map((_, i) => (
                <svg key={`s${i}`} width="11" height="11" viewBox="0 0 24 24" className="ml-0.5">
                  <path d="M12 3L20 6v7c0 4.5-4 8-8 9-4-1-8-4.5-8-9V6z" fill="#1d4ed8" />
                  <path d="M12 5l6 2.5V13c0 3.5-3 6.5-6 7.5-3-1-6-4-6-7.5V7.5z" fill="#3b82f6" />
                </svg>
              ))}
            </div>
            <div className="flex items-center gap-1 mt-0.5">
              <span className="text-[9px] font-bold font-mono text-amber-400 leading-none">Lv{level}</span>
              <div className="w-12 h-1 rounded-full bg-stone-700/70 overflow-hidden">
                <div className="h-full rounded-full bg-amber-500 transition-all duration-500" style={{ width: `${xpPct * 100}%` }} />
              </div>
              <svg width="9" height="9" viewBox="0 0 24 24" className="ml-1">
                <circle cx="12" cy="12" r="10" fill="#fbbf24" stroke="#b45309" strokeWidth="2" />
              </svg>
              <span className="text-[9px] font-mono font-bold text-amber-300 leading-none">{gold}</span>
            </div>
            <FuryBar />
          </div>

          {(quest || activeSide.length > 0) && (
            <div
              className="bg-stone-900/80 backdrop-blur-sm border border-amber-700/50 rounded-lg px-2 py-1 shadow-lg pointer-events-auto cursor-pointer max-w-full"
              onClick={() => setQuestOpen(v => !v)}
              title="Antippen für Details"
            >
              {!questOpen ? (
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[8px] text-amber-400 shrink-0">◆</span>
                  <span className="text-[10px] text-amber-100 font-medium truncate">{quest ? quest.label : activeSide[0].title}</span>
                  {quest && quest.goal > 1 && (
                    <span className="text-[9px] font-mono text-stone-400 shrink-0">{quest.progress}/{quest.goal}</span>
                  )}
                  {quest && activeSide.length > 0 && (
                    <span className="shrink-0 rounded-full bg-emerald-800/80 text-emerald-100 text-[8px] font-bold px-1 leading-[12px]">+{activeSide.length}</span>
                  )}
                  <span className="text-[8px] text-stone-500 shrink-0">▾</span>
                </div>
              ) : (
                <div className="w-[min(240px,44vw)] animate-in fade-in duration-150">
                  {quest && (
                    <>
                      {quest.act && <div className="text-[8px] font-bold tracking-widest text-amber-500/80 uppercase truncate">{quest.act}</div>}
                      <div className="text-[10px] text-amber-100 font-medium leading-tight mt-0.5">{quest.label}</div>
                      {quest.goal > 1 && (
                        <div className="mt-1 flex items-center gap-1.5">
                          <div className="flex-1 h-1 rounded-full bg-stone-700/60 overflow-hidden">
                            <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.min((quest.progress / quest.goal) * 100, 100)}%` }} />
                          </div>
                          <span className="text-[9px] font-mono text-stone-400 shrink-0">{quest.progress}/{quest.goal}</span>
                        </div>
                      )}
                      {quest.hint && <div className="text-[9px] leading-snug text-stone-300 mt-1">{quest.hint}</div>}
                    </>
                  )}
                  {activeSide.length > 0 && (
                    <div className={cn(quest && 'mt-1.5 pt-1 border-t border-stone-700/60')}>
                      <div className="text-[8px] font-bold tracking-widest text-emerald-500/80 uppercase">Nebenaufgaben</div>
                      {activeSide.slice(0, 4).map(q => (
                        <div key={q.id} className="mt-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className={cn('text-[9px] truncate flex-1', q.ready ? 'text-green-300 font-semibold' : 'text-emerald-100')}>
                              {q.ready ? '✓ ' : ''}{q.title}
                            </span>
                            {!q.ready && <span className="text-[9px] font-mono text-stone-400 shrink-0">{q.progress}/{q.goal}</span>}
                          </div>
                          {q.returnTo && (
                            <div className="text-[8px] text-green-400/90 leading-tight truncate">
                              {q.ready ? 'Abgeben: ' : 'Überbringen: '}{q.returnTo}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: gear + bag buttons + always-on minimap (tap = large map) */}
        <div className="flex items-start gap-2 pointer-events-auto">
          <button
            onClick={() => onOpenInventory?.()}
            aria-label="Ausrüstung"
            className="relative w-10 h-10 p-0 rounded-xl flex items-center justify-center shadow-lg border transition-all active:scale-90 bg-stone-900/70 backdrop-blur-sm border-stone-700/50 text-stone-300"
          >
            <Shield className="w-5 h-5 shrink-0" />
            {newLoot && <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-orange-400 border border-orange-200 animate-pulse" />}
          </button>
          <button
            onClick={toggleBag}
            aria-label="Rucksack"
            className={cn(
              'w-10 h-10 p-0 rounded-xl flex items-center justify-center shadow-lg border transition-all active:scale-90',
              bagOpen
                ? 'bg-amber-700/80 border-amber-400/70 text-amber-100'
                : 'bg-stone-900/70 backdrop-blur-sm border-stone-700/50 text-stone-300'
            )}
          >
            <Backpack className="w-5 h-5 shrink-0" />
          </button>
          <button
            onClick={toggleMap}
            aria-label="Karte"
            className="p-0.5 rounded-lg bg-stone-900/70 border border-stone-700/60 shadow-lg active:scale-95 transition-transform"
          >
            <MinimapCanvas size={84} />
            <div className="text-[8px] font-bold tracking-widest text-stone-300 uppercase text-center leading-3 truncate w-[84px]">{zoneMeta.name}</div>
          </button>
        </div>
      </div>

      {/* ── Inventory panel (drops below buttons) ── */}
      {bagOpen && (
        <div
          className="absolute z-50 animate-in fade-in slide-in-from-top-2 duration-150"
          style={{
            top: 'calc(max(0.5rem, env(safe-area-inset-top)) + 3rem)',
            right: 'max(0.5rem, env(safe-area-inset-right))',
          }}
        >
          <div className="bg-stone-900/90 backdrop-blur-sm border border-stone-700/60 rounded-xl px-3 py-2.5 shadow-2xl">
            <div className="text-[9px] font-bold tracking-widest text-stone-500 uppercase mb-2">Rucksack</div>
            <div className="flex gap-2">
              <PotionSlot
                count={potions}
                onUsePotion={() => { onUsePotion?.(); setBagOpen(false); }}
              />
            </div>
            {materials && Object.values(materials).some(v => (v ?? 0) > 0) && (
              <>
                <div className="text-[9px] font-bold tracking-widest text-stone-500 uppercase mt-2.5 mb-1.5">Rohstoffe</div>
                <div className="flex flex-wrap gap-1 max-w-[180px]">
                  {(Object.keys(MATERIALS) as MaterialId[])
                    .filter(id => (materials[id] ?? 0) > 0)
                    .map(id => (
                      <span key={id} className="inline-flex items-center gap-0.5 rounded bg-stone-800/80 border border-stone-700/50 px-1.5 py-0.5 text-[10px]">
                        <span>{MATERIALS[id].icon}</span>
                        <span className="font-mono font-bold text-amber-300">{materials[id]}</span>
                      </span>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Large map (tap the minimap) ── */}
      {mapOpen && (
        <div
          className="absolute inset-0 z-[60] flex items-center justify-center bg-black/55 animate-in fade-in duration-150"
          onClick={toggleMap}
        >
          <div className="bg-stone-900/95 border border-stone-600/70 rounded-xl p-2.5 shadow-2xl max-h-[96dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-bold tracking-widest text-amber-200 uppercase">{zoneMeta.name}</span>
              <button onClick={toggleMap} aria-label="Karte schließen" className="p-0.5 rounded text-stone-400 hover:text-stone-200">
                <CloseIcon className="w-4 h-4 shrink-0" />
              </button>
            </div>
            {/* landscape phones: map left, legend + fast travel right */}
            <div className="flex flex-col landscape:flex-row landscape:items-start gap-x-3">
            <MinimapCanvas size={Math.round(Math.min(window.innerHeight * 0.62, 320))} big />
            <div className="landscape:w-[200px]">
            <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 mt-1.5 landscape:mt-0 text-[9px] text-stone-300 max-w-[320px]">
              <span><span className="inline-block w-2 h-2 rounded-full bg-[#fefce8] mr-1 align-middle" />Kael</span>
              <span><span className="inline-block w-2 h-2 rounded-full border-2 border-amber-400 mr-1 align-middle" />Ziel</span>
              <span><span className="inline-block w-1.5 h-2.5 bg-[#fde68a] mr-1 align-middle" />Ausgang</span>
              <span><span className="inline-block w-2 h-2 rounded-full bg-[#60a5fa] mr-1 align-middle" />Leute</span>
              <span><span className="inline-block w-2 h-2 rounded-full bg-[#fb923c] mr-1 align-middle" />Schmied & Handel</span>
              <span><span className="inline-flex w-3 h-3 rounded-full bg-[#f59e0b] text-[#3b1d04] text-[8px] font-bold items-center justify-center mr-1 align-middle">!</span>Aufgabe</span>
              <span><span className="inline-flex w-3 h-3 rounded-full bg-[#16a34a] text-white text-[8px] font-bold items-center justify-center mr-1 align-middle">✓</span>Abgeben</span>
              <span><span className="inline-block w-2 h-1.5 bg-[#f59e0b] mr-1 align-middle" />Truhe</span>
              <span><span className="inline-block w-2 h-2 rounded-full bg-[#ef4444] mr-1 align-middle" />Gegner</span>
              <span><span className="inline-block w-2 h-2 rotate-45 bg-[#67e8f9] mr-1 align-middle" />Wegkristall</span>
            </div>
            <FastTravel
              here={zone}
              awake={waystones}
              onTravel={z => { toggleMap(); onTravel?.(z); }}
            />
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Boss HP bar ── */}
      {bossHp && bossHp.hp > 0 && (
        <BossHpBar hp={bossHp.hp} maxHp={bossHp.maxHp} phase={bossHp.phase} />
      )}

      {/* ── Combo ── */}
      {combo !== undefined && combo >= 3 && (
        <div
          key={combo}
          className="absolute pointer-events-none select-none animate-in zoom-in fade-in duration-200"
          style={{ top: 'calc(max(0.5rem, env(safe-area-inset-top)) + 106px)', right: 'max(0.5rem, env(safe-area-inset-right))' }}
        >
          <div className={cn(
            'rounded-lg px-2 py-1 shadow-xl border text-right',
            combo >= 10 ? 'bg-red-900/85 border-red-400/60' : combo >= 5 ? 'bg-orange-900/85 border-orange-400/60' : 'bg-amber-900/80 border-amber-500/60'
          )}>
            <div className={cn('font-extrabold font-mono leading-none tabular-nums', combo >= 10 ? 'text-red-300 text-lg' : combo >= 5 ? 'text-orange-300 text-base' : 'text-amber-300 text-sm')}>
              {combo}×
            </div>
            <div className="text-[9px] tracking-widest uppercase font-bold text-stone-400 mt-0.5">Combo</div>
            {(() => {
              // the small XP bonus of long streaks (COMBO_XP_MULT)
              const tier = COMBO_XP_MULT.find(t => combo >= t.min);
              return tier ? (
                <div className={cn('text-[9px] font-bold tracking-wide mt-0.5', combo >= 10 ? 'text-red-400' : 'text-orange-400')}>
                  +{Math.round((tier.mult - 1) * 100)} % XP
                </div>
              ) : null;
            })()}
          </div>
        </div>
      )}

      {/* ── Keyboard hints (desktop) ── */}
      {showHints && !showTouchControls && (
        <div className="absolute bottom-4 right-4 pointer-events-none select-none">
          <div className="bg-stone-900/75 backdrop-blur-sm border border-stone-700/60 rounded-xl px-3 py-2.5 shadow-xl space-y-1.5">
            <div className="text-[10px] font-bold tracking-widest text-stone-400 uppercase mb-1.5">Steuerung</div>
            <ControlBadge keys={['W', 'A', 'S', 'D']} label="Bewegen" />
            <ControlBadge keys={['Z', 'Spc']} label="Rolle / Aktion" />
            <ControlBadge keys={['X']} label="Angriff" />
            <ControlBadge keys={['Y']} label="Fernkampf" />
            <ControlBadge keys={['1', '2', '3']} label="Fähigkeiten" />
            <ControlBadge keys={['E']} label="Trank" />
          </div>
        </div>
      )}

      {/* ── Skill bar (keyboard play; touch has its own buttons) ── */}
      {!showTouchControls && <SkillBar />}
    </>
  );
}

/** The large map's fast travel: every awakened Wegkristall, one tap away. */
function FastTravel({ here, awake, onTravel }: { here: ZoneId; awake: ZoneId[]; onTravel: (z: ZoneId) => void }) {
  const targets = awake.filter(z => z !== here);
  return (
    <div className="mt-2 pt-1.5 border-t border-stone-700/60 max-w-[320px]">
      <div className="text-[9px] font-bold tracking-widest text-cyan-300 uppercase mb-1">◆ Schnellreise</div>
      {here === 'boss_room' ? (
        <p className="text-[10px] text-stone-400 italic">Die Leere lässt dich hier nicht fort.</p>
      ) : targets.length ? (
        <div className="flex flex-wrap gap-1">
          {targets.map(z => (
            <button
              key={z}
              onClick={() => onTravel(z)}
              className="rounded-md border border-cyan-700/60 bg-cyan-950/50 hover:bg-cyan-900/60 px-2 py-1 text-[11px] font-semibold text-cyan-50"
            >
              ✦ {ZONES[z].name}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[10px] text-stone-400 leading-snug">
          Lauf zu einem Wegkristall (◆ auf der Karte), um ihn zu erwecken. Erweckte Kristalle erreichst du von hier aus mit einem Tipp.
        </p>
      )}
    </div>
  );
}

/** Fury: built by hits, spent on skills (thin bar under the level). */
function FuryBar() {
  const state = useCombatState();
  const fury = state?.fury ?? 0;
  const max = state?.furyMax ?? FURY_MAX;
  return (
    <div className="flex items-center gap-1 mt-0.5" title="Wut">
      <span className="text-[8px] font-bold text-orange-400 leading-none w-[18px]">Wut</span>
      <div className="w-[76px] h-1.5 rounded-full bg-stone-700/70 overflow-hidden">
        <div className="h-full rounded-full bg-gradient-to-r from-red-600 to-orange-400 transition-[width] duration-150" style={{ width: `${(fury / max) * 100}%` }} />
      </div>
    </div>
  );
}

/** Bottom-centre skill bar with key, cost and cooldown sweep (keyboard). */
function SkillBar() {
  const state = useCombatState();
  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-2 pointer-events-none select-none z-40">
      {COMBAT_SKILLS.map((sk, i) => {
        const st = state?.skills[i];
        const cd = st && st.cdLeft > 0 ? st.cdLeft / st.cdTotal : 0;
        const ready = !!st && st.cdLeft <= 0 && st.affordable;
        return (
          <div key={sk.id} className={cn('relative w-11 h-11 rounded-lg border-2 bg-stone-900/80 flex items-center justify-center overflow-hidden', ready ? 'border-amber-400/80' : 'border-stone-600/70')}>
            <div className={cn(!ready && 'opacity-45')}><SkillIcon id={sk.id} size={22} /></div>
            {cd > 0 && <div className="absolute inset-0 bg-black/55" style={{ clipPath: `inset(${(1 - cd) * 100}% 0 0 0)` }} />}
            <span className="absolute top-0 left-1 text-[9px] font-mono font-bold text-stone-200">{sk.key}</span>
            <span className="absolute bottom-0 right-1 text-[8px] font-mono text-orange-300">{sk.cost}</span>
          </div>
        );
      })}
    </div>
  );
}
