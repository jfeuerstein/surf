// IndexedDB persistence (never cookies or localStorage for the save), storage.persist(), ghosts
// stored per map, and a compact export code for moving the save between Safari and the Home Screen
// app (they have separate storage on iOS).
import { SaveData, migrate, newSave } from '../meta/state';

const DB = 'rampline';
const STORE = 'kv';
let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
async function get<T>(key: string): Promise<T | undefined> {
  const d = await db();
  return new Promise((res, rej) => {
    const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
    r.onsuccess = () => res(r.result as T | undefined);
    r.onerror = () => rej(r.error);
  });
}
async function put(key: string, v: unknown): Promise<void> {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, 'readwrite');
    t.objectStore(STORE).put(v, key);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}

export async function loadSave(): Promise<SaveData> {
  try {
    const s = await get<SaveData>('save');
    if (s) return migrate(s);
  } catch (e) {
    console.warn('save load failed', e);
  }
  return newSave(Date.now());
}

let timer = 0;
let pending: SaveData | null = null;
export function saveSoon(s: SaveData) {
  pending = s;
  if (timer) return;
  timer = window.setTimeout(flush, 400);
}
export async function flush() {
  timer = 0;
  if (!pending) return;
  const s = pending;
  pending = null;
  try {
    await put('save', JSON.parse(JSON.stringify(s)));
  } catch (e) {
    console.warn('save failed', e);
  }
}

export async function requestPersist(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function saveGhost(key: string, log: number[], meta: Record<string, unknown>) {
  await put('ghost:' + key, { log: Int32Array.from(log), ...meta });
}
export async function loadGhost(key: string): Promise<{ log: number[]; time: number; loadout?: unknown } | null> {
  const g = await get<{ log: Int32Array; time: number; loadout?: unknown }>('ghost:' + key);
  return g ? { ...g, log: Array.from(g.log) } : null;
}

// ---------------------------------------------------------------- export code

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') return bytes;
  const cs = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(cs).arrayBuffer());
}
async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const ds = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(ds).arrayBuffer());
}
function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64(s: string): Uint8Array {
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i);
  return out;
}
function sum(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36).slice(0, 4);
}

export async function exportCode(s: SaveData): Promise<string> {
  const json = JSON.stringify(s);
  const z = await deflate(new TextEncoder().encode(json));
  const body = (typeof CompressionStream === 'undefined' ? 'J' : 'Z') + b64(z);
  return `RL1.${sum(body)}.${body}`;
}

export async function importCode(code: string): Promise<SaveData> {
  const c = code.trim().replace(/\s+/g, '');
  const m = /^RL1\.([0-9a-z]{1,4})\.([JZ])(.+)$/.exec(c);
  if (!m) throw new Error('That does not look like a Rampline save code.');
  if (sum(m[2] + m[3]) !== m[1]) throw new Error('The code is incomplete or mistyped (checksum failed).');
  const raw = unb64(m[3]);
  const bytes = m[2] === 'Z' ? await inflate(raw) : raw;
  const s = JSON.parse(new TextDecoder().decode(bytes)) as SaveData;
  if (s.v !== 1) throw new Error('Unknown save version.');
  return migrate(s);
}

export async function writeSave(s: SaveData) {
  await put('save', JSON.parse(JSON.stringify(s)));
}
