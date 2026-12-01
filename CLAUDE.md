# CLAUDE.md

Guidance for AI assistants working in this repository.

## Project Overview

"Verdant Chronicles" — a 2D top-down action-adventure game (Alundra/Zelda-like) built with React 18 + TypeScript and the Phaser 4 game engine, bundled by Vite. The player is a knight fighting through 5 zones (village → forest → dungeon → dungeon interior → boss room) with combat, XP/skills, quests, crafting, shops, and a 3-slot save system. UI text is German.

## Commands

- `npm run dev` — Vite dev server (http://localhost:5173)
- `npm run build` — type-check (`tsc -b`) then `vite build` to `dist/`
- `npm test` / `npx vitest run` — Vitest suite (`src/game/__tests__/`)
- `npm run typecheck` — `tsc --noEmit -p tsconfig.app.json`
- `npm run lint` — ESLint (has pre-existing errors; CI does **not** run lint)

**Android APK:** Capacitor wraps the Vite build (`capacitor.config.ts`, committed `android/` platform). `.github/workflows/android-apk.yml` builds a debug APK on every push to main (signed with the committed `android/keystores/debug.keystore` so updates install in place) and attaches it to the rolling GitHub release `latest-apk` — fixed download URL for phones. Local flow: `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug`.

CI (`.github/workflows/ci.yml`) runs typecheck → test → build. Keep all three green.

## Architecture

Two sides with a narrow event-bus bridge:

**React side (`src/components/`):** `GameCanvas.tsx` owns the `Phaser.Game` in a ref and is the single Phaser↔React bridge: it subscribes to every `GAME_EVENTS` key on `game.events` and mirrors payloads into React state; UI actions emit events back (e.g. `SHOP_BUY`, `CRAFT`, `DIALOG_CLOSE`). Screens: `MainMenuScreen` (save slots), `HUD` (hearts, XP, minimap, quest log, materials), `DialogBox` (typewriter + portraits), `ShopScreen`, `CraftingScreen`, `SkillChoiceScreen`, `PauseMenu`, `GameOverScreen`, `VictoryScreen`, `TouchControls`. In dev builds `window.__game` exposes the Phaser instance for debugging/E2E.

**Phaser side (`src/game/`):**
- `LoadingScene.ts` — loads all PNGs from `public/assets/` (256px-frame spritesheets for knight/NPCs/enemies, images for buildings/decor) and defines animations
- `MainScene.ts` — the one gameplay scene: zone loading, combat wiring, XP/levels/skills, main quest + side quests, materials/crafting handlers, save/load orchestration
- `ZoneConfigs.ts` — data for all 5 zones (enemy/NPC/hazard/secret/transition layouts)
- `WorldBuilder.ts` — procedural placement: trees (size/flip/tint variation), village + stamped dirt paths, decorations with soft shadows, campfires, hazards
- `WorldDressing.ts` — `dressZone()` per zone after trees/rocks: soft ground patches, walk-through ground-cover clusters (grass, flowers, ferns, mushrooms, bones; tall plants sway), blocking landmark props (well, fences, cart, lanterns, ruins/statue, braziers, crystals — sizes/footprints in `DRESSING` in constants), a tree/wall border framing each zone with the exits left open, forest road, ambient life (butterflies, fireflies). Seeded RNG; never blocks the corridor, protected tiles or the spawn plaza, and adds its blocked tiles to `protectedTiles` so resource nodes don't spawn inside props
- `Player.ts`, `Enemy.ts`, `Boss.ts`, `Projectile.ts`, `NPC.ts`, `Item.ts`, `ResourceNode.ts` — actors (Containers with Arcade bodies)
- `AtmosphereSystem.ts` — HD-2.5D look: camera filters (tilt-shift + vignette via Phaser 4 `camera.filters.external`), per-zone color-grade overlay, screen-space ambient particles, light halos. Camera filters are high-tier only; ambient particles run sparse (×2.4 interval) on the low tier (phones) and are **skipped only on software WebGL** (SwiftShader detection) to avoid slideshow FPS
- `TextureFactory.ts` — runtime-generated textures (organic grass tileset at 2x, soft radial shadows, path stamps, ground-detail overlay, ore nodes, particles)
- `InteractionManager.ts` — proximity prompts + interactions for NPCs, chests, resource nodes
- `SaveSystem.ts` (3 localStorage slots), `SoundSystem.ts` (procedural audio), `SettingsSystem.ts`, `JuiceHelper.ts` (particles/damage numbers/freeze frames), `HapticSystem.ts`, `VirtualInput.ts`
- `StoryScript.ts` — the complete narrative ("Das Lied von Aelindra"): intro, one-time zone-entry beats, stage-dependent NPC dialog overrides, boss intro/phase-3/farewell lines, epilogue, **and `SIDE_QUESTS`** (each quest carries its mini-story as offer/active/done/target dialogs). Story stage (`act1/act2/act3/done`) derives from main-quest flags via `getStoryStage`
- `constants.ts` — single source for tunables, `GAME_EVENTS` names, shop items, skills/synergies, **`MATERIALS`/`RECIPES`/`RESOURCE_NODE_COUNTS`** (crafting), zone metadata, loot tables

**The bridge contract:** game code emits on `this.game.events` with names from `GAME_EVENTS`; React never reaches into Phaser internals and vice versa. Add new events to `GAME_EVENTS` in `constants.ts` and register/unregister them in `GameCanvas.tsx`.

## Key systems

- **Rendering is HD, not pixel art**: assets are painted illustrations; `GameConfig.ts` sets `pixelArt: false, antialias: true`. Do not re-enable nearest-neighbor filtering. Sprite scales (e.g. `KNIGHT_SCALE` 0.26, `ENEMY_SPRITE_SCALE` 0.145) are tuned to keep detail — avoid extreme downscaling.
- **Art pipeline (AI-generated, painterly HD-2D)**: all characters, buildings, decor, ground textures and title art were generated (ElevenLabs/Seedream) and imported with `scripts/import-generated-art.mjs <dir-of-pngs>` (`scripts/remove-white-bg.mjs` first for any PNG without alpha). NPC/enemy/boss sheets are 4×4×256px but **every frame holds the same single pose** (feet at y=224) — their motion is procedural (`Enemy.updateWalkAnim`, NPC breathing tween, boss hover); never add multi-frame anims expecting different frames there. **The hero is the exception**: walking uses real painted walk cycles — `knight-walk.webp` (rows side (3/4)/front/back/profile, `HERO_WALK_FRAMES` 12 frames + an idle column, 312×256 frames (wide for the profile's cape + sword; 13×312 = 4056 px stays under the 4096 texture limit), feet at y=224) built by `scripts/build-walk-sheet.mjs` from four AI "walk in place" videos (Kling; loop detection, drift removal, one feet anchor per cycle). `Player.heroView()` picks back for n/ne/nw, front for s, the true profile for e/w and the 3/4 cycle for se/sw (profile and 3/4 are mirrored for leftward travel; front/back are never mirrored — a 3/4 view used for pure sideways travel reads as sliding, which is why the profile row exists); playback speed is per view (`HERO_WALK_FPS`); turning mid-walk keeps the stride phase, anim speed follows actual velocity, and the bob is in the frames (no procedural lift). `knight.webp` (2×2 of 512×256, `scripts/build-hero-sheet.mjs`) still provides the slash pose (frame 3) and the fallback `knight-idle`/`knight-walk` anims. Movement eases in/out (`ACCEL_TAU_MS`/`DECEL_TAU_MS` in Player). The sprite is anchored at its feet (`FEET_Y`) on a dense `shadow-actor` contact shadow. The camera follows tightly (`CAMERA_LERP` 0.17) without pixel rounding. Each named NPC has its own sheet (`NPC_SPRITE_KEYS` in constants) and a head-and-shoulders portrait cropped from it (`assets/portraits/<name>.webp`). Ground is a seamless painted `TileSprite` per zone (`groundPaint`, per-zone scale/tint in `loadZone`); the old tilemap is only a hidden fallback.
- **Combat feel**: Z/Space/Shift = dodge roll (i-frames, `DODGE_*` constants; the `dash` skill upgrades it). Enemies get knockback+stun on hit (`ENEMY_KNOCKBACK_*`), the player gets pushback away from the damage source. Bow shots lock the nearest target (facing cone first, else any direction within 400px, `aimAssistTarget`) and the magic bolt homes in on it; player bolts fly over rocks/trees, enemy shots don't. Melee swings snap to the nearest enemy within 90px. Dialogs/shop/crafting pause `physics.world` (`worldPaused` flag; `MainScene.update` early-returns but still runs `player.update` to consume latched touch input).
- **Progression**: XP only levels (skill choice); **gold** buys (shop prices in `SHOP_ITEMS.goldCost`, drops in `GOLD_BY_ENEMY_TYPE` ±25%). Enemies scale by **zone** (`ENEMY_SCALE_BY_ZONE`), never by player level; NG+ multiplies on top. Skills re-apply idempotently from `chosenSkills` via `applySkillEffects()` (load + level-up). The old 3-slot inventory is gone — items are stats (`potions`, `attackBonus`, …) applied in `MainScene.grantItem`.
- **Save (v2)**: `SaveData` carries maxHp/attackBonus/projectileDamage/shieldCharges/potions/posX/posY/bossDefeated/gold/collectedShards; `parseSlot` migrates legacy inventory saves. Death never overwrites the checkpoint (`flushSave` skips hp<=0); Game Over offers "Weiter vom letzten Speicherpunkt" (sessionStorage flag `vc-continue-slot` → MainMenu auto-continue). NG+ keeps level/skills/stats.
- **World reliability**: layouts use a seeded RNG per zone+NG+ (`RandomDataGenerator([zone:ngPlus])`); the horizontal centre band (`isInCorridor`) never gets blocking objects, so west↔east stays walkable. Signposts at exits, screen-edge objective chevron (`OBJECTIVE_UPDATE`), zone banner (`ZONE_BANNER`), minimap shows exits+NPCs above the fog.
- **Content**: generic enemies respawn on zone re-entry (only dragons persist in `killedEnemies`); the boss renders from the `enemy-dark-dragon` sheet with phase tints. 6 "Liedfragmente" (`shards` in ZoneConfigs, `SHARD_MEMORIES` dialogs, all 6 → `ALL_SHARDS_BEAT` + bonus epilogue). `ARTHOS_TRACES` are one-time proximity story beats with glint markers.
- **Crafting**: gather wood/stone/herb/ore from `ResourceNode`s (Z/Space nearby; 2-3 harvests per node, 15s respawn), essence drops from kills. Elara (alchemy) and Torvin (forge) are crafter NPCs (`NPCDefinition.station`); `MainScene.handleCraft` consumes materials and applies `Recipe.output`.
- **Quests**: linear main quest (kill 5 → find shield → beat boss) tracked in `MainScene` fields. Side quests (`SIDE_QUESTS` in `StoryScript.ts`) are a per-NPC dialog state machine in `MainScene`: progress values are `undefined` (not offered) → `0..goal-1` (active) → `-1` (rewarded, thanks pending) → `-2` (thanked). First talk shows `offerLines`, completion is automatic, next talk shows `doneLines` once. Kinds: gather (herb/wood/ore/essence via `addMaterial`), kill (`kill_dragon`/`kill_any` via `onEnemyDeath`), `talk_npc` (delivering a message; the target speaks `targetLines`). One quest per giver NPC. Crafter/shop NPCs show pending quest dialogs before opening their screens.
- **Story**: all narrative text lives in `StoryScript.ts` — never hardcode dialog elsewhere. The hero is named Kael; the twist is that the Void Tyrant is Arthos, Mira's brother and the village's first hero. One-time beats are persisted in `SaveData.seenStoryBeats`; NPC dialogs upgrade per stage via `STORY_NPC_LINES` (fallback: `ZoneConfigs` lines). After the boss dies, `pendingVictory` delays the victory screen until Arthos' farewell dialog is closed. Keep new content consistent with this arc (foreshadowing: Lina's song, the humming tyrant, the cradled shield).
- **Depth sorting**: ground objects set `depth` to their y coordinate (re-applied each update for movers).
- **Static blockers**: invisible `_blocker` images in `obstacles` must be sized with `setDisplaySize()` **before** `refreshBody()` — `refreshBody()` sizes a static body from the display size, so `body.setSize()` followed by `refreshBody()` collapses it to the 2×2 texture (this silently disabled building collisions until it was fixed).
- **Dialog close**: closing a dialog sets a 300ms `interactCooldown` on the player so the same Z/Space keypress can't instantly reopen the next dialog.

## Conventions

- TypeScript strict; PascalCase classes/components, camelCase functions, SCREAMING_CASE constants centralized in `src/game/constants.ts`
- Path alias `@` → `src/`; Tailwind with dark stone theme; `cn()` from `src/lib/utils.ts`
- **Phaser version is 4** (`phaser@^4.0.0`). APIs differ from Phaser 3: e.g. post-effects are `camera.filters.internal/external` (FilterList), not `postFX`
- New save fields: extend `SaveData` + `defaults` + `parseSlot` in `SaveSystem.ts` (defaulting parser keeps old saves compatible), and update `VictoryScreen.tsx`'s NG+ reset object
- Tests live in `src/game/__tests__/` and mostly validate data/config invariants — add matching tests when adding recipes, quests, zones, or skills

## Gotchas

- `@supabase/supabase-js` is installed but unused (only `src/lib/scores.ts` scaffolding); no `.env` needed
- HP uses half-heart granularity (`MAX_HP = 6` = 3 hearts; `hp_up` raises `Player.maxHp` up to `MAX_HP_CAP = 12`)
- Headless/VM environments run WebGL via SwiftShader: expect very low FPS; `AtmosphereSystem.isSoftwareRenderer()` disables the expensive effects there. For Playwright E2E, drive UI via the dialog buttons (label cycles Überspringen → Weiter → Schließen) and use `window.__game.events.emit(...)` for deterministic testing
- Deployment is fully static (Bolt.new / Netlify, `netlify.toml`); `package.json` still carries the starter name
