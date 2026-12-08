// Headless screenshots of the built game at iPhone size (390x844), for checking the look without a
// phone. Builds nothing: run `npx vite build` first. Fails if the page logs an error.
//   node scripts/shots.mjs            all shots into shots/
//   node scripts/shots.mjs home run   only the named ones
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const only = process.argv.slice(2);
const want = (n) => only.length === 0 || only.includes(n);
const OUT = new URL('../shots/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const PORT = 4179;

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'pipe', detached: true });
const stopServer = () => {
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    /* gone */
  }
};
await new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('preview did not start')), 20000);
  server.stdout.on('data', (d) => {
    if (String(d).includes(String(PORT))) {
      clearTimeout(t);
      res();
    }
  });
});

process.on('exit', () => stopServer());
process.on('uncaughtException', (e) => {
  console.error(e);
  stopServer();
  process.exit(1);
});
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DPR ?? 1), isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
  if (process.env.VERBOSE) console.log('[page]', m.type(), m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  await page.screenshot({ path: `${OUT}${name}.png` });
  console.log('shot', name);
};
const app = (fn, arg) => page.evaluate(fn, arg);
const tab = async (label) => {
  await page.locator('.nav button', { hasText: label }).click();
  await wait(1500);
};

await page.goto(`http://127.0.0.1:${PORT}/`);
await page.waitForFunction(() => window.rampline && !document.getElementById('boot'), null, { timeout: 30000 });
// wait for the attract run to load and settle
await page.waitForFunction(() => window.rampline.loaded && window.rampline.view.mode === 'game', null, { timeout: 60000 });
await wait(2500);
if (want('home')) await shot('01-home');

// Surf School: lesson sheet, list, the coach riding a lesson, a tip, lesson results
if (want('school')) {
  const step = (n, dt = 0.1) => app(([n, dt]) => { for (let k = 0; k < n; k++) window.rampline.session.frame(dt); return window.rampline.state; }, [n, dt]);
  const toEnd = async () => {
    for (let i = 0; i < 600; i++) if ((await step(5)) === 'results') break;
    await wait(1200);
  };
  await page.locator('.hero .btn.primary', { hasText: 'Surf School' }).click();
  await wait(1600);
  await shot('17-lesson-sheet');
  await page.locator('.modal-card .btn', { hasText: 'All lessons' }).click();
  await wait(900);
  await shot('18-school');
  await page.locator('.lessonrow', { hasText: 'Ride the height' }).click();
  await wait(600);
  await page.locator('.modal-card .btn', { hasText: 'Watch' }).click();
  await page.waitForFunction(() => window.rampline.state === 'play', null, { timeout: 60000 });
  await step(30);
  await wait(500);
  await shot('19-lesson-watch');
  await toEnd();
  await shot('20-lesson-watched');
  await page.locator('.results .btn', { hasText: 'Try it' }).click();
  await page.waitForFunction(() => window.rampline.state === 'play', null, { timeout: 60000 });
  // the bot drops in, then lets go: the rider sinks and the coach calls it
  await app(() => window.rampline.autopilot(true));
  await step(20);
  await app(() => window.rampline.autopilot(false));
  await step(14);
  await wait(500);
  await shot('21-lesson-tip');
  await app(() => window.rampline.autopilot(true));
  await toEnd();
  await shot('22-lesson-results');
  await app(() => window.rampline.toMenuFromResults('ride'));
  await wait(1500);
}

if (want('prerun') || want('run') || want('results') || want('fp')) {
  await page.locator('.mapcard', { hasText: 'Glasswater' }).click();
  await wait(1200);
  if (want('prerun')) await shot('02-prerun');
  await page.locator('.modal-card .btn.primary', { hasText: 'Ride' }).click();
  await page.waitForFunction(() => window.rampline.state === 'play', null, { timeout: 60000 });
  await wait(800);
  if (want('run')) await shot('03-run-start');
  // let the bot ride so the run moves, then fast-forward the sim
  await app(() => window.rampline.autopilot(true));
  for (let i = 0; i < 40; i++) await app(() => window.rampline.session.frame(0.1));
  await wait(600);
  if (want('run')) await shot('04-run');
  if (want('fp')) {
    await app(() => {
      window.rampline.save.settings.cam = 'first';
    });
    for (let i = 0; i < 8; i++) await app(() => window.rampline.session.frame(0.1));
    await app(() => window.rampline.inspect());
    for (let i = 0; i < 4; i++) await app(() => window.rampline.session.frame(0.05));
    await wait(500);
    await shot('05-run-first-person');
    await app(() => {
      window.rampline.save.settings.cam = 'chase';
    });
  }
  for (let i = 0; i < 1200; i++) {
    const st = await app(() => {
      const a = window.rampline;
      for (let k = 0; k < 5; k++) a.session.frame(0.1);
      return a.state;
    });
    if (st === 'results') break;
  }
  await wait(1500);
  if (want('results')) await shot('06-results');
  await page.locator('.results .btn', { hasText: /Open case|Next map/ }).first().click().catch(() => {});
  await wait(1500);
}

