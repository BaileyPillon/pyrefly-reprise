/**
 * What the title screen's CHANGELOG panel says: ONE short player note per release, newest first.
 *
 * Bailey, 2026-10-08: "Include a changelog button on the title screen and build number should be shown on the title
 * screen." He took option A of the measured mock-up and "all your recommendations": the panel lists releases newest
 * first, each line tagged FFX, FFX-2 or Both, and its text comes from THIS file and from nothing else. It is not
 * CHANGELOG.md. That file is written after a deploy, is engineering prose and, in places, names the hidden chapters'
 * secret words; this one is written BEFORE a deploy, in the words a player would use, three to six lines a release.
 *
 * The rules that keep it that way live in `validateReleaseNotes`, and `tests/unit/release-notes.test.ts` runs it over
 * the real list on every test run. `tools/deploy-pages.mjs` runs it too, and refuses to deploy a release whose note
 * is not the newest one here (`tools/release-notes.mjs`): write the note, commit it, then deploy with
 * `--release=<name>`. The name on the title screen's build number is that same `--release` (`buildInfo.ts`).
 *
 * Game case: both. The panel is on the title, the front door of FFX and FFX-2 alike; each LINE carries its own case
 * (AGENTS.md rule 14): `FFX` for a change only FFX chapters show, `FFX-2` for one only FFX-2 chapters show, `Both` for
 * shared plumbing or a change that is true of both.
 *
 * This is a leaf module on purpose (no imports, only syntax Node can strip): the deploy tool loads it straight from
 * the source tree to read the newest release and to run the validator before anything is built.
 */

/** Which game a line is about. Printed as a small chip in front of the line. */
export type NoteTag = 'FFX' | 'FFX-2' | 'Both';

export interface ReleaseNoteLine {
  readonly tag: NoteTag;
  /** Player words, one sentence, ending in a full stop. Plain text: the panel escapes it. */
  readonly text: string;
}

export interface ReleaseNote {
  /** The release's name, as `--release=` stamps it on the build: `39.4.2`. */
  readonly release: string;
  /** The day it went live, US Eastern (the changelog's own dates), `YYYY-MM-DD`. */
  readonly date: string;
  /** Three to six lines (`NOTE_LINES`). */
  readonly lines: readonly ReleaseNoteLine[];
}

export const NOTE_TAGS: readonly NoteTag[] = ['FFX', 'FFX-2', 'Both'];

/** How many lines a release's note may have: short enough to read at a glance on the title screen. */
export const NOTE_LINES = { min: 3, max: 6 } as const;

/** The longest a line may be, so the panel stays a list and not a report. */
export const NOTE_TEXT_MAX = 200;

/** A release name: `39.5`, `39.4.2`, `31a`. The same shape `tools/build-stamp.mjs` accepts for `--release`. */
export const RELEASE_NAME = /^[0-9]+(?:\.[0-9]+)*[a-z]?$/;

/**
 * Words a player note must never contain: the hidden chapters and their secret words stay hidden (Bailey, 2026-10-08:
 * "NEVER mention hidden chapters or secret words"). The Chapter VI group is named by its fiends and by its chapter
 * number in a note, never by the word that opens the hidden chapter on the board.
 */
export const FORBIDDEN_NOTE_WORDS: readonly RegExp[] = [
  /leblanc/i,
  /\blimit\b/i,
  /hidden/i,
  /secret/i,
  /experiment/i,
  /\bff\s?7\b/i,
  /final fantasy vii\b/i,
  /guard scorpion/i,
];

/**
 * Every release the panel lists, newest first. A new release adds its entry at the TOP before it is deployed.
 *
 * 39.4, 39.4.1 and 39.4.2 are written from CHANGELOG.md and the 39.4.2 commit messages, in player words, with the
 * hidden chapters left out. 39.4.3 to 80 are written the same way from their CHANGELOG entries and handoff notes (release
 * 49 carried nothing a player sees outside the hidden chapters, so it has no note). Older releases are not listed:
 * the panel starts here.
 */
