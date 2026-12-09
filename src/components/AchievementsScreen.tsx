import { useEffect, useState } from 'react';
import { useBackdropClose } from './useBackdropClose';
import { cn } from '../lib/utils';
import {
  ACHIEVEMENTS, BESTIARY, formatPlayTime, type GameStats, type AchievementContext,
} from '../game/Achievements';
import { DIFFICULTIES, type DifficultyId } from '../game/Difficulty';

export interface AchievementsData {
  stats: GameStats;
  unlocked: string[];
  ctx: AchievementContext;
  difficulty: DifficultyId;
}

interface Props {
  isOpen: boolean;
  data: AchievementsData | null;
  onClose: () => void;
}

type Tab = 'achievements' | 'bestiary' | 'stats';

/** Run statistics as label/value rows (also used by the victory screen). */
export function statRows(s: GameStats, difficulty?: DifficultyId): Array<[string, string]> {
  return [
    ...(difficulty ? [['Schwierigkeit', DIFFICULTIES[difficulty].label] as [string, string]] : []),
    ['Spielzeit', formatPlayTime(s.playMs)],
    ['Gegner besiegt', String(s.kills)],
    ['Elite-Gegner', String(s.elites)],
    ['Perfekt ausgewichen', String(s.perfectDodges)],
    ['Truhen geöffnet', String(s.chests)],
    ['Aufträge abgegeben', String(s.questsDone)],
    ['Gold verdient', String(s.goldEarned)],
    ['Geschmiedet', String(s.forged)],
    ['Niederlagen', String(s.deaths)],
  ];
}

/** Erfolge · Bestiarium · Statistik (from the pause menu). */
export function AchievementsScreen({ isOpen, data, onClose }: Props) {
  const backdrop = useBackdropClose(onClose);
  const [tab, setTab] = useState<Tab>('achievements');
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  if (!isOpen) return null;

  const unlocked = new Set(data?.unlocked ?? []);
  const done = ACHIEVEMENTS.filter(a => unlocked.has(a.id)).length;
  const tabs: Array<[Tab, string]> = [['achievements', `Erfolge ${done}/${ACHIEVEMENTS.length}`], ['bestiary', 'Bestiarium'], ['stats', 'Statistik']];

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3" {...backdrop}>
      <div
        className="bg-stone-900 border border-amber-700/50 rounded-2xl shadow-2xl p-3 w-[min(94vw,560px)] max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex gap-1 mb-2 shrink-0">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={cn('flex-1 rounded-lg px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide',
                tab === id ? 'bg-amber-600 text-stone-950' : 'bg-stone-800 text-stone-300')}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto min-h-0 flex-1 pr-1">
          {!data && <p className="text-stone-400 text-sm p-2">Lade …</p>}
          {data && tab === 'achievements' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {ACHIEVEMENTS.map(a => {
                const [cur, goal] = a.progress(data.stats, data.ctx);
                const got = unlocked.has(a.id);
                return (
                  <div key={a.id} className={cn('rounded-lg border p-2', got ? 'border-amber-500/70 bg-amber-950/40' : 'border-stone-700/60 bg-stone-950/50')}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={cn('text-[12px] font-bold', got ? 'text-amber-200' : 'text-stone-200')}>{got ? '★ ' : ''}{a.title}</span>
                      <span className="text-[10px] font-mono text-amber-300 shrink-0">+{a.reward} Gold</span>
                    </div>
                    <div className="text-[10px] text-stone-400 leading-snug">{a.desc}</div>
                    {!got && goal > 1 && (
                      <div className="mt-1 h-1.5 rounded bg-stone-800 overflow-hidden">
                        <div className="h-full bg-amber-500" style={{ width: `${(cur / goal) * 100}%` }} />
                      </div>
                    )}
                    {!got && goal > 1 && <div className="text-[9px] text-stone-500 font-mono mt-0.5">{cur}/{goal}</div>}
                  </div>
                );
              })}
            </div>
          )}
          {data && tab === 'bestiary' && (
            <div className="flex flex-col gap-1.5">
              {BESTIARY.map(b => {
                const n = data.stats.byType[b.type] ?? 0;
                return (
                  <div key={b.type} className="rounded-lg border border-stone-700/60 bg-stone-950/50 p-2">
                    <div className="flex items-baseline justify-between">
                      <span className={cn('text-[12px] font-bold', n ? 'text-stone-100' : 'text-stone-500')}>{n ? b.name : '???'}</span>
                      <span className="text-[10px] font-mono text-stone-400">{n} besiegt</span>
                    </div>
                    <div className="text-[10px] text-stone-400 leading-snug">{n ? b.desc : 'Noch nie besiegt.'}</div>
                  </div>
                );
              })}
            </div>
          )}
          {data && tab === 'stats' && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 p-1">
              {statRows(data.stats, data.difficulty).map(([k, v]) => (
                <div key={k} className="flex justify-between text-[12px] border-b border-stone-800 py-1">
                  <span className="text-stone-400">{k}</span>
                  <span className="text-stone-100 font-mono">{v}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={onClose}
          className="mt-2 shrink-0 w-full rounded-xl border border-stone-700/50 bg-stone-800/50 hover:bg-stone-700/50 text-stone-300 text-sm py-2 font-semibold"
        >
          Schließen
        </button>
      </div>
    </div>
  );
}
