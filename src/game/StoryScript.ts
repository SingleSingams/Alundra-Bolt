import { ZoneId } from './constants';

/** Voice-over clips `assets/voice/<name>-1..n.mp3` (one per dialog line). */
const clips = (name: string, n: number): string[] =>
  Array.from({ length: n }, (_, i) => `assets/voice/${name}-${i + 1}.mp3`);

/**
 * "Das Lied von Aelindra" — the complete story script.
 *
 * Premise: 100 years ago the knight Arthos, First Shield of Aelindra, sealed
 * the Void — but the seal demanded a warden, and he stayed behind. The Void
 * slowly ate his memories; what remained became the "Void Tyrant". Only Mira,
 * his sister (kept alive by the seal's magic), knows the truth. She sends the
 * young knight Kael east — without telling him everything. Kael finds Arthos'
 * shield in the dungeon, Mira confesses, and in the end victory means
 * releasing the first hero, not slaying a monster.
 *
 * Act structure (derived from main-quest flags):
 *   act1 — questKills < 5           (setup, humor, departure)
 *   act2 — shield not yet found     (the world darkens, foreshadowing)
 *   act3 — shield found, boss alive (the truth, march to the finale)
 *   done — boss defeated            (epilogue)
 */

export type StoryStage = 'act1' | 'act2' | 'act3' | 'done';

export function getStoryStage(questKills: number, shieldFound: boolean, bossKilled: boolean): StoryStage {
  if (bossKilled) return 'done';
  if (shieldFound) return 'act3';
  if (questKills >= 5) return 'act2';
  return 'act1';
}

export const HERO_NAME = 'Kael';

// ─── Intro (new game, spoken by Mira) ────────────────────────────────────────

export const INTRO_LINES: string[] = [
  'Da bist du also. Kael, richtig? Du trägst die Rüstung deines Vaters. Sie passt dir noch nicht ganz — das macht nichts. Ihm passte sie anfangs auch nicht.',
  'Hör zu. Im Osten, hinter dem Wald, liegt das alte Verlies. Vor hundert Jahren hat dort ein Held die Leere versiegelt. Jetzt bröckelt das Siegel, und die Schatten kriechen zurück.',
  'Besiege fünf von ihnen im Wald. Zeig ihnen, dass Aelindra noch Zähne hat. Danach sprich wieder mit mir.',
  'Sammle unterwegs Holz, Stein und Kräuter — Elara braut dir Tränke, Torvin schärft dein Schwert. Und sprich mit den Leuten: Manche brauchen Hilfe, manche haben nur schlechte Witze. Beides hält ein Dorf am Leben.',
  '(Leise) Und Kael... komm zurück. Ich habe es satt, Ritter in den Osten zu schicken und nur den Wind zurückzubekommen.',
];

/** Mira's voice for INTRO_LINES (one clip per line, ElevenLabs TTS). */
export const INTRO_VOICE: string[] = INTRO_LINES.map((_, i) => `assets/voice/mira-intro-${i + 1}.mp3`);

// ─── Illustrated intro (shown once when a new game starts) ───────────────────

export interface IntroPanel {
  image: string;
  title: string;
  text: string;
  /** Narrator voice-over for this panel. */
  voice?: string;
}

export const INTRO_PANELS: IntroPanel[] = [
  {
    image: 'assets/story/intro-1.webp',
    voice: 'assets/voice/intro-1.mp3',
    title: 'Aelindra',
    text: 'Seit Generationen lebt das Dorf Aelindra von seinem Lied — einer alten Melodie, die die Schatten jenseits des Waldes fernhält.',
  },
  {
    image: 'assets/story/intro-2.webp',
    voice: 'assets/voice/intro-2.mp3',
    title: 'Vor hundert Jahren',
    text: 'Als die Leere schon einmal erwachte, stieg ein Held in das Verlies im Osten hinab und versiegelte sie mit dem Lied. Er kehrte nie zurück.',
  },
  {
    image: 'assets/story/intro-3.webp',
    voice: 'assets/voice/intro-3.mp3',
    title: 'Das Siegel bröckelt',
    text: 'Jetzt reißt das Siegel. Schattenwesen kriechen aus dem Verlies in den Wald — und Nacht für Nacht wird das Lied leiser.',
  },
  {
    image: 'assets/story/intro-4.webp',
    voice: 'assets/voice/intro-4.mp3',
    title: 'Kael',
    text: 'Du bist Kael und trägst die Rüstung deines Vaters. Mira, die Dorfälteste, hat dich rufen lassen. Aelindra braucht einen Ritter.',
  },
];

// ─── Main quest steps (HUD card + "Neues Ziel" toast) ────────────────────────

export type MainQuestStep = 'kills' | 'shield' | 'boss';

/** What to do, where, and why — the quest card shows act + label, the toast
 *  and a tap on the card show the hint. */
export const MAIN_QUEST_STEPS: Record<MainQuestStep, { act: string; label: string; hint: string }> = {
  kills: {
    act: 'Akt I · Die Schatten erwachen',
    label: 'Besiege 5 Schattenwesen',
    hint: 'Mira: Die Schatten kriechen aus dem Wald im Osten. Folge dem Weg nach Osten und zeig ihnen, dass Aelindra noch Zähne hat.',
  },
  shield: {
    act: 'Akt II · Das Erbe des Helden',
    label: 'Finde das Schild im Verlies-Eingang',
    hint: 'Der alte Held hat sein Schild im Verlies zurückgelassen — im Westflügel, hinter einer rissigen Wand. Schlag mit dem Schwert dagegen.',
  },
  boss: {
    act: 'Akt III · Das Herz der Leere',
    label: 'Stelle dich dem Tyrannen der Leere',
    hint: 'Tief im Verlies, hinter dem Inneren, wartet der Tyrann in der Bosskammer. Das Schild schützt dich — und vielleicht auch das Lied.',
  },
};

// ─── Ambient barks (speech bubbles when Kael walks past) ─────────────────────

/** Short lines NPCs call out on their own when Kael is nearby — they make the
 *  world feel inhabited and quietly point at what to do next. */
export const NPC_BARKS: Record<string, string[]> = {
  mira: ['Der Wald liegt im Osten, Kael. Folge dem Weg.', 'Das Lied wird leiser… hörst du es auch?', 'Komm heil zurück, hörst du?'],
  elara: ['Bring mir Kräuter aus dem Wald — ich braue dir Tränke!', 'Ein Heiltrank zur rechten Zeit rettet Leben.', 'Riechst du das? Salbei und Mondkraut.'],
  torvin: ['Zeig her, was du trägst – ich schmied’s stärker!', 'Eine stumpfe Klinge ist ein Abschiedsbrief.', 'Gold und Erz, und deine Rüstung wird wie neu.', 'Hörst du den Amboss? Der singt auch.'],
  magnus: ['Früher war der Wald voller Lieder…', 'Den Helden von damals hab ich als Kind gesehen. Glaube ich.', 'Pass auf die Schatten auf, Junge.'],
  guard: ['Augen auf — die Schatten werden mutiger.', 'Hinter dem Wald liegt das Verlies. Kein guter Ort.', 'Ich halte hier die Stellung, Kael.'],
  merchant: ['Tränke! Schilde! Alles für Gold!', 'Gold findest du bei den Schatten — und in Truhen.', 'Komm näher, Ritter, ich hab was für dich!'],
  theron: ['Die Bäume flüstern von einem Ritter, der nie zurückkam.', 'Siehst du die Ruinen? Dort stand einst ein Schrein.'],
  lina: ['La-la-laa… so geht das Lied, oder?', 'Hast du meinen Weg nach Hause gesehen?'],
  finn: ['Abseits der Wege stehen Truhen, wenn man genau hinsieht.', 'Die Schatten meiden das Feuer.'],
  soldier: ['Wir hielten die Linie… bis die Schatten kamen.', 'Das Verlies liegt weiter im Osten.'],
  arwen: ['Bleib in Bewegung, dann treffen sie dich nicht.', 'Nimm dich vor den Drachen in Acht.'],
  selin: ['Das Gewölbe im Nordwesten! Die Blöcke auf die Platten!', 'Schlag mit dem Schwert gegen die Wand mit den Rissen!'],
  'wounded-knight': ['Geh weiter… das Herz der Leere ist nah.', 'Ich hab ihn summen hören… dort unten.', 'Irgendwo in den Gängen liegt ein Schlüssel.'],
  'survivor-mage': ['Die Leere hasst das Lied. Vergiss das nicht.', 'Meine Magie reicht nicht mehr… deine Klinge schon.', 'Die Kristalle singen, wenn man sie anschlägt.'],
  // village (Schritt 1: "Das Dorf lebt")
  hilde: ['Frisches Brot! Noch warm!', 'Ein Held braucht ein Frühstück, Kael!', 'Riechst du das? Zimtschnecken!'],
  jorin: ['Henriette, komm sofort zurück!', 'Die Schatten machen meine Hühner ganz verrückt.', 'Gute Ernte dieses Jahr — wenn man uns lässt.'],
  tim: ['Ich bin der Ritter von Aelindra! Hah!', 'Wenn ich groß bin, krieg ich ein echtes Schwert!', 'Fang mich doch, Kael!'],
  ella: ['Minka? Miiinka, wo bist du?', 'Minka hat nur vor Gurken Angst. Nicht vor Schatten.'],
  liras: ['♪ La-la… nein, die zweite Strophe fehlt.', 'Gib mir eine Geschichte, Ritter, ich mach ein Lied draus!', 'Hörst du das Summen im Wind?'],
  ole: ['Ohne meinen Ring fühl ich mich nackt.', 'Früher hab ich Forellen mit der Hand gefangen!', 'Der Wald war mal freundlich, weißt du.'],
  agnes: ['Komm zu mir, wenn du Heilung brauchst, Kind.', 'Die Kapelle steht allen offen.', 'Das Licht verlässt uns nicht.'],
  brann: ['Holz für den Winter… wenn die Schatten mich lassen.', 'In den Wald? Nicht ohne meine Axt.', 'Pass auf, wo du hintrittst — Splitter!'],
  gerold: ['Hmpf. Krebse.', 'Wer hat meine Pfeife gesehen?', 'Der See ist heute launisch.'],
  wenna: ['Mehl! Bald wieder Mehl!', 'Der Wind ist launisch heute.', 'Na, Ritter? Hunger?'],
  nele: ['Erna! Berta! Wo seid ihr?', 'Ich bin die schnellste Entenfängerin der Welt!'],
  brida: ['Der See singt heute leise…', 'Komm näher, Kind. Ich beiße nicht.'],
  rowan: ['Psst — Spuren. Frisch.', 'Ein Pfeil, ein Wolf. So rechne ich.', 'Bleib vom tiefen Wald weg. Oder komm mit Bogen.'],
  morla: ['Hihi! Pilze, Pilze, Pilze…', 'Riechst du das? Das Lied, unter den Wurzeln.', 'Der Singvogel wacht. Immer noch.'],
  pim: ['Tränke! Schilde! Kuriositäten!', 'Pim hat alles — fast alles!', 'Frisch aus dem Rucksack!'],
  jasper: ['Hallo? Ist da wer? … Bitte sei kein Wolf.', 'Welcher Baum war nochmal links?'],
};

