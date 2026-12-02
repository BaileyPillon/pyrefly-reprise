/**
 * Interactive Zanarkand Campfire Vignette Director (`src/engine/spira3d/CampfireDirector.ts`).
 *
 * Brings the 3D Zanarkand Ruins Campfire Title Screen to life:
 *  - Raycast hover & click on ALL 7 FFX Guardians (`tidus`, `yuna`, `auron`, `wakka`, `lulu`, `rikku`, `kimahri`)
 *    and ALL 4 iconic planted weapons (Brotherhood, Auron's Katana, Yuna's Summoner Staff, Wakka's Blitzball)
 *  - Critically-damped spring-dolly 3D camera into an intimate close-up with warm firelight rim boost
 *    and a shimmering Sending aura ring + rising spirit motes at the focused subject's feet
 *  - Sleek translucent Liquid Spira Crystal reflection caption card with `Next Guardian [Tab/→]`
 *    and `Step Back [Esc]` controls (works in both normal Title Mode and `H` Cinema View)
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
  Raycaster,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { audio, type SpiraBiome } from '../../audio/index.ts';
import { escapeHtml } from '../../ui/common/html.ts';
import type { ScenePalette } from '../Renderer.ts';
import type { TitleVistaId } from './TitleBackdrop.ts';

export type CampfireGuardianId = 'tidus' | 'yuna' | 'auron' | 'wakka' | 'lulu' | 'rikku' | 'kimahri';
export type CampfireWeaponId = 'brotherhood' | 'katana' | 'staff' | 'blitzball';
export type CampfireSubjectId = CampfireGuardianId | CampfireWeaponId;

export interface CampfireSubjectSpec {
  readonly id: CampfireSubjectId;
  readonly kind: 'guardian' | 'weapon';
  readonly objectName: string;
  readonly name: string;
  readonly epithet: string;
  readonly roleTag: string;
  readonly accentHex: string;
  readonly primaryColor: number;
  readonly secondaryColor: number;
  readonly fallbackPos: readonly [number, number, number];
  readonly camPos: readonly [number, number, number];
  readonly lookOffsetY: number;
  readonly ringRadius: number;
  readonly lines: readonly [string, string];
}

const FIRE_X = 2.4;
const FIRE_Z = -3.6;
const UP = new Vector3(0, 1, 0);

/** Natural left-to-right semicircle sweep around the Zanarkand hearth for smooth Tab/→ glides. */
export const GUARDIAN_SWEEP_ORDER: readonly CampfireGuardianId[] = [
  'wakka',
  'auron',
  'lulu',
  'yuna',
  'rikku',
  'tidus',
  'kimahri',
];

export const CAMPFIRE_SUBJECTS: Readonly<Record<CampfireSubjectId, CampfireSubjectSpec>> = {
  tidus: {
    id: 'tidus',
    kind: 'guardian',
    objectName: 'campfire-hero:tidus',
    name: 'Tidus',
    epithet: 'Star Player of the Zanarkand Abes',
    roleTag: 'Guardian · Vanguard',
    accentHex: '#7ee8ff',
    primaryColor: 0x7ee8ff,
    secondaryColor: 0xf6cf74,
    fallbackPos: [FIRE_X + 1.62, 0.14, FIRE_Z - 0.72],
    camPos: [4.26, 1.38, -1.96],
    lookOffsetY: 1.08,
    ringRadius: 0.92,
    lines: [
      'Listen to my story. Everything we crossed to reach these ruins still burns bright beside this fire — and I am not letting a single step go to waste.',
      'Back in Zanarkand, stadium lights drowned out the night sky. Out here, with everyone around the embers, the stars finally feel real.',
    ],
  },
  yuna: {
    id: 'yuna',
    kind: 'guardian',
    objectName: 'campfire-hero:yuna',
    name: 'Yuna',
    epithet: 'Summoner of Besaid',
    roleTag: 'Summoner · White Mage',
    accentHex: '#b2f0ff',
    primaryColor: 0xffe49c,
    secondaryColor: 0x7ce8ff,
    fallbackPos: [FIRE_X + 0.12, 0.14, FIRE_Z - 1.58],
    camPos: [1.62, 1.40, -3.18],
    lookOffsetY: 0.98,
    ringRadius: 0.96,
    lines: [
      'When the wind rises over the silent towers, I listen for the voices we promised to carry home. As long as we stand together, the night does not feel so heavy.',
      'Every temple, every farewell, every quiet laugh on the road led us to this hillside. Tonight, let the fire keep our warmth a little longer.',
    ],
  },
  auron: {
    id: 'auron',
    kind: 'guardian',
    objectName: 'campfire-hero:auron',
    name: 'Auron',
    epithet: 'Legendary Guardian',
    roleTag: 'Guardian · Blade of Resolve',
    accentHex: '#ff9666',
    primaryColor: 0xffa058,
    secondaryColor: 0xf6d486,
    fallbackPos: [FIRE_X - 1.48, 0.14, FIRE_Z - 1.05],
    camPos: [0.16, 1.44, -2.28],
    lookOffsetY: 1.12,
    ringRadius: 0.98,
    lines: [
      'Ten years have passed since I last watched dusk fall over these cliffs. A different road, a different company — yet the fire asks the same resolve of us all.',
      'Rest while the coals still hold their heat. Beyond the shattered viaduct lies a reckoning that grants no second chances.',
    ],
  },
  wakka: {
    id: 'wakka',
    kind: 'guardian',
    objectName: 'campfire-hero:wakka',
    name: 'Wakka',
    epithet: 'Captain of the Besaid Aurochs',
    roleTag: 'Guardian · Blitzballer',
    accentHex: '#ffd16e',
    primaryColor: 0xffc858,
    secondaryColor: 0x7ae2ff,
    fallbackPos: [FIRE_X - 2.18, 0.14, FIRE_Z - 1.72],
    camPos: [-0.36, 1.44, -2.74],
    lookOffsetY: 1.14,
    ringRadius: 0.95,
    lines: [
      'Heh, never thought an island kid from Besaid would be warming his hands at the edge of the world, ya? Whatever waits down there, nobody walks into it alone.',
      'Look at this team — a summoner, an Al Bhed, a Ronso, and a blitz star who fell right out of the sky. Best squad I have ever had at my back, ya?',
    ],
  },
  lulu: {
    id: 'lulu',
    kind: 'guardian',
    objectName: 'campfire-hero:lulu',
    name: 'Lulu',
    epithet: 'Veteran Guardian of Besaid',
    roleTag: 'Guardian · Black Mage',
    accentHex: '#c9a4ff',
    primaryColor: 0xc298ff,
    secondaryColor: 0xf4c870,
    fallbackPos: [FIRE_X - 0.68, 0.14, FIRE_Z - 2.28],
    camPos: [1.78, 1.36, -3.78],
    lookOffsetY: 1.04,
    ringRadius: 0.94,
    lines: [
      'Zanarkand sleeps in stone and ember, yet its memories refuse to cool. Keep your mind sharp; twilight here has a way of making old ghosts speak.',
      'We have come too far to let doubt claim the final hour. Warm your hands, steady your breath, and watch the horizon.',
    ],
  },
  rikku: {
    id: 'rikku',
    kind: 'guardian',
    objectName: 'campfire-hero:rikku',
    name: 'Rikku',
    epithet: 'Al Bhed Salvager',
    roleTag: 'Guardian · Thief & Alchemist',
    accentHex: '#84f5b8',
    primaryColor: 0x7ef2b2,
    secondaryColor: 0xffd778,
    fallbackPos: [FIRE_X + 1.24, 0.14, FIRE_Z - 2.02],
    camPos: [3.26, 1.32, -3.52],
    lookOffsetY: 0.96,
    ringRadius: 0.88,
    lines: [
      'Whoa, don’t everyone look so solemn all at once! We’ve survived glaciers, airships, and way too many fiends — we’re going to find a way through this, too!',
      'If I had half an hour and a toolbox, I bet I could still coax a spark out of those old machina towers. Until then, campfire sparks will do.',
    ],
  },
  kimahri: {
    id: 'kimahri',
    kind: 'guardian',
    objectName: 'campfire-hero:kimahri',
    name: 'Kimahri',
    epithet: 'Ronso of Mt. Gagazet',
    roleTag: 'Guardian · Blue Mage',
    accentHex: '#88c4ff',
    primaryColor: 0x82bfff,
    secondaryColor: 0xffe094,
    fallbackPos: [FIRE_X + 2.86, 0.14, FIRE_Z - 1.15],
    camPos: [4.58, 1.56, -1.86],
    lookOffsetY: 1.28,
    ringRadius: 1.08,
    lines: [
      'Mountain wind and ruin wind feel the same to Ronso. While embers glow and Yuna rests, Kimahri keeps the watch.',
      'Few words are needed beneath Zanarkand’s sky. Spear is steady; path is clear; Ronso will not yield.',
    ],
  },
  brotherhood: {
    id: 'brotherhood',
    kind: 'weapon',
    objectName: 'campfire-weapon:brotherhood',
    name: 'Brotherhood',
    epithet: 'Tidus’s Water-Tempered Blade',
    roleTag: 'Planted Relic · Chappu’s Sword',
    accentHex: '#70eeff',
    primaryColor: 0x62e8ff,
    secondaryColor: 0xffe4a0,
    fallbackPos: [FIRE_X + 0.94, 0.92, FIRE_Z + 0.48],
    camPos: [2.72, 1.18, -1.24],
    lookOffsetY: -0.06,
    ringRadius: 0.64,
    lines: [
      'Gifted by Wakka in Besaid — once his late brother Chappu’s blade — its crystalline edge catches the hearth’s amber glow in ripples of ocean light.',
      'Water trapped in living steel — a quiet reminder of distant tides, sunlit shores, and promises made along the road.',
    ],
  },
  katana: {
    id: 'katana',
    kind: 'weapon',
    objectName: 'campfire-weapon:katana',
    name: 'Auron’s Katana',
    epithet: 'Weathered Guardian Greatblade',
    roleTag: 'Planted Relic · Guardian’s Steel',
    accentHex: '#ff9c6e',
    primaryColor: 0xff9854,
    secondaryColor: 0xf4cf78,
    fallbackPos: [FIRE_X - 1.1, 1.04, FIRE_Z + 0.04],
    camPos: [0.48, 1.24, -1.62],
    lookOffsetY: -0.1,
    ringRadius: 0.66,
    lines: [
      'Planted deep in Zanarkand soil, the scarred blade bears the quiet weight of two pilgrimages and oaths that outlived a decade.',
      'Crimson cord, notched iron, and an unyielding edge — standing sentinel beside the coals just as its master does.',
    ],
  },
  staff: {
    id: 'staff',
    kind: 'weapon',
    objectName: 'spira:yuna-summoner-staff',
    name: 'Yuna’s Summoner Staff',
    epithet: 'Besaid Crescent Rod',
    roleTag: 'Planted Relic · Summoner’s Crest',
    accentHex: '#94f2ff',
    primaryColor: 0xf6d47a,
    secondaryColor: 0x76ecff,
    fallbackPos: [FIRE_X + 0.48, 0.14, FIRE_Z - 0.44],
    camPos: [4.52, 1.38, -3.48],
    lookOffsetY: 1.08,
    ringRadius: 0.62,
    lines: [
      'Carved rosewood and hammered gold cradle an aqua Fayth crystal that hums softly whenever twilight mist drifts across the hearth.',
      'Raised in prayer across every shore of Spira, its crimson ribbon still stirs in the high Zanarkand breeze.',
    ],
  },
  blitzball: {
    id: 'blitzball',
    kind: 'weapon',
    objectName: 'campfire-weapon:blitzball',
    name: 'Wakka’s Blitzball',
    epithet: 'Besaid Aurochs Match Sphere',
    roleTag: 'Planted Relic · Official Sphere',
    accentHex: '#ffcf66',
    primaryColor: 0xffc856,
    secondaryColor: 0x70e0ff,
    fallbackPos: [FIRE_X - 0.78, 0.17, FIRE_Z + 0.86],
    camPos: [0.92, 0.86, -1.12],
    lookOffsetY: 0.14,
    ringRadius: 0.56,
    lines: [
      'Scuffed from stadium currents and a hundred battles on the Highroad, the familiar sphere rests within arm’s reach of the fire.',
      'Even at the far edge of the pilgrimage, the Aurochs captain’s trusted sphere brings a touch of Besaid’s sunlit beach to the ruins.',
    ],
  },
};

