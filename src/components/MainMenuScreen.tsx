import { useEffect, useState } from 'react';
import { SaveSystem, SlotPreview } from '../game/SaveSystem';
import { SettingsSystem, Settings } from '../game/SettingsSystem';

type Screen = 'main' | 'slots-new' | 'slots-continue' | 'settings';

interface Props {
  onNewGame: (slot: number) => void;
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
        'w-full text-left px-4 py-3 rounded-xl border transition-all duration-150 active:scale-95',
        danger
          ? 'border-red-700/50 bg-red-950/40 hover:bg-red-900/50 text-red-200'
          : preview
          ? 'border-emerald-700/50 bg-emerald-950/30 hover:bg-emerald-900/40 text-emerald-100'
          : 'border-stone-700/50 bg-stone-800/40 hover:bg-stone-700/40 text-stone-300',
      ].join(' ')}
    >
      <div className="flex items-center justify-between mb-0.5">
        <span className="text-[10px] font-mono font-bold tracking-widest text-stone-500 uppercase">
          Slot {index + 1}
        </span>
        {preview && (
          <span className="text-[10px] font-mono text-stone-600">{formatDate(preview.savedAt)}</span>
        )}
      </div>
      {preview ? (
        <div className="flex items-center gap-3">
          <span className="font-bold font-mono text-sm">Lv.{preview.level}</span>
          <span className="text-[11px] text-stone-400 truncate">{preview.zone}</span>
          <span className="ml-auto text-[10px] font-mono text-stone-500">{preview.xp} XP</span>
        </div>
      ) : (
        <span className="text-xs font-mono text-stone-600 italic">Leer</span>
      )}
    </button>
  );
}

export function MainMenuScreen({ onNewGame, onContinue }: Props) {
  const [screen, setScreen] = useState<Screen>('main');
  const [settings, setSettings] = useState<Settings>(() => SettingsSystem.load());
  const slots = SaveSystem.listSlots();
  const hasAnySave = slots.some(Boolean);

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
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-stone-950 px-6 overflow-hidden">
      {/* Hero backdrop from existing art: blurred village tavern at dusk */}
      <img
        src="assets/building-tavern.webp"
        alt=""
        aria-hidden
        className="absolute inset-0 w-full h-full object-cover opacity-25 blur-[5px] scale-110 pointer-events-none select-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-stone-950/80 via-stone-950/45 to-stone-950 pointer-events-none" />
      {/* The hero himself: frame 0 of the knight sheet via background cropping */}
      <div
        aria-hidden
        className="absolute bottom-0 right-[6%] w-32 h-32 sm:w-44 sm:h-44 opacity-80 pointer-events-none select-none
          animate-in fade-in slide-in-from-bottom-4 duration-1000 drop-shadow-[0_8px_18px_rgba(0,0,0,0.8)]"
        style={{ backgroundImage: 'url(assets/knight.webp)', backgroundSize: '400% 400%', backgroundPosition: '0% 0%' }}
      />

      <div className="relative w-full max-w-xs space-y-6 text-center">

        {/* Title */}
        <div className="space-y-1 animate-in fade-in slide-in-from-top-2 duration-700">
          <p className="text-[10px] font-serif tracking-[0.45em] text-sky-400/90 uppercase">
            Das Lied von Aelindra
          </p>
          <h1 className="text-[2.6rem] leading-none font-extrabold font-serif text-emerald-200 tracking-wide drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]">
            Verdant
          </h1>
          <h1 className="text-[2.6rem] leading-none font-extrabold font-serif text-amber-300 tracking-wide drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)]">
            Chronicles
          </h1>
          <div className="h-px bg-gradient-to-r from-transparent via-amber-500/70 to-transparent mt-3" />
          <p className="text-[10px] font-mono text-stone-500 pt-1 animate-in fade-in duration-1000">
            Ein Ritter. Ein Lied. Hundert Jahre Dunkelheit.
          </p>
        </div>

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
            <h2 className="text-sm font-bold tracking-widest text-stone-400 uppercase">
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
                    onNewGame(i);
                  }}
                />
              ))}
            </div>
            <button
              onClick={() => setScreen('main')}
              className="w-full py-3 rounded-xl border border-stone-700 text-stone-300 font-mono text-sm tracking-wider"
            >
              ← Zurück
            </button>
          </div>
        )}

        {/* SLOT PICKER: CONTINUE */}
        {screen === 'slots-continue' && (
          <div className="space-y-3">
            <h2 className="text-sm font-bold tracking-widest text-stone-400 uppercase">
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
              className="w-full py-3 rounded-xl border border-stone-700 text-stone-300 font-mono text-sm tracking-wider"
            >
              ← Zurück
            </button>
          </div>
        )}

        {/* SETTINGS */}
        {screen === 'settings' && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold tracking-widest text-stone-400 uppercase">Einstellungen</h2>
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
              className="w-full py-3 rounded-xl border border-stone-700 text-stone-300 font-mono text-sm tracking-wider"
            >
              ← Zurück
            </button>
          </div>
        )}

        <p className="text-[10px] text-stone-700 font-mono">v0.1.0</p>
      </div>
    </div>
  );
}
