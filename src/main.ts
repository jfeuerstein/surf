// Boot: load the save, ask for persistent storage, register the service worker (update on prompt),
// build the app and show the Ride tab.
import '@fontsource/barlow-condensed/latin-600-italic.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-700-italic.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import '@fontsource/barlow-condensed/latin-900-italic.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import './ui/style.css';
import { loadSave, flush } from './save/store';
import { App } from './ui/app';
import { h, toast } from './ui/dom';
import { prefetch, loadMap } from './gen/client';
import { MAPS } from './meta/maps';

async function boot() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const ui = document.getElementById('ui')!;
  // no page scrolling, pinch zoom or double-tap zoom anywhere outside lists
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  document.addEventListener(
    'touchmove',
    (e) => {
      const t = e.target as HTMLElement;
      if (!t.closest('.body, .modal-card, .chips, .pass, .scroll, textarea, input[type=range]')) e.preventDefault();
    },
    { passive: false },
  );

  const save = await loadSave();
  // first map in the background while the boot screen is up
  const first = save.lastMap && MAPS.some((m) => m.id === save.lastMap) ? save.lastMap : 'glasswater';
  void loadMap(first);
  let app: App;
  try {
    app = new App(canvas, ui, save);
  } catch (e) {
    console.error(e);
    ui.append(h('div', { class: 'screen', style: { justifyContent: 'center', padding: '30px', textAlign: 'center' } }, h('div', { class: 'h1' }, 'WebGL is not available'), h('div', { class: 'dim' }, 'Rampline needs WebGL. Try Safari or Chrome with hardware acceleration on.')));
    document.getElementById('boot')?.classList.add('out');
    return;
  }
  (window as unknown as { rampline: App }).rampline = app;
  app.showMenu('ride');
  setTimeout(() => document.getElementById('boot')?.classList.add('out'), 250);
  setTimeout(() => document.getElementById('boot')?.remove(), 900);
  prefetch(MAPS.slice(0, 3).map((m) => m.id));
  if (save.stats.finishes > 0) void app.persist();
  void registerSW();
  window.addEventListener('beforeunload', () => void flush());
}

async function registerSW() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  try {
    const { registerSW } = await import('virtual:pwa-register');
    const update = registerSW({
      onNeedRefresh() {
        const ui = document.getElementById('ui')!;
        const bar = h(
          'div',
          // only the card takes touches, and it hides during runs and overlays (style.css): a full-width
          // strip here sat in the thumb zone and swallowed the hold to drop in
          { class: 'toast update' },
          h('div', { class: 'toast-item' }, 'A new version is ready.', h('button', { class: 'btn small primary', onclick: () => void update(true) }, 'Update')),
        );
        ui.append(bar);
      },
      onOfflineReady() {
        toast('Ready to play offline');
      },
    });
  } catch (e) {
    console.warn('sw', e);
  }
}

void boot();
