/**
 * Drop-In Meshy PBR Asset Manifest (`src/engine/spira3d/SpiraPbrManifest.ts`).
 *
 * Centralizes custom stylized PBR GLB resolution for all flagship bosses,
 * summons, and Gullwings dresspheres:
 *  1. Checks `public/models-exp/spira-pbr/<id>.glb` first (Bailey's custom Meshy PBR drop-in folder).
 *  2. Falls back to verified local AI-sculpted PBR assets (e.g. `models-exp/yrp/bahamut-ai-rigged.glb`).
 *  3. Falls back cleanly to local dev converted models (`models-exp/spira/` & `models-exp/evrae/`)
 *     while the remaining custom Meshy boss sculpts are being produced.
 *
 * Pure resolution helpers (no Three.js or DOM dependencies) so unit tests verify the contract cleanly.
 */

export interface SpiraPbrAssetSpec {
  readonly id: string;
  /** Primary drop-in stylized Meshy PBR GLB path (relative to `public/`). */
  readonly pbrFile: string;
  /** Optional secondary PBR animation pack (e.g. `bahamut-ai-anims.glb`). */
  readonly pbrAnimsFile?: string;
  /** Local development fallback GLB when the custom Meshy PBR file is not yet on disk. */
  readonly fallbackFile: string | null;
  /** Target live posed height in arena meters (`y = 0` flush at feet). */
  readonly targetHeight: number;
  /** Default facing yaw (radians around +Y, 0 faces +Z). */
  readonly yaw: number;
  /** Optional hover elevation off `y = 0` (e.g. Evrae airborne above prow). */
  readonly liftY?: number;
  /** Subtle self-lift for darker local fallback textures; custom PBR files automatically use `0.06`. */
  readonly fallbackEmissiveLift?: number;
  /** Optional glowing spirit core color if this actor is a fused/aura part (e.g. Mortiorchis). */
  readonly spiritCoreColor?: number;
}

export const SPIRA_PBR_DIR = 'models-exp/spira-pbr';

let pbrIndexPromise: Promise<ReadonlySet<string>> | null = null;

/**
 * Fetch the tiny `public/spira-pbr-index.json` allow-list once so drop-in PBR GLBs load cleanly
 * with ZERO speculative 404 console errors when the drop-in folder is empty.
 */
export function loadSpiraPbrIndex(base = '/'): Promise<ReadonlySet<string>> {
  if (!pbrIndexPromise) {
    const cleanBase = base.endsWith('/') ? base : `${base}/`;
    pbrIndexPromise = fetch(`${cleanBase}spira-pbr-index.json`)
      .then((res) => (res.ok ? (res.json() as Promise<unknown>) : []))
      .then((list) => new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []))
      .catch(() => new Set<string>());
  }
  return pbrIndexPromise;
}

