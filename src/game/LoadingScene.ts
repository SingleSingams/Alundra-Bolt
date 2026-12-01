import * as Phaser from 'phaser';
import { GAME_EVENTS } from './constants';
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

    this.load.spritesheet('knight', 'assets/knight.webp', {
      frameWidth: 256,
      frameHeight: 256,
    });
    this.load.spritesheet('npc-elder', 'assets/npc-elder.webp', {
      frameWidth: 256,
      frameHeight: 256,
    });

    // NPC character sprites (4×4 grid, 256px frames, RGBA)
    const npcSprites = [
      'npc-woman-adventurer',
      'npc-elder-woman',
      'npc-old-explorer',
      'npc-old-pilgrim',
      'npc-young-man',
      'npc-innkeeper-woman',
    ];
    for (const key of npcSprites) {
      this.load.spritesheet(key, `assets/${key}.webp`, {
        frameWidth: 256,
        frameHeight: 256,
      });
    }

    // Enemy sprites (4×4 grid, 256px frames, RGBA)
    const enemySprites = ['enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-dark-dragon', 'enemy-red-dragon'];
    for (const key of enemySprites) {
      this.load.spritesheet(key, `assets/${key}.webp`, {
        frameWidth: 256,
        frameHeight: 256,
      });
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

    // Knight — the WP3 asset pipeline re-anchored every frame bottom-centre,
    // so the real walk frames are usable now (they used to sit off-centre).
    this.anims.create({
      key: 'knight-idle',
      frames: [{ key: 'knight', frame: 0 }],
      frameRate: 4,
      repeat: -1,
    });
    this.anims.create({
      key: 'knight-walk',
      // Frames 1-3 (sword-carry walk); frame 0 is the shield idle pose and
      // would flash the shield once per loop.
      frames: this.anims.generateFrameNumbers('knight', { start: 1, end: 3 }),
      frameRate: 8,
      yoyo: true,
      repeat: -1,
    });
    this.anims.create({
      key: 'knight-attack',
      frames: this.anims.generateFrameNumbers('knight', { start: 4, end: 7 }),
      frameRate: 16,
      repeat: 0,
    });
    this.anims.create({
      key: 'knight-hurt',
      frames: this.anims.generateFrameNumbers('knight', { start: 8, end: 9 }),
      frameRate: 10,
      repeat: 0,
    });
    this.anims.create({
      key: 'knight-death',
      frames: this.anims.generateFrameNumbers('knight', { start: 12, end: 13 }),
      frameRate: 5,
      repeat: 0,
    });

    // fallback elder (original sprite)
    this.anims.create({
      key: 'elder-idle',
      frames: [{ key: 'npc-elder', frame: 0 }],
      frameRate: 1,
      repeat: -1,
    });

    // Enemy sprites — idle frame 0 + a real walk cycle (frames 0-3, re-anchored)
    for (const key of ['enemy-goblin', 'enemy-orc', 'enemy-rat', 'enemy-dark-dragon', 'enemy-red-dragon']) {
      if (this.textures.exists(key)) {
        this.anims.create({ key: `${key}-idle`, frames: [{ key, frame: 0 }], frameRate: 1, repeat: -1 });
        this.anims.create({
          key: `${key}-walk`,
          frames: this.anims.generateFrameNumbers(key, { start: 0, end: 3 }),
          frameRate: 8,
          repeat: -1,
        });
      }
    }

    // All new NPC types — single static idle frame (frame 0 = front-facing)
    const npcKeys = [
      'npc-woman-adventurer',
      'npc-elder-woman',
      'npc-old-explorer',
      'npc-old-pilgrim',
      'npc-young-man',
      'npc-innkeeper-woman',
    ];
    for (const key of npcKeys) {
      if (this.textures.exists(key)) {
        this.anims.create({
          key: `${key}-idle`,
          frames: [{ key, frame: 0 }],
          frameRate: 1,
          repeat: -1,
        });
      }
    }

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
