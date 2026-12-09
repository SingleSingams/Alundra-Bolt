import * as Phaser from 'phaser';
import { Player } from './Player';
import { Enemy, PatrolAxis, EnemyType } from './Enemy';
import { Item, WorldItemType } from './Item';
import { NPC, NPCDefinition } from './NPC';
import {
  createGrassTileset,
  createShadowTexture,
  createHeartTexture,
  createObstacleTextures,
  createParticleTexture,
  createHazardTextures,
  createSecretWallTexture,
  createGroundDetailTexture,
  createLightHaloTexture,
  createSoftParticleTexture,
  createButterflyTexture,
  createBirdTexture,
  createQuestRingTexture,
  createPathStampTexture,
  createOreNodeTexture,
} from './TextureFactory';
import { AtmosphereSystem } from './AtmosphereSystem';
import { JuiceHelper } from './JuiceHelper';
import { CombatSystem } from './CombatSystem';
import { PERFECT_DODGE_EVENT, FIRST_WINDUP_EVENT } from './EnemyAttacks';
import { BOSS_SUMMON_EVENT, BOSS_TUNING } from './BossPatterns';
import { Difficulty, isDifficulty, type DifficultyId } from './Difficulty';
import { emptyStats, newlyUnlocked, type GameStats, type AchievementContext } from './Achievements';
import {
  generateItem, gearStats, salvageYield, ZONE_TIER, RARITY_COLOR, RARITY_HEX, BAG_SIZE, ITEM_SLOTS,
  type Item as LootItem, type ItemSlot, type GearStats, type Rarity,
  forgeCost, upgradeItem, rerollItem, displayName, type ForgeAction,
} from './Loot';
import {
  TILE_SIZE,
  MAP_WIDTH,
  MAP_HEIGHT,
  TILE_VARIANTS,
  WORLD_WIDTH,
  WORLD_HEIGHT,
  CAMERA_LERP,
  GAME_EVENTS,
  ATTACK_DAMAGE,
  PROJECTILE_DAMAGE,
  CHEST_DROP_CHANCE,
  MAX_HP,
  MAX_HP_CAP,
  HAZARD_DAMAGE_INTERVAL,
  InventoryItem,
  ZoneId,
  ZONES,
  TRANSITION_FADE_MS,
  ARRIVAL_SAFE_RADIUS,
  TRANSITION_EDGE_TILES,
  DialogPayload,
  XP_PER_BOSS,
  COMBO_XP_MULT,
  killXp,
  MAX_LEVEL,
  XP_THRESHOLDS,
  MinimapData,
  LevelUpSkill,
  NG_PLUS_HP_MULT,
  NG_PLUS_DAMAGE_MULT,
  SKILL_SYNERGIES,
  QuestState,
  ShopItemId,
  SHOP_ITEMS,
  HEART_HEAL_AMOUNT,
  MaterialId,
  MATERIALS,
  RECIPES,
  RESOURCE_NODE_COUNTS,
  ESSENCE_DROP_CHANCE,
  SideQuestState,
  QuestMarker,
  EliteAffix,
  PACK_BY_ZONE,
  PACK_TYPES,
  ELITE_AFFIXES,
  RANK_REWARD,
  AIM_ASSIST_RANGE,
  AIM_ASSIST_CONE_DEG,
  MELEE_SNAP_RANGE,
  GOLD_BY_ENEMY_TYPE,
  GOLD_DROP_VARIANCE,
  GOLD_BOSS,
  GOLD_SHARD,
  TOTAL_SONG_SHARDS,
  ObjectiveInfo,
  DRESSING,
  MINIMAP_CHUNK_SIZE,
} from './constants';
import { ResourceNode, ResourceKind } from './ResourceNode';
import { Quality } from './Quality';
import {
  getStoryStage,
  INTRO_LINES,
  INTRO_VOICE,
  ZONE_ENTRY_BEATS,
  SHIELD_REVELATION,
  STORY_NPC_LINES,
  STORY_NPC_VOICE,
  BOSS_INTRO,
  ARTHOS_FAREWELL,
  BOSS_PHASE3_VOICE,
  StoryBeat,
  SIDE_QUESTS,
  isSideQuestUnlocked,
  sideQuestsUnlockedBy,
  SideQuestKind,
  ARTHOS_TRACES,
  DUNGEON_BEATS,
  type DungeonBeatId,
  ArthosTrace,
  SHARD_MEMORIES,
  ALL_SHARDS_BEAT,
  MAIN_QUEST_STEPS,
  NPC_BARKS,
  beatForStage,
} from './StoryScript';
import { SaveSystem } from './SaveSystem';
import { Boss } from './Boss';
import { Critter } from './Critter';
import { Projectile, HomingTarget } from './Projectile';
import { SoundSystem } from './SoundSystem';
import { HapticSystem } from './HapticSystem';
import { ZONE_CONFIGS, ZoneConfig, EdgeDirection } from './ZoneConfigs';
import {
  placeTrees,
  placeVillage,
  placeDecorations,
  placeObstacles,
  placeCampfire,
  spawnHazards,
  spawnSecretWall,
} from './WorldBuilder';
import { dressZone, DecorRuntime } from './WorldDressing';
import { InteractionManager } from './InteractionManager';
import { DungeonRuntime, type DungeonLayout } from './DungeonRuntime';
import { MusicPlayer } from './MusicPlayer';
import { buildWalkMask, zonePathTargets, nearestWalkable, type WalkLayout } from './ZonePaths';
import { placeForestMass, removeForestMass } from './ForestMass';

const centerX = WORLD_WIDTH / 2;
const centerY = WORLD_HEIGHT / 2;

const DIRECTION_ANGLES: Record<string, number> = {
  n: -90, ne: -45, e: 0, se: 45,
  s: 90, sw: 135, w: 180, nw: -135,
};
const TRANSITION_ZONE_THICKNESS = TRANSITION_EDGE_TILES * TILE_SIZE;

export class MainScene extends Phaser.Scene {
  private player!: Player;
  private enemies: Enemy[] = [];
  private items: Item[] = [];
  private npcs: NPC[] = [];
  private transitionZones: Array<{ zone: Phaser.GameObjects.Zone; target: ZoneId; edge: EdgeDirection }> = [];
  private treeGroup!: Phaser.GameObjects.Group;
  private decorGroup!: Phaser.GameObjects.Group;
  private decorRuntime = new DecorRuntime(this);
  /** Ambient animals of the current zone (village sheep, hens, dog, Minka). */
  private critters: Critter[] = [];
  /** Fleeing creatures of catch quests (Jorin's hens, Lina's wisps). */
  private questCritters: Array<{ questId: string; critter: Critter }> = [];
  /** Things lying in the world for fetch quests (Minka, Ole's ring). */
  private questItems: Array<{ questId: string; img: Phaser.GameObjects.Image; glint: Phaser.GameObjects.Image | null }> = [];
  private nextNoteAt = 0;
  private groundLayer!: Phaser.Tilemaps.TilemapLayer;
  /** Painted seamless ground texture per zone (replaces the tile look). */
  private groundPaint: Phaser.GameObjects.TileSprite | null = null;
  private obstacles!: Phaser.Physics.Arcade.StaticGroup;
  private treeObstacles!: Phaser.Physics.Arcade.StaticGroup;
  private hazardGroup!: Phaser.Physics.Arcade.StaticGroup;
  private secretWallGroup!: Phaser.Physics.Arcade.StaticGroup;
  /** labyrinth puzzle objects (blocks, levers, crystals): solid, struck by the sword */
  private puzzleSolids!: Phaser.Physics.Arcade.StaticGroup;
  private dungeon!: DungeonRuntime;
  private dungeonLayout: DungeonLayout | null = null;
  /** path zones (forest, Silberufer): walkable mask and its inverse for the minimap */
  private walkLayout: WalkLayout | null = null;
  private pathSolid: Uint8Array | null = null;
  /** hand-placed spots outside the configs that must lie on a path */
  private static readonly ZONE_PATH_EXTRA: Partial<Record<ZoneId, Array<[number, number]>>> = {
    forest: [[20, 28], [24, 28], [10, 13]], // the two campfires + the hunters' fire
  };
  private hazardCooldown = 0;

  // Stats (replaced the old 3-slot inventory — upgrades can no longer fall out)
  private potions = 0;
  private attackBonus = 0;
  private gold = 0;
  private bossDefeated = false;
  private collectedShards = new Set<string>();
  private materials: Partial<Record<MaterialId, number>> = {};
  private sideQuests: Record<string, number> = {};
  private resourceNodes: ResourceNode[] = [];
  private currentZone: ZoneId = 'grasslands';
  private isTransitioning = false;
  private currentAttackDamage = ATTACK_DAMAGE;
  private currentProjectileDamage = PROJECTILE_DAMAGE;
  private boss: Boss | null = null;
  private projectiles: Projectile[] = [];
  private xp = 0;
  private level = 1;
  /** True while a modal (dialog/shop/crafting) pauses the world. */
  private worldPaused = false;
  private minimapThrottle = 0;
  private objectiveTimer = 0;
  private sparkleTimer = 0;
  /** Unseen Arthos traces in the current zone (proximity story beats). */
  private activeTraces: Array<{ trace: ArthosTrace; glint: Phaser.GameObjects.Image | null }> = [];
  private mapOpen = false;
  private saveDirty = false;
  private saveFlushTimer = 0;
  private fpsProbeTimer = 0;
  private fpsProbeDone = false;
  /** Colliders created per zone load; destroyed in clearZoneContent so they
   *  don't accumulate across zone changes. */
  private zoneColliders: Phaser.Physics.Arcade.Collider[] = [];
  private useItemKey!: Phaser.Input.Keyboard.Key;
  private killedEnemyIds = new Set<string>();
  private exploredChunks = new Set<string>();
  private readonly CHUNK_SIZE = MINIMAP_CHUNK_SIZE;
  /** Last known main-quest target in this zone (for the minimap marker). */
  private objectiveTarget: { x: number; y: number } | null = null;
  private ngPlus = 0;
  private combo = 0;
  private comboResetTimer = 0;
  private readonly COMBO_RESET_MS = 3000;
  private chosenSkills: LevelUpSkill[] = [];
  private openedSecrets = new Set<string>();
  private piercingShots = 0;
  private parryXpBonus = 0;
  private enhancedPotions = false;
  private doubleShot = false;
  private vampireActive = false;
  private vampireCooldown = 0;
  private vampireHealAmount = 1;
  private dashUnlocked = false;
  private juice!: JuiceHelper;
  private combat!: CombatSystem;
  // ── loot & gear ──
  private equipment: Partial<Record<ItemSlot, LootItem>> = {};
  private bag: LootItem[] = [];
  private gear: GearStats = gearStats({});
  private groundLoot: Array<{ item: LootItem; img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; beam?: Phaser.GameObjects.Image; bagFullAt: number }> = [];
  private inventoryOpen = false;
  private atmosphere!: AtmosphereSystem;
  private seenStoryBeats = new Set<string>();
  private pendingVictory: { ngPlus: number; level: number; xp: number } | null = null;
  /** run statistics + bestiary (Achievements.ts) */
  private stats: GameStats = emptyStats();
  private achievements = new Set<string>();
  private questKills = 0;
  private questShieldFound = false;
  private questBossKilled = false;
  private interactionMgr!: InteractionManager;

  constructor() {
    super({ key: 'MainScene' });
  }

  preload(): void {
    createGrassTileset(this);
    createShadowTexture(this);
    createHeartTexture(this);
    Projectile.ensureTexture(this);
  }

  create(): void {
    this.physics.world.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    this.buildTilemap();
    createObstacleTextures(this);
    createParticleTexture(this);
    createHazardTextures(this);
    createSecretWallTexture(this);
    createGroundDetailTexture(this);
    createLightHaloTexture(this);
    createSoftParticleTexture(this);
    createButterflyTexture(this);
    createBirdTexture(this);
    createQuestRingTexture(this);
    createPathStampTexture(this);
    createOreNodeTexture(this);
    Item.ensureTextures(this);
    NPC.ensureTextures(this);

    // Large soft light/dark patches over the tiled ground — breaks repetition
    // Painted ground: one seamless 512px texture per zone family, tiled over
    // the world. Sits above the (fallback) tilemap; the soft detail overlay
    // on top breaks up visible repetition.
    if (this.textures.exists('ground-grass')) {
      this.groundPaint = this.add.tileSprite(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH, WORLD_HEIGHT, 'ground-grass');
      this.groundPaint.setTileScale(0.62);
      this.groundPaint.setDepth(0.01);
      // Fully covered — don't pay for drawing 3600 tiles underneath.
      this.groundLayer.setVisible(false);
    }
    const groundDetail = this.add.tileSprite(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, WORLD_WIDTH, WORLD_HEIGHT, 'ground-detail');
    groundDetail.setDepth(0.02);
    groundDetail.setAlpha(this.groundPaint ? 0.35 : 0.8);

    this.juice = new JuiceHelper(this);
    SoundSystem.loadSamples();
    this.atmosphere = new AtmosphereSystem(this);

    this.obstacles = this.physics.add.staticGroup();
    this.treeObstacles = this.physics.add.staticGroup();
    this.hazardGroup = this.physics.add.staticGroup();
    this.secretWallGroup = this.physics.add.staticGroup();
    this.puzzleSolids = this.physics.add.staticGroup();
    this.treeGroup = this.add.group();
    this.decorGroup = this.add.group();
    this.dungeon = new DungeonRuntime({
      scene: this,
      obstacles: this.obstacles,
      solids: this.puzzleSolids,
      decorGroup: this.decorGroup,
      atmosphere: this.atmosphere,
      isDone: (key) => this.openedSecrets.has(key),
      markDone: (key) => { this.openedSecrets.add(key); this.saveCurrentState(); },
      notify: (text) => this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, `Rätsel: ${text}`),
      beat: (id) => this.showDungeonBeat(id),
      hurtPlayer: (x, y) => {
        if (this.hazardCooldown > 0) return;
        this.player.takeDamage(Difficulty.damage(1), x, y);
        this.hazardCooldown = HAZARD_DAMAGE_INTERVAL;
      },
      showGate: (x, y) => this.glanceAt(x, y),
    });

    this.player = new Player(this, centerX, centerY);
    this.combat = new CombatSystem({
      scene: this,
      player: this.player,
      juice: this.juice,
      enemies: () => this.enemies,
      boss: () => this.boss,
      baseDamage: () => this.currentAttackDamage,
      bonusCrit: () => this.gear.stats.crit / 100,
      furyMult: () => 1 + this.gear.stats.fury / 100,
      killCallback: (enemy) => { const eid = enemy.name, etype = enemy.enemyType, rank = enemy.rank; return (ex, ey) => this.onEnemyDeath(ex, ey, eid, etype, rank); },
      bossKillCallback: () => (bx, by) => this.onBossDeath(bx, by),
      onHit: () => {
        this.incrementCombo();
        if (this.vampireActive && this.vampireCooldown <= 0) {
          this.player.heal(this.vampireHealAmount);
          this.vampireCooldown = 3000;
          this.juice.showDamageNumber(this.player.x, this.player.y - 20, this.vampireHealAmount, true);
        }
      },
    });
    this.setupPersistentColliders();

    this.interactionMgr = new InteractionManager(
      this.game, this.player, this.items, this.npcs, this.resourceNodes, this.juice,
      {
        grantItem: (item) => this.grantItem(item),
        addMaterial: (id, amount) => this.addMaterial(id, amount),
        onNpcTalked: (npcId) => this.onNpcTalked(npcId),
        openCrafting: (npc) => this.openCrafting(npc.npcName, npc.station!),
        saveCurrentState: () => this.saveCurrentState(),
        getNpcLines: (npcId) => {
          const quest = this.consumeQuestDialog();
          const stage = getStoryStage(this.questKills, this.questShieldFound, this.questBossKilled);
          const story = STORY_NPC_LINES[npcId]?.[stage] ?? null;
          // One-time quest dialogs (offer/thanks/delivery) outrank the story
          // override; reminder lines yield to it.
          this.lastNpcVoice = quest?.important ? quest.voice : undefined;
          if (quest?.important) return quest.lines;
          if (story) {
            this.lastNpcVoice = STORY_NPC_VOICE[npcId]?.[stage];
            // heard it: her ✓ goes away
            const key = `npc:${npcId}:${stage}`;
            if (!this.seenStoryBeats.has(key)) {
              this.seenStoryBeats.add(key);
              this.saveCurrentState();
              this.time.delayedCall(0, () => this.refreshQuestMarkers());
            }
          }
          return story ?? quest?.lines ?? null;
        },
        getNpcVoice: () => this.lastNpcVoice,
        getPotions: () => this.potions,
        addPotions: (delta) => this.addPotions(delta),
        addGold: (amount) => this.addGold(amount),
        collectShard: (id) => this.collectShard(id),
        isEnhancedPotions: () => this.enhancedPotions,
        getCurrentZone: () => this.currentZone,
        onChestOpened: (chest) => this.onTreasureChestOpened(chest),
        getGold: () => this.gold,
        nearAwakeWaystone: () => !!this.waystone && this.travelTargets().length > 0 && this.nearWaystone(46),
        useWaystone: () => this.openWaystoneMenu(),
      },
    );

    // Apply ALL save fields BEFORE loading the zone: killed enemies, NG+ and
    // bossDefeated steer what spawns there.
    const save = SaveSystem.load();
    // a new game starts with the difficulty picked in the slot menu
    Difficulty.set(save?.difficulty ?? SaveSystem.getPendingDifficulty());
    if (save) {
      this.xp = save.xp;
      this.level = save.level;
      this.ngPlus = save.ngPlus;
      this.killedEnemyIds = new Set(save.killedEnemies);
      this.chosenSkills = save.chosenSkills;
      this.openedSecrets = new Set(save.openedSecrets);
      this.questKills = save.questKills;
      this.questShieldFound = save.questShieldFound;
      this.questBossKilled = save.questBossKilled;
      this.materials = save.materials;
      this.sideQuests = save.sideQuests;
      this.seenStoryBeats = new Set(save.seenStoryBeats);
      this.potions = save.potions;
      this.attackBonus = save.attackBonus;
      this.gold = save.gold;
      this.bossDefeated = save.bossDefeated;
      this.collectedShards = new Set(save.collectedShards);
      this.currentProjectileDamage = save.projectileDamage;
      this.equipment = save.equipment;
      this.bag = save.bag;
      this.stats = save.stats;
      this.achievements = new Set(save.achievements);
      // older saves: count what they already opened
      this.stats.chests = Math.max(this.stats.chests, save.openedSecrets.filter(k => k.startsWith('chest:')).length);
      this.gear = gearStats(this.equipment);
      this.applySkillEffects();
      this.player.setHp(save.hp);
      this.player.setShieldCharges(save.shieldCharges);
    }

    this.loadZone(save?.zone ?? 'grasslands', null);

