import * as Phaser from 'phaser';
import { CraftStation, QuestMarker } from './constants';
export { NPC_SPRITE_KEYS } from './constants';

const NPC_SCALE = 0.24;


export interface NPCDefinition {
  id: string;
  name: string;
  lines: string[];
  x: number;
  y: number;
  portrait?: string;
  portraitColumns?: number;
  spriteKey?: string; // one of NPC_SPRITE_KEYS — each named NPC has its own painted sprite
  tint?: number;
  isShop?: boolean;
  /** If set, interacting opens the crafting screen for this station. */
  station?: CraftStation;
  /** Only here until this side quest is finished (e.g. a lost apprentice). */
  untilQuestDone?: string;
  /** Only here once this side quest is finished (he made it home). */
  afterQuestDone?: string;
}

export class NPC extends Phaser.GameObjects.Container {
  public readonly npcId: string;
  public readonly npcName: string;
  public readonly lines: string[];
  public readonly portrait?: string;
  public readonly portraitColumns?: number;
  public readonly isShop: boolean;
  public readonly station?: CraftStation;

  private sprite: Phaser.GameObjects.Sprite;
  private shadow: Phaser.GameObjects.Image;
  private nameTag: Phaser.GameObjects.Text;
  private promptGfx: Phaser.GameObjects.Graphics;
  private promptVisible = false;

  constructor(scene: Phaser.Scene, def: NPCDefinition) {
    super(scene, def.x, def.y);

    this.npcId = def.id;
    this.npcName = def.name;
    this.lines = def.lines;
    this.portrait = def.portrait;
    this.portraitColumns = def.portraitColumns;
    this.isShop = def.isShop ?? false;
    this.station = def.station;

    this.shadow = scene.add.image(0, 18, 'shadow-actor').setAlpha(0.9).setScale(0.95, 0.44);

    const spriteKey = def.spriteKey && scene.textures.exists(def.spriteKey) ? def.spriteKey : null;

    if (spriteKey) {
      this.sprite = scene.add.sprite(0, 0, spriteKey, 0).setScale(NPC_SCALE);
      // Painted art faces right; a gentle breathing sway keeps NPCs alive.
      this.sprite.setOrigin(0.5, 0.875); // feet line of the 256px frame
      this.sprite.y = 18;
      scene.tweens.add({
        targets: this.sprite,
        scaleY: NPC_SCALE * 1.025,
        scaleX: NPC_SCALE * 0.99,
        duration: 1400 + Math.random() * 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
        delay: Math.random() * 800,
      });
    } else {
      NPC.ensureTextures(scene);
      this.sprite = scene.add.sprite(0, 0, 'npc').setScale(1);
    }

    if (def.tint !== undefined) {
      this.sprite.setTint(def.tint);
    }

    this.promptGfx = scene.add.graphics();

    this.nameTag = scene.add.text(0, -42, def.name, {
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      fontSize: '10px',
      color: '#fef3c7',
      backgroundColor: 'rgba(28, 25, 23, 0.85)',
      padding: { left: 4, right: 4, top: 1, bottom: 1 },
      resolution: 2,
    });
    this.nameTag.setOrigin(0.5, 0.5);

    this.add([this.shadow, this.sprite, this.nameTag, this.promptGfx]);

    scene.add.existing(this);
    scene.physics.add.existing(this);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(20, 16);
    body.setOffset(-10, 2);
    body.setImmovable(true);
    body.setAllowGravity(false);

    // NPCs don't move: set depth once instead of every frame (each per-frame
    // depth write marks the whole display list for a re-sort).
    this.setDepth(this.y + 1);
  }

  static ensureTextures(scene: Phaser.Scene): void {
    if (scene.textures.exists('npc')) return;
    const gfx = scene.add.graphics();
    const s = 24;
    gfx.fillStyle(0x1e3a8a, 1);
    gfx.fillRect(3, 6, s - 6, s - 8);
    gfx.fillStyle(0x3b82f6, 1);
    gfx.fillRect(4, 7, s - 8, 4);
    gfx.fillStyle(0xfcd5b5, 1);
    gfx.fillRect(6, 2, s - 12, 6);
    gfx.fillStyle(0x0c1e4a, 1);
    gfx.fillRect(5, 1, s - 10, 3);
    gfx.fillStyle(0x111111, 1);
    gfx.fillRect(8, 5, 2, 1);
    gfx.fillRect(s - 10, 5, 2, 1);
    gfx.fillStyle(0x7c2d12, 1);
    gfx.fillRect(4, 14, s - 8, 2);
    gfx.fillStyle(0xfbbf24, 1);
    gfx.fillRect(11, 14, 3, 2);
    gfx.generateTexture('npc', s, s);
    gfx.destroy();
  }

  update(_delta: number): void {
    // static NPC — nothing per-frame; depth set once in the constructor
  }

  /** Quest marker shown over the head (null = none). */
  public questMarker: QuestMarker | undefined;
  private markerImg: Phaser.GameObjects.Image | null = null;

