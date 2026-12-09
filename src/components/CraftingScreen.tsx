import { useEffect, useState } from 'react';
import { RECIPES, MATERIALS, MaterialId, CraftStation } from '../game/constants';
import {
  ITEM_SLOTS, SLOT_LABEL, RARITY_COLOR, FORGE_MAX_TIER, forgeCost, displayName, formatStat,
  type Item, type ItemSlot, type ForgeAction, type StatId,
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

/** One worn item at Torvin's anvil: its stats and the two forge actions. */
function ForgeRow({ item, materials, gold, onForge }: {
  item: Item; materials: Partial<Record<MaterialId, number>>; gold: number;
  onForge: (slot: ItemSlot, action: ForgeAction) => void;
}) {
  const actions: Array<{ id: ForgeAction; label: string; hint: string }> = [
    { id: 'upgrade', label: 'Veredeln', hint: item.tier >= FORGE_MAX_TIER ? 'Höchste Stufe' : 'Stufe +1, alle Werte stärker' },
    { id: 'reroll', label: 'Neu würfeln', hint: 'Zusatzwerte neu' },
  ];
  return (
    <div className="rounded-xl border border-stone-700/60 bg-stone-950/60 p-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-bold truncate" style={{ color: RARITY_COLOR[item.rarity] }}>{displayName(item)}</span>
        <span className="text-[10px] text-stone-500 shrink-0">{SLOT_LABEL[item.slot]} · Stufe {item.tier}</span>
      </div>
      <div className="text-[10px] text-stone-400 leading-snug mb-1.5">
        {(Object.entries(item.stats) as Array<[StatId, number]>).map(([k, v]) => formatStat(k, v)).join(' · ')}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {actions.map(a => {
          const cost = forgeCost(item, a.id);
          const mats = cost ? (Object.entries(cost.mats) as Array<[MaterialId, number]>) : [];
          const can = !!cost && gold >= cost.gold && mats.every(([m, n]) => (materials[m] ?? 0) >= n);
          return (
            <button
              key={a.id}
              disabled={!can}
              onClick={() => can && onForge(item.slot, a.id)}
              className={[
                'rounded-lg border px-2 py-1.5 text-left transition-colors',
                can ? 'border-amber-600/60 bg-amber-950/50 hover:bg-amber-900/60' : 'border-stone-700/40 bg-stone-800/30 opacity-55 cursor-not-allowed',
              ].join(' ')}
            >
              <div className="text-[11px] font-bold text-stone-100">{a.label}</div>
              <div className="text-[9px] text-stone-400 leading-tight">{cost ? a.hint : a.id === 'upgrade' ? 'Höchste Stufe' : 'Keine Zusatzwerte'}</div>
              {cost && (
                <div className="mt-0.5 flex flex-wrap gap-x-1.5 text-[10px] font-mono">
                  <span className={gold >= cost.gold ? 'text-amber-300' : 'text-red-400'}>🪙{cost.gold}</span>
                  {mats.map(([m, n]) => (
                    <span key={m} className={(materials[m] ?? 0) >= n ? 'text-emerald-400' : 'text-red-400'}>
                      {MATERIALS[m].icon}{materials[m] ?? 0}/{n}
                    </span>
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CraftingScreen({ isOpen, npcName, station, materials, onCraft, onClose, equipped, gold, onForge }: CraftingScreenProps) {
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
      onClick={onClose}
    >
      <div
        className="bg-stone-900 border border-amber-700/60 rounded-2xl shadow-2xl p-4 w-96 max-w-[94vw] max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-amber-300 font-bold text-lg">{npcName}</h2>
          <span className="text-[10px] uppercase tracking-widest text-stone-500 font-bold">
            {forge ? 'Schmiede' : 'Alchemie'}
          </span>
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

        <p className="text-stone-400 text-xs mb-2">
          {showGear
            ? <>Torvin veredelt, was du trägst — gegen Gold und Rohstoffe. <span className="text-amber-300 font-mono">🪙{gold}</span></>
            : forge
              ? 'Bring mir Rohstoffe, und ich verstärke deine Ausrüstung.'
              : 'Aus Kräutern und Essenzen entstehen mächtige Tränke.'}
        </p>

        {/* Materials inventory */}
        <div className="flex flex-wrap gap-1.5 mb-3">
          {(Object.keys(MATERIALS) as MaterialId[]).map(id => (
            <span
              key={id}
              className="inline-flex items-center gap-1 rounded-lg bg-stone-800/70 border border-stone-700/50 px-2 py-0.5 text-xs"
            >
              <span>{MATERIALS[id].icon}</span>
              <span className="text-stone-300">{MATERIALS[id].label}</span>
              <span className="font-mono font-bold text-amber-300">{owned(id)}</span>
            </span>
          ))}
        </div>

        {showGear ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-[10px] text-stone-500 leading-snug">
              <b className="text-stone-300">Veredeln</b>: Stufe +1, alle Werte steigen. <b className="text-stone-300">Neu würfeln</b>: neue Zusatzwerte.
            </p>
            {ITEM_SLOTS.filter(s => equipped[s]).map(s => (
              <ForgeRow key={s} item={equipped[s]!} materials={materials} gold={gold} onForge={onForge} />
            ))}
            {!ITEM_SLOTS.some(s => equipped[s]) && (
              <p className="text-[11px] text-stone-500 italic">Du trägst noch nichts, das ich schmieden könnte. Leg erst Ausrüstung an (Schild-Symbol oben).</p>
            )}
          </div>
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
          className="mt-3 w-full rounded-xl border border-stone-700/50 bg-stone-800/50 hover:bg-stone-700/50 text-stone-300 text-sm py-2 font-semibold transition-colors"
        >
          Schließen
        </button>
      </div>
    </div>
  );
}
