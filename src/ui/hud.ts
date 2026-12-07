// In-run HUD: timer, progress with gate ticks, speed (in the equipped speedometer style), split and
// ghost deltas, call-outs, the thumb guide and the run buttons. Nothing here takes touches except
// the buttons, which sit above the thumb zone.
import { PlaySession } from '../game/session';
import { TouchInput } from '../game/input';
import { Tuning } from '../game/tuning';
import { fmtDelta, fmtTime, h } from './dom';
import { ICONS, dialSvg, svgIcon } from './widgets';

export interface HudOpts {
  onPause: () => void;
  onRestart: () => void;
  onCam: () => void;
  onInspect: () => void;
  speedo: { style: string; color: string };
  hasHoldable: boolean;
  bestSplits?: number[];
  firstRun: boolean;
}

const MILESTONES = [1000, 1500, 2000, 2500, 3000];

export class Hud {
  el: HTMLElement;
  private timer: HTMLElement;
  private timerMain: HTMLElement;
  private timerCs: HTMLElement;
  private lastTimer = '';
  private progI: HTMLElement;
  private gd: HTMLElement;
  private speedB: HTMLElement;
  private dialNeedle: SVGElement | null = null;
  private splitEl: HTMLElement;
  private callEl: HTMLElement;
  private hint: HTMLElement;
  private guide: HTMLElement;
  private anc: HTMLElement;
  private dz: HTMLElement;
  private th: HTMLElement;
  private zone: HTMLElement;
  private fps: HTMLElement;
  private flashEl: HTMLElement;
  private splitT = 0;
  private hit = new Set<number>();
  private lastSpeedShown = -1;
  private fpsAcc: number[] = [];

  constructor(private o: HudOpts) {
    const btn = (icon: string, on: () => void, label: string) =>
      h('button', { class: 'hbtn', html: icon, 'aria-label': label, onpointerdown: (e: Event) => e.stopPropagation(), onclick: on });
    this.timerMain = h('span', null, '0:00');
    this.timerCs = h('span', { class: 'cs' }, '.00');
    this.timer = h('div', { class: 'timer num' }, this.timerMain, this.timerCs);
    this.progI = h('i', { style: { width: '0%' } });
    const prog = h('div', { class: 'prog' }, this.progI);
    this.gd = h('div', { class: 'gd num hidden' });
    const st = o.speedo.style;
    this.speedB = h('b', null, '0');
    const speed = h('div', { class: `speed ${st}` });
    speed.style.setProperty('--sc', o.speedo.color);
    if (st === 'needle' || st === 'radar') {
      speed.insertAdjacentHTML('beforeend', dialSvg(o.speedo.color, 0));
      this.dialNeedle = speed.querySelector('.ndl');
    }
    speed.append(this.speedB, h('small', null, 'u/s'));
    this.splitEl = h('div', { class: 'split num' });
    this.callEl = h('div', { class: 'call' });
    this.hint = h(
      'div',
      { class: 'hint' },
      h('div', { class: 'pulse' }),
      'Hold to drop in',
      h('small', null, o.firstRun ? 'Thumb down grips the ramp. Slide sideways to turn. Lift to fly.' : 'Slide to turn · lift to fly · double-tap to inspect'),
    );
    this.anc = h('div', { class: 'anc' });
    this.dz = h('div', { class: 'dz' });
    this.th = h('div', { class: 'th' });
    this.guide = h('div', { class: 'guide' }, this.anc, this.dz, this.th);
    this.zone = h('div', { class: 'zone' });
    this.fps = h('div', { class: 'fps hidden' });
    this.flashEl = h('div', { class: 'flash' });
    this.el = h(
      'div',
      { class: 'hud' },
      this.zone,
      this.flashEl,
      h('div', { class: 'tl' }, btn(ICONS.pause, o.onPause, 'Pause'), btn(ICONS.restart, o.onRestart, 'Restart')),
      h('div', { class: 'tr' }, btn(ICONS.cam, o.onCam, 'Camera'), o.hasHoldable ? btn(ICONS.hand, o.onInspect, 'Inspect') : null),
      h('div', { class: 'top' }, this.timer, prog, this.gd),
      speed,
      this.splitEl,
      this.callEl,
      this.hint,
      this.guide,
      this.fps,
    );
  }

  reset() {
    this.hit.clear();
    this.splitEl.classList.remove('show');
    this.hint.classList.remove('hidden');
    this.callEl.className = 'call';
    this.lastSpeedShown = -1;
  }

