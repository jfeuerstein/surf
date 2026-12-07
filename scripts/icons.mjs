// Renders the app icons from one SVG with the pre-installed Chromium. Run: node scripts/icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync } from 'node:fs';

// The poster: banded Shallows sky, a print-striped sun, the sea, one wave-prism ramp with a foam
// lip, and the rider's board in signal orange cutting a foam line (docs/ART.md).
const svg = (maskable) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <clipPath id="sun"><circle cx="350" cy="196" r="92"/></clipPath>
  </defs>
  <rect width="512" height="512" ${maskable ? '' : 'rx="112"'} fill="#c4e8e6"/>
  <rect width="512" height="132" fill="#2f86d1"/>
  <rect y="132" width="512" height="96" fill="#74bde3"/>
  <g clip-path="url(#sun)">
    <rect x="250" y="100" width="200" height="200" fill="#fff2d2"/>
    <rect x="250" y="214" width="200" height="9" fill="#74bde3"/>
    <rect x="250" y="238" width="200" height="13" fill="#c4e8e6"/>
    <rect x="250" y="264" width="200" height="18" fill="#c4e8e6"/>
  </g>
  <rect y="372" width="512" height="140" fill="#0b5e6e"/>
  <rect y="372" width="512" height="8" fill="#1c9a9e"/>
  <g transform="translate(${maskable ? 51 : 0} ${maskable ? 51 : 0}) scale(${maskable ? 0.8 : 1})">
    <path d="M-20 452 L262 186 L360 452 Z" fill="#2aa6a8"/>
    <path d="M262 186 L360 452 L420 452 Z" fill="#0f4c58"/>
    <path d="M-20 452 L262 186 L242 238 L10 452 Z" fill="#f5eedd"/>
    <path d="M-20 452 L262 186 L256 204 L-8 448 Z" fill="#ffffff"/>
    <path d="M40 392 C 120 350 170 330 214 300" stroke="#ffffff" stroke-width="18" stroke-linecap="round" fill="none" opacity="0.95"/>
    <g transform="translate(232 290) rotate(-36)">
      <path d="M-62 0 C-62 -14 -30 -18 0 -18 S 60 -11 70 0 C 60 11 30 18 0 18 S -62 14 -62 0 Z" fill="#ff5b2e" stroke="#0e141b" stroke-width="7"/>
      <path d="M-56 0 H64" stroke="#0e141b" stroke-width="4" opacity="0.6"/>
    </g>
  </g>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, mask] of [['icon-512.png', 512, false], ['icon-192.png', 192, false], ['apple-touch-icon.png', 180, true], ['maskable-512.png', 512, true]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg(mask).replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  const buf = await page.screenshot({ omitBackground: !mask, clip: { x: 0, y: 0, width: size, height: size } });
  writeFileSync(new URL(`../public/icons/${name}`, import.meta.url), buf);
  console.log('wrote', name);
}
await browser.close();
