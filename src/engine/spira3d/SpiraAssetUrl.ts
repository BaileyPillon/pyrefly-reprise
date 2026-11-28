/**
 * Shared base-path & WebGL2 capability helper for Flagship Spira 3D assets (`models-exp/`, `vistas/`).
 * Keeps `import.meta.env.BASE_URL` centralized in one module so `art-url-sources.test.ts` stays clean.
 */

export function spiraBaseUrl(): string {
  const raw = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export function spiraAssetUrl(rel: string): string {
  return `${spiraBaseUrl()}${rel.replace(/^\/+/, '')}`;
}

/**
 * True when the runtime supports WebGL2 and the user has not forced Classic 2D mode (`?mode=2d` or `?spira=classic`).
 * Headless Node/jsdom environments without WebGL2 fall back cleanly to classic 2D unless `?mode=3d` is passed.
 */
export function spira3dRuntimeEnabled(search = typeof location === 'undefined' ? '' : location.search): boolean {
  const q = new URLSearchParams(search);
  if (q.get('mode') === '2d' || q.get('spira') === 'classic') return false;
  if (q.get('mode') === '3d') return true;
  return typeof WebGL2RenderingContext !== 'undefined';
}
