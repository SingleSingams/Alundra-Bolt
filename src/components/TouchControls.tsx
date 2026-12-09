import { useEffect, useRef, useState, useCallback } from 'react';
import { VirtualInput } from '../game/VirtualInput';
import { COMBAT_SKILLS } from '../game/constants';
import { useCombatState } from './combatStore';
import { SkillIcon } from './SkillIcons';
import { Sword, Crosshair, Wind, FlaskConical, Pause, Hand, MessageCircle, Package, Gem } from 'lucide-react';

// ─── Floating analog joystick ────────────────────────────────────────────────
// The whole left side of the screen is the touch zone; the stick base appears
// wherever the thumb lands. Angle + magnitude feed VirtualInput.moveX/moveY.

const BASE_R = 68;    // ring radius (px)
const KNOB_R = 30;    // knob radius (px)
const MAX_DIST = 52;  // max knob travel from center
const DEADZONE = 0.12;
const FULL_AT = 0.7;  // full speed at 70% of travel

function FloatingJoystick() {
  const zoneRef = useRef<HTMLDivElement>(null);
  const activePtr = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const [stick, setStick] = useState<{ x: number; y: number; kx: number; ky: number } | null>(null);

  const applyVector = useCallback((dx: number, dy: number) => {
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_DIST);
    const ratio = dist > 0 ? clamped / dist : 0;
    const kx = dx * ratio;
    const ky = dy * ratio;

    // deadzone → 0; full speed from FULL_AT; smooth in between
    const norm = clamped / MAX_DIST;
    let mag = 0;
    if (norm > DEADZONE) {
      mag = Math.min(1, (norm - DEADZONE) / (FULL_AT - DEADZONE));
    }
    if (mag > 0 && dist > 0) {
      VirtualInput.setMove((dx / dist) * mag, (dy / dist) * mag);
    } else {
      VirtualInput.setMove(0, 0);
    }
    return { kx, ky };
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (activePtr.current !== null) return;
    activePtr.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    origin.current = { x: e.clientX, y: e.clientY };
    setStick({ x: e.clientX, y: e.clientY, kx: 0, ky: 0 });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerId !== activePtr.current) return;
    const { kx, ky } = applyVector(e.clientX - origin.current.x, e.clientY - origin.current.y);
    setStick(s => (s ? { ...s, kx, ky } : s));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerId !== activePtr.current) return;
    activePtr.current = null;
    VirtualInput.setMove(0, 0);
    setStick(null);
  };

  return (
    <div
      ref={zoneRef}
      className="absolute inset-y-0 left-0"
      style={{ width: '45%', touchAction: 'none' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      {stick && (
        <div
          className="fixed pointer-events-none"
          style={{ left: stick.x - BASE_R, top: stick.y - BASE_R, width: BASE_R * 2, height: BASE_R * 2 }}
        >
          <div
            className="absolute inset-0 rounded-full"
            style={{ background: 'rgba(28,25,23,0.35)', border: '2px solid rgba(214,211,209,0.35)' }}
          />
          <div
            className="absolute rounded-full"
            style={{
              width: KNOB_R * 2,
              height: KNOB_R * 2,
              left: BASE_R - KNOB_R + stick.kx,
              top: BASE_R - KNOB_R + stick.ky,
              background: 'rgba(214,211,209,0.75)',
              border: '2px solid rgba(250,250,249,0.6)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
            }}
          />
        </div>
      )}
    </div>
  );
}

// ─── Action buttons ──────────────────────────────────────────────────────────

// A screen opened by a touch button ("Reisen", "Reden", …) mounts under the
// finger while it is still down; the click the browser sends on release then
// hit the new screen instead (the travel menu's backdrop closed it again at
// once, a dialog's skip button jumped the text). Swallow that one click.
let swallowClickUntil = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('click', (e) => {
    if (performance.now() > swallowClickUntil) return;
    swallowClickUntil = 0;
    e.stopPropagation();
    e.preventDefault();
  }, true);
}
const armGhostClickGuard = () => { swallowClickUntil = performance.now() + 450; };

function ActionBtn({
  onDown, onUp, size, borderColor, bg, label, children, badge, pe = 'auto',
}: {
  onDown: () => void; onUp?: () => void; size: number;
  borderColor: string; bg?: string; label?: string;
  children: React.ReactNode; badge?: number;
  /** Only the round button itself takes touches — wrapper boxes never do,
   *  so an invisible container can't swallow a neighbouring button's taps. */
  pe?: 'auto' | 'none';
}) {
  return (
    <div className="flex flex-col items-center gap-0.5" style={{ pointerEvents: 'none' }}>
      <button
        data-sfx="off"
        className="relative rounded-full flex items-center justify-center text-stone-100 select-none touch-none active:scale-95 transition-transform"
        style={{
          pointerEvents: pe,
          width: size, height: size, borderWidth: 2, borderStyle: 'solid', borderColor,
          background: bg ?? 'rgba(28,25,23,0.6)',
          boxShadow: '0 2px 10px rgba(0,0,0,0.35)',
        }}
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); onDown(); }}
        onPointerUp={() => { armGhostClickGuard(); onUp?.(); }}
        onPointerLeave={onUp}
        onPointerCancel={onUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {children}
        {badge !== undefined && badge > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 border border-emerald-300/70 text-[10px] font-bold flex items-center justify-center">
            {badge}
          </span>
        )}
      </button>
      {label && <span className="text-[9px] font-semibold text-stone-300/90 drop-shadow select-none">{label}</span>}
    </div>
  );
}

