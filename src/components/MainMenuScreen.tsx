import { useEffect, useState } from 'react';
import { SaveSystem, SlotPreview } from '../game/SaveSystem';
import { SettingsSystem, Settings } from '../game/SettingsSystem';
import { MusicPlayer } from '../game/MusicPlayer';
import { DIFFICULTIES, DIFFICULTY_IDS, type DifficultyId } from '../game/Difficulty';

type Screen = 'main' | 'slots-new' | 'slots-continue' | 'settings';

interface Props {
  onNewGame: (slot: number, difficulty: DifficultyId) => void;
  onContinue: (slot: number) => void;
}

function formatDate(ts: number): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function SlotCard({
  index,
  preview,
  onClick,
  danger,
}: {
  index: number;
  preview: SlotPreview | null;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={[
        'w-full text-left px-4 py-2.5 rounded-xl border transition-all duration-150 active:scale-95 shadow-lg',
        // solid dark cards: the key art behind is bright (sky, sunset), translucent tints were unreadable
        danger
          ? 'border-red-600/70 bg-stone-950/85 hover:bg-red-950/90 text-stone-100'
          : preview
          ? 'border-emerald-600/60 bg-stone-950/85 hover:bg-emerald-950/90 text-stone-100'
          : 'border-stone-600/60 bg-stone-950/75 hover:bg-stone-900/90 text-stone-300',
      ].join(' ')}
    >
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono font-bold tracking-widest text-stone-400 uppercase">
          Slot {index + 1}
        </span>
        {preview && (
          <span className="text-[10px] font-mono text-stone-400">
            {danger ? <span className="text-red-400 mr-2">überschreiben</span> : null}
            {formatDate(preview.savedAt)}
          </span>
        )}
      </div>
      {preview ? (
        <div className="flex items-center gap-3">
          <span className="font-bold font-mono text-sm text-amber-200">Lv.{preview.level}</span>
          <span className="text-[12px] text-stone-300 truncate">{preview.zone}</span>
          <span className={`ml-auto text-[10px] font-mono ${
            preview.difficulty === 'hard' ? 'text-red-300' : preview.difficulty === 'easy' ? 'text-emerald-300' : 'text-stone-400'
          }`}>{DIFFICULTIES[preview.difficulty].label}</span>
        </div>
      ) : (
        <span className="text-xs font-mono text-stone-500 italic">Leer</span>
      )}
    </button>
  );
}

