import { useEffect } from 'react';
import { useBackdropClose } from './useBackdropClose';
import type { ZoneId } from '../game/constants';

export interface TravelOption { zone: ZoneId; name: string }

interface Props {
  options: TravelOption[] | null;
  onTravel: (zone: ZoneId) => void;
  onClose: () => void;
}

/** The waystone's menu: travel to another awakened Wegkristall. */
export function TravelScreen({ options, onTravel, onClose }: Props) {
  const backdrop = useBackdropClose(onClose);
  useEffect(() => {
    if (!options) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, onClose]);

  if (!options) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" {...backdrop}>
      <div
        className="bg-stone-900 border border-cyan-700/60 rounded-2xl shadow-2xl p-4 w-80 max-w-[94vw] max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-cyan-200 font-bold text-base">Wegkristall</h2>
        <p className="text-stone-400 text-xs mb-3">Der Kristall summt. Wohin soll er dich tragen?</p>
        <div className="flex flex-col gap-1.5">
          {options.map(o => (
            <button
              key={o.zone}
              onClick={() => onTravel(o.zone)}
              className="rounded-xl border border-cyan-700/50 bg-cyan-950/40 hover:bg-cyan-900/50 px-3 py-2.5 text-left text-sm font-semibold text-stone-100"
            >
              ✦ {o.name}
            </button>
          ))}
        </div>
        <button
          onClick={onClose}
          className="mt-3 w-full rounded-xl border border-stone-700/50 bg-stone-800/50 hover:bg-stone-700/50 text-stone-300 text-sm py-2 font-semibold"
        >
          Hierbleiben
        </button>
      </div>
    </div>
  );
}