// ─── One-time story beats (first zone entry / key events) ────────────────────

export interface StoryBeat {
  id: string;
  npcName: string;
  portrait?: string;
  lines: string[];
  /** Voice-over clip per line (same index as `lines`). */
  voice?: string[];
  /** Lines (indices) that only fit while Mira's first task is open — dropped
   *  once it is done (e.g. the five shadows were already beaten at the lake). */
  act1Only?: number[];
}

/** A beat's lines + voice for the current story stage (see `act1Only`). */
export function beatForStage(beat: StoryBeat, stage: StoryStage): { lines: string[]; voice?: string[] } {
  if (stage === 'act1' || !beat.act1Only?.length) return { lines: beat.lines, voice: beat.voice };
  const keep = (_: unknown, i: number) => !beat.act1Only!.includes(i);
  return { lines: beat.lines.filter(keep), voice: beat.voice?.filter(keep) };
}

/** Kael's thoughts at the dungeon puzzles (one-time, unvoiced). */
export type DungeonBeatId = 'hint_plates' | 'hint_lever_gate' | 'hint_song' | 'hint_keydoor' | 'song_solved';
export const DUNGEON_BEATS: Record<DungeonBeatId, StoryBeat> = {
  hint_plates: {
    id: 'hint_plates',
    npcName: 'Kael',
    lines: [
      'Zwei Steinblöcke, zwei Platten mit Runen — und hinter dem Gitter im Norden liegt das Gewölbe.',
      'Wenn ich gegen einen Block laufe, schiebe ich ihn ein Feld weiter. Verkeile ich mich, setzt mich die blaue Rune am Eingang zurück.',
    ],
  },
  hint_lever_gate: {
    id: 'hint_lever_gate',
    npcName: 'Kael',
    lines: ['Ein Gitter, fest im Stein. Kein Schloss, keine Kette... irgendwo in diesen Gängen muss ein Hebel sein, den ich mit dem Schwert umschlagen kann.'],
  },
  hint_song: {
    id: 'hint_song',
    npcName: 'Kael',
    lines: [
      'Vier Kristalle, eine Steintafel voller Noten — und ein kleiner Singvogel aus Stein obendrauf.',
      'Wenn ich die Tafel mit dem Schwert anschlage, singt sie mir das Lied vor. Dann die Kristalle in derselben Reihenfolge anschlagen.',
    ],
  },
  hint_keydoor: {
    id: 'hint_keydoor',
    npcName: 'Kael',
    lines: ['Verschlossen. Ein schweres altes Schloss. Der Schlüssel muss irgendwo in diesem Labyrinth liegen — vermutlich in einem der hintersten Winkel.'],
  },
  song_solved: {
    id: 'song_solved',
    npcName: 'Kael',
    lines: [
      'Das ist Linas Lied. Das Lied von Aelindra.',
      'Wer dieses Tor gebaut hat, wollte, dass nur jemand hindurchgeht, der es kennt. Jemand von zu Hause.',
    ],
  },
};

/** Kael's inner voice when entering a zone for the first time. */
export const ZONE_ENTRY_BEATS: Partial<Record<ZoneId, StoryBeat>> = {
  lakeside: {
    id: 'enter_lakeside',
    voice: clips('enter-lakeside', 2),
    npcName: 'Kael',
    lines: [
      'Silberufer. Das Wasser liegt so still, als würde es schlafen.',
      'Mira hat nie von diesem Ort erzählt. Und doch fühlt sich hier etwas an wie ein Zuhause, das jemand verlassen hat.',
    ],
  },
  forest: {
    id: 'enter_forest',
    voice: clips('enter-forest', 3),
    npcName: 'Kael',
    lines: [
      'Der Wald riecht nach Regen und altem Harz... und nach etwas, das hier nicht hingehört.',
      'Die Bäume stehen zu still. Als würden sie lauschen.',
      'Fünf Schatten, hat Mira gesagt. Also gut. Für Aelindra.',
    ],
    act1Only: [2],
  },
  dungeon: {
    id: 'enter_dungeon',
    voice: clips('enter-dungeon', 3),
    npcName: 'Kael',
    lines: [
      'Wer hat diese Steine geschlagen? Diese Bögen, diese Zeichen an den Wänden... das ist das Wappen von Aelindra.',
      'Hierher kam also der Erste Ritter, von dem die Alten erzählen. Und von hier kam er nie zurück.',
      'Warum fühlt sich dieser Ort nicht an wie eine Festung des Feindes... sondern wie etwas, das jemand beschützt hat?',
    ],
  },
  dungeon_interior: {
    id: 'enter_interior',
    voice: clips('enter-interior', 3),
    npcName: 'Kael',
    lines: [
      'Die Dunkelheit hier ist anders. Sie drückt nicht. Sie... trauert.',
      'Irgendwo weit vorn summt etwas. Eine Melodie. Ich kenne sie — Lina hat sie im Wald gesummt.',
      'Was, wenn das hier kein Bau eines Feindes ist — sondern ein Grab, in dem noch jemand wohnt?',
    ],
  },
};

/** Shown right after the shield fragment is found. */
export const SHIELD_REVELATION: StoryBeat = {
  id: 'shield_revelation',
  voice: clips('shield', 4),
  npcName: 'Kael',
  lines: [
    'Ein Schild. Alt, schwer, unzerbrochen — und die Gravur ist noch klar: A·R·T·H·O·S.',
    'Arthos? Der Erste Schild von Aelindra? Der Held aus den Geschichten?',
    'Warum liegt das Schild des größten Helden aller Zeiten... tief in der Festung des Feindes?',
    'Mira. Sie hat gewusst, dass es hier ist. Sie weiß mehr. Sie hat es IMMER gewusst.',
  ],
};

// ─── Stage-dependent NPC dialog overrides ────────────────────────────────────
// Missing stages fall back to the NPC's base lines in ZoneConfigs.

/** Voiced story-stage lines (same index as STORY_NPC_LINES); Mira = "Kassandra". */
export const STORY_NPC_VOICE: Record<string, Partial<Record<StoryStage, string[]>>> = {
  mira: { act2: clips('mira-act2', 3), act3: clips('mira-act3', 6), done: clips('mira-done', 3) },
};

