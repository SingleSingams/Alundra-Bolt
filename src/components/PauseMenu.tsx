import { useState, useEffect } from 'react';
import { Settings } from '../game/SettingsSystem';
import { DIFFICULTIES, DIFFICULTY_IDS, type DifficultyId } from '../game/Difficulty';

interface PauseMenuProps {
  isOpen: boolean;
  onResume: () => void;
  settings: Settings;
  onSettingsChange: (s: Settings) => void;
  difficulty: DifficultyId;
  onDifficultyChange: (d: DifficultyId) => void;
  onAchievements: () => void;
  /** Saves the run and returns to the main menu (slots, new game). */
  onMainMenu: () => void;
}

export function PauseMenu({ isOpen, onResume, settings, onSettingsChange, difficulty, onDifficultyChange, onAchievements, onMainMenu }: PauseMenuProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  if (!isOpen) return null;

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const toggles: { key: 'showHints' | 'showFps' | 'showTouchControls'; label: string }[] = [
    { key: 'showHints', label: 'Steuerungshinweise' },
    { key: 'showFps', label: 'FPS anzeigen' },
    { key: 'showTouchControls', label: 'Touch-Steuerung' },
  ];

  // Phones are held sideways: settings left, title + buttons right, so the
  // whole menu fits ~340 px of height without scrolling (it used to stack
  // into one tall column whose buttons fell off the bottom of the screen).
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3">
      <div className="bg-stone-900/95 border border-stone-700/80 rounded-2xl shadow-2xl w-[min(94vw,640px)] max-h-[94dvh] overflow-y-auto
                      flex flex-col landscape:flex-row-reverse gap-4 landscape:gap-6 px-5 py-4 landscape:py-5">
        {/* Title + actions */}
        <div className="flex flex-col justify-center gap-2.5 landscape:w-52 shrink-0 text-center">
          <h2 className="text-xl font-extrabold text-amber-100 tracking-widest uppercase">Pause</h2>
          <p className="text-[11px] text-stone-500 tracking-wide -mt-1.5 mb-1 hidden [@media(hover:hover)]:block">ESC zum Fortfahren</p>
          <button
            onClick={onResume}
            className="px-6 py-3 bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-stone-900 font-bold rounded-lg transition-colors tracking-wide text-sm"
          >
            Fortfahren
          </button>
          <button
            onClick={toggleFullscreen}
            className="px-6 py-2.5 bg-stone-700 hover:bg-stone-600 active:bg-stone-800 text-stone-200 font-semibold rounded-lg transition-colors text-sm"
          >
            {isFullscreen ? 'Vollbild beenden' : 'Vollbild'}
          </button>
          <button
            onClick={onAchievements}
            className="px-6 py-2.5 bg-stone-700 hover:bg-stone-600 active:bg-stone-800 text-amber-200 font-semibold rounded-lg transition-colors text-sm"
          >
            ★ Erfolge &amp; Bestiarium
          </button>
          {/* Used to be "Neues Spiel", which wiped the running save; the main
              menu offers new games (and other slots) without losing this one. */}
          <button
            onClick={onMainMenu}
            className="px-6 py-2 bg-stone-800 hover:bg-stone-700 active:bg-stone-900 text-stone-300 font-semibold rounded-lg transition-colors text-sm leading-tight"
          >
            Zum Hauptmenü
            <span className="block text-[10px] font-normal text-stone-500">Spielstand wird gespeichert</span>
          </button>
        </div>

        {/* Settings */}
        <div className="flex-1 min-w-0 text-left space-y-3 border-t landscape:border-t-0 landscape:border-r border-stone-700/60 pt-3 landscape:pt-0 landscape:pr-6">
          <div className="text-[10px] font-bold tracking-widest text-stone-400 uppercase">Einstellungen</div>

          <div className="flex items-center gap-3">
            <span className="text-[12px] text-stone-300 w-20 shrink-0">Lautstärke</span>
            <input
              type="range"
              min={0} max={1} step={0.05}
              value={settings.volume}
              onChange={(e) => onSettingsChange({ ...settings, volume: parseFloat(e.target.value) })}
              className="flex-1 min-w-0 accent-amber-500 h-1"
            />
            <span className="text-[10px] font-mono text-stone-500 w-7 text-right">
              {Math.round(settings.volume * 100)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-stone-300">Grafik</span>
            <div className="flex gap-1">
              {(['auto', 'high', 'low'] as const).map(q => (
                <button
                  key={q}
                  onClick={() => onSettingsChange({ ...settings, quality: q })}
                  className={`px-2.5 py-1.5 rounded text-[10px] font-bold uppercase tracking-wide transition-colors ${
                    settings.quality === q
                      ? 'bg-amber-600 text-stone-900'
                      : 'bg-stone-700 text-stone-300 hover:bg-stone-600'
                  }`}
                >
                  {q === 'auto' ? 'Auto' : q === 'high' ? 'Schön' : 'Schnell'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-stone-300">Schwierigkeit</span>
            <div className="flex gap-1">
              {DIFFICULTY_IDS.map(d => (
                <button
                  key={d}
                  title={DIFFICULTIES[d].hint}
                  onClick={() => onDifficultyChange(d)}
                  className={`px-2.5 py-1.5 rounded text-[10px] font-bold uppercase tracking-wide transition-colors ${
                    difficulty === d
                      ? d === 'hard' ? 'bg-red-600 text-stone-50' : d === 'easy' ? 'bg-emerald-600 text-stone-950' : 'bg-amber-600 text-stone-900'
                      : 'bg-stone-700 text-stone-300 hover:bg-stone-600'
                  }`}
                >
                  {DIFFICULTIES[d].label}
                </button>
              ))}
            </div>
          </div>

          {toggles.map(({ key, label }) => (
            <label key={key} className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-[12px] text-stone-300">{label}</span>
              <button
                role="switch"
                aria-checked={settings[key]}
                onClick={() => onSettingsChange({ ...settings, [key]: !settings[key] })}
                className={`w-9 h-5 p-0 shrink-0 rounded-full transition-colors relative ${
                  settings[key] ? 'bg-amber-600' : 'bg-stone-600'
                }`}
              >
                {/* left-0 matters: without it the knob sits at the button's
                    centred static position and slides out of the track. */}
                <span
                  className={`absolute left-0 top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${
                    settings[key] ? 'translate-x-[18px]' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