const AURA_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURA_RING_FRAG = /* glsl */ `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform float uTime;
  uniform float uAlpha;
  varying vec2 vUv;

  float ringBand(float r, float c, float w) {
    return smoothstep(w, 0.0, abs(r - c));
  }

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float ang = atan(vUv.y, vUv.x);
    float a1 = ang + uTime * 0.72;
    float a2 = ang - uTime * 1.08;

    float outer = ringBand(r, 0.86, 0.036) + ringBand(r, 0.76, 0.016) * 0.85;
    float inner = ringBand(r, 0.52, 0.022) * 0.7;
    float runes = smoothstep(0.42, 0.78, sin(a1 * 16.0)) * smoothstep(0.075, 0.0, abs(r - 0.81));
    float petals = smoothstep(0.50, 0.88, sin(a2 * 8.0)) * smoothstep(0.09, 0.0, abs(r - 0.64)) * 0.75;
    float ripple = ringBand(r, fract(uTime * 0.28) * 0.88 + 0.10, 0.055) * (1.0 - r) * 0.52;
    float floorWash = exp(-r * r * 3.8) * 0.26;

    float pulse = 0.88 + 0.12 * sin(uTime * 2.8);
    float energy = (outer + inner + runes * 0.95 + petals + ripple + floorWash) * pulse;
    vec3 col = mix(uPrimary, uSecondary, smoothstep(0.35, 0.90, r) * 0.62 + 0.18 * sin(a1 * 3.0));
    float alpha = clamp(energy * uAlpha, 0.0, 0.95);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col * 1.24, alpha);
  }
`;

const HOVER_RING_FRAG = /* glsl */ `
  uniform vec3 uPrimary;
  uniform float uTime;
  uniform float uAlpha;
  varying vec2 vUv;

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float ang = atan(vUv.y, vUv.x);
    float band = smoothstep(0.055, 0.0, abs(r - 0.76));
    float ticks = smoothstep(0.35, 0.75, sin(ang * 12.0 + uTime * 1.4)) * smoothstep(0.08, 0.0, abs(r - 0.76));
    float glow = exp(-abs(r - 0.76) * 9.0) * 0.35;
    float alpha = clamp((band * 0.75 + ticks * 0.55 + glow) * uAlpha, 0.0, 0.72);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(uPrimary * 1.18, alpha);
  }
`;

const MOTES_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uAlpha;
  uniform float uRadius;
  attribute vec3 aSeed;
  varying float vAlpha;
  varying float vMix;
  void main() {
    float cycle = mod(uTime * (0.28 + aSeed.x * 0.24) + aSeed.y, 1.0);
    float ang = aSeed.z * 6.28318 + uTime * (0.55 + aSeed.x * 0.45) + cycle * 2.4;
    float rad = uRadius * (0.68 + 0.32 * sin(cycle * 3.14159 + aSeed.x * 4.0));
    vec3 p = vec3(cos(ang) * rad, 0.08 + cycle * 1.85, sin(ang) * rad);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((15.0 + aSeed.x * 13.0) / max(1.0, -mv.z), 2.0, 6.2);
    float env = smoothstep(0.0, 0.18, cycle) * (1.0 - smoothstep(0.68, 1.0, cycle));
    vAlpha = env * uAlpha;
    vMix = aSeed.x;
  }
`;

const MOTES_FRAG = /* glsl */ `
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  varying float vAlpha;
  varying float vMix;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = smoothstep(0.5, 0.04, d);
    vec3 col = mix(uPrimary, uSecondary, vMix);
    gl_FragColor = vec4(col * 1.35, glow * vAlpha);
  }