export const STORY_NPC_LINES: Record<string, Partial<Record<StoryStage, string[]>>> = {
  mira: {
    act2: [
      'Fünf Schatten weniger. Die Leute lachen wieder — Magnus hat sogar eine Runde ausgegeben. Das tut er sonst NIE, Kael. Du hast Geschichte geschrieben.',
      'Aber der Ursprung liegt tiefer. Im Verlies, hinter dem Wald. Dort findest du ein Schild — nimm es. Es wird dich schützen wie keinen Ritter zuvor.',
      'Woher ich das weiß? ... Alte Frauen wissen Dinge. Geh jetzt. Und Kael — was immer du dort unten findest: Urteile nicht zu schnell.',
    ],
    act3: [
      'Du hast es gefunden. Zeig es mir. (Ihre Hände zittern, als sie die Gravur berührt.) Arthos. Mein Bruder.',
      'Vor hundert Jahren zog er aus, die Leere zu versiegeln. Und er hat es GESCHAFFT, Kael. Er hat gewonnen. Aber das Siegel verlangte einen Wächter — und mein Bruder blieb, damit wir leben können.',
      'Die Leere hat ihn nicht getötet. Sie hat ihn vergessen lassen. Stück für Stück. Seinen Namen. Das Dorf. Mich. Was übrig blieb, nennt ihr heute den Leere-Tyrannen.',
      'Ich hätte es dir sagen müssen. Aber wie sagt man einem jungen Ritter: „Geh und töte den größten Helden, den dieses Dorf je hatte"?',
      'Das Siegel hält durch ein Lied — mein Lied. Ich sang es ihm, als wir Kinder waren. Es ist das Einzige, was er nie vergessen hat. Lina summt es bis heute, ohne zu wissen, woher es kommt.',
      'Erlöse ihn, Kael. Nicht für uns — für IHN. Und wenn du ihm gegenüberstehst: Zeig ihm das Schild.',
    ],
    done: [
      'Es ist vorbei. Zum ersten Mal seit hundert Jahren ist die Stille im Osten eine gute Stille.',
      'Ich habe das Schild in die große Halle gehängt. Er hätte gesagt, das sei zu viel Aufhebens. Er hätte sich geirrt.',
      'Danke, Kael. Von mir. Und von ihm.',
    ],
  },
  guard: {
    act3: [
      'Mira hat es uns gesagt. Allen. Der Tyrann ist... Arthos. DER Arthos. Ich bewache ein Dorf, das hundert Jahre lang von einem Helden bewacht wurde, den wir für ein Monster hielten.',
      '(Er atmet tief durch.) Keine Witze heute, Kael.',
      'Bring ihn heim. Egal in welcher Form.',
    ],
    done: [
      'Ich habe heute Nacht zum ersten Mal seit Jahren durchgeschlafen. Auf meinem Posten, zugegeben. Aber durchgeschlafen.',
      'Weißt du, was das Verrückteste ist? Hundert Jahre lang hatten wir zwei Wächter. Jetzt ist nur noch einer übrig — und der hält Wache für euch BEIDE.',
      '(Er salutiert. Zum ersten Mal völlig ernst.)',
    ],
  },
  magnus: {
    act3: [
      'Mein Großvater hat Arthos noch gekannt. Er sagte immer: „Der Junge hat zu viel versprochen — und alles gehalten."',
      'Das Bier steht kalt, Kael. Zwei Krüge.',
      'Einer davon war schon immer für ihn reserviert. Hundert Jahre lang. Frag nicht, wie oft ich ihn nachgeschenkt habe.',
    ],
    done: [
      'Ich habe seinen Krug geleert, Kael. Zum ersten Mal. Auf ihn.',
      'Und dann habe ich einen neuen eingeschenkt und an seinen Platz gestellt. Manche Reservierungen laufen nie ab.',
      'Deiner geht aufs Haus. Heute. Nur heute. Gewöhn dich nicht dran.',
    ],
  },
  lina: {
    act3: [
      'Du siehst traurig aus. Hier — ich singe dir das Lied vor. (Sie summt, leise und schief und wunderschön.)',
      'Die alte Frau hat geweint, als sie es mir beigebracht hat. Sie dachte, ich merke es nicht. Ich merke alles.',
      'Sing es ihm vor, wenn du ihn triffst. Dem traurigen Schatten. Vielleicht erinnert er sich dann an den Rest.',
    ],
    done: [
      'Das Lied klingt anders, seit du zurück bist. Heller. Als wäre es nicht mehr müde.',
      'Die alte Frau sagt, ich darf es jetzt laut singen. Vorher immer nur leise. Ich hab nie gefragt, warum.',
      '(Sie singt. Laut und schief und glücklich.)',
    ],
  },
};

// ─── Arthos' traces (proximity beats — Kael's inner voice) ───────────────────
// Small one-time finds in the world that foreshadow who the Tyrant really is.
// Triggered by walking close; remembered in SaveData.seenStoryBeats.

export interface ArthosTrace {
  id: string;
  zone: ZoneId;
  tx: number;
  ty: number;
  /** Trigger radius in tiles. */
  radiusTiles: number;
  npcName: string;
  lines: string[];
}

export const ARTHOS_TRACES: ArthosTrace[] = [
  {
    id: 'trace_crest',
    zone: 'forest',
    tx: 16, ty: 18,
    radiusTiles: 2.5,
    npcName: 'Kael (bei sich)',
    lines: [
      '(In die alte Eiche ist ein Wappen geritzt — das Wappen von Aelindra. Darunter zwei Buchstaben: „A. + M.")',
      'Das Wappen ist hundert Jahre alt, mindestens. Wer schnitzt sein Dorf in einen Baum, kurz bevor er in die Dunkelheit zieht?',
      'Jemand, der sich erinnern wollte, wie Zuhause aussieht.',
    ],
  },
  {
    id: 'trace_campfire',
    zone: 'dungeon',
    tx: 26, ty: 18,
    radiusTiles: 2.5,
    npcName: 'Kael (bei sich)',
    lines: [
      '(Ein uraltes Lagerfeuer, sorgfältig mit Steinen eingefasst. Daneben, ordentlich aufgereiht: ein verrosteter Becher, ein Löffel, ein Wetzstein.)',
      'Wer auch immer hier lagerte, hat sein Lager gepflegt wie eine Erinnerung. Mitten im Verlies. Allein.',
      'Der Becher steht so, als käme sein Besitzer gleich zurück. Seit hundert Jahren.',
    ],
  },
  {
    id: 'trace_sword',
    zone: 'dungeon_interior',
    tx: 19, ty: 26,
    radiusTiles: 2.5,
    npcName: 'Kael (bei sich)',
    lines: [
      '(Ein zerbrochenes Schwert steckt im Boden — mit der Klinge nach unten, wie ein Grabmal. Der Griff ist blank. Jemand fasst ihn noch an.)',
      'Ritter begraben ihre Schwerter, wenn der Kampf vorbei ist. Dieses hier wurde begraben... und trotzdem besucht.',
      'Was, wenn das Monster da unten noch weiß, dass es einmal ein Ritter war?',
    ],
  },
  {
    id: 'mira_checkpoint',
    zone: 'dungeon_interior',
    tx: 6, ty: 22,
    radiusTiles: 3,
    npcName: 'Miras Lied (fern)',
    lines: [
      '(Ganz leise, durch den Stein: eine Melodie. Linas Lied. Miras Lied. Hier unten?)',
      '(Es klingt dünner als im Dorf. Müder. Als würde das Lied selbst vergessen, wie es weitergeht.)',
      'Kael begreift: Das Siegel ist das Lied. Und es verklingt.',
    ],
  },
];

// ─── Song shard memories (Liedfragmente) ─────────────────────────────────────
// Each collected shard returns one of Arthos' memories to the world.

export const SHARD_MEMORIES: Record<string, { npcName: string; lines: string[]; voice?: string[] }> = {
  shard_1: {
    npcName: 'Erinnerung — Arthos',
    voice: clips('memory-shard_1', 2), // narrator Vat
    lines: [
      '(Die Scherbe singt eine einzelne Note. Ein Bild: zwei Kinder auf einem Zaun, Beine baumelnd, Sommerlicht.)',
      '„Wenn ich groß bin, beschütze ich das ganze Dorf." — „Du kannst ja nicht mal auf den Zaun klettern, Arthos."',
    ],
  },
  shard_2: {
    npcName: 'Erinnerung — Arthos',
    voice: clips('memory-shard_2', 2), // narrator Vat
    lines: [
      '(Die Scherbe klingt nach Regen. Ein Junge übt im Wald mit einem Holzschwert, bis die Hände bluten.)',
      '„Nochmal. Helden geben nicht auf, Mira. Das ist die ganze Regel. Mehr ist es nicht."',
    ],
  },
  shard_3: {
    npcName: 'Erinnerung — Arthos',
    voice: clips('memory-shard_3', 2), // narrator Vat
    lines: [
      '(Lachen in der Scherbe. Eine Taverne, jünger und heller: Magnus\' Urgroßvater schenkt aus, ein junger Mann falsch-schreibt seinen Namen in einen Tisch.)',
      '„A-R-T-O-S. — Du hast das H vergessen. — Das H weiß, was es getan hat."',
    ],
  },
  shard_4: {
    npcName: 'Erinnerung — Arthos',
    voice: clips('memory-shard_4', 2), // narrator Vat
    lines: [
      '(Die Note wird dunkler. Ein Abschied am Dorfrand, im Morgengrauen, damit niemand weint.)',
      '„Sag ihnen nicht, dass ich weg bin, bis ich weit genug bin. Und Mira... sing es trotzdem. Jeden Abend. Ich höre es bestimmt."',
    ],
  },
  shard_5: {
    npcName: 'Erinnerung — Arthos',
    voice: clips('memory-shard_5', 2), // narrator Vat
    lines: [
      '(Die Scherbe zittert. Das Siegel, frisch geschlossen. Ein Ritter, allein davor, der begreift, was Wache halten bedeutet.)',
      '„Einer muss bleiben. Schon gut. Schon gut... Wie ging die zweite Strophe? Mira? Wie ging die zweite Strophe?"',
    ],
  },
  shard_6: {
    npcName: 'Erinnerung — Arthos',
    voice: clips('memory-shard_6', 2), // narrator Vat
    lines: [
      '(Die letzte Note. Kein Bild mehr — nur noch ein Gefühl, das Jahrzehnte überlebt hat, als alles andere fort war.)',
      '(Es ist kein Mut. Kein Pflichtgefühl. Es ist: jemandes kleine Schwester, die singt, damit man keine Angst hat.)',
    ],
  },
};

