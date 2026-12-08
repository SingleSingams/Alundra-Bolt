import { useEffect } from 'react';
import { SaveSystem } from '../game/SaveSystem';
import { emptyStats, type GameStats } from '../game/Achievements';
import type { DifficultyId } from '../game/Difficulty';
import { statRows } from './AchievementsScreen';
import { EPILOGUE, EPILOGUE_TITLE, EPILOGUE_NG_PLUS_HINT, EPILOGUE_SHARD_BONUS, EPILOGUE_VOICE, SIDE_QUESTS } from '../game/StoryScript';
import { VoicePlayer } from './voicePlayer';
import { TOTAL_SONG_SHARDS } from '../game/constants';
import { MusicPlayer } from '../game/MusicPlayer';

interface Props {
  isOpen: boolean;
  level: number;
  xp: number;
  ngPlus: number;
  /** the run's numbers (sent with the victory event) */
  stats?: GameStats;
  difficulty?: DifficultyId;
}

export function VictoryScreen({ isOpen, level, xp, ngPlus, stats, difficulty }: Props) {
  // The narrator reads the epilogue, paragraph by paragraph.
  useEffect(() => {
    if (!isOpen) return;
    MusicPlayer.play('finale');
    let i = 0;
    let stopped = false;
    let timer = 0;
    const next = () => {
      if (stopped || i >= EPILOGUE_VOICE.length) return;
      VoicePlayer.play(EPILOGUE_VOICE[i++], () => { timer = window.setTimeout(next, 700); });
    };
    timer = window.setTimeout(next, 900);
    return () => { stopped = true; window.clearTimeout(timer); VoicePlayer.stop(); };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleNgPlus = () => {
    const save = SaveSystem.load();
    // NG+ keeps everything the player EARNED (level, skills, stats, materials,
    // gold) — only the world and story reset. Stronger enemies need them.
    SaveSystem.save({
      hp: save?.maxHp ?? 6,
      maxHp: save?.maxHp ?? 6,
      zone: 'grasslands',
      xp: save?.xp ?? xp,
      level: save?.level ?? level,
      savedAt: Date.now(),
      killedEnemies: [],
      ngPlus: ngPlus + 1,
      difficulty: save?.difficulty ?? 'normal',
      // achievements and the bestiary belong to the player, not the world
      stats: save?.stats ?? emptyStats(),
      achievements: save?.achievements ?? [],
      chosenSkills: save?.chosenSkills ?? [],
      // gear is a stat too: NG+ keeps what Kael wears and carries
      equipment: save?.equipment ?? {},
      bag: save?.bag ?? [],
      openedSecrets: [],
      questKills: 0,
      questShieldFound: false,
      questBossKilled: false,
      materials: save?.materials ?? {},
      // quest hearts are stats, too: Brida's blessing stays earned
      sideQuests: Object.fromEntries(SIDE_QUESTS
        .filter(q => q.rewardItem === 'hp_up' && save?.sideQuests?.[q.id] === -2)
        .map(q => [q.id, -2])),
      questsV2: true,
      seenStoryBeats: [],
      attackBonus: save?.attackBonus ?? 0,
      projectileDamage: save?.projectileDamage ?? 1,
      shieldCharges: save?.shieldCharges ?? 0,
      potions: save?.potions ?? 0,
      posX: null,
      posY: null,
      bossDefeated: false,
      gold: save?.gold ?? 0,
      collectedShards: [],
    });
    window.location.reload();
  };

  const handleMainMenu = () => {
    window.location.reload();
  };

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center z-50 bg-black/90 px-6 overflow-y-auto py-8">
      <div className="w-full max-w-sm space-y-6 text-center">

        {/* Title */}
        <div className="space-y-2">
          <p className="text-[10px] font-mono tracking-[0.3em] text-amber-600 uppercase animate-pulse">
            {ngPlus > 0 ? `New Game+ ${ngPlus} abgeschlossen` : 'Erlösung'}
          </p>
          <h1 className="text-4xl font-mono font-bold text-amber-300 tracking-widest drop-shadow-lg">
            {EPILOGUE_TITLE}
          </h1>
        </div>

        {/* Epilogue */}
        <div className="bg-stone-900/70 border border-amber-700/40 rounded-xl px-5 py-4 space-y-3 text-left">
          {EPILOGUE.map((paragraph, i) => (
            <p
              key={i}
              className={
                i === EPILOGUE.length - 1
                  ? 'text-amber-200 text-sm leading-relaxed italic text-center'
                  : 'text-stone-300 text-sm leading-relaxed'
              }
            >
              {paragraph}
            </p>
          ))}
          {(SaveSystem.load()?.collectedShards.length ?? 0) >= TOTAL_SONG_SHARDS && (
            <p className="text-sky-300 text-sm leading-relaxed border-t border-sky-800/40 pt-3">
              ♪ {EPILOGUE_SHARD_BONUS}
            </p>
          )}
        </div>

        {/* Stats */}
        <div className="bg-stone-900/70 border border-amber-700/40 rounded-xl px-5 py-4 space-y-2">
          <div className="text-[10px] font-bold tracking-widest text-amber-600 uppercase mb-3">
            Statistiken
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-stone-400">Stufe</span>
            <span className="text-amber-300 font-bold font-mono">{level}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-stone-400">Erfahrung</span>
            <span className="text-amber-300 font-bold font-mono">{xp} XP</span>
          </div>
          {ngPlus > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-stone-400">New Game+</span>
              <span className="text-purple-400 font-bold font-mono">+{ngPlus}</span>
            </div>
          )}
          {stats && statRows(stats, difficulty).map(([k, v]) => (
            <div key={k} className="flex justify-between text-sm">
              <span className="text-stone-400">{k}</span>
              <span className="text-amber-300 font-bold font-mono">{v}</span>
            </div>
          ))}
        </div>

        {/* NG+ info */}
        <div className="bg-purple-950/40 border border-purple-700/40 rounded-xl px-4 py-3 text-xs text-purple-300 font-mono text-center space-y-1">
          <div className="font-bold text-purple-200">New Game+</div>
          <div className="text-purple-300/80 italic">{EPILOGUE_NG_PLUS_HINT}</div>
          <div className="text-stone-400">
            Stärker, schneller, gefährlicher.<br />
            Deine Erfahrung und dein Level bleiben erhalten.
          </div>
          <div className="text-purple-400 font-bold">
            Gegner: ×{Math.pow(1.5, ngPlus + 1).toFixed(1)} HP · ×{Math.pow(1.25, ngPlus + 1).toFixed(2)} Schaden
          </div>
        </div>

        {/* Buttons */}
        <div className="flex flex-col gap-3">
          <button
            onClick={handleNgPlus}
            className="w-full py-4 rounded-xl bg-purple-800/70 hover:bg-purple-700 active:scale-95
              border border-purple-600/60 text-purple-100 font-mono font-bold text-base
              tracking-wider uppercase transition-all duration-150 shadow-lg"
          >
            New Game+ starten
          </button>
          <button
            onClick={handleMainMenu}
            className="w-full py-3 rounded-xl bg-stone-800/60 hover:bg-stone-700 active:scale-95
              border border-stone-600/50 text-stone-300 font-mono text-sm
              tracking-wider uppercase transition-all duration-150"
          >
            Hauptmenü
          </button>
        </div>
      </div>
    </div>
  );
}
