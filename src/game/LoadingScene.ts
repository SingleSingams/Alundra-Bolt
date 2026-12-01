import * as Phaser from 'phaser';
import { GAME_EVENTS, NPC_SPRITE_KEYS } from './constants';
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
    ];
    for (const key of buildings) {
      this.load.image(key, `assets/${key}.webp`);
    }

    // World decorations (individual RGBA images)
    const decors = [
      'decor-tree', 'decor-rock', 'decor-log', 'decor-stump',
      'decor-bush', 'decor-bush-yellow', 'decor-bush-berry', 'decor-bush-flower',
      'decor-dungeon-gate', 'decor-dungeon-wall',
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
    single('knight-hurt', 'knight');
    single('knight-death', 'knight');
    for (const key of ['enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-ranger', 'enemy-dark-dragon', 'enemy-red-dragon', 'boss-tyrant']) {
      single(`${key}-idle`, key);
      single(`${key}-walk`, key);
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
