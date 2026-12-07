import * as Phaser from 'phaser';
import { GAME_EVENTS, ENEMY_WALK_FRAMES, ENEMY_ATTACK_FRAMES, NPC_SPRITE_KEYS, DRESSING_KEYS, ANIMAL_KEYS, HERO_VIEWS, HERO_WALK_FRAMES, HERO_WALK_FPS, HERO_WALK_FRAME_W, HERO_WALK_FRAME_H,
  HERO_ATTACK_VIEWS, HERO_ATTACK_FRAMES, HERO_ATTACK_FRAME_W, HERO_ATTACK_FRAME_H, ATTACK_DURATION } from './constants';
import {
  createGrassTileset,
  createShadowTexture,
  createHeartTexture,
} from './TextureFactory';
import { Projectile } from './Projectile';
import { Item } from './Item';
import { NPC } from './NPC';

export class LoadingScene extends Phaser.Scene {
  constructor() {
    super({ key: 'LoadingScene' });
  }

  preload(): void {
    // Real download progress (0..0.9 of the bar) — on mobile data the asset
    // download IS the wait, and the bar must reflect it.
    this.load.on(Phaser.Loader.Events.PROGRESS, (value: number) => {
      this.progress(value * 0.9);
    });

    // Hero: 4 painted poses in 512x256 frames (0 idle, 1-2 stride, 3 slash).
    this.load.spritesheet('knight', 'assets/knight.webp', {
      frameWidth: 512,
      frameHeight: 256,
    });
    // Hero walk cycles: rows side/front/back, 12 stride frames + idle each.
    this.load.spritesheet('knight-walk', 'assets/knight-walk.webp', {
      frameWidth: HERO_WALK_FRAME_W,
      frameHeight: HERO_WALK_FRAME_H,
    });
    // Directional sword strikes: rows profile/front/back.
    this.load.spritesheet('knight-attacks', 'assets/knight-attacks.webp', {
      frameWidth: HERO_ATTACK_FRAME_W,
      frameHeight: HERO_ATTACK_FRAME_H,
    });
    // Every named NPC has its own painted sprite (4×4 sheet of one pose,
    // 256px frames — motion is procedural, see NPC/Enemy/Player).
    for (const key of NPC_SPRITE_KEYS) {
      this.load.spritesheet(key, `assets/${key}.webp`, {
        frameWidth: 256,
        frameHeight: 256,
      });
    }

    // Enemy + boss sprites (same sheet format)
    const enemySprites = [
      'enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-ranger',
      'enemy-dark-dragon', 'enemy-red-dragon', 'boss-tyrant',
      'enemy-wolf', 'enemy-guardian', 'enemy-crab',
    ];
    for (const key of enemySprites) {
      this.load.spritesheet(key, `assets/${key}.webp`, {
        frameWidth: 256,
        frameHeight: 256,
      });
    }

    // Painted, seamless ground textures (one per zone family)
    for (const key of ['ground-grass', 'ground-forest', 'ground-dungeon', 'ground-boss']) {
      this.load.image(key, `assets/${key}.webp`);
    }

    // Village buildings
    const buildings = [
      'building-farm', 'building-tavern', 'building-apothecary', 'building-market',
      'building-blacksmith', 'building-windmill', 'building-watchtower', 'building-manor',
      'building-bakery', 'building-chapel', 'building-cottage',
      // Silberufer
      'building-fisher-hut', 'building-lake-mill', 'building-farm-ruin',
    ];
    for (const key of buildings) {
      this.load.image(key, `assets/${key}.webp`);
    }

    // World decorations (individual RGBA images)
    const decors = [
      'decor-tree', 'decor-rock', 'decor-log', 'decor-stump',
      'decor-bush', 'decor-bush-yellow', 'decor-bush-berry', 'decor-bush-flower',
      'decor-dungeon-gate', 'decor-dungeon-wall',
      ...DRESSING_KEYS,
      ...ANIMAL_KEYS,
      // Silberufer: the lake decal and Brida's three mementos
      'decor-lake', 'quest-toy-sword', 'quest-ribbon', 'quest-music-box',
      // gear icons (ground loot + equipment screen)
      'item-weapon', 'item-helm', 'item-chest', 'item-gloves', 'item-boots', 'item-amulet',
      // dungeon puzzles (scripts/split-puzzle-sheet.mjs)
      'pz-lever', 'pz-plate', 'pz-crystal', 'pz-block', 'pz-key', 'pz-spikes', 'pz-tablet', 'pz-door',
    ];
    for (const key of decors) {
      this.load.image(key, `assets/${key}.webp`);
    }
  }