// give the save something to show
await app(() => {
  const a = window.rampline;
  a.save.keys += 5;
  a.save.cases.shore = (a.save.cases.shore ?? 0) + 3;
  a.save.coins += 600;
  a.commit();
  if (a.state !== 'menu') a.toMenuFromResults('ride');
});
if (want('cases')) {
  await tab('Cases');
  await wait(1500);
  await shot('07-cases');
  await page.locator('.btn.primary', { hasText: 'Open' }).click();
  await wait(1400);
  await shot('08-case-unlock');
  await page.waitForSelector('.opening', { timeout: 10000 });
  await wait(2500);
  await shot('09-roulette');
  await page.waitForSelector('.reveal', { timeout: 15000 });
  await wait(900);
  await shot('10-reveal');
  await page.locator('.reveal .btn', { hasText: 'Done' }).click();
  await wait(500);
}
if (want('locker')) {
  await tab('Locker');
  await wait(1500);
  await shot('11-locker');
  await page.locator('.item', { hasText: 'Flip Comb' }).first().click();
  await wait(2000);
  await shot('12-holdable');
  await page.locator('.btn', { hasText: 'Inspect' }).first().click();
  await wait(1100);
  await shot('13-inspect');
}
if (want('sticker')) {
  // a sticker on the equipped board, in the locker and on the rider
  await app(() => {
    const a = window.rampline;
    const s = a.save;
    const it = { uid: s.nextUid++, def: 'st_sh_wave', wear: 0, seed: 1, got: Date.now(), fresh: false };
    s.items.push(it);
    s.equipped.sticker = it.uid;
    a.commit();
  });
  await tab('Ride');
  await tab('Locker');
  await page.locator('.item', { hasText: 'Wave' }).first().click();
  await wait(2500);
  // face the deck to the camera (stop the turntable)
  await app(() => {
    const sc = window.rampline.view.showcase;
    sc.yaw = 0.25;
    sc.yawV = 0;
    sc.idleT = -1e9;
  });
  await wait(400);
  await shot('16-sticker');
}
if (only.includes('loot')) {
  // the catalogue: every case item, a few holdables with seed traits, one tall shot per filter
  await app(() => {
    const a = window.rampline;
    const s = a.save;
    const add = (def, seed = 1, wear = 0.03) => s.items.push({ uid: s.nextUid++, def, wear, seed, got: Date.now(), fresh: false });
    for (const [id, d] of window.rampline.debugItems()) if (d.series && d.series !== '*' && d.series !== 'season') add(id, 7);
    const H = [['h_flip_comb_glass', 9], ['h_hook_key_fade', 145], ['h_fin_folder_salt', 330], ['h_flip_comb_storm', 41], ['h_hook_key_glass', 21], ['h_fin_folder_glass', 157], ['h_hook_key_salt', 2], ['h_flip_comb_fade', 3], ['h_fin_folder_glass', 0]];
    for (const [id, seed] of H) add(id, seed, 0.02);
    a.commit();
  });
  await page.setViewportSize({ width: 390, height: 2200 });
  await tab('Locker');
  for (const [chip, name] of [['Boards', 'L1-boards'], ['Trails', 'L2-trails'], ['Stickers', 'L3-stickers'], ['Banners', 'L4-banners'], ['Speedometers', 'L5-speedos'], ['Titles', 'L6-titles'], ['Holdables', 'L7-holdables'], ['Suits', 'L8-suits']]) {
    await page.locator('.chip', { hasText: chip }).first().click();
    await page.waitForFunction(() => document.querySelectorAll('.art.loading').length === 0, null, { timeout: 120000 }).catch(() => console.log('thumbs still loading', chip));
    await wait(600);
    await page.evaluate(() => document.querySelector('.chips')?.scrollIntoView({ block: 'start' }));
    await wait(300);
    await shot(name);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [label, name, wait2] of [['Bioluminescence', 'L9-board-glow', 3000], ['Hibiscus Holo', 'L10-board-holo', 3000], ['Red Tide', 'L11-redtide', 3500], ['Fade', 'L12-fade', 3500], ['Blue Gem', 'L13-bluegem', 3500], ['Stormrider', 'L14-suit', 4000]]) {
    await page.locator('.chip', { hasText: 'All' }).first().click();
    await wait(500);
    await page.locator('.item', { hasText: label }).first().click();
    await wait(wait2);
    await shot(name);
    await page.locator('.btn[aria-label="Close"]').first().click().catch(() => {});
    await wait(400);
  }
  await tab('Cases');
  await page.setViewportSize({ width: 390, height: 3600 });
  await page.waitForFunction(() => document.querySelectorAll('.art.loading').length === 0, null, { timeout: 120000 }).catch(() => console.log('thumbs still loading'));
  await wait(600);
  await shot('L15-contents');
  await page.setViewportSize({ width: 390, height: 844 });
}
if (want('home')) {
  // a returning rider's Ride tab: the Daily Wave hero and the Surf School card
  await tab('Ride');
  await page.evaluate(() => document.querySelector('.schoolcard')?.scrollIntoView({ block: 'center' }));
  await wait(400);
  await shot('01b-home-returning');
}
if (want('season')) {
  await tab('Season');
  await shot('14-season');
}
if (want('me')) {
  await tab('Me');
  await shot('15-me');
}

await browser.close();
stopServer();
if (errors.length) {
  console.error('page errors:\n' + [...new Set(errors)].join('\n'));
  process.exit(1);
}
console.log('done, no page errors');
