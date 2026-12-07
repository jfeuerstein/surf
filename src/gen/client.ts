// Main-thread side of map generation: one worker, a request queue and a cache. Falls back to
// generating on the main thread if workers are unavailable.
import { getMap } from '../meta/maps';
import { MapData } from '../sim/run';

const cache = new Map<string, Promise<MapData>>();
let worker: Worker | null = null;
let req = 0;
const waiting = new Map<number, { res: (m: MapData) => void; rej: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ req: number; map?: MapData; error?: string }>) => {
      const w = waiting.get(e.data.req);
      if (!w) return;
      waiting.delete(e.data.req);
      if (e.data.map) w.res(e.data.map);
      else w.rej(new Error(e.data.error ?? 'generation failed'));
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.rej(new Error('worker failed'));
      waiting.clear();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

export function loadMap(id: string): Promise<MapData> {
  let p = cache.get(id);
  if (p) return p;
  const w = getWorker();
  p = w
    ? new Promise<MapData>((res, rej) => {
        const r = ++req;
        waiting.set(r, { res, rej });
        w.postMessage({ id, req: r });
      }).catch(() => getMap(id))
    : Promise.resolve().then(() => getMap(id));
  cache.set(id, p);
  return p;
}

/** Warm the cache for maps the player is likely to open next. */
export function prefetch(ids: string[]) {
  const go = () => ids.forEach((id) => void loadMap(id));
  if ('requestIdleCallback' in window) (window as Window & { requestIdleCallback: (f: () => void) => void }).requestIdleCallback(go);
  else setTimeout(go, 500);
}
