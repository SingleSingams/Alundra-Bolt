import { PatrolAxis, EnemyType } from './Enemy';
import { NPCDefinition } from './NPC';
import { ZoneId, InventoryItem, WORLD_WIDTH, WORLD_HEIGHT } from './constants';
import type { MazeSpec, DungeonPuzzles } from './Dungeon';
import type { ZonePathSpec } from './ZonePaths';

export type EdgeDirection = 'east' | 'west';
export type HazardType = 'thorns' | 'lava';

export interface ZoneConfig {
  numTrees: number;
  obstacleDensity: number;
  enemySpawns: Array<{ tx: number; ty: number; axis: PatrolAxis; type?: EnemyType }>;
  heartSpawns: Array<{ tx: number; ty: number }>;
  hazardSpawns?: Array<{ tx: number; ty: number; kind: HazardType }>;
  npcs: NPCDefinition[];
  transitions: Partial<Record<EdgeDirection, ZoneId>>;
  bossSpawn?: { tx: number; ty: number };
  /** `key` keeps the saved "opened" id when a wall moves (`<zone>:<key>`, default `tx,ty`) */
  secretWall?: { tx: number; ty: number; reward: InventoryItem; key?: string };
  /** Collectible song shards (Liedfragmente) in this zone. */
  shards?: Array<{ id: string; tx: number; ty: number }>;
  /** Hand-placed places (camps, shrines, glades): no random trees/rocks
   *  within `r` tiles, so their props and quest spots stay reachable. */
  clearings?: Array<{ tx: number; ty: number; r: number }>;
  /** Labyrinth layout (dungeons): replaces trees/rocks with maze walls. */
  maze?: MazeSpec;
  /** outdoor zone shaped by fixed paths through dense forest (ZonePaths) */
  paths?: ZonePathSpec;
  puzzles?: DungeonPuzzles;
}

const cx = WORLD_WIDTH / 2;
const cy = WORLD_HEIGHT / 2;