/** Shown once when all 6 shards are collected. */
export const ALL_SHARDS_BEAT: StoryBeat = {
  id: 'all_shards',
  voice: clips('all-shards', 3),
  npcName: 'Das Lied von Aelindra',
  lines: [
    '(Die sechs Scherben klingen zusammen — und zum ersten Mal hört Kael das ganze Lied, von Anfang bis Ende.)',
    '(Es ist kein Zauber. Es ist ein Schlaflied. Jemand hat hundert Jahre Dunkelheit mit einem Schlaflied überstanden.)',
    'Kael fühlt sich seltsam vollständig. (Volle Heilung!)',
  ],
};

/** Extra epilogue paragraph for players who found all 6 shards. */
export const EPILOGUE_SHARD_BONUS =
  'Und weil Kael alle sechs Scherben des Liedes heimbrachte, singt Aelindra es heute vollständig — mit der zweiten Strophe, die hundert Jahre lang nur ein Wächter in der Dunkelheit kannte.';

// ─── Boss room ───────────────────────────────────────────────────────────────

export const BOSS_INTRO: StoryBeat = {
  id: 'boss_intro',
  voice: clips('boss-intro', 4),
  npcName: 'Der Leere-Tyrann',
  portrait: 'assets/portraits/void-tyrant.webp',
  lines: [
    '...ein Ritter. Wieder ein Ritter. Sie schicken immer wieder Ritter, und ich weiß nicht mehr, warum ich sie fortschicke, statt sie zu zerbrechen.',
    'Was trägst du da. WAS TRÄGST DU DA. Dieses Schild — ich kenne dieses Schild.',
    'Nein. Nein. Es gehört IHM. Und er ist fort. Er ist seit hundert Jahren fort. ICH bin, was blieb.',
    'Komm, kleiner Ritter. Die Leere hat Platz für uns beide.',
  ],
};

/** Emitted by Boss.ts at phase 3. */
export const BOSS_PHASE3_LINE = 'Das Lied... es hört nicht auf... HÖR AUF ZU SINGEN...';
export const BOSS_PHASE3_VOICE = 'assets/voice/boss-phase3.mp3';

/** Shown after the boss falls, before the victory screen. */
export const ARTHOS_FAREWELL: StoryBeat = {
  id: 'arthos_farewell',
  voice: clips('arthos-farewell', 5),
  npcName: 'Arthos',
  portrait: 'assets/portraits/void-tyrant.webp',
  lines: [
    '(Die Schatten fallen ab wie Asche. Darunter: eine alte Rüstung. Auf der Brust, kaum noch lesbar — das Wappen von Aelindra.)',
    '...das Lied. Ich erinnere mich an das Lied. Mira sang es, wenn ich Angst hatte. Ich hatte... so lange Angst.',
    'Du trägst mein Schild, kleiner Ritter. Trag es besser als ich: Trag es nach Hause.',
    'Sag meiner Schwester, der Wächter darf jetzt schlafen. Und... danke, Ritter.',
    'Es tut nicht mehr weh.',
  ],
};

// ─── Epilogue (victory screen) ───────────────────────────────────────────────

export const EPILOGUE_TITLE = 'Das Lied verklingt';

/** Narrated epilogue: one clip per paragraph (played in sequence on the victory screen). */
export const EPILOGUE_VOICE: string[] = clips('epilogue', 4);

export const EPILOGUE: string[] = [
  'Die Leere zerfiel zu Asche, und zum ersten Mal seit hundert Jahren war die Dunkelheit im Osten nur noch: Nacht.',
  'Kael trug das Schild zurück nach Aelindra. Mira nahm es mit zitternden Händen entgegen — und lächelte, während sie weinte. An diesem Abend sang das ganze Dorf ein altes Lied, und niemand fragte, woher es kam.',
  'Das Schild des Arthos hängt heute in der großen Halle. Darunter steht, in einfacher Schrift:',
  '„Helden besiegen die Dunkelheit nicht. Sie tragen sie — damit andere es nicht müssen."',
];

export const EPILOGUE_NG_PLUS_HINT = 'Doch tief unter den Trümmern des Verlieses regt sich etwas Neues...';

// ─── Game over flavor ────────────────────────────────────────────────────────

export const GAME_OVER_FLAVOR = 'Auch Arthos fiel, bevor er stand. Steh wieder auf, Ritter.';

// ─── Side quests ─────────────────────────────────────────────────────────────
// Each side quest is a small self-contained story. Dialog states:
//   offer  — spoken by the giver when the quest activates (first talk)
//   active — reminder while in progress (optional; crafters open their
//            crafting screen instead)
//   done   — spoken once by the giver after completion (the payoff)
//   target — for talk_npc quests: what the TARGET says at the delivery moment

export type SideQuestKind =
  | 'gather_herb'
  | 'gather_wood'
  | 'gather_ore'
  | 'gather_essence'
  | 'kill_dragon'
  | 'kill_any'
  | 'talk_npc'
  /** find things lying in the world (see `fetch`) — walk over each */
  | 'fetch'
  /** catch fleeing creatures (see `catch`): they run, but tire quickly */
  | 'catch'
  /** collect song shards (counts shards found before the quest, too) */
  | 'collect_shards'
  /** shadow wolves (forest) */
  | 'kill_wolf'
  /** the corrupted forest guardian — appears while the quest is active */
  | 'kill_guardian'
  /** mud crabs of the Silberufer */
  | 'kill_crab';

/** hp_up: one more heart for good (derived from the finished quest on load). */
export type SideQuestRewardItem = 'potion' | 'shield_charge' | 'sword_upgrade' | 'heal_full' | 'hp_up';

export interface SideQuestDef {
  id: string;
  /** NPC id that hands out the quest (see ZoneConfigs npcs). */
  giver: string;
  title: string;
  desc: string;
  goal: number;
  kind: SideQuestKind;
  /** For talk_npc quests: the NPC to deliver the message to. */
  targetNpc?: string;
  /** For fetch quests: what lies where (one tile per item; goal = count). */
  fetch?: { zone: ZoneId; spots: Array<{ tx: number; ty: number; texture?: string }>; texture: string; width: number; tint?: number; found: string };
  /** For catch quests: the creatures and where they start (px offsets from the zone centre). */
  catch?: { zone: ZoneId; texture: string; width: number; tint?: number; glow?: boolean; spots: Array<[number, number]>; found: string };
  /** For kill_guardian: where the mini-boss waits while the quest is active. */
  guardian?: { zone: ZoneId; tx: number; ty: number };
  rewardXp: number;
  rewardGold: number;
  rewardItem?: SideQuestRewardItem;
  rewardLabel: string;
  offerLines: string[];
  activeLines?: string[];
  doneLines: string[];
  targetLines?: string[];
  /** Voice-over for doneLines (one clip per line; '' = silent line). */
  doneVoice?: string[];
  /** Offered only once these quests are handed in — keeps a few tasks open
   *  at a time instead of every villager wanting something at once. */
  requires?: string[];
}

