// Draws the app icons into web/public: training bars that make a mountain. Run: node scripts/gen-icons.mjs
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from '@playwright/test';

const out = join(dirname(fileURLToPath(import.meta.url)), '../web/public');
const heights = [90, 150, 215, 290, 235, 165, 110];
const bars = heights.map((h, i) => `<rect x="${108 + i * 44}" y="${400 - h}" width="32" height="${h}" rx="9" fill="${i === 3 ? '#f4f7f5' : '#74d5c0'}"/>`).join('');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#0f2621"/>${bars}</svg>`;

const browser = await webkit.launch();
for (const [name, size] of [['icon-512', 512], ['icon-192', 192], ['apple-touch-icon', 180]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${svg}`);
  await page.screenshot({ path: join(out, `${name}.png`) });
}
await browser.close();