export const ZONE_CONFIGS: Record<ZoneId, ZoneConfig> = {
  // Schritt 3: a side area west of the village — the lake where Mira and
  // Arthos grew up (see dressLakeside for the lake, houses and mill)
  lakeside: {
    numTrees: 34,
    obstacleDensity: 0.01,
    enemySpawns: [
      { tx: 24, ty: 7, axis: 'x', type: 'crab' },
      { tx: 8, ty: 19, axis: 'x', type: 'crab' },
      { tx: 16, ty: 27, axis: 'y', type: 'crab' },
      { tx: 31, ty: 14, axis: 'y', type: 'crab' },
      { tx: 35, ty: 28, axis: 'x', type: 'crab' },
      { tx: 22, ty: 35, axis: 'x', type: 'crab' },
      { tx: 6, ty: 26, axis: 'y', type: 'crab' },
    ],
    heartSpawns: [{ tx: 28, ty: 26 }],
    npcs: [
      {
        id: 'gerold',
        name: 'Fischer Gerold',
        spriteKey: 'npc-gerold',
        portrait: 'assets/portraits/gerold.webp',
        x: 772,
        y: 528,
        lines: [
          'Hmpf. Ein Ritter am Silberufer. Das letzte Mal, dass hier einer war, hatte ich noch Haare.',
          'Der See war mal so klar, dass man die Steine am Grund zählen konnte. Jetzt kriechen Krebse aus dem Schlick. Mit violetten Augen.',
          'Fisch? Hab keinen. Die Biester fressen mir alles vom Haken.',
        ],
      },
      {
        id: 'wenna',
        name: 'Müllerin Wenna',
        spriteKey: 'npc-wenna',
        portrait: 'assets/portraits/wenna.webp',
        x: 1004,
        y: 1090,
        lines: [
          'Willkommen am Silberufer! Mehl hab ich grad keins, aber gute Laune für zwei.',
          'Meine Mühle mahlt für drei Dörfer. Wenn sie sich dreht. Im Moment dreht sich nur mein Magen.',
        ],
      },
      {
        id: 'nele',
        name: 'Nele',
        spriteKey: 'npc-nele',
        portrait: 'assets/portraits/nele.webp',
        x: 548,
        y: 612,
        lines: [
          'Bist du ein echter Ritter? Mit echtem Schwert? Darf ich mal… nein? Na gut.',
          'Opa Gerold sagt, ich soll nicht so weit raus. Opa Gerold sagt viel.',
        ],
      },
      {
        id: 'brida',
        name: 'Die alte Brida',
        spriteKey: 'npc-brida',
        portrait: 'assets/portraits/brida.webp',
        x: 420,
        y: 1124,
        lines: [
          'Schritte, die ich nicht kenne… schwer, aber freundlich. Setz dich, Fremder. Die Bank hält noch.',
          'Ich sehe nichts mehr, mein Junge. Aber ich höre den See. Und manchmal höre ich ein Lied darin.',
          'In diesem Haus haben einmal zwei Kinder gewohnt. Ich habe ihnen Gute-Nacht-Geschichten erzählt. Das ist lange her. Sehr lange.',
        ],
      },
    ],
    transitions: { east: 'grasslands' },
    clearings: [
      { tx: 13, ty: 12, r: 9 }, // the lake
      { tx: 27, ty: 11, r: 3 }, // fisher's hut
      { tx: 10, ty: 33, r: 4 }, // the old house
      { tx: 34, ty: 32, r: 3 }, // the mill
    ],
    // a shore path from the village (east) round the south of the lake
    paths: {
      road: [[43, 22], [38, 22], [33, 21], [28, 19], [25, 22], [22, 26], [17, 28], [12, 29]],
      roadWidth: 3.4, branchWidth: 2.6,
      open: [{ tx: 21, ty: 18, r: 3 }],
    },
  },
  grasslands: {
    numTrees: 16,       // fewer trees — buildings fill the space
    obstacleDensity: 0, // no random rocks — village roads should be clear
    enemySpawns: [],    // peaceful village, no monsters
    heartSpawns: [],
    npcs: [
      {
        id: 'elara',
        name: 'Elara die Kräuterkundige',
        spriteKey: 'npc-elara',
        portrait: 'assets/portraits/elara.webp',
        x: cx - 155,
        y: cy + 20,
        station: 'alchemy',
        lines: [
          'Willkommen in Aelindra, Reisender! Ich führe die Apotheke hier drüben.',
          'Bring mir Kräuter aus der Wildnis, dann braue ich dir Tränke und Elixiere.',
        ],
      },
      {
        id: 'torvin',
        name: 'Schmied Torvin',
        spriteKey: 'npc-torvin',
        portrait: 'assets/portraits/torvin.webp',
        x: cx - 165,
        y: cy + 185,
        station: 'forge',
        lines: [
          'Erz und Holz, Ritter — bring mir Erz und Holz, und ich mache dein Schwert schärfer als das Schicksal.',
        ],
      },
      {
        id: 'magnus',
        name: 'Alter Magnus',
        spriteKey: 'npc-magnus',
        portrait: 'assets/portraits/magnus.webp',
        x: cx - 100,
        y: cy - 120,
        lines: [
          'Ah, der neue Ritter! Ich hatte auch mal ein Schwert. Dann kam der Rücken.',
          'Ein Rat vom alten Magnus: Ein Held ohne Frühstück ist nur ein trauriger Mann in Metall.',
          'Komm lebend wieder, dann geht das erste Bier aufs Haus. Das zweite nicht. Ich bin alt, nicht großzügig.',
        ],
      },
      {
        id: 'mira',
        name: 'Mira die Dorfälteste',
        spriteKey: 'npc-mira',
        portrait: 'assets/portraits/mira.webp',
        // Keep clear of the spawn point (cx,cy): as an immovable collider she
        // used to block walking east right at game start.
        x: cx + 72,
        y: cy + 24,
        lines: [
          'Kael. Gut, dass du da bist. Die Schatten im Osten werden dreister — gestern haben sie Brams Wäsche von der Leine gestohlen. Er behauptet, es war der Wind. Der Wind trägt keine Unterhosen, Kael.',
          'Besiege fünf von ihnen im Wald, damit die Leute wieder schlafen können. Danach reden wir weiter.',
          'Und sei vorsichtig. Ich habe schon einmal jemanden in diesen Osten geschickt. (Sie schaut weg.) Geh jetzt.',
        ],
      },
      {
        id: 'guard',
        name: 'Dorfwächter Bram',
        spriteKey: 'npc-bram',
        portrait: 'assets/portraits/bram.webp',
        x: cx + 200,
        y: cy - 180,
        lines: [
          'Halt! Wer da?! ... Oh. Kael. Entschuldige. Ich habe heute Nacht 37 Schatten gezählt. Einer davon war meiner, aber die anderen 36 waren ECHT.',
          'Mira sagt, ich soll weniger Kaffee trinken. Ich sage, die Schatten sollen weniger huschen. Wort gegen Wort.',
          'Wenn du in den Wald gehst: Drachen mögen keine spitzen Gegenstände. Sagt mein Großvater. Er hatte nur noch ein Bein, aber SEHR feste Meinungen.',
        ],
      },
      {
        id: 'merchant',
        name: 'Händler Aldric',
        spriteKey: 'npc-aldric',
        portrait: 'assets/portraits/aldric.webp',
        x: cx + 160,
        y: cy + 30,
        isShop: true,
        lines: [
          'Eure Entschlossenheit hat mein Lager aufgetaut. Was braucht Ihr?',
        ],
      },
      // ── Schritt 1: das Dorf lebt ──
      {
        id: 'hilde',
        name: 'Bäckerin Hilde',
        spriteKey: 'npc-hilde',
        portrait: 'assets/portraits/hilde.webp',
        x: cx - 300,
        y: cy - 98,
        lines: [
          'Willkommen in der Bäckerei! Heute gibt es Zimtschnecken. Für Helden die doppelte Portion.',
        ],
      },
      {
        id: 'jorin',
        name: 'Bauer Jorin',
        spriteKey: 'npc-jorin',
        portrait: 'assets/portraits/jorin.webp',
        x: cx - 348,
        y: cy + 236,
        lines: [
          'Ein Bauer ohne Hühner ist wie ein Ritter ohne Schwert. Nur mit mehr Federn.',
        ],
      },
      {
        id: 'tim',
        name: 'Tim',
        spriteKey: 'npc-tim',
        portrait: 'assets/portraits/tim.webp',
        x: cx + 60,
        y: cy + 92,
        lines: [
          'Ich werde auch mal Ritter! Ich übe jeden Tag gegen den Zaun. Der Zaun hat noch nicht gewonnen.',
          'Mira sagt, ein Ritter muss mutig sein. Ich bin mutig! Außer bei Spinnen.',
        ],
      },
      {
        id: 'ella',
        name: 'Ella',
        spriteKey: 'npc-ella',
        portrait: 'assets/portraits/ella.webp',
        x: cx - 96,
        y: cy + 104,
        lines: [
          'Minka ist die beste Katze der Welt. Sie fängt Mäuse. Manchmal. Wenn sie Lust hat.',
        ],
      },
      {
        id: 'liras',
        name: 'Barde Liras',
        spriteKey: 'npc-liras',
        portrait: 'assets/portraits/liras.webp',
        x: cx + 128,
        y: cy - 108,
        lines: [
          'Ein Lied für die Heimat, eins für die Reise und eins für die, die nicht heimkamen. Die drei kennt jeder Barde.',
        ],
      },
      {
        id: 'ole',
        name: 'Fischer Ole',
        spriteKey: 'npc-ole',
        portrait: 'assets/portraits/ole.webp',
        x: cx + 362,
        y: cy + 118,
        lines: [
          'Vierzig Jahre hab ich gefischt. Jetzt fische ich nach Ruhe. Die beißt schlechter.',
        ],
      },
      {
        id: 'agnes',
        name: 'Schwester Agnes',
        spriteKey: 'npc-agnes',
        portrait: 'assets/portraits/agnes.webp',
        x: cx + 430,
        y: cy - 104,
        lines: [
          'Komm her, Kind. (Sie legt dir die Hand auf die Stirn.) Das Licht sei mit dir — und deine Wunden seien geheilt.',
        ],
      },
      {
        id: 'brann',
        name: 'Holzfäller Brann',
        spriteKey: 'npc-brann',
        portrait: 'assets/portraits/brann.webp',
        x: cx - 520,
        y: cy + 112,
        lines: [
          'Holz hacken ist wie Schattenjagd: Man muss wissen, wo man hinschlägt.',
          'Wenn du Holz brauchst — im Wald liegt genug. Nur die Schatten stören beim Sammeln.',
        ],
      },
      {
        // back home after "Wo steckt Jasper?"
        id: 'jasper',
        name: 'Jasper, Holzfällerlehrling',
        spriteKey: 'npc-jasper',
        portrait: 'assets/portraits/jasper.webp',
        x: cx - 470,
        y: cy + 150,
        afterQuestDone: 'brann_jasper',
        lines: [
          'Meister Brann hat mir Suppe gemacht! Er sagt, das erzählt er keinem. Also erzähl ich es allen.',
          'Ich übe jetzt jeden Tag Holzhacken. Und Heimfinden. Vor allem Heimfinden.',
        ],
      },
    ],
    transitions: { west: 'lakeside', east: 'forest' },
    secretWall: { tx: 6, ty: 28, reward: 'sword_upgrade' },
    shards: [{ id: 'shard_1', tx: 34, ty: 35 }],
  },
  forest: {
    numTrees: 105,
    obstacleDensity: 0.03,
    enemySpawns: [
      { tx: 32, ty: 16, axis: 'y' },
      { tx: 16, ty: 32, axis: 'x' },
      { tx: 22, ty: 14, axis: 'x', type: 'ranger' },
      { tx: 13, ty: 23, axis: 'y', type: 'ranger' },
      { tx: 37, ty: 15, axis: 'y', type: 'ranger' },
      { tx: 19, ty: 18, axis: 'x', type: 'speedrunner' },
      { tx: 26, ty: 34, axis: 'x' },
      { tx: 18, ty: 26, axis: 'y' },
      { tx: 29, ty: 12, axis: 'x' },
      // Rowan's shadow wolves: fast, hunt in the deep forest
      { tx: 6, ty: 18, axis: 'y', type: 'wolf' },
      { tx: 10, ty: 31, axis: 'x', type: 'wolf' },
      { tx: 31, ty: 27, axis: 'y', type: 'wolf' },
      { tx: 38, ty: 26, axis: 'x', type: 'wolf' },
      { tx: 15, ty: 38, axis: 'x', type: 'wolf' },
    ],
    heartSpawns: [
      { tx: 22, ty: 22 },
      { tx: 31, ty: 12 },
    ],
    npcs: [
      {
        id: 'theron',
        name: 'Theron der Wanderer',
        spriteKey: 'npc-theron',
        portrait: 'assets/portraits/theron.webp',
        x: cx - 120,
        y: cy + 80,
        lines: [
          'Ich wandere seit vierzig Jahren durch diesen Wald. Er war nie freundlich. Aber seit einer Weile ist er... höflich. Wie ein Raubtier, das wartet.',
          'Kennst du die Geschichte vom Ersten Ritter? Arthos zog vor hundert Jahren durch genau diesen Wald. Selbe Richtung wie du.',
          'Er kam nie zurück. Aber die Leere blieb hundert Jahre hinter ihren Toren. Erklär mir DAS mal, Ritter.',
        ],
      },
      {
        id: 'lina',
        name: 'Lina, verirrtes Kind',
        spriteKey: 'npc-lina',
        portrait: 'assets/portraits/lina.webp',
        x: cx + 140,
        y: cy - 100,
        lines: [
          'Psst! Nicht so laut. Die Bäume erzählen sich hier Geheimnisse, weißt du.',
          '(Sie summt eine Melodie.) Das Lied? Das hat mir die alte Frau im Dorf beigebracht. Es macht die Schatten weicher. Die mögen das, glaube ich.',
          'Du hast ein nettes Gesicht. Versprich, dass du zurückkommst. Die mit den netten Gesichtern kommen nicht immer zurück.',
        ],
      },
      {
        id: 'finn',
        name: 'Waldläufer Finn',
        spriteKey: 'npc-finn',
        portrait: 'assets/portraits/finn.webp',
        x: cx - 60,
        y: cy + 180,
        lines: [
          'Ich kannte hier jeden Baum beim Namen. Der da drüben ist Gerhard.',
          'Gerhard sieht schlecht aus in letzter Zeit. Alle sehen schlecht aus. Sogar die Pilze wirken bedrückt, und Pilze sind normalerweise sehr gefasste Wesen.',
          'Pass im Osten auf dich auf. Und wenn du Gerhard etwas antust, finde ich es heraus.',
        ],
      },
      {
        id: 'soldier',
        name: 'Verwundeter Soldat',
        spriteKey: 'npc-soldier',
        portrait: 'assets/portraits/soldier.webp',
        x: cx - 20,
        y: cy + 210,
        lines: [
          'Wir waren zu sechst. Ich bin der, der weggerannt ist.',
          'Die anderen... das Ding hat sie nicht einmal gehasst. Es hat gekämpft wie jemand, der schläft und nicht aufwachen will.',
          'Nenn mich Feigling — ich nenne mich auch so. Aber ich habe gesehen, wie es das Schild eines Toten aufhob und es GEWIEGT hat, Ritter. Wie ein Kind. Geh da nicht rein.',
        ],
      },
      {
        id: 'rowan',
        name: 'Jägerin Rowan',
        spriteKey: 'npc-rowan',
        portrait: 'assets/portraits/rowan.webp',
        x: 372,
        y: 404,
        lines: [
          'Leise. Du trampelst wie ein Ochse in Rüstung. Ah — du BIST ein Ochse in Rüstung.',
          'Das hier ist das Jägerlager. Früher waren wir zu fünft. Jetzt bin ich es, mein Bogen und eine Menge leerer Zelte.',
          'Die Wölfe sind nicht mehr dieselben. Ihre Augen leuchten violett. Wie das Licht hinter den Toren im Osten.',
        ],
      },
      {
        id: 'morla',
        name: 'Kräuterhexe Morla',
        spriteKey: 'npc-morla',
        portrait: 'assets/portraits/morla.webp',
        x: 1004,
        y: 1036,
        lines: [
          'Hihi! Ein Ritter! An meinem Schrein! Weißt du, wem dieser Schrein gehört? Dem Singvogel. Siehst du ihn? Eingemeißelt. Hübsch, nicht?',
          'Die Leute im Dorf nennen mich Hexe. Elara nennt mich „Kollegin". Elara ist ein gutes Kind.',
          'Hier draußen hört man das Lied noch. Ganz leise. Unter den Wurzeln.',
        ],
      },
      {
        id: 'pim',
        name: 'Pim der Händler',
        spriteKey: 'npc-pim',
        portrait: 'assets/portraits/pim.webp',
        x: 268,
        y: 640,
        isShop: true,
        lines: [
          'Pim, fahrender Händler, zu Diensten! Tränke, Schilde, Kleinkram — alles, was ein Held so braucht!',
        ],
      },
      {
        id: 'jasper',
        name: 'Jasper, Holzfällerlehrling',
        spriteKey: 'npc-jasper',
        portrait: 'assets/portraits/jasper.webp',
        x: 1164,
        y: 216,
        untilQuestDone: 'brann_jasper',
        lines: [
          'Ich hab mich nicht verlaufen! Ich... erkunde. Sehr gründlich. Seit gestern.',
          'Meister Brann sagt, ein guter Holzfäller kennt jeden Baum. Die Bäume hier sehen alle gleich aus. Ich glaube, sie tun das mit Absicht.',
        ],
      },
    ],
    transitions: { west: 'grasslands', east: 'dungeon' },
    secretWall: { tx: 38, ty: 16, reward: 'potion' },
    shards: [{ id: 'shard_2', tx: 7, ty: 7 }, { id: 'shard_3', tx: 37, ty: 34 }],
    clearings: [
      { tx: 11, ty: 11, r: 4 }, // hunters' camp (Rowan)
      { tx: 32, ty: 31, r: 3 }, // Morla's shrine
      { tx: 21, ty: 9, r: 3 },  // fairy ring (Lina's wisps)
      { tx: 9, ty: 35, r: 3 },  // the guardian's glade
      { tx: 36, ty: 6, r: 2 },  // where Jasper got lost
      { tx: 8, ty: 20, r: 2 },  // Pim's resting spot by the road
    ],
    // the old forest road winds from the village (west) to the dungeon (east)
    paths: {
      road: [[0, 22], [5, 22], [9, 20], [14, 19], [19, 21], [23, 24], [28, 25], [32, 23], [36, 21], [40, 22], [43, 22]],
      roadWidth: 3.4, branchWidth: 2.6,
    },
  },
  dungeon: {
    numTrees: 4,
    obstacleDensity: 0.06,
    enemySpawns: [
      { tx: 13, ty: 15, axis: 'x' },
      { tx: 31, ty: 15, axis: 'y' },
      { tx: 13, ty: 29, axis: 'y', type: 'shielder' },
      { tx: 31, ty: 29, axis: 'x', type: 'shielder' },
      { tx: 22, ty: 25, axis: 'x' },
      { tx: 22, ty: 12, axis: 'y', type: 'ranger' },
      { tx: 10, ty: 24, axis: 'x' },
      { tx: 9, ty: 12, axis: 'y', type: 'speedrunner' },
      { tx: 35, ty: 12, axis: 'x' },
      { tx: 9, ty: 32, axis: 'x', type: 'shielder' },
      { tx: 35, ty: 32, axis: 'y' },
      { tx: 16, ty: 9, axis: 'x', type: 'ranger' },
      { tx: 28, ty: 35, axis: 'y', type: 'speedrunner' },
      { tx: 15, ty: 35, axis: 'x' },
      { tx: 29, ty: 15, axis: 'y' },
      { tx: 19, ty: 29, axis: 'x', type: 'shielder' },
    ],
    heartSpawns: [{ tx: 22, ty: 34 }],
    hazardSpawns: [
      { tx: 18, ty: 18, kind: 'thorns' }, { tx: 18, ty: 18, kind: 'thorns' },
      { tx: 26, ty: 26, kind: 'thorns' }, { tx: 27, ty: 26, kind: 'thorns' },
      { tx: 18, ty: 26, kind: 'thorns' }, { tx: 26, ty: 18, kind: 'thorns' },
    ],
    npcs: [
      {
        id: 'arwen',
        name: 'Arwen, Gefallene Späher',
        spriteKey: 'npc-arwen',
        portrait: 'assets/portraits/arwen.webp',
        x: cx + 80,
        y: cy - 80,
        lines: [
          'Ich habe den Tyrannen gesehen und lebe. Weißt du, warum? Er hat mich angesehen — und dann durch mich hindurch. Als würde er jemand anderen suchen.',
          'Hinter diesem Tor liegt ein Labyrinth, und tiefer darin wartet er.',
          'Geh nur hinein, wenn du bereit bist, das zu finden, was du findest. Das ist nicht dasselbe wie das, was du suchst.',
        ],
      },
      {
        id: 'selin',
        name: 'Gefangene Selin',
        spriteKey: 'npc-selin',
        portrait: 'assets/portraits/selin.webp',
        x: cx - 150,
        y: cy + 120,
        lines: [
          'Er sperrt uns ein — aber dann vergisst er uns. Manchmal bringt uns die Dunkelheit Wasser. Frag mich nicht, wie das funktioniert.',
          'Nachts hört man ihn durch die Gänge gehen. Er summt, Ritter. Ein Monster, das summt. Ich habe Angst davor — und manchmal muss ich davon weinen, und ich weiß nicht, warum.',
          'Das Schild ist echt. Es liegt im Gewölbe ganz im NORDWESTEN, hinter einem Gitter. Schieb die zwei Steinblöcke im Raum davor auf die Runenplatten — dann hebt es sich.',
          'Drinnen steht eine brüchige Wand, man sieht die Risse. Schlag mit dem Schwert dagegen. Und dann beende das hier — so oder so.',
        ],
      },
    ],
    transitions: { west: 'forest', east: 'dungeon_interior' },
    // the shield lies in the vault (north-west) behind the pressure-plate puzzle
    secretWall: { tx: 5, ty: 2, reward: 'shield_fragment', key: '6,16' },
    shards: [{ id: 'shard_4', tx: 35, ty: 7 }],
    maze: {
      seed: 'verlies-eingang',
      entranceRow: 5, exitRow: 5, loops: 0.14,
      rooms: [
        // entrance hall (Arwen, Selin); north door into the plate room
        { id: 'hall', x: 0, y: 4, w: 2, h: 3, doors: [{ side: 'e', at: 4 }, { side: 'e', at: 6 }, { side: 'n', at: 1 }] },
        { id: 'plates', x: 0, y: 2, w: 3, h: 2, doors: [{ side: 'e', at: 3 }] },
        { id: 'vault', x: 0, y: 0, w: 2, h: 2, doors: [{ side: 's', at: 1, gate: 'g_plates' }] },
        { id: 'treasure', x: 7, y: 0, w: 2, h: 2, doors: [{ side: 's', at: 8, gate: 'g_lever' }] },
      ],
    },
    puzzles: {
      npcTiles: { arwen: [5, 20], selin: [5, 26] },
      // block 1 goes straight north; block 2 east twice, then north
      plates: { room: 'plates', gate: 'g_plates', plates: [[4, 11], [11, 11]], blocks: [[4, 14], [9, 14]], reset: [2, 16] },
      levers: [{ id: 'l_treasure', gate: 'g_lever', tile: [7, 39] }],
      treasureRoom: 'treasure',
    },
  },
  dungeon_interior: {
    numTrees: 0,
    obstacleDensity: 0.07,
    enemySpawns: [
      { tx: 9, ty: 9, axis: 'x', type: 'speedrunner' },
      { tx: 35, ty: 9, axis: 'y', type: 'speedrunner' },
      { tx: 9, ty: 35, axis: 'y' },
      { tx: 35, ty: 35, axis: 'x' },
      { tx: 22, ty: 13, axis: 'x', type: 'shielder' },
      { tx: 13, ty: 24, axis: 'y', type: 'ranger' },
      { tx: 31, ty: 24, axis: 'x', type: 'ranger' },
      { tx: 22, ty: 31, axis: 'y', type: 'speedrunner' },
      { tx: 7, ty: 20, axis: 'y', type: 'dragon' },
      { tx: 37, ty: 20, axis: 'y', type: 'dragon' },
      { tx: 15, ty: 15, axis: 'x' },
      { tx: 29, ty: 29, axis: 'y', type: 'shielder' },
      { tx: 15, ty: 29, axis: 'x', type: 'ranger' },
      { tx: 29, ty: 15, axis: 'y', type: 'speedrunner' },
      { tx: 10, ty: 18, axis: 'y' },
      { tx: 34, ty: 26, axis: 'x' },
      { tx: 18, ty: 10, axis: 'y', type: 'ranger' },
      { tx: 26, ty: 34, axis: 'x', type: 'shielder' },
    ],
    heartSpawns: [{ tx: 22, ty: 22 }],
    hazardSpawns: [
      { tx: 15, ty: 15, kind: 'thorns' }, { tx: 15, ty: 15, kind: 'thorns' },
      { tx: 29, ty: 15, kind: 'thorns' }, { tx: 29, ty: 15, kind: 'thorns' },
      { tx: 15, ty: 29, kind: 'thorns' }, { tx: 15, ty: 29, kind: 'thorns' },
      { tx: 29, ty: 29, kind: 'thorns' }, { tx: 29, ty: 29, kind: 'thorns' },
      { tx: 22, ty: 19, kind: 'thorns' }, { tx: 22, ty: 25, kind: 'thorns' },
    ],
    npcs: [
      {
        id: 'wounded-knight',
        name: 'Verwundeter Ritter',
        spriteKey: 'npc-knight',
        portrait: 'assets/portraits/knight.webp',
        x: cx + 100,
        y: cy - 80,
        lines: [
          'Du bist weit gekommen. Weiter als ich.',
          'Er hätte mich töten können. Stattdessen hat er mein Schild angestarrt — MEIN Schild, ein einfaches Ding aus Eichenholz — und ist einfach gegangen.',
          'Was auch immer dort hinten wartet: Es kämpft nicht gegen dich. Es kämpft gegen etwas in sich. Er teleportiert sich, kurz bevor er zustößt — nutze das. Oder erlöse ihn.',
          'Die Tür hinter uns ist verschlossen. Den Schlüssel hat einer der Wächter verloren, irgendwo tief in den Gängen. Und gib acht auf die Stacheln im Boden — roll einfach hindurch.',
        ],
      },
      {
        id: 'survivor-mage',
        name: 'Magierin Yara',
        spriteKey: 'npc-yara',
        portrait: 'assets/portraits/yara.webp',
        x: cx - 100,
        y: cy + 100,
        lines: [
          'Mein Schutzzauber hält diese Kammer. Er hält, glaube ich, weil das Wesen ihn halten LÄSST. Es will nicht, dass wir sterben. Denk darüber nach.',
          'Die Leere hat kein Herz, sagen die Bücher. Aber ich habe eines schlagen hören, dort hinten. Langsam. Müde. Hundert Jahre müde.',
          'Der Weg zu ihm führt durch die Halle der Kristalle. Das Tor dort öffnet sich nur für ein Lied — die Steintafel kennt es.',
          'Was auch immer du dort erlöst: Sei sanft dabei, wenn du kannst. Und schnell, wenn du musst.',
        ],
      },
    ],
    transitions: { west: 'dungeon', east: 'boss_room' },
    secretWall: { tx: 38, ty: 31, reward: 'projectile_upgrade' },
    shards: [{ id: 'shard_5', tx: 9, ty: 34 }],
    maze: {
      seed: 'verlies-inneres',
      entranceRow: 5, exitRow: 5, loops: 0.12,
      rooms: [
        // entrance hall (knight, Yara); the locked door south leads to the key room
        { id: 'hall', x: 0, y: 4, w: 2, h: 3, doors: [{ side: 'e', at: 4 }, { side: 'e', at: 6 }] },
        { id: 'keyroom', x: 0, y: 7, w: 3, h: 3, doors: [{ side: 'n', at: 1, gate: 'g_key' }] },
        // the song hall guards the way to the tyrant
        { id: 'song', x: 6, y: 3, w: 3, h: 4, doors: [{ side: 'w', at: 4 }, { side: 'w', at: 6 }, { side: 'e', at: 5, gate: 'g_song' }] },
        { id: 'exitway', x: 9, y: 5, w: 1, h: 1, doors: [] },
      ],
    },
    puzzles: {
      npcTiles: { 'wounded-knight': [5, 20], 'survivor-mage': [5, 26] },
      secretTile: 'deadEnd',
      // Aelindra's melody: C E D G E on four crystals
      song: { room: 'song', gate: 'g_song', crystals: [[29, 17], [34, 17], [29, 25], [34, 25]], tablet: [28, 21], melody: [0, 2, 1, 3, 2] },
      keyDoor: { gate: 'g_key' },
      spikes: { count: 3, from: [9, 21], to: [26, 21] },
    },
  },
  boss_room: {
    numTrees: 0,
    obstacleDensity: 0.03,
    enemySpawns: [
      { tx: 10, ty: 10, axis: 'x', type: 'speedrunner' },
      { tx: 34, ty: 10, axis: 'y', type: 'speedrunner' },
      { tx: 10, ty: 34, axis: 'y', type: 'shielder' },
      { tx: 34, ty: 34, axis: 'x', type: 'shielder' },
      { tx: 7, ty: 22, axis: 'y', type: 'dragon-red' },
      { tx: 37, ty: 22, axis: 'x', type: 'dragon-red' },
    ],
    heartSpawns: [],
    hazardSpawns: [
      { tx: 16, ty: 16, kind: 'lava' }, { tx: 17, ty: 16, kind: 'lava' },
      { tx: 27, ty: 16, kind: 'lava' }, { tx: 28, ty: 16, kind: 'lava' },
      { tx: 16, ty: 28, kind: 'lava' }, { tx: 17, ty: 28, kind: 'lava' },
      { tx: 27, ty: 28, kind: 'lava' }, { tx: 28, ty: 28, kind: 'lava' },
    ],
    npcs: [],
    bossSpawn: { tx: 22, ty: 22 },
    transitions: { west: 'dungeon_interior' },
    shards: [{ id: 'shard_6', tx: 22, ty: 32 }],
  },
};