  create(): void {
    this.progress(0.9);

    // All character sheets hold ONE painted pose in every frame (generated
    // art); walking/attacking is sold procedurally (bob, lean, lunge,
    // squash) in Player/Enemy/NPC. Every anim is therefore single-frame —
    // no frame swaps, so no off-centre frame can ever double the sprite.
    const single = (key: string, texture: string) => {
      if (this.textures.exists(texture) && !this.anims.exists(key)) {
        this.anims.create({ key, frames: [{ key: texture, frame: 0 }], frameRate: 1, repeat: -1 });
      }
    };
    // The hero has real painted poses (idle, two strides, slash).
    this.anims.create({ key: 'knight-idle', frames: [{ key: 'knight', frame: 0 }], frameRate: 1, repeat: -1 });
    // Only the two stride poses alternate: the idle pose's spread cape made
    // every other frame "pop" when it was part of the cycle.
    this.anims.create({
      key: 'knight-walk',
      frames: [1, 2].map(frame => ({ key: 'knight', frame })),
      frameRate: 6.5,
      repeat: -1,
    });
    this.anims.create({ key: 'knight-attack', frames: [{ key: 'knight', frame: 3 }], frameRate: 1, repeat: 0 });
    // Directional strikes, timed to the attack's active window.
    if (this.textures.exists('knight-attacks')) {
      HERO_ATTACK_VIEWS.forEach((view, row) => {
        this.anims.create({
          key: `knight-attack-${view}`,
          frames: Array.from({ length: HERO_ATTACK_FRAMES }, (_, i) => ({ key: 'knight-attacks', frame: row * HERO_ATTACK_FRAMES + i })),
          frameRate: (HERO_ATTACK_FRAMES * 1000) / ATTACK_DURATION,
          repeat: 0,
        });
      });
    }
    // Real walk cycles per view (side faces right like the pose sheet; the
    // player mirrors it for left). Idle per view = the cycle's legs-together frame.
    if (this.textures.exists('knight-walk')) {
      const cols = HERO_WALK_FRAMES + 1;
      const sheet = this.textures.get('knight-walk');
      HERO_VIEWS.forEach((view, row) => {
        // only rows the sheet actually has (Player falls back per view)
        if (!sheet.has(String(row * cols + HERO_WALK_FRAMES))) return;
        this.anims.create({
          key: `knight-walk-${view}`,
          frames: Array.from({ length: HERO_WALK_FRAMES }, (_, i) => ({ key: 'knight-walk', frame: row * cols + i })),
          frameRate: HERO_WALK_FPS[view],
          repeat: -1,
        });
        this.anims.create({
          key: `knight-idle-${view}`,
          frames: [{ key: 'knight-walk', frame: row * cols + HERO_WALK_FRAMES }],
          frameRate: 1,
          repeat: -1,
        });
      });
    }
    single('knight-hurt', 'knight');
    single('knight-death', 'knight');
    // Enemy sheets: [idle, walk ×8, attack ×6] (scripts/build-enemy-anims.mjs);
    // a sheet that is still a single frame keeps the procedural motion.
    for (const key of ['enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-ranger', 'enemy-dark-dragon', 'enemy-red-dragon', 'boss-tyrant', 'enemy-wolf', 'enemy-guardian', 'enemy-crab']) {
      single(`${key}-idle`, key);
      const frames = this.textures.exists(key) ? this.textures.get(key).frameTotal - 1 : 0;
      if (frames >= 1 + ENEMY_WALK_FRAMES && !this.anims.exists(`${key}-walk`)) {
        this.anims.create({ key: `${key}-walk`, frames: this.anims.generateFrameNumbers(key, { start: 1, end: ENEMY_WALK_FRAMES }), frameRate: 10, repeat: -1 });
      } else single(`${key}-walk`, key);
      if (frames >= 1 + ENEMY_WALK_FRAMES + ENEMY_ATTACK_FRAMES && !this.anims.exists(`${key}-attack`)) {
        this.anims.create({
          key: `${key}-attack`,
          frames: this.anims.generateFrameNumbers(key, { start: 1 + ENEMY_WALK_FRAMES, end: ENEMY_WALK_FRAMES + ENEMY_ATTACK_FRAMES }),
          frameRate: 14, repeat: 0,
        });
      }
    }
    for (const key of NPC_SPRITE_KEYS) single(`${key}-idle`, key);

    createGrassTileset(this);
    this.progress(0.92);

    createShadowTexture(this);
    createHeartTexture(this);
    this.progress(0.95);

    Projectile.ensureTexture(this);
    Item.ensureTextures(this);
    NPC.ensureTextures(this);
    this.progress(0.98);

    this.time.delayedCall(200, () => {
      this.progress(1);
      this.time.delayedCall(200, () => {
        this.game.events.emit(GAME_EVENTS.LOADING_COMPLETE);
        this.scene.start('MainScene');
      });
    });
  }

  private progress(value: number): void {
    this.game.events.emit(GAME_EVENTS.LOADING_PROGRESS, value);
  }
}