export function MainMenuScreen({ onNewGame, onContinue }: Props) {
  const [screen, setScreen] = useState<Screen>('main');
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [settings, setSettings] = useState<Settings>(() => SettingsSystem.load());
  const slots = SaveSystem.listSlots();
  const hasAnySave = slots.some(Boolean);

  // the title theme (starts with the first tap if the browser blocks autoplay)
  useEffect(() => {
    MusicPlayer.setVolume(SettingsSystem.load().volume);
    MusicPlayer.play('title');
  }, []);

  // "Weiter vom letzten Speicherpunkt" after a game over: the reload lands
  // here with a flag and jumps straight back into the run.
  useEffect(() => {
    try {
      const flag = sessionStorage.getItem('vc-continue-slot');
      if (flag === null) return;
      sessionStorage.removeItem('vc-continue-slot');
      const slot = parseInt(flag, 10);
      if (!Number.isNaN(slot)) onContinue(slot);
    } catch { /* sessionStorage unavailable */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSettingChange = (key: keyof Settings, value: number | boolean) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    SettingsSystem.save(next);
  };

  return (
    <div className="absolute inset-0 z-50 bg-stone-950 overflow-hidden">
      {/* Painted key art: Kael on the hill, the village at dusk, the void on the horizon */}
      <img
        src="assets/title-art.webp"
        alt=""
        aria-hidden
        className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none animate-in fade-in duration-1000"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-stone-950/55 via-stone-950/25 to-stone-950/90 pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-stone-950/70 pointer-events-none hidden landscape:block" />

      {/* Scrolls instead of clipping when a screen is taller than the phone
          (the slot list used to lose its top and bottom in landscape). */}
      <div className="absolute inset-0 overflow-y-auto flex flex-col items-center px-6">
      <div className="relative my-auto w-full max-w-xs landscape:max-w-3xl py-4 flex flex-col landscape:flex-row landscape:items-center gap-5 landscape:gap-10 text-center">

        {/* Title */}
        <div className="space-y-1 landscape:flex-1 animate-in fade-in slide-in-from-top-2 duration-700">
          <p className="text-[10px] font-serif font-bold tracking-[0.45em] text-sky-200 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            Das Lied von Aelindra
          </p>
          <h1 className="text-[2.6rem] leading-none font-extrabold font-serif text-emerald-200 tracking-wide drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]">
            Verdant
          </h1>
          <h1 className="text-[2.6rem] leading-none font-extrabold font-serif text-amber-300 tracking-wide drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]">
            Chronicles
          </h1>
          <div className="h-px bg-gradient-to-r from-transparent via-amber-500/70 to-transparent mt-3" />
          <p className="text-[11px] font-serif italic text-stone-300 pt-1 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] animate-in fade-in duration-1000">
            Ein Ritter. Ein Lied. Hundert Jahre Dunkelheit.
          </p>
        </div>

        <div className="w-full landscape:w-80 shrink-0">
        {/* MAIN */}
        {screen === 'main' && (
          <div className="space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-700">
            {hasAnySave && (
              <button
                onClick={() => setScreen('slots-continue')}
                className="w-full py-4 rounded-xl bg-emerald-800/70 hover:bg-emerald-700 active:scale-95
                  border border-emerald-600/60 text-emerald-100 font-mono font-bold text-base
                  tracking-wider uppercase transition-all duration-150 shadow-lg"
              >
                Fortsetzen
              </button>
            )}
            <button
              onClick={() => setScreen('slots-new')}
              className="w-full py-4 rounded-xl bg-amber-800/60 hover:bg-amber-700 active:scale-95
                border border-amber-600/50 text-amber-100 font-mono font-bold text-base
                tracking-wider uppercase transition-all duration-150 shadow-lg"
            >
              Neues Spiel
            </button>
            <button
              onClick={() => setScreen('settings')}
              className="w-full py-3 rounded-xl bg-stone-800/60 hover:bg-stone-700 active:scale-95
                border border-stone-600/50 text-stone-300 font-mono text-sm
                tracking-wider uppercase transition-all duration-150"
            >
              Einstellungen
            </button>
          </div>
        )}

        {/* SLOT PICKER: NEW GAME */}
        {screen === 'slots-new' && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold tracking-widest text-stone-200 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              Schwierigkeit
            </h2>
            <div className="grid grid-cols-3 gap-1.5">
              {DIFFICULTY_IDS.map(d => (
                <button
                  key={d}
                  onClick={() => setDifficulty(d)}
                  className={`py-2 rounded-lg border text-[11px] font-bold uppercase tracking-wide transition-colors ${
                    difficulty === d
                      ? d === 'hard' ? 'bg-red-700 border-red-400 text-stone-50'
                        : d === 'easy' ? 'bg-emerald-700 border-emerald-400 text-stone-50'
                        : 'bg-amber-600 border-amber-300 text-stone-950'
                      : 'bg-stone-950/85 border-stone-600 text-stone-300'
                  }`}
                >
                  {DIFFICULTIES[d].label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-stone-300 leading-snug drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
              {DIFFICULTIES[difficulty].hint} <span className="text-stone-400">Später im Pausenmenü änderbar.</span>
            </p>
            <h2 className="text-sm font-bold tracking-widest text-stone-200 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              Slot wählen
            </h2>
            <div className="space-y-2">
              {slots.map((preview, i) => (
                <SlotCard
                  key={i}
                  index={i}
                  preview={preview}
                  danger={!!preview}
                  onClick={() => {
                    if (preview && !window.confirm(`Slot ${i + 1} überschreiben?`)) return;
                    onNewGame(i, difficulty);
                  }}
                />
              ))}
            </div>
            <button
              onClick={() => setScreen('main')}
              className="w-full py-2.5 rounded-xl border border-stone-600 bg-stone-950/80 text-stone-200 font-mono text-sm tracking-wider"
            >
              ← Zurück
            </button>
          </div>
        )}

        {/* SLOT PICKER: CONTINUE */}
        {screen === 'slots-continue' && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold tracking-widest text-stone-200 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              Spielstand laden
            </h2>
            <div className="space-y-2">
              {slots.map((preview, i) => (
                <SlotCard
                  key={i}
                  index={i}
                  preview={preview}
                  onClick={() => preview && onContinue(i)}
                />
              ))}
            </div>
            <button
              onClick={() => setScreen('main')}
              className="w-full py-2.5 rounded-xl border border-stone-600 bg-stone-950/80 text-stone-200 font-mono text-sm tracking-wider"
            >
              ← Zurück
            </button>
          </div>
        )}

        {/* SETTINGS */}
        {screen === 'settings' && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold tracking-widest text-stone-200 uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">Einstellungen</h2>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-stone-300">Lautstärke</span>
                <input
                  type="range" min={0} max={1} step={0.05}
                  value={settings.volume}
                  onChange={e => handleSettingChange('volume', parseFloat(e.target.value))}
                  className="w-28 accent-emerald-500"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-stone-300">Steuerung einblenden</span>
                <button
                  onClick={() => handleSettingChange('showHints', !settings.showHints)}
                  className={[
                    'w-10 h-6 rounded-full transition-colors',
                    settings.showHints ? 'bg-emerald-600' : 'bg-stone-700',
                  ].join(' ')}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-stone-300">Touch-Tasten</span>
                <button
                  onClick={() => handleSettingChange('showTouchControls', !settings.showTouchControls)}
                  className={[
                    'w-10 h-6 rounded-full transition-colors',
                    settings.showTouchControls ? 'bg-emerald-600' : 'bg-stone-700',
                  ].join(' ')}
                />
              </div>
            </div>
            <button
              onClick={() => setScreen('main')}
              className="w-full py-2.5 rounded-xl border border-stone-600 bg-stone-950/80 text-stone-200 font-mono text-sm tracking-wider"
            >
              ← Zurück
            </button>
          </div>
        )}

        </div>
      </div>
      </div>
      <p className="absolute bottom-1.5 right-3 text-[10px] text-stone-500 font-mono pointer-events-none">v0.1.0</p>
    </div>
  );
}
