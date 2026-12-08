// The app: one GameView, one PlaySession, the save, and the screens. Menus float over either the
// attract run (a bot riding your last map) or the showcase stage; a run takes the whole screen.
import { GameView } from '../render/view';
import { TouchInput } from '../game/input';
import { PlaySession, RunResult } from '../game/session';
import { Tuning, physFrom } from '../game/tuning';
import { Bot } from '../sim/bot';
import { DT, PHYS_DEFAULT_HASH, Phys, physHash } from '../sim/phys';
import { MapData, RunEvent, buildWorld } from '../sim/run';
import { Route } from '../sim/route';
import { World } from '../sim/world';
import { SaveData } from '../meta/state';
import { MAP, MAPS, waveId } from '../meta/maps';
import { CASES, ITEM } from '../meta/items';
import { FinishInfo, Rewards, STREAK_REWARDS, onFinish as metaFinish, onInspect, onRunStart, passTier, rollover, xpForLevel, skillRank } from '../meta/progress';
import { loadGhost, saveGhost, saveSoon, flush, requestPersist } from '../save/store';
import { loadMap, prefetch } from '../gen/client';
import { sfx, unlockAudio, suspendAudio, ride as rideAudio, setVolume, stopLoops } from '../audio/sfx';
import { Loadout } from '../render/rider';
import { clear, h, haptic, modal, toast } from './dom';
import { Hud } from './hud';
import { ICONS, icon, loadoutOf, speedoOf, titleOf } from './widgets';
import { rideScreen } from './home';
import { casesScreen } from './cases';
import { lockerScreen } from './locker';
import { seasonScreen } from './season';
import { meScreen } from './me';
import { resultsScreen } from './results';
import { lessonDemoDone, lessonResults, openSchool } from './school';
import { LESSON, Lesson, scoreLesson } from '../meta/school';

export type Tab = 'ride' | 'cases' | 'locker' | 'season' | 'me';
type Screen = (app: App, body: HTMLElement) => void | (() => void);
const SCREENS: Record<Tab, Screen> = { ride: rideScreen, cases: casesScreen, locker: lockerScreen, season: seasonScreen, me: meScreen };

interface Loaded {
  id: string;
  map: MapData;
  world: World;
  route: Route;
  physHash: number;
}

export class App {
  view: GameView;
  input: TouchInput;
  session: PlaySession;
  tab: Tab = 'ride';
  state: 'menu' | 'loading' | 'play' | 'results' = 'menu';
  hud: Hud | null = null;
  loaded: Loaded | null = null;
  attract = false;
  /** The Surf School lesson being ridden (or watched, with `demo`), else null. */
  lesson: Lesson | null = null;
  demo = false;
  private screen: HTMLElement | null = null;
  private cleanup: (() => void) | null = null;
  private bot = new Bot();
  private last = performance.now();
  private lands = 0;
  private riderKey = '';
  private attractTuning: Tuning | null = null;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private playId = '';
  private resultsEl: HTMLElement | null = null;
  private pauseClose: (() => void) | null = null;
  private dragging = false;
  private playStart = 0;