    // Restore the exact position (legacy saves without one keep the centre;
    // saves from the old 60x60 maps can lie outside today's smaller world).
    if (save && save.posX !== null && save.posY !== null
      && save.posX > TILE_SIZE && save.posX < WORLD_WIDTH - TILE_SIZE
      && save.posY > TILE_SIZE && save.posY < WORLD_HEIGHT - TILE_SIZE) {
      // labyrinth saves from before the walls existed: onto the nearest floor
      let p = this.dungeonLayout
        ? this.dungeon.snap(save.posX, save.posY + 12, this.dungeonLayout.lockedRooms)
        : { x: save.posX, y: save.posY + 12 };
      if (this.walkLayout) {
        // a save from before the forest paths existed: onto the nearest path
        const [tx, ty] = nearestWalkable(this.walkLayout.mask, Math.floor(p.x / TILE_SIZE), Math.floor(p.y / TILE_SIZE));
        if (tx !== Math.floor(p.x / TILE_SIZE) || ty !== Math.floor(p.y / TILE_SIZE)) p = { x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 };
      }
      this.player.setPosition(p.x, p.y - 12);
      (this.player.body as Phaser.Physics.Arcade.Body).reset(p.x, p.y - 12);
      this.player.setDepth(this.player.y + 1);
    }
    this.clearArrival();

    this.setupCamera();
    this.setupDepth();

    if (save) {
      this.emitPotionsChange();
      this.game.events.emit(GAME_EVENTS.XP_CHANGE, {
        xp: this.xp, level: this.level, nextLevelXp: XP_THRESHOLDS[this.level - 1] ?? null,
      });
      this.game.events.emit(GAME_EVENTS.SHIELD_CHANGE, this.player.getShieldCharges());
      this.game.events.emit(GAME_EVENTS.SAVE_LOADED);
    } else {
      this.emitPotionsChange();
      this.game.events.emit(GAME_EVENTS.XP_CHANGE, {
        xp: 0, level: 1, nextLevelXp: XP_THRESHOLDS[0],
      });
      this.game.events.emit(GAME_EVENTS.SHIELD_CHANGE, 0);
      this.time.delayedCall(900, () => {
        const introPayload: DialogPayload = {
          npcName: 'Mira die Dorfälteste',
          portrait: 'assets/portraits/mira.webp',
          lines: INTRO_LINES,
          voice: INTRO_VOICE,
        };
        this.player.setDialogActive(true);
        SoundSystem.playMirasSong('lullaby');
        this.game.events.emit(GAME_EVENTS.DIALOG_OPEN, introPayload);
      });
    }