  /** ! new task · ✓ hand in / deliver · … in progress. Always visible, so
   *  quest givers can be spotted from afar (the name tag only shows nearby). */
  setQuestMarker(marker: QuestMarker | undefined): void {
    if (marker === this.questMarker) return;
    this.questMarker = marker;
    const scene = this.scene;
    if (!marker) {
      if (this.markerImg) { scene.tweens.killTweensOf(this.markerImg); this.markerImg.destroy(); this.markerImg = null; }
      return;
    }
    NPC.ensureMarkerTextures(scene);
    // a world object of its own on top of everything (like the speech
    // bubbles): trees in front of the NPC must not hide it
    if (!this.markerImg) this.markerImg = scene.add.image(this.x, this.y - 58, `qmark-${marker}`).setOrigin(0.5, 1).setDepth(4300);
    const img = this.markerImg;
    scene.tweens.killTweensOf(img);
    img.setTexture(`qmark-${marker}`).setScale(0.5).setPosition(this.x, this.y - 58).setAlpha(marker === 'active' ? 0.8 : 1);
    if (marker !== 'active') {
      scene.tweens.add({ targets: img, y: this.y - 63, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }

  /** Badge textures (2x, drawn once): a pin with a glyph. */
  static ensureMarkerTextures(scene: Phaser.Scene): void {
    if (scene.textures.exists('qmark-offer')) return;
    const make = (key: string, fill: string, ring: string, glyph: string, glyphColor: string, glow: string) => {
      const W = 56, H = 64, cx = 28, cy = 26, r = 19;
      const canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      const g = canvas.getContext('2d')!;
      // soft glow
      const grad = g.createRadialGradient(cx, cy, r * 0.6, cx, cy, r + 9);
      grad.addColorStop(0, glow); grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.beginPath(); g.arc(cx, cy, r + 9, 0, Math.PI * 2); g.fill();
      // pin: circle + point
      g.fillStyle = ring;
      g.beginPath(); g.arc(cx, cy, r + 2.5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(cx - 9, cy + r - 2); g.lineTo(cx + 9, cy + r - 2); g.lineTo(cx, H - 4); g.closePath(); g.fill();
      g.fillStyle = fill;
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = glyphColor;
      g.font = 'bold 28px ui-sans-serif, system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(glyph, cx, cy + 1.5);
      scene.textures.addCanvas(key, canvas);
    };
    make('qmark-offer', '#f59e0b', '#fef3c7', '!', '#3b1d04', 'rgba(251,191,36,0.55)');
    make('qmark-turnin', '#16a34a', '#dcfce7', '✓', '#ffffff', 'rgba(74,222,128,0.6)');
    make('qmark-active', '#57534e', '#d6d3d1', '…', '#f5f5f4', 'rgba(0,0,0,0)');
  }

  private nameShown = true;

  /** Name tags only near Kael — a screen full of labels hides the world. */
  setNameVisible(show: boolean): void {
    if (show === this.nameShown) return;
    this.nameShown = show;
    this.scene.tweens.killTweensOf(this.nameTag);
    this.scene.tweens.add({ targets: this.nameTag, alpha: show ? 1 : 0, duration: 220 });
  }

  private bubble: Phaser.GameObjects.Text | null = null;

  /** Ambient speech bubble above the NPC (fades out after `ms`). Drawn on top
   *  of the world so trees/buildings in front never hide it. */
  say(text: string, ms = 3200): void {
    const scene = this.scene;
    if (!this.bubble) {
      this.bubble = scene.add.text(this.x, this.y - 50, '', {
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        fontSize: '9px',
        color: '#1c1917',
        backgroundColor: 'rgba(254, 249, 231, 0.92)',
        padding: { left: 5, right: 5, top: 2, bottom: 2 },
        wordWrap: { width: 128 },
        align: 'center',
        resolution: 2,
      }).setOrigin(0.5, 1).setDepth(4400);
    }
    const b = this.bubble;
    // above the quest marker, if there is one, so it never covers the "!"/"✓"
    const top = this.markerImg ? 92 : 50;
    scene.tweens.killTweensOf(b);
    b.setText(text).setAlpha(0).setVisible(true).setY(this.y - top + 4);
    scene.tweens.add({ targets: b, alpha: 1, y: this.y - top, duration: 220, ease: 'Sine.easeOut' });
    scene.tweens.add({ targets: b, alpha: 0, delay: ms, duration: 400, onComplete: () => b.setVisible(false) });
  }

  destroy(fromScene?: boolean): void {
    if (this.markerImg) {
      this.scene?.tweens.killTweensOf(this.markerImg);
      this.markerImg.destroy();
      this.markerImg = null;
    }
    if (this.bubble) {
      this.scene?.tweens.killTweensOf(this.bubble);
      this.bubble.destroy();
      this.bubble = null;
    }
    super.destroy(fromScene);
  }

  showInteractPrompt(show: boolean): void {
    if (show === this.promptVisible) return;
    this.promptVisible = show;
    this.promptGfx.clear();
    if (!show) return;

    this.promptGfx.fillStyle(0x1f2937, 0.9);
    this.promptGfx.fillRoundedRect(-13, -52, 26, 14, 3);
    this.promptGfx.lineStyle(1, 0xfef08a, 1);
    this.promptGfx.strokeRoundedRect(-13, -52, 26, 14, 3);

    this.promptGfx.fillStyle(0xfef08a, 1);
    this.promptGfx.fillCircle(-5, -45, 1.2);
    this.promptGfx.fillCircle(0, -45, 1.2);
    this.promptGfx.fillCircle(5, -45, 1.2);
    this.promptGfx.fillTriangle(-2, -38, 2, -38, 0, -34);
  }
}
