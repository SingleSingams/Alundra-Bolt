import { useEffect, useState } from 'react';
import { useBackdropClose } from './useBackdropClose';
import { RECIPES, MATERIALS, MaterialId, CraftStation } from '../game/constants';
import {
  ITEM_SLOTS, SLOT_LABEL, RARITY_COLOR, FORGE_MAX_TIER, STAT_INFO, forgeCost, displayName, formatStat,
  upgradeItem, statChanges, implicitStats,
  type Item, type ItemSlot, type ForgeAction, type ForgeCost, type StatId, type StatChange,
} from '../game/Loot';

interface CraftingScreenProps {
  isOpen: boolean;
  npcName: string;
  station: CraftStation | null;
  materials: Partial<Record<MaterialId, number>>;
  onCraft: (recipeId: string) => void;
  onClose: () => void;
  /** worn gear (the forge refines / re-rolls it) */
  equipped: Partial<Record<ItemSlot, Item>>;
  gold: number;
  onForge: (slot: ItemSlot, action: ForgeAction) => void;
}

const statLabel = (stat: StatId, v: number) => `${v}${STAT_INFO[stat].unit === '%' ? ' %' : ''}`;

/** "Fehlt: 2 Erz, 40 Gold" — or null when everything is there. */
function missingText(cost: ForgeCost, materials: Partial<Record<MaterialId, number>>, gold: number): string | null {
  const parts: string[] = [];
  if (gold < cost.gold) parts.push(`${cost.gold - gold} Gold`);
  for (const [m, n] of Object.entries(cost.mats) as Array<[MaterialId, number]>) {
    const have = materials[m] ?? 0;
    if (have < n) parts.push(`${n - have} ${MATERIALS[m].label}`);
  }
  return parts.length ? `Fehlt: ${parts.join(', ')}` : null;
}

function CostLine({ cost, materials, gold }: { cost: ForgeCost; materials: Partial<Record<MaterialId, number>>; gold: number }) {
  return (
    <div className="flex flex-wrap gap-x-1.5 text-[10px] font-mono">
      <span className={gold >= cost.gold ? 'text-amber-300' : 'text-red-400'}>🪙{cost.gold}</span>
      {(Object.entries(cost.mats) as Array<[MaterialId, number]>).map(([m, n]) => (
        <span key={m} className={(materials[m] ?? 0) >= n ? 'text-emerald-400' : 'text-red-400'}>
          {MATERIALS[m].icon}{materials[m] ?? 0}/{n}
        </span>
      ))}
    </div>
  );
}

/** Torvin's anvil, step by step: pick a worn piece → see exactly what each
 *  action does (refine: before → after; re-roll: what stays, what changes)
 *  → afterwards a banner says what changed. Players used to tap blindly. */
