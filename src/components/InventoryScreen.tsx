import { useEffect, useMemo, useState } from 'react';
import { useBackdropClose } from './useBackdropClose';
import { X as CloseIcon } from 'lucide-react';
import { cn } from '../lib/utils';
import {
  ITEM_SLOTS, SLOT_LABEL, RARITY_LABEL, RARITY_COLOR, STAT_INFO, ASPECTS, BAG_SIZE,
  formatStat, salvageYield, displayName, type Item, type ItemSlot, type StatId, type AspectId,
} from '../game/Loot';
import { MATERIALS } from '../game/constants';

/** What the game sends whenever the inventory changes. */
export interface InventoryData {
  equipped: Partial<Record<ItemSlot, Item>>;
  bag: Item[];
  /** summed gear stats (capped) */
  summary: Record<StatId, number>;
  aspects: AspectId[];
}

interface Props {
  isOpen: boolean;
  data: InventoryData | null;
  onEquip: (id: string) => void;
  onUnequip: (slot: ItemSlot) => void;
  onSalvage: (id: string) => void;
  onClose: () => void;
}

type Sel = { from: 'bag'; id: string } | { from: 'equipped'; slot: ItemSlot } | null;

function ItemTile({ item, slot, selected, onClick, size = 50 }: { item?: Item; slot?: ItemSlot; selected?: boolean; onClick?: () => void; size?: number }) {
  const s = item?.slot ?? slot;
  const color = item ? RARITY_COLOR[item.rarity] : '#44403c';
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('relative rounded-lg border-2 flex items-center justify-center shrink-0 transition-transform active:scale-95',
        selected && 'ring-2 ring-white/80')}
      style={{
        width: size, height: size, borderColor: color,
        background: item ? `radial-gradient(circle at 50% 40%, ${color}33, #1c1917 75%)` : 'rgba(28,25,23,0.7)',
        boxShadow: item?.rarity === 'legendary' ? '0 0 10px rgba(251,146,60,0.65)' : undefined,
      }}
      aria-label={item ? item.name : s ? SLOT_LABEL[s] : 'leer'}
    >
      {s && <img src={`assets/item-${s}.webp`} alt="" className={cn('w-[82%] h-[82%] object-contain', !item && 'opacity-20 grayscale')} draggable={false} />}
    </button>
  );
}

