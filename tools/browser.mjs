// Shared headless-Chrome launcher for verification scripts (software WebGL).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

export function findChrome() {
  for (const p of CANDIDATES) if (fs.existsSync(p)) return p;
  throw new Error('Chrome not found; set CHROME_PATH');
}

export function fileUrl(p) {
  return pathToFileURL(path.resolve(p)).href;
}

export async function launch({ width = 1280, height = 720, dpr = 1 } = {}) {
  const browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--enable-webgl',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      '--allow-file-access-from-files',
    ],
  });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack || ''}`));
  return { browser, page, logs };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