export const SIDE_QUESTS: SideQuestDef[] = [
  {
    id: 'elara_herbs',
    giver: 'elara',
    title: 'Elaras Vorräte',
    desc: 'Sammle 3 Kräuter für die Apothekerin.',
    goal: 3,
    kind: 'gather_herb',
    rewardXp: 12,
    rewardGold: 15,
    rewardItem: 'potion',
    rewardLabel: '+12 XP, 15 Gold & Heiltrank',
    offerLines: [
      'Bevor du fragst: Ja, ich braue dir Tränke. Aber meine Regale sind so leer wie Brams Kopf um Mitternacht.',
      'Die Leere frisst zuerst die Kräuter, weißt du. Als hätte sie Angst vor dem, was heilt.',
      'Bring mir 3 Kräuter aus der Wildnis — die Beerensträucher, du erkennst sie am Glitzern. Der erste Trank geht dann aufs Haus.',
    ],
    doneLines: [
      'Frisch! Endlich wieder frische Kräuter. Riech mal! ... Na gut, du hast einen Helm auf. Glaub mir einfach.',
      'Hier, dein Trank — wie versprochen.',
      'Und sag Magnus, er soll aufhören, meine Medizin „Hexenwasser" zu nennen. Sein Kräuterschnaps ist auch nur Hexenwasser mit schlechterem Ruf.',
    ],
  },
  {
    id: 'bram_dragons',
    requires: ['hilde_bread'],
    giver: 'guard',
    title: 'Brams Sorge',
    desc: 'Besiege 2 Drachen für den Dorfwächter.',
    goal: 2,
    kind: 'kill_dragon',
    rewardXp: 30,
    rewardGold: 30,
    rewardItem: 'shield_charge',
    rewardLabel: '+30 XP, 30 Gold & Schild-Ladung',
    offerLines: [
      'Kael, hör zu. Im tiefen Verlies sind DRACHEN. Echte. Ich habe sie gehört. Na gut — Theron hat sie gehört und mir davon erzählt. Aber ich habe SEHR aufmerksam zugehört.',
      'Die Leute lachen über mich und meine Schatten. Aber wenn ein Drache kommt, lacht keiner mehr.',
      'Besiege zwei von ihnen, und ich kann nachts wieder atmen. Und vielleicht... hören die Leute auf zu lachen.',
    ],
    activeLines: [
      'Die Drachen, Kael. Tief im Verlies. Ich zähle hier oben derweil die Schatten. Aktueller Stand: 41. Es werden MEHR.',
    ],
    doneLines: [
      'Du hast sie WIRKLICH erlegt? Zwei? DRACHEN?',
      '(Er richtet sich auf. Zum ersten Mal, seit du ihn kennst, wirkt er nicht nervös.) Weißt du was? Sollen sie doch über meine 37 Schatten lachen. MEIN Ritter erlegt Drachen.',
      'Hier — meine Ersatz-Schildladung. Ich glaube, du brauchst sie nötiger als ich. Ich habe ja jetzt dich.',
    ],
  },
  {
    id: 'magnus_table',
    requires: ['bram_dragons'],
    giver: 'magnus',
    title: 'Der Stammtisch des Helden',
    desc: 'Bring Magnus 4 Holz für den wackelnden Stammtisch.',
    goal: 4,
    kind: 'gather_wood',
    rewardXp: 15,
    rewardGold: 18,
    rewardItem: 'heal_full',
    rewardLabel: '+15 XP, 18 Gold & Freibier (volle Heilung)',
    offerLines: [
      'Kael! Du siehst kräftig aus. Und du gehst sowieso dauernd in den Wald, oder? Mein Stammtisch — das dritte Bein ist hinüber.',
      'Das ist nicht irgendein Tisch. An dem Tisch saß Arthos, bevor er in den Osten zog. Sein Name ist unten reingeschnitzt. Falsch geschrieben, aber reingeschnitzt.',
      'Bring mir 4 Holz, und ich zimmere das Bein neu. Der Tisch übersteht mich noch — das schwöre ich dir.',
    ],
    activeLines: [
      'Der Tisch wackelt noch, Kael. Vier Stück Holz. Die alten Stümpfe im Wald geben das beste her.',
      'Ich habe ein Bierfass druntergestellt. Als Stütze. Es ist eine Tragödie in jeder Hinsicht.',
    ],
    doneLines: [
      'HA! Sieh ihn dir an. Stabil wie ein Fels. Da kann sich eine ganze Abenteurergruppe draufstellen. Bitte nicht draufstellen.',
      'Weißt du... als ich klein war, sagte mein Großvater immer: „Solange der Tisch steht, kommt er zurück."',
      '(Er wischt sich etwas aus dem Auge.) Staub. Nur Staub. Dein Bier steht auf dem Tisch, Ritter. Es geht aufs Haus.',
    ],
  },
  {
    id: 'torvin_horseshoe',
    requires: ['elara_herbs'],
    giver: 'torvin',
    title: 'Das Glückseisen',
    desc: 'Bring Torvin 3 Erz aus dem Verlies.',
    goal: 3,
    kind: 'gather_ore',
    rewardXp: 20,
    rewardGold: 20,
    rewardItem: 'sword_upgrade',
    rewardLabel: '+20 XP, 20 Gold & geschärftes Schwert',
    offerLines: [
      'Mein Urgroßvater hat Arthos\' Schild geschmiedet. Wusstest du das? DIESE Esse. DIESER Amboss.',
      'Er gab ihm damals auch ein Glückseisen mit — ein Hufeisen aus Verlies-Erz. „Damit der Junge heimfindet", hat er gesagt. (Pause.) Hat nicht funktioniert.',
      'Bring mir 3 Erz aus dem Verlies. Ich schmiede ein neues. Diesmal... diesmal findet einer heim.',
    ],
    doneLines: [
      'Es ist fertig. Hörst du, wie es klingt? Wie eine Glocke.',
      'Mein Urgroßvater hätte geheult vor Freude. Ich heule NICHT. Das ist Funkenflug im Auge. Schmiede haben ständig Funkenflug im Auge.',
      'Ich habe dir dabei auch gleich die Klinge nachgezogen. Nimm beides mit, Kael. Und finde heim.',
    ],
  },
  {
    id: 'finn_grove',
    giver: 'finn',
    title: 'Gerhard in Gefahr',
    desc: 'Vertreibe 4 Schattenwesen aus Finns Wald.',
    goal: 4,
    kind: 'kill_any',
    rewardXp: 15,
    rewardGold: 15,
    rewardItem: 'potion',
    rewardLabel: '+15 XP, 15 Gold & Waldbeeren-Trank',
    offerLines: [
      'Kael! Ein Notfall. Die Schatten-Viecher wetzen ihre Krallen an meinen Bäumen. An GERHARD, Kael.',
      'Gerhard ist 300 Jahre alt. Er hat den großen Sturm überlebt, zwei Blitzeinschläge und eine sehr aggressive Spechtfamilie. Er wird NICHT als Kratzbaum enden.',
      'Vertreib 4 von diesen Biestern. Für den Wald. Für Gerhard.',
    ],
    activeLines: [
      'Ich höre sie noch kratzen, Kael. Gerhard verliert Rinde. RINDE, Kael!',
    ],
    doneLines: [
      'Still. Hörst du? Kein Kratzen. Nur Wind und Vögel und Gerhards Blätter.',
      'Er sieht schon besser aus. Ich glaube, er nickt dir zu. Das macht er sonst nie bei Fremden.',
      'Du hast einen Freund fürs Leben, Ritter. Er ist ein Baum — aber die besten Freunde reden einem sowieso nicht dazwischen. Hier, ein Trank aus seinen Beeren. Er besteht darauf.',
    ],
  },
  {
    id: 'soldier_letter',
    requires: ['finn_grove'],
    giver: 'soldier',
    title: 'Worte für Selin',
    desc: 'Überbringe Selin im Verlies die Nachricht ihres Bruders.',
    goal: 1,
    kind: 'talk_npc',
    targetNpc: 'selin',
    rewardXp: 25,
    rewardGold: 25,
    rewardItem: 'potion',
    rewardLabel: '+25 XP, 25 Gold & Trank',
    offerLines: [
      'Warte. Bevor du weitergehst — im Verlies ist eine Frau gefangen. Selin. Sie... sie ist meine Schwester, Kael.',
      'Ich bin weggerannt und habe sie ZURÜCKGELASSEN. Ich kann ihr nicht unter die Augen treten. Nicht so.',
      'Aber wenn du sie siehst: Sag ihr, dass ich lebe. Sag ihr, es tut mir leid. Bitte.',
    ],
    activeLines: [
      'Selin. Im Verlies. Bitte, Kael. Jeden Tag, den sie es nicht weiß, ist ein Tag zu viel.',
    ],
    doneLines: [
      'Du hast sie gesehen? Und sie... (Er setzt sich hin. Einfach so, mitten auf den Boden.)',
      'Nicht böse. Sie ist nicht böse.',
      'Wenn das hier vorbei ist, hole ich sie da raus. Und dann laufe ich nie wieder weg. Danke, Kael. Hier — meinen Feldtrank. Ich brauche ihn nicht mehr, um zu schlafen.',
    ],
    targetLines: [
      '...er lebt? ER LEBT? (Sie lacht und weint gleichzeitig.) Dieser IDIOT. Dieser wunderbare, feige Idiot.',
      'Sag ihm: Ich bin nicht böse. Weggerannt ist nur, wer weiß, wohin er gehört.',
      'Danke, Ritter. Heute Nacht schlafe ich zum ersten Mal seit Wochen.',
    ],
  },
  {
    id: 'yara_light',
    giver: 'survivor-mage',
    title: 'Licht im Dunkel',
    desc: 'Bring Yara 3 Essenzen für ihren Schutzzauber.',
    goal: 3,
    kind: 'gather_essence',
    rewardXp: 25,
    rewardGold: 25,
    rewardItem: 'shield_charge',
    rewardLabel: '+25 XP, 25 Gold & Schild-Ladung',
    offerLines: [
      'Mein Schutzzauber flackert. Er braucht Essenz — die Funken, die die Schatten hinterlassen, wenn sie fallen.',
      'Ironisch, nicht? Das Dunkel liefert das Licht, das uns vor ihm schützt. Fast, als wollte ein Teil von ihm, dass wir bleiben.',
      'Drei Essenzen, Ritter. Für alle, die hier unten noch atmen.',
    ],
    doneLines: [
      'Sieh nur. Der Zauber — er ist heller. Er hält jetzt. Monate, wenn es sein muss.',
      'Die Verletzten hier unten... du hast ihnen Zeit gekauft. Zeit ist das Kostbarste, was man einem Menschen geben kann.',
      'Geh jetzt. Beende es. Und Ritter — das Herz, das ich schlagen hörte? Es schlägt ruhiger, seit du hier bist. Nimm diesen Schildzauber. Er gehörte einem, der ihn nicht mehr braucht.',
    ],
  },

  // ─── Schritt 1: das Dorf lebt ───────────────────────────────────────────────
  {
    id: 'hilde_bread',
    giver: 'hilde',
    title: 'Brot für die Wache',
    desc: 'Bring Bram am Wachturm Hildes frisches Brot.',
    goal: 1,
    kind: 'talk_npc',
    targetNpc: 'guard',
    rewardXp: 10,
    rewardGold: 12,
    rewardItem: 'heal_full',
    rewardLabel: '+10 XP, 12 Gold & volle Heilung',
    offerLines: [
      'Kael! Gut, dass du kommst. Bram steht seit gestern Abend Wache und hat nichts gegessen außer Kaffee und schlechter Laune.',
      'Bring ihm dieses Brot, ja? Noch warm. Er steht oben im Nordosten, beim Wachturm.',
      'Und sag ihm: Ein Wächter mit leerem Magen sieht Schatten, wo keine sind.',
    ],
    activeLines: [
      'Das Brot wird kalt, Kael! Bram steht im Nordosten beim Wachturm.',
    ],
    targetLines: [
      'Brot? Von Hilde? (Er beißt hinein, die Augen werden feucht.) Noch warm…',
      'Sag ihr… das waren heute Nacht mindestens drei Schatten weniger. Wegen dem Brot. Wissenschaftlich erwiesen.',
    ],
    doneLines: [
      'Er hat alles aufgegessen? Ha! Dann hält er bis morgen durch.',
      'Hier, für den Botengang. Und iss selbst einen Kanten — Helden auf leeren Magen fallen nur um.',
    ],
  },
  {
    id: 'jorin_chickens',
    requires: ['hilde_bread'],
    giver: 'jorin',
    title: 'Hühner-Chaos',
    desc: 'Fange 5 entlaufene Hühner im Dorf.',
    goal: 5,
    kind: 'catch',
    catch: {
      zone: 'grasslands', texture: 'animal-hen', width: 19, found: 'Huhn gefangen!',
      spots: [[-150, -40], [250, -70], [-40, 205], [20, -235], [-380, 30]],
    },
    rewardXp: 14,
    rewardGold: 18,
    rewardItem: 'potion',
    rewardLabel: '+14 XP, 18 Gold & Heiltrank',
    offerLines: [
      'Kael! Hilf mir! Die Schatten haben letzte Nacht am Stall gekratzt, und meine Hühner sind in alle Richtungen davon!',
      'Fünf sind noch irgendwo zwischen den Häusern. Lauf sie einfach an — sie sind schneller erschrocken als schnell und bleiben bald außer Atem stehen.',
      'Und tritt keins platt. Henriette legt die besten Eier im ganzen Tal.',
    ],
    activeLines: [
      'Noch nicht alle! Ich höre sie gackern — irgendwo zwischen den Häusern.',
    ],
    doneLines: [
      'Alle fünf! Auch Henriette? Henriette! (Er drückt ein Huhn an sich.) Du bist ein Held, Kael. Ein echter.',
      'Nimm das hier. Und komm morgen zum Frühstück — es gibt Eier. Wie immer.',
    ],
  },
  {
    id: 'ella_cat',
    requires: ['jorin_chickens'],
    giver: 'ella',
    title: 'Wo ist Minka?',
    desc: 'Finde Ellas Katze Minka im Wald.',
    goal: 1,
    kind: 'fetch',
    fetch: { zone: 'forest', spots: [{ tx: 31, ty: 14 }], texture: 'animal-cat', width: 19, found: 'Minka gefunden!' },
    rewardXp: 14,
    rewardGold: 10,
    rewardItem: 'shield_charge',
    rewardLabel: '+14 XP, 10 Gold & Schild-Ladung',
    offerLines: [
      '(Das Mädchen schnieft.) Minka ist weg. Meine Katze. Sie ist einem Schmetterling hinterher in den Wald gelaufen…',
      'Mama sagt, im Wald sind jetzt Schatten. Aber Minka hat keine Angst vor Schatten. Nur vor Gurken.',
      'Kannst du sie suchen? Sie ist orange und sehr beleidigt, wenn man sie trägt. Ich glaub, sie lief nach Nordosten.',
    ],
    activeLines: [
      'Minka ist im Wald! Bestimmt im Nordosten, da wo die Schmetterlinge sind…',
    ],
    doneLines: [
      'MINKA! (Die Katze faucht, dann schnurrt sie.) Du hast sie wirklich gefunden!',
      'Ich hab nichts, nur das hier. (Sie gibt dir einen glänzenden Kiesel.) Der ist magisch. Glaub ich. Danke, Ritter.',
    ],
  },
  {
    id: 'liras_song',
    requires: ['ole_ring'],
    giver: 'liras',
    title: 'Die zweite Strophe',
    desc: 'Finde 3 Liedfragmente für den Barden Liras.',
    goal: 3,
    kind: 'collect_shards',
    rewardXp: 20,
    rewardGold: 30,
    rewardItem: 'potion',
    rewardLabel: '+20 XP, 30 Gold & Heiltrank',
    offerLines: [
      'Ah, ein Ritter! Liras, Sammler alter Lieder. Und Aelindra hat das seltsamste Lied, das ich je gehört habe.',
      'Jeder hier summt es — aber niemand kennt die zweite Strophe. Als hätte sie jemand… mitgenommen.',
      'Man erzählt von Scherben des Liedes, verstreut in der Welt. Sie leuchten und singen eine einzelne Note. Bring mir Kunde von dreien, und ich zahle in Gold. Und in Reimen.',
    ],
    activeLines: [
      'Drei Liedfragmente, Kael. Sie leuchten abseits der Wege — ein Blick auf die Karte hilft.',
    ],
    doneLines: [
      'Drei Fragmente… und jedes erzählt von einem Jungen namens Arthos. (Er wird still.) Das ist kein Lied über einen Helden. Das ist ein Lied FÜR einen.',
      'Hier, dein Lohn. Und wenn du die zweite Strophe je hörst — sing sie mir vor. Ich glaube, sie ist wichtig.',
    ],
  },
  {
    id: 'ole_ring',
    requires: ['ella_cat'],
    giver: 'ole',
    title: 'Oles Glücksring',
    desc: 'Finde Oles Ring beim Lagerfeuer im Wald.',
    goal: 1,
    kind: 'fetch',
    fetch: { zone: 'forest', spots: [{ tx: 18, ty: 29 }], texture: 'quest-ring', width: 14, found: 'Oles Ring gefunden!' },
    rewardXp: 16,
    rewardGold: 25,
    rewardLabel: '+16 XP & 25 Gold',
    offerLines: [
      'Junge, du siehst aus wie einer, der in den Wald geht. Ich war gestern dort, Pilze sammeln, beim Lagerfeuer im Süden des Waldes.',
      'Und da hab ich ihn verloren. Meinen Ring. Meine Frau hat ihn mir geschenkt, vor vierzig Jahren. „Solang du ihn trägst, kommst du immer heim", hat sie gesagt.',
      'Ich bin zu alt für Schatten. Du nicht. Findest du ihn?',
    ],
    activeLines: [
      'Beim Lagerfeuer im Süden des Waldes, Kael. Ein kleiner goldener Ring. Er glitzert, wenn die Sonne draufscheint.',
    ],
    doneLines: [
      'Mein Ring! (Er steckt ihn an, die Hand zittert.) Jetzt komm ich wieder immer heim. Und du hoffentlich auch.',
      'Nimm das. Hab ich für schlechte Zeiten gespart. Das hier sind gute Zeiten.',
    ],
  },
  // ── Schritt 2: Wald & Wege ────────────────────────────────────────────────
  {
    id: 'rowan_wolves',
    requires: ['finn_grove'],
    giver: 'rowan',
    title: 'Die Schattenwölfe',
    desc: 'Erlege 4 Schattenwölfe im tiefen Wald.',
    goal: 4,
    kind: 'kill_wolf',
    rewardXp: 28,
    rewardGold: 30,
    rewardItem: 'potion',
    rewardLabel: '+28 XP, 30 Gold & Heiltrank',
    offerLines: [
      'Du willst helfen? Dann hör zu. Die Wölfe in diesem Wald waren nie zahm. Aber sie waren Wölfe. Jetzt sind sie Schatten mit Zähnen.',
      'Sie haben meine Leute aus dem Lager vertrieben. Einer nach dem anderen ist ins Dorf zurück. Ich bin geblieben. Irgendwer muss.',
      'Erlege vier von ihnen. Sie sind schnell — weich aus, wenn sie springen, und schlag zu, wenn sie landen.',
    ],
    activeLines: [
      'Vier Wölfe, Ritter. Sie jagen im tiefen Wald, abseits des Weges. Du hörst sie, bevor du sie siehst.',
    ],
    doneLines: [
      '(Sie lässt den Bogen sinken.) Vier. Ich habe mitgezählt. Die Nacht wird heute stiller.',
      'Weißt du, was seltsam war? Als sie fielen, war da kein Blut. Nur Rauch. Und für einen Moment… graues Fell. Ganz normales Fell.',
      'Die Leere nimmt sich, was lebt, und macht Schatten daraus. Nimm den Trank. Und komm wieder, wenn du eine Jagdpartnerin brauchst.',
    ],
  },
  {
    id: 'morla_mushrooms',
    requires: ['pim_wares'],
    giver: 'morla',
    title: 'Leuchtpilze',
    desc: 'Finde 3 blau schimmernde Leuchtpilze für Morla.',
    goal: 3,
    kind: 'fetch',
    fetch: {
      zone: 'forest', texture: 'decor-mushrooms', width: 20, tint: 0x7dd3fc, found: 'Leuchtpilz gefunden!',
      spots: [{ tx: 6, ty: 28 }, { tx: 24, ty: 38 }, { tx: 39, ty: 27 }],
    },
    rewardXp: 20,
    rewardGold: 20,
    rewardItem: 'heal_full',
    rewardLabel: '+20 XP, 20 Gold & Pilzsuppe (volle Heilung)',
    offerLines: [
      'Ritter! Du hast gute Augen, ja? Junge Augen. Meine sehen nur noch Pilze, die schon in der Suppe sind.',
      'Ich brauche Leuchtpilze. Sie wachsen nur, wo das Lied noch unter der Erde summt. Drei Stück. Sie schimmern blau — du kannst sie nicht verfehlen. Außer du verfehlst sie.',
      'Einer wächst im Westen, einer tief im Süden, einer ganz im Osten. Der Wald versteckt sie gern. Der Wald ist ein Schelm.',
    ],
    activeLines: [
      'Drei Leuchtpilze, blau schimmernd: Westen, tiefer Süden, ganz im Osten. Hihi — nicht essen!',
    ],
    doneLines: [
      'Oh, oh, OH! Sieh sie dir an! Die leuchten ja noch! Dann ist das Lied noch nicht verloren.',
      'Weißt du, warum sie leuchten? Weil Aelindras Lied in ihren Wurzeln schläft. Wo das Lied stirbt, werden sie grau. Sie sind… Zeugen.',
      'Hier, iss das. Pilzsuppe. Nein, nicht DIESE Pilze. Andere. Bessere. Meistens.',
    ],
  },
  {
    id: 'pim_wares',
    giver: 'pim',
    title: 'Pims verlorene Ware',
    desc: 'Finde Pims 3 Kisten, die er auf der Flucht im Wald verloren hat.',
    goal: 3,
    kind: 'fetch',
    fetch: {
      zone: 'forest', texture: 'decor-crates', width: 24, found: 'Pims Kiste gefunden!',
      spots: [{ tx: 17, ty: 6 }, { tx: 29, ty: 37 }, { tx: 34, ty: 19 }],
    },
    rewardXp: 18,
    rewardGold: 40,
    rewardLabel: '+18 XP & 40 Gold',
    offerLines: [
      'Ah, ein Kunde! Oder… ein Retter? Heute bin ich nicht wählerisch.',
      'Die Wölfe haben mich angesprungen, kurz hinter dem Dorf. Ich bin gerannt — Pim ist schnell, wenn er muss! Mein Rucksack nicht so sehr. Drei Kisten sind runtergefallen.',
      'Eine im Norden, eine im Süden, eine im Osten, glaube ich. Ich glaube viel, wenn ich renne. Bring sie mir zurück, und ich zahle in echtem Gold!',
    ],
    activeLines: [
      'Drei Kisten, Kael: Norden, Süden, Osten. Mit „PIM" draufgemalt. In schöner Schrift!',
    ],
    doneLines: [
      'Meine Kisten! Mein Porzellan! Mein… (Er öffnet eine.) Das Porzellan ist hin. Aber die Kiste ist heil! Das zählt!',
      'Ein Händler vergisst nie, wer ihm hilft. Pim vergisst eigentlich viel, aber DAS nicht.',
      'Hier — Gold. Echtes. Ich hab reingebissen.',
    ],
  },
  {
    id: 'brann_jasper',
    requires: ['torvin_horseshoe'],
    giver: 'brann',
    title: 'Wo steckt Jasper?',
    desc: 'Finde Branns Lehrling Jasper im Nordosten des Waldes.',
    goal: 1,
    kind: 'talk_npc',
    targetNpc: 'jasper',
    rewardXp: 20,
    rewardGold: 20,
    rewardItem: 'shield_charge',
    rewardLabel: '+20 XP, 20 Gold & Schild-Ladung',
    offerLines: [
      'Kael, du gehst doch in den Wald? Mein Lehrling, Jasper. Fünfzehn Jahre, zwei linke Hände, ein gutes Herz.',
      'Ich hab ihn gestern Holz holen geschickt. Nur bis zum Waldrand. Er ist nicht zurückgekommen.',
      'Er läuft immer nach Nordosten, wenn er Angst hat — keine Ahnung, warum. Find ihn und sag ihm, er soll heimkommen. Sag ihm… ich bin nicht böse.',
    ],
    activeLines: [
      'Jasper, Kael. Im Nordosten des Waldes. Blonder Schopf, viel zu großes Hemd.',
    ],
    targetLines: [
      'M-Meister Brann schickt dich? Er ist bestimmt wütend. Ich hab die Axt fallen lassen. Zweimal.',
      '…Er ist NICHT böse? Er hat „nicht böse" gesagt? (Er strahlt.) Dann geh ich heim! Sofort! Nach… welche Richtung war heim nochmal?',
      'Westen. Immer der Straße nach. Danke, Ritter!',
    ],
    doneLines: [
      'Er ist wieder da. Kam heim, als die Sonne unterging, mit Moos im Haar und einem Grinsen im Gesicht.',
      '(Brann räuspert sich.) Ich hab ihm Suppe gemacht. Erzähl das keinem.',
      'Hier, eine Schildladung. Hat mir mein alter Meister geschenkt. Gute Leute verdienen gutes Eisen.',
    ],
  },
  {
    id: 'lina_wisps',
    requires: ['morla_mushrooms'],
    giver: 'lina',
    title: 'Lichter für Lina',
    desc: 'Fange 3 Irrlichter beim Feenring im Norden des Waldes.',
    goal: 3,
    kind: 'catch',
    catch: {
      zone: 'forest', texture: 'particle-soft', width: 24, tint: 0x67e8f9, glow: true, found: 'Irrlicht gefangen!',
      // around the fairy ring at (684, 300) = centre + (-20, -404)
      spots: [[-90, -400], [60, -430], [-10, -335]],
    },
    rewardXp: 18,
    rewardGold: 15,
    rewardItem: 'potion',
    rewardLabel: '+18 XP, 15 Gold & Heiltrank',
    offerLines: [
      'Pssst. Siehst du die Lichter oben beim Pilzkreis? Die tanzen nachts. Und tagsüber auch, wenn keiner hinsieht.',
      'Ich will sie fangen, aber die sind schneller als ich. Und ich bin SEHR schnell. Fast so schnell wie ein Huhn.',
      'Fängst du mir drei? Sie werden müde, wenn man sie jagt. Dann musst du nur noch hingehen. Ganz sanft!',
    ],
    activeLines: [
      'Beim Pilzkreis im Norden! Lauf ihnen nach, bis sie müde werden. Ganz sanft, ja?',
    ],
    doneLines: [
      '(Sie hält die drei Lichter in den Händen. Sie summen. Lina summt mit.) Hörst du das? Die kennen das Lied!',
      'Die alte Mira sagt, Irrlichter sind Erinnerungen, die nicht schlafen können. Vielleicht erinnern die sich an jemanden.',
      '(Sie lässt sie frei. Sie tanzen um deinen Kopf und verblassen.) Die waren nur zu Besuch. Hier — das hab ich gefunden. Brauchst du bestimmt mehr als ich.',
    ],
  },
  {
    id: 'theron_guardian',
    requires: ['rowan_wolves'],
    giver: 'theron',
    title: 'Der verderbte Hüter',
    desc: 'Erlöse den Waldhüter auf der Lichtung im Südwesten.',
    goal: 1,
    kind: 'kill_guardian',
    guardian: { zone: 'forest', tx: 9, ty: 35 },
    rewardXp: 45,
    rewardGold: 50,
    rewardItem: 'sword_upgrade',
    rewardLabel: '+45 XP, 50 Gold & Schwert-Verbesserung',
    offerLines: [
      'Ritter. Setz dich. Nein? Auch gut. Ich erzähle dir trotzdem eine Geschichte.',
      'Dieser Wald hatte einen Hüter. Kein Mensch — ein Baumwesen, älter als das Dorf. Er bewachte den Schrein, an dem Arthos vor hundert Jahren gebetet hat, bevor er nach Osten zog.',
      'Seit die Leere stärker wird, ist der Hüter… krank. Seine Rinde reißt, und darunter leuchtet es violett. Er steht auf der Lichtung im Südwesten und lässt niemanden mehr durch.',
      'Erlöse ihn, Kael. Das ist keine Jagd. Das ist ein Abschied.',
    ],
    activeLines: [
      'Die Lichtung im Südwesten, zwischen den alten Steinen. Er ist groß und langsam — aber wenn er trifft, trifft er hart. Weich aus!',
    ],
    doneLines: [
      'Ich hab es gespürt. Der ganze Wald hat ausgeatmet.',
      'Weißt du, was das Schlimmste an der Leere ist? Sie macht nichts Neues. Sie nimmt das, was beschützt, und dreht es um. Wie einen Handschuh.',
      '(Er sieht nach Osten.) Behalte das im Kopf, wenn du da reingehst. Und nimm das — Arthos\' alter Schleifstein. Mein Großvater hat ihn aufgehoben. Jetzt gehört er dir.',
    ],
  },
  // ── Schritt 3: Silberufer ─────────────────────────────────────────────────
  {
    id: 'agnes_tea',
    requires: ['brann_jasper'],
    giver: 'agnes',
    title: 'Tee für Brida',
    desc: 'Bring der alten Brida am Silberufer (westlich des Dorfes) Agnes\' Kräutertee.',
    goal: 1,
    kind: 'talk_npc',
    targetNpc: 'brida',
    rewardXp: 14,
    rewardGold: 15,
    rewardItem: 'potion',
    rewardLabel: '+14 XP, 15 Gold & Heiltrank',
    offerLines: [
      'Kael, hast du einen Moment? Am Silberufer, westlich des Dorfes, wohnt die alte Brida. Sie war vor mir die Heilerin hier.',
      'Ihre Augen sind zu schwach für den Weg ins Dorf. Ich schicke ihr jeden Monat Tee. Diesen Monat… traue ich mich nicht über die Straße. Die Krebse.',
      'Bringst du ihr den Tee? Und sag ihr, Agnes denkt an sie.',
    ],
    activeLines: [
      'Westlich des Dorfes, am Silberufer. Die alte Brida sitzt meistens auf der Bank vor dem verfallenen Haus.',
    ],
    targetLines: [
      'Tee? Von Agnes? (Sie riecht daran und lächelt.) Kamille und Lindenblüte. Das Mädchen hat aufgepasst, als ich es ihr beigebracht habe.',
      'Sag ihr, sie soll aufhören, sich Sorgen zu machen. Alte Frauen sind zäh. Wie Wurzeln.',
    ],
    doneLines: [
      'Sie hat sich gefreut? Wirklich? (Agnes atmet auf.) Danke, Kael.',
      'Hier — für den Weg. Brida hat mir beigebracht: Ein Heiler, der sich selbst vergisst, heilt niemanden. Pass auf dich auf.',
    ],
  },
  {
    id: 'gerold_crabs',
    giver: 'gerold',
    title: 'Schlick und Scheren',
    desc: 'Erlege 4 Schlickkrebse am Silberufer.',
    goal: 4,
    kind: 'kill_crab',
    rewardXp: 24,
    rewardGold: 28,
    rewardItem: 'potion',
    rewardLabel: '+24 XP, 28 Gold & Heiltrank',
    offerLines: [
      'Du willst wissen, warum ich so schlecht gelaunt bin? Krebse. Schlickkrebse, so groß wie ein Fass. Seit die Leere stärker wird, kriechen sie aus dem See.',
      'Sie fressen mir die Netze leer, sie zwicken meine Enkelin, und gestern hat einer meine Pfeife geklaut. Meine PFEIFE.',
      'Erledige vier von denen. Ihr Panzer ist hart — schlag zu, wenn sie die Scheren heben, und dann weg da.',
    ],
    activeLines: [
      'Vier Schlickkrebse. Sie lauern am Ufer und im Schilf. Und wenn du meine Pfeife findest — die hat Zahnspuren.',
    ],
    doneLines: [
      'Vier! Hah! Heute Nacht wird es ruhig, und morgen beißen wieder die Fische.',
      '(Er zieht an einer neuen Pfeife.) Nele hat mir eine geschnitzt. Krumm wie ein Hering, aber sie zieht.',
      'Nimm den Trank. Und komm vorbei, wenn du Fisch willst. Ich brat ihn dir. Schlecht, aber mit Liebe.',
    ],
  },
  {
    id: 'wenna_mill',
    requires: ['nele_ducks'],
    giver: 'wenna',
    title: 'Die Mühle steht still',
    desc: 'Bring Wenna 5 Holz für neue Flügelstreben.',
    goal: 5,
    kind: 'gather_wood',
    rewardXp: 20,
    rewardGold: 30,
    rewardItem: 'heal_full',
    rewardLabel: '+20 XP, 30 Gold & frisches Brot (volle Heilung)',
    offerLines: [
      'Siehst du die Flügel da oben? Die Strebe ist gebrochen. Ein Sturm in der Nacht — oder etwas, das sich wie ein Sturm angefühlt hat.',
      'Ohne Mühle kein Mehl, ohne Mehl kein Brot, und ohne Brot wird Hilde im Dorf sehr, sehr ungemütlich.',
      'Bring mir 5 Holz, gutes, gerades. Dann nagle ich das wieder zusammen. Ich bin Müllerin, kein Zimmermann — aber wie schwer kann das sein?',
    ],
    activeLines: [
      '5 Holz, Kael. Die Baumstümpfe rund um den See geben gutes her.',
    ],
    doneLines: [
      'Sie dreht sich! Hörst du das Knarren? Das schönste Geräusch der Welt. Gleich nach Hildes Lachen.',
      'Hier — das erste Brot aus dem neuen Mehl. Noch warm. Iss es, bevor Nele es riecht.',
    ],
  },
  {
    id: 'nele_ducks',
    requires: ['gerold_crabs'],
    giver: 'nele',
    title: 'Entenjagd',
    desc: 'Fange Neles 4 ausgebüxte Enten.',
    goal: 4,
    kind: 'catch',
    catch: {
      zone: 'lakeside', texture: 'animal-duck', width: 22, found: 'Ente gefangen!',
      // by the old house, by the mill, north-east and on the south shore
      spots: [[-320, 300], [240, 350], [380, -260], [-80, -80]],
    },
    rewardXp: 16,
    rewardGold: 15,
    rewardItem: 'potion',
    rewardLabel: '+16 XP, 15 Gold & Heiltrank',
    offerLines: [
      'Ritter! RITTER! Meine Enten sind weg! Alle vier! Ich hab das Gatter nur GANZ kurz offen gelassen. Eine Stunde oder so.',
      'Opa sagt, die kommen von allein zurück. Das sagt er auch über seine Pfeife.',
      'Die laufen weg, wenn man kommt — aber Enten sind faul. Wenn sie müde sind, bleiben sie stehen. Dann schnappst du sie!',
    ],
    activeLines: [
      'Vier Enten! Eine ist bestimmt bei der Mühle, eine beim alten Haus… und die anderen irgendwo. Enten sind überall!',
    ],
    doneLines: [
      'Alle vier! Erna, Berta, Kuno und Sir Watschel! Du bist der beste Ritter der Welt. Nach Opa. Nein — vor Opa.',
      'Hier, das hab ich im Schilf gefunden. Ist bestimmt was Wertvolles. Es blubbert.',
    ],
  },
  {
    id: 'brida_memories',
    requires: ['gerold_crabs'],
    giver: 'brida',
    title: 'Was der See bewahrt',
    desc: 'Finde Arthos\' Holzschwert, Miras Haarband und die alte Spieldose am Silberufer.',
    goal: 3,
    kind: 'fetch',
    fetch: {
      zone: 'lakeside', texture: 'quest-music-box', width: 20, found: 'Erinnerung gefunden!',
      spots: [
        { tx: 7, ty: 30, texture: 'quest-toy-sword' },   // by the old house
        { tx: 21, ty: 18, texture: 'quest-ribbon' },     // on the lake shore
        { tx: 38, ty: 8, texture: 'quest-music-box' },   // buried in the north-east
      ],
    },
    rewardXp: 40,
    rewardGold: 40,
    rewardItem: 'hp_up',
    rewardLabel: '+40 XP, 40 Gold & ein Herz mehr',
    offerLines: [
      'Du bist der Ritter, von dem der Wind erzählt. Der mit Miras Segen. Ja, ich kenne Mira. Ich habe sie gewickelt.',
      'Dieses Haus hier… hier sind Mira und ihr Bruder aufgewachsen. Arthos. Ein wilder Junge mit einem Holzschwert und einem Herzen, das zu groß für ihn war.',
      'Als ihre Eltern im Sturm auf dem See blieben, hat Arthos seiner kleinen Schwester jede Nacht ein Lied gesungen. Das Lied ihrer Mutter.',
      'Ihre Sachen sind noch hier draußen. Das Holzschwert, Miras Band, die Spieldose. Bring sie mir, Kael. Ich möchte sie noch einmal halten.',
    ],
    activeLines: [
      'Das Holzschwert lag immer beim Haus. Das Band hat Mira am Seeufer verloren. Und die Spieldose… die hat Arthos im Nordosten vergraben, als er fortging. „Damit sie auf mich wartet", hat er gesagt.',
    ],
    doneLines: [
      '(Sie tastet über das Holzschwert, das Band, die Spieldose. Ihre Finger erkennen jedes Stück.)',
      '(Sie dreht die Kurbel. Eine zarte Melodie erklingt — dieselbe, die Lina im Wald summt.)',
      'Das ist ihr Lied, Kael. Aelindras Lied. Ihre Mutter hat es hier am Ufer geschrieben. Wer es hört, erinnert sich daran, wer er ist.',
      'Wenn du dort draußen jemanden triffst, der vergessen hat, wer er ist… sing es ihm vor. Versprich mir das.',
      'Und nimm das hier — den Segen einer alten Frau. Er macht dein Herz ein wenig stärker. Das wirst du brauchen.',
    ],
    doneVoice: clips('brida-done', 5),
  },
];

/** A quest can be offered once every quest it requires is handed in (-2).
 *  `progress` is the save's side-quest map (undefined = never offered). */
export function isSideQuestUnlocked(quest: SideQuestDef, progress: Record<string, number | undefined>): boolean {
  return (quest.requires ?? []).every(id => progress[id] === -2);
}

/** Quests that become available the moment `questId` is handed in. */
export function sideQuestsUnlockedBy(questId: string, progress: Record<string, number | undefined>): SideQuestDef[] {
  return SIDE_QUESTS.filter(q => q.requires?.includes(questId)
    && progress[q.id] === undefined && isSideQuestUnlocked(q, progress));
}