// ─── Skill ring geometry ──────────────────────────────────────────────────────

const CLUSTER_W = 280;
const CLUSTER_H = 240;
const SWORD_X = 234;
const SWORD_Y = 190;
const RING_R = 100;
/** angles (deg, screen coords) of the three skills on the ring; the bow sits at 180° */
const SKILL_ANGLES = [145, 110, 75];
const ringX = (deg: number) => SWORD_X + Math.cos((deg * Math.PI) / 180) * RING_R;
const ringY = (deg: number) => SWORD_Y - Math.sin((deg * Math.PI) / 180) * RING_R;

/** Places a button so its CENTRE is at (x, y) inside the cluster box. */
function At({ x, y, size, className, children }: { x: number; y: number; size: number; className?: string; children: React.ReactNode }) {
  return (
    <div className={`absolute ${className ?? ''}`} style={{ left: x - size / 2, top: y - size / 2, width: size, pointerEvents: 'none' }}>
      {children}
    </div>
  );
}

/** Skill button: cooldown sweep, dimmed without enough fury. */
function SkillTouchBtn({ index, pe }: { index: number; pe: 'auto' | 'none' }) {
  const sk = COMBAT_SKILLS[index];
  const st = useCombatState()?.skills[index];
  const cd = st && st.cdLeft > 0 ? st.cdLeft / st.cdTotal : 0;
  const ready = !!st && st.cdLeft <= 0 && st.affordable;
  return (
    <ActionBtn
      pe={pe}
      size={50}
      borderColor={ready ? 'rgba(251,191,36,0.85)' : 'rgba(120,113,108,0.6)'}
      bg={ready ? 'rgba(120,53,15,0.7)' : 'rgba(28,25,23,0.6)'}
      label={sk.label}
      onDown={() => VirtualInput.pressSkill(index)}
    >
      <span style={{ opacity: ready ? 1 : 0.45 }}><SkillIcon id={sk.id} size={22} /></span>
      {cd > 0 && (
        <span
          className="absolute inset-0 rounded-full pointer-events-none"
          style={{ background: `conic-gradient(rgba(0,0,0,0.62) ${cd * 360}deg, transparent 0)` }}
        />
      )}
      <span className="absolute -bottom-1 -right-1 min-w-[18px] h-[14px] px-0.5 rounded bg-stone-950/85 text-[8px] font-mono font-bold text-orange-300 flex items-center justify-center pointer-events-none">
        {sk.cost}
      </span>
    </ActionBtn>
  );
}

// ─── Layout ───────────────────────────────────────────────────────────────────

export interface TouchControlsProps {
  hidden?: boolean;
  /** 'npc' | 'chest' | 'waystone' | 'node' | null — shows the context interact button. */
  interactKind?: string | null;
  potionCount?: number;
  onUsePotion?: () => void;
  onPause?: () => void;
  /** First-run onboarding: show hints until dismissed. */
  showOnboarding?: boolean;
  onOnboardingDone?: () => void;
}

