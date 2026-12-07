// Renders the app icons from one SVG with the pre-installed Chromium. Run: node scripts/icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { writeFileSync } from 'node:fs';

const svg = (maskable) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16306e"/><stop offset="0.62" stop-color="#0b1020"/><stop offset="1" stop-color="#070a16"/></linearGradient>
    <linearGradient id="ramp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f1e8"/><stop offset="1" stop-color="#1fb6b0"/></linearGradient>
    <linearGradient id="ramp2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1fb6b0"/><stop offset="1" stop-color="#0b4f60"/></linearGradient>
    <linearGradient id="trail" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff4fd8" stop-opacity="0"/><stop offset="1" stop-color="#ff4fd8"/></linearGradient>
  </defs>
  <rect width="512" height="512" ${maskable ? '' : 'rx="112"'} fill="url(#sky)"/>
  <circle cx="370" cy="150" r="58" fill="#ffc933" opacity="0.92"/>
  <g transform="translate(${maskable ? 40 : 0} ${maskable ? 40 : 0}) scale(${maskable ? 0.84 : 1})">
    <path d="M30 430 L250 210 L330 430 Z" fill="url(#ramp)"/>
    <path d="M250 210 L330 430 L360 430 Z" fill="url(#ramp2)"/>
    <path d="M250 210 L230 230" stroke="#fff" stroke-width="6" stroke-linecap="round"/>
    <path d="M70 300 C 150 270 210 250 300 160" stroke="url(#trail)" stroke-width="16" stroke-linecap="round" fill="none"/>
    <g transform="translate(300 160) rotate(-38)">
      <rect x="-44" y="-9" width="88" height="18" rx="9" fill="#2fd3c6"/>
      <rect x="-40" y="-5" width="80" height="4" rx="2" fill="#ffffff" opacity="0.7"/>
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