function ForgePanel({ equipped, materials, gold, onForge }: {
  equipped: Partial<Record<ItemSlot, Item>>; materials: Partial<Record<MaterialId, number>>; gold: number;
  onForge: (slot: ItemSlot, action: ForgeAction) => void;
}) {
  const worn = ITEM_SLOTS.filter(s => equipped[s]);
  const [slot, setSlot] = useState<ItemSlot | null>(worn[0] ?? null);
  const [pending, setPending] = useState<{ slot: ItemSlot; action: ForgeAction; before: Item } | null>(null);
  const [result, setResult] = useState<{ action: ForgeAction; item: Item; changes: StatChange[] } | null>(null);
  const sel = slot && equipped[slot] ? slot : worn[0] ?? null;
  const item = sel ? equipped[sel]! : null;

  // the game answers with the new item: show what changed
  useEffect(() => {
    if (!pending) return;
    const now = equipped[pending.slot];
    if (!now || now === pending.before) return;
    setResult({ action: pending.action, item: now, changes: statChanges(pending.before, now) });
    setPending(null);
  }, [equipped, pending]);

  if (!item || !sel) {
    return <p className="text-[11px] text-stone-400 italic">Du trägst noch nichts, das ich schmieden könnte. Leg erst Ausrüstung an (Schild-Symbol oben), dann komm wieder.</p>;
  }

  const forge = (action: ForgeAction) => {
    setResult(null);
    setPending({ slot: sel, action, before: item });
    onForge(sel, action);
  };
  const upCost = forgeCost(item, 'upgrade');
  const reCost = forgeCost(item, 'reroll');
  const upPreview = upCost ? statChanges(item, upgradeItem(item)) : [];
  const kept = implicitStats(item.slot).filter(s => item.stats[s] !== undefined);
  const extras = (Object.keys(item.stats) as StatId[]).filter(s => !kept.includes(s));
  const upMissing = upCost && missingText(upCost, materials, gold);
  const reMissing = reCost && missingText(reCost, materials, gold);

  return (
    <div className="grid landscape:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-2 items-start">
    <div className="flex flex-col gap-2 min-w-0">
      {/* the steps — replaced by what just changed after a forging */}
      {result ? (
        <div className="rounded-xl border border-emerald-500/60 bg-emerald-950/60 px-2 py-1.5 animate-in fade-in duration-200">
            <div className="text-[11px] font-bold text-emerald-300">
              ✓ {result.action === 'upgrade' ? 'Veredelt' : 'Neu gewürfelt'}: {displayName(result.item)}
            </div>
            <div className="text-[10px] text-emerald-50/90 leading-snug">
              {result.changes.length
                ? result.changes.map(c => `${STAT_INFO[c.stat].label} ${statLabel(c.stat, c.from)} → ${statLabel(c.stat, c.to)}`).join(' · ')
                : 'Gleiche Werte gewürfelt – Pech gehabt.'}
            </div>
          </div>
      ) : (
        <p className="text-[10px] text-stone-400 leading-snug">
          <b className="text-stone-200">1.</b> Wähle ein Teil, das du trägst. <b className="text-stone-200">2.</b> Veredeln macht es sicher stärker, Neu würfeln ist Glückssache.
        </p>
      )}
      {/* step 1: the worn pieces */}
      <div className="flex flex-wrap gap-1">
        {worn.map(s => {
          const it = equipped[s]!;
          return (
            <button
              key={s}
              onClick={() => { setSlot(s); setResult(null); }}
              className={[
                'rounded-lg border px-2 py-1 text-left leading-tight',
                s === sel ? 'border-amber-400 bg-amber-900/40' : 'border-stone-700/60 bg-stone-950/60 hover:border-stone-500',
              ].join(' ')}
            >
              <div className="text-[9px] uppercase tracking-wider text-stone-500">{SLOT_LABEL[s]}</div>
              <div className="text-[11px] font-bold max-w-[130px] truncate" style={{ color: RARITY_COLOR[it.rarity] }}>{displayName(it)}</div>
            </button>
          );
        })}
      </div>

      {/* the chosen piece */}
      <div className="rounded-xl border border-stone-700/60 bg-stone-950/60 px-2 py-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12px] font-bold truncate" style={{ color: RARITY_COLOR[item.rarity] }}>{displayName(item)}</span>
          <span className="text-[10px] text-stone-500 shrink-0">{SLOT_LABEL[item.slot]} · Stufe {item.tier}/{FORGE_MAX_TIER}</span>
        </div>
        <div className="text-[10px] text-stone-300 leading-snug">
          {(Object.entries(item.stats) as Array<[StatId, number]>).map(([k, v]) => formatStat(k, v)).join(' · ')}
        </div>
      </div>


    </div>
      {/* step 2: the two actions, explained */}
      <div className="grid grid-cols-2 gap-1.5">
        <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-2 flex flex-col gap-1">
          <div className="text-[12px] font-bold text-amber-200">⬆ Veredeln</div>
          {upCost ? (
            <>
              <div className="text-[10px] text-stone-300 leading-snug">Sicher stärker: Stufe {item.tier} → {item.tier + 1}</div>
              <div className="text-[10px] leading-snug">
                {upPreview.map(c => (
                  <div key={c.stat} className="text-stone-300">
                    {STAT_INFO[c.stat].label}: {statLabel(c.stat, c.from)} <span className="text-emerald-400">→ {statLabel(c.stat, c.to)}</span>
                  </div>
                ))}
              </div>
              <CostLine cost={upCost} materials={materials} gold={gold} />
              {upMissing && <div className="text-[9px] text-red-300">{upMissing}</div>}
              <button
                disabled={!!upMissing || !!pending}
                onClick={() => forge('upgrade')}
                className="mt-auto rounded-lg py-1.5 text-[11px] font-bold bg-amber-700 hover:bg-amber-600 text-amber-50 disabled:bg-stone-800 disabled:text-stone-500"
              >
                Veredeln
              </button>
            </>
          ) : (
            <div className="text-[10px] text-stone-400">Höchste Stufe erreicht – besser geht es nicht.</div>
          )}
        </div>
        <div className="rounded-xl border border-sky-800/50 bg-sky-950/30 p-2 flex flex-col gap-1">
          <div className="text-[12px] font-bold text-sky-200">🎲 Neu würfeln</div>
          {reCost ? (
            <>
              <div className="text-[10px] text-stone-300 leading-snug">Glückssache: die Zusatzwerte werden neu ausgewürfelt – kann besser oder schlechter werden.</div>
              <div className="text-[10px] leading-snug">
                {kept.length > 0 && <div className="text-stone-300">Bleibt: {kept.map(s => formatStat(s, item.stats[s]!)).join(', ')}</div>}
                {extras.length > 0 && <div className="text-sky-300">Neu: {extras.map(s => STAT_INFO[s].label).join(', ')}</div>}
              </div>
              <CostLine cost={reCost} materials={materials} gold={gold} />
              {reMissing && <div className="text-[9px] text-red-300">{reMissing}</div>}
              <button
                disabled={!!reMissing || !!pending}
                onClick={() => forge('reroll')}
                className="mt-auto rounded-lg py-1.5 text-[11px] font-bold bg-sky-800 hover:bg-sky-700 text-sky-50 disabled:bg-stone-800 disabled:text-stone-500"
              >
                Neu würfeln
              </button>
            </>
          ) : (
            <div className="text-[10px] text-stone-400">Gewöhnliche Teile haben keine Zusatzwerte zum Würfeln.</div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CraftingScreen({ isOpen, npcName, station, materials, onCraft, onClose, equipped, gold, onForge }: CraftingScreenProps) {
  const backdrop = useBackdropClose(onClose);
  /** Torvin's screen opens on the forge: players never scrolled down to it */
  const [tab, setTab] = useState<'gear' | 'recipes'>('gear');
  useEffect(() => { if (isOpen) setTab('gear'); }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !station) return null;

  const recipes = RECIPES.filter(r => r.station === station);
  const owned = (id: MaterialId) => materials[id] ?? 0;
  const forge = station === 'forge';
  const showGear = forge && tab === 'gear';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3"
      {...backdrop}
    >
      <div
        className={[
          'bg-stone-900 border border-amber-700/60 rounded-2xl shadow-2xl p-3 max-w-[96vw] max-h-[94dvh] overflow-y-auto',
          forge ? 'w-96 landscape:w-[760px]' : 'w-96',
        ].join(' ')}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <h2 className="text-amber-300 font-bold text-lg leading-tight">{npcName}</h2>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-widest text-stone-500 font-bold">
              {forge ? 'Schmiede' : 'Alchemie'}
            </span>
            <button onClick={onClose} aria-label="Schließen" className="w-7 h-7 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-sm font-bold">✕</button>
          </div>
        </div>
        {forge && (
          <div className="grid grid-cols-2 gap-1 mb-2 p-0.5 rounded-xl bg-stone-950/70 border border-stone-700/50">
            {([['gear', '⚒ Ausrüstung schmieden'], ['recipes', 'Werkstatt']] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={[
                  'rounded-lg py-1.5 text-[12px] font-bold transition-colors',
                  tab === id ? 'bg-amber-700/70 text-amber-50' : 'text-stone-400 hover:text-stone-200',
                ].join(' ')}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <p className="text-stone-400 text-xs mb-1">
          {showGear
            ? 'Torvin verbessert, was du trägst — gegen Gold und Rohstoffe.'
            : forge
              ? 'Bring mir Rohstoffe, und ich verstärke deine Ausrüstung.'
              : 'Aus Kräutern und Essenzen entstehen mächtige Tränke.'}
        </p>

        {/* what you carry: gold + materials in one line */}
        <div className="flex flex-wrap items-center gap-1 mb-2 text-[10px]">
          <span className="text-stone-500 mr-0.5">Du hast:</span>
          <span className="rounded-md bg-stone-800/70 border border-stone-700/50 px-1.5 py-0.5 font-mono font-bold text-amber-300">🪙{gold}</span>
          {(Object.keys(MATERIALS) as MaterialId[]).map(id => (
            <span key={id} title={MATERIALS[id].label}
              className="inline-flex items-center gap-0.5 rounded-md bg-stone-800/70 border border-stone-700/50 px-1.5 py-0.5">
              <span>{MATERIALS[id].icon}</span>
              <span className="text-stone-400">{MATERIALS[id].label}</span>
              <span className="font-mono font-bold text-amber-300">{owned(id)}</span>
            </span>
          ))}
        </div>

        {showGear ? (
          <ForgePanel equipped={equipped} materials={materials} gold={gold} onForge={onForge} />
        ) : (
          <div className="flex flex-col gap-2">
            {recipes.map(recipe => {
              const costs = Object.entries(recipe.cost) as Array<[MaterialId, number]>;
              const canCraft = costs.every(([mat, n]) => owned(mat) >= n);
              return (
                <button
                  key={recipe.id}
                  onClick={() => canCraft && onCraft(recipe.id)}
                  disabled={!canCraft}
                  className={[
                    'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
                    canCraft
                      ? 'border-amber-700/50 bg-amber-950/40 hover:bg-amber-900/50 cursor-pointer'
                      : 'border-stone-700/40 bg-stone-800/30 cursor-not-allowed opacity-55',
                  ].join(' ')}
                >
                  <span className="text-xl w-7 text-center">{recipe.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="text-stone-100 font-semibold text-sm">{recipe.label}</div>
                    <div className="text-stone-400 text-xs">{recipe.desc}</div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5">
                    {costs.map(([mat, n]) => (
                      <span
                        key={mat}
                        className={[
                          'text-[11px] font-mono',
                          owned(mat) >= n ? 'text-emerald-400' : 'text-red-400',
                        ].join(' ')}
                      >
                        {MATERIALS[mat].icon} {owned(mat)}/{n}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <button
          onClick={onClose}
          className="mt-3 w-full landscape:hidden rounded-xl border border-stone-700/50 bg-stone-800/50 hover:bg-stone-700/50 text-stone-300 text-sm py-2 font-semibold transition-colors"
        >
          Schließen
        </button>
      </div>
    </div>
  );
}