    this.emitQuestState();
    this.emitMaterialsChange();
    this.emitSideQuests();
    this.game.events.emit(GAME_EVENTS.GOLD_CHANGE, this.gold);
    this.useItemKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.E);

    // The world stands still while the player reads or shops: the boss can
    // no longer shoot into an open dialog.
    this.game.events.on(GAME_EVENTS.DIALOG_OPEN, this.pauseWorld, this);
    this.game.events.on(GAME_EVENTS.SHOP_OPEN, this.pauseWorld, this);
    this.game.events.on(GAME_EVENTS.CRAFT_OPEN, this.pauseWorld, this);

    this.game.events.on(GAME_EVENTS.DIALOG_CLOSE, () => {
      this.resumeWorld();
      this.interactionMgr.closeDialog();
      if (this.pendingVictory) {
        const data = this.pendingVictory;
        this.pendingVictory = null;
        this.time.delayedCall(400, () => this.game.events.emit(GAME_EVENTS.VICTORY, this.victoryPayload(data)));
      }
    }, this);
    this.game.events.on(GAME_EVENTS.PLAYER_DAMAGED, this.onPlayerDamaged, this);
    this.game.events.on(GAME_EVENTS.SHIELD_BLOCK, this.onShieldBlock, this);
    // the finisher (3rd hit) gets the heavy swing
    this.game.events.on(GAME_EVENTS.PLAYER_ATTACK, () => SoundSystem.playAttack(this.player.getComboStep() >= 2), this);
    this.game.events.on(GAME_EVENTS.PLAYER_JUMP, () => SoundSystem.playDodge(), this);
    this.game.events.on(GAME_EVENTS.USE_POTION, () => this.interactionMgr.handleUsePotion(), this);
    this.game.events.on(GAME_EVENTS.LEVEL_UP_CHOSEN, this.handleSkillChosen, this);
    this.game.events.on(GAME_EVENTS.SHOP_BUY, this.handleShopBuy, this);
    this.game.events.on(GAME_EVENTS.SHOP_CLOSE, () => {
      this.resumeWorld();
      this.interactionMgr.closeDialog();
    }, this);
    this.game.events.on(GAME_EVENTS.CRAFT, this.handleCraft, this);
    this.game.events.on(GAME_EVENTS.FORGE_ITEM, this.handleForge, this);
    this.game.events.on(GAME_EVENTS.ACHIEVEMENTS_REQUEST, this.emitAchievements, this);
    this.game.events.on(GAME_EVENTS.TRAVEL_TO, this.onTravelTo, this);
    this.game.events.on(GAME_EVENTS.TRAVEL_CLOSE, this.onTravelClose, this);
    this.game.events.on(GAME_EVENTS.SAVE_REQUEST, this.onSaveRequest, this);
    this.game.events.on(GAME_EVENTS.GAME_OVER, this.onGameOverStats, this);
    this.game.events.on(GAME_EVENTS.INVENTORY_REQUEST, this.onInventoryRequest, this);
    this.game.events.on(GAME_EVENTS.INVENTORY_CLOSE, this.onInventoryClose, this);
    this.game.events.on(GAME_EVENTS.INVENTORY_EQUIP, this.equipItem, this);
    this.game.events.on(GAME_EVENTS.INVENTORY_UNEQUIP, this.unequipItem, this);
    this.game.events.on(GAME_EVENTS.INVENTORY_SALVAGE, this.salvageItem, this);
    this.game.events.on(GAME_EVENTS.CRAFT_CLOSE, () => {
      this.resumeWorld();
      this.interactionMgr.closeDialog();
    }, this);

    // Minimap data is only computed/emitted while the map panel is open.
    this.game.events.on(GAME_EVENTS.MAP_OPEN, this.onMapOpen, this);
    this.game.events.on(GAME_EVENTS.MAP_CLOSE, this.onMapClose, this);

    this.game.events.on(GAME_EVENTS.SET_DIFFICULTY, this.onSetDifficulty, this);
    this.game.events.emit(GAME_EVENTS.DIFFICULTY_CHANGE, Difficulty.id);

    // Telegraphed enemy attacks: perfect dodge + the one-time tip.
    this.events.off(PERFECT_DODGE_EVENT);
    this.events.on(PERFECT_DODGE_EVENT, this.onPerfectDodge, this);
    this.events.off(FIRST_WINDUP_EVENT);
    this.events.on(FIRST_WINDUP_EVENT, this.onFirstWindup, this);

    // Flush pending saves when the tab/app goes to background (phone!).
    const onVisibility = () => { if (document.hidden) this.flushSave(); };
    document.addEventListener('visibilitychange', onVisibility);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.flushSave();
      this.endSlowMo();
      document.removeEventListener('visibilitychange', onVisibility);
      this.game.events.off(GAME_EVENTS.DIALOG_OPEN, this.pauseWorld, this);
      this.game.events.off(GAME_EVENTS.SHOP_OPEN, this.pauseWorld, this);
      this.game.events.off(GAME_EVENTS.CRAFT_OPEN, this.pauseWorld, this);
      this.game.events.off(GAME_EVENTS.DIALOG_CLOSE, undefined, this);
      this.game.events.off(GAME_EVENTS.PLAYER_DAMAGED, this.onPlayerDamaged, this);
      this.game.events.off(GAME_EVENTS.SET_DIFFICULTY, this.onSetDifficulty, this);
      this.game.events.off(GAME_EVENTS.SHIELD_BLOCK, this.onShieldBlock, this);
      this.game.events.off(GAME_EVENTS.PLAYER_ATTACK, undefined, this);
      this.game.events.off(GAME_EVENTS.USE_POTION, undefined, this);
      this.game.events.off(GAME_EVENTS.LEVEL_UP_CHOSEN, this.handleSkillChosen, this);
      this.game.events.off(GAME_EVENTS.SHOP_BUY, this.handleShopBuy, this);
      this.game.events.off(GAME_EVENTS.SHOP_CLOSE, undefined, this);
      this.game.events.off(GAME_EVENTS.CRAFT, this.handleCraft, this);
      this.game.events.off(GAME_EVENTS.FORGE_ITEM, this.handleForge, this);
      this.game.events.off(GAME_EVENTS.ACHIEVEMENTS_REQUEST, this.emitAchievements, this);
      this.game.events.off(GAME_EVENTS.TRAVEL_TO, this.onTravelTo, this);
      this.game.events.off(GAME_EVENTS.TRAVEL_CLOSE, this.onTravelClose, this);
      this.game.events.off(GAME_EVENTS.SAVE_REQUEST, this.onSaveRequest, this);
      this.game.events.off(GAME_EVENTS.GAME_OVER, this.onGameOverStats, this);
      this.game.events.off(GAME_EVENTS.INVENTORY_REQUEST, this.onInventoryRequest, this);
      this.game.events.off(GAME_EVENTS.INVENTORY_CLOSE, this.onInventoryClose, this);
      this.game.events.off(GAME_EVENTS.INVENTORY_EQUIP, this.equipItem, this);
      this.game.events.off(GAME_EVENTS.INVENTORY_UNEQUIP, this.unequipItem, this);
      this.game.events.off(GAME_EVENTS.INVENTORY_SALVAGE, this.salvageItem, this);
      this.game.events.off(GAME_EVENTS.CRAFT_CLOSE, undefined, this);
      this.game.events.off(GAME_EVENTS.MAP_OPEN, this.onMapOpen, this);
      this.game.events.off(GAME_EVENTS.MAP_CLOSE, this.onMapClose, this);
    });
  }

  // ─── World pause (dialogs / shop / crafting) ──────────────────────────────

  private pauseWorld(): void {
    if (this.worldPaused) return;
    this.worldPaused = true;
    this.juice.worldPaused = true;
    this.physics.world.pause();
    // Safety net for modal dialogs opened outside the InteractionManager
    // (story beats fired by events, the boss's phase-3 line).
    this.player.setDialogActive(true);
  }

  private resumeWorld(): void {
    if (!this.worldPaused) return;
    this.worldPaused = false;
    this.juice.worldPaused = false;
    this.physics.world.resume();
    this.player.setDialogActive(false);
  }

  private onMapOpen(): void {
    this.mapOpen = true;
    this.emitMinimapUpdate(); // immediate first frame for the panel
  }

  private onMapClose(): void {
    this.mapOpen = false;
  }

  // ─── Tilemap ──────────────────────────────────────────────────────────────

  private buildTilemap(): void {
    // Tiles are authored at 2x (64px) for crisper detail; the layer is scaled
    // back to 0.5 so the world stays MAP_WIDTH×MAP_HEIGHT at TILE_SIZE px.
    const texTile = TILE_SIZE * 2;
    const map = this.make.tilemap({
      tileWidth: texTile, tileHeight: texTile,
      width: MAP_WIDTH, height: MAP_HEIGHT,
    });
    const tileset = map.addTilesetImage('grass-tiles', 'grass-tiles', texTile, texTile, 0, 0, 0);
    if (!tileset) throw new Error('Failed to add tileset');
    const layer = map.createBlankLayer('ground', tileset, 0, 0);
    if (!layer) throw new Error('Failed to create layer');
    layer.setScale(0.5);
    this.groundLayer = layer;
    const weights = [0, 0, 0, 1, 1, 2, 3, 4];
    for (let y = 0; y < MAP_HEIGHT; y++)
      for (let x = 0; x < MAP_WIDTH; x++)
        layer.putTileAt(weights[Math.floor(Math.random() * weights.length)] % TILE_VARIANTS, x, y);
  }

  // ─── Zone loading ─────────────────────────────────────────────────────────

  private loadZone(zone: ZoneId, enteredFrom: EdgeDirection | null): void {
    this.currentZone = zone;
    const config = ZONE_CONFIGS[zone];
    this.clearZoneContent();
    this.exploredChunks.clear();
    this.groundLayer.setTint(ZONES[zone].tint);
    if (this.groundPaint) {
      const groundKey = zone === 'grasslands' || zone === 'lakeside' ? 'ground-grass'
        : zone === 'forest' ? 'ground-forest'
        : zone === 'boss_room' ? 'ground-boss'
        : 'ground-dungeon';
      if (this.textures.exists(groundKey)) this.groundPaint.setTexture(groundKey);
      // Per-zone grading: the ground must stay calmer and darker than the
      // characters so they read clearly on top of it.
      const look: Record<ZoneId, { scale: number; tint: number }> = {
        lakeside:         { scale: 0.62, tint: 0xeef5e6 },
        grasslands:       { scale: 0.62, tint: 0xffffff },
        forest:           { scale: 0.8,  tint: 0x9aa892 },
        dungeon:          { scale: 0.42, tint: 0x8e8c98 },
        dungeon_interior: { scale: 0.42, tint: 0x6f6a80 },
        boss_room:        { scale: 0.55, tint: 0xbfb0d0 },
      };
      const l = look[zone];
      this.groundPaint.setTileScale(l.scale);
      if (l.tint === 0xffffff) this.groundPaint.clearTint();
      else this.groundPaint.setTint(l.tint);
    }

    // Seeded layout RNG: the same zone looks the same every visit of a run —
    // landmarks stay landmarks. NG+ reshuffles.
    const rng = new Phaser.Math.RandomDataGenerator([`${zone}:${this.ngPlus}`]);

    // Labyrinth zones: walls, gates and puzzles come first; everything else
    // is placed on their floor.
    const maze = config.maze ? this.dungeon.build(zone, config.maze, config.puzzles) : null;
    this.dungeonLayout = maze;
    const allRooms = maze ? maze.maze.rooms.map(r => r.id) : [];
    const snapTile = (tx: number, ty: number, avoid: string[]) => {
      const p = this.dungeon.snap(tx * TILE_SIZE + TILE_SIZE / 2, ty * TILE_SIZE + TILE_SIZE / 2, avoid);
      return { tx: Math.floor(p.x / TILE_SIZE), ty: Math.floor(p.y / TILE_SIZE) };
    };

    // Path zones: dense forest with a fixed road, clearings and side paths
    const walk = !maze && config.paths
      ? buildWalkMask(config.paths, config.clearings ?? [], zonePathTargets(zone, config,
        { traces: ARTHOS_TRACES, quests: SIDE_QUESTS }, TILE_SIZE, MainScene.ZONE_PATH_EXTRA[zone] ?? []))
      : null;
    this.walkLayout = walk;
    this.pathSolid = walk ? walk.mask.map(v => (v ? 0 : 1)) : null;

    const protectedTiles = new Set<string>(maze?.protectedTiles ?? []);
    if (walk) for (let i = 0; i < walk.mask.length; i++) if (!walk.mask[i]) protectedTiles.add(`${i % MAP_WIDTH},${Math.floor(i / MAP_WIDTH)}`);
    for (const spawn of config.enemySpawns) protectedTiles.add(`${spawn.tx},${spawn.ty}`);
    for (const spawn of config.heartSpawns) protectedTiles.add(`${spawn.tx},${spawn.ty}`);
    for (const q of SIDE_QUESTS) {
      const tiles = [...(q.fetch?.zone === zone ? q.fetch.spots : []), ...(q.guardian?.zone === zone ? [q.guardian] : [])];
      for (const t of tiles)
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++)
            protectedTiles.add(`${t.tx + dx},${t.ty + dy}`);
    }
    for (const npc of config.npcs) {
      const tx = Math.floor(npc.x / TILE_SIZE);
      const ty = Math.floor(npc.y / TILE_SIZE);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          protectedTiles.add(`${tx + dx},${ty + dy}`);
    }
    for (const c of config.clearings ?? [])
      for (let dy = -c.r; dy <= c.r; dy++)
        for (let dx = -c.r; dx <= c.r; dx++)
          protectedTiles.add(`${c.tx + dx},${c.ty + dy}`);
    // Keep the secret wall approachable from every side.
    if (config.secretWall) {
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++)
          protectedTiles.add(`${config.secretWall.tx + dx},${config.secretWall.ty + dy}`);
    }

    const treeTints: Partial<Record<ZoneId, number[]>> = {
      grasslands: [0xffffff, 0xf1f5e6, 0xe2ead6],
      forest: [0xd9e4cf, 0xc6d4ba, 0xe6eddc],
    };
    if (walk) {
      placeForestMass(this, this.treeGroup, this.decorGroup, this.obstacles, walk.mask, zone, treeTints[zone] ?? [0xffffff, 0xeef3e4, 0xdde8d2]);
    } else if (!maze) {
      placeTrees(this, this.treeGroup, config.numTrees, rng, protectedTiles, treeTints[zone]);
      placeObstacles(this, this.obstacles, this.treeObstacles, config.obstacleDensity, protectedTiles, rng);
    }
    // Grade the painted boulders into the zone's light (they're daylight-lit).
    const rockTint: Partial<Record<ZoneId, number>> = {
      forest: 0xa3ad96, dungeon: 0x9a98a6, dungeon_interior: 0x85809a, boss_room: 0x9d8cb0,
    };
    const rt = rockTint[zone];
    if (rt !== undefined) {
      for (const o of this.obstacles.getChildren()) {
        const img = o as Phaser.Physics.Arcade.Image;
        if (img.texture?.key === 'decor-rock') img.setTint(rt);
      }
    }
    if (!maze && !walk) placeDecorations(this, this.decorGroup, this.currentZone, protectedTiles, rng);
    if (this.currentZone === 'grasslands') placeVillage(this, this.obstacles, this.decorGroup);
    if (this.currentZone === 'forest') {
      placeCampfire(this, this.decorGroup, centerX - 50, centerY + 195, this.atmosphere);
      placeCampfire(this, this.decorGroup, centerX + 80, centerY + 195, this.atmosphere);
      placeCampfire(this, this.decorGroup, 340, 430, this.atmosphere); // hunters' camp
    }
    const dressed = dressZone({
      scene: this, decorGroup: this.decorGroup, obstacles: this.obstacles,
      zone, protectedTiles, rng, atmosphere: this.atmosphere, maze: !!maze,
      walk: walk && config.paths ? { road: config.paths.road, branches: walk.branches } : undefined,
    });
    this.atmosphere.applyZone(zone);
    this.spawnResourceNodes(zone, protectedTiles);
    this.spawnTreasureChests(zone, rng, protectedTiles, maze);
    this.spawnEnemies(config.enemySpawns, maze ? (tx, ty) => snapTile(tx, ty, allRooms) : undefined);
    this.spawnInitialItems(maze ? config.heartSpawns.map(h => snapTile(h.tx, h.ty, maze.lockedRooms)) : config.heartSpawns);
    if (config.hazardSpawns) {
      spawnHazards(this, this.hazardGroup, maze
        ? config.hazardSpawns.map(h => ({ ...h, ...snapTile(h.tx, h.ty, allRooms) }))
        : config.hazardSpawns);
    }
    if (config.secretWall) {
      const w = config.secretWall;
      const secretId = `${this.currentZone}:${w.key ?? `${w.tx},${w.ty}`}`;
      const [stx, sty] = maze?.secretTile ?? [w.tx, w.ty];
      if (!this.openedSecrets.has(secretId))
        spawnSecretWall(this, this.secretWallGroup, secretId, { ...w, tx: stx, ty: sty });
    }
    const npcTiles = config.puzzles?.npcTiles;
    this.spawnNPCs(npcTiles
      ? config.npcs.map(n => (npcTiles[n.id] ? { ...n, x: npcTiles[n.id][0] * TILE_SIZE + TILE_SIZE / 2, y: npcTiles[n.id][1] * TILE_SIZE + TILE_SIZE / 2 } : n))
      : config.npcs);
    this.spawnZoneLife(zone);

    // Arthos' traces: unseen proximity story beats in this zone get a soft
    // glint so wandering players notice something is there.
    this.activeTraces = ARTHOS_TRACES
      .filter(t => t.zone === zone && !this.seenStoryBeats.has(t.id))
      .map(t => (maze ? { ...t, ...snapTile(t.tx, t.ty, maze.lockedRooms) } : t))
      .map(trace => {
        let glint: Phaser.GameObjects.Image | null = null;
        if (this.textures.exists('particle-soft')) {
          glint = this.add.image(
            trace.tx * TILE_SIZE + TILE_SIZE / 2,
            trace.ty * TILE_SIZE + TILE_SIZE / 2,
            'particle-soft',
          ).setTint(0xbfdbfe).setBlendMode(Phaser.BlendModes.ADD).setScale(1.1).setDepth(2);
          this.tweens.add({
            targets: glint,
            alpha: { from: 0.25, to: 0.8 },
            scale: { from: 0.8, to: 1.3 },
            yoyo: true, repeat: -1, duration: 1100, ease: 'Sine.easeInOut',
          });
          this.decorGroup.add(glint);
        }
        return { trace, glint };
      });

    // Song shards (Liedfragmente): 6 collectibles across the world.
    for (const shard of config.shards ?? []) {
      if (this.collectedShards.has(shard.id)) continue;
      const item = this.spawnWorldItem(
        shard.tx * TILE_SIZE + TILE_SIZE / 2,
        shard.ty * TILE_SIZE + TILE_SIZE / 2,
        'shard',
      );
      item.setName(shard.id);
    }
    if (config.bossSpawn && !this.bossDefeated) this.spawnBoss(config.bossSpawn.tx, config.bossSpawn.ty);
    this.createTransitionZones(config.transitions, maze ? (maze.maze.entrance.ty - 1) * TILE_SIZE - 16 : undefined);
    // everything static is in place: start culling + plant sway
    this.decorRuntime.setup([this.decorGroup, this.treeGroup, this.obstacles], dressed);

    this.placeWaystone(zone, maze ? maze.maze.entrance.ty : null);

    // labyrinths: arrive in the middle of the entrance / exit corridor
    const westY = maze ? maze.maze.entrance.ty * TILE_SIZE + TILE_SIZE / 2 : centerY;
    const eastY = maze ? maze.maze.exit.ty * TILE_SIZE + TILE_SIZE / 2 : centerY;
    if (enteredFrom === 'east') {
      this.player.setPosition(TILE_SIZE * 3, westY);
    } else if (enteredFrom === 'west') {
      this.player.setPosition(WORLD_WIDTH - TILE_SIZE * 3, eastY);
    } else {
      const p = maze ? this.dungeon.snap(centerX, centerY, maze.lockedRooms) : { x: centerX, y: centerY };
      this.player.setPosition(p.x, p.y);
    }

    this.player.setZone(zone);
    if (enteredFrom) this.clearArrival();
    this.player.setDepth(this.player.y + 1);
    this.game.events.emit(GAME_EVENTS.ZONE_CHANGE, this.currentZone);
    this.game.events.emit(GAME_EVENTS.ZONE_BANNER, ZONES[zone].name);
    this.maybeForgeTip();

    const musicTheme = zone === 'boss_room' ? 'boss'
      : zone === 'dungeon' || zone === 'dungeon_interior' ? 'dungeon'
      : zone === 'forest' ? 'forest'
      : 'grasslands';
    // the generated soundtrack + ambience; the synth music only if a file fails
    MusicPlayer.playZone(zone, () => SoundSystem.startMusic(musicTheme));
  }

  private clearZoneContent(): void {
    this.decorRuntime.clear();
    if (this.waystone) {
      this.tweens.killTweensOf(this.waystone.glow);
      this.waystone.img.destroy();
      this.waystone.glow.destroy();
      this.waystone.label.destroy();
      this.waystone = null;
    }
    this.dungeon?.clear();
    this.puzzleSolids?.clear(true, true);
    this.dungeonLayout = null;
    this.combat?.clearZone();
    for (const g of this.groundLoot) this.destroyGroundLoot(g);
    this.groundLoot = [];
    for (const c of this.critters) c.destroy();
    this.critters.length = 0;
    for (const qc of this.questCritters) qc.critter.destroy();
    this.questCritters.length = 0;
    for (const qi of this.questItems) { qi.img.destroy(); qi.glint?.destroy(); }
    this.questItems.length = 0;
    if (this.boss) {
      this.boss.destroy();
      this.boss = null;
      this.game.events.emit(GAME_EVENTS.BOSS_HP, { hp: 0, maxHp: 0, phase: 1 });
    }
    for (const proj of this.projectiles) proj.deactivate();
    for (const enemy of this.enemies) enemy.destroy();
    this.enemies.length = 0;
    for (const item of this.items) item.destroy();
    this.items.length = 0;
    for (const npc of this.npcs) npc.destroy();
    this.npcs.length = 0;
    for (const node of this.resourceNodes) node.destroy();
    this.resourceNodes.length = 0;
    for (const t of this.transitionZones) t.zone.destroy();
    this.transitionZones.length = 0;
    this.treeGroup.clear(true, true);
    this.decorGroup.clear(true, true);
    removeForestMass(this);
    this.walkLayout = null;
    this.pathSolid = null;
    this.obstacles.clear(true, true);
    this.treeObstacles.clear(true, true);
    this.hazardGroup.clear(true, true);
    this.secretWallGroup.clear(true, true);
    // Per-zone colliders would otherwise accumulate forever across zone
    // changes (each one is checked every physics step).
    for (const c of this.zoneColliders) c.destroy();
    this.zoneColliders.length = 0;
    // Boss phase listeners are re-registered on every boss spawn — without
    // this they stack across zone reloads and fire effects multiple times.
    this.game.events.off('boss-phase-2');
    this.game.events.off('boss-phase-3');
    this.atmosphere.clearZone();
    this.interactionMgr?.reset();
  }

  // ─── Enemies ──────────────────────────────────────────────────────────────

  /** `place` moves a spawn onto walkable floor (labyrinths); ids keep the config tile. */
  private spawnEnemies(spawns: ZoneConfig['enemySpawns'], place?: (tx: number, ty: number) => { tx: number; ty: number }): void {
    for (const spawn of spawns) {
      // Only dragons (mini-bosses) stay dead; generic enemies respawn on
      // zone re-entry — the world never runs out of things to fight.
      const persistent = spawn.type === 'dragon' || spawn.type === 'dragon-red';
      const id = persistent ? `${this.currentZone}:${spawn.tx},${spawn.ty}` : '';
      if (persistent && this.killedEnemyIds.has(id)) continue;
      const at = place ? place(spawn.tx, spawn.ty) : spawn;
      const px = at.tx * TILE_SIZE + TILE_SIZE / 2;
      const py = at.ty * TILE_SIZE + TILE_SIZE / 2;
      const hpMult = Math.pow(NG_PLUS_HP_MULT, this.ngPlus);
      const dmgMult = Math.pow(NG_PLUS_DAMAGE_MULT, this.ngPlus);
      const type = spawn.type ?? 'basic';
      const leader = this.addEnemy(px, py, spawn.axis, type, hpMult, dmgMult, id);
      // Packs (Diablo): pack types bring weaker companions; some leaders are elites.
      const pack = PACK_BY_ZONE[this.currentZone];
      if (persistent || !(PACK_TYPES as readonly string[]).includes(type) || !pack) continue;
      let minions = Phaser.Math.Between(pack.minions[0], pack.minions[1]);
      if (Math.random() < pack.eliteChance * (this.ngPlus > 0 ? 1.4 : 1)) {
        const affixes = Object.keys(ELITE_AFFIXES) as EliteAffix[];
        leader.makeElite(affixes[Phaser.Math.Between(0, affixes.length - 1)]);
        minions += 1;
      }
      // shooters and shield-bearers lead plain fighters (a volley of arrows from 3 rangers is no fun)
      const minionType = type === 'ranger' || type === 'shielder' ? 'basic' : type;
      for (let m = 0; m < minions; m++) {
        const spot = this.freeSpotNear(px, py, 34, 58);
        if (!spot) break;
        this.addEnemy(spot.x, spot.y, spawn.axis, minionType, hpMult, dmgMult, '').makeMinion();
      }
    }
  }

  /** No ambush at the door (Kael's entry thoughts used to end in a blow):
   *  generic enemies right where he arrives sit this visit out. Dragons,
   *  the guardian and other named foes stay. */
  private clearArrival(radius = ARRIVAL_SAFE_RADIUS): void {
    const { x, y } = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.name || e.enemyType === 'guardian') continue;
      if (Phaser.Math.Distance.Between(e.x, e.y, x, y) >= radius) continue;
      e.destroy();
      this.enemies.splice(i, 1);
    }
  }

  private addEnemy(x: number, y: number, axis: PatrolAxis, type: EnemyType, hpMult: number, dmgMult: number, id: string): Enemy {
    const enemy = new Enemy(this, x, y, axis, this.currentZone, type, hpMult, dmgMult);
    enemy.setName(id);
    if (this.dungeon.active) enemy.navigator = this.dungeon;
    this.enemies.push(enemy);
    this.zoneColliders.push(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.physics.add.collider(enemy as any, this.obstacles),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.physics.add.collider(enemy as any, this.treeObstacles),
    );
    return enemy;
  }

  /** A spot around (x,y) at `min..max` px that no static body covers. */
  private freeSpotNear(x: number, y: number, min: number, max: number): { x: number; y: number } | null {
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Phaser.Math.FloatBetween(min, max);
      const tx = x + Math.cos(a) * r, ty = y + Math.sin(a) * r * 0.8;
      if (tx < 48 || ty < 48 || tx > WORLD_WIDTH - 48 || ty > WORLD_HEIGHT - 48) continue;
      if (this.physics.overlapRect(tx - 10, ty - 8, 20, 16, false, true).length === 0) return { x: tx, y: ty };
    }
    return null;
  }

  // ─── Resource nodes ───────────────────────────────────────────────────────

  private spawnResourceNodes(zone: ZoneId, protectedTiles: Set<string>): void {
    const counts = RESOURCE_NODE_COUNTS[zone];
    const margin = 4;
    for (const [kind, count] of Object.entries(counts) as Array<[ResourceKind, number]>) {
      for (let i = 0; i < count; i++) {
        let attempts = 0;
        while (attempts++ < 24) {
          const tx = Phaser.Math.Between(margin, MAP_WIDTH - margin);
          const ty = Phaser.Math.Between(margin, MAP_HEIGHT - margin);
          if (protectedTiles.has(`${tx},${ty}`)) continue;
          const px = tx * TILE_SIZE + TILE_SIZE / 2;
          const py = ty * TILE_SIZE + TILE_SIZE / 2;
          if (Math.abs(px - centerX) < 110 && Math.abs(py - centerY) < 110) continue;
          this.resourceNodes.push(new ResourceNode(this, px, py, kind));
          break;
        }
      }
    }
  }

  // ─── Treasure chests (fixed per zone, remembered once opened) ─────────────

  private static readonly TREASURE_CHESTS: Record<ZoneId, number> = {
    lakeside: 2, grasslands: 3, forest: 4, dungeon: 3, dungeon_interior: 3, boss_room: 1,
  };

  /** Hidden chests off the main road: rewards for exploring the edges. The
   *  spots come from the zone's seeded RNG (stable per run); opened ones are
   *  stored in openedSecrets as `chest:<zone>:<n>`. */
  private spawnTreasureChests(zone: ZoneId, rng: Phaser.Math.RandomDataGenerator, protectedTiles: Set<string>, maze: DungeonLayout | null = null): void {
    const count = MainScene.TREASURE_CHESTS[zone];
    const cTile = Math.floor(MAP_WIDTH / 2);
    const spots: Array<{ tx: number; ty: number }> = [];
    // labyrinths: chests wait at the ends of the blind alleys
    if (maze) for (const [tx, ty] of maze.chestSpots.slice(0, count)) spots.push({ tx, ty });
    for (let attempt = 0; attempt < 200 && spots.length < count && !maze; attempt++) {
      const tx = rng.between(4, MAP_WIDTH - 5);
      const ty = rng.between(4, MAP_HEIGHT - 5);
      if (Math.abs(ty - cTile) < 4) continue;                                   // off the road
      if (Math.max(Math.abs(tx - cTile), Math.abs(ty - cTile)) < 9) continue;   // away from spawn
      let free = true;
      for (let dy = -1; dy <= 1 && free; dy++)
        for (let dx = -1; dx <= 1 && free; dx++)
          if (protectedTiles.has(`${tx + dx},${ty + dy}`)) free = false;
      if (!free) continue;
      if (spots.some(s => Math.max(Math.abs(s.tx - tx), Math.abs(s.ty - ty)) < 8)) continue;
      spots.push({ tx, ty });
    }
    spots.forEach((spot, i) => {
      const id = `chest:${zone}:${i}`;
      if (this.openedSecrets.has(id)) return;
      const px = spot.tx * TILE_SIZE + TILE_SIZE / 2;
      const py = spot.ty * TILE_SIZE + TILE_SIZE / 2;
      const chest = this.spawnWorldItem(px, py, 'chest');
      chest.setName(id);
      this.addChestGlint(chest, px, py);
    });
    // the vault behind the lever gate holds a legendary chest
    if (maze?.legendChest && !this.openedSecrets.has(`chest:${zone}:legend`)) {
      const [lx, ly] = maze.legendChest;
      const px = lx * TILE_SIZE + TILE_SIZE / 2, py = ly * TILE_SIZE + TILE_SIZE / 2;
      const chest = this.spawnWorldItem(px, py, 'chest');
      chest.setName(`chest:${zone}:legend`);
      this.addChestGlint(chest, px, py);
    }
  }

  /** Golden glint so a chest catches the eye from across the screen. */
  private addChestGlint(chest: Item, px: number, py: number): void {
    if (!this.textures.exists('particle-soft')) return;
    const glint = this.add.image(px, py - 10, 'particle-soft')
      .setTint(0xfde68a).setBlendMode(Phaser.BlendModes.ADD).setScale(1.2).setDepth(py + 2);
    this.tweens.add({ targets: glint, alpha: { from: 0.2, to: 0.9 }, scale: { from: 0.9, to: 1.5 }, yoyo: true, repeat: -1, duration: 900, ease: 'Sine.easeInOut' });
    glint.once(Phaser.GameObjects.Events.DESTROY, () => this.tweens.killTweensOf(glint));
    this.decorGroup.add(glint);
    chest.setData('glint', glint);
  }

  private onTreasureChestOpened(chest: Item): void {
    (chest.getData('glint') as Phaser.GameObjects.Image | undefined)?.destroy();
    const treasure = chest.name.startsWith('chest:');
    if (chest.name.endsWith(':legend')) {
      this.dropLoot(chest.x, chest.y + 18, { rarity: 'legendary' });
    } else if (Math.random() < (treasure ? 0.8 : 0.35)) {
      this.dropLoot(chest.x, chest.y + 18, treasure ? { minRarity: 'magic', boost: 1 } : {});
    }
    if (!treasure) return;
    this.openedSecrets.add(chest.name);
    this.bump('chests');
    this.addGold(10 + Math.floor(Math.random() * 11)); // treasure bonus on top of the loot
    this.saveCurrentState();
  }

  // ─── Items ────────────────────────────────────────────────────────────────

  private spawnInitialItems(spawns: ZoneConfig['heartSpawns']): void {
    for (const spawn of spawns) {
      const px = spawn.tx * TILE_SIZE + TILE_SIZE / 2;
      const py = spawn.ty * TILE_SIZE + TILE_SIZE / 2;
      this.spawnWorldItem(px, py, 'heart_pickup');
    }
  }

  spawnWorldItem(x: number, y: number, type: WorldItemType): Item {
    const item = new Item(this, x, y, type);
    this.items.push(item);
    this.zoneColliders.push(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.physics.add.collider(item as any, this.obstacles),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.physics.add.collider(item as any, this.treeObstacles),
    );
    return item;
  }

  // ─── NPCs ─────────────────────────────────────────────────────────────────

  private spawnNPCs(defs: NPCDefinition[]): void {
    const finished = (id: string) => { const p = this.sideQuests[id]; return p !== undefined && p < 0; };
    for (const def of defs) {
      if (def.untilQuestDone && finished(def.untilQuestDone)) continue;
      if (def.afterQuestDone && !finished(def.afterQuestDone)) continue;
      const npc = new NPC(this, def);
      this.npcs.push(npc);
      this.zoneColliders.push(
        this.physics.add.collider(this.player, npc as unknown as Phaser.GameObjects.GameObject),
      );
    }
    this.refreshQuestMarkers();
  }

  // ─── Boss ─────────────────────────────────────────────────────────────────

  private spawnBoss(tx: number, ty: number): void {
    const px = tx * TILE_SIZE + TILE_SIZE / 2;
    const py = ty * TILE_SIZE + TILE_SIZE / 2;
    this.boss = new Boss(this, px, py, this.ngPlus, this.currentAttackDamage);
    this.boss.emitHp();
    SoundSystem.playBossRoar();
    this.zoneColliders.push(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.physics.add.collider(this.boss as any, this.obstacles),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.physics.add.collider(this.boss as any, this.treeObstacles),
    );

    // No touch damage: the Tyrant hurts with announced patterns (BossPatterns.ts).
    this.bossSummons = [];
    this.events.off(BOSS_SUMMON_EVENT);
    this.events.on(BOSS_SUMMON_EVENT, this.onBossSummon, this);

    this.zoneColliders.push(this.physics.add.overlap(
      this.player.getAttackZone(),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.boss as any,
      () => {
        if (this.boss) this.combat.meleeHitBoss(this.boss);
      }
    ));

    this.zoneColliders.push(this.physics.add.overlap(
      this.projectiles as unknown as Phaser.GameObjects.GameObject[],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.boss as any,
      (projObj) => {
        const proj = projObj as Projectile;
        if (proj.isSpent() || proj.isEnemyProjectile || !this.boss?.canBeHit()) return;
        proj.hit();
        const died = this.boss!.takeDamage(this.currentProjectileDamage, (bx, by) => this.onBossDeath(bx, by));
        if (!died) {
          SoundSystem.playEnemyHit();
          this.juice.spawnParticleBurst(this.boss!.x, this.boss!.y, 0xfbbf24, 5, 40, 280);
          this.juice.showDamageNumber(this.boss!.x, this.boss!.y - 22, this.currentProjectileDamage, false);
        }
      }
    ));

    this.game.events.once('boss-phase-2', (pos: { x: number; y: number }) => {
      SoundSystem.playBossPhase2();
      this.cameras.main.shake(450, 0.018);
      this.juice.spawnParticleBurst(pos.x, pos.y, 0x9333ea, 22, 95, 650);
      this.juice.spawnParticleBurst(pos.x, pos.y, 0xec4899, 16, 70, 500);
      this.juice.flashScreen();
    });
    this.game.events.once('boss-phase-3', (data: { x: number; y: number; line: string }) => {
      SoundSystem.playMirasSong('haunted');
      this.cameras.main.shake(600, 0.025);
      this.juice.spawnParticleBurst(data.x, data.y, 0x3b0764, 28, 110, 700);
      this.juice.spawnParticleBurst(data.x, data.y, 0xa855f7, 18, 80, 550);
      this.juice.flashScreen();
      this.game.events.emit(GAME_EVENTS.DIALOG_OPEN, {
        npcName: 'Arthos',
        lines: [data.line],
        voice: [BOSS_PHASE3_VOICE],
      });
    });
  }

  /** Shadow wolves the Tyrant calls (phase 2+): weak, but they lunge. */
  private bossSummons: Enemy[] = [];
  private onBossSummon(spots: Array<{ x: number; y: number }>): void {
    this.bossSummons = this.bossSummons.filter(e => e.active && !e.isDying());
    const hpMult = Math.pow(NG_PLUS_HP_MULT, this.ngPlus);
    const dmgMult = Math.pow(NG_PLUS_DAMAGE_MULT, this.ngPlus);
    for (const s of spots) {
      if (this.bossSummons.length >= BOSS_TUNING.summon.maxAlive) break;
      const wolf = this.addEnemy(s.x, s.y, 'x', 'wolf', hpMult, dmgMult, '');
      wolf.makeMinion();
      wolf.alert();
      this.bossSummons.push(wolf);
      this.juice.spawnParticleBurst(s.x, s.y, 0xa855f7, 12, 50, 500);
    }
  }

  /** The end screen shows the run's numbers. */
  private victoryPayload(data: { ngPlus: number; level: number; xp: number }) {
    this.saveCurrentState();
    this.flushSave();
    return { ...data, stats: { ...this.stats, byType: { ...this.stats.byType } }, difficulty: Difficulty.id };
  }

  private onBossDeath(x: number, y: number): void {
    this.boss = null;
    // his shadows fade with him
    for (const w of this.bossSummons) if (w.active && !w.isDying()) w.dissolve();
    this.bossSummons = [];
    this.bossDefeated = true;
    if (Difficulty.id === 'hard') this.stats.bossKillsHard++;
    this.bump('bossKills');
    this.gainXpWithCombo(XP_PER_BOSS);
    this.addGold(GOLD_BOSS);
    SoundSystem.playBossDeath();
    if (!this.questBossKilled) {
      this.questBossKilled = true;
      this.emitQuestState();
      this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, 'Tyrann besiegt!');
    }
    this.cameras.main.shake(500, 0.022);
    this.juice.spawnParticleBurst(x, y, 0xef4444, 24, 110, 700);
    this.juice.spawnParticleBurst(x, y, 0xfbbf24, 18, 85, 580);
    this.juice.spawnParticleBurst(x, y, 0x9333ea, 14, 65, 450);
    this.juice.flashScreen();
    this.spawnWorldItem(x - 24, y, 'heart_pickup');
    this.spawnWorldItem(x + 24, y, 'heart_pickup');
    this.spawnWorldItem(x, y - 24, 'heart_pickup');
    // the tyrant's hoard: a legendary and two rare items
    this.dropLoot(x - 30, y + 26, { rarity: 'legendary' });
    this.dropLoot(x + 30, y + 26, { minRarity: 'rare', boost: 2 });
    this.dropLoot(x, y + 44, { minRarity: 'rare', boost: 2 });
    // Arthos' farewell: the emotional payoff. Victory fires once it's closed.
    this.pendingVictory = { ngPlus: this.ngPlus, level: this.level, xp: this.xp };
    this.time.delayedCall(1600, () => {
      SoundSystem.stopMusicFade();
      MusicPlayer.stop(2200);
      SoundSystem.playMirasSong('farewell');
      if (!this.showStoryBeat(ARTHOS_FAREWELL) && this.pendingVictory) {
        const data = this.pendingVictory;
        this.pendingVictory = null;
        this.game.events.emit(GAME_EVENTS.VICTORY, this.victoryPayload(data));
      }
    });
  }

  // ─── Secret wall ──────────────────────────────────────────────────────────

  private openSecret(wall: Phaser.Physics.Arcade.Image): void {
    if (!wall.active) return;
    const secretId = wall.getData('secretId') as string;
    const reward = wall.getData('reward') as InventoryItem;
    if (this.openedSecrets.has(secretId)) return;
    this.openedSecrets.add(secretId);
    this.juice.spawnParticleBurst(wall.x, wall.y, 0xfde68a, 18, 85, 550);
    this.juice.spawnParticleBurst(wall.x, wall.y, 0xfbbf24, 12, 55, 400);
    this.cameras.main.shake(250, 0.008);
    SoundSystem.playChestOpen();
    wall.destroy();
    this.interactionMgr.applyChestReward(reward);
    this.saveCurrentState();
  }

  // ─── Transitions ──────────────────────────────────────────────────────────

  private createTransitionZones(transitions: ZoneConfig['transitions'], signY = centerY - 54): void {
    const edgeHeight = WORLD_HEIGHT - 4 * TILE_SIZE;

    if (transitions.east) {
      const zone = this.add.zone(WORLD_WIDTH - TRANSITION_ZONE_THICKNESS / 2, centerY, TRANSITION_ZONE_THICKNESS, edgeHeight);
      this.physics.add.existing(zone);
      (zone.body as Phaser.Physics.Arcade.Body).setAllowGravity(false).setImmovable(true);
      this.transitionZones.push({ zone, target: transitions.east, edge: 'east' });
      this.zoneColliders.push(this.physics.add.overlap(this.player, zone, () => this.changeToZone('east', transitions.east!)));
      this.addSignpost(WORLD_WIDTH - TILE_SIZE * 4, signY, `${ZONES[transitions.east].name} →`);
    }

    if (transitions.west) {
      const zone = this.add.zone(TRANSITION_ZONE_THICKNESS / 2, centerY, TRANSITION_ZONE_THICKNESS, edgeHeight);
      this.physics.add.existing(zone);
      (zone.body as Phaser.Physics.Arcade.Body).setAllowGravity(false).setImmovable(true);
      this.transitionZones.push({ zone, target: transitions.west, edge: 'west' });
      this.zoneColliders.push(this.physics.add.overlap(this.player, zone, () => this.changeToZone('west', transitions.west!)));
      this.addSignpost(TILE_SIZE * 4, signY, `← ${ZONES[transitions.west].name}`);
    }
  }

  /** A readable wooden signpost at a zone exit (invisible exits were G1). */
  private addSignpost(x: number, y: number, label: string): void {
    if (this.textures.exists('decor-signpost')) {
      // Painted wooden signpost (arrow board points right; mirrored for west)
      // with a readable name tag above it.
      const baseY = y + 30;
      const sign = this.add.image(x, baseY, 'decor-signpost').setOrigin(0.5, 0.92);
      sign.setScale(DRESSING['decor-signpost'].width / sign.width);
      sign.setFlipX(label.startsWith('←'));
      sign.setDepth(baseY);
      const tag = this.add.text(x, baseY - sign.displayHeight - 8, label, {
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        fontSize: '10px',
        color: '#fde68a',
        backgroundColor: 'rgba(41, 24, 12, 0.85)',
        padding: { left: 5, right: 5, top: 2, bottom: 2 },
        resolution: 2,
      }).setOrigin(0.5).setDepth(baseY + 1);
      this.decorGroup.add(sign);
      this.decorGroup.add(tag);
      return;
    }
    const post = this.add.graphics();
    post.fillStyle(0x57534e, 1); post.fillRect(x - 2, y + 6, 4, 22);
    post.fillStyle(0x78350f, 1); post.fillRoundedRect(x - 42, y - 10, 84, 20, 4);
    post.lineStyle(1.5, 0x451a03, 1); post.strokeRoundedRect(x - 42, y - 10, 84, 20, 4);
    post.setDepth(y + 20);
    const text = this.add.text(x, y, label, {
      fontFamily: 'ui-monospace, monospace',
      fontSize: '9px',
      color: '#fde68a',
      resolution: 2,
    }).setOrigin(0.5).setDepth(y + 21);
    this.decorGroup.add(post);
    this.decorGroup.add(text);
  }

  private changeToZone(fromDirection: EdgeDirection, nextZone: ZoneId): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.player.setFrozen(true);
    SoundSystem.playZoneTransition();
    this.cameras.main.fadeOut(TRANSITION_FADE_MS, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.loadZone(nextZone, fromDirection);
      this.cameras.main.fadeIn(TRANSITION_FADE_MS, 0, 0, 0);
      this.cameras.main.once('camerafadeincomplete', () => {
        this.isTransitioning = false;
        this.player.setFrozen(false);
        this.saveCurrentState();
        this.flushSave(); // zone changes are checkpoint moments
        const beat = nextZone === 'boss_room' ? BOSS_INTRO : ZONE_ENTRY_BEATS[nextZone];
        if (beat && !this.seenStoryBeats.has(beat.id)) {
          this.time.delayedCall(500, () => this.showStoryBeat(beat));
        }
      });
    });
  }

  // ─── Story beats ──────────────────────────────────────────────────────────

  /** Shows a one-time story dialog and remembers it in the save. Returns false if already seen. */
  private showStoryBeat(beat: StoryBeat): boolean {
    if (this.seenStoryBeats.has(beat.id)) return false;
    this.seenStoryBeats.add(beat.id);
    const { lines, voice } = beatForStage(beat, getStoryStage(this.questKills, this.questShieldFound, this.questBossKilled));
    const payload: DialogPayload = {
      npcName: beat.npcName,
      portrait: beat.portrait,
      lines,
      voice,
    };
    this.player.setDialogActive(true);
    this.game.events.emit(GAME_EVENTS.DIALOG_OPEN, payload);
    this.saveCurrentState();
    return true;
  }

  /** Kael's one-time thought at a dungeon puzzle (no-op once seen). */
  private showDungeonBeat(id: DungeonBeatId): boolean {
    if (this.seenStoryBeats.has(id) || this.worldPaused) return false;
    return this.showStoryBeat(DUNGEON_BEATS[id]);
  }

  /** A gate opened somewhere else: the camera glances at it, then returns. */
  private glanceAt(x: number, y: number): void {
    const cam = this.cameras.main;
    if (Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) < 260) return;
    this.pauseWorld();
    cam.stopFollow();
    cam.pan(x, y, 650, 'Sine.easeInOut');
    this.time.delayedCall(1700, () => {
      cam.pan(this.player.x, this.player.y, 500, 'Sine.easeInOut', false, (_c: Phaser.Cameras.Scene2D.Camera, progress: number) => {
        if (progress < 1) return;
        cam.startFollow(this.player, false, CAMERA_LERP, CAMERA_LERP);
        this.resumeWorld();
      });
    });
  }

  // ─── Persistent colliders ─────────────────────────────────────────────────

  private setupPersistentColliders(): void {
    this.physics.add.collider(this.player, this.obstacles);
    this.physics.add.collider(this.player, this.treeObstacles);
    this.physics.add.collider(this.player, this.puzzleSolids);
    // levers, crystals and the song tablet answer to the sword
    this.physics.add.overlap(
      this.player.getAttackZone(), this.puzzleSolids,
      (_zone, obj) => this.dungeon.onSwordHit(obj as Phaser.GameObjects.GameObject, this.player.getSwingId()),
      undefined, this,
    );

    this.physics.add.overlap(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.player as any, this.hazardGroup,
      () => {
        if (this.hazardCooldown > 0) return;
        this.player.takeDamage(Difficulty.damage(1));
        this.hazardCooldown = HAZARD_DAMAGE_INTERVAL;
      },
      undefined, this
    );

    // No damage from merely touching an enemy any more: every blow is
    // telegraphed (Enemy WINDUP → STRIKE, see EnemyAttacks.ts).

    this.physics.add.overlap(
      this.player.getAttackZone(),
      this.enemies as unknown as Phaser.GameObjects.GameObject[],
      (_zone, enemyObj) => {
        // combo step damage, crits, fury, one hit per swing (CombatSystem)
        this.combat.meleeHit(enemyObj as Enemy);
      },
      undefined, this
    );

    this.physics.add.overlap(
      this.projectiles as unknown as Phaser.GameObjects.GameObject[],
      this.enemies as unknown as Phaser.GameObjects.GameObject[],
      (projObj, enemyObj) => {
        const proj = projObj as Projectile;
        const enemy = enemyObj as Enemy;
        if (proj.isSpent() || proj.isEnemyProjectile || !enemy.canBeHit()) return;
        const hitResult = proj.markHit(enemy.name);
        if (hitResult === 'skip') return;
        if (hitResult === 'normal') proj.hit();
        const eid2 = enemy.name;
        const etype2 = enemy.enemyType;
        const rank2 = enemy.rank;
        enemy.takeDamage(this.currentProjectileDamage, (ex, ey) => this.onEnemyDeath(ex, ey, eid2, etype2, rank2), proj.x, proj.y);
        SoundSystem.playProjectileHit();
        this.juice.spawnParticleBurst(enemy.x, enemy.y, 0xfbbf24, 5, 40, 280);
        this.juice.showDamageNumber(enemy.x, enemy.y - 10, this.currentProjectileDamage, false);
        this.incrementCombo();
        this.combat.boltHit();
      },
      undefined, this
    );

    this.physics.add.overlap(
      this.projectiles as unknown as Phaser.GameObjects.GameObject[],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      this.player as any,
      (projObj) => {
        const proj = projObj as Projectile;
        if (proj.isSpent() || !proj.isEnemyProjectile) return;
        const px = proj.x;
        const py = proj.y;
        const hurt = proj.hurt;
        proj.hit();
        this.player.takeDamage(Difficulty.damage(hurt), px, py);
      },
      undefined, this
    );

    // Projectiles stop at walls, trees and secret walls instead of flying
    // straight through the scenery.
    // Enemy shots break on rocks/trees (cover!); the player's magic bolts fly
    // over low scenery — a bolt fizzling on a pebble read as "never hits".
    const stopProjectile = (projObj: unknown, other?: unknown) => {
      const proj = projObj as Projectile;
      // ...but nothing flies through the stone of a labyrinth wall
      const wall = (other as Phaser.GameObjects.GameObject | undefined)?.getData?.('mazeWall') === true;
      if (!proj.isEnemyProjectile && !wall) return;
      if (!proj.isSpent()) proj.hit();
    };
    this.physics.add.overlap(
      this.projectiles as unknown as Phaser.GameObjects.GameObject[],
      this.obstacles, stopProjectile, undefined, this,
    );
    this.physics.add.overlap(
      this.projectiles as unknown as Phaser.GameObjects.GameObject[],
      this.treeObstacles, stopProjectile, undefined, this,
    );
    this.physics.add.overlap(
      this.projectiles as unknown as Phaser.GameObjects.GameObject[],
      this.secretWallGroup, stopProjectile, undefined, this,
    );
    this.physics.add.overlap(
      this.projectiles as unknown as Phaser.GameObjects.GameObject[],
      this.puzzleSolids, (p) => { const pr = p as Projectile; if (!pr.isSpent()) pr.hit(); }, undefined, this,
    );

    this.physics.add.overlap(
      this.player.getAttackZone(),
      this.secretWallGroup,
      (_zone, wallObj) => this.openSecret(wallObj as Phaser.Physics.Arcade.Image),
      undefined, this
    );
  }

  // ─── Combat events ────────────────────────────────────────────────────────

  private onEnemyDeath(x: number, y: number, enemyId: string, enemyType?: string, rank: Enemy['rank'] = 'normal'): void {
    const elite = rank === 'elite';
    if (enemyType) this.stats.byType[enemyType] = (this.stats.byType[enemyType] ?? 0) + 1;
    if (elite) this.stats.elites++;
    this.bump('kills');
    this.combat.onKill(x, y, elite);
    // loot: elites and dragons always drop, the rest sometimes
    const boss = enemyType === 'dragon' || enemyType === 'dragon-red' || enemyType === 'guardian';
    if (boss) this.dropLoot(x, y, { minRarity: 'rare', boost: 2 });
    else if (elite) this.dropLoot(x, y, { minRarity: 'magic', boost: 1 });
    else if (Math.random() < (rank === 'minion' ? 0.03 : 0.07)) this.dropLoot(x, y, {});
    if (enemyId) this.killedEnemyIds.add(enemyId);
    // Mutate the array IN PLACE: the physics overlaps registered in
    // setupPersistentColliders hold a reference to this exact array.
    // Replacing it (filter) left the colliders watching a stale array —
    // after a zone change, enemies became unhittable and harmless.
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].isDying() || !this.enemies[i].active) this.enemies.splice(i, 1);
    }
    if (Math.random() < CHEST_DROP_CHANCE) this.spawnWorldItem(x, y, 'chest');
    if (Math.random() < ESSENCE_DROP_CHANCE) {
      this.addMaterial('essence', 1);
      this.juice.showFloatingText(x, y - 18, `+1 ${MATERIALS.essence.label} ✨`, '#e9d5ff');
    }
    if (enemyType === 'dragon' || enemyType === 'dragon-red') {
      this.progressSideQuests('kill_dragon');
    }
    if (enemyType === 'wolf') this.progressSideQuests('kill_wolf');
    if (enemyType === 'crab') this.progressSideQuests('kill_crab');
    if (enemyType === 'guardian') {
      this.progressSideQuests('kill_guardian');
      this.cameras.main.shake(400, 0.01);
      this.juice.showFloatingText(x, y - 40, 'Der Hüter ist erlöst', '#bbf7d0');
    }
    this.progressSideQuests('kill_any');
    const mult = RANK_REWARD[rank];
    this.gainXpWithCombo(killXp(enemyType, rank, this.currentZone));
    this.addGold(Math.max(rank === 'minion' ? 0 : 1, Math.round(this.rollGoldDrop(GOLD_BY_ENEMY_TYPE[enemyType ?? ''] ?? 2) * mult)));
    SoundSystem.playEnemyDeath();
    HapticSystem.death();
    this.juice.spawnParticleBurst(x, y, 0xef4444, 12, 70, 500);
    this.juice.spawnParticleBurst(x, y, 0xfbbf24, 6, 45, 400);
    // with packs dying in bursts, the full-screen flash is kept for elites
    if (elite || enemyType === 'dragon' || enemyType === 'dragon-red') {
      this.juice.flashScreen();
      this.juice.showFloatingText(x, y - 30, 'Elite besiegt!', '#fde68a');
    }
    if (this.questKills < 5) {
      this.questKills++;
      this.emitQuestState();
      if (this.questKills === 5) {
        this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, 'Erfüllt: 5 Schattenwesen besiegt — berichte Mira davon (✓)');
        this.refreshQuestMarkers();
      }
    }
  }

  // ─── Loot & gear ──────────────────────────────────────────────────────────

  /** Rolls an item for this zone and drops it on the ground (beam + name). */
  private dropLoot(x: number, y: number, opts: { rarity?: Rarity; minRarity?: Rarity; boost?: number }): void {
    const tier = ZONE_TIER[this.currentZone] + Math.min(1, this.ngPlus);
    const item = generateItem(tier, Math.random, opts);
    const color = RARITY_HEX[item.rarity];
    const glow = this.add.image(x, y, 'particle-soft').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(1.4, 0.7).setAlpha(0.7).setDepth(y - 1);
    const img = this.add.image(x, y, `item-${item.slot}`).setOrigin(0.5, 0.85);
    img.setScale(26 / img.width).setDepth(y);
    let beam: Phaser.GameObjects.Image | undefined;
    if (item.rarity === 'rare' || item.rarity === 'legendary') {
      // Diablo's loot beam: a tall soft pillar of the rarity colour
      beam = this.add.image(x, y - 40, 'particle-soft').setTint(color).setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.55, 4.2).setAlpha(0.65).setDepth(y + 2);
      this.tweens.add({ targets: beam, alpha: 0.3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    const label = this.add.text(x, y - 26, item.name, {
      fontFamily: 'ui-sans-serif, system-ui, sans-serif', fontSize: '9px', color: RARITY_COLOR[item.rarity],
      backgroundColor: 'rgba(12,10,9,0.78)', padding: { left: 3, right: 3, top: 1, bottom: 1 }, resolution: 2,
    }).setOrigin(0.5, 1).setDepth(4200);
    // pop out of the corpse
    img.y -= 14;
    this.tweens.add({ targets: img, y, duration: 280, ease: 'Bounce.easeOut' });
    SoundSystem.playLootDrop(item.rarity === 'legendary');
    if (item.rarity === 'legendary') this.cameras.main.flash(120, 251, 146, 60, false);
    this.groundLoot.push({ item, img, glow, label, beam, bagFullAt: 0 });
  }

  private destroyGroundLoot(g: (typeof this.groundLoot)[number]): void {
    if (g.beam) { this.tweens.killTweensOf(g.beam); g.beam.destroy(); }
    this.tweens.killTweensOf(g.img);
    g.img.destroy(); g.glow.destroy(); g.label.destroy();
  }

  /** Walk over an item to pick it up (auto-loot, phone friendly). */
  private updateGroundLoot(time: number): void {
    const px = this.player.x, py = this.player.y;
    for (let i = this.groundLoot.length - 1; i >= 0; i--) {
      const g = this.groundLoot[i];
      if (Math.abs(g.img.x - px) > 26 || Math.abs(g.glow.y - py) > 26) continue;
      if (this.bag.length >= BAG_SIZE) {
        if (time - g.bagFullAt > 3000) {
          g.bagFullAt = time;
          this.juice.showFloatingText(px, py - 40, 'Tasche voll! (Ausrüstung → Zerlegen)', '#fca5a5');
        }
        continue;
      }
      this.bag.push(g.item);
      this.juice.showFloatingText(px, py - 40, g.item.name, RARITY_COLOR[g.item.rarity]);
      if (!this.seenStoryBeats.has('tip:gear')) {
        this.seenStoryBeats.add('tip:gear');
        this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE,
          'Tipp: Ausrüstung gefunden! Anlegen über das Schild-Symbol oben. Schmied Torvin im Dorf macht sie später stärker.');
      }
      SoundSystem.playPickup();
      this.destroyGroundLoot(g);
      this.groundLoot.splice(i, 1);
      this.game.events.emit(GAME_EVENTS.LOOT_NEW, g.item.rarity);
      this.saveCurrentState();
    }
  }

  private refreshGear(): void {
    this.gear = gearStats(this.equipment);
    this.recalculateAttackDamage();
    this.applySkillEffects();
  }

  private emitInventory(): void {
    this.game.events.emit(GAME_EVENTS.INVENTORY_UPDATE, {
      equipped: { ...this.equipment },
      bag: [...this.bag],
      summary: { ...this.gear.stats },
      aspects: [...this.gear.aspects],
    });
  }

  private onInventoryRequest(): void {
    this.inventoryOpen = true;
    this.pauseWorld();
    this.emitInventory();
  }

  private onInventoryClose(): void {
    if (!this.inventoryOpen) return;
    this.inventoryOpen = false;
    this.resumeWorld();
  }

  private equipItem(id: string): void {
    const idx = this.bag.findIndex(i => i.id === id);
    if (idx < 0) return;
    const item = this.bag.splice(idx, 1)[0];
    const old = this.equipment[item.slot];
    if (old) this.bag.splice(idx, 0, old);
    this.equipment[item.slot] = item;
    SoundSystem.playShieldBlock();
    this.refreshGear();
    this.emitInventory();
    this.saveCurrentState();
  }

  private unequipItem(slot: ItemSlot): void {
    const item = this.equipment[slot];
    if (!item || this.bag.length >= BAG_SIZE) return;
    delete this.equipment[slot];
    this.bag.push(item);
    this.refreshGear();
    this.emitInventory();
    this.saveCurrentState();
  }

  private salvageItem(id: string): void {
    let item: LootItem | undefined;
    const idx = this.bag.findIndex(i => i.id === id);
    if (idx >= 0) item = this.bag.splice(idx, 1)[0];
    else {
      const slot = (Object.keys(this.equipment) as ItemSlot[]).find(s => this.equipment[s]?.id === id);
      if (slot) { item = this.equipment[slot]; delete this.equipment[slot]; this.refreshGear(); }
    }
    if (!item) return;
    for (const [mat, n] of Object.entries(salvageYield(item)) as Array<[MaterialId, number]>) this.addMaterial(mat, n);
    SoundSystem.playChestOpen();
    this.emitInventory();
    this.saveCurrentState();
  }

  // ─── perfect dodge (rolled through a telegraphed strike) ──────────────────

  private perfectDodgeReadyAt = 0;
  /** < 1 while the perfect-dodge slow motion runs (enemies, boss, bolts) */
  private slowMoScale = 1;
  private slowMoTimer: number | null = null;

  private onPerfectDodge(): void {
    const now = Date.now();
    if (now < this.perfectDodgeReadyAt || !this.player?.active) return;
    this.perfectDodgeReadyAt = now + 1200;
    this.combat.onPerfectDodge();
    this.bump('perfectDodges');
    SoundSystem.playPerfectDodge();
    HapticSystem.hit();
    const p = this.player;
    this.juice.showCallout(p.x, p.y - 30, 'Perfekt!', '#67e8f9');
    const ring = this.add.circle(p.x, p.y + 18, 34, 0x67e8f9, 0.14).setStrokeStyle(3, 0xa5f3fc, 0.95)
      .setScale(0.3, 0.2).setDepth(p.depth + 2);
    this.tweens.add({ targets: ring, scaleX: 1.5, scaleY: 0.9, alpha: 0, duration: 170, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
    this.startSlowMo(340, 0.3);
  }

  /** A short bullet time: the world slows, Kael's sword keeps its pace. */
  private startSlowMo(ms: number, scale: number): void {
    this.slowMoScale = scale;
    this.time.timeScale = scale;
    this.tweens.timeScale = scale;
    this.physics.world.timeScale = 1 / scale;
    if (this.slowMoTimer !== null) window.clearTimeout(this.slowMoTimer);
    this.slowMoTimer = window.setTimeout(() => this.endSlowMo(), ms);
  }

  private endSlowMo(): void {
    if (this.slowMoTimer !== null) window.clearTimeout(this.slowMoTimer);
    this.slowMoTimer = null;
    this.slowMoScale = 1;
    this.time.timeScale = 1;
    this.tweens.timeScale = 1;
    if (this.physics?.world) this.physics.world.timeScale = 1;
  }

  /** The first wind-up ever: explain the red marks once. */
  private onFirstWindup(): void {
    try {
      if (localStorage.getItem('vc-tip-telegraph')) return;
      localStorage.setItem('vc-tip-telegraph', '1');
    } catch { /* private mode: show it anyway */ }
    this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE,
      'Tipp: Rot am Boden = gleich kommt ein Angriff! Raus da – oder genau dann mit der Rolle hindurch.');
  }

  private onPlayerDamaged(pos: { x: number; y: number; amount?: number }): void {
    this.combat.onPlayerHurt();
    if (pos.amount === 0) {
      this.juice.showFloatingText(pos.x, pos.y - 26, 'Abgewehrt', '#bae6fd');
      return;
    }
    SoundSystem.playPlayerDamage();
    HapticSystem.hit();
    this.resetCombo();
    this.juice.spawnParticleBurst(pos.x, pos.y, 0xffffff, 8, 55, 350);
    this.juice.spawnParticleBurst(pos.x, pos.y, 0xfde68a, 5, 35, 280);
    this.juice.showDamageNumber(pos.x, pos.y - 10, pos.amount ?? 1, false);
    if (this.player.getHp() <= 2) { HapticSystem.danger(); SoundSystem.setCombatIntensity(1); }
    if (this.player.getHp() > 0) this.saveCurrentState();
  }

  private onShieldBlock(pos: { x: number; y: number }): void {
    SoundSystem.playShieldBlock();
    this.juice.spawnParticleBurst(pos.x, pos.y, 0x60a5fa, 10, 45, 320);
    this.juice.spawnParticleBurst(pos.x, pos.y, 0xbfdbfe, 6, 28, 240);
    this.juice.showDamageNumber(pos.x, pos.y - 10, 0, true);
    this.cameras.main.shake(80, 0.003);
    if (this.parryXpBonus > 0) this.gainXp(this.parryXpBonus);
  }

  private incrementCombo(): void {
    this.combo++;
    this.comboResetTimer = this.COMBO_RESET_MS;
    this.game.events.emit(GAME_EVENTS.COMBO_CHANGE, this.combo);
    if (this.combo >= 5) SoundSystem.setCombatIntensity(2);
  }

  private resetCombo(): void {
    if (this.combo === 0) return;
    this.combo = 0;
    this.comboResetTimer = 0;
    this.game.events.emit(GAME_EVENTS.COMBO_CHANGE, 0);
    if (this.player.getHp() > 2) SoundSystem.setCombatIntensity(0);
  }

  /**
   * Aim assist: snap the shot to the nearest living target within range and
   * within ±AIM_ASSIST_CONE_DEG of the facing — 8-way aiming otherwise misses
   * almost everything on a touch screen.
   */
  /**
   * Picks the bolt's target: the nearest enemy roughly in the facing cone,
   * else the nearest enemy in range in ANY direction (on a phone the bow
   * button simply means "shoot the monster"). The bolt then homes in on it.
   */
  private aimAssistTarget(facingDeg: number): { angle: number; target: HomingTarget | null } {
    let cone: { angle: number; t: HomingTarget } | null = null;
    let coneDist = AIM_ASSIST_RANGE;
    let any: { angle: number; t: HomingTarget } | null = null;
    let anyDist = AIM_ASSIST_RANGE;
    const consider = (t: HomingTarget) => {
      // never lock onto something behind a labyrinth wall
      if (!this.dungeon.lineOfSight(this.player.x, this.player.y, t.x, t.y)) return;
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, t.x, t.y);
      const angle = Phaser.Math.RadToDeg(Math.atan2(t.y - this.player.y, t.x - this.player.x));
      if (dist < anyDist) { anyDist = dist; any = { angle, t }; }
      if (dist < coneDist && Math.abs(Phaser.Math.Angle.ShortestBetween(facingDeg, angle)) <= AIM_ASSIST_CONE_DEG) {
        coneDist = dist;
        cone = { angle, t };
      }
    };
    for (const enemy of this.enemies) {
      if (enemy.active && !enemy.isDying()) consider(enemy);
    }
    if (this.boss?.active && !this.boss.isDying()) consider(this.boss);
    const pick = (cone ?? any) as { angle: number; t: HomingTarget } | null;
    return pick ? { angle: pick.angle, target: pick.t } : { angle: facingDeg, target: null };
  }

  /** Angle (deg) from the player to the nearest living target within range. */
  private nearestTargetAngle(range: number): number | null {
    let best: { x: number; y: number } | null = null;
    let bestDist = range;
    const consider = (tx: number, ty: number) => {
      if (!this.dungeon.lineOfSight(this.player.x, this.player.y, tx, ty)) return;
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, tx, ty);
      if (d < bestDist) { bestDist = d; best = { x: tx, y: ty }; }
    };
    for (const enemy of this.enemies) {
      if (enemy.active && !enemy.isDying()) consider(enemy.x, enemy.y);
    }
    if (this.boss?.active && !this.boss.isDying()) consider(this.boss.x, this.boss.y);
    if (!best) return null;
    const b = best as { x: number; y: number };
    return Phaser.Math.RadToDeg(Math.atan2(b.y - this.player.y, b.x - this.player.x));
  }

  // ─── Projectile pool ──────────────────────────────────────────────────────

  private getProjectile(x: number, y: number, angle: number, isEnemy: boolean, piercing = 0): Projectile {
    const lvl = isEnemy ? 0 : Math.max(0, this.currentProjectileDamage - 1);
    const inactive = this.projectiles.find(p => !p.active);
    if (inactive) {
      inactive.reset(x, y, angle, isEnemy, piercing, lvl);
      return inactive;
    }
    const proj = new Projectile(this, x, y, angle, isEnemy);
    if (piercing > 0) proj.setPiercing(piercing);
    if (!isEnemy) proj.setLevel(lvl);
    this.projectiles.push(proj);
    return proj;
  }

  // ─── Skill synergies ──────────────────────────────────────────────────────

  private checkSynergies(): void {
    for (const syn of SKILL_SYNERGIES) {
      const needed = [...syn.requires];
      const available = [...this.chosenSkills];
      let matched = true;
      for (const req of needed) {
        const idx = available.indexOf(req);
        if (idx === -1) { matched = false; break; }
        available.splice(idx, 1);
      }
      if (!matched) continue;
      if (syn.label === 'Durchdringende Schüsse' && this.piercingShots < 2) this.piercingShots = 2;
      else if (syn.label === 'Parrier-Meister' && this.parryXpBonus === 0) this.parryXpBonus = 3;
      else if (syn.label === 'Heilsame Tränke' && !this.enhancedPotions) this.enhancedPotions = true;
      else if (syn.label === 'Sturmschütze' && this.piercingShots < 1) this.piercingShots = 1;
      else if (syn.label === 'Lebenshunger') this.vampireHealAmount = 2;
    }
  }

  // ─── Ambient barks ────────────────────────────────────────────────────────

  private nextBarkCheck = 0;
  private barkGlobalReadyAt = 0;
  private barkReadyAt = new Map<string, number>();

  /** NPCs near Kael call out short lines (NPC_BARKS) now and then — the
   *  world talks to the player instead of waiting to be talked to. */
  private updateBarks(time: number): void {
    if (time < this.nextBarkCheck) return;
    this.nextBarkCheck = time + 300;
    for (const npc of this.npcs) {
      if (npc.active) npc.setNameVisible(Phaser.Math.Distance.Between(npc.x, npc.y, this.player.x, this.player.y) < 170);
    }
    if (time < this.barkGlobalReadyAt) return;
    let best: NPC | null = null;
    let bestDist = 230;
    for (const npc of this.npcs) {
      if (!npc.active || !NPC_BARKS[npc.npcId]) continue;
      if ((this.barkReadyAt.get(npc.npcId) ?? 0) > time) continue;
      const d = Phaser.Math.Distance.Between(npc.x, npc.y, this.player.x, this.player.y);
      if (d < bestDist) { bestDist = d; best = npc; }
    }
    if (!best) return;
    const lines = NPC_BARKS[best.npcId];
    best.say(lines[Math.floor(Math.random() * lines.length)]);
    this.barkReadyAt.set(best.npcId, time + 11000 + Math.random() * 7000);
    this.barkGlobalReadyAt = time + 4200;
  }

  // ─── Quest tracking ───────────────────────────────────────────────────────

  private emitQuestState(): void {
    let state: QuestState | null;
    if (this.questKills < 5) {
      state = { ...MAIN_QUEST_STEPS.kills, progress: this.questKills, goal: 5 };
    } else if (!this.questShieldFound) {
      state = { ...MAIN_QUEST_STEPS.shield, progress: 0, goal: 1 };
    } else if (!this.questBossKilled) {
      state = { ...MAIN_QUEST_STEPS.boss, progress: 0, goal: 1 };
    } else {
      state = null;
    }
    this.game.events.emit(GAME_EVENTS.QUEST_UPDATE, state);
  }

  // ─── Objective hint ───────────────────────────────────────────────────────

  private static readonly ZONE_ORDER: ZoneId[] = ['lakeside', 'grasslands', 'forest', 'dungeon', 'dungeon_interior', 'boss_room'];

  /** Where the main quest wants you to go, as a screen-edge chevron target. */
  private computeObjective(): ObjectiveInfo | null {
    this.objectiveTarget = null;
    let label: string;
    let targetZone: ZoneId;
    let target: { x: number; y: number } | null = null;

    if (this.questKills < 5) {
      label = `Feinde besiegen (${this.questKills}/5)`;
      targetZone = 'forest';
      let best: Enemy | null = null;
      let bestDist = Infinity;
      for (const e of this.enemies) {
        if (!e.active || e.isDying()) continue;
        const d = Phaser.Math.Distance.Between(e.x, e.y, this.player.x, this.player.y);
        if (d < bestDist) { bestDist = d; best = e; }
      }
      if (best) target = { x: best.x, y: best.y };
    } else if (!this.questShieldFound) {
      label = 'Schild-Fragment finden';
      targetZone = 'dungeon';
      if (this.currentZone === 'dungeon') {
        const wall = ZONE_CONFIGS.dungeon.secretWall;
        // behind the plate gate: point at the puzzle room until it is solved
        if (wall) target = { x: wall.tx * TILE_SIZE + TILE_SIZE / 2, y: wall.ty * TILE_SIZE + TILE_SIZE / 2 };
      }
    } else if (!this.questBossKilled) {
      label = 'Den Tyrannen stellen';
      targetZone = 'boss_room';
      if (this.boss?.active) target = { x: this.boss.x, y: this.boss.y };
    } else {
      return null;
    }

    if (!target) {
      const cur = MainScene.ZONE_ORDER.indexOf(this.currentZone);
      const tgt = MainScene.ZONE_ORDER.indexOf(targetZone);
      if (tgt > cur) target = { x: WORLD_WIDTH - TILE_SIZE, y: centerY };
      else if (tgt < cur) target = { x: TILE_SIZE, y: centerY };
      else return null; // in the right zone, nothing concrete to point at
    }
    // labyrinths: a closed gate in the way? point at the puzzle that opens it
    if (this.dungeon.active) target = this.dungeon.objectiveFor(target, this.player);

    this.objectiveTarget = target;
    const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, target.x, target.y);
    if (dist < 90) return null; // close enough — no arrow needed
    const angleDeg = Phaser.Math.RadToDeg(Math.atan2(target.y - this.player.y, target.x - this.player.x));
    return { label, angleDeg, dist: Math.round(dist) };
  }

  // ─── Minimap ──────────────────────────────────────────────────────────────

  private emitMinimapUpdate(): void {
    const sx = 1 / WORLD_WIDTH;
    const sy = 1 / WORLD_HEIGHT;
    const cx2 = Math.floor(this.player.x / (TILE_SIZE * this.CHUNK_SIZE));
    const cy2 = Math.floor(this.player.y / (TILE_SIZE * this.CHUNK_SIZE));
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        this.exploredChunks.add(`${cx2 + dx},${cy2 + dy}`);

    const data: MinimapData = {
      player: { nx: this.player.x * sx, ny: this.player.y * sy },
      objective: this.objectiveTarget ? { nx: this.objectiveTarget.x * sx, ny: this.objectiveTarget.y * sy } : null,
      enemies: this.enemies.filter(e => e.active && !e.isDying()).map(e => ({ nx: e.x * sx, ny: e.y * sy })),
      boss: (this.boss && this.boss.active && !this.boss.isDying())
        ? { nx: this.boss.x * sx, ny: this.boss.y * sy } : null,
      chests: this.items.filter(i => i.active && i.itemType === 'chest' && !i.isOpened()).map(i => ({ nx: i.x * sx, ny: i.y * sy })),
      exits: this.transitionZones.map(t => ({ nx: t.zone.x * sx, ny: t.zone.y * sy })),
      npcs: this.npcs.filter(n => n.active).map(n => ({ nx: n.x * sx, ny: n.y * sy, crafter: !!n.station || n.isShop, quest: n.questMarker })),
      waystone: this.waystone
        ? { nx: this.waystone.x * sx, ny: this.waystone.y * sy, awake: this.waystoneAwake(this.waystone.zone) } : undefined,
      zone: this.currentZone,
      exploredChunks: [...this.exploredChunks],
    };
    const maze = this.dungeon.layout;
    if (!maze && this.pathSolid) { data.walls = this.pathSolid; data.wallSize = MAP_WIDTH; }
    if (maze) {
      const mk = this.dungeon.mapMarkers();
      data.walls = maze.solid;
      data.wallSize = maze.size;
      data.gates = mk.gates.map(g => ({ nx: g.x * sx, ny: g.y * sy }));
      data.keyItem = mk.key ? { nx: mk.key.x * sx, ny: mk.key.y * sy } : null;
    }
    this.game.events.emit(GAME_EVENTS.MINIMAP_UPDATE, data);
  }

  // ─── Save / Load ──────────────────────────────────────────────────────────

  /**
   * Debounced save: callers just mark the state dirty; the actual
   * (synchronous, main-thread) localStorage write happens at most every
   * 2.5s in update(), plus immediately at critical moments via flushSave()
   * (zone change, game over, tab hidden, scene shutdown).
   */
  private saveCurrentState(): void {
    this.saveDirty = true;
  }

  /** Pause menu → "Zum Hauptmenü": write the run (position included) now,
   *  synchronously, before the page reloads into the main menu. */
  private onSaveRequest(): void {
    this.saveDirty = true;
    this.flushSave();
  }

  private flushSave(): void {
    if (!this.saveDirty) return;
    // Never overwrite the checkpoint with a dead state — "Weiter" after a
    // game over resumes from the last living save.
    if (this.player.getHp() <= 0) { this.saveDirty = false; return; }
    this.saveDirty = false;
    SaveSystem.save({
      hp: this.player.getHp(),
      maxHp: this.player.getMaxHp(),
      zone: this.currentZone,
      xp: this.xp,
      level: this.level,
      savedAt: Date.now(),
      killedEnemies: [...this.killedEnemyIds],
      ngPlus: this.ngPlus,
      chosenSkills: [...this.chosenSkills],
      openedSecrets: [...this.openedSecrets],
      questKills: this.questKills,
      questShieldFound: this.questShieldFound,
      questBossKilled: this.questBossKilled,
      materials: { ...this.materials },
      sideQuests: { ...this.sideQuests },
      questsV2: true,
      seenStoryBeats: [...this.seenStoryBeats],
      attackBonus: this.attackBonus,
      projectileDamage: this.currentProjectileDamage,
      shieldCharges: this.player.getShieldCharges(),
      potions: this.potions,
      posX: this.player.x,
      posY: this.player.y,
      bossDefeated: this.bossDefeated,
      gold: this.gold,
      collectedShards: [...this.collectedShards],
      equipment: { ...this.equipment },
      bag: [...this.bag],
      difficulty: Difficulty.id,
      stats: { ...this.stats, byType: { ...this.stats.byType } },
      achievements: [...this.achievements],
    });
  }

  // ─── waystones (fast travel) ──────────────────────────────────────────────

  /** One Wegkristall per zone (not the boss room), near where you arrive.
   *  ty -1 = the labyrinth's entrance row. Snapped onto floor / path. */
  static readonly WAYSTONE_TILES: Partial<Record<ZoneId, [number, number]>> = {
    grasslands: [26, 25], lakeside: [38, 22], forest: [5, 22], dungeon: [4, -1], dungeon_interior: [4, -1],
  };
  static readonly WAYSTONE_ZONES = Object.keys(MainScene.WAYSTONE_TILES) as ZoneId[];

  private waystone: {
    zone: ZoneId; x: number; y: number;
    img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text;
  } | null = null;

  private waystoneAwake(zone: ZoneId): boolean {
    return this.openedSecrets.has(`waystone:${zone}`);
  }

  private placeWaystone(zone: ZoneId, entranceTy: number | null): void {
    const spot = MainScene.WAYSTONE_TILES[zone];
    if (!spot || !this.textures.exists('pz-crystal')) return;
    let tx = spot[0];
    let ty = spot[1] < 0 ? entranceTy ?? 22 : spot[1];
    let x = tx * TILE_SIZE + TILE_SIZE / 2;
    let y = ty * TILE_SIZE + TILE_SIZE / 2;
    if (this.dungeonLayout) ({ x, y } = this.dungeon.snap(x, y, this.dungeonLayout.lockedRooms));
    if (this.walkLayout) {
      [tx, ty] = nearestWalkable(this.walkLayout.mask, Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE));
      x = tx * TILE_SIZE + TILE_SIZE / 2;
      y = ty * TILE_SIZE + TILE_SIZE / 2;
    }
    if (!this.dungeonLayout && !this.walkLayout && this.physics.overlapRect(x - 12, y - 8, 24, 16, false, true).length) {
      const free = this.freeSpotNear(x, y, 20, 60);
      if (free) ({ x, y } = free);
    }
    const img = this.add.image(x, y + 8, 'pz-crystal').setOrigin(0.5, 0.92);
    img.setScale(46 / img.height).setDepth(y + 8);
    const glow = this.add.image(x, y - 10, 'particle-soft').setBlendMode(Phaser.BlendModes.ADD).setScale(2.4).setDepth(y + 9);
    // a name tag like the villagers' (shown when Kael comes close) — players
    // walked past the plain crystal without knowing what it was
    const label = this.add.text(x, y - 58, '', {
      fontFamily: 'Georgia, serif', fontSize: '11px', color: '#cffafe', align: 'center',
      stroke: '#082f49', strokeThickness: 3,
    }).setOrigin(0.5, 1).setDepth(4300).setVisible(false);
    this.waystone = { zone, x, y, img, glow, label };
    this.styleWaystone();
    this.emitWaystones();
  }

  /** The map's fast-travel list: every awakened waystone. */
  private emitWaystones(): void {
    const awake = MainScene.WAYSTONE_ZONES.filter(z => this.waystoneAwake(z));
    this.game.events.emit(GAME_EVENTS.WAYSTONES_UPDATE, awake);
    // saves that woke crystals before the map could travel: explain it once
    if (awake.length >= 2 && !this.seenStoryBeats.has('tip:waystone')) {
      this.seenStoryBeats.add('tip:waystone');
      this.time.delayedCall(2500, () => this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE,
        'Tipp: Schnellreise! Am Wegkristall den Aktions-Knopf „Reisen“ drücken – oder überall über die Karte (Minimap antippen).'));
    }
  }

  private styleWaystone(): void {
    const w = this.waystone;
    if (!w) return;
    const awake = this.waystoneAwake(w.zone);
    w.img.setTint(awake ? 0xa5f3fc : 0x94a3b8);
    w.glow.setTint(awake ? 0x22d3ee : 0x64748b);
    this.tweens.killTweensOf(w.glow);
    w.glow.setAlpha(awake ? 0.75 : 0.25);
    if (awake) this.tweens.add({ targets: w.glow, alpha: 0.35, scale: 2.0, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    w.label.setText(!awake ? 'Wegkristall\nNäher gehen zum Erwecken'
      : this.travelTargets().length ? 'Wegkristall\nAktion: Reisen'
      : 'Wegkristall\nErwecke weitere zum Reisen');
  }

  /** Where this zone's crystal can carry Kael: the other awakened ones. With
   *  none, the action button stays hidden (it used to offer "Reisen" and only
   *  repeat "Erwecke weitere Wegkristalle" on every tap). */
  private travelTargets(): ZoneId[] {
    const w = this.waystone;
    if (!w || !this.waystoneAwake(w.zone)) return [];
    return MainScene.WAYSTONE_ZONES.filter(z => z !== w.zone && this.waystoneAwake(z));
  }

  private nearWaystone(radius: number): boolean {
    const w = this.waystone;
    return !!w && Phaser.Math.Distance.Between(w.x, w.y, this.player.x, this.player.y + 12) < radius;
  }

  /** Walking up to a waystone awakens it (travel: action button or map). */
  private updateWaystone(): void {
    const w = this.waystone;
    if (!w || this.isTransitioning) return;
    w.label.setVisible(this.nearWaystone(190));
    // waking needs no exact step onto the stone, travelling does
    if (!this.waystoneAwake(w.zone) && this.nearWaystone(64)) {
      this.openedSecrets.add(`waystone:${w.zone}`);
      this.styleWaystone();
      SoundSystem.playCrystalNote(2);
      this.juice.spawnParticleBurst(w.x, w.y - 14, 0x67e8f9, 14, 55, 600);
      this.juice.showFloatingText(w.x, w.y - 64, 'Wegkristall erweckt!', '#a5f3fc');
      const first = !this.seenStoryBeats.has('tip:waystone');
      this.seenStoryBeats.add('tip:waystone');
      this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, first
        ? 'Tipp: Wegkristall erweckt! Ist ein zweiter wach, reist du zwischen ihnen: am Kristall per Aktions-Knopf „Reisen“ – oder überall über die Karte (Minimap antippen).'
        : `Wegkristall: ${ZONES[w.zone].name} erweckt – Schnellreise über die Karte.`);
      this.bump('waystones');
      this.emitWaystones();
      this.saveCurrentState();
      return;
    }
  }

  /** The awakened crystal's menu — opened with the action button, like a chest
   *  (walking through used to pop it open, which got in the way). */
  private openWaystoneMenu(): void {
    const w = this.waystone;
    if (!w || this.isTransitioning) return;
    const options = this.travelTargets().map(z => ({ zone: z, name: ZONES[z].name }));
    if (!options.length) return;
    this.pauseWorld();
    this.game.events.emit(GAME_EVENTS.TRAVEL_OPEN, { options });
  }

  private onTravelClose(): void {
    this.resumeWorld();
  }

  /** An enemy close by that is after Kael — no fast travel out of a fight. */
  private inFight(): boolean {
    return this.enemies.some(e => e.active && e.getState() !== 'PATROL'
      && Phaser.Math.Distance.Between(e.x, e.y, this.player.x, this.player.y) < 320);
  }

  private onTravelTo(zone: ZoneId): void {
    if (!this.waystoneAwake(zone) || this.isTransitioning) { this.resumeWorld(); return; }
    // from the map (not standing at a crystal): not from the Tyrant's hall, not mid-fight
    if (!this.nearWaystone(60)) {
      const why = this.currentZone === 'boss_room' ? 'Die Leere lässt dich hier nicht fort.'
        : this.inFight() ? 'Nicht mitten im Kampf!' : null;
      if (why) {
        this.juice.showFloatingText(this.player.x, this.player.y - 46, why, '#fca5a5');
        this.resumeWorld();
        return;
      }
    }
    this.resumeWorld();
    this.isTransitioning = true;
    this.player.setFrozen(true);
    SoundSystem.playZoneTransition();
    this.cameras.main.fadeOut(TRANSITION_FADE_MS, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.loadZone(zone, null);
      const w = this.waystone;
      if (w) {
        // step out just below the crystal
        this.player.setPosition(w.x, w.y + 26);
        (this.player.body as Phaser.Physics.Arcade.Body).reset(w.x, w.y + 26);
        this.player.setDepth(this.player.y + 1);
      }
      this.clearArrival();
      this.cameras.main.fadeIn(TRANSITION_FADE_MS, 0, 0, 0);
      this.cameras.main.once('camerafadeincomplete', () => {
        this.isTransitioning = false;
        this.player.setFrozen(false);
        this.saveCurrentState();
        this.flushSave();
      });
    });
  }

  // ─── statistics & achievements ────────────────────────────────────────────

  private achievementContext(): AchievementContext {
    return {
      shards: this.collectedShards.size,
      totalShards: TOTAL_SONG_SHARDS,
      totalQuests: SIDE_QUESTS.length,
      totalWaystones: MainScene.WAYSTONE_ZONES.length,
    };
  }

  /** Count something and pay out any achievement it completes. */
  private bump(key: Exclude<keyof GameStats, 'byType'>, n = 1): void {
    this.stats[key] += n;
    this.checkAchievements();
  }

  private checkAchievements(): void {
    // derived from the save, so old runs count what they already did
    this.stats.questsDone = Object.values(this.sideQuests).filter(p => p === -2).length;
    const fresh = newlyUnlocked(this.stats, this.achievementContext(), this.achievements);
    if (!fresh.length) return;
    fresh.forEach((a, i) => {
      this.achievements.add(a.id);
      // one notice at a time
      this.time.delayedCall(700 + i * 3100, () => {
        this.addGold(a.reward, false);
        SoundSystem.playQuestDone();
        this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, `Erfolg: ${a.title} (+${a.reward} Gold)`);
      });
    });
    this.saveCurrentState();
  }

  private emitAchievements(): void {
    this.checkAchievements();
    this.game.events.emit(GAME_EVENTS.ACHIEVEMENTS_UPDATE, {
      stats: { ...this.stats, byType: { ...this.stats.byType } },
      unlocked: [...this.achievements],
      ctx: this.achievementContext(),
      difficulty: Difficulty.id,
    });
  }

  /** Death doesn't save the run — but the death counter is written straight in. */
  private onGameOverStats(): void {
    this.stats.deaths++;
    const save = SaveSystem.load();
    if (save) { save.stats.deaths = Math.max(save.stats.deaths + 1, this.stats.deaths); SaveSystem.save(save); }
  }

  /** Pause menu: another difficulty for this save (applies right away). */
  private onSetDifficulty(id: DifficultyId): void {
    if (!isDifficulty(id) || id === Difficulty.id) return;
    Difficulty.set(id);
    this.game.events.emit(GAME_EVENTS.DIFFICULTY_CHANGE, Difficulty.id);
    this.saveCurrentState();
  }

  private gainXpWithCombo(base: number): void {
    const entry = COMBO_XP_MULT.find(e => this.combo >= e.min);
    const mult = entry ? entry.mult : 1;
    this.gainXp(Math.round(base * mult));
  }

  private gainXp(amount: number): void {
    if (this.level >= MAX_LEVEL) return;
    this.xp += amount;
    const threshold = XP_THRESHOLDS[this.level - 1];
    this.game.events.emit(GAME_EVENTS.XP_CHANGE, { xp: this.xp, level: this.level, nextLevelXp: threshold });
    if (this.xp >= threshold) {
      this.level++;
      this.onLevelUp();
    }
  }

  private onLevelUp(): void {
    this.player.setHp(this.player.getMaxHp());
    SoundSystem.playLevelUp();
    HapticSystem.levelUp();
    this.game.events.emit(GAME_EVENTS.LEVEL_UP, this.level);
    this.game.events.emit(GAME_EVENTS.XP_CHANGE, {
      xp: this.xp, level: this.level, nextLevelXp: XP_THRESHOLDS[this.level - 1] ?? null,
    });
    this.juice.spawnParticleBurst(this.player.x, this.player.y, 0xfde68a, 16, 80, 500);
    this.juice.spawnParticleBurst(this.player.x, this.player.y, 0x4ade80, 12, 60, 400);
    this.cameras.main.shake(200, 0.006);
    this.saveCurrentState();
    const allSkills: LevelUpSkill[] = ['hp_up', 'attack_up', 'shield', 'xp_boost', 'speed_up'];
    if (!this.doubleShot) allSkills.push('double_shot');
    if (this.level >= 3 && !this.vampireActive) allSkills.push('vampire');
    if (this.level >= 3 && !this.dashUnlocked) allSkills.push('dash');
    const choices = allSkills.sort(() => Math.random() - 0.5).slice(0, 3);
    this.scene.pause();
    this.game.events.emit(GAME_EVENTS.LEVEL_UP_CHOICE, { skills: choices, chosen: [...this.chosenSkills] });
  }

  private handleShopBuy(itemId: ShopItemId): void {
    const item = SHOP_ITEMS.find(i => i.id === itemId);
    // Gold buys things; XP only levels (the old XP-as-currency sabotaged leveling).
    if (!item || this.gold < item.goldCost) return;
    this.addGold(-item.goldCost, false);
    switch (itemId) {
      case 'heart':              this.player.heal(HEART_HEAL_AMOUNT); SoundSystem.playHeal(); break;
      case 'heal_potion':        this.grantItem('potion'); break;
      case 'shield_charge':      this.player.addShield(); break;
      case 'projectile_upgrade': this.currentProjectileDamage += 1; break;
    }
    this.juice.spawnParticleBurst(this.player.x, this.player.y, 0xfde68a, 8, 50, 350);
    this.saveCurrentState();
    this.game.events.emit(GAME_EVENTS.SHOP_OPEN, { npcName: 'Händler Aldric', items: SHOP_ITEMS, gold: this.gold });
  }

  /** Adds (or removes) gold, updates the HUD and optionally shows a popup. */
  private addGold(amount: number, showText = true): void {
    this.gold = Math.max(0, this.gold + amount);
    if (amount > 0) this.stats.goldEarned += amount;
    this.game.events.emit(GAME_EVENTS.GOLD_CHANGE, this.gold);
    if (showText && amount > 0) {
      SoundSystem.playCoin();
      this.juice.showFloatingText(this.player.x, this.player.y - 30, `+${amount} Gold`, '#fcd34d');
    }
    this.saveCurrentState();
  }

  /** Enemy gold drop with ±25% variance. */
  private rollGoldDrop(base: number): number {
    const v = GOLD_DROP_VARIANCE;
    return Math.max(1, Math.round(base * (1 - v + Math.random() * 2 * v)));
  }

  private handleSkillChosen(skill: LevelUpSkill): void {
    this.scene.resume();
    this.chosenSkills.push(skill);
    // Persistent effects derive idempotently from chosenSkills (restored on load).
    this.applySkillEffects();
    // One-time effects of this specific pick:
    switch (skill) {
      case 'hp_up': this.player.heal(2); break; // fill the two new half-hearts
      case 'shield': this.player.addShield(); break;
      case 'xp_boost': this.gainXp(60); break;
    }
    this.juice.spawnParticleBurst(this.player.x, this.player.y, 0xfde68a, 18, 90, 550);
    this.saveCurrentState();
  }

  // ─── Items & stats (the old 3-slot inventory is gone: upgrades are stats) ──

  /** Applies a found/rewarded item's effect. The single place items turn into stats. */
  private grantItem(item: InventoryItem): void {
    switch (item) {
      case 'heart':
        this.player.heal(HEART_HEAL_AMOUNT);
        break;
      case 'potion':
        this.addPotions(1);
        break;
      case 'sword_upgrade':
        this.attackBonus += 2;
        this.recalculateAttackDamage();
        this.juice.showFloatingText(this.player.x, this.player.y - 24, '+2 Schwertschaden ⚔', '#fbbf24');
        break;
      case 'projectile_upgrade':
        this.currentProjectileDamage += 1;
        this.juice.showFloatingText(this.player.x, this.player.y - 24, '+1 Bogenschaden 🏹', '#fbbf24');
        break;
      case 'shield_fragment':
        this.player.addShield();
        if (!this.questShieldFound) {
          this.questShieldFound = true;
          this.emitQuestState();
          this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, 'Schild-Fragment gefunden!');
          this.time.delayedCall(700, () => this.showStoryBeat(SHIELD_REVELATION));
        }
        break;
    }
    this.saveCurrentState();
  }

  /** Song shard pickup: a note of Mira's song, a little gold, a memory (WP11). */
  private collectShard(id: string): void {
    this.time.delayedCall(0, () => this.checkAchievements());
    if (!id || this.collectedShards.has(id)) return;
    this.collectedShards.add(id);
    this.progressSideQuests('collect_shards');
    SoundSystem.playMirasSong('lullaby');
    this.addGold(GOLD_SHARD, false);
    HapticSystem.levelUp();
    this.game.events.emit(
      GAME_EVENTS.QUEST_COMPLETE,
      `Liedfragment gefunden (${this.collectedShards.size}/${TOTAL_SONG_SHARDS})`,
    );
    // Each shard returns one of Arthos' memories (WP11).
    const memory = SHARD_MEMORIES[id];
    if (memory) {
      this.time.delayedCall(650, () => {
        this.showStoryBeat({ id: `memory_${id}`, npcName: memory.npcName, lines: memory.lines, voice: memory.voice });
        // All six: the whole song — full heal, once, after the memory closes.
        if (this.collectedShards.size >= TOTAL_SONG_SHARDS && !this.seenStoryBeats.has(ALL_SHARDS_BEAT.id)) {
          this.game.events.once(GAME_EVENTS.DIALOG_CLOSE, () => {
            this.time.delayedCall(500, () => {
              if (this.showStoryBeat(ALL_SHARDS_BEAT)) {
                this.player.setHp(this.player.getMaxHp());
                SoundSystem.playHeal();
              }
            });
          });
        }
      });
    }
    this.saveCurrentState();
  }

  private addPotions(delta: number): void {
    this.potions = Math.max(0, this.potions + delta);
    this.emitPotionsChange();
    this.saveCurrentState();
  }

  private recalculateAttackDamage(): void {
    const attackUps = this.chosenSkills.filter(s => s === 'attack_up').length;
    this.currentAttackDamage = ATTACK_DAMAGE + this.attackBonus + attackUps * 2 + this.gear.stats.damage;
  }

  /**
   * Derives ALL persistent skill effects from chosenSkills — idempotent, so
   * loading a save restores exactly what was picked (M1). One-time effects
   * (shield charge, xp boost, heals) stay in handleSkillChosen.
   */
  private applySkillEffects(): void {
    const count = (s: LevelUpSkill) => this.chosenSkills.filter(k => k === s).length;
    this.recalculateAttackDamage();
    // + one heart per finished side quest that rewards one (Brida's blessing)
    const questHearts = SIDE_QUESTS.filter(q => q.rewardItem === 'hp_up' && this.sideQuests[q.id] === -2).length;
    this.player.setMaxHp(Math.min(MAX_HP_CAP, MAX_HP + 2 * count('hp_up') + 2 * questHearts + this.gear.stats.life));
    this.player.setSpeedMult(Math.pow(1.15, count('speed_up')) * (1 + this.gear.stats.moveSpeed / 100));
    this.player.setAttackSpeedMult(1 + this.gear.stats.atkSpeed / 100);
    this.player.setDamageReduction(this.gear.stats.armor / 100);
    this.combat?.setAspects(this.gear.aspects);
    this.doubleShot = count('double_shot') > 0;
    this.vampireActive = count('vampire') > 0;
    const dash = count('dash') > 0;
    this.dashUnlocked = dash;
    this.player.setDodgeSkilled(dash);
    this.checkSynergies();
  }

  private emitPotionsChange(): void {
    this.game.events.emit(GAME_EVENTS.INVENTORY_CHANGE, this.potions);
  }

  // ─── Materials & crafting ─────────────────────────────────────────────────

  private static readonly QUEST_KIND_BY_MATERIAL: Partial<Record<MaterialId, SideQuestKind>> = {
    herb: 'gather_herb',
    wood: 'gather_wood',
    ore: 'gather_ore',
    essence: 'gather_essence',
  };

  private addMaterial(id: MaterialId, amount: number): void {
    this.materials[id] = (this.materials[id] ?? 0) + amount;
    const questKind = MainScene.QUEST_KIND_BY_MATERIAL[id];
    if (questKind && amount > 0) this.progressSideQuests(questKind);
    this.emitMaterialsChange();
    this.saveCurrentState();
  }

  private emitMaterialsChange(): void {
    this.game.events.emit(GAME_EVENTS.MATERIALS_CHANGE, { ...this.materials });
  }

  private openCrafting(npcName: string, station: 'forge' | 'alchemy'): void {
    // the forge also works on the worn gear: send it along
    if (station === 'forge') { this.emitInventory(); this.seenStoryBeats.add('tip:forge'); }
    this.emitMaterialsChange();
    this.game.events.emit(GAME_EVENTS.CRAFT_OPEN, {
      npcName,
      station,
      materials: { ...this.materials },
    });
  }

  /** Back in the village with gear on and Torvin's forge never opened: point at it once. */
  private maybeForgeTip(): void {
    if (this.currentZone !== 'grasslands' || this.seenStoryBeats.has('tip:forge')) return;
    if (!ITEM_SLOTS.some(s => this.equipment[s])) return;
    this.seenStoryBeats.add('tip:forge');
    this.time.delayedCall(3200, () => this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE,
      'Tipp: Schmied Torvin (orangener Punkt auf der Karte) veredelt deine Ausrüstung – sprich ihn an!'));
  }

  /** Torvin refines (tier +1) or re-rolls an equipped item for gold + materials. */
  private handleForge(data: { slot: ItemSlot; action: ForgeAction }): void {
    const item = this.equipment[data.slot];
    if (!item) return;
    const cost = forgeCost(item, data.action);
    if (!cost || this.gold < cost.gold) return;
    for (const [mat, n] of Object.entries(cost.mats) as Array<[MaterialId, number]>) {
      if ((this.materials[mat] ?? 0) < n) return;
    }
    for (const [mat, n] of Object.entries(cost.mats) as Array<[MaterialId, number]>) {
      this.materials[mat] = (this.materials[mat] ?? 0) - n;
    }
    this.addGold(-cost.gold, false);
    const forged = data.action === 'upgrade' ? upgradeItem(item) : rerollItem(item);
    this.equipment[data.slot] = forged;
    this.bump('forged');
    this.refreshGear();
    this.emitInventory();
    this.emitMaterialsChange();
    SoundSystem.playAttack(true);
    SoundSystem.playCoin();
    this.juice.spawnParticleBurst(this.player.x, this.player.y - 10, 0xfb923c, 12, 45, 450);
    this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE,
      `Schmiede: ${data.action === 'upgrade' ? 'Veredelt' : 'Neu geschmiedet'} — ${displayName(forged)}`);
    this.saveCurrentState();
  }

  private handleCraft(data: { recipeId: string; npcName: string }): void {
    const recipe = RECIPES.find(r => r.id === data.recipeId);
    if (!recipe) return;
    for (const [mat, needed] of Object.entries(recipe.cost) as Array<[MaterialId, number]>) {
      if ((this.materials[mat] ?? 0) < needed) return;
    }
    for (const [mat, needed] of Object.entries(recipe.cost) as Array<[MaterialId, number]>) {
      this.materials[mat] = (this.materials[mat] ?? 0) - needed;
    }
    switch (recipe.output) {
      case 'potion':             this.grantItem('potion'); break;
      case 'sword_upgrade':      this.grantItem('sword_upgrade'); break;
      case 'shield_charge':      this.player.addShield(); break;
      case 'projectile_upgrade': this.currentProjectileDamage += 1; break;
      case 'heal_2':             this.player.heal(2); SoundSystem.playHeal(); break;
      case 'heal_full':          this.player.setHp(this.player.getMaxHp()); SoundSystem.playHeal(); break;
    }
    SoundSystem.playChestOpen();
    this.juice.spawnParticleBurst(this.player.x, this.player.y, 0xfde68a, 12, 60, 420);
    this.juice.showFloatingText(this.player.x, this.player.y - 24, recipe.label, '#fde68a');
    this.emitMaterialsChange();
    this.saveCurrentState();
    // refresh the open crafting screen with the new material counts
    this.openCrafting(data.npcName, recipe.station);
  }

  // ─── Side quests ──────────────────────────────────────────────────────────

  // Side quest state values: undefined = not offered, 0..goal-1 = active,
  // -1 = completed (reward given, thanks pending), -2 = thanked.
  // `important` marks one-time dialogs (offer/done/delivery) that outrank
  // story-stage overrides; reminder lines yield to them.
  private pendingQuestDialog: { lines: string[]; important: boolean; voice?: string[] } | null = null;
  /** Voice clips of the quest dialog handed out by the last getNpcLines call. */
  private lastNpcVoice: string[] | undefined;

  private onNpcTalked(npcId: string): void {
    // The song accompanies its keepers: Mira's confession and Lina singing.
    const stage = getStoryStage(this.questKills, this.questShieldFound, this.questBossKilled);
    if (stage === 'act3' && (npcId === 'mira' || npcId === 'lina')) {
      SoundSystem.playMirasSong('lullaby');
    }

    this.pendingQuestDialog = null;
    let changed = false;

    // Schwester Agnes blesses: a free full heal at the chapel.
    if (npcId === 'agnes' && this.player.getHp() < this.player.getMaxHp()) {
      this.player.setHp(this.player.getMaxHp());
      SoundSystem.playHeal();
      this.juice.spawnParticleBurst(this.player.x, this.player.y, 0xfef3c7, 14, 60, 600);
      this.juice.showFloatingText(this.player.x, this.player.y - 26, 'Gesegnet: volle Gesundheit', '#fef3c7');
    }

    for (const quest of SIDE_QUESTS) {
      const progress = this.sideQuests[quest.id];

      // Deliver a message: talking to the target completes a talk_npc quest.
      if (quest.kind === 'talk_npc' && quest.targetNpc === npcId
          && progress !== undefined && progress >= 0 && progress < quest.goal) {
        this.sideQuests[quest.id] = quest.goal;
        if (quest.targetLines) this.queueQuestDialog(quest.targetLines, true);
        this.completeSideQuest(quest.id);
        changed = true;
        continue;
      }

      if (quest.giver !== npcId) continue;

      if (progress === undefined) {
        // not yet: another quest has to be handed in first (`requires`)
        if (!isSideQuestUnlocked(quest, this.sideQuests)) continue;
        // First talk: activate and tell the quest's story.
        this.sideQuests[quest.id] = 0;
        this.queueQuestDialog(quest.offerLines, true);
        changed = true;
        this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, `Neue Aufgabe: ${quest.title}`);
        this.onSideQuestActivated(quest);
      } else if (progress >= 0 && progress < quest.goal) {
        if (quest.activeLines) this.queueQuestDialog(quest.activeLines, false);
      } else if (progress === -1) {
        // Goal reached: hand it in — the payoff dialog and the reward.
        this.queueQuestDialog(quest.doneLines, true, quest.doneVoice);
        this.turnInSideQuest(quest.id);
        changed = true;
      }
    }

    if (changed) {
      this.emitSideQuests();
      this.saveCurrentState();
    }
  }

  /** Several quests can speak at once (e.g. delivering Hilde's bread to Bram
   *  while Bram offers his own quest) — their lines are chained. */
  private queueQuestDialog(lines: string[], important: boolean, voice?: string[]): void {
    const prev = this.pendingQuestDialog;
    if (!prev) { this.pendingQuestDialog = { lines, important, voice }; return; }
    if (!important && prev.important) return; // a reminder never displaces a one-time line
    // keep clips aligned with their lines ('' = unvoiced line)
    const v = prev.voice || voice
      ? [...(prev.voice ?? prev.lines.map(() => '')), ...(voice ?? lines.map(() => ''))]
      : undefined;
    this.pendingQuestDialog = { lines: [...prev.lines, ...lines], important: prev.important || important, voice: v };
  }

  /** Quest-kind specific setup right after a side quest is accepted. */
  private onSideQuestActivated(quest: (typeof SIDE_QUESTS)[number]): void {
    if (quest.kind === 'collect_shards') {
      // shards found before talking to the bard count, too
      const have = Math.min(this.collectedShards.size, quest.goal);
      if (have > 0) {
        this.sideQuests[quest.id] = have;
        if (have >= quest.goal) this.completeSideQuest(quest.id);
      }
    } else if (quest.kind === 'fetch' && quest.fetch?.zone === this.currentZone) {
      this.spawnQuestItems(quest);
    } else if (quest.kind === 'catch' && quest.catch?.zone === this.currentZone) {
      this.spawnQuestCritters(quest);
    } else if (quest.kind === 'kill_guardian' && quest.guardian?.zone === this.currentZone) {
      this.spawnGuardian(quest);
    }
  }

  /** One step of progress for one specific quest (fetch pickups, catches). */
  private advanceSideQuest(questId: string): void {
    const quest = SIDE_QUESTS.find(q => q.id === questId);
    const p = this.sideQuests[questId];
    if (!quest || p === undefined || p < 0) return;
    this.sideQuests[questId] = p + 1;
    if (p + 1 >= quest.goal) this.completeSideQuest(questId);
    this.emitSideQuests();
    this.saveCurrentState();
  }

  // ─── Zone life: animals, runaway hens, quest items, the bard's music ──────

  private spawnZoneLife(zone: ZoneId): void {
    const add = (texture: string, x: number, y: number, cfg: Partial<ConstructorParameters<typeof Critter>[1]>) => {
      if (!this.textures.exists(texture)) return;
      this.critters.push(new Critter(this, { texture, width: 22, x, y, roam: 50, speed: 30, ...cfg }));
    };
    if (zone === 'grasslands') {
      // sheep in the south-east pasture, hens at Jorin's coop, a dog with the kids
      for (const [dx, dy] of [[0, 0], [-46, 22], [42, 34]]) {
        add('animal-sheep', centerX + 205 + dx, centerY + 200 + dy, { width: 36, roam: 50, speed: 10, idleMotion: 'graze' });
      }
      for (const [dx, dy] of [[0, 0], [-24, 14], [20, 20]]) {
        add('animal-hen', centerX - 392 + dx, centerY + 232 + dy, { width: 19, roam: 42, speed: 26, hop: 2.5, idleMotion: 'peck' });
      }
      add('animal-dog', centerX + 30, centerY + 110, { width: 30, roam: 80, speed: 46, hop: 2 });
      // Minka is home again once Ella's quest is done
      const ella = this.sideQuests['ella_cat'];
      if (ella !== undefined && ella < 0) add('animal-cat', centerX - 70, centerY + 112, { width: 19, still: true });
    }
    if (zone === 'lakeside') {
      // ducks on the south shore (the lake's blockers keep them on land)
      const duck = { width: 22, roam: 46, speed: 24, hop: 1.5, idleMotion: 'peck' as const };
      for (const [x, y] of [[330, 560], [362, 578], [296, 548]]) add('animal-duck', x, y, duck);
      // Nele's runaways are back home once her quest is done
      const nele = this.sideQuests['nele_ducks'];
      if (nele !== undefined && nele < 0) for (const [x, y] of [[500, 640], [520, 660], [590, 650], [610, 628]]) add('animal-duck', x, y, duck);
    }
    for (const quest of SIDE_QUESTS) {
      const p = this.sideQuests[quest.id];
      if (p === undefined || p < 0 || p >= quest.goal) continue;
      if (quest.kind === 'fetch' && quest.fetch?.zone === zone) this.spawnQuestItems(quest);
      if (quest.kind === 'catch' && quest.catch?.zone === zone) this.spawnQuestCritters(quest);
      if (quest.kind === 'kill_guardian' && quest.guardian?.zone === zone) this.spawnGuardian(quest);
    }
  }

  /** The corrupted forest guardian appears while its quest is active. */
  private spawnGuardian(quest: (typeof SIDE_QUESTS)[number]): void {
    const g = quest.guardian;
    if (!g || this.enemies.some(e => e.enemyType === 'guardian' && e.active)) return;
    this.spawnEnemies([{ tx: g.tx, ty: g.ty, axis: 'x', type: 'guardian' }]);
  }

  private spawnQuestItems(quest: (typeof SIDE_QUESTS)[number]): void {
    const f = quest.fetch;
    if (!f || !this.textures.exists(f.texture) || this.questItems.some(q => q.questId === quest.id)) return;
    // the first `progress` spots count as already found
    const done = Math.max(0, this.sideQuests[quest.id] ?? 0);
    for (const spot of f.spots.slice(done)) {
      const x = spot.tx * TILE_SIZE + TILE_SIZE / 2;
      const y = spot.ty * TILE_SIZE + TILE_SIZE / 2;
      const tex = spot.texture ?? f.texture;
      if (!this.textures.exists(tex)) continue;
      const img = this.add.image(x, y, tex).setOrigin(0.5, 0.92);
      img.setScale(f.width / img.width).setDepth(y);
      if (f.tint !== undefined) img.setTint(f.tint);
      let glint: Phaser.GameObjects.Image | null = null;
      if (this.textures.exists('particle-soft')) {
        glint = this.add.image(x, y - 8, 'particle-soft').setTint(f.tint ?? 0xfde68a)
          .setBlendMode(Phaser.BlendModes.ADD).setDepth(y + 1);
        this.tweens.add({ targets: glint, alpha: { from: 0.25, to: 0.9 }, scale: { from: 1, to: 1.8 }, yoyo: true, repeat: -1, duration: 800 });
        glint.once(Phaser.GameObjects.Events.DESTROY, () => this.tweens.killTweensOf(glint!));
      }
      this.questItems.push({ questId: quest.id, img, glint });
    }
  }

  private spawnQuestCritters(quest: (typeof SIDE_QUESTS)[number]): void {
    const c = quest.catch;
    if (!c || !this.textures.exists(c.texture) || this.questCritters.some(q => q.questId === quest.id)) return;
    const left = quest.goal - Math.max(0, this.sideQuests[quest.id] ?? 0);
    c.spots.slice(0, left).forEach(([dx, dy]) => {
      this.questCritters.push({ questId: quest.id, critter: new Critter(this, {
        texture: c.texture, width: c.width, x: centerX + dx, y: centerY + dy,
        roam: 70, speed: 34, hop: c.glow ? 0 : 3, idleMotion: c.glow ? 'none' : 'peck', flee: true,
        tint: c.tint, glow: c.glow,
      }) });
    });
  }

  private updateZoneLife(time: number, delta: number): void {
    const px = this.player.x, py = this.player.y + 20; // feet
    for (const c of this.critters) c.update(delta, px, py);

    for (let i = this.questCritters.length - 1; i >= 0; i--) {
      const { questId, critter } = this.questCritters[i];
      critter.update(delta, px, py);
      if (Phaser.Math.Distance.Between(critter.x, critter.y, px, py) < 26) {
        const quest = SIDE_QUESTS.find(q => q.id === questId);
        this.juice.spawnParticleBurst(critter.x, critter.y - 8, quest?.catch?.tint ?? 0xfef3c7, 10, 50, 420);
        SoundSystem.playPickup();
        critter.destroy();
        this.questCritters.splice(i, 1);
        this.advanceSideQuest(questId);
        const p = this.sideQuests[questId];
        const label = quest?.catch?.found ?? 'Gefangen!';
        this.juice.showFloatingText(px, py - 44, p !== undefined && p >= 0 ? `${label} (${p}/${quest?.goal})` : `${label} Alle!`, '#fef3c7');
      }
    }

    for (let i = this.questItems.length - 1; i >= 0; i--) {
      const qi = this.questItems[i];
      if (Phaser.Math.Distance.Between(qi.img.x, qi.img.y, px, py) > 30) continue;
      const quest = SIDE_QUESTS.find(q => q.id === qi.questId);
      qi.img.destroy();
      qi.glint?.destroy();
      this.questItems.splice(i, 1);
      if (!quest) continue;
      SoundSystem.playPickup();
      this.juice.spawnParticleBurst(px, py - 10, 0xfde68a, 12, 60, 500);
      const before = this.sideQuests[quest.id] ?? 0;
      const label = quest.fetch?.found ?? 'Gefunden!';
      this.juice.showFloatingText(px, py - 44, quest.goal > 1 ? `${label} (${before + 1}/${quest.goal})` : label, '#fde68a');
      this.advanceSideQuest(quest.id);
    }

    // the bard plays: little notes rise from his lute while he's on screen
    if (time >= this.nextNoteAt) {
      this.nextNoteAt = time + 1700;
      const bard = this.npcs.find(n => n.npcId === 'liras' && n.active);
      if (bard && this.cameras.main.worldView.contains(bard.x, bard.y)) {
        const note = this.add.text(bard.x + 12, bard.y - 28, Math.random() < 0.5 ? '♪' : '♫', {
          fontFamily: 'serif', fontSize: '13px', color: '#fde68a', resolution: 2,
        }).setOrigin(0.5).setDepth(4300).setAlpha(0.95);
        this.tweens.add({
          targets: note, y: note.y - 30, x: note.x + 8 - Math.random() * 16, alpha: 0,
          duration: 1700, ease: 'Sine.easeOut', onComplete: () => note.destroy(),
        });
      }
    }
  }

  /** Quest dialog for the NPC being talked to right now (set by onNpcTalked). */
  private consumeQuestDialog(): { lines: string[]; important: boolean; voice?: string[] } | null {
    const pending = this.pendingQuestDialog;
    this.pendingQuestDialog = null;
    return pending;
  }

  private progressSideQuests(kind: SideQuestKind): void {
    let changed = false;
    for (const quest of SIDE_QUESTS) {
      if (quest.kind !== kind) continue;
      const progress = this.sideQuests[quest.id];
      if (progress === undefined || progress < 0 || progress >= quest.goal) continue;
      this.sideQuests[quest.id] = progress + 1;
      changed = true;
      if (progress + 1 >= quest.goal) this.completeSideQuest(quest.id);
    }
    if (changed) {
      this.emitSideQuests();
      this.saveCurrentState();
    }
  }

  /** Goal reached: the quest waits to be handed in (✓ over the NPC). */
  private completeSideQuest(questId: string): void {
    const quest = SIDE_QUESTS.find(q => q.id === questId);
    if (!quest) return;
    this.sideQuests[questId] = -1;
    SoundSystem.playQuestDone();
    this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, `${quest.title} erfüllt! ✓ Abgeben: ${MainScene.npcName(quest.giver)}`);
    this.refreshQuestMarkers();
  }

  /** Display name of an NPC id (from any zone). */
  private static npcName(id: string): string {
    for (const cfg of Object.values(ZONE_CONFIGS)) {
      const n = cfg.npcs.find(d => d.id === id);
      if (n) return n.name;
    }
    return id;
  }

  /** Talking to the giver with the goal reached: reward. */
  private turnInSideQuest(questId: string): void {
    const quest = SIDE_QUESTS.find(q => q.id === questId);
    if (!quest) return;
    this.sideQuests[questId] = -2;
    this.checkAchievements();
    SoundSystem.playQuestDone();
    this.gainXp(quest.rewardXp);
    this.addGold(quest.rewardGold);
    switch (quest.rewardItem) {
      case 'potion':        this.grantItem('potion'); break;
      case 'shield_charge': this.player.addShield(); break;
      case 'sword_upgrade': this.grantItem('sword_upgrade'); break;
      case 'heal_full':     this.player.setHp(this.player.getMaxHp()); SoundSystem.playHeal(); break;
      case 'hp_up':
        this.applySkillEffects(); // derives the extra heart from the finished quest
        this.player.heal(2);
        this.juice.showFloatingText(this.player.x, this.player.y - 24, '+1 Herz ❤', '#fca5a5');
        break;
    }
    SoundSystem.playLevelUp();
    this.juice.spawnParticleBurst(this.player.x, this.player.y, 0x4ade80, 14, 70, 500);
    this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE, `${quest.title} abgegeben! ${quest.rewardLabel}`);
    // the next tasks open up: say who has one (their "!" appears, too)
    const unlocked = sideQuestsUnlockedBy(questId, this.sideQuests);
    if (unlocked.length) {
      // "Dorfwächter Bram" → Bram, "Elara die Kräuterkundige" → Elara
      const short = (n: string) => n.includes(',') ? n.split(',')[0]
        : / (der|die) /.test(n) ? n.split(' ')[0] : n.split(' ').pop()!;
      const names = unlocked.map(q => short(MainScene.npcName(q.giver))).join(' & ');
      const many = unlocked.length > 1;
      // after the reward notice has had its moment
      this.time.delayedCall(3000, () => this.game.events.emit(GAME_EVENTS.QUEST_COMPLETE,
        `${many ? 'Neue Aufträge' : 'Neuer Auftrag'}: ${names} ${many ? 'haben' : 'hat'} etwas für dich (!)`));
    }
  }

  /** Which marker an NPC shows: ✓ hand in / deliver > ! new task > … running. */
  private questMarkerFor(npcId: string): QuestMarker | undefined {
    // Mira: ✓ once a main-quest step is done and she has news (act 2/3/done)
    if (npcId === 'mira') {
      const stage = getStoryStage(this.questKills, this.questShieldFound, this.questBossKilled);
      if (STORY_NPC_LINES.mira?.[stage] && !this.seenStoryBeats.has(`npc:mira:${stage}`)) return 'turnin';
    }
    let marker: QuestMarker | undefined;
    for (const q of SIDE_QUESTS) {
      const p = this.sideQuests[q.id];
      if (q.giver === npcId && p === -1) return 'turnin';
      if (q.kind === 'talk_npc' && q.targetNpc === npcId && p !== undefined && p >= 0 && p < q.goal) return 'turnin';
      if (q.giver === npcId && p === undefined) { if (isSideQuestUnlocked(q, this.sideQuests)) marker = 'offer'; }
      else if (q.giver === npcId && p !== undefined && p >= 0 && marker !== 'offer') marker = 'active';
    }
    return marker;
  }

  private refreshQuestMarkers(): void {
    for (const npc of this.npcs) if (npc.active) npc.setQuestMarker(this.questMarkerFor(npc.npcId));
  }

  private emitSideQuests(): void {
    const list: SideQuestState[] = SIDE_QUESTS
      .filter(q => this.sideQuests[q.id] !== undefined)
      .map(q => {
        const p = this.sideQuests[q.id];
        const deliver = q.kind === 'talk_npc' && p >= 0 && p < q.goal;
        return {
          id: q.id,
          title: q.title,
          progress: p < 0 ? q.goal : p,
          goal: q.goal,
          done: p === -2,
          ready: p === -1,
          returnTo: p === -1 ? MainScene.npcName(q.giver)
            : deliver && q.targetNpc ? MainScene.npcName(q.targetNpc) : undefined,
        };
      });
    this.game.events.emit(GAME_EVENTS.SIDE_QUESTS_UPDATE, list);
    this.refreshQuestMarkers();
  }

  // ─── Camera & depth ───────────────────────────────────────────────────────

  private setupCamera(): void {
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    // No pixel rounding: the art is painted/antialiased, and rounding the
    // scroll made the whole world step in 1px jolts while walking.
    this.cameras.main.startFollow(this.player, false, CAMERA_LERP, CAMERA_LERP);
    this.cameras.main.setZoom(this.computeZoom());
    this.scale.on(Phaser.Scale.Events.RESIZE, () => {
      this.cameras.main.setZoom(this.computeZoom());
    });
    this.atmosphere.applyCameraFX();
  }

  /**
   * Desktop gets the cozy 1.5x close-up; small/flat screens (phones,
   * especially landscape) zoom out so enough of the world stays visible.
   */
  private computeZoom(): number {
    // Closer than before: the painted characters need screen size to read
    // (phone landscape ≈ 1.1x, desktop up to 1.7x).
    const minDim = Math.min(this.scale.width, this.scale.height);
    return Phaser.Math.Clamp(minDim / 350, 1.0, 1.7);
  }

  private setupDepth(): void {
    this.groundLayer.setDepth(0);
    this.player.setDepth(this.player.y + 1);
  }

  // ─── Game loop ────────────────────────────────────────────────────────────

  update(time: number, delta: number): void {
    this.decorRuntime.update(time, this.player
      ? { x: this.player.x, y: this.player.y + 20, depth: this.player.depth }
      : undefined);
    // World paused by a modal: only the player's input bookkeeping runs
    // (consumes latched touch presses, ticks the interact cooldown).
    if (this.worldPaused) {
      this.player.update(delta);
      return;
    }

    if (this.hazardCooldown > 0) this.hazardCooldown = Math.max(0, this.hazardCooldown - delta);
    this.stats.playMs += delta;

    if (this.combo > 0 && this.comboResetTimer > 0) {
      this.comboResetTimer -= delta;
      if (this.comboResetTimer <= 0) this.resetCombo();
    }

    // Melee aim assist: tell the player where the nearest target is BEFORE
    // input is processed, so an attack press this frame snaps towards it.
    this.player.setMeleeSnapAngle(this.nearestTargetAngle(MELEE_SNAP_RANGE));

    this.player.update(delta);
    this.player.setDepth(this.player.y + 1);
    if (this.dungeon.active) {
      this.dungeon.updateFlow(this.player.x, this.player.y + 12);
      this.dungeon.update({
        x: this.player.x, y: this.player.y, facing: this.player.getFacing(),
        dodging: this.player.isInAir(), time,
      }, delta);
    }
    this.combat.update(time, delta);
    this.updateGroundLoot(time);

    const view = this.cameras.main.worldView;
    for (const enemy of this.enemies) {
      if (!enemy.active) continue;
      // Far from Kael: no AI, no rendering (packs triple the enemy count —
      // phones must not pay for fights nobody sees).
      if (Math.abs(enemy.x - this.player.x) > 900 || Math.abs(enemy.y - this.player.y) > 700) {
        if (enemy.visible) { enemy.setVisible(false); (enemy.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0); }
        continue;
      }
      enemy.setVisible(enemy.x > view.x - 80 && enemy.x < view.right + 80 && enemy.y > view.y - 100 && enemy.y < view.bottom + 80);
      enemy.update(this.player, delta * this.slowMoScale);
      if (enemy.wantsShoot(this.player)) {
        const angle = enemy.getShootAngle(this.player.x, this.player.y);
        // arrows hit as hard as the zone's rank and file
        this.getProjectile(enemy.x, enemy.y, angle, true).hurt = enemy.getContactDamage();
        enemy.markShot();
        SoundSystem.playProjectile();
      }
    }

    for (const item of this.items) if (item.active) item.update(delta);
    for (const npc of this.npcs) if (npc.active) npc.update(delta);

    if (this.boss?.active) {
      this.boss.update(this.player, delta * this.slowMoScale);
      if (this.boss.wantsShoot()) {
        for (const angle of this.boss.getShootAngles(this.player.x, this.player.y))
          this.getProjectile(this.boss.x, this.boss.y, angle, true).hurt = BOSS_TUNING.boltDmg;
        this.boss.markShot();
        SoundSystem.playProjectile();
      }
    }

    for (const proj of this.projectiles) if (proj.active) proj.update(delta * this.slowMoScale);

    if (this.player.wantsShoot()) {
      const facingAngle = DIRECTION_ANGLES[this.player.getLastDirection()] ?? 0;
      const { angle, target } = this.aimAssistTarget(facingAngle);
      // Bolts leave from the hand, not the feet.
      const sx = this.player.x;
      const sy = this.player.y - 6;
      if (this.doubleShot) {
        // Exactly two projectiles in a tight fan (matches the skill text).
        this.getProjectile(sx, sy, angle - 8, false, this.piercingShots).setTarget(target);
        this.getProjectile(sx, sy, angle + 8, false, this.piercingShots).setTarget(target);
      } else {
        this.getProjectile(sx, sy, angle, false, this.piercingShots).setTarget(target);
      }
      this.player.faceTowards(angle);
      this.player.markShot();
      SoundSystem.playProjectile();
    }

    this.updateZoneLife(time, delta);

    if (this.vampireActive && this.vampireCooldown > 0) {
      this.vampireCooldown = Math.max(0, this.vampireCooldown - delta);
    }

    if (!this.isTransitioning && !this.player.isDialogActive()) {
      this.interactionMgr.update();
      this.updateBarks(time);
      this.updateWaystone();
    }

    if (Phaser.Input.Keyboard.JustDown(this.useItemKey) && !this.player.isDialogActive()) {
      this.interactionMgr.handleUsePotion();
    }



    // Screen-edge objective hint (updates twice a second).
    this.objectiveTimer += delta;
    if (this.objectiveTimer >= 500) {
      this.objectiveTimer = 0;
      this.game.events.emit(GAME_EVENTS.OBJECTIVE_UPDATE, this.computeObjective());
    }

    // Arthos traces: walking close triggers Kael's inner voice (one-time).
    for (let i = this.activeTraces.length - 1; i >= 0; i--) {
      const { trace, glint } = this.activeTraces[i];
      const tx = trace.tx * TILE_SIZE + TILE_SIZE / 2;
      const ty = trace.ty * TILE_SIZE + TILE_SIZE / 2;
      if (Phaser.Math.Distance.Between(tx, ty, this.player.x, this.player.y) <= trace.radiusTiles * TILE_SIZE) {
        this.activeTraces.splice(i, 1);
        glint?.destroy();
        this.showStoryBeat({ id: trace.id, npcName: trace.npcName, lines: trace.lines });
      }
    }

    // Secret walls sparkle when the player is close — a findable secret.
    this.sparkleTimer += delta;
    if (this.sparkleTimer >= 900) {
      this.sparkleTimer = 0;
      for (const wallObj of this.secretWallGroup.getChildren()) {
        const wall = wallObj as Phaser.Physics.Arcade.Image;
        if (!wall.active) continue;
        if (Phaser.Math.Distance.Between(wall.x, wall.y, this.player.x, this.player.y) < 96) {
          this.juice.spawnParticleBurst(wall.x, wall.y - 6, 0xfde68a, 4, 24, 500);
        }
      }
    }

    // The always-on minimap draws straight into a canvas (no React
    // re-render), so 4 Hz is cheap; the enlarged map refreshes faster.
    this.minimapThrottle += delta;
    if (this.minimapThrottle >= (this.mapOpen ? 150 : 250)) {
      this.minimapThrottle = 0;
      this.emitMinimapUpdate();
    }

    // Debounced save flush (synchronous localStorage writes off the hot path)
    this.saveFlushTimer += delta;
    if (this.saveFlushTimer >= 2500) {
      this.saveFlushTimer = 0;
      this.flushSave();
    }

    // One-time FPS probe: after 3s warm-up, average 3s of frames; in 'auto'
    // quality a weak device downgrades (never upgrades) the tier.
    if (!this.fpsProbeDone) {
      this.fpsProbeTimer += delta;
      if (this.fpsProbeTimer >= 6000) {
        this.fpsProbeDone = true;
        Quality.reportAverageFps(this.game.loop.actualFps);
      }
    }
  }
}
