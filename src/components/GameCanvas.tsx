import { useEffect, useRef, useState, useCallback } from 'react';
import * as Phaser from 'phaser';
import { createGameConfig } from '../game/GameConfig';
import {
  GAME_EVENTS,
  MAX_HP,
  ZoneId,
  DialogPayload,
  XP_THRESHOLDS,
  MinimapData,
  CombatState,
  LevelUpSkill,
  LevelUpChoice,
  QuestState,
  ShopItem,
  MaterialId,
  CraftStation,
  SideQuestState,
  ObjectiveInfo,
} from '../game/constants';
import { SoundSystem } from '../game/SoundSystem';
import { MusicPlayer } from '../game/MusicPlayer';
import { SettingsSystem, Settings } from '../game/SettingsSystem';
import { SaveSystem } from '../game/SaveSystem';
import { VirtualInput } from '../game/VirtualInput';
import { Quality } from '../game/Quality';
import { HUD } from './HUD';
import { DialogBox } from './DialogBox';
import { GameOverScreen } from './GameOverScreen';
import { PauseMenu } from './PauseMenu';
import { TouchControls } from './TouchControls';
import { LoadingScreen } from './LoadingScreen';
import { SkillChoiceScreen } from './SkillChoiceScreen';
import type { ForgeAction } from '../game/Loot';
import type { DifficultyId } from '../game/Difficulty';
import { TravelScreen, type TravelOption } from './TravelScreen';
import { AchievementsScreen, type AchievementsData } from './AchievementsScreen';
import type { GameStats } from '../game/Achievements';
import { MainMenuScreen } from './MainMenuScreen';
import { VictoryScreen } from './VictoryScreen';
import { ShopScreen } from './ShopScreen';
import { CraftingScreen } from './CraftingScreen';
import { IntroScreen } from './IntroScreen';
import { minimapStore } from './minimapStore';
import { combatStore } from './combatStore';
import { InventoryScreen, type InventoryData } from './InventoryScreen';
import type { ItemSlot } from '../game/Loot';
import { INTRO_PANELS } from '../game/StoryScript';

/** Stable empty dialog (DialogBox resets its page when `lines` changes identity). */
const NO_LINES: string[] = [];