`;

/** Post-processing palette presets for all 4 live 3D Spira title vistas (deep chiaroscuro 16-bit AgX HDR). */
export function spira3dTitlePalette(vista: TitleVistaId): ScenePalette {
  const opt =
    vista === 'macalania'
      ? {
          exposure: 1.03,
          saturation: 1.07,
          lift: [-0.010, -0.008, -0.004] as [number, number, number],
          gamma: [0.99, 1.02, 1.03] as [number, number, number],
          gain: [1.01, 1.03, 1.04] as [number, number, number],
          shadowTint: [0.08, 0.20, 0.36] as [number, number, number],
          shadowTintAmount: 0.10,
          bloomThreshold: 1.12,
          bloomStrength: 0.20,
          bloomRadius: 0.54,
          vignette: 0.24,
          vignetteRadius: 0.85,
          anamorphic: 0.22,
          anamorphicTint: [0.68, 0.96, 1.0] as [number, number, number],
          sunGlow: [0.64, 0.80, 0.055] as [number, number, number],
          sunColor: [0.58, 0.98, 0.88] as [number, number, number],
        }
      : vista === 'kilika'
        ? {
            exposure: 1.01,
            saturation: 1.07,
            lift: [-0.014, -0.011, -0.006] as [number, number, number],
            gamma: [0.99, 1.01, 1.03] as [number, number, number],
            gain: [1.02, 1.02, 1.04] as [number, number, number],
            shadowTint: [0.06, 0.15, 0.32] as [number, number, number],
            shadowTintAmount: 0.12,
            bloomThreshold: 1.16,
            bloomStrength: 0.17,
            bloomRadius: 0.50,
            vignette: 0.26,
            vignetteRadius: 0.84,
            anamorphic: 0.16,
            anamorphicTint: [0.58, 0.90, 1.0] as [number, number, number],
            sunGlow: [0.34, 0.78, 0.025] as [number, number, number],
            sunColor: [0.62, 0.90, 1.0] as [number, number, number],
          }
        : vista === 'fahrenheit'
          ? {
              exposure: 0.99,
              saturation: 1.06,
              lift: [-0.008, -0.008, -0.006] as [number, number, number],
              gamma: [1.01, 1.01, 1.00] as [number, number, number],
              gain: [1.03, 1.02, 1.00] as [number, number, number],
              shadowTint: [0.12, 0.22, 0.38] as [number, number, number],
              shadowTintAmount: 0.08,
              bloomThreshold: 1.18,
              bloomStrength: 0.16,
              bloomRadius: 0.50,
              vignette: 0.18,
              vignetteRadius: 0.88,
              anamorphic: 0.18,
              anamorphicTint: [1.0, 0.94, 0.80] as [number, number, number],
              sunGlow: [0.32, 0.68, 0.055] as [number, number, number],
              sunColor: [1.0, 0.94, 0.78] as [number, number, number],
            }
          : {
              exposure: 1.03,
              saturation: 1.08,
              lift: [-0.012, -0.014, -0.008] as [number, number, number],
              gamma: [1.01, 0.99, 0.98] as [number, number, number],
              gain: [1.04, 1.01, 0.98] as [number, number, number],
              shadowTint: [0.16, 0.14, 0.34] as [number, number, number],
              shadowTintAmount: 0.14,
              bloomThreshold: 1.12,
              bloomStrength: 0.22,
              bloomRadius: 0.54,
              vignette: 0.28,
              vignetteRadius: 0.82,
              anamorphic: 0.24,
              anamorphicTint: [1.0, 0.84, 0.62] as [number, number, number],
              sunGlow: [0.28, 0.56, 0.06] as [number, number, number],
              sunColor: [1.0, 0.72, 0.40] as [number, number, number],
            };
  return {
    name: `spira-title-3d-${vista}`,
    filmic: true,
    grain: 0.006,
    tiltMaxBlur: 0,
    ...opt,
  };
}

const VISTA_CHIP_DEFS: ReadonlyArray<{ readonly id: TitleVistaId; readonly label: string }> = [
  { id: 'zanarkand', label: 'Zanarkand' },
  { id: 'macalania', label: 'Macalania' },
  { id: 'fahrenheit', label: 'Fahrenheit' },
  { id: 'kilika', label: 'Kilika Bay · Sending' },
];

/** Map each live 3D Title Vista accurately to its matching procedural Spira biome soundscape. */
export function biomeForTitleVista(vista: TitleVistaId): SpiraBiome {
  switch (vista) {
    case 'kilika':
      return 'kilika';
    case 'macalania':
      return 'macalania';
    case 'fahrenheit':
      return 'fahrenheit';
    case 'zanarkand':
    default:
      return 'campfire';
  }
}

/** Context-aware Title Screen bottom-left control hints tailored to each live 3D vista. */
export function titleFooterHintsForVista(vista: TitleVistaId): { readonly nav: string; readonly cinema: string } {
  if (vista === 'zanarkand') {
    return {
      nav: '<b>↑↓</b> Navigate · <b>Enter</b> Select · <b>Click</b> Guardian · <b>T</b> Vista · <b>M</b> Music · <b>H</b> Cinema · <b>L</b> Chronicle',
      cinema: '<b>Click</b> Guardian · <b>Drag</b> Orbit · <b>T</b> Vista · <b>M</b> Music · <b>H</b> Show Menu',
    };
  }
  if (vista === 'kilika') {
    return {
      nav: '<b>↑↓</b> Navigate · <b>Enter</b> Select · <b>Click</b> Water Send · <b>T</b> Vista · <b>M</b> Music · <b>H</b> Cinema · <b>L</b> Chronicle',
      cinema: '<b>Click</b> Water Send · <b>Space</b> Send · <b>Drag</b> Orbit · <b>T</b> Vista · <b>M</b> Music · <b>H</b> Show Menu',
    };
  }
  return {
    nav: '<b>↑↓</b> Navigate · <b>Enter</b> Select · <b>T</b> Vista · <b>M</b> Music · <b>H</b> Cinema · <b>L</b> Chronicle',
    cinema: '<b>Drag</b> Orbit · <b>T</b> Vista · <b>M</b> Music · <b>H</b> Show Menu',
  };
}

function isTitleVistaId(v: unknown): v is TitleVistaId {
  return v === 'zanarkand' || v === 'macalania' || v === 'fahrenheit' || v === 'kilika';
}

function ensureVistaChipStyles(): void {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById('spira-sending-vista-css')) return;
  const style = document.createElement('style');
  style.id = 'spira-sending-vista-css';
  style.textContent = `
    .spira-title__top-right {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 8px;
    }
    .spira-vista-chips {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      padding: 3px;
      border-radius: 999px;
      background: rgba(6, 18, 40, 0.68);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid rgba(132, 224, 255, 0.26);
    }
    .spira-vista-chip {
      appearance: none;
      border: 1px solid transparent;
      border-radius: 999px;
      background: transparent;
      color: rgba(204, 232, 255, 0.78);
      font-family: var(--ig-font-display, 'Chakra Petch', sans-serif);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      padding: 4px 10px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 160ms ease, border-color 160ms ease, color 160ms ease, box-shadow 160ms ease;
    }
    .spira-vista-chip:hover,
    .spira-vista-chip:focus-visible {
      outline: none;
      color: #ffffff;
      background: rgba(126, 232, 255, 0.16);
      border-color: rgba(154, 228, 255, 0.44);
    }
    .spira-vista-chip--active {
      background: linear-gradient(120deg, rgba(244, 208, 118, 0.26), rgba(110, 232, 255, 0.28));
      border-color: rgba(246, 214, 128, 0.78);
      color: #fffdf4;
      box-shadow: 0 0 14px rgba(126, 232, 255, 0.30);
    }
    .spira-sending-hint {
      position: fixed;
      left: 50%;
      bottom: clamp(54px, 7.2vh, 84px);
      transform: translate(-50%, 10px);
      z-index: 16;
      display: inline-flex;
      align-items: center;
      gap: 9px;
      padding: 8px 16px;
      border-radius: 999px;
      background: linear-gradient(135deg, rgba(7, 22, 48, 0.76), rgba(8, 30, 56, 0.82));
      backdrop-filter: blur(14px) saturate(1.4);
      -webkit-backdrop-filter: blur(14px) saturate(1.4);
      border: 1px solid rgba(132, 232, 255, 0.42);
      box-shadow: 0 10px 28px rgba(2, 10, 26, 0.56), 0 0 20px rgba(114, 234, 255, 0.18), inset 0 1px 0 rgba(235, 250, 255, 0.22);
      color: rgba(234, 248, 255, 0.94);
      font-family: var(--ig-font-display, 'Chakra Petch', sans-serif);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      white-space: nowrap;
      cursor: pointer;
      opacity: 0;
      pointer-events: none;
      transition: opacity 280ms ease, transform 300ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease, box-shadow 180ms ease;
    }
    .spira-sending-hint::before {
      content: '';
      width: 7px;
      height: 7px;
      border-radius: 1px;
      transform: rotate(45deg);
      background: linear-gradient(135deg, #ffe28c, #72f0ff);
      box-shadow: 0 0 10px rgba(126, 238, 255, 0.9);
      flex-shrink: 0;
    }
    .spira-sending-hint--show {
      opacity: 1;
      pointer-events: auto;
      transform: translate(-50%, 0);
    }
    .spira-sending-hint:hover,
    .spira-sending-hint:focus-visible {
      outline: none;
      border-color: rgba(246, 214, 128, 0.86);
      box-shadow: 0 10px 30px rgba(2, 10, 26, 0.62), 0 0 26px rgba(126, 238, 255, 0.34);
      color: #ffffff;
    }
    @media (max-width: 640px) {
      .spira-title__top-right {
        justify-content: flex-start;
      }
      .spira-vista-chip {
        font-size: 9px;
        letter-spacing: 0.10em;
        padding: 4px 8px;
      }
      .spira-sending-hint {
        font-size: 9.5px;
        letter-spacing: 0.12em;
        padding: 7px 12px;
        bottom: 64px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .spira-vista-chip,
      .spira-sending-hint {
        transition: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

interface TitleBackdropBridge {
  readonly vistaId: TitleVistaId;
  readonly vistaLabel: string;
  setVista(id: TitleVistaId): void;
  requestVista?(id: TitleVistaId): void;
  isSendingVista(): boolean;
  triggerSendingPulse(ndcX?: number, ndcY?: number): void;
}

export interface Spira3dTitleShellOpts {
  vistaLabel: string;
  briefingLive: boolean;
  buildLabel: string;
  titleArtAction: string;
  changelogAction: string;
  onMenuHover: (idx: number) => void;
}

/** Build and mount the 3D Spira title shell overlay inside `root`. */
export function mountSpira3dTitleShell(root: HTMLElement, opts: Spira3dTitleShellOpts): HTMLElement {
  ensureVistaChipStyles();
  root.classList.add('fe-title--spira3d');
  const briefingRow = opts.briefingLive
    ? `<button type="button" class="spira-title__btn" data-menu-idx="2" data-action="title:briefing"><span>Briefing</span><span class="spira-title__btn-sub">Auron</span></button>`
    : '';
  const chronIdx = opts.briefingLive ? 3 : 2;
  const footRight = opts.buildLabel
    ? `<span data-build-tag>${escapeHtml(opts.buildLabel)} · 3D Spira</span>`
    : '<span>Painterly PBR 3D Spira</span>';
  const vistaChipsHtml = VISTA_CHIP_DEFS.map(
    (v, i) =>
      `<button type="button" class="spira-vista-chip${i === 0 ? ' spira-vista-chip--active' : ''}" data-vista-pick="${v.id}" aria-pressed="${i === 0 ? 'true' : 'false'}">${escapeHtml(v.label)}</button>`,
  ).join('');

  const overlay = document.createElement('div');
  overlay.className = 'spira-title';
  overlay.innerHTML = `
    <div class="spira-title__top">
      <div class="spira-title__eyebrow">Final Fantasy X &amp; X-2 · Reimagined in 3D</div>
      <div class="spira-title__top-right">
        <div class="spira-vista-chips" role="group" aria-label="Live 3D Spira Vistas">${vistaChipsHtml}</div>
        <button type="button" class="spira-title__badge spira-title__vista-btn" data-action="${opts.titleArtAction}" title="Switch live 3D Spira vista (T)">
          <span class="spira-title__vista-label">${escapeHtml(opts.vistaLabel)}</span>
          <span class="spira-title__vista-key">T</span>
        </button>
      </div>
    </div>
    <div class="spira-title__hero">
      <h1 class="spira-title__wordmark">Echoes<br/>of Spira</h1>
      <div class="spira-title__rule"></div>
      <div class="spira-title__strap">Listen to my story · Six 3D Boss Encounters &amp; Pilgrimage</div>
      <nav class="spira-title__menu" aria-label="Main menu">
        <button type="button" class="spira-title__btn spira-title__btn--primary spira-title__btn--sel" data-menu-idx="0" data-action="confirm"><span>Chapter Select</span><span class="spira-title__btn-sub">6 Flagship 3D</span></button>
        <button type="button" class="spira-title__btn" data-menu-idx="1" data-action="title:pilgrimage"><span>Pilgrimage</span><span class="spira-title__btn-sub">3D Roguelike</span></button>
        ${briefingRow}
        <button type="button" class="spira-title__btn" data-menu-idx="${chronIdx}" data-action="${opts.changelogAction}"><span>Chronicle</span><span class="spira-title__btn-sub">Changelog</span></button>
      </nav>
    </div>
    <div class="spira-title__foot">
      <span class="spira-title__foot-nav">${titleFooterHintsForVista('zanarkand').nav}</span>
      <span class="spira-title__foot-cinema">${titleFooterHintsForVista('zanarkand').cinema}</span>
      ${footRight}
    </div>
  `;
  root.appendChild(overlay);
  overlay.querySelectorAll<HTMLButtonElement>('.spira-title__btn').forEach((btn, idx) => {
    btn.addEventListener('pointerenter', () => opts.onMenuHover(idx));
  });
  return overlay;
}

function isSubjectId(v: unknown): v is CampfireSubjectId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(CAMPFIRE_SUBJECTS, v);
}

function resolveSubjectId(obj: Object3D | null): CampfireSubjectId | null {
  let cur: Object3D | null = obj;
  while (cur) {
    const tagged = cur.userData?.['campfireFocusId'];
    if (isSubjectId(tagged)) return tagged;
    if (cur.name === 'spira:yuna-summoner-staff') return 'staff';
    if (cur.name.startsWith('campfire-hero:')) {
      const id = cur.name.slice('campfire-hero:'.length);
      if (isSubjectId(id)) return id;
    }
    if (cur.name.startsWith('campfire-weapon:')) {
      const id = cur.name.slice('campfire-weapon:'.length);
      if (isSubjectId(id)) return id;
    }
    cur = cur.parent;
  }
  return null;
}

export interface CampfireDirectorOptions {
  scene: Scene;
  camera: PerspectiveCamera;
  overlayRoot: HTMLElement;
  eventRoot: HTMLElement;
  isZanarkandActive: () => boolean;
  isBlocked: () => boolean;
  isReducedMotion: () => boolean;
  onOrbitDragging: (active: boolean) => void;
  onOrbitDelta: (dyaw: number, dpitch: number) => void;
}

export class CampfireDirector {
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly overlayRoot: HTMLElement;
  private readonly eventRoot: HTMLElement;
  private readonly isZanarkandActive: () => boolean;
  private readonly isBlocked: () => boolean;
  private readonly isReducedMotion: () => boolean;
  private readonly onOrbitDragging: (active: boolean) => void;
  private readonly onOrbitDelta: (dyaw: number, dpitch: number) => void;

  private readonly raycaster = new Raycaster();
  private readonly pointerNdc = new Vector2();
  private readonly smoothPointer = new Vector2();
  private readonly pointerTarget = new Vector2();

  private readonly fxGroup = new Group();
  private readonly auraGeo: PlaneGeometry;
  private readonly auraMat: ShaderMaterial;
  private readonly auraMesh: Mesh;
  private readonly hoverGeo: PlaneGeometry;
  private readonly hoverMat: ShaderMaterial;
  private readonly hoverMesh: Mesh;
  private readonly motesGeo: BufferGeometry;
  private readonly motesMat: ShaderMaterial;
  private readonly motesPoints: Points;
  private readonly warmRimLight: PointLight;
  private readonly auraFloorLight: PointLight;

  private readonly hoverTag: HTMLElement;
  private readonly cardEl: HTMLElement;
  private readonly sendingHintEl: HTMLButtonElement;

  private focusedId: CampfireSubjectId | null = null;
  private lastFocusedId: CampfireSubjectId | null = null;
  private hoveredId: CampfireSubjectId | null = null;
  private lastSyncedVistaId: TitleVistaId | null = null;
  private spaceSwallowUntil = 0;
  private readonly lineCursor = new Map<CampfireSubjectId, number>();

  private focusBlend = 0;
  private focusVel = 0;
  private hoverAlpha = 0;
  private inspectYaw = 0;
  private targetInspectYaw = 0;
  private pointerDownActive = false;
  private dragMoved = false;
  private draggingOrbit = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private lastDragX = 0;
  private lastDragY = 0;
  private clock = 0;
  private disposed = false;

  private readonly widePos = new Vector3();
  private readonly wideQuat = new Quaternion();
  private readonly curFocusPos = new Vector3();
  private readonly curFocusLook = new Vector3();
  private readonly desiredFocusPos = new Vector3();
  private readonly desiredFocusLook = new Vector3();
  private readonly finalCamPos = new Vector3();
  private readonly finalLookPos = new Vector3();
  private readonly focusQuat = new Quaternion();
  private readonly lookMat = new Matrix4();
  private readonly scratchAnchor = new Vector3();
  private readonly hoverAnchor = new Vector3();
  private focusPoseReady = false;

  constructor(opts: CampfireDirectorOptions) {
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.overlayRoot = opts.overlayRoot;
    this.eventRoot = opts.eventRoot;
    this.isZanarkandActive = opts.isZanarkandActive;
    this.isBlocked = opts.isBlocked;
    this.isReducedMotion = opts.isReducedMotion;
    this.onOrbitDragging = opts.onOrbitDragging;
    this.onOrbitDelta = opts.onOrbitDelta;

    this.fxGroup.name = 'campfire-director:fx';
    this.fxGroup.visible = false;

    // 1. Focused shimmering Sending aura ring at Guardian/Weapon feet
    this.auraGeo = new PlaneGeometry(2.0, 2.0);
    this.auraMat = new ShaderMaterial({
      vertexShader: AURA_RING_VERT,
      fragmentShader: AURA_RING_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uPrimary: { value: new Color(0x7ee8ff) },
        uSecondary: { value: new Color(0xf6cf74) },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
      },
    });
    this.auraMesh = new Mesh(this.auraGeo, this.auraMat);
    this.auraMesh.rotation.x = -Math.PI / 2;
    this.auraMesh.renderOrder = 4;
    this.fxGroup.add(this.auraMesh);

    // 2. Subtle hover selection halo ring
    this.hoverGeo = new PlaneGeometry(1.6, 1.6);
    this.hoverMat = new ShaderMaterial({
      vertexShader: AURA_RING_VERT,
      fragmentShader: HOVER_RING_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uPrimary: { value: new Color(0xf6d57e) },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
      },
    });
    this.hoverMesh = new Mesh(this.hoverGeo, this.hoverMat);
    this.hoverMesh.rotation.x = -Math.PI / 2;
    this.hoverMesh.renderOrder = 3;
    this.fxGroup.add(this.hoverMesh);

    // 3. Rising luminous Sending motes spiraling gently around focused subject
    const moteCount = 32;
    const mPos = new Float32Array(moteCount * 3);
    const mSeed = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      mSeed[i * 3] = (i * 0.6180339) % 1;
      mSeed[i * 3 + 1] = i / moteCount;
      mSeed[i * 3 + 2] = ((i * 1.3247179) % 1);
    }
    this.motesGeo = new BufferGeometry();
    this.motesGeo.setAttribute('position', new BufferAttribute(mPos, 3));
    this.motesGeo.setAttribute('aSeed', new BufferAttribute(mSeed, 3));
    this.motesMat = new ShaderMaterial({
      vertexShader: MOTES_VERT,
      fragmentShader: MOTES_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uPrimary: { value: new Color(0x7ee8ff) },
        uSecondary: { value: new Color(0xf6cf74) },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uRadius: { value: 0.72 },
      },
    });
    this.motesPoints = new Points(this.motesGeo, this.motesMat);
    this.motesPoints.frustumCulled = false;
    this.motesPoints.renderOrder = 5;
    this.fxGroup.add(this.motesPoints);

    // 4. Warm firelight rim boost + floor aura glow light
    this.warmRimLight = new PointLight(0xffa44c, 0, 5.2, 1.45);
    this.auraFloorLight = new PointLight(0x7ee8ff, 0, 3.8, 1.6);
    this.fxGroup.add(this.warmRimLight, this.auraFloorLight);
    this.scene.add(this.fxGroup);

    // 5. Floating hover nameplate + Liquid Spira Crystal caption card + Kilika Sending hint pill
    ensureVistaChipStyles();
    this.hoverTag = document.createElement('div');
    this.hoverTag.className = 'spira-cf-hover';
    this.hoverTag.setAttribute('aria-hidden', 'true');
    this.overlayRoot.appendChild(this.hoverTag);

    this.cardEl = document.createElement('section');
    this.cardEl.className = 'spira-cf-card';
    this.cardEl.setAttribute('aria-label', 'Campfire vigil reflection');
    this.cardEl.setAttribute('aria-live', 'polite');
    this.cardEl.addEventListener('click', this.onCardClick);
    this.cardEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.overlayRoot.appendChild(this.cardEl);

    this.sendingHintEl = document.createElement('button');
    this.sendingHintEl.type = 'button';
    this.sendingHintEl.className = 'spira-sending-hint';
    this.sendingHintEl.textContent = 'Click water or Space · Perform the Sending';
    this.sendingHintEl.setAttribute('aria-label', 'Perform the Sending');
    this.sendingHintEl.addEventListener('click', this.onSendingHintClick);
    this.sendingHintEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.overlayRoot.appendChild(this.sendingHintEl);

    this.overlayRoot.addEventListener('click', this.onOverlayClick);
    this.eventRoot.addEventListener('pointermove', this.onPointerMove, { passive: true });
    this.eventRoot.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp, { passive: true });
    window.addEventListener('pointercancel', this.onPointerUp, { passive: true });
    this.syncVistaUi();
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.disposed || e.button !== 0 || this.isBlocked()) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, [data-action], .spira-cf-card')) return;
    this.pointerDownActive = true;
    this.dragMoved = false;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.disposed) return;
    if (this.pointerDownActive) {
      if (!this.dragMoved && Math.hypot(e.clientX - this.dragStartX, e.clientY - this.dragStartY) > 6) {
        this.dragMoved = true;
        this.clearHover();
        if (!this.isReducedMotion() && !this.focusedId) {
          this.draggingOrbit = true;
          this.onOrbitDragging(true);
        }
      }
      if (this.dragMoved) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        if (this.focusedId && !this.isReducedMotion()) {
          this.addInspectOrbit(-dx * 0.0028);
        } else if (this.draggingOrbit) {
          this.onOrbitDelta(-dx * 0.0045, dy * 0.0024);
        }
      }
      return;
    }
    const target = e.target as HTMLElement | null;
    const suppressed = this.isBlocked() || Boolean(target?.closest('button, a, [data-action], .spira-cf-card'));
    this.handleHover(e.clientX, e.clientY, suppressed);
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.pointerDownActive) return;
    const wasClick = !this.dragMoved && e.type === 'pointerup' && e.button === 0;
    this.pointerDownActive = false;
    this.dragMoved = false;
    if (this.draggingOrbit) {
      this.draggingOrbit = false;
      this.onOrbitDragging(false);
    }
    if (wasClick && !this.isBlocked()) {
      this.handleClick(e.clientX, e.clientY);
    }
  };

  private getTitleBackdrop(): TitleBackdropBridge | null {
    const bd = this.scene.userData?.['titleBackdrop'] as TitleBackdropBridge | undefined;
    return bd && typeof bd.setVista === 'function' ? bd : null;
  }

  private isSendingVistaActive(): boolean {
    const bd = this.getTitleBackdrop();
    if (bd) return bd.isSendingVista();
    return Boolean(this.scene.getObjectByName('title-vista:kilika-sending'));
  }

  private triggerSendingPulse(ndcX?: number, ndcY?: number): void {
    const bd = this.getTitleBackdrop();
    if (bd && bd.isSendingVista()) {
      bd.triggerSendingPulse(ndcX, ndcY);
      return;
    }
    const kg = this.scene.getObjectByName('title-vista:kilika-sending');
    const hook = kg?.userData?.['sendingVista'] as { triggerSendingPulse?: (nx?: number, ny?: number) => void } | undefined;
    hook?.triggerSendingPulse?.(ndcX, ndcY);
  }

  private isSwallowingSpace(): boolean {
    if (this.spaceSwallowUntil <= 0) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now < this.spaceSwallowUntil) return true;
    this.spaceSwallowUntil = 0;
    return false;
  }

  private readonly onOverlayClick = (e: MouseEvent): void => {
    if (this.disposed || this.isBlocked()) return;
    const target = e.target as HTMLElement | null;
    const chip = target?.closest<HTMLElement>('[data-vista-pick]');
    const nextVista = chip?.dataset['vistaPick'];
    if (!isTitleVistaId(nextVista)) return;
    e.stopPropagation();
    const bd = this.getTitleBackdrop();
    if (!bd || bd.vistaId === nextVista) return;
    this.resetImmediate();
    bd.setVista(nextVista);
    const vistaBtn = this.overlayRoot.querySelector<HTMLButtonElement>('.spira-title__vista-btn');
    if (vistaBtn && bd.requestVista) {
      // Queue target vista & trigger TitleScreen's vista-btn action so renderer.applyPalette(spira3dTitlePalette(nextVista)) runs cleanly!
      bd.requestVista(nextVista);
      vistaBtn.click();
    } else {
      audio.playSfx('cursor-move');
    }
    const pill = this.overlayRoot.querySelector<HTMLElement>('.spira-title__vista-label');
    if (pill) pill.textContent = bd.vistaLabel;
    audio.setSpiraAmbience?.(biomeForTitleVista(nextVista));
    this.syncVistaUi(true);
  };

  private readonly onSendingHintClick = (e: MouseEvent): void => {
    e.stopPropagation();
    if (this.disposed || this.isBlocked() || !this.isSendingVistaActive()) return;
    this.triggerSendingPulse();
  };

  private isAnyModalOpen(): boolean {
    if (this.isBlocked()) return true;
    if (typeof document === 'undefined') return false;
    return Boolean(
      document.querySelector(
        '.fe-info, .coach-brief, .ti-backdrop, .brf, .spira-ms-drawer--open, [data-spira-ms-drawer]',
      ),
    );
  }

  private syncSendingHintVisibility(activeVista: TitleVistaId): void {
    const show = activeVista === 'kilika' && !this.isAnyModalOpen();
    this.sendingHintEl.classList.toggle('spira-sending-hint--show', show);
  }

  private syncVistaUi(force = false): void {
    const bd = this.getTitleBackdrop();
    const activeVista: TitleVistaId = bd?.vistaId ?? (this.isSendingVistaActive() ? 'kilika' : 'zanarkand');
    // Self-heal if TitleScreen's legacy cycleArt() fallback clobbered Kilika ambience back to 'campfire'
    if (activeVista === 'kilika' && audio.spiraAmbience === 'campfire') {
      audio.setSpiraAmbience?.('kilika');
    }
    this.syncSendingHintVisibility(activeVista);
    if (!force && activeVista === this.lastSyncedVistaId) return;
    this.lastSyncedVistaId = activeVista;

    this.overlayRoot.querySelectorAll<HTMLButtonElement>('[data-vista-pick]').forEach((btn) => {
      const active = btn.dataset['vistaPick'] === activeVista;
      btn.classList.toggle('spira-vista-chip--active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (bd) {
      const pill = this.overlayRoot.querySelector<HTMLElement>('.spira-title__vista-label');
      if (pill && pill.textContent !== bd.vistaLabel) pill.textContent = bd.vistaLabel;
    }
    const hints = titleFooterHintsForVista(activeVista);
    const footNav = this.overlayRoot.querySelector<HTMLElement>('.spira-title__foot-nav');
    if (footNav) footNav.innerHTML = hints.nav;
    const footCinema = this.overlayRoot.querySelector<HTMLElement>('.spira-title__foot-cinema');
    if (footCinema) footCinema.innerHTML = hints.cinema;

    audio.setSpiraAmbience?.(biomeForTitleVista(activeVista));
  }

  get isFocused(): boolean {
    return this.focusedId !== null || this.isSwallowingSpace();
  }

  get focusedSubject(): CampfireSubjectId | null {
    return this.focusedId;
  }

  get hoveredSubject(): CampfireSubjectId | null {
    return this.hoveredId;
  }

  setPointer(nx: number, ny: number): void {
    this.pointerTarget.set(Math.max(-1, Math.min(1, nx)), Math.max(-1, Math.min(1, ny)));
  }

  addInspectOrbit(dyaw: number): void {
    if (!this.focusedId) return;
    this.targetInspectYaw = Math.max(-0.34, Math.min(0.34, this.targetInspectYaw + dyaw));
  }

  private getZanarkandGroup(): Object3D | null {
    return this.scene.getObjectByName('title-vista:zanarkand-campfire') ?? null;
  }

  private notifyBackdropFocus(id: CampfireSubjectId | null): void {
    const zg = this.getZanarkandGroup();
    const hooks = zg?.userData?.['campfireBackdrop'] as { setFocusedSubject?: (s: string | null) => void } | undefined;
    hooks?.setFocusedSubject?.(id);
  }

  private collectPickTargets(): Object3D[] {
    const zg = this.getZanarkandGroup();
    if (!zg) return [];
    const proxies: Object3D[] = [];
    const fallbacks: Object3D[] = [];
    for (const child of zg.children) {
      if (resolveSubjectId(child) === null) continue;
      let foundProxy = false;
      child.traverse((node) => {
        if (node.userData?.['campfireHitProxy'] === true) {
          proxies.push(node);
          foundProxy = true;
        }
      });
      if (!foundProxy) fallbacks.push(child);
    }
    return proxies.length > 0 ? [...proxies, ...fallbacks] : fallbacks;
  }

  /** Raycast screen pixel `(clientX, clientY)` against all 7 Guardians and 4 planted weapons. */
  pickAt(clientX: number, clientY: number): CampfireSubjectId | null {
    if (this.disposed || !this.isZanarkandActive()) return null;
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 720;
    this.pointerNdc.set((clientX / w) * 2 - 1, -(clientY / h) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const targets = this.collectPickTargets();
    if (targets.length === 0) return null;
    const hits = this.raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      const id = resolveSubjectId(hit.object);
      if (id) return id;
    }
    return null;
  }

  handleHover(clientX: number, clientY: number, suppressed = false): CampfireSubjectId | null {
    if (suppressed || this.disposed || !this.isZanarkandActive()) {
      this.clearHover();
      return null;
    }
    const hit = this.pickAt(clientX, clientY);
    this.hoveredId = hit;
    this.overlayRoot.classList.toggle('spira-title--hover-subject', hit !== null);
    if (hit && hit !== this.focusedId) {
      const spec = CAMPFIRE_SUBJECTS[hit];
      const verb = spec.kind === 'guardian' ? 'Listen' : 'Inspect';
      this.hoverTag.innerHTML = `<span class="spira-cf-hover__dot" style="background:${spec.accentHex}"></span><span class="spira-cf-hover__name">${escapeHtml(spec.name)}</span><span class="spira-cf-hover__verb">${verb}</span>`;
      const maxX = Math.max(24, (window.innerWidth || 1280) - 210);
      const maxY = Math.max(24, (window.innerHeight || 720) - 64);
      const px = Math.min(maxX, Math.max(16, clientX + 16));
      const py = Math.min(maxY, Math.max(16, clientY - 18));
      this.hoverTag.style.transform = `translate3d(${Math.round(px)}px, ${Math.round(py)}px, 0)`;
      this.hoverTag.classList.add('spira-cf-hover--show');
    } else {
      this.hoverTag.classList.remove('spira-cf-hover--show');
    }
    return hit;
  }

  clearHover(): void {
    this.hoveredId = null;
    this.overlayRoot.classList.remove('spira-title--hover-subject');
    this.hoverTag.classList.remove('spira-cf-hover--show');
  }

  /** Handle a non-drag primary click on the 3D canvas. Returns true if consumed. */
  handleClick(clientX: number, clientY: number): boolean {
    if (this.disposed) return false;
    if (this.isSendingVistaActive()) {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 720;
      const ndcX = (clientX / w) * 2 - 1;
      const ndcY = -(clientY / h) * 2 + 1;
      this.triggerSendingPulse(ndcX, ndcY);
      return true;
    }
    if (!this.isZanarkandActive()) return false;
    const hit = this.pickAt(clientX, clientY);
    if (hit) {
      this.focusSubject(hit);
      return true;
    }
    if (this.focusedId) {
      this.stepBack();
      return true;
    }
    return false;
  }

  focusSubject(id: CampfireSubjectId): void {
    if (this.disposed || !this.isZanarkandActive()) return;
    const wasFocused = this.focusedId !== null;
    const prevCount = this.lineCursor.get(id) ?? 0;
    const lineIdx = this.focusedId === id ? (prevCount + 1) % 2 : prevCount % 2;
    this.lineCursor.set(id, lineIdx + (this.focusedId === id ? 0 : 1));

    this.focusedId = id;
    this.lastFocusedId = id;
    this.targetInspectYaw = 0;
    this.clearHover();
    this.overlayRoot.classList.add('spira-title--focused');
    this.notifyBackdropFocus(id);

    const spec = CAMPFIRE_SUBJECTS[id];
    this.auraMat.uniforms['uPrimary']!.value.setHex(spec.primaryColor);
    this.auraMat.uniforms['uSecondary']!.value.setHex(spec.secondaryColor);
    this.motesMat.uniforms['uPrimary']!.value.setHex(spec.primaryColor);
    this.motesMat.uniforms['uSecondary']!.value.setHex(spec.secondaryColor);
    this.motesMat.uniforms['uRadius']!.value = spec.ringRadius * 0.78;
    this.auraFloorLight.color.setHex(spec.primaryColor);

    this.computeDesiredPose(id, this.desiredFocusPos, this.desiredFocusLook);
    if (!wasFocused && this.focusBlend < 0.08) {
      this.curFocusPos.copy(this.desiredFocusPos);
      this.curFocusLook.copy(this.desiredFocusLook);
      this.focusPoseReady = true;
    }

    this.renderCard(spec, lineIdx);
    audio.playSfx(wasFocused ? 'cursor-move' : 'menu-open');
  }

  /** Step to next (+1) or previous (-1) mounted Guardian around the campfire semicircle. */
  cycleGuardian(dir: 1 | -1 = 1): void {
    if (this.disposed || !this.isZanarkandActive()) return;
    const available = this.availableGuardians();
    if (available.length === 0) return;
    const cur = this.focusedId;
    const idx = cur && CAMPFIRE_SUBJECTS[cur].kind === 'guardian' ? available.indexOf(cur as CampfireGuardianId) : -1;
    const nextIdx = idx < 0 ? (dir > 0 ? 0 : available.length - 1) : (idx + dir + available.length) % available.length;
    this.focusSubject(available[nextIdx]!);
  }

  stepBack(silent = false): void {
    if (!this.focusedId) return;
    this.focusedId = null;
    this.targetInspectYaw = 0;
    this.overlayRoot.classList.remove('spira-title--focused');
    this.cardEl.classList.remove('spira-cf-card--show');
    this.notifyBackdropFocus(null);
    if (!silent) audio.playSfx('cancel');
  }

  /** Reset immediately (e.g., when switching vista via T). */
  resetImmediate(): void {
    this.focusedId = null;
    this.lastFocusedId = null;
    this.focusBlend = 0;
    this.focusVel = 0;
    this.hoverAlpha = 0;
    this.inspectYaw = 0;
    this.targetInspectYaw = 0;
    this.focusPoseReady = false;
    this.fxGroup.visible = false;
    this.clearHover();
    this.overlayRoot.classList.remove('spira-title--focused');
    this.cardEl.classList.remove('spira-cf-card--show');
    this.notifyBackdropFocus(null);
  }

  /** Handle keyboard shortcuts while a campfire subject is focused or Kilika Sending vista is active. Returns true if consumed. */
  handleKeyDown(e: KeyboardEvent): boolean {
    if (this.disposed) return false;
    if (e.code === 'Space' && this.isSendingVistaActive() && !this.isBlocked()) {
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      const tag = active?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
      e.preventDefault();
      if (!e.repeat) this.triggerSendingPulse();
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.spaceSwallowUntil = now + 140;
      return true;
    }
    if (!this.focusedId || !this.isZanarkandActive()) return false;
    if (e.code === 'Escape') {
      e.preventDefault();
      this.stepBack();
      return true;
    }
    if (e.code === 'Tab' || e.code === 'ArrowRight') {
      e.preventDefault();
      if (!e.repeat) this.cycleGuardian(e.code === 'Tab' && e.shiftKey ? -1 : 1);
      return true;
    }
    if (e.code === 'ArrowLeft') {
      e.preventDefault();
      if (!e.repeat) this.cycleGuardian(-1);
      return true;
    }
    return false;
  }

  private availableGuardians(): CampfireGuardianId[] {
    const zg = this.getZanarkandGroup();
    if (!zg) return [...GUARDIAN_SWEEP_ORDER];
    const present = GUARDIAN_SWEEP_ORDER.filter((id) => zg.getObjectByName(`campfire-hero:${id}`) !== undefined);
    return present.length > 0 ? present : [...GUARDIAN_SWEEP_ORDER];
  }

  private resolveWorldAnchor(id: CampfireSubjectId, out: Vector3): Vector3 {
    const spec = CAMPFIRE_SUBJECTS[id];
    const zg = this.getZanarkandGroup();
    const obj = zg?.getObjectByName(spec.objectName);
    if (obj) {
      obj.updateWorldMatrix(true, false);
      obj.getWorldPosition(out);
      return out;
    }
    return out.set(spec.fallbackPos[0], spec.fallbackPos[1], spec.fallbackPos[2]);
  }

  private computeDesiredPose(id: CampfireSubjectId, outCam: Vector3, outLook: Vector3): void {
    const spec = CAMPFIRE_SUBJECTS[id];
    const anchor = this.resolveWorldAnchor(id, this.scratchAnchor);
    outLook.set(anchor.x, anchor.y + spec.lookOffsetY, anchor.z);

    // Preserve authored occlusion-free framing while honoring live regrounded terrain height
    const dy = anchor.y - spec.fallbackPos[1];
    outCam.set(spec.camPos[0], spec.camPos[1] + dy, spec.camPos[2]);

    // Gently widen distance on portrait mobile so head, shoulders & aura ring remain framed
    if (this.camera.aspect < 0.85) {
      const pull = outCam.clone().sub(outLook).multiplyScalar(1.18);
      outCam.copy(outLook).add(pull);
    }
  }

  private renderCard(spec: CampfireSubjectSpec, lineIdx: number): void {
    const available = this.availableGuardians();
    const activeGuardianIdx = spec.kind === 'guardian' ? available.indexOf(spec.id as CampfireGuardianId) : -1;
    const pips = available
      .map((gid) => {
        const g = CAMPFIRE_SUBJECTS[gid];
        const active = gid === spec.id ? ' spira-cf-pip--active' : '';
        return `<button type="button" class="spira-cf-pip${active}" data-campfire-pick="${gid}" title="${escapeHtml(g.name)}" aria-label="Focus ${escapeHtml(g.name)}"></button>`;
      })
      .join('');
    const counterLabel =
      activeGuardianIdx >= 0 ? `${activeGuardianIdx + 1} / ${available.length}` : 'Relic';

    this.cardEl.style.setProperty('--cf-accent', spec.accentHex);
    this.cardEl.innerHTML = `
      <div class="spira-cf-card__edge" aria-hidden="true"></div>
      <div class="spira-cf-card__head">
        <div class="spira-cf-card__meta">
          <span class="spira-cf-card__role">${escapeHtml(spec.roleTag)}</span>
          <span class="spira-cf-card__sep" aria-hidden="true">·</span>
          <span class="spira-cf-card__epithet">${escapeHtml(spec.epithet)}</span>
        </div>
        <div class="spira-cf-card__roster" aria-label="Campfire vigil order">
          <div class="spira-cf-pips">${pips}</div>
          <span class="spira-cf-card__count">${escapeHtml(counterLabel)}</span>
        </div>
      </div>
      <div class="spira-cf-card__body">
        <h2 class="spira-cf-card__name">${escapeHtml(spec.name)}</h2>
        <p class="spira-cf-card__quote">“${escapeHtml(spec.lines[lineIdx] ?? spec.lines[0])}”</p>
      </div>
      <div class="spira-cf-card__actions">
        <button type="button" class="spira-cf-btn spira-cf-btn--icon" data-campfire-action="prev" aria-label="Previous Guardian" title="Previous Guardian (←)">‹</button>
        <button type="button" class="spira-cf-btn spira-cf-btn--primary" data-campfire-action="next">
          <span>Next Guardian</span><kbd>Tab / →</kbd>
        </button>
        <button type="button" class="spira-cf-btn" data-campfire-action="back">
          <span>Step Back</span><kbd>Esc</kbd>
        </button>
      </div>
    `;
    this.cardEl.classList.remove('spira-cf-card--pulse');
    void this.cardEl.offsetWidth;
    this.cardEl.classList.add('spira-cf-card--show', 'spira-cf-card--pulse');
  }

  private readonly onCardClick = (e: MouseEvent): void => {
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    const pick = target?.closest<HTMLElement>('[data-campfire-pick]')?.dataset['campfirePick'];
    if (isSubjectId(pick)) {
      this.focusSubject(pick);
      return;
    }
    const action = target?.closest<HTMLElement>('[data-campfire-action]')?.dataset['campfireAction'];
    if (action === 'next') this.cycleGuardian(1);
    else if (action === 'prev') this.cycleGuardian(-1);
    else if (action === 'back') this.stepBack();
  };

  /** Run right after `TitleBackdrop.update()` each frame to blend close-up camera & Sending aura FX. */
  update(dt: number, reducedMotion = false): void {
    if (this.disposed) return;
    this.syncVistaUi();
    if (!this.isZanarkandActive()) {
      if (this.focusedId || this.focusBlend > 0.001 || this.fxGroup.visible) this.resetImmediate();
      return;
    }

    const step = Math.min(Math.max(dt, 0), 0.05);
    if (!reducedMotion) this.clock += step;

    // 1. Critically-damped spring for focus blend (0 = wide vigil, 1 = close-up portrait)
    const targetBlend = this.focusedId ? 1 : 0;
    if (reducedMotion) {
      this.focusBlend = targetBlend;
      this.focusVel = 0;
    } else {
      const stiffness = 40;
      const damping = 12.6;
      const accel = (targetBlend - this.focusBlend) * stiffness - this.focusVel * damping;
      this.focusVel += accel * step;
      this.focusBlend += this.focusVel * step;
      if (Math.abs(targetBlend - this.focusBlend) < 0.0015 && Math.abs(this.focusVel) < 0.002) {
        this.focusBlend = targetBlend;
        this.focusVel = 0;
      }
    }

    // 2. Smooth pointer & close-up inspection yaw
    const pSmooth = reducedMotion ? 1 : 1 - Math.exp(-step * 4.5);
    this.smoothPointer.lerp(this.pointerTarget, pSmooth);
    this.inspectYaw += (this.targetInspectYaw - this.inspectYaw) * pSmooth;
    if (!this.focusedId) this.targetInspectYaw = 0;

    // 3. Hover ring fade & placement
    const showHover = this.hoveredId !== null && this.hoveredId !== this.focusedId;
    this.hoverAlpha += ((showHover ? 1 : 0) - this.hoverAlpha) * (reducedMotion ? 1 : 1 - Math.exp(-step * 9.5));
    if (this.hoveredId && this.hoverAlpha > 0.005) {
      const hSpec = CAMPFIRE_SUBJECTS[this.hoveredId];
      const hPos = this.resolveWorldAnchor(this.hoveredId, this.hoverAnchor);
      const footY = hSpec.kind === 'weapon' && hSpec.id !== 'staff' ? 0.05 : hPos.y + 0.03;
      this.hoverMesh.visible = true;
      this.hoverMesh.position.set(hPos.x, footY, hPos.z);
      this.hoverMesh.scale.setScalar(hSpec.ringRadius * 1.15);
      this.hoverMat.uniforms['uPrimary']!.value.setHex(hSpec.primaryColor);
      this.hoverMat.uniforms['uTime']!.value = this.clock;
      this.hoverMat.uniforms['uAlpha']!.value = this.hoverAlpha * 0.72;
    } else {
      this.hoverMesh.visible = false;
    }

    // 4. Focused Sending Aura Ring, rising motes, warm firelight rim boost & camera spring-dolly
    const activeId = this.focusedId ?? this.lastFocusedId;
    const clampedBlend = Math.max(0, Math.min(1, this.focusBlend));
    if (activeId && clampedBlend > 0.002) {
      const spec = CAMPFIRE_SUBJECTS[activeId];
      this.computeDesiredPose(activeId, this.desiredFocusPos, this.desiredFocusLook);
      if (!this.focusPoseReady || reducedMotion) {
        this.curFocusPos.copy(this.desiredFocusPos);
        this.curFocusLook.copy(this.desiredFocusLook);
        this.focusPoseReady = true;
      } else {
        const glide = 1 - Math.exp(-step * 5.2);
        this.curFocusPos.lerp(this.desiredFocusPos, glide);
        this.curFocusLook.lerp(this.desiredFocusLook, glide);
      }

      // Position Sending Aura Ring & rising motes cleanly at the subject's boots / base
      const anchor = this.resolveWorldAnchor(activeId, this.scratchAnchor);
      const footY = spec.kind === 'weapon' && spec.id !== 'staff' ? 0.045 : anchor.y + 0.035;
      this.auraMesh.visible = true;
      this.auraMesh.position.set(anchor.x, footY, anchor.z);
      this.auraMesh.scale.setScalar(spec.ringRadius * (0.86 + 0.14 * clampedBlend));
      this.auraMat.uniforms['uTime']!.value = this.clock;
      this.auraMat.uniforms['uAlpha']!.value = clampedBlend;

      this.motesPoints.visible = true;
      this.motesPoints.position.set(anchor.x, footY, anchor.z);
      this.motesMat.uniforms['uTime']!.value = this.clock;
      this.motesMat.uniforms['uAlpha']!.value = clampedBlend * 0.92;

      // Warm firelight rim boost + floor Sending light
      const flicker = 0.86 + Math.sin(this.clock * 8.1) * 0.10 + Math.cos(this.clock * 14.3) * 0.06;
      const toFireX = FIRE_X - anchor.x;
      const toFireZ = FIRE_Z - anchor.z;
      const dist = Math.max(0.01, Math.hypot(toFireX, toFireZ));
      this.warmRimLight.position.set(
        anchor.x + (toFireX / dist) * 0.9,
        footY + Math.max(0.85, spec.lookOffsetY + 0.18),
        anchor.z + (toFireZ / dist) * 0.9,
      );
      this.warmRimLight.intensity = clampedBlend * 3.8 * flicker;
      this.auraFloorLight.position.set(anchor.x, footY + 0.35, anchor.z);
      this.auraFloorLight.intensity = clampedBlend * (1.85 + 0.35 * Math.sin(this.clock * 2.6));

      // Blend from live wide vigil camera to intimate portrait close-up with living micro-breath
      this.widePos.copy(this.camera.position);
      this.wideQuat.copy(this.camera.quaternion);

      const relX = this.curFocusPos.x - this.curFocusLook.x;
      const relZ = this.curFocusPos.z - this.curFocusLook.z;
      const yaw = this.inspectYaw + (reducedMotion ? 0 : this.smoothPointer.x * 0.085);
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const breathX = reducedMotion ? 0 : Math.sin(this.clock * 0.48) * 0.036;
      const breathY = reducedMotion ? 0 : Math.cos(this.clock * 0.37) * 0.024 - this.smoothPointer.y * 0.06;

      this.finalCamPos.set(
        this.curFocusLook.x + relX * cy + relZ * sy + breathX,
        this.curFocusPos.y + breathY,
        this.curFocusLook.z - relX * sy + relZ * cy,
      );
      this.finalLookPos.set(
        this.curFocusLook.x,
        this.curFocusLook.y - (reducedMotion ? 0 : this.smoothPointer.y * 0.04),
        this.curFocusLook.z,
      );

      this.lookMat.lookAt(this.finalCamPos, this.finalLookPos, UP);
      this.focusQuat.setFromRotationMatrix(this.lookMat);

      this.camera.position.lerpVectors(this.widePos, this.finalCamPos, clampedBlend);
      this.camera.quaternion.copy(this.wideQuat).slerp(this.focusQuat, clampedBlend);
      this.camera.updateMatrixWorld();
    } else {
      this.auraMesh.visible = false;
      this.motesPoints.visible = false;
      this.warmRimLight.intensity = 0;
      this.auraFloorLight.intensity = 0;
      if (!this.focusedId) this.lastFocusedId = null;
    }

    this.fxGroup.visible = this.auraMesh.visible || this.hoverMesh.visible;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.notifyBackdropFocus(null);
    this.overlayRoot.removeEventListener('click', this.onOverlayClick);
    this.eventRoot.removeEventListener('pointermove', this.onPointerMove);
    this.eventRoot.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.overlayRoot.classList.remove('spira-title--focused', 'spira-title--hover-subject');
    this.cardEl.removeEventListener('click', this.onCardClick);
    this.cardEl.remove();
    this.sendingHintEl.removeEventListener('click', this.onSendingHintClick);
    this.sendingHintEl.remove();
    this.hoverTag.remove();
    this.auraGeo.dispose();
    this.auraMat.dispose();
    this.hoverGeo.dispose();
    this.hoverMat.dispose();
    this.motesGeo.dispose();
    this.motesMat.dispose();
    this.warmRimLight.dispose();
    this.auraFloorLight.dispose();
    this.fxGroup.removeFromParent();
  }
}