  /** Gate crossed: show the split against the best run's split at the same gate. */
  split(stage: number, time: number): boolean | null {
    const best = this.o.bestSplits?.[stage];
    let ahead: boolean | null = null;
    if (best !== undefined) {
      const d = time - best;
      ahead = d <= 0;
      this.splitEl.textContent = `${fmtTime(time)}  ${fmtDelta(d)}`;
      this.splitEl.className = `split num show ${ahead ? 'ahead' : 'behind'}`;
    } else {
      this.splitEl.textContent = fmtTime(time);
      this.splitEl.className = 'split num show';
    }
    this.splitT = 2.2;
    return ahead;
  }

  call(text: string) {
    this.callEl.textContent = text;
    this.callEl.className = 'call';
    void this.callEl.offsetWidth;
    this.callEl.className = 'call go';
  }

  flash() {
    this.flashEl.className = 'flash';
    void this.flashEl.offsetWidth;
    this.flashEl.className = 'flash go';
  }

  /** Returns a milestone speed if one was just crossed this frame. */
  update(s: PlaySession, input: TouchInput, t: Tuning, dt: number, realDt: number): number | null {
    const r = s.run;
    const ts = fmtTime(r.time);
    if (ts !== this.lastTimer) {
      // hundredths dimmer and smaller, so the eye reads the seconds
      const dot = ts.lastIndexOf('.');
      this.timerMain.textContent = ts.slice(0, dot);
      this.timerCs.textContent = ts.slice(dot);
      this.lastTimer = ts;
    }
    if (r.started) this.hint.classList.add('hidden');
    this.progI.style.width = `${Math.min(100, (r.started ? r.progress() : 0) * 100).toFixed(1)}%`;
    const sp = Math.round(s.speed);
    if (sp !== this.lastSpeedShown) {
      this.speedB.textContent = String(sp);
      this.lastSpeedShown = sp;
      if (this.dialNeedle) {
        const k = Math.min(1, sp / 3500);
        this.dialNeedle.style.transform = `rotate(${-90 + k * 180}deg)`;
        const arc = this.dialNeedle.parentElement?.querySelector('.arc') as SVGElement | null;
        if (arc) arc.setAttribute('stroke-dashoffset', (157 * (1 - k)).toFixed(1));
      }
    }
    const gdv = s.ghostDelta();
    if (gdv === null || !r.started) this.gd.classList.add('hidden');
    else {
      this.gd.classList.remove('hidden');
      const txt = (gdv > 0 ? '+' : '\u2212') + Math.abs(gdv).toFixed(2);
      if (this.gd.dataset.t !== txt) {
        this.gd.innerHTML = svgIcon('ghost') + txt;
        this.gd.dataset.t = txt;
      }
      this.gd.className = `gd num ${gdv > 0 ? 'behind' : 'ahead'}`;
    }
    if (this.splitT > 0) {
      this.splitT -= dt;
      if (this.splitT <= 0) this.splitEl.classList.remove('show');
    }
    // thumb guide
    const g = input.guide;
    this.zone.style.top = `${t.touchTop * 100}%`;
    this.zone.style.opacity = r.started ? '0' : '1';
    if (g && t.scheme === 'thumb' && t.thumbMode === 'rate') {
      this.guide.classList.remove('hidden');
      const dx = g.x - g.ax;
      const ad = Math.abs(dx);
      const o = Math.min(1, Math.max(0, (ad - t.deadzone) / Math.max(1, t.fullOffset - t.deadzone)));
      this.anc.style.transform = `translate(${g.ax}px, ${g.y}px)`;
      this.th.style.transform = `translate(${g.x}px, ${g.y}px)`;
      this.dz.style.transform = `translate(${g.ax - t.fullOffset}px, ${g.y}px)`;
      this.dz.style.width = `${t.fullOffset * 2}px`;
      this.th.className = `th ${o >= t.hardFrac ? 'hard' : ad <= t.deadzone ? 'grip' : ''}`;
    } else this.guide.classList.add('hidden');
    // fps
    if (t.showFps) {
      this.fpsAcc.push(realDt);
      if (this.fpsAcc.length >= 30) {
        const avg = this.fpsAcc.reduce((a, b) => a + b, 0) / this.fpsAcc.length;
        const worst = Math.max(...this.fpsAcc);
        this.fps.textContent = `${(1 / avg).toFixed(0)} fps · worst ${(worst * 1000).toFixed(0)} ms · ${s.debug()}`;
        this.fpsAcc.length = 0;
      }
      this.fps.classList.remove('hidden');
    } else this.fps.classList.add('hidden');
    // speed milestones
    let crossed: number | null = null;
    for (const m of MILESTONES)
      if (sp >= m && !this.hit.has(m)) {
        this.hit.add(m);
        crossed = m;
      }
    if (crossed) this.call(`${crossed} u/s`);
    return crossed;
  }
}