/** Canonical drop-in manifest for all Flagship 3D bosses & extra Aeons. */
export const SPIRA_PBR_MANIFEST: Readonly<Record<string, SpiraPbrAssetSpec>> = {
  'seymour-flux': {
    id: 'seymour-flux',
    pbrFile: `${SPIRA_PBR_DIR}/seymour-flux.glb`,
    fallbackFile: 'models-exp/spira/seymour-flux.glb',
    targetHeight: 4.1,
    yaw: -0.78,
    fallbackEmissiveLift: 0.34,
  },
  mortiorchis: {
    id: 'mortiorchis',
    pbrFile: `${SPIRA_PBR_DIR}/mortiorchis.glb`,
    fallbackFile: null,
    targetHeight: 2.4,
    yaw: -Math.PI / 2 + 0.2,
    spiritCoreColor: 0xc26eff,
  },
  evrae: {
    id: 'evrae',
    pbrFile: `${SPIRA_PBR_DIR}/evrae.glb`,
    fallbackFile: 'models-exp/evrae/evrae-anims.glb',
    targetHeight: 4.5,
    yaw: -Math.PI / 2 + 0.52,
    liftY: 0.55,
    fallbackEmissiveLift: 0.24,
  },
  yunalesca: {
    id: 'yunalesca',
    pbrFile: `${SPIRA_PBR_DIR}/yunalesca.glb`,
    fallbackFile: 'models-exp/spira/yunalesca.glb',
    targetHeight: 4.5,
    yaw: -0.45,
    liftY: 0.24,
    fallbackEmissiveLift: 0.44,
  },
  'braskas-final-aeon': {
    id: 'braskas-final-aeon',
    pbrFile: `${SPIRA_PBR_DIR}/braskas-final-aeon.glb`,
    fallbackFile: 'models-exp/spira/bfa.glb',
    targetHeight: 4.6,
    yaw: -0.46,
    fallbackEmissiveLift: 0.38,
  },
  'yu-pagoda-left': {
    id: 'yu-pagoda-left',
    pbrFile: `${SPIRA_PBR_DIR}/yu-pagoda.glb`,
    fallbackFile: 'models-exp/spira/pagoda-l.glb',
    targetHeight: 2.5,
    yaw: -Math.PI / 2 + 0.45,
    fallbackEmissiveLift: 0.28,
  },
  'yu-pagoda-right': {
    id: 'yu-pagoda-right',
    pbrFile: `${SPIRA_PBR_DIR}/yu-pagoda.glb`,
    fallbackFile: 'models-exp/spira/pagoda-r.glb',
    targetHeight: 2.5,
    yaw: -Math.PI / 2 + 0.65,
    fallbackEmissiveLift: 0.28,
  },
  bahamut: {
    id: 'bahamut',
    pbrFile: `${SPIRA_PBR_DIR}/bahamut.glb`,
    pbrAnimsFile: 'models-exp/yrp/bahamut-ai-anims.glb',
    fallbackFile: 'models-exp/spira/bahamut-ffx.glb',
    targetHeight: 3.8,
    yaw: Math.PI / 2 - 0.45,
    fallbackEmissiveLift: 0.22,
  },
  anima: {
    id: 'anima',
    pbrFile: `${SPIRA_PBR_DIR}/anima.glb`,
    fallbackFile: 'models-exp/spira/anima-ffx.glb',
    targetHeight: 3.9,
    yaw: Math.PI / 2 - 0.45,
    fallbackEmissiveLift: 0.24,
  },
};

export interface CandidateAssetUrl {
  readonly relPath: string;
  readonly source: 'pbr-dropin' | 'fallback';
  readonly emissiveLift: number;
}

/**
 * Return ordered candidate GLB paths for a flagship actor id:
 *  1. Custom Meshy PBR drop-in (`models-exp/spira-pbr/<id>.glb`) with clean low emissive lift (`0.06`)
 *  2. Local fallback GLB (if provided) with calibrated texture emissive lift
 */
export function candidateAssetPaths(id: string, explicitFallback?: string | null, explicitLift?: number): CandidateAssetUrl[] {
  const entry = SPIRA_PBR_MANIFEST[id];
  const out: CandidateAssetUrl[] = [];
  if (entry) {
    out.push({ relPath: entry.pbrFile, source: 'pbr-dropin', emissiveLift: 0.06 });
    const fb = explicitFallback !== undefined ? explicitFallback : entry.fallbackFile;
    if (fb) {
      out.push({ relPath: fb, source: 'fallback', emissiveLift: explicitLift ?? entry.fallbackEmissiveLift ?? 0.24 });
    }
  } else if (explicitFallback) {
    out.push({ relPath: `${SPIRA_PBR_DIR}/${id}.glb`, source: 'pbr-dropin', emissiveLift: 0.06 });
    out.push({ relPath: explicitFallback, source: 'fallback', emissiveLift: explicitLift ?? 0.24 });
  }
  return out;
}

/** Query helper: `?stage=rip` forces local converted stages; default is now the real compressed FFX HD stages (`spira-stages/`). */
export function rippedStageForced(search = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('stage') === 'rip';
}

/** Query helper: `?stage=modular` falls back to procedural modular arenas instead of real FFX HD stages. */
export function modularStageForced(search = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('stage') === 'modular';
}

/** Query helper: `?vault=2d` or `?board=classic` reveals the 19 legacy 2D chapters in the Atlas. */
export function vault2dEnabled(search = typeof location === 'undefined' ? '' : location.search): boolean {
  const q = new URLSearchParams(search);
  return q.get('vault') === '2d' || q.get('vault') === '1' || q.get('board') === 'classic';
}