  constructor(canvas: HTMLCanvasElement, public root: HTMLElement, public save: SaveData) {
    this.view = new GameView(canvas);
    this.view.setQuality(save.settings.quality);
    this.input = new TouchInput(canvas, () => this.save.settings);
    this.input.enabled = false;
    this.session = new PlaySession(this.view, this.input, () => this.tuning());
    this.session.onEvent = (e) => this.onEvent(e);
    this.session.onFinish = (r) => this.onRunFinish(r);
    this.input.onInspect = () => this.inspect();
    this.input.onTouchStart = () => unlockAudio();
    setVolume(save.settings.sfx);
    rollover(save, Date.now());

    // showcase drag (menus only): from the canvas, or from the stage window in a scrolling page,
    // which lets vertical swipes scroll (the browser then cancels the pointer) and sideways ones turn
    const dragStart = (e: PointerEvent) => {
      unlockAudio();
      if (this.state !== 'menu' || this.view.mode !== 'showcase') return;
      this.dragging = true;
      this.view.showcase.pointerDown(e.clientX);
    };
    canvas.addEventListener('pointerdown', dragStart);
    root.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('.showcase-pad') && !t.closest('button, a, input')) dragStart(e);
    });
    window.addEventListener('pointermove', (e) => {
      if (this.dragging) this.view.showcase.pointerMove(e.clientX);
    });
    const dragEnd = () => {
      if (this.dragging) this.view.showcase.pointerUp();
      this.dragging = false;
    };
    window.addEventListener('pointerup', dragEnd);
    window.addEventListener('pointercancel', dragEnd);
    window.addEventListener('resize', () => this.view.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.state === 'play') this.pause();
        suspendAudio();
        void flush();
      } else {
        this.last = performance.now();
        if (this.state === 'play') void this.lockScreen();
      }
    });
    window.addEventListener('pagehide', () => void flush());
    window.addEventListener('error', (e) => this.reportError('page', e.error ?? e.message));
    window.addEventListener('unhandledrejection', (e) => this.reportError('async', e.reason));
    canvas.addEventListener('webglcontextlost', () => this.reportError('graphics', 'WebGL context lost'));
    requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------------ errors

  private reported = new Set<string>();
  /** Log, and show once on screen (a phone has no console): which part failed and the first frames. */
  reportError(where: string, e: unknown) {
    console.error(where, e);
    const msg = e instanceof Error ? `${e.message} @ ${(e.stack ?? '').split('\n').slice(0, 2).join(' ').slice(0, 160)}` : String(e);
    const key = `${where}|${msg}`;
    if (this.reported.has(key) || this.reported.size > 8) return;
    this.reported.add(key);
    toast(`Error (${where}): ${msg}`, 12000);
  }

  /** One part of the frame failing must not stop the others (a throw used to skip the 3D render). */
  private guard(where: string, f: () => void) {
    try {
      f();
    } catch (e) {
      this.reportError(where, e);
    }
  }

  // ------------------------------------------------------------------ settings

  tuning(): Tuning {
    if (this.attract) {
      if (!this.attractTuning) this.attractTuning = { ...this.save.settings, cam: 'chase', chaseDist: this.save.settings.chaseDist + 2, chaseHeight: this.save.settings.chaseHeight + 0.8, reducedMotion: true };
      return this.attractTuning;
    }
    return this.save.settings;
  }
  phys(): Phys {
    return physFrom(this.save.physOver);
  }
  get custom(): boolean {
    return physHash(this.phys()) !== PHYS_DEFAULT_HASH;
  }
  settingsChanged() {
    this.attractTuning = null;
    this.view.setQuality(this.save.settings.quality);
    setVolume(this.save.settings.sfx);
    this.commit();
  }
  commit() {
    saveSoon(this.save);
  }
  async persist() {
    return requestPersist();
  }

  // ------------------------------------------------------------------ loop

  private loop = () => {
    requestAnimationFrame(this.loop);
    // one clock for every frame time: `last` is also set from performance.now() on resume, and the
    // rAF timestamp is not guaranteed to share its origin, which could make a frame time negative
    const now = performance.now();
    const d = (now - this.last) / 1000;
    const real = d > 0 ? Math.min(0.25, d) : 0;
    this.last = now;
    if (this.view.mode === 'game' && this.loaded && (this.state === 'play' || this.state === 'results' || (this.state === 'menu' && this.attract))) {
      this.guard('sim', () => this.session.frame(real));
      if (this.hud && this.state === 'play') {
        this.guard('hud', () => {
          const m = this.hud!.update(this.session, this.input, this.save.settings, Math.min(0.1, real), real);
          if (m) {
            sfx.near();
            if (this.save.settings.haptics) haptic();
          }
        });
      }
      const r = this.session.run;
      this.guard('audio', () => rideAudio(this.session.speed, r.ps.surfing, this.state === 'play' && r.started && !r.finished && !this.session.paused));
    } else {
      this.guard('audio', () => rideAudio(0, false, false));
      this.guard('stage', () => this.view.showcase.update(real, now / 1000));
    }
    this.guard('render', () => this.view.render());
    this.view.frameTime(performance.now() - now);
  };

  // ------------------------------------------------------------------ maps

  private loadSeq = 0;
  private async ensureMap(id: string): Promise<Loaded> {
    const ph = physHash(this.phys());
    if (this.loaded && this.loaded.id === id && this.loaded.physHash === ph) return this.loaded;
    const seq = ++this.loadSeq;
    const map = await loadMap(id);
    if (seq !== this.loadSeq) throw new Error('superseded');
    const world = buildWorld(map, this.phys());
    const route = new Route(map.route);
    this.loaded = null;
    await this.view.loadMap(map, world);
    if (seq !== this.loadSeq) throw new Error('superseded');
    this.loaded = { id, map, world, route, physHash: ph };
    return this.loaded;
  }

  private async ensureRider() {
    const lo = loadoutOf(this.save);
    const key = JSON.stringify(lo);
    if (key === this.riderKey && this.view.rider) return;
    this.riderKey = key;
    await this.view.setRider(lo);
  }

  /** Background run on the home screen: the bot rides your last map. */
  async startAttract() {
    const id = this.save.lastMap && (MAP.has(this.save.lastMap) || this.save.lastMap.startsWith('wave-')) ? this.save.lastMap : 'glasswater';
    this.attract = true;
    this.attractTuning = null;
    let L: Loaded;
    try {
      L = await this.ensureMap(id);
    } catch {
      return; // a run started meanwhile
    }
    if (!this.attract || this.state !== 'menu') return;
    await this.ensureRider();
    await this.view.setGhost(null);
    // a run started during these awaits owns the session now: starting the bot here used to hand the
    // player's run to the autopilot (and drop their ghost)
    if (!this.attract || this.state !== 'menu') return;
    this.bot = new Bot();
    this.session.driver = (run, out) => this.bot.input(run, out);
    this.session.start(L.map, L.world, L.route, this.phys(), L.physHash, 0, null);
    if (this.tab === 'ride' && this.state === 'menu') this.view.mode = 'game';
    this.view.viewShift = 0.3;
  }
  stopAttract() {
    this.attract = false;
    this.session.driver = null;
    this.view.viewShift = 0;
  }

  // ------------------------------------------------------------------ menus

  private visited = new Set<Tab>();

  showMenu(tab: Tab = this.tab) {
    if (tab !== this.tab || this.state !== 'menu') this.view.showcase.hide();
    this.state = 'menu';
    this.tab = tab;
    this.input.enabled = false;
    this.cleanup?.();
    this.cleanup = null;
    if (this.screen) this.screen.remove();
    const body = h('div', { class: 'body' });
    const nav = h(
      'nav',
      { class: 'nav' },
      (['ride', 'cases', 'locker', 'season', 'me'] as Tab[]).map((t) =>
        h(
          'button',
          {
            class: t === tab ? 'on' : '',
            onclick: () => {
              if (t !== this.tab) {
                sfx.tap();
                this.showMenu(t);
              }
            },
          },
          h('span', { html: ICONS[t] }),
          { ride: 'Ride', cases: 'Cases', locker: 'Locker', season: 'Season', me: 'Me' }[t],
          this.badge(t) ? h('i', { class: 'dot' }) : null,
        ),
      ),
    );
    // lists rise in once per tab per session, not on every refresh
    const first = !this.visited.has(tab);
    this.visited.add(tab);
    this.screen = h('div', { class: `screen${first ? ' enter' : ''}` }, this.topbar(), body, nav);
    this.root.prepend(this.screen);
    if (tab === 'ride') {
      if (!this.attract) void this.startAttract();
      else if (this.loaded) this.view.mode = 'game';
      this.view.viewShift = 0.3;
    } else {
      this.view.mode = 'showcase';
    }
    const c = SCREENS[tab](this, body);
    if (c) this.cleanup = c;
  }

  refresh() {
    if (this.state === 'menu') {
      const scroll = this.screen?.querySelector('.body')?.scrollTop ?? 0;
      this.showMenu(this.tab);
      const b = this.screen?.querySelector('.body');
      if (b) b.scrollTop = scroll;
    }
  }

  private badge(t: Tab): boolean {
    const s = this.save;
    if (t === 'cases') return s.keys > 0 && Object.values(s.cases).some((n) => n > 0);
    if (t === 'locker') return s.items.some((i) => i.fresh);
    if (t === 'season') {
      const pass = passTier(s);
      for (let i = 1; i <= pass; i++) if (!s.pass.claimed.includes(i)) return true;
      if ([...s.daily.quests, ...s.weekly.quests].some((q) => q.done && !q.claimed)) return true;
      if (STREAK_REWARDS.some((r) => s.streak.count >= r.day && !s.streak.claimed.includes(r.day))) return true;
    }
    return false;
  }

  topbar(): HTMLElement {
    const s = this.save;
    const need = xpForLevel(s.level);
    const frac = s.xp / need;
    const C = 2 * Math.PI * 17;
    const ring = `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="#1a232d" stroke="#263241" stroke-width="4"/><circle cx="20" cy="20" r="17" fill="none" stroke="#ff5b2e" stroke-width="4" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}"/></svg>`;
    const rank = skillRank(s);
    const title = titleOf(s);
    return h(
      'div',
      { class: 'topbar' },
      h('button', { class: 'lvl', html: ring, onclick: () => this.showMenu('season') }, h('b', null, String(s.level))),
      h('div', { class: 'who' }, h('div', { class: 'name' }, s.name), h('div', { class: 'rank' }, title ? [h('i', null, title), ` · ${rank.name}`] : rank.name)),
      h('span', { class: 'pill num' }, icon('coin'), String(s.coins)),
      h('button', { class: 'pill num', onclick: () => this.showMenu('cases') }, icon('key'), String(s.keys)),
    );
  }

  // ------------------------------------------------------------------ runs

  /** The gold ghost: your loadout in a gold suit and trail. */
  private goldLoadout(): Loadout {
    return { ...loadoutOf(this.save), suit: { suit: 0xffc933, accent: 0xffffff, helmet: 0xffe28a, visor: 0x2a1a00, glove: 0xffc933, boot: 0xffc933 }, trail: { c1: 0xffc933, c2: 0xfff1b0, style: 0, width: 0.3 } };
  }

  /**
   * A Surf School lesson. Practice only: no rewards, records, quests or ghosts saved. The gold ghost
   * shows the line. `demo` lets the bot ride it at 0% assist while the HUD draws its thumb.
   */
  async playLesson(id: string, demo = false) {
    const l = LESSON.get(id);
    if (!l) return;
    unlockAudio();
    sfx.tap();
    this.stopAttract();
    this.state = 'loading';
    this.cleanup?.();
    this.cleanup = null;
    this.screen?.remove();
    this.screen = null;
    this.resultsEl?.remove();
    this.resultsEl = null;
    this.hud?.el.remove();
    this.hud = null;
    this.input.enabled = false;
    const loading = h('div', { class: 'screen', style: { justifyContent: 'center', alignItems: 'center', background: 'rgba(11,16,32,0.6)' } }, h('div', { class: 'dim', style: { fontWeight: '700', letterSpacing: '0.1em', textTransform: 'uppercase' } }, `Surf School · ${l.n}`), h('div', { class: 'logo', style: { fontSize: '28px' } }, l.title), h('div', { class: 'boot-bar' }, h('i')));
    this.root.prepend(loading);
    try {
      const L = await this.ensureMap(id);
      await this.ensureRider();
      const gold = !demo && L.map.author && L.physHash === PHYS_DEFAULT_HASH ? { log: L.map.author.log, assist: 0 } : null;
      await this.view.setGhost(gold ? this.goldLoadout() : null);
      this.lesson = l;
      this.demo = demo;
      this.playId = id;
      this.bot = new Bot();
      this.session.driver = demo ? (run, out) => this.bot.input(run, out) : null;
      this.session.start(L.map, L.world, L.route, this.phys(), L.physHash, demo ? 0 : this.save.settings.assist, gold);
      loading.remove();
      this.startHud();
      this.view.mode = 'game';
      this.state = 'play';
      this.input.enabled = !demo;
      this.lands = 0;
      this.playStart = performance.now();
      void this.lockScreen();
    } catch (e) {
      console.error(e);
      loading.remove();
      this.lesson = null;
      this.showMenu('ride');
    }
  }

  /** From lesson results back to the Surf School sheet on the Ride tab. */
  schoolFromResults() {
    this.toMenuFromResults('ride');
    openSchool(this);
  }

  async play(id: string) {
    this.lesson = null;
    this.demo = false;
    unlockAudio();
    sfx.tap();
    this.stopAttract();
    this.state = 'loading';
    this.cleanup?.();
    this.cleanup = null;
    this.screen?.remove();
    this.screen = null;
    const loading = h('div', { class: 'screen', style: { justifyContent: 'center', alignItems: 'center', background: 'rgba(11,16,32,0.6)' } }, h('div', { class: 'logo', style: { fontSize: '28px' } }, MAP.get(id)?.name ?? 'Daily Wave'), h('div', { class: 'boot-bar' }, h('i')));
    this.root.prepend(loading);
    try {
      const L = await this.ensureMap(id);
      await this.ensureRider();
      // ghost
      const pref = this.save.ghostPref;
      let ghost: { log: number[]; assist: number } | null = null;
      let ghostLo: Loadout | null = null;
      if (pref !== 'none') {
        const pb = pref === 'best' ? await loadGhost(id) : null;
        const g = pb as ({ log: number[]; time: number; loadout?: unknown; assist?: number; physHash?: number } | null);
        if (g && g.physHash === L.physHash) {
          ghost = { log: g.log, assist: g.assist ?? 0 };
          ghostLo = (g.loadout as Loadout) ?? loadoutOf(this.save);
        } else if (L.map.author && L.physHash === PHYS_DEFAULT_HASH) {
          ghost = { log: L.map.author.log, assist: 0 };
          ghostLo = this.goldLoadout();
        }
      }
      await this.view.setGhost(ghostLo);
      this.session.driver = null;
      this.playId = id;
      this.session.start(L.map, L.world, L.route, this.phys(), L.physHash, this.save.settings.assist, ghost);
      onRunStart(this.save, id, Date.now());
      this.commit();
      loading.remove();
      this.startHud();
      this.view.mode = 'game';
      this.state = 'play';
      this.input.enabled = true;
      this.lands = 0;
      this.playStart = performance.now();
      void this.lockScreen();
      // warm the next maps
      const i = MAPS.findIndex((m) => m.id === id);
      if (i >= 0) prefetch(MAPS.slice(i + 1, i + 3).map((m) => m.id));
    } catch (e) {
      console.error(e);
      loading.remove();
      this.showMenu('ride');
    }
  }

  private startHud() {
    this.hud?.el.remove();
    const rec = this.save.maps[this.playId];
    this.hud = new Hud({
      onPause: () => this.pause(),
      onRestart: () => this.retry(),
      onCam: () => this.toggleCam(),
      onInspect: () => this.inspect(),
      speedo: speedoOf(this.save),
      hasHoldable: !!loadoutOf(this.save).holdable,
      bestSplits: rec?.splits,
      firstRun: this.save.stats.finishes === 0,
      coach: this.save.settings.coach,
      lesson: this.lesson ?? undefined,
      demo: this.lesson && this.demo ? { onTry: () => void this.playLesson(this.playId, false) } : undefined,
    });
    this.hud.el.classList.toggle('lefty', this.save.settings.leftHand);
    this.root.prepend(this.hud.el);
  }

  retry() {
    if (!this.loaded) return;
    sfx.tap();
    this.resultsEl?.remove();
    this.resultsEl = null;
    this.pauseClose?.();
    this.pauseClose = null;
    this.session.restart();
    this.hud?.reset();
    if (!this.hud) this.startHud();
    if (this.demo) this.bot = new Bot();
    if (!this.lesson) onRunStart(this.save, this.playId, Date.now());
    this.lands = 0;
    this.state = 'play';
    this.input.enabled = !this.demo;
    this.playStart = performance.now();
  }

  /** Debug: the item catalogue as [id, def] pairs (for scripts/shots.mjs). */
  debugItems() {
    return [...ITEM.entries()];
  }

  /** Let the bot drive the current run (screenshots, demos). */
  autopilot(on: boolean) {
    if (on) {
      this.bot = new Bot();
      this.session.driver = (run, out) => this.bot.input(run, out);
    } else this.session.driver = null;
  }

  toggleCam() {
    const s = this.save.settings;
    s.cam = s.cam === 'chase' ? 'first' : 'chase';
    this.view.rig.snap();
    this.commit();
    sfx.tap();
  }

  inspect() {
    if (this.state !== 'play') return;
    const rare = Math.random() < 0.12;
    const len = this.view.inspect(rare);
    if (len > 0) {
      sfx.inspect();
      onInspect(this.save, Date.now());
      this.commit();
    }
  }

  pause() {
    if (this.state !== 'play' || this.pauseClose) return;
    this.session.paused = true;
    this.input.enabled = false;
    this.input.reset();
    stopLoops();
    const s = this.save.settings;
    const camSeg = h('div', { class: 'seg' }, (['chase', 'first'] as const).map((c) => h('button', { class: s.cam === c ? 'on' : '', onclick: () => { s.cam = c; this.commit(); camSeg.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', ['chase', 'first'][i] === c)); } }, c === 'chase' ? 'Chase' : 'First person')));
    const content = h(
      'div',
      { class: 'col' },
      h('div', { class: 'grab' }),
      h('div', { class: 'h1' }, 'Paused'),
      h('div', { class: 'set' }, h('div', { class: 'l' }, 'Camera'), camSeg),
      h('button', { class: 'btn primary big wide', onclick: () => this.resume() }, 'Resume'),
      h('div', { class: 'row' }, h('button', { class: 'btn wide', onclick: () => this.retry() }, 'Restart'), h('button', { class: 'btn wide', onclick: () => this.quit() }, 'Quit')),
    );
    this.pauseClose = modal(content, { onClose: () => { this.pauseClose = null; this.resume(); } });
  }

  resume() {
    if (this.pauseClose) {
      const c = this.pauseClose;
      this.pauseClose = null;
      c();
    }
    if (this.state !== 'play') return;
    this.session.paused = false;
    this.input.enabled = !this.demo;
    this.last = performance.now();
  }

  quit() {
    const c = this.pauseClose;
    this.pauseClose = null;
    c?.();
    this.resultsEl?.remove();
    this.resultsEl = null;
    this.hud?.el.remove();
    this.hud = null;
    this.input.enabled = false;
    this.session.paused = false;
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
    this.save.stats.playSeconds += Math.round((performance.now() - this.playStart) / 1000);
    this.commit();
    stopLoops();
    this.state = 'menu';
    const wasLesson = !!this.lesson;
    this.lesson = null;
    this.demo = false;
    this.session.driver = null;
    this.showMenu('ride');
    if (wasLesson) openSchool(this);
  }

  private async lockScreen() {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (wl && !this.wakeLock) this.wakeLock = await wl.request('screen');
    } catch {
      /* not allowed */
    }
  }

  private onEvent(e: RunEvent) {
    if (this.attract || this.state !== 'play') return;
    const hap = this.save.settings.haptics;
    if (e.t === 'start') sfx.start();
    else if (e.t === 'gate') {
      const ahead = this.hud?.split(e.stage, e.tick * DT) ?? null;
      sfx.gate(ahead);
      if (hap) haptic();
    } else if (e.t === 'respawn') {
      this.hud?.flash();
      sfx.respawn();
      if (hap) haptic();
    } else if (e.t === 'land') {
      this.lands++;
      if (e.speed > 300) {
        sfx.land(e.speed);
        if (e.speed > 900) this.view.rig.shake = Math.min(0.12, e.speed / 20000);
      }
    }
  }

  private onRunFinish(r: RunResult) {
    if (this.attract) {
      setTimeout(() => {
        if (this.attract && this.loaded) {
          this.bot = new Bot();
          this.session.restart();
        }
      }, 1800);
      return;
    }
    if (this.state !== 'play') return;
    if (this.lesson) {
      this.lessonFinish(r);
      return;
    }
    this.state = 'results';
    this.input.enabled = false;
    this.input.reset();
    const s = this.save;
    const prevRec = s.maps[r.map.id] ? { ...s.maps[r.map.id] } : null;
    const info: FinishInfo = {
      mapId: r.map.id,
      time: r.time,
      assist: r.assist,
      maxSpeed: r.maxSpeed,
      respawns: r.respawns,
      lands: this.lands,
      distance: this.loaded?.route.length ?? 0,
      splits: r.splits,
      custom: this.custom,
      medals: r.map.medals,
    };
    const rw: Rewards = metaFinish(s, info, Date.now());
    s.stats.playSeconds += Math.round((performance.now() - this.playStart) / 1000);
    this.playStart = performance.now();
    if (!info.custom && (prevRec?.best === undefined || r.time < prevRec.best)) {
      void saveGhost(r.map.id, r.log, { time: r.time, assist: r.assist, physHash: r.physHash, loadout: loadoutOf(s) });
    }
    this.commit();
    sfx.finish(rw.medal);
    if (s.settings.haptics) haptic();
    if (s.stats.finishes === 1) void this.persist();
    this.hud?.el.remove();
    this.hud = null;
    this.resultsEl = resultsScreen(this, r, rw, prevRec);
    this.root.prepend(this.resultsEl);
  }

  private lessonFinish(r: RunResult) {
    const l = this.lesson!;
    this.state = 'results';
    this.input.enabled = false;
    this.input.reset();
    this.hud?.el.remove();
    this.hud = null;
    let el: HTMLElement;
    if (this.demo) {
      sfx.finish(0);
      el = lessonDemoDone(this, l);
    } else {
      const score = scoreLesson(l, r.coach, r.time, r.map.medals?.gold, r.respawns);
      const prev = this.save.school[l.id] ?? 0;
      if (!this.custom && score.stars > prev) {
        this.save.school[l.id] = score.stars;
        this.commit();
      }
      sfx.finish(score.stars - 1);
      if (this.save.settings.haptics) haptic();
      el = lessonResults(this, l, score, r, prev);
    }
    this.resultsEl = el;
    this.root.prepend(el);
  }

  /** The map after this one in the list (for the results screen). */
  nextMap(id: string): string | null {
    const i = MAPS.findIndex((m) => m.id === id);
    for (let j = i + 1; j < MAPS.length; j++) if (MAPS[j].unlockLevel <= this.save.level) return MAPS[j].id;
    return null;
  }

  todayWave(): string {
    return waveId(Date.now());
  }

  caseName(id: string): string {
    return CASES.find((c) => c.id === id)?.name ?? id;
  }
  itemName(defId: string): string {
    return ITEM.get(defId)?.name ?? defId;
  }

  playFromResults(id: string) {
    this.resultsEl?.remove();
    this.resultsEl = null;
    void this.play(id);
  }

  toMenuFromResults(tab: Tab = 'ride') {
    this.lesson = null;
    this.demo = false;
    this.session.driver = null;
    this.resultsEl?.remove();
    this.resultsEl = null;
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
    this.state = 'menu';
    this.showMenu(tab);
  }

  clearRoot() {
    clear(this.root);
  }
}