function StatLines({ item, compare }: { item: Item; compare?: Item }) {
  const keys = new Set<StatId>([...Object.keys(item.stats), ...(compare ? Object.keys(compare.stats) : [])] as StatId[]);
  return (
    <div className="space-y-0.5">
      {[...keys].map(k => {
        const v = item.stats[k] ?? 0;
        const diff = compare ? v - (compare.stats[k] ?? 0) : 0;
        return (
          <div key={k} className="flex items-center gap-2 text-[11px]">
            <span className={cn('flex-1', v ? 'text-stone-200' : 'text-stone-500')}>{v ? formatStat(k, v) : `— ${STAT_INFO[k].label}`}</span>
            {compare && diff !== 0 && (
              <span className={cn('font-mono font-bold', diff > 0 ? 'text-green-400' : 'text-red-400')}>
                {diff > 0 ? '▲' : '▼'}{Math.abs(diff)}{STAT_INFO[k].unit === '%' ? '%' : ''}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Equipment screen: six slots, the bag, item details with compare + salvage. */
export function InventoryScreen({ isOpen, data, onEquip, onUnequip, onSalvage, onClose }: Props) {
  const backdrop = useBackdropClose(onClose);
  const [sel, setSel] = useState<Sel>(null);

  useEffect(() => {
    if (!isOpen) { setSel(null); return; }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'i' || e.key === 'I') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const selected: Item | undefined = useMemo(() => {
    if (!data || !sel) return undefined;
    return sel.from === 'bag' ? data.bag.find(i => i.id === sel.id) : data.equipped[sel.slot];
  }, [data, sel]);

  if (!isOpen || !data) return null;
  const equippedSame = selected && sel?.from === 'bag' ? data.equipped[selected.slot] : undefined;
  const yieldText = selected
    ? Object.entries(salvageYield(selected)).map(([m, n]) => `${n} ${MATERIALS[m as keyof typeof MATERIALS].label}`).join(', ')
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2" {...backdrop}>
      <div
        className="bg-stone-900 border border-amber-700/60 rounded-2xl shadow-2xl p-3 w-[760px] max-w-[97vw] max-h-[94dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-amber-300 font-bold text-base tracking-wide">Ausrüstung</h2>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-full bg-stone-800 flex items-center justify-center text-stone-300" aria-label="Schließen">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-3">
          {/* Equipped */}
          <div className="shrink-0">
            <div className="text-[9px] font-bold tracking-widest text-stone-500 uppercase mb-1">Angelegt</div>
            <div className="grid grid-cols-2 gap-1.5">
              {ITEM_SLOTS.map(slot => (
                <div key={slot} className="flex flex-col items-center">
                  <ItemTile item={data.equipped[slot]} slot={slot}
                    selected={sel?.from === 'equipped' && sel.slot === slot}
                    onClick={() => data.equipped[slot] && setSel({ from: 'equipped', slot })} />
                  <span className="text-[8px] text-stone-500 mt-0.5">{SLOT_LABEL[slot]}</span>
                </div>
              ))}
            </div>
            {/* summary */}
            <div className="mt-2 w-[108px] text-[9px] leading-tight space-y-0.5">
              {(Object.keys(data.summary) as StatId[]).filter(k => data.summary[k]).map(k => (
                <div key={k} className="text-stone-300">{formatStat(k, data.summary[k])}</div>
              ))}
              {data.aspects.map(a => <div key={a} className="text-orange-300">✦ {ASPECTS[a].name}</div>)}
              {!Object.values(data.summary).some(Boolean) && <div className="text-stone-500">Noch nichts angelegt.</div>}
            </div>
          </div>

          {/* Bag */}
          <div className="shrink-0">
            <div className="text-[9px] font-bold tracking-widest text-stone-500 uppercase mb-1">Tasche {data.bag.length}/{BAG_SIZE}</div>
            <div className="grid grid-cols-5 gap-1.5">
              {Array.from({ length: BAG_SIZE }).map((_, i) => {
                const it = data.bag[i];
                return it
                  ? <ItemTile key={it.id} item={it} size={46} selected={sel?.from === 'bag' && sel.id === it.id} onClick={() => setSel({ from: 'bag', id: it.id })} />
                  : <div key={`e${i}`} className="w-[46px] h-[46px] rounded-lg border border-stone-800 bg-stone-950/40" />;
              })}
            </div>
          </div>

          {/* Details */}
          <div className="flex-1 min-w-[200px]">
            {selected ? (
              <div className="rounded-xl border border-stone-700 bg-stone-950/60 p-2.5">
                <div className="font-bold text-sm" style={{ color: RARITY_COLOR[selected.rarity] }}>{displayName(selected)}</div>
                <div className="text-[10px] text-stone-400 mb-1.5">{RARITY_LABEL[selected.rarity]} · {SLOT_LABEL[selected.slot]} · Stufe {selected.tier}</div>
                <StatLines item={selected} compare={equippedSame} />
                {selected.aspect && (
                  <div className="mt-1.5 text-[11px] text-orange-300 leading-snug">✦ {ASPECTS[selected.aspect].desc}</div>
                )}
                {sel?.from === 'bag' && (
                  <div className="text-[9px] text-stone-500 mt-1.5">
                    {equippedSame ? `Vergleich mit: ${displayName(equippedSame)}` : 'Platz ist frei — sofort anlegen!'}
                  </div>
                )}
                <div className="flex gap-2 mt-2.5">
                  {sel?.from === 'bag' ? (
                    <button type="button" className="flex-1 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-emerald-50 text-xs font-bold"
                      onClick={() => { onEquip(selected.id); setSel(null); }}>Anlegen</button>
                  ) : (
                    <button type="button" className="flex-1 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-stone-100 text-xs font-bold disabled:opacity-40"
                      disabled={data.bag.length >= BAG_SIZE}
                      onClick={() => { onUnequip(selected.slot); setSel(null); }}>Ablegen</button>
                  )}
                  <button type="button" className="flex-1 py-1.5 rounded-lg bg-red-900/80 hover:bg-red-800 text-red-100 text-xs font-bold"
                    onClick={() => { onSalvage(selected.id); setSel(null); }}>Zerlegen</button>
                </div>
                <div className="text-[9px] text-stone-500 mt-1">Zerlegen ergibt: {yieldText}</div>
                {sel?.from === 'equipped' && (
                  <div className="text-[9px] text-amber-300/90 mt-1">⚒ Schmied Torvin (Dorf) kann das Getragene veredeln oder neu würfeln.</div>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-stone-500 leading-relaxed p-1">
                Tippe einen Gegenstand an, um ihn anzusehen, mit deiner Ausrüstung zu vergleichen, anzulegen oder zu zerlegen.
                <div className="mt-1.5 text-amber-300/90">⚒ Getragene Ausrüstung veredelt Schmied Torvin im Dorf (orangener Punkt auf der Karte).</div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5">
                  {(['common', 'magic', 'rare', 'legendary'] as const).map(r => (
                    <span key={r} style={{ color: RARITY_COLOR[r] }}>■ {RARITY_LABEL[r]}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