export const RELEASE_NOTES: readonly ReleaseNote[] = [
  {
    release: '98',
    date: '2026-12-02',
    lines: [
      { tag: 'FFX', text: 'Added 3D multi-form staging for Yunalesca, Jecht\'s Sword, Yu Pagoda pulses, and Talk waves for Braska\'s Final Aeon, Mortiorchis halos, Wendigo counter ice bursts, and Dark Bahamut charge rings.' },
      { tag: 'Both', text: 'Pooled 3D Garment Grid ribbons and Fayth glyph lights with boot-frame warmup, locking mid-vortex Bevelle Spherechanges near 60 FPS with zero shader hitches.' },
      { tag: 'Both', text: 'Added Roman Phase Pips and tactical boss pills (COUNTER STANCE, MEGA FLARE, CHARGING), Sensor-gated HP and elemental affinity target chips, and frosted-silver IMMUNE battle callouts.' },
      { tag: 'Both', text: 'Unified FFX and FFX-2 target plates, DEFEND pills, Sensor and G Intel panels, Spherechange cards, cut-in slabs, Pilgrimage cards, and the Title Chronicle focus ring in Spira obsidian glass.' },
      { tag: 'Both', text: 'Locked every battle and Results screen to its chapter\'s authentic Spira biome ambience, added an orchestral boss phase-shift sting, and synced the last chapter numerals in Cutscenes and Party Prep.' },
    ],
  },
  {
    release: '97',
    date: '2026-12-02',
    lines: [
      { tag: 'FFX', text: 'Wired Evrae to physically swoop between Close prow and Far cloud-sea range on Cid\'s orders, adding an AIRSHIP · CLOSE / FAR missile-volley badge and obsidian-gold Airship Orders glass.' },
      { tag: 'Both', text: 'Restored the 3D Garment Grid ribbon vortex on Spherechanges, themed FFX-2 Dressphere menus in obsidian plum-rose glass, and fixed the FFX Overdrive-ready HUD pulse with a 3D golden floor aura.' },
      { tag: 'Both', text: 'Carried Switches and final Dresspheres onto the 3D Victory Dais, held Chapter VI\'s somber standing stance, and added FFX-2 plum-rose glass, luminous level-up badges, and CHAPTER I–VI captions.' },
      { tag: 'Both', text: 'Restyled Title Chronicle and Auron Briefing in obsidian-gold glass, unified Pause under Chapter I–VI labels with crisp 3D contrast and FFX-2 plum-rose theming, and updated T-key vista help.' },
      { tag: 'Both', text: 'Replaced archive numbers on Pilgrimage with STOP 1–4 badges and honest 3D STAGE / CLASSIC 2D tags, stamped CHAPTER I–VI across all 6 Flagship Bestiary bosses, and aligned Music Sphere subtitles.' },
    ],
  },
  {
    release: '96',
    date: '2026-12-02',
    lines: [
      { tag: 'Both', text: 'Unified all 6 Flagship chapters under chronological numerals I–VI across the 3D Atlas, Party Prep, Boss Intro, and Battle banners, fixing the 6-of-6 tracker and cleared victory ribbons.' },
      { tag: 'Both', text: 'Mounted the live 3D Astrolabe and biome-mapped 2K panoramic horizons across every Spira Pilgrimage route, fork, and summary screen with real-time ambience crossfades and obsidian-gold glass cards.' },
      { tag: 'Both', text: 'Restored FFX-2 Gunner Yuna and Thief Rikku portraits across dossiers, Party Prep, Battle banners, and Results, upgraded Party Prep glass contrast, and fixed Guide and Move Advisor scroll edges.' },
      { tag: 'Both', text: 'Cleared all Frame-1 3D PBR texture upload warnings and reframed Bevelle Underground so White Mage Yuna stands clear of the FFX-2 HUD while lifting Dark Knight Rikku with a cool-silver rim.' },
      { tag: 'FFX', text: 'Prioritized Overdrive signature motions, added Fayth Summoning Glyph bursts when Aeons appear, and introduced a luminous emerald-gold AEON crystal HUD card.' },
    ],
  },
  {
    release: '95',
    date: '2026-12-02',
    lines: [
      { tag: 'Both', text: 'Hovering any of the 6 Flagship chapters in the 3D Atlas now swaps live 2K panoramic horizons behind the Astrolabe, crossfades chapter ambience live, and showcases fresh 2026 chapter plates.' },
      { tag: 'Both', text: 'Upgraded Lake Macalania with the 2026 Crystal Glass HUD, real-time ice shadows, and 3D status auras, boosted Bevelle Gullwings contrast, and smoothed all 6 Flagship 3D cutscene cameras.' },
      { tag: 'Both', text: 'Expanded FFX Turn Order to 6 slots with live turn-shift arrows, fixed active command truncation, added 3-tier FFX-2 ATB Chain escalation, and introduced theatrical Boss Phase-Shift Banners.' },
      { tag: 'Both', text: 'Fixed FFX-2 Gunner Yuna, Thief Rikku, and Seymour dialogue portraits, added Auron Reserve Counsel whispers at Lake Macalania, and refreshed Defeat screens with era-accurate glass and boss tips.' },
    ],
  },
  {
    release: '94',
    date: '2026-12-01',
    lines: [
      { tag: 'Both', text: 'Upgraded Bevelle Underground and Frozen Lake Macalania with 2K panoramic horizons and 1K PBR marble floors, unifying party lineups and dais materials across all 6 Flagship chapters.' },
      { tag: 'FFX-2', text: 'Authored dedicated Sensor quotes, bios, roles, signature skills, and counsel for all 14 Gullwings Dresspheres in the 3D Bestiary, plus era-accurate FFX-2 Gullwings battle callouts.' },
      { tag: 'Both', text: 'Replaced dark 2D status overlays with translucent 3D volumetric auras for all 8 statuses, synced all 6 Boss dossiers and Intro Sensor chips with live stats, and anchored studio rings.' },
      { tag: 'Both', text: 'Added procedural Kilika Bay ocean surf ambience synced live to the Music Sphere drawer across all 4 Title vistas, made Title footer hints context-aware, and cleared modal overlaps.' },
    ],
  },
  {
    release: '93',
    date: '2026-12-01',
    lines: [
      { tag: 'Both', text: 'Upgraded Zanarkand, Kilika Bay, Mt. Gagazet, Zanarkand Dome, Fahrenheit, and Dream\'s End with curved 2K painted panoramic horizons blended into 3D parallax skies and volumetric god-rays.' },
      { tag: 'Both', text: 'Upgraded arena floors with 1K seamless PBR stone, Gagazet snow, Dome marble, Kilika cedar, Fahrenheit titanium, and Dream\'s End molten-gold obsidian albedo, normal, and roughness maps.' },
      { tag: 'Both', text: 'Added hundreds of instanced 3D ruins, swaying twilight grass, Fayth fire braziers, shrine banners, floating Sending petals, and glacial boulders with deep chiaroscuro contrast at locked 60 FPS.' },
      { tag: 'Both', text: 'Replaced flat 2D battle spell overlays with soft 3D volumetric plasma ribbons, real-time impact lights illuminating PBR floors, and wet-cornea eye catchlights while keeping skin and cloth matte.' },
    ],
  },
  {
    release: '92',
    date: '2026-12-01',
    lines: [
      { tag: 'Both', text: 'Upgraded 3D Spira rendering to 16-bit HDR with screen-space GTAO, atmospheric haze, crisp SMAA, AgX-inspired 35mm highlight roll-off, and contrast-adaptive sharpening at 60 FPS.' },
      { tag: 'Both', text: 'Added real-time 2048px soft shadows across all 6 Flagship 3D arenas, cutscenes, Victory stage, and Bestiary with triplanar surface relief, volumetric skies, and drifting ground mist.' },
      { tag: 'Both', text: 'Upgraded character and boss shaders with subsurface skin warmth, velvet and silk cloth weave, anisotropic hair sheen, forged metallic reflections, and flowing water caustics in Brotherhood.' },
      { tag: 'FFX', text: 'Re-sculpted Kilika Bay with basalt ridges, cliff lights, Torii shrines, jetty, pagoda lanterns, and moonlit ocean waves, plus Zanarkand campfire flames, firelight shadows, and stadium skyline.' },
    ],
  },
  {
    release: '91',
    date: '2026-12-01',
    lines: [
      { tag: 'FFX', text: 'Visit Kilika Bay in the new live 3D Sending title vista—click the moonlit water or press Space to send spirit light skyward, and watch defeated bosses dissolve in a 3D Sending finale.' },
      { tag: 'FFX-2', text: 'Swap the FFX-2 Gullwings live across all 14 Dresspheres inside the 3D Spira Bestiary, complete with a luminous 3D Garment Grid prismatic ribbon vortex and dynamic role dossiers.' },
      { tag: 'Both', text: 'Inspect all 16 guardians, bosses, and Gullwings in the 3D Spira Bestiary under four live studio lighting moods: Crystal Studio, Zanarkand Sunset, Moonlit Macalania, and Kilika Sending.' },
      { tag: 'Both', text: 'Flagship 3D battles now open with a sweeping front-hemisphere boss reveal and Spiran title card, and reward decisive finishing blows with a classic OVERKILL! crest stamp.' },
      { tag: 'Both', text: 'Open the Spira Sphere Theater Music Sphere (M) from the Title or Atlas to play 27 Spira tracks with an audio-reactive Fayth spectrum halo, plus bespoke Sending chime and boss-intro horn SFX.' },
    ],
  },
  {
    release: '90',
    date: '2026-11-30',
    lines: [
      { tag: 'Both', text: 'Iconic FFX 3D glass-shatter transition now fractures and tumbles the viewport into crystalline shards when launching Flagship 3D battles.' },
      { tag: 'Both', text: 'Handcrafted 3D Aeon Overdrives and Boss Ultimates (Mega Flare, Diamond Dust, Hellfire, Energy Ray, Oblivion, Total Annihilation, Mega-Death) now leave lingering elemental floor battle scars.' },
      { tag: 'FFX-2', text: 'The FFX-2 Gullwings (Yuna Gunner, Rikku Thief, and Paine Warrior) join the 3D Spira Bestiary with full weapons and Sensor dossiers, and celebrate live in 3D on the Bevelle Victory dais.' },
      { tag: 'FFX-2', text: 'Changing Dresspheres mid-battle in Bevelle Underground now triggers a luminous 3D Garment Grid hex-ring and prismatic ribbon vortex around the hero.' },
      { tag: 'Both', text: 'Added subtle cinema Depth-of-Field bokeh during hero close-ups, Bestiary, and Overdrives, plus adaptive Boss-Crisis score escalation and bespoke glass-shatter, ultimate, and dressphere SFX.' },
    ],
  },
  {
    release: '89',
    date: '2026-11-30',
    lines: [
      { tag: 'Both', text: 'Natural matte filmic skin, cloth, hair, and organic boss shading across every 3D hero, boss, campfire vigil, Bestiary, and Victory stage while keeping metallic armor and Brotherhood crisp.' },
      { tag: 'Both', text: 'Widened battlefield staging across all Flagship 3D arenas so party heroes and bosses face off across an open battleground with clear sightlines and room for melee sprints.' },
      { tag: 'FFX', text: 'Rebuilt 3D battle camera choreography for neutral framing, melee tracking, front-3/4 spell casts, heroic low-angle Aeon Summons, clamped front-arc Overdrives, telegraphs, and smooth returns to idle.' },
      { tag: 'FFX', text: 'Upgraded Overdrive activation visuals to a clear Fresnel rim aura with twin orbital energy rings and rising sparks that keep heroes clearly visible throughout the strike.' },
    ],
  },
  {
    release: '88',
    date: '2026-11-30',
    lines: [
      { tag: 'FFX', text: 'Click any guardian or planted weapon around the 3D Zanarkand Ruins campfire for a smooth close-up camera, golden Sending aura, and personal campfire reflection.' },
      { tag: 'Both', text: 'Open the new 3D Spira Bestiary from the Atlas to spin, zoom, and animate all six flagship bosses and seven guardians alongside tactical Sensor lore.' },
      { tag: 'Both', text: '3D battles now feature dynamic callout ribbons and tactical targeting halos, while the Results screen celebrates your win over a live 3D Victory stage.' },
      { tag: 'Both', text: 'Upgraded cinema optics add volumetric sun and hearth light shafts, intense Boss Crisis and slow-motion framing, and richer weather across all six Spira biomes.' },
      { tag: 'Both', text: 'Real-time adaptive ambient soundscapes now crossfade smoothly across every Spira vista and arena, paired with a cinematic bullet-time audio sweep on finishing blows.' },
    ],
  },
  {
    release: '87',
    date: '2026-11-30',
    lines: [
      { tag: 'FFX', text: 'All seven FFX guardians now gather around the live 3D Zanarkand Ruins campfire, loading in parallel for faster arrival alongside Brotherhood, Auron’s katana, Yuna’s staff, and Wakka’s blitzball.' },
      { tag: 'FFX', text: 'Tidus and Yuna now stand together on the crystal mirror ice of Frozen Lake Macalania with live upside-down reflections, while Evrae soars and banks overhead above the sunlit Fahrenheit airship.' },
      { tag: 'Both', text: 'Pause any 3D battle and press F to enter borderless 360-degree 3D Photo Mode with full orbital camera drag, scroll-wheel dolly zoom, and R reset.' },
      { tag: 'Both', text: 'Party Prep now runs over a live rotating 3D Spira Sphere Grid constellation and biome sky that sends glowing AP energy ripples across the grid whenever you switch tabs.' },
      { tag: 'FFX', text: 'As bosses weaken into crisis, arena pyreflies surge faster and shine brighter while lethal finishing blows trigger dramatic 3D bullet-time slow-motion with a Sending shockwave.' },
    ],
  },
  {
    release: '86',
    date: '2026-11-30',
    lines: [
      { tag: 'FFX', text: 'Tidus, Yuna, and Auron now stand quiet vigil around the live 3D Zanarkand Ruins campfire beside Brotherhood, Auron’s katana, Yuna’s Besaid staff, and Wakka’s blitzball under rising heat shimmer.' },
      { tag: 'Both', text: 'Press H on the title screen to enter borderless 3D Cinema View, click and drag to orbit around the campfire or vista, and sweep the pointer to swirl Spira pyreflies in a Sending vortex.' },
      { tag: 'Both', text: 'The Spira 3D Atlas now runs over a live rotating 3D Sphere Grid constellation with glowing Fayth astrolabe rings, six biome memory spheres, and automatic background stage pre-warming.' },
      { tag: 'FFX', text: 'Spells, Aeon summons, Overdrives, and heavy strikes now trigger world-reactive dynamic arena lighting, dramatic Fayth eclipses, and expanding 3D shockwave rings across the stage floor.' },
      { tag: 'Both', text: 'Upgraded 3D cinema optics add 35mm highlight halation and kinetic radial edge focus on heavy impacts, while 3D cutscenes hold smoothly until their full arena streams in.' },
    ],
  },
  {
    release: '85',
    date: '2026-11-30',
    lines: [
      { tag: 'FFX', text: 'All five 3D Spira arenas and the Zanarkand campfire now feature remastered 4x physically based stone, metal, snow, and ruin surface detail with real micro-relief and mineral shimmer.' },
      { tag: 'FFX', text: 'The Zanarkand Ruins campfire now casts live flickering firelight shadows across Brotherhood’s flowing cerulean water blade, Auron’s katana, Yuna’s Besaid staff, and Wakka’s blitzball.' },
      { tag: 'FFX', text: 'Frozen Lake Macalania now frames Macalania Temple against high-resolution sculpted alpine snow peaks lit by emerald aurora rim glow.' },
      { tag: 'Both', text: 'Every hero and boss gains anisotropic silk and hair highlights, melee strikes carve luminous plasma slash ribbons, and 3D cutscenes finish loading their stage before opening.' },
      { tag: 'FFX-2', text: 'Bevelle Underground adds warm studio key lighting for Yuna, Rikku, and Paine beside Dark Bahamut and refreshes all six 3D chapter atlas vistas.' },
    ],
  },
  {
    release: '84',
    date: '2026-11-30',
    lines: [
      { tag: 'Both', text: 'Every 3D arena and vista now breathes with bespoke Spira atmosphere: roaring clouds behind the Fahrenheit, Gagazet blizzards, Zanarkand cathedral god-rays, aurora curtains, and Farplane caustics.' },
      { tag: 'FFX', text: 'Dream’s End adds flowing Fayth energy streams between the Yu Pagodas and Braska’s Final Aeon, and the Zanarkand Ruins campfire swirls with rising Sending pyreflies.' },
      { tag: 'Both', text: 'Upgraded cinema optics add smooth anamorphic specular sheen, velvet fabric and hair grazing bounce on every fighter, star-cross bokeh pyreflies, and responsive combat impact pulses.' },
      { tag: 'Both', text: 'The Title Screen adopts borderless floating Final Fantasy typography over the live 3D campfire, paired with translucent Liquid Spiran Crystal battle chrome and refreshed 3D atlas vistas.' },
      { tag: 'FFX-2', text: 'Bevelle Underground gains cathedral prism shafts and rotating Gullwings Garment Grid light halos above Bahamut.' },
    ],
  },
  {
    release: '83',
    date: '2026-11-30',
    lines: [
      { tag: 'FFX', text: 'Frozen Lake Macalania now renders with authentic high-definition Wendigo, Guado Guardians, party heroes, weapons, and Aeons reflected live in the mirror ice under ACES Filmic lighting.' },
      { tag: 'FFX', text: 'Wendigo and the Guado Guardians receive new 3D studio turn-order portraits and a refreshed Lake Macalania atlas vista.' },
      { tag: 'FFX', text: 'Mt. Gagazet, the Fahrenheit, Zanarkand Dome, Dream’s End, and 3D cutscenes now frame all three party members clear of the command menu and dialogue box.' },
      { tag: 'Both', text: 'Party Prep tightens spacing on compact desktop windows so chapter tips and boss snapshots fit cleanly without clipping.' },
      { tag: 'FFX-2', text: 'Bevelle Underground now loads its shipped 3D cast and Bahamut directly without unnecessary fallback requests.' },
    ],
  },
  {
    release: '82',
    date: '2026-11-29',
    lines: [
      { tag: 'FFX', text: 'All seven party heroes, their signature weapons, and summon Aeons now render with authentic high-definition Spira 3D models and battle animations.' },
      { tag: 'FFX', text: 'Braska’s Final Aeon, Lady Yunalesca, Seymour Flux, Evrae, Bahamut, Anima, and the Yu Pagodas now use remastered high-detail 3D models with full PBR textures.' },
      { tag: 'FFX', text: 'The title campfire, Mt. Gagazet, the Fahrenheit, Zanarkand Dome, and Dream’s End now run on authentic Spira 3D stage geometry with true scale and framing.' },
      { tag: 'Both', text: 'Every 3D title vista, cutscene, and battle now uses ACES Filmic tone mapping, balanced sky lighting, and real-time dynamic character shadows.' },
      { tag: 'Both', text: 'All eighteen character, Aeon, and boss portraits and all six chapter atlas vistas have been re-rendered in the upgraded 3D engine.' },
    ],
  },
  {
    release: '81',
    date: '2026-11-28',
    lines: [
      { tag: 'Both', text: 'The title screen opens on a live 3D Zanarkand Ruins campfire overlooking the ruined skyline; press T to cycle to Lake Macalania and the Fahrenheit.' },
      { tag: 'Both', text: 'Chapter select now opens as the Spira 3D Atlas with real in-engine 3D vistas, a live sky backdrop, and unified 3D cutscenes across all six flagship battles.' },
      { tag: 'FFX', text: 'Mt. Gagazet, the Fahrenheit, Zanarkand Dome, and Dream’s End now run on bespoke 3D arenas with planar water and obsidian reflections, skies, and Fayth glyphs.' },
      { tag: 'FFX', text: 'Melee heroes sprint across the 3D stage to strike with impact recoil and vault back to formation, while spells and status effects project live 3D projectiles and rings.' },
      { tag: 'FFX', text: 'Braska’s Final Aeon and Lady Yunalesca are rebuilt with new high-detail 3D models and animations, and every boss and hero gains painterly PBR lighting and refreshed 3D portraits.' },
      { tag: 'FFX-2', text: 'Bevelle Underground now surrounds dressphere swaps with swirling Garment Grid ribbons and Spiran casting glyphs alongside the 3D Gullwings and Bahamut.' },
    ],
  },
  {
    release: '80',
    date: '2026-11-10',
    lines: [
      { tag: 'Both', text: 'On a 1600 by 900 window, the party prep card now grows a line when a chapter title wraps to two, so Sin’s Fins and Core (Chapter XVII) shows its photo row whole; smaller windows still cut it.' },
      { tag: 'FFX-2', text: 'A character below Level 20 now has lower stats than one at Level 20, as it should; no chapter on the board has one, so nothing plays differently.' },
      { tag: 'FFX', text: 'Behind the scenes, a battle script can now answer after the attacker’s turn ends; no fight on the chapter board uses this, so nothing plays differently.' },
    ],
  },
  {
    release: '79',
    date: '2026-11-09',
    lines: [
      { tag: 'Both', text: 'A boss card no longer asks for a painting the game does not have; before, a boss without one made the page request a missing file each time its card came up.' },
      { tag: 'FFX-2', text: 'Mythril Bangle, the item Vegnagun’s Leg drops in Chapter V, now has an item entry of its own behind it; what drops and what the results page shows are unchanged.' },
      { tag: 'FFX', text: 'A battle script can now switch counter-attacks off for its own fight; no fight on the chapter board does, so nothing plays differently there.' },
    ],
  },
  {
    release: '78',
    date: '2026-11-08',
    lines: [
      { tag: 'FFX', text: 'After the Mirror Aeons, the results page now shows the Sphere Level the combined AP buys, with the leftover on the bar, instead of a bar filled past its end.' },
      { tag: 'Both', text: 'The results page’s gil, AP and EXP counts roll up as before; each now also keeps the amount it settles on, so a count caught mid-roll can be checked against what was paid.' },
      { tag: 'FFX', text: 'A rare rule fix for moves that hit several times (a repeated Threaten, a Nul spent and landed again); no move in the chapters today reaches it, so nothing plays differently.' },
    ],
  },
  {
    release: '77',
    date: '2026-11-07',
    lines: [
      { tag: 'FFX', text: 'The aiming marker is now the game’s own cone in the Ink and Gold finish, where a pointing glove used to be.' },
      { tag: 'Both', text: 'A character’s portrait no longer slams in at the start of every turn; it now shows on a big move (an Overdrive, an aeon, a special dressphere or a finisher) and names it.' },
      { tag: 'FFX', text: 'In Chapter I, Tidus is now drawn as a cut-out of his painting that bends at the joints, so his poses move into each other instead of cross-fading.' },
      { tag: 'FFX-2', text: 'In Chapter IV, Rikku’s Dark Knight is drawn the same way, and her casting pose now holds her head a little higher.' },
      { tag: 'Both', text: 'Add ?marker=hand, ?portraits=turns or ?partyrigs=off to the address to bring back the glove, the turn portraits or the painted figures.' },
    ],
  },
  {
    release: '76',
    date: '2026-11-06',
    lines: [
      { tag: 'Both', text: 'Leaving a fight now frees the graphics memory its fighters’ contact shadows used; before, that memory stayed behind after every battle.' },
      { tag: 'FFX', text: 'Retrying a Final Fantasy X chapter again and again no longer adds that leftover shadow memory with each try.' },
      { tag: 'FFX-2', text: 'The same in Final Fantasy X-2: retrying a chapter no longer adds that leftover shadow memory with each try.' },
    ],
  },
  {
    release: '75',
    date: '2026-11-06',
    lines: [
      { tag: 'FFX', text: 'Chapter XII’s enemy-move card no longer prints a damage range backwards (it showed 4,132-2,333 for Seymour Omnis’s spells); it now reads low to high and keeps one target across the range.' },
      { tag: 'FFX-2', text: 'Rikku as an Alchemist no longer shows a greyed-out Mix in the command menu while Mix cannot be used.' },
      { tag: 'FFX', text: 'On a desktop-sized window the party prep card’s tip is a shorter form of the same words for Seymour Natus, Seymour Omnis, Isaaru and the Mirror Aeons, so it is not cut off mid-line at 1600 x 900.' },
      { tag: 'FFX-2', text: 'The same shorter tip on the prep card for the Fallen Aeons, Trema and the Den of Woe.' },
    ],
  },
  {
    release: '74',
    date: '2026-11-03',
    lines: [
      { tag: 'FFX', text: 'Sin’s Fins and Core (Chapter XVII) gets the presentation of Chapter I: the new hit look, glass numbers, fighter motion, effects and sound. Its battle screen stays as it was.' },
      { tag: 'FFX', text: 'Lulu’s head now stays the same size from pose to pose; it no longer swells when she casts or shrinks when she is knocked out.' },
      { tag: 'FFX', text: 'Chapter XII’s Sensor card now steps off the target flag at more cursor positions than before.' },
      { tag: 'Both', text: 'A revived fighter now rises through a longer, even blend from the lying figure to the standing one, so it no longer jumps.' },
    ],
  },
  {
    release: '73',
    date: '2026-11-02',
    lines: [
      { tag: 'Both', text: 'Fast-forward now keeps each attacker’s run-up and walk back at normal length, so fighters glide instead of jumping across the stage; a fast attack is about twice as quick as normal, not three times.' },
      { tag: 'FFX', text: 'Sin’s face (Chapter XVIII) gets the presentation of Chapter I: the new hit look and the lighter battle screen. Its boss card and camera stay as before.' },
      { tag: 'FFX', text: 'Wakka’s and Lulu’s walk back after an attack is spread over more frames, so they no longer snap home.' },
      { tag: 'Both', text: 'On a phone the wait before a fight is shorter again: on a slow connection Chapter I now waits about 5 seconds and Chapter IV about 12.' },
      { tag: 'FFX-2', text: 'On a slow phone connection, Bahamut’s first moves in Chapter IV can show his resting pose for a few seconds.' },
    ],
  },
  {
    release: '72',
    date: '2026-11-01',
    lines: [
      { tag: 'FFX', text: 'Yojimbo (Chapter IX) and Seymour Omnis (Chapter XII) get the presentation of Chapter I again: the new hit look, the boss card and the quiet ending, and Yojimbo also the lighter battle screen.' },
      { tag: 'FFX', text: 'Omnis keeps the older battle screen for now, because the target flag can still sit over the advice card.' },
      { tag: 'FFX', text: 'Braska’s Final Aeon (Chapter III) plays the real attack motion again, with Tidus’s leap home sized to how big he is drawn.' },
      { tag: 'FFX-2', text: 'The Road to the Farplane (Chapter XI) plays a darker night sky, so the spire’s burst of light shines instead of washing out the screen.' },
      { tag: 'Both', text: 'A knocked-out figure now slides to where it lies instead of jumping there.' },
    ],
  },
  {
    release: '71',
    date: '2026-11-01',
    lines: [
      { tag: 'FFX', text: 'Chapter VIII and the Mirror Aeons chapter get the presentation of Chapter I: the lighter battle screen, the new hit look and the quiet ending.' },
      { tag: 'FFX-2', text: 'Chapters V, XI and XVI get the presentation of Chapter IV: the lighter battle screen, the new hit look, the boss card and the quiet ending.' },
      { tag: 'Both', text: 'Evrae in FFX and Chapters V and XI in FFX-2 keep their older sky for now, until a lighter look is picked.' },
      { tag: 'FFX', text: 'Chapters III, VIII and the Mirror Aeons chapter keep the older attack motion for now, because the new one made figures hop too far there.' },
      { tag: 'FFX', text: 'Chapters IX, XII, XVII and XVIII (Sin’s face) keep the older look for now; in Sin’s face figures still hopped too far after a hit.' },
    ],
  },
  {
    release: '70',
    date: '2026-10-31',
    lines: [
      { tag: 'FFX', text: 'Chapters II, III, VII, X and XIV get the presentation of Chapter I: the lighter battle screen, the new hit look, the boss card and the quiet ending.' },
      { tag: 'FFX-2', text: 'Chapters XIII and XV get the presentation of Chapter IV: the lighter battle screen, the new hit look, the boss card and the quiet ending.' },
      { tag: 'FFX', text: 'Each of those five rooms is lit on its own, from the dome’s lavender cone of light to the red lamps of the Via Purifico.' },
      { tag: 'Both', text: 'Chapters IX and XII in FFX and V and XI in FFX-2 keep the older look for now.' },
    ],
  },
  {
    release: '69',
    date: '2026-10-30',
    lines: [
      { tag: 'FFX', text: 'A revived figure no longer pops sideways as it stands back up.' },
      { tag: 'Both', text: 'On a phone the wait before a fight is shorter: on a slow connection about 7 seconds in Chapter I and 19 in Chapter IV.' },
      { tag: 'FFX', text: 'Evrae’s fight changes pose more cleanly, like the other fights: hits and spells cut instead of blending see-through.' },
      { tag: 'FFX-2', text: 'Chapter VI gets the presentation of Chapters I and IV: the lighter battle screen, the new hit look, the boss card and the quiet ending.' },
    ],
  },
  {
    release: '68',
    date: '2026-10-29',
    lines: [
      { tag: 'Both', text: 'Figures change pose more cleanly: 13 more chapters now cut on a hit, a spell or a toss instead of blending see-through, and a revived figure no longer jumps sideways on its first frame.' },
      { tag: 'FFX-2', text: 'Paine and Rikku in the Warrior dress keep their standing painting through a strike’s wind-up, the run-in flows into the dash, and the ATB bars and Trigger Happy move smoothly.' },
      { tag: 'FFX', text: 'The turn-order list slides each name to its new place, and an aeon now arrives with a crouch, a leap and a landing.' },
      { tag: 'Both', text: 'Tab, Shift+Tab and Enter work on the title, the chapter list and the party screen like on any page, battle text grows with TEXT SIZE, and the first fight’s menu waits for less to load.' },
      { tag: 'FFX-2', text: 'Leaving a battle now frees its screen, so memory no longer climbs a little more on every visit.' },
    ],
  },
  {
    release: '67',
    date: '2026-10-28',
    lines: [
      { tag: 'Both', text: 'In Chapters I and IV a turn now starts on the figure’s standing painting, and ready shows only as an attack winds up; a change of painting with a cause on screen now cuts inside the smear.' },
      { tag: 'Both', text: 'Strikes and spells in Chapters I and IV follow the real game’s own animation, a struck figure in any chapter is knocked back and springs home, and Seymour Flux and Bahamut fall in one motion.' },
      { tag: 'FFX-2', text: 'In Chapter IV the girls now run in at an even speed and start the strike as they brake, so there is no stand before the lunge and each attack is a little shorter.' },
      { tag: 'FFX', text: 'After a lost fight in Chapter I, the second and later attempts open hurried, with a short boss card and no long camera sweep or boss reveal.' },
      { tag: 'Both', text: 'The defeat card now names what felled you at any battle speed, its second button says CHAPTER SELECT, and on a phone the enemy’s move line is at most two lines.' },
    ],
  },
  {
    release: '66',
    date: '2026-10-28',
    lines: [
      { tag: 'Both', text: 'The first time a figure shows a pose, such as an aeon arriving, an item throw or a party swap, the picture no longer stops for a moment while its painting is read.' },
      { tag: 'Both', text: 'Every wait in a fight now counts in the screen’s own frames, so a fight keeps the same time at 60, 120 and 144 Hz and stops cleanly when you pause or hide the window.' },
      { tag: 'Both', text: 'A knocked-out figure’s thud, squash and ground shake now land on the very frame its body reaches the ground, not a beat later.' },
      { tag: 'Both', text: 'The tails, manes and sashes on Seymour Flux and Bahamut now move the same on a 60, 120 or 144 Hz screen.' },
      { tag: 'FFX-2', text: 'A girl who casts a spell or uses an item from her menu now goes straight from ready to the spell, without a see-through blink to idle in between.' },
    ],
  },
  {
    release: '65',
    date: '2026-10-27',
    lines: [
      { tag: 'Both', text: 'On a 120 or 144 Hz screen the camera shake and the ink-and-paper flash on a big hit now keep the same time as on a 60 Hz one, in every chapter.' },
      { tag: 'Both', text: 'Starting a fight is smoother: the boss card no longer waits out a second full hold after a long load, and the party and bars go down under it instead of vanishing as it fades.' },
      { tag: 'FFX-2', text: 'A girl who attacks from her menu now holds her ready stance into the attack instead of dropping to idle for a blink and coming back.' },
    ],
  },
  {
    release: '64',
    date: '2026-10-25',
    lines: [
      { tag: 'Both', text: 'The first battle menu opens on less: the strategy guide and the enemy-move read-out wait behind Intel (G, or X on a pad), and the first-time teaching cards no longer cover the fight.' },
      { tag: 'Both', text: 'While someone acts, what Intel opened slides away, so only the boss bar, the party and the damage number stay on screen.' },
      { tag: 'FFX-2', text: 'In Chapter IV the second boss bar is gone: one bar over Bahamut, with its numbers and Scan hint behind Intel.' },
      { tag: 'Both', text: 'The dark wash behind a spell now covers the whole screen, so Curse, Mega Flare’s charge and Chapter I’s bigger spells no longer leave a hard dark edge across the picture.' },
    ],
  },
  {
    release: '63',
    date: '2026-10-24',
    lines: [
      { tag: 'Both', text: 'Chapters I and IV now open with the whole new battle look on their own: a cleaner screen whose text steps aside while someone acts, a directed camera, and a staged moment for the big finishers.' },
      { tag: 'Both', text: 'Moves have wind-up, a quick smear and a settle, big hits hold the screen for a beat, damage numbers are gold and never print over each other, and every blow sounds layered.' },
      { tag: 'Both', text: 'The music ducks just before a big blow, menus have a new family of sounds, and the fight prepares itself behind the title so it starts with fewer hitches.' },
      { tag: 'FFX', text: 'In Chapter I the party speaks in battle, Total Annihilation holds its breath, Overdrives open with their own camera, Seymour Flux has a cleaner edge, and Yuna and Kimahri have repainted poses.' },
      { tag: 'FFX-2', text: 'In Chapter IV Mega Flare holds its breath, a Change gets a readable name plate, the camera follows the girls, Bahamut has a cleaner edge, and Rikku and Paine have repainted poses.' },
      { tag: 'Both', text: 'In the booth demo the end card says Press any button, the attract card waits for a controller, and a picker nobody touches for a minute goes back to the title.' },
    ],
  },
  {
    release: '62',
    date: '2026-10-22',
    lines: [
      { tag: 'Both', text: 'A gamepad’s A or Start now ends the opening camera sweep before a fight, the way Enter does; the booth demo prepares both fights while you choose.' },
      { tag: 'FFX-2', text: 'In Chapter IV the Bevelle cathedral comes alive (drifting dust, flickering lamps, ripples on the floor when someone is hit) and Mega Flare lands harder.' },
      { tag: 'FFX', text: 'Auron’s first tip now matches the fight: Chapter I keeps its warning, the chapters where your party moves first say so, and the others show none.' },
    ],
  },
  {
    release: '61',
    date: '2026-10-21',
    lines: [
      { tag: 'Both', text: 'The title screen opens on The Echo, and T (or Y on a pad) switches to the Farplane painting; your choice is kept.' },
      { tag: 'Both', text: 'OPTIONS has a Visual Style row: HD-2D for the new look in Chapters I and IV, or Classic for the plain paintings.' },
      { tag: 'Both', text: 'Gamepad play is smoother: menus step one way at a time, and the key hints show your own pad’s buttons.' },
      { tag: 'FFX', text: 'Chapter I’s mountain has gusts of wind, moonlight glittering on the ice and low mist; Seymour Flux is lit by the room, and Auron’s first tip is corrected.' },
      { tag: 'FFX-2', text: 'Bahamut is lit by the room too, and the results after his fight are calmer.' },
    ],
  },
  {
    release: '60',
    date: '2026-10-20',
    lines: [
      { tag: 'FFX', text: 'Chapter I has a new look: a soft backdrop with shafts of light and drifting motes, and fighters lit and grounded by the room.' },
      { tag: 'FFX-2', text: 'Chapter IV has the same look, with a gleaming floor that reflects the fighters and embers rising from the lamps.' },
      { tag: 'Both', text: 'Poses blend more smoothly, figures breathe while they wait, and every hit holds and shakes the harder it lands.' },
      { tag: 'FFX-2', text: 'Bahamut is now drawn as a jointed figure, and a skill aimed at a foe who falls first now picks another foe, never one of the girls.' },
      { tag: 'FFX', text: 'Seymour Flux is now drawn as a jointed figure, and in Chapter XIV the move advisor follows the chapter’s own plan.' },
    ],
  },
  {
    release: '59',
    date: '2026-10-19',
    lines: [
      { tag: 'FFX', text: 'Kimahri is back to his hand-painted poses while we rework his animation.' },
      { tag: 'FFX', text: 'Using an item on an ally now tosses a glowing green orb to them, and on yourself shows a green glow, as the game draws it.' },
      { tag: 'FFX-2', text: 'Items now show a quick white-blue sparkle.' },
      { tag: 'Both', text: 'The other jointed figures are unchanged: Lulu, Ifrit and Pterya in FFX, and Valefor in both games.' },
    ],
  },
  {
    release: '58',
    date: '2026-10-19',
    lines: [
      { tag: 'FFX', text: 'Ifrit now animates as one jointed figure, in Braska’s last fight and wherever you summon him.' },
      { tag: 'FFX', text: 'Pterya, Isaaru’s aeon in Chapter XIV, is drawn the same way.' },
      { tag: 'FFX', text: 'Neither shrinks when knocked out any more.' },
    ],
  },
  {
    release: '57',
    date: '2026-10-19',
    lines: [
      { tag: 'Both', text: 'Valefor now animates as one jointed figure and no longer shrinks when knocked out.' },
      { tag: 'FFX', text: 'IMMUNE now shows when a status move is resisted completely, as with Slow on Seymour Flux or Shell on a Yu Pagoda.' },
      { tag: 'FFX', text: 'Releases 55 and 56 said this already worked; it showed MISS until now.' },
    ],
  },
  {
    release: '56',
    date: '2026-10-19',
    lines: [
      { tag: 'FFX-2', text: 'Actions now take the time their own animation takes, so bosses act less often between your turns and several fights, Trema and Angra Mainyu among them, get easier.' },
      { tag: 'FFX-2', text: 'The Den of Woe guide and tip now have you start the Hero Drinks once Nooj is down to about half his health, so a girl is Invincible when his Lightfall lands.' },
      { tag: 'FFX', text: 'Yuna’s Grand Summon works with a finger on a phone: tap an aeon to choose it, tap the title to go back, and a greyed aeon shakes.' },
      { tag: 'FFX', text: 'An aeon’s Defend no longer prints IMMUNE over your own aeon; a status move a foe resists completely still says IMMUNE.' },
      { tag: 'FFX', text: 'Yuna’s Overdrive row now reads “Open the Overdrive menu.” where it used to say “Timed input”.' },
    ],
  },
  {
    release: '55',
    date: '2026-10-18',
    lines: [
      { tag: 'Both', text: 'A second title screen, The Echo, can be chosen on the PRESENTATION page in OPTIONS, with two more chapter select tracks; the Farplane screen and track B stay the defaults.' },
      { tag: 'Both', text: 'The title screen has a CHANGELOG entry (key L) with a note for each release, and it shows the build number.' },
      { tag: 'FFX', text: 'Tidus, Yuna and Auron speak in the FFX chapters, with VOICE and VOICE-OVER rows in OPTIONS.' },
      { tag: 'FFX', text: 'Kimahri and Lulu are drawn as jointed figures that move from pose to pose, instead of swapping between paintings.' },
      { tag: 'FFX', text: 'The command menu follows the game more closely: rows grey where the game greys them, one-entry lists open, and a cure starts on the caster.' },
      { tag: 'FFX', text: 'Chapter III’s later fights lose the aeons Yu Yevon has taken, and Grand Summon no longer lets you pick a knocked-out aeon.' },
    ],
  },
  {
    release: '54',
    date: '2026-10-18',
    lines: [
      { tag: 'FFX', text: 'Bosses use the game’s own records: Seymour Flux cannot be Slowed, Evrae can be Doomed, and the Yu Pagodas are immune to Shell, Protect, Reflect and the Nul spells.' },
      { tag: 'FFX', text: 'Lulu’s Doublecast is two separate choices at the menu, a spell and its target each time, and each cast pays its own cost.' },
      { tag: 'FFX', text: 'Chapter XIV: in Isaaru’s three aeon duels Defend is off and Yuna’s menu is Summon and Grand Summon only, as in the game.' },
      { tag: 'FFX', text: 'The Isaaru strategy guide says what Yuna’s menu is in those duels.' },
    ],
  },
  {
    release: '53',
    date: '2026-10-17',
    lines: [
      { tag: 'Both', text: 'One rule now sizes every standing pose, so a figure keeps its size when it changes pose; FFX-2’s dresspheres change most.' },
      { tag: 'Both', text: 'A strike starts more gently, and a slow frame is a slow frame, so a pose swap jerks the figure less.' },
      { tag: 'Both', text: 'The battle-start card waits for the camera’s framing, so the first menu no longer opens over a figure still being resized.' },
      { tag: 'FFX', text: 'An action that hits several targets lands hit by hit in the game’s own order.' },
      { tag: 'FFX-2', text: 'A chain lasts as long as the target’s own flinch, so the window differs from body to body.' },
      { tag: 'FFX-2', text: 'Chapter VI: the later acts open like fresh fights, as in the game.' },
    ],
  },
  {
    release: '52',
    date: '2026-10-17',
    lines: [
      { tag: 'Both', text: 'A painting nobody checked is no longer drawn: the figure shows the next pose down instead of swapping to one the engine cannot place.' },
      { tag: 'Both', text: 'A pose change in the middle of a fade no longer drops a painting that still shows, which had left a hole in the figure and a step of the head.' },
      { tag: 'Both', text: '36 painted figures, among them Valefor, Ixion, Paragon, Sin and its fins, now carry the measurements the pose checks need.' },
      { tag: 'FFX-2', text: 'Five Lady Luck poses stand on the floor at their true height.' },
    ],
  },
  {
    release: '51',
    date: '2026-10-17',
    lines: [
      { tag: 'FFX', text: 'The Overdrive minigames are the game’s own: Swordplay’s marker moves in whole steps and its gold zone is the game’s narrower one.' },
      { tag: 'FFX', text: 'Counterattack, Evade and Counter and Magic Counter answer a hit the way the game decides it.' },
      { tag: 'FFX', text: 'What a boss leaves behind (gil, AP and loot) is the game’s own roll, paid the moment it falls.' },
      { tag: 'FFX-2', text: 'Rewards arrive the moment a monster falls, not when the battle is won.' },
      { tag: 'FFX-2', text: 'A Confused girl acts on her own, picking from what a Confused girl may do.' },
      { tag: 'FFX-2', text: 'The 44 Garment Grids follow the game, and the Alchemist’s Mix row is greyed until its item picker exists.' },
    ],
  },
  {
    release: '50.1',
    date: '2026-10-16',
    lines: [
      { tag: 'FFX', text: 'A hurt Lulu is no longer drawn at two thirds of her height in any chapter.' },
      { tag: 'FFX', text: 'Lulu’s low-HP slouch is drawn at her true height too.' },
      { tag: 'Both', text: 'Nothing else changed in the regular chapters: the fights play exactly as they did.' },
    ],
  },
  {
    release: '50',
    date: '2026-10-16',
    lines: [
      { tag: 'FFX', text: 'Battles start the way the game’s do: every battle spends the game’s start-up roll, and the opening shuffle in Chapters VII and XII follows the game.' },
      { tag: 'FFX-2', text: 'An item leaves the bag the moment a girl picks it, so two girls can no longer both take the last Phoenix Down.' },
      { tag: 'FFX-2', text: 'While the last spells of a fight finish, the screen says so and the command window closes on the last blow.' },
      { tag: 'FFX-2', text: 'The greyed White Magic row under Itchy says why, and Osmose reads “MP damage”.' },
      { tag: 'FFX-2', text: 'At phone width the enemy header no longer prints names over each other, as Vegnagun’s Bulwarks and Redoubts did.' },
    ],
  },
  {
    release: '48',
    date: '2026-10-14',
    lines: [
      { tag: 'FFX', text: 'Rikku’s Mix works the way the game’s does: any two items make something.' },
      { tag: 'FFX-2', text: 'The girls’ automatic abilities work the way the game’s do, and the battle menu follows the game’s own rules.' },
      { tag: 'FFX-2', text: 'The Silence card says no spells, Dances or Songs, and the move text reads the game’s own rows (MP damage, Osmose, Delta Attack).' },
      { tag: 'FFX-2', text: 'While a girl is Itchy on a desktop, the greyed Attack, Skill and Item keep their names.' },
    ],
  },
  {
    release: '47',
    date: '2026-10-14',
    lines: [
      { tag: 'Both', text: 'A new ACCESSIBILITY tab in the pause menu, right after OPTIONS, holds TEXT SIZE and four more rows.' },
      { tag: 'Both', text: 'REDUCE FLASHES softens 22 flashing effects to about a third of their strength.' },
      { tag: 'Both', text: 'COLOUR VISION (red-green or blue-yellow) changes only the four things that blur together.' },
      { tag: 'FFX', text: 'The command rules follow the game’s own checks: Silence cuts off White and Black Magic, and a Silenced Yuna can still summon.' },
      { tag: 'FFX-2', text: 'Rikku’s eight brighter dresspheres are brought down to Yuna’s colour level, her hair kept golden.' },
      { tag: 'Both', text: 'The small files that sit beside the paintings on the site are cut to what the game reads, so pages load less.' },
    ],
  },
  {
    release: '46',
    date: '2026-10-14',
    lines: [
      { tag: 'Both', text: '29 more of the games’ everyday sounds are recorded originals, each within 1.5 dB of the sound it replaces.' },
      { tag: 'FFX-2', text: 'Chapter IV’s quiet victory tune stops when you press Continue after the tally.' },
      { tag: 'Both', text: 'The victory tunes of both games and of Chapter IV loop without a breath.' },
      { tag: 'FFX-2', text: 'An ordinary enemy’s defeat plays the recorded sound it has.' },
      { tag: 'Both', text: 'On a phone, the party prep page’s small coloured text uses four approved shades.' },
    ],
  },
  {
    release: '45',
    date: '2026-10-13',
    lines: [
      { tag: 'Both', text: '27 more music tracks made with ElevenLabs join or replace the score, and the results screen has its own victory intro and loop.' },
      { tag: 'Both', text: '18 more of the games’ everyday sounds are recorded originals.' },
      { tag: 'Both', text: 'On a phone, the first-run guide’s arrow no longer prints over the MORE BELOW cue.' },
      { tag: 'FFX-2', text: 'Chapter XIII: Paragon’s size step lands before the figure is on screen.' },
    ],
  },
  {
    release: '44',
    date: '2026-10-13',
    lines: [
      { tag: 'Both', text: 'Bosses and aeons arrive as pyreflies gathering, instead of appearing whole in one frame.' },
      { tag: 'Both', text: 'On a phone, party prep is one long page with a pinned tab bar and sections that fold.' },
      { tag: 'FFX-2', text: 'Chapter XIII: the move advisor puts the chapter’s own line on top.' },
      { tag: 'Both', text: 'The chapter board loads small copies of the pictures in its strips first, so it opens with far less to download.' },
    ],
  },
  {
    release: '43',
    date: '2026-10-13',
    lines: [
      { tag: 'Both', text: 'A chapter’s scene, boss and victory music is fetched when you confirm its card and held until it plays.' },
      { tag: 'Both', text: 'Text on party prep, results and the Sensor chips is never smaller than 14 pixels.' },
      { tag: 'FFX', text: 'Evrae and Sin’s fins no longer snap between pictures when they charge.' },
      { tag: 'FFX', text: 'A status that the knock-out wipes in the same action that landed it plays no flash, cue or message of its own.' },
    ],
  },
  {
    release: '42',
    date: '2026-10-12',
    lines: [
      { tag: 'FFX-2', text: 'Fights keep time the way the game does: its clock, the three ATB speeds, each command’s own recovery and the game’s cast times.' },
      { tag: 'FFX-2', text: 'Bahamut, Vegnagun and Shuyin fight by the game’s own scripts, and Bahamut’s Mega Flare counts 5 to 1 whatever Slow or Haste do.' },
      { tag: 'FFX-2', text: 'Chapters VI, XV and XVI follow the game’s scripts for the Syndicate, the Den of Woe and Ixion.' },
      { tag: 'Both', text: 'Battles draw their luck the way each game does, from its own separate random streams, so every fight is a different but fair deal.' },
      { tag: 'FFX', text: 'Gear bonuses of one kind add up, and a spell aimed at Reflect comes back at whoever cast it, Hastega and the Nul spells included.' },
    ],
  },
  {
    release: '41',
    date: '2026-10-11',
    lines: [
      { tag: 'FFX-2', text: 'Chapter IV: the opening shot no longer shows two dark slabs down its sides, and Bahamut stays whole in every frame of the move.' },
      { tag: 'Both', text: 'The hooks for the games’ own sound effects at each moment are in, and silent: nothing sounds different yet.' },
      { tag: 'Both', text: 'Nothing else changed: the fights play exactly as they did.' },
    ],
  },
  {
    release: '40',
    date: '2026-10-11',
    lines: [
      { tag: 'Both', text: 'A knocked-out party member now falls: the figure buckles, tips over and lands, and a revive plays it back. REDUCE MOTION keeps a plain cut.' },
      { tag: 'Both', text: 'A hit pushes the figure back over a moment, instead of throwing it the whole way on the hit’s first frame.' },
      { tag: 'Both', text: 'Pose changes run on the real clock, so a hit-stop or the pace option no longer freezes or stretches a blend.' },
      { tag: 'FFX', text: 'Four new battle themes: Seymour Natus, Isaaru, Sin’s fins and core, and Sin’s face; the Evrae theme’s loop no longer clicks.' },
      { tag: 'FFX-2', text: 'Two new battle themes: one for the Fallen Aeons and Ixion, one for Trema’s second phase.' },
      { tag: 'Both', text: 'Sound effect levels follow the games’ measured balance.' },
    ],
  },
  {
    release: '39.4.5',
    date: '2026-10-11',
    lines: [
      { tag: 'FFX', text: 'Chapter XVIII: Sin’s last attack comes on his twelfth turn, as in the game.' },
      { tag: 'FFX', text: 'Chapter X: Natus’s Flare comes every third turn or so, as in the game.' },
      { tag: 'FFX', text: 'Overdrive bars follow the game’s rules: every hit adds at least a point, Shield stops a bar filling and Boost doubles it.' },
      { tag: 'FFX', text: 'Chapter IX: Yuna now pays for her Summon, so the fight plays differently; call the aeon late, when Yojimbo’s gauge reaches 96.' },
      { tag: 'FFX', text: 'The strategy guide cards for Evrae, Yojimbo, the Seymours and others are rewritten from the game’s own scripts.' },
      { tag: 'FFX', text: 'On the airship, Cid is offered one order at a time: Pull back, Close in, or Cancel.' },
    ],
  },
  {
    release: '39.4.4',
    date: '2026-10-11',
    lines: [
      { tag: 'FFX-2', text: 'Chapter IV: Bahamut is drawn at his in-battle size, about 3.3 times the girls, and the girls are back near their old height.' },
      { tag: 'FFX-2', text: 'Two new battle themes: a slow piano lament for Bahamut and a brass parade into a funk groove for the Syndicate.' },
      { tag: 'Both', text: 'The “two soundtracks at once” bug is fixed: only the last link of a chained fight plays the victory fanfare.' },
      { tag: 'FFX-2', text: 'Yuna’s White Mage hurt and knocked-out paintings are the old approved ones again, hood up.' },
      { tag: 'FFX', text: 'Who acts next and what a status does follow the game’s own program; Chapter X is harder.' },
    ],
  },
  {
    release: '39.4.3',
    date: '2026-10-09',
    lines: [
      { tag: 'Both', text: 'The party stands at the real games’ heights, measured from the games themselves.' },
      { tag: 'FFX-2', text: 'The giants, Bahamut and Paragon with Oversoul, are drawn at their in-game size.' },
      { tag: 'FFX', text: 'Lady Yunalesca’s first form is drawn at her model’s full height, and Seymour Omnis’s discs turn through the game’s own ring.' },
      { tag: 'FFX', text: 'Every attack, spell, item and Overdrive decides whether it hits, crits or inflicts by the game’s own rows, and the bosses follow their scripts.' },
      { tag: 'FFX-2', text: 'The same for every attack and enemy move: Chapters V and XV are harder, Chapter XI is easier and Chapter XIII is much easier.' },
    ],
  },
  {
    release: '39.4.2',
    date: '2026-10-08',
    lines: [
      { tag: 'FFX-2', text: 'Chapter VI: the fiends stand back where they stood in 39.4, because standing right beside the party looked wrong.' },
      { tag: 'FFX-2', text: 'They keep the true sizes that 39.4.1 gave them, so each fiend is bigger than it was in 39.4.' },
      { tag: 'FFX-2', text: 'The move advisor’s card is back to its full size in this chapter, and the card that shows what a fiend does next still covers no fiend’s head.' },
      { tag: 'Both', text: 'Nothing else changed: the fights play exactly as they did.' },
    ],
  },
  {
    release: '39.4.1',
    date: '2026-10-07',
    lines: [
      { tag: 'FFX-2', text: 'Chapter VI: every fiend is drawn at the size the game’s own models give it, so the bosses no longer look tiny beside the three girls.' },
      { tag: 'FFX-2', text: 'The fiends stand closer to the party with their heads level, so a taller fiend stands nearer instead of further back.' },
      { tag: 'FFX-2', text: 'The card that shows what a fiend does next no longer covers Ormi’s head.' },
      { tag: 'FFX-2', text: 'The move advisor’s card is cut to three lines in this chapter so it clears the bigger fiends’ feet.' },
      { tag: 'Both', text: 'Nothing else changed: the fights play exactly as they did.' },
    ],
  },
  {
    release: '39.4',
    date: '2026-10-07',
    lines: [
      { tag: 'Both', text: '586 character and boss poses were cleaned up: the jagged white fringe on hair and cloth is gone, and where a figure ran off its painting’s edge a hard cut is now a soft fade.' },
      { tag: 'Both', text: 'A figure’s head keeps its size when it changes pose, a knock-out included.' },
      { tag: 'FFX-2', text: 'Paine’s Black Mage dress matches her idle colours in five poses.' },
      { tag: 'FFX', text: 'Yuna’s skirt matches her idle colours in four poses.' },
      { tag: 'Both', text: 'New music: a new title-screen track and a new track for the chapter select board.' },
      { tag: 'FFX', text: 'New battle music for Seymour Flux in Chapter I and Seymour Omnis in Chapter XII.' },
    ],
  },
];