export function TouchControls({
  hidden = false, interactKind = null, potionCount = 0,
  onUsePotion, onPause, showOnboarding = false, onOnboardingDone,
}: TouchControlsProps) {
  // Belt and braces: whenever the controls hide (modal opened) or unmount,
  // clear every held/latched input so the knight never keeps walking or
  // swallows the first tap after a dialog.
  useEffect(() => {
    if (hidden) VirtualInput.reset();
  }, [hidden]);
  useEffect(() => () => VirtualInput.reset(), []);

  const childPE = hidden ? 'none' as const : 'auto' as const;

  return (
    <div
      className="fixed inset-0 pointer-events-none select-none z-40"
      style={{ touchAction: 'none', opacity: hidden ? 0 : 1, transition: 'opacity 0.15s' }}
      aria-hidden={hidden}
    >
      {/* Left half: floating joystick zone */}
      <div className="absolute inset-0" style={{ pointerEvents: 'none' }}>
        <div className="absolute inset-0" style={{ pointerEvents: childPE }}>
          <FloatingJoystick />
        </div>
      </div>

      {/* Pause — top right */}
      <div
        className="absolute"
        style={{
          pointerEvents: 'none',
          top: 'max(0.5rem, env(safe-area-inset-top))',
          // left of the HUD's gear + bag buttons + minimap (186px wide cluster)
          right: 'calc(max(0.5rem, env(safe-area-inset-right)) + 194px)',
        }}
      >
        <ActionBtn pe={childPE} size={40} borderColor="rgba(168,162,158,0.5)" onDown={() => onPause?.()}>
          <Pause className="w-4 h-4" />
        </ActionBtn>
      </div>

      {/* Action cluster — bottom right: the sword, with bow and the three
          skills in an arc around it (the thumb rolls up from the sword),
          roll + potion to the left, "Reden" above when something is near. */}
      <div
        className="absolute"
        style={{
          pointerEvents: 'none',
          width: CLUSTER_W, height: CLUSTER_H,
          right: 'max(1rem, env(safe-area-inset-right))',
          bottom: 'max(0.9rem, env(safe-area-inset-bottom))',
        }}
      >
        {interactKind && (
          <At x={90} y={70} size={72} className="animate-in zoom-in fade-in duration-150">
            <ActionBtn
              pe={childPE}
              size={72}
              borderColor="rgba(252,211,77,0.9)"
              bg="rgba(120,80,20,0.75)"
              label={interactKind === 'npc' ? 'Reden' : interactKind === 'chest' ? 'Öffnen' : interactKind === 'waystone' ? 'Reisen' : 'Sammeln'}
              onDown={() => VirtualInput.pressJump()}
              onUp={() => VirtualInput.releaseJump()}
            >
              {interactKind === 'npc' ? <MessageCircle className="w-6 h-6" /> :
               interactKind === 'chest' ? <Package className="w-6 h-6" /> :
               interactKind === 'waystone' ? <Gem className="w-6 h-6" /> :
               <Hand className="w-6 h-6" />}
            </ActionBtn>
          </At>
        )}
        <At x={40} y={128} size={46}>
          <ActionBtn
            pe={childPE}
            size={46} borderColor="rgba(52,211,153,0.6)" label="Trank" badge={potionCount}
            onDown={() => { if (potionCount > 0) onUsePotion?.(); }}
          >
            <FlaskConical className="w-5 h-5 text-emerald-300" />
          </ActionBtn>
        </At>
        <At x={56} y={196} size={56}>
          <ActionBtn
            pe={childPE}
            size={56} borderColor="rgba(103,232,249,0.6)" label="Rolle"
            onDown={() => VirtualInput.pressJump()} onUp={() => VirtualInput.releaseJump()}
          >
            <Wind className="w-5 h-5 text-cyan-300" />
          </ActionBtn>
        </At>
        <At x={ringX(180)} y={ringY(180)} size={50}>
          <ActionBtn
            pe={childPE}
            size={50} borderColor="rgba(125,211,252,0.6)" label="Bogen"
            onDown={() => VirtualInput.pressShoot()} onUp={() => VirtualInput.releaseShoot()}
          >
            <Crosshair className="w-5 h-5 text-sky-300" />
          </ActionBtn>
        </At>
        {COMBAT_SKILLS.map((sk, i) => (
          <At key={sk.id} x={ringX(SKILL_ANGLES[i])} y={ringY(SKILL_ANGLES[i])} size={50}>
            <SkillTouchBtn index={i} pe={childPE} />
          </At>
        ))}
        <At x={SWORD_X} y={SWORD_Y} size={76}>
          <ActionBtn
            pe={childPE}
            size={76} borderColor="rgba(248,113,113,0.75)" bg="rgba(80,20,20,0.6)" label="Schwert"
            onDown={() => VirtualInput.pressAttack()} onUp={() => VirtualInput.releaseAttack()}
          >
            <Sword className="w-8 h-8 text-red-300" />
          </ActionBtn>
        </At>
      </div>

      {/* One-time onboarding */}
      {showOnboarding && !hidden && (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ pointerEvents: childPE, background: 'rgba(0,0,0,0.55)' }}
          onPointerDown={() => onOnboardingDone?.()}
        >
          <div className="mx-6 max-w-md text-center space-y-3">
            <div className="text-amber-200 font-bold text-lg">Steuerung</div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-left text-[13px] text-stone-200">
              <div>👈 <b>Linke Hälfte:</b> Finger auflegen &amp; ziehen zum Laufen</div>
              <div>⚔️ <b>Schwert:</b> Nahkampf-Angriff</div>
              <div>🏹 <b>Bogen:</b> Fernangriff</div>
              <div>💨 <b>Rolle:</b> Ausweichen · bei NPCs erscheint „Reden“</div>
              <div className="col-span-2">🔥 <b>Fähigkeiten</b> um den Schwertknopf: kosten <b>Wut</b> — die sammelst du mit jedem Treffer</div>
            </div>
            <div className="text-stone-400 text-xs">Tippen zum Starten</div>
          </div>
        </div>
      )}
    </div>
  );
}