export function GameCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const [hp, setHp] = useState(MAX_HP);
  const [maxHp, setMaxHp] = useState(MAX_HP);
  const [isJumping, setIsJumping] = useState(false);
  const [potions, setPotions] = useState(0);
  const [zone, setZone] = useState<ZoneId>('grasslands');
  const [dialog, setDialog] = useState<DialogPayload | null>(null);
  const [saveNotice, setSaveNotice] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [xp, setXp] = useState(0);
  const [level, setLevel] = useState(1);
  const [nextLevelXp, setNextLevelXp] = useState<number | null>(XP_THRESHOLDS[0]);
  const [levelUpNotice, setLevelUpNotice] = useState<number | null>(null);
  const [shieldCharges, setShieldCharges] = useState(0);
  const [bossHp, setBossHp] = useState<{ hp: number; maxHp: number; phase: number } | null>(null);
  const [skillChoice, setSkillChoice] = useState<{ level: number; skills: LevelUpSkill[]; chosen: LevelUpSkill[] } | null>(null);
  const [paused, setPaused] = useState(false);
  const [victory, setVictory] = useState<{ ngPlus: number; stats?: GameStats; difficulty?: DifficultyId } | null>(null);
  const [travel, setTravel] = useState<TravelOption[] | null>(null);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const [achievementsData, setAchievementsData] = useState<AchievementsData | null>(null);
  const handleTravelOpen = useCallback((d: { options: TravelOption[] }) => { VirtualInput.reset(); setTravel(d.options); }, []);
  /** awakened waystones: the large map's fast-travel list */
  const [waystones, setWaystones] = useState<ZoneId[]>([]);
  const handleWaystones = useCallback((z: ZoneId[]) => setWaystones(z), []);
  const handleTravelTo = useCallback((zone: ZoneId) => {
    setTravel(null);
    gameRef.current?.events.emit(GAME_EVENTS.TRAVEL_TO, zone);
  }, []);
  const handleTravelClose = useCallback(() => {
    setTravel(null);
    gameRef.current?.events.emit(GAME_EVENTS.TRAVEL_CLOSE);
  }, []);
  const handleAchievementsOpen = useCallback(() => {
    setAchievementsOpen(true);
    gameRef.current?.events.emit(GAME_EVENTS.ACHIEVEMENTS_REQUEST);
  }, []);
  const [combo, setCombo] = useState(0);
  const [quest, setQuest] = useState<QuestState | null>(null);
  /** Illustrated story intro on a new game (the game boots underneath). */
  const [showIntro, setShowIntro] = useState(false);
  /** "Neues Ziel" toast when the main quest advances (or the card is tapped). */
  const [questToast, setQuestToast] = useState<QuestState | null>(null);
  const lastQuestLabel = useRef<string | null>(null);
  const [questCompleteNotice, setQuestCompleteNotice] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const handleDifficultyChange = useCallback((d: DifficultyId) => {
    gameRef.current?.events.emit(GAME_EVENTS.SET_DIFFICULTY, d);
  }, []);
  const [shop, setShop] = useState<{ npcName: string; items: ShopItem[]; gold: number } | null>(null);
  const [gold, setGold] = useState(0);
  const [zoneBanner, setZoneBanner] = useState<string | null>(null);
  const [objective, setObjective] = useState<ObjectiveInfo | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [crafting, setCrafting] = useState<{ npcName: string; station: CraftStation; materials: Partial<Record<MaterialId, number>> } | null>(null);
  const [materials, setMaterials] = useState<Partial<Record<MaterialId, number>>>({});
  const [sideQuests, setSideQuests] = useState<SideQuestState[]>([]);
  const [settings, setSettings] = useState<Settings>(() => SettingsSystem.load());
  const [loadProgress, setLoadProgress] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [gameStarted, setGameStarted] = useState(false);
  const [interactKind, setInteractKind] = useState<string | null>(null);
  const levelRef = useRef(1);

  const handleSettingsChange = useCallback((s: Settings) => {
    setSettings(s);
    SettingsSystem.save(s);
    SoundSystem.setVolume(s.volume);
    Quality.setMode(s.quality);
  }, []);

  // Apply initial volume on mount; decode the sampled effects early so the
  // menus already click; every UI button (not the touch pad) gives a soft click
  useEffect(() => {
    SoundSystem.setVolume(settings.volume);
    SoundSystem.loadSamples();
    const onClick = (e: MouseEvent) => {
      const b = (e.target as HTMLElement | null)?.closest?.('button');
      if (b && !b.closest('[data-sfx="off"]')) SoundSystem.playUiClick();
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleHpChange = useCallback((data: { hp: number; maxHp: number }) => {
    setHp(data.hp);
    setMaxHp(data.maxHp);
  }, []);
  const handleJump = useCallback(() => setIsJumping(true), []);
  const handleLand = useCallback(() => setIsJumping(false), []);
  const handleInventoryChange = useCallback((count: number) => setPotions(count), []);
  const handleZoneChange = useCallback((z: ZoneId) => setZone(z), []);
  const handleDialogOpen = useCallback(
    (payload: DialogPayload) => {
      // Clear held/latched touch input so the knight stops walking and the
      // first tap after the dialog isn't swallowed.
      VirtualInput.reset();
      setDialog(payload);
    },
    []
  );
  const handleSaveLoaded = useCallback(() => {
    setSaveNotice(true);
    setTimeout(() => setSaveNotice(false), 2500);
  }, []);
  const handleGameOver = useCallback(() => setGameOver(true), []);
  const handleVictory = useCallback((data: { ngPlus: number; stats?: GameStats; difficulty?: DifficultyId }) => setVictory(data), []);
  const handleComboChange = useCallback((c: number) => setCombo(c), []);
  const handleQuestUpdate = useCallback((q: QuestState | null) => {
    setQuest(q);
    // a new step (not just progress) gets announced with its where/why hint
    if (q && q.label !== lastQuestLabel.current && q.hint) setQuestToast(q);
    lastQuestLabel.current = q?.label ?? null;
  }, []);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleQuestComplete = useCallback((label: string) => {
    setQuestCompleteNotice(label);
    // a newer notice gets its full time (the old timer used to cut it short)
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setQuestCompleteNotice(null), label.startsWith('Tipp: ') ? 5500 : 2800);
  }, []);
  const handleXpChange = useCallback(
    (data: { xp: number; level: number; nextLevelXp: number | null }) => {
      setXp(data.xp);
      setLevel(data.level);
      levelRef.current = data.level;
      setNextLevelXp(data.nextLevelXp);
    },
    []
  );
  const handleLevelUp = useCallback((newLevel: number) => {
    setLevelUpNotice(newLevel);
    setTimeout(() => setLevelUpNotice(null), 2200);
  }, []);
  // Reads the level through a ref: this callback MUST stay referentially
  // stable. It sits (indirectly) behind the game-creation effect — an
  // unstable identity used to destroy and rebuild the whole Phaser game on
  // every level-up (seconds of black screen on phones, lost skill picks).
  const handleLevelUpChoice = useCallback((data: LevelUpChoice) => {
    setSkillChoice({ level: levelRef.current, skills: data.skills, chosen: data.chosen ?? [] });
  }, []);
  // 4 Hz minimap data goes to a tiny store the minimap canvases draw from —
  // routing it through state would re-render this whole tree each time.
  const handleMinimapUpdate = useCallback((data: MinimapData) => minimapStore.set(data), []);
  const handleCombatState = useCallback((data: CombatState) => combatStore.set(data), []);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const inventoryOpenRef = useRef(false);
  const modalRef = useRef(false);
  inventoryOpenRef.current = inventoryOpen;
  const [inventoryData, setInventoryData] = useState<InventoryData | null>(null);
  const [newLoot, setNewLoot] = useState(false);
  const handleInventoryUpdate = useCallback((data: InventoryData) => setInventoryData(data), []);
  const handleLootNew = useCallback(() => { if (!inventoryOpenRef.current) setNewLoot(true); }, []);
  const openInventory = useCallback(() => {
    if (modalRef.current) return; // never on top of a dialog/shop/crafting
    VirtualInput.reset();
    setInventoryOpen(true);
    setNewLoot(false);
    gameRef.current?.events.emit(GAME_EVENTS.INVENTORY_REQUEST);
  }, []);
  const closeInventory = useCallback(() => {
    setInventoryOpen(false);
    gameRef.current?.events.emit(GAME_EVENTS.INVENTORY_CLOSE);
  }, []);
  const equipItem = useCallback((id: string) => gameRef.current?.events.emit(GAME_EVENTS.INVENTORY_EQUIP, id), []);
  const unequipItem = useCallback((slot: ItemSlot) => gameRef.current?.events.emit(GAME_EVENTS.INVENTORY_UNEQUIP, slot), []);
  const salvageItem = useCallback((id: string) => gameRef.current?.events.emit(GAME_EVENTS.INVENTORY_SALVAGE, id), []);
  const handleLoadProgress = useCallback((v: number) => setLoadProgress(v), []);
  const handleLoadComplete = useCallback(() => setLoaded(true), []);

  // Safety net only: with real download progress wired up, the loader
  // normally closes via LOADING_COMPLETE. 60s covers very slow mobile data
  // without hiding the bar while assets are still streaming in.
  useEffect(() => {
    if (!gameStarted || loaded) return;
    const id = setTimeout(() => setLoaded(true), 60000);
    return () => clearTimeout(id);
  }, [gameStarted, loaded]);

  const handleShieldChange = useCallback((charges: number) => setShieldCharges(charges), []);
  const handleBossHp = useCallback(
    (data: { hp: number; maxHp: number; phase: number }) =>
      setBossHp(data.maxHp > 0 ? data : null),
    []
  );

  const handleUsePotion = useCallback(() => {
    gameRef.current?.events.emit(GAME_EVENTS.USE_POTION);
  }, []);

  const handleMapToggle = useCallback((open: boolean) => {
    gameRef.current?.events.emit(open ? GAME_EVENTS.MAP_OPEN : GAME_EVENTS.MAP_CLOSE);
  }, []);

  const handleSkillChosen = useCallback((skill: LevelUpSkill) => {
    setSkillChoice(null);
    gameRef.current?.events.emit(GAME_EVENTS.LEVEL_UP_CHOSEN, skill);
  }, []);

  const closeDialog = useCallback(() => {
    setDialog(null);
    gameRef.current?.events.emit(GAME_EVENTS.DIALOG_CLOSE);
  }, []);

  const handleShopOpen = useCallback((data: { npcName: string; items: ShopItem[]; gold: number }) => {
    VirtualInput.reset();
    setShop(data);
  }, []);

  const handleGoldChange = useCallback((g: number) => setGold(g), []);

  const handleZoneBanner = useCallback((name: string) => {
    setZoneBanner(name);
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => setZoneBanner(null), 2400);
  }, []);

  const handleObjectiveUpdate = useCallback((info: ObjectiveInfo | null) => setObjective(info), []);

  const handleShopBuy = useCallback((itemId: string) => {
    gameRef.current?.events.emit(GAME_EVENTS.SHOP_BUY, itemId);
  }, []);

  const handleShopClose = useCallback(() => {
    setShop(null);
    gameRef.current?.events.emit(GAME_EVENTS.SHOP_CLOSE);
  }, []);

  const handleCraftOpen = useCallback(
    (data: { npcName: string; station: CraftStation; materials: Partial<Record<MaterialId, number>> }) => {
      VirtualInput.reset();
      setCrafting(data);
    },
    []
  );

  // read through a ref: emitting from inside a state updater lets the game's
  // synchronous replies set other components' state mid-render (React warns)
  const craftingRef = useRef(crafting);
  craftingRef.current = crafting;
  const handleCraft = useCallback((recipeId: string) => {
    const cur = craftingRef.current;
    if (cur) gameRef.current?.events.emit(GAME_EVENTS.CRAFT, { recipeId, npcName: cur.npcName });
  }, []);

  const handleForge = useCallback((slot: ItemSlot, action: ForgeAction) => {
    gameRef.current?.events.emit(GAME_EVENTS.FORGE_ITEM, { slot, action });
  }, []);

  const handleCraftClose = useCallback(() => {
    setCrafting(null);
    gameRef.current?.events.emit(GAME_EVENTS.CRAFT_CLOSE);
  }, []);

  const handleMaterialsChange = useCallback(
    (m: Partial<Record<MaterialId, number>>) => setMaterials(m),
    []
  );
  const handleSideQuestsUpdate = useCallback((list: SideQuestState[]) => setSideQuests(list), []);
  const handleInteractAvailable = useCallback((kind: string | null) => setInteractKind(kind), []);

  const handleNewGame = useCallback((slot: number, chosen: DifficultyId) => {
    SaveSystem.setSlot(slot);
    SaveSystem.clear();
    SaveSystem.setPendingDifficulty(chosen);
    setShowIntro(true);
    setGameStarted(true);
  }, []);

  // The quest toast waits until no dialog/intro covers it, then stays 4.5 s
  // (one line — the where/why hint lives in the expandable quest card).
  const toastVisible = !!questToast && !dialog && !showIntro && loaded;
  useEffect(() => {
    if (!toastVisible) return;
    const id = window.setTimeout(() => setQuestToast(null), 4500);
    return () => window.clearTimeout(id);
  }, [toastVisible, questToast]);

  /** Pause → "Zum Hauptmenü": save synchronously, then reload into the main
   *  menu (the same clean restart "Weiter" after a game over uses). */
  const handleMainMenu = useCallback(() => {
    gameRef.current?.events.emit(GAME_EVENTS.SAVE_REQUEST);
    window.location.reload();
  }, []);

  const handleContinue = useCallback((slot: number) => {
    SaveSystem.setSlot(slot);
    setGameStarted(true);
  }, []);

  useEffect(() => {
    if (!gameStarted || !containerRef.current || gameRef.current) return;

    // Apply the persisted quality preference before the game boots; the
    // renderer-based auto detection refines it in AtmosphereSystem.
    Quality.setMode(SettingsSystem.load().quality);

    const config = createGameConfig(containerRef.current);
    const game = new Phaser.Game(config);
    gameRef.current = game;
    if (import.meta.env.DEV) {
      (window as unknown as { __game?: Phaser.Game }).__game = game;
      (window as unknown as { __sound?: unknown }).__sound = { SoundSystem, MusicPlayer };
    }

    game.events.on(GAME_EVENTS.HP_CHANGE, handleHpChange);
    game.events.on(GAME_EVENTS.PLAYER_JUMP, handleJump);
    game.events.on(GAME_EVENTS.PLAYER_LAND, handleLand);
    game.events.on(GAME_EVENTS.INVENTORY_CHANGE, handleInventoryChange);
    game.events.on(GAME_EVENTS.ZONE_CHANGE, handleZoneChange);
    game.events.on(GAME_EVENTS.DIALOG_OPEN, handleDialogOpen);
    game.events.on(GAME_EVENTS.SAVE_LOADED, handleSaveLoaded);
    game.events.on(GAME_EVENTS.GAME_OVER, handleGameOver);
    game.events.on(GAME_EVENTS.XP_CHANGE, handleXpChange);
    game.events.on(GAME_EVENTS.LEVEL_UP, handleLevelUp);
    game.events.on(GAME_EVENTS.MINIMAP_UPDATE, handleMinimapUpdate);
    game.events.on(GAME_EVENTS.COMBAT_STATE, handleCombatState);
    game.events.on(GAME_EVENTS.INVENTORY_UPDATE, handleInventoryUpdate);
    game.events.on(GAME_EVENTS.LOOT_NEW, handleLootNew);
    game.events.on(GAME_EVENTS.LOADING_PROGRESS, handleLoadProgress);
    game.events.on(GAME_EVENTS.LOADING_COMPLETE, handleLoadComplete);
    game.events.on(GAME_EVENTS.SHIELD_CHANGE, handleShieldChange);
    game.events.on(GAME_EVENTS.BOSS_HP, handleBossHp);
    game.events.on(GAME_EVENTS.LEVEL_UP_CHOICE, handleLevelUpChoice);
    game.events.on(GAME_EVENTS.VICTORY, handleVictory);
    game.events.on(GAME_EVENTS.COMBO_CHANGE, handleComboChange);
    game.events.on(GAME_EVENTS.QUEST_UPDATE, handleQuestUpdate);
    game.events.on(GAME_EVENTS.QUEST_COMPLETE, handleQuestComplete);
    game.events.on(GAME_EVENTS.DIFFICULTY_CHANGE, setDifficulty);
    game.events.on(GAME_EVENTS.TRAVEL_OPEN, handleTravelOpen);
    game.events.on(GAME_EVENTS.WAYSTONES_UPDATE, handleWaystones);
    game.events.on(GAME_EVENTS.ACHIEVEMENTS_UPDATE, setAchievementsData);
    game.events.on(GAME_EVENTS.SHOP_OPEN, handleShopOpen);
    game.events.on(GAME_EVENTS.CRAFT_OPEN, handleCraftOpen);
    game.events.on(GAME_EVENTS.MATERIALS_CHANGE, handleMaterialsChange);
    game.events.on(GAME_EVENTS.SIDE_QUESTS_UPDATE, handleSideQuestsUpdate);
    game.events.on(GAME_EVENTS.INTERACT_AVAILABLE, handleInteractAvailable);
    game.events.on(GAME_EVENTS.GOLD_CHANGE, handleGoldChange);
    game.events.on(GAME_EVENTS.ZONE_BANNER, handleZoneBanner);
    game.events.on(GAME_EVENTS.OBJECTIVE_UPDATE, handleObjectiveUpdate);

    return () => {
      game.events.off(GAME_EVENTS.HP_CHANGE, handleHpChange);
      game.events.off(GAME_EVENTS.PLAYER_JUMP, handleJump);
      game.events.off(GAME_EVENTS.PLAYER_LAND, handleLand);
      game.events.off(GAME_EVENTS.INVENTORY_CHANGE, handleInventoryChange);
      game.events.off(GAME_EVENTS.ZONE_CHANGE, handleZoneChange);
      game.events.off(GAME_EVENTS.DIALOG_OPEN, handleDialogOpen);
      game.events.off(GAME_EVENTS.SAVE_LOADED, handleSaveLoaded);
      game.events.off(GAME_EVENTS.GAME_OVER, handleGameOver);
      game.events.off(GAME_EVENTS.XP_CHANGE, handleXpChange);
      game.events.off(GAME_EVENTS.LEVEL_UP, handleLevelUp);
      game.events.off(GAME_EVENTS.MINIMAP_UPDATE, handleMinimapUpdate);
      game.events.off(GAME_EVENTS.COMBAT_STATE, handleCombatState);
      game.events.off(GAME_EVENTS.INVENTORY_UPDATE, handleInventoryUpdate);
      game.events.off(GAME_EVENTS.LOOT_NEW, handleLootNew);
      game.events.off(GAME_EVENTS.LOADING_PROGRESS, handleLoadProgress);
      game.events.off(GAME_EVENTS.LOADING_COMPLETE, handleLoadComplete);
      game.events.off(GAME_EVENTS.SHIELD_CHANGE, handleShieldChange);
      game.events.off(GAME_EVENTS.BOSS_HP, handleBossHp);
      game.events.off(GAME_EVENTS.LEVEL_UP_CHOICE, handleLevelUpChoice);
      game.events.off(GAME_EVENTS.VICTORY, handleVictory);
      game.events.off(GAME_EVENTS.COMBO_CHANGE, handleComboChange);
      game.events.off(GAME_EVENTS.QUEST_UPDATE, handleQuestUpdate);
      game.events.off(GAME_EVENTS.QUEST_COMPLETE, handleQuestComplete);
      game.events.off(GAME_EVENTS.DIFFICULTY_CHANGE, setDifficulty);
      game.events.off(GAME_EVENTS.TRAVEL_OPEN, handleTravelOpen);
      game.events.off(GAME_EVENTS.WAYSTONES_UPDATE, handleWaystones);
      game.events.off(GAME_EVENTS.ACHIEVEMENTS_UPDATE, setAchievementsData);
      game.events.off(GAME_EVENTS.SHOP_OPEN, handleShopOpen);
      game.events.off(GAME_EVENTS.CRAFT_OPEN, handleCraftOpen);
      game.events.off(GAME_EVENTS.MATERIALS_CHANGE, handleMaterialsChange);
      game.events.off(GAME_EVENTS.SIDE_QUESTS_UPDATE, handleSideQuestsUpdate);
      game.events.off(GAME_EVENTS.INTERACT_AVAILABLE, handleInteractAvailable);
      game.events.off(GAME_EVENTS.GOLD_CHANGE, handleGoldChange);
      game.events.off(GAME_EVENTS.ZONE_BANNER, handleZoneBanner);
      game.events.off(GAME_EVENTS.OBJECTIVE_UPDATE, handleObjectiveUpdate);
      game.destroy(true);
      gameRef.current = null;
    };
  // All handlers above are referentially stable (useCallback([]) + refs).
  // The game must be created exactly once per started session — adding a
  // state-derived dep here would destroy and rebuild the whole Phaser game.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameStarted]);

  // any modal UI open? (the equipment screen must not open on top of one)
  modalRef.current = dialog !== null || shop !== null || crafting !== null || skillChoice !== null || paused || gameOver || victory !== null || travel !== null;

  // ESC / P key → pause toggle; F key → fullscreen (skip during game over)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // the equipment screen closes itself on Escape / I
      if (inventoryOpenRef.current) return;
      if ((e.key === 'Escape' || e.key === 'p' || e.key === 'P') && !gameOver) {
        setPaused(p => !p);
      }
      if ((e.key === 'i' || e.key === 'I') && !gameOver && !modalRef.current) openInventory();
      if (e.key === 'f' || e.key === 'F') {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameOver]);

  // Sync pause state to Phaser scene
  useEffect(() => {
    const game = gameRef.current;
    if (!game) return;
    if (paused) {
      game.scene.pause('MainScene');
    } else {
      game.scene.resume('MainScene');
    }
  }, [paused]);

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />
      {!gameStarted && (
        <MainMenuScreen onNewGame={handleNewGame} onContinue={handleContinue} />
      )}
      {/* HUD only once the game runs (it sits above the touch layer, so it
          would otherwise cover the main menu and the loading screen) */}
      {gameStarted && loaded && <HUD
        onOpenInventory={openInventory}
        newLoot={newLoot}
        hp={hp}
        maxHp={maxHp}
        isJumping={isJumping}
        potions={potions}
        gold={gold}
        zone={zone}
        xp={xp}
        level={level}
        nextLevelXp={nextLevelXp}
        showHints={settings.showHints && !settings.showTouchControls}
        showTouchControls={settings.showTouchControls}
        shieldCharges={shieldCharges}
        bossHp={bossHp}
        combo={combo}
        quest={quest}
        sideQuests={sideQuests}
        materials={materials}
        onUsePotion={handleUsePotion}
        onMapToggle={handleMapToggle}
        waystones={waystones}
        onTravel={handleTravelTo}
      />}
      {settings.showFps && gameStarted && <FpsCounter game={gameRef} />}
      {settings.showTouchControls && gameStarted && (
        <TouchControls
          hidden={
            dialog !== null || shop !== null || crafting !== null ||
            skillChoice !== null || paused || gameOver || victory !== null || inventoryOpen || travel !== null
          }
          interactKind={interactKind}
          potionCount={potions}
          onUsePotion={handleUsePotion}
          onPause={() => setPaused(true)}
          showOnboarding={!settings.touchHintSeen && loaded}
          onOnboardingDone={() => handleSettingsChange({ ...settings, touchHintSeen: true })}
        />
      )}
      {levelUpNotice !== null && (
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-50 text-center animate-in fade-in zoom-in duration-300">
          <div className="bg-amber-900/80 border-2 border-amber-400/80 text-amber-200 font-bold
            px-6 py-3 rounded-xl shadow-2xl shadow-amber-900/50">
            <div className="text-xs tracking-widest uppercase text-amber-400 mb-1">Aufgestiegen!</div>
            <div className="text-2xl font-extrabold text-amber-100">Level {levelUpNotice}</div>
            <div className="text-xs text-amber-300 mt-1">HP vollständig wiederhergestellt</div>
          </div>
        </div>
      )}
      {saveNotice && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none z-50
          bg-stone-900/80 border border-amber-600/60 text-amber-300 text-xs font-mono
          px-4 py-2 rounded shadow-lg animate-fade-in">
          Spielstand geladen
        </div>
      )}
      {questCompleteNotice && (() => {
        // one notice channel for new / finished quests and finds — the header
        // says which (it used to read "Aufgabe erfüllt!" even for new quests)
        const unlock = /^(Neuer Auftrag|Neue Aufträge): /.exec(questCompleteNotice);
        const isNew = questCompleteNotice.startsWith('Neue Aufgabe: ') || !!unlock;
        const isPuzzle = questCompleteNotice.startsWith('Rätsel: ') || questCompleteNotice.startsWith('Tipp: ');
        const isTip = questCompleteNotice.startsWith('Tipp: ');
        const isForge = questCompleteNotice.startsWith('Schmiede: ') || questCompleteNotice.startsWith('Wegkristall: ');
        const isAch = questCompleteNotice.startsWith('Erfolg: ');
        const isDone = questCompleteNotice.includes('erfüllt') || questCompleteNotice.startsWith('Erfüllt: ');
        const isTurnIn = questCompleteNotice.includes(' abgegeben!');
        const header = unlock ? unlock[1] : isNew ? 'Neue Aufgabe' : isTip ? 'Tipp' : isAch ? '★ Erfolg'
          : isForge ? questCompleteNotice.split(':')[0] : isPuzzle ? 'Verlies'
          : isDone ? 'Aufgabe erfüllt!' : isTurnIn ? 'Belohnung' : 'Gefunden';
        const body = unlock ? questCompleteNotice.slice(unlock[0].length)
          : isNew ? questCompleteNotice.slice('Neue Aufgabe: '.length)
          : isTip ? questCompleteNotice.slice('Tipp: '.length)
          : isForge || isAch ? questCompleteNotice.slice(questCompleteNotice.indexOf(': ') + 2)
          : questCompleteNotice.startsWith('Erfüllt: ') ? questCompleteNotice.slice('Erfüllt: '.length)
          : isPuzzle ? questCompleteNotice.slice('Rätsel: '.length) : questCompleteNotice;
        const box = isNew ? 'bg-sky-950/85 border-sky-400/70' : isPuzzle || isForge || isAch ? 'bg-stone-950/85 border-amber-500/70' : 'bg-emerald-900/85 border-emerald-400/70';
        const head = isNew ? 'text-sky-300' : isPuzzle || isForge || isAch ? 'text-amber-300' : 'text-emerald-300';
        return (
          <div className="absolute top-[18%] left-1/2 -translate-x-1/2 pointer-events-none z-50 text-center max-w-[70vw]">
            <div className={`border text-emerald-50 px-3 py-1 rounded-lg shadow-xl ${box}`}>
              <div className={`text-[9px] font-bold tracking-widest uppercase ${head}`}>{header}</div>
              <div className="text-xs font-semibold leading-snug">{body}</div>
            </div>
          </div>
        );
      })()}
      {toastVisible && questToast && !paused && (
        <div
          className="absolute top-2 left-1/2 -translate-x-1/2 z-40 max-w-[46vw] rounded-full border border-amber-600/60 bg-stone-950/85 px-3 py-1 shadow-xl animate-in fade-in slide-in-from-top-2 duration-500 cursor-pointer flex items-center gap-1.5 min-w-0"
          onClick={() => setQuestToast(null)}
        >
          <span className="text-[8px] font-bold tracking-widest text-amber-400 uppercase shrink-0">Neues Ziel</span>
          <span className="text-[11px] font-semibold text-amber-100 truncate">{questToast.label}</span>
        </div>
      )}
      {showIntro && gameStarted && <IntroScreen panels={INTRO_PANELS} onDone={() => setShowIntro(false)} />}
      {zoneBanner && (
        <div className="absolute top-[16%] inset-x-0 z-40 pointer-events-none text-center animate-in fade-in zoom-in-95 duration-500">
          <div className="font-serif text-3xl text-amber-100 tracking-[0.3em] uppercase drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
            {zoneBanner}
          </div>
          <div className="mx-auto mt-2 h-px w-44 bg-gradient-to-r from-transparent via-amber-400/70 to-transparent" />
        </div>
      )}
      {objective && gameStarted && loaded &&
        !dialog && !shop && !crafting && !skillChoice && !paused && !gameOver && !victory && !travel && (
        <div className="absolute inset-0 pointer-events-none z-20 flex items-center justify-center">
          <div style={{ transform: `rotate(${objective.angleDeg}deg)` }}>
            <div style={{ transform: 'translateX(min(34vw, 34vh))' }} className="flex items-center">
              <span className="text-amber-300 text-2xl leading-none drop-shadow-[0_0_6px_rgba(0,0,0,0.9)] animate-pulse">➤</span>
            </div>
          </div>
        </div>
      )}
      <DialogBox
        // held back while the story intro is on screen, so Mira's first
        // lines start typing when the player can actually read them
        isOpen={dialog !== null && !showIntro}
        npcName={dialog?.npcName ?? ''}
        lines={dialog?.lines ?? NO_LINES}
        voice={dialog?.voice}
        portrait={dialog?.portrait}
        portraitColumns={dialog?.portraitColumns}
        onClose={closeDialog}
      />
      <GameOverScreen isOpen={gameOver} level={level} xp={xp} zone={zone} />
      <VictoryScreen isOpen={victory !== null} level={level} xp={xp} ngPlus={victory?.ngPlus ?? 0}
        stats={victory?.stats} difficulty={victory?.difficulty} />
      <TravelScreen options={travel} onTravel={handleTravelTo} onClose={handleTravelClose} />
      <AchievementsScreen isOpen={achievementsOpen} data={achievementsData} onClose={() => setAchievementsOpen(false)} />
      <ShopScreen
        isOpen={shop !== null}
        npcName={shop?.npcName ?? ''}
        items={shop?.items ?? []}
        gold={shop?.gold ?? 0}
        onBuy={handleShopBuy}
        onClose={handleShopClose}
      />
      <InventoryScreen
        isOpen={inventoryOpen}
        data={inventoryData}
        onEquip={equipItem}
        onUnequip={unequipItem}
        onSalvage={salvageItem}
        onClose={closeInventory}
      />
      <CraftingScreen
        isOpen={crafting !== null}
        npcName={crafting?.npcName ?? ''}
        station={crafting?.station ?? null}
        materials={materials}
        onCraft={handleCraft}
        equipped={inventoryData?.equipped ?? {}}
        gold={gold}
        onForge={handleForge}
        onClose={handleCraftClose}
      />
      {gameStarted && !loaded && <LoadingScreen progress={loadProgress} />}
      {skillChoice && (
        <SkillChoiceScreen
          level={skillChoice.level}
          skills={skillChoice.skills}
          chosen={skillChoice.chosen}
          onChoose={handleSkillChosen}
        />
      )}
      <PauseMenu
        isOpen={paused && !gameOver}
        onResume={() => setPaused(false)}
        settings={settings}
        onSettingsChange={handleSettingsChange}
        difficulty={difficulty}
        onDifficultyChange={handleDifficultyChange}
        onAchievements={handleAchievementsOpen}
        onMainMenu={handleMainMenu}
      />
    </div>
  );
}

/** Tiny corner FPS readout (Pause → „FPS anzeigen"). Polls the game loop
 *  twice a second instead of re-rendering React every frame. */
function FpsCounter({ game }: { game: React.MutableRefObject<Phaser.Game | null> }) {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setFps(Math.round(game.current?.loop.actualFps ?? 0)), 500);
    return () => window.clearInterval(id);
  }, [game]);
  const color = fps >= 50 ? 'text-emerald-300' : fps >= 30 ? 'text-amber-300' : 'text-red-400';
  return (
    <div className={`fixed top-1 left-1/2 -translate-x-1/2 z-50 pointer-events-none rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] ${color}`}>
      {fps} FPS
    </div>
  );
}