/** `[39, 4, 1]` and the trailing letter of a release name; null when it is not a release name. */
function parseRelease(name: string): { parts: number[]; letter: string } | null {
  const m = /^([0-9]+(?:\.[0-9]+)*)([a-z]?)$/.exec(name);
  if (!m) return null;
  return { parts: (m[1] ?? '').split('.').map(Number), letter: m[2] ?? '' };
}

/** Negative when `a` is the older release, positive when it is the newer: `39.4 < 39.4.1 < 39.5 < 40`. */
export function compareReleases(a: string, b: string): number {
  const pa = parseRelease(a);
  const pb = parseRelease(b);
  if (!pa || !pb) return a < b ? -1 : a > b ? 1 : 0;
  const n = Math.max(pa.parts.length, pb.parts.length);
  for (let i = 0; i < n; i++) {
    const d = (pa.parts[i] ?? 0) - (pb.parts[i] ?? 0);
    if (d !== 0) return d;
  }
  return pa.letter < pb.letter ? -1 : pa.letter > pb.letter ? 1 : 0;
}

/** The name of the newest release in the list (the first entry), or null for an empty list. */
export function newestRelease(notes: readonly ReleaseNote[] = RELEASE_NOTES): string | null {
  return notes[0]?.release ?? null;
}

function isCalendarDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/**
 * Everything wrong with a list of notes, as sentences a person can act on (empty when it is fine): the shape the
 * panel needs, the three-to-six-line rule, and the words that must never reach a player.
 */
