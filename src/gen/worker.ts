// Map generation off the main thread: the generator rides the bot while it lays ramps, which
// takes long enough on a phone to drop frames if it ran on the UI thread.
import { getMap } from '../meta/maps';

self.onmessage = (e: MessageEvent<{ id: string; req: number }>) => {
  const { id, req } = e.data;
  try {
    const t0 = performance.now();
    const map = getMap(id);
    (self as unknown as Worker).postMessage({ req, map, ms: performance.now() - t0 });
  } catch (err) {
    (self as unknown as Worker).postMessage({ req, error: String((err as Error)?.message ?? err) });
  }
};
