// Tiny DOM helpers.
type Child = Node | string | number | null | undefined | false | Child[];
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> | null = null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props)
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'html') el.innerHTML = String(v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  append(el, kids);
  return el;
}
function append(el: Node, kids: Child[]) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
  }
}

export function clear(el: HTMLElement) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

let toastEl: HTMLElement | null = null;
export function toast(msg: string, ms = 2200) {
  if (!toastEl) {
    toastEl = h('div', { class: 'toast' });
    document.body.appendChild(toastEl);
  }
  const t = h('div', { class: 'toast-item' }, msg);
  toastEl.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

export function modal(content: HTMLElement, opts: { onClose?: () => void; cls?: string } = {}): () => void {
  const back = h('div', { class: 'modal-back ' + (opts.cls ?? '') });
  const card = h('div', { class: 'modal-card' }, content);
  back.appendChild(card);
  const close = () => {
    back.remove();
    opts.onClose?.();
  };
  back.addEventListener('click', (e) => {
    if (e.target === back) close();
  });
  document.getElementById('ui')!.appendChild(back);
  return close;
}

export function fmtTime(t: number | undefined): string {
  if (t === undefined || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}
export function fmtDelta(d: number): string {
  return (d < 0 ? '−' : '+') + Math.abs(d).toFixed(2);
}

/** iOS haptic tick: toggling a switch checkbox inside a user gesture (iOS 18+). No-op elsewhere. */
let hapticLabel: HTMLLabelElement | null = null;
export function haptic() {
  try {
    if (!hapticLabel) {
      const inp = h('input', { type: 'checkbox', switch: true, id: 'hap', style: { display: 'none' } });
      hapticLabel = h('label', { for: 'hap', style: { display: 'none' } });
      document.body.append(inp, hapticLabel);
    }
    hapticLabel.click();
  } catch {
    /* ignore */
  }
}
