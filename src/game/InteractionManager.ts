import * as Phaser from 'phaser';
import { Player } from './Player';
import { Item } from './Item';
import { NPC } from './NPC';
import { ResourceNode } from './ResourceNode';
import { JuiceHelper } from './JuiceHelper';
import { SoundSystem } from './SoundSystem';
import {
  GAME_EVENTS,
  InventoryItem,
  MaterialId,
  ZoneId,
  DialogPayload,
  HEART_HEAL_AMOUNT,
  POTION_COOLDOWN_MS, POTION_HEAL_AMOUNT,
  CHEST_INTERACT_RADIUS,
  RESOURCE_INTERACT_RADIUS,
  SHOP_ITEMS,
  MATERIALS,
  GOLD_CHEST_MIN,
  GOLD_CHEST_MAX,
} from './constants';

const NPC_INTERACT_RADIUS = 42;

export interface InteractionCallbacks {
  /** Applies an item's effect (potions, upgrades, shield fragment — all stats now). */
  grantItem(item: InventoryItem): void;
  addMaterial(id: MaterialId, amount: number): void;
  saveCurrentState(): void;
  onNpcTalked(npcId: string): void;
  openCrafting(npc: NPC): void;
  /** Story-stage-dependent dialog override; null = use the NPC's base lines. */
  getNpcLines(npcId: string): string[] | null;
  /** Voice clips for the lines getNpcLines just returned (quest dialogs). */
  getNpcVoice?(): string[] | undefined;
  getPotions(): number;
  addPotions(delta: number): void;
  /** Adds gold (chest bonus etc.); the scene handles HUD + popup. */
  addGold(amount: number): void;
  /** A song shard (Liedfragment) was picked up. */
  collectShard(id: string): void;
  isEnhancedPotions(): boolean;
  getCurrentZone(): ZoneId;
  getGold(): number;
  /** A chest was opened (treasure chests are remembered in the save). */
  onChestOpened?(chest: Item): void;
  /** An awakened waystone within reach (travel works like opening a chest). */
  nearAwakeWaystone?(): boolean;
  useWaystone?(): void;
}

export class InteractionManager {
  activeChest: Item | null = null;
  activeNpc: NPC | null = null;
  activeNode: ResourceNode | null = null;
  private lastInteractKind: string | null = null;

  constructor(
    private game: Phaser.Game,
    private player: Player,
    private items: Item[],
    private npcs: NPC[],
    private resourceNodes: ResourceNode[],
    private juice: JuiceHelper,
    private cb: InteractionCallbacks,
  ) {}

  update(): void {
    // filter stale refs
    for (let i = this.items.length - 1; i >= 0; i--) {
      if (!this.items[i].active) this.items.splice(i, 1);
    }
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (!this.npcs[i].active) this.npcs.splice(i, 1);
    }

