import { useEffect, useRef, useState } from 'react';
import type { IntroPanel } from '../game/StoryScript';
import { VoicePlayer } from './voicePlayer';

/**
 * Illustrated story intro shown once when a new game starts (the game boots
 * underneath meanwhile). Tap anywhere for the next panel; "Überspringen"
 * skips to the game. Each painting slowly drifts (Ken Burns) so the still
 * images feel alive.
 */
export function IntroScreen({ panels, onDone }: { panels: IntroPanel[]; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const [drift, setDrift] = useState(false);
  const panel = panels[index];

  const next = () => {
    if (index < panels.length - 1) setIndex(index + 1);
    else onDone();
  };
  const nextRef = useRef(next);
  nextRef.current = next;

  useEffect(() => {
    // restart the slow zoom for every panel
    setDrift(false);
    const id = window.requestAnimationFrame(() => setDrift(true));
    // the narrator reads the panel; when he's done the story moves on by itself
    let advanceTimer = 0;
    const clip = panels[index]?.voice;
    if (clip) VoicePlayer.play(clip, () => { advanceTimer = window.setTimeout(() => nextRef.current(), 1400); });
    return () => {
      window.cancelAnimationFrame(id);
      window.clearTimeout(advanceTimer);
      VoicePlayer.stop();
    };
  }, [index, panels]);

  if (!panel) return null;
  const last = index === panels.length - 1;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black overflow-hidden select-none cursor-pointer"
      onClick={next}
      role="dialog"
      aria-label="Intro"
    >
      <img
        key={panel.image}
        src={panel.image}
        alt=""
        className="absolute inset-0 w-full h-full object-cover animate-in fade-in duration-700"
        style={{
          transform: drift ? 'scale(1.09) translate(-1.5%, -1%)' : 'scale(1)',
          transition: 'transform 9s ease-out',
        }}
        draggable={false}
      />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/90 via-black/55 to-transparent pointer-events-none" />

      <button
        onClick={(e) => { e.stopPropagation(); onDone(); }}
        className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-black/55 border border-stone-500/40 text-stone-200 text-xs font-semibold tracking-wide hover:bg-black/75"
      >
        Überspringen
      </button>

      <div key={index} className="absolute inset-x-0 bottom-0 px-6 pb-6 sm:px-12 sm:pb-10 animate-in fade-in slide-in-from-bottom-2 duration-700">
        <div className="max-w-3xl mx-auto">
          <div className="font-serif text-2xl sm:text-4xl text-amber-100 tracking-[0.15em] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
            {panel.title}
          </div>
          <div className="mt-1.5 h-px w-32 bg-gradient-to-r from-amber-400/80 to-transparent" />
          <p className="mt-3 text-sm sm:text-lg leading-relaxed text-stone-100 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {panel.text}
          </p>
          <div className="mt-4 flex items-center justify-between">
            <div className="flex gap-1.5">
              {panels.map((_, i) => (
                <span key={i} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-6 bg-amber-400' : 'w-1.5 bg-stone-500'}`} />
              ))}
            </div>
            <span className="text-xs sm:text-sm font-semibold text-amber-300 tracking-wide animate-pulse">
              {last ? 'Tippen zum Losspielen ›' : 'Tippen zum Weiterlesen ›'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