export function validateReleaseNotes(notes: readonly ReleaseNote[]): string[] {
  const problems: string[] = [];
  if (notes.length === 0) problems.push('the list has no release at all');
  const seen = new Set<string>();
  notes.forEach((note, i) => {
    const at = `release ${JSON.stringify(note.release)}`;
    if (!RELEASE_NAME.test(note.release)) problems.push(`${at}: not a release name (digits and dots, like 39.4.2)`);
    if (seen.has(note.release)) problems.push(`${at}: listed twice`);
    seen.add(note.release);
    const next = notes[i + 1];
    if (next && compareReleases(note.release, next.release) <= 0) {
      problems.push(`${at}: must be newer than the release below it (${next.release}); the list is newest first`);
    }
    if (!isCalendarDate(note.date)) problems.push(`${at}: the date ${JSON.stringify(note.date)} is not a YYYY-MM-DD day`);
    if (next && isCalendarDate(note.date) && isCalendarDate(next.date) && note.date < next.date) {
      problems.push(`${at}: dated ${note.date}, before the release below it (${next.release}, ${next.date})`);
    }
    if (note.lines.length < NOTE_LINES.min || note.lines.length > NOTE_LINES.max) {
      problems.push(`${at}: has ${note.lines.length} line(s); a note is ${NOTE_LINES.min} to ${NOTE_LINES.max}`);
    }
    const texts = new Set<string>();
    for (const line of note.lines) {
      if (!NOTE_TAGS.includes(line.tag)) problems.push(`${at}: the tag ${JSON.stringify(line.tag)} is not FFX, FFX-2 or Both`);
      const text = line.text;
      if (text !== text.trim() || text.length < 12) problems.push(`${at}: a line is empty, too short or has stray spaces: ${JSON.stringify(text)}`);
      if (text.length > NOTE_TEXT_MAX) problems.push(`${at}: a line is ${text.length} characters, over ${NOTE_TEXT_MAX}: ${JSON.stringify(text.slice(0, 40))}...`);
      if (!text.endsWith('.')) problems.push(`${at}: a line does not end with a full stop: ${JSON.stringify(text.slice(-30))}`);
      if (/[<>]/.test(text)) problems.push(`${at}: a line has markup characters (the text is plain): ${JSON.stringify(text.slice(0, 40))}`);
      if (texts.has(text)) problems.push(`${at}: a line is repeated: ${JSON.stringify(text.slice(0, 40))}`);
      texts.add(text);
      for (const word of FORBIDDEN_NOTE_WORDS) {
        if (word.test(text)) problems.push(`${at}: a line names something that stays hidden (${word}): ${JSON.stringify(text.slice(0, 50))}`);
      }
    }
  });
  return problems;
}