    this.collectPickups();
    this.updateProximity();
  }

  private collectPickups(): void {
    for (const item of this.items) {
      if ((item.itemType !== 'heart_pickup' && item.itemType !== 'potion_pickup' && item.itemType !== 'shard') || item.isOpened()) continue;
      const dist = Phaser.Math.Distance.Between(item.x, item.y, this.player.x, this.player.y);
      if (dist >= 22) continue;
      const ix = item.x;
      const iy = item.y;
      const isPotion = item.itemType === 'potion_pickup';
      if (item.itemType === 'shard') {
        const shardId = item.name;
        item.collect(() => {
          this.cb.collectShard(shardId);
          this.juice.spawnParticleBurst(ix, iy, 0x7dd3fc, 12, 55, 500);
          this.juice.spawnParticleBurst(ix, iy, 0xe0f2fe, 8, 35, 400);
        });
        continue;
      }
      item.collect(() => {
        if (isPotion) {
          SoundSystem.playPickup();
          this.cb.grantItem('potion');
          this.juice.spawnParticleBurst(ix, iy, 0x4ade80, 6, 36, 350);
        } else {
          SoundSystem.playHeal();
          this.cb.grantItem('heart');
          this.juice.spawnParticleBurst(ix, iy, 0x4ade80, 8, 42, 400);
          this.juice.showDamageNumber(ix, iy - 8, HEART_HEAL_AMOUNT, true);
        }
      });
    }
  }

  private updateProximity(): void {
    let nearestNpc: NPC | null = null;
    let nearestNpcDist = NPC_INTERACT_RADIUS;
    for (const npc of this.npcs) {
      const d = Phaser.Math.Distance.Between(npc.x, npc.y, this.player.x, this.player.y);
      if (d < nearestNpcDist) { nearestNpcDist = d; nearestNpc = npc; }
    }

    let nearestChest: Item | null = null;
    if (!nearestNpc) {
      let nearestChestDist = CHEST_INTERACT_RADIUS;
      for (const item of this.items) {
        if (item.itemType !== 'chest' || item.isOpened()) continue;
        const d = Phaser.Math.Distance.Between(item.x, item.y, this.player.x, this.player.y);
        if (d < nearestChestDist) { nearestChestDist = d; nearestChest = item; }
      }
    }

    const waystone = !nearestNpc && !nearestChest && !!this.cb.nearAwakeWaystone?.();

    let nearestNode: ResourceNode | null = null;
    if (!nearestNpc && !nearestChest && !waystone) {
      let nearestNodeDist = RESOURCE_INTERACT_RADIUS;
      for (const node of this.resourceNodes) {
        if (!node.active || !node.isAvailable()) continue;
        const d = Phaser.Math.Distance.Between(node.x, node.y, this.player.x, this.player.y);
        if (d < nearestNodeDist) { nearestNodeDist = d; nearestNode = node; }
      }
    }

    if (nearestNpc !== this.activeNpc) {
      this.activeNpc?.showInteractPrompt(false);
      this.activeNpc = nearestNpc;
    }
    if (nearestChest !== this.activeChest) {
      this.activeChest?.showInteractPrompt(false);
      this.activeChest = nearestChest;
    }
    if (nearestNode !== this.activeNode) {
      this.activeNode?.showInteractPrompt(false);
      this.activeNode = nearestNode;
    }

    // Tell the touch UI what the context button should offer right now.
    const interactKind = this.activeNpc ? 'npc' : this.activeChest ? 'chest' : waystone ? 'waystone' : this.activeNode ? 'node' : null;
    if (interactKind !== this.lastInteractKind) {
      this.lastInteractKind = interactKind;
      this.game.events.emit(GAME_EVENTS.INTERACT_AVAILABLE, interactKind);
    }

    if (this.activeNpc) {
      this.activeNpc.showInteractPrompt(true);
      this.player.setNearInteractable(true);
      if (this.player.wantsInteract()) this.openDialog(this.activeNpc);
    } else if (this.activeChest) {
      this.activeChest.showInteractPrompt(true);
      this.player.setNearInteractable(true);
      if (this.player.wantsInteract()) {
        const chestX = this.activeChest.x;
        const chestY = this.activeChest.y;
        const chest = this.activeChest;
        const reward = chest.openChest(this.cb.getCurrentZone());
        if (reward) {
          SoundSystem.playChestOpen();
          this.applyChestReward(reward);
          this.juice.spawnParticleBurst(chestX, chestY, 0x4ade80, 10, 55, 480);
          this.cb.onChestOpened?.(chest);
        }
        this.activeChest = null;
      }
    } else if (waystone) {
      this.player.setNearInteractable(true);
      if (this.player.wantsInteract()) this.cb.useWaystone?.();
    } else if (this.activeNode) {
      this.activeNode.showInteractPrompt(true);
      this.player.setNearInteractable(true);
      if (this.player.wantsInteract()) {
        const node = this.activeNode;
        if (node.gather()) {
          SoundSystem.playHarvest();
          this.cb.addMaterial(node.kind, 1);
          const meta = MATERIALS[node.kind];
          this.juice.showFloatingText(node.x, node.y - 14, `+1 ${meta.label}`, '#a7f3d0');
          this.juice.spawnParticleBurst(node.x, node.y, 0x4ade80, 7, 40, 350);
        }
        this.activeNode = null;
      }
    } else {
      this.player.setNearInteractable(false);
    }
  }

  openDialog(npc: NPC): void {
    this.player.setDialogActive(true);
    this.cb.onNpcTalked(npc.npcId);
    const override = this.cb.getNpcLines(npc.npcId);
    // Crafters and shopkeepers open their screens — unless they have
    // something to say right now (quest offer/thanks, story override).
    if (npc.station && !override) {
      this.cb.openCrafting(npc);
      return;
    }
    if (npc.isShop && !override) {
      this.game.events.emit(GAME_EVENTS.SHOP_OPEN, { npcName: npc.npcName, items: SHOP_ITEMS, gold: this.cb.getGold() });
      return;
    }
    const payload: DialogPayload = {
      npcName: npc.npcName,
      lines: override ?? npc.lines,
      voice: override ? this.cb.getNpcVoice?.() : undefined,
      portrait: npc.portrait,
      portraitColumns: npc.portraitColumns,
    };
    this.game.events.emit(GAME_EVENTS.DIALOG_OPEN, payload);
  }

  closeDialog(): void {
    this.player.setDialogActive(false);
  }

  applyChestReward(reward: InventoryItem): void {
    this.cb.grantItem(reward);
    // Every chest also holds a little gold.
    this.cb.addGold(Phaser.Math.Between(GOLD_CHEST_MIN, GOLD_CHEST_MAX));
  }

  private lastPotionAt = -Infinity;

  handleUsePotion(): void {
    if (this.cb.getPotions() <= 0 || this.player.getHp() >= this.player.getMaxHp()) return;
    // no chugging through a fight: one potion every few seconds
    const now = this.player.scene.time.now;
    if (now - this.lastPotionAt < POTION_COOLDOWN_MS) {
      const left = Math.ceil((POTION_COOLDOWN_MS - (now - this.lastPotionAt)) / 1000);
      this.juice.showFloatingText(this.player.x, this.player.y - 26, `Trank in ${left} s`, '#a7f3d0');
      return;
    }
    this.lastPotionAt = now;
    this.cb.addPotions(-1);
    const healAmount = POTION_HEAL_AMOUNT + (this.cb.isEnhancedPotions() ? 2 : 0);
    this.player.heal(healAmount);
    SoundSystem.playHeal();
    this.juice.spawnParticleBurst(this.player.x, this.player.y, 0x4ade80, 10, 50, 450);
    this.juice.showDamageNumber(this.player.x, this.player.y - 20, healAmount, true);
    this.cb.saveCurrentState();
  }

  reset(): void {
    this.activeChest = null;
    this.activeNpc = null;
    this.activeNode = null;
    if (this.lastInteractKind !== null) {
      this.lastInteractKind = null;
      this.game.events.emit(GAME_EVENTS.INTERACT_AVAILABLE, null);
    }
  }
}
