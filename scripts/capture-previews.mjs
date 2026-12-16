#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const PORT = 4399;
const URL = `http://127.0.0.1:${PORT}/`;

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not start within ${timeoutMs}ms`);
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const require = createRequire(import.meta.url);
    return require('playwright');
  }
}

await mkdir('previews', { recursive: true });

const preview = spawn('npx', ['astro', 'preview', '--host', '127.0.0.1', '--port', String(PORT)], {
  stdio: 'ignore',
});

try {
  await waitForServer(URL);
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch();

  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await desktop.goto(URL, { waitUntil: 'networkidle' });
    await desktop.screenshot({ path: 'previews/desktop.png', fullPage: true });

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto(URL, { waitUntil: 'networkidle' });
    await mobile.screenshot({ path: 'previews/mobile.png', fullPage: true });

    console.log('Saved previews/desktop.png and previews/mobile.png');
  } finally {
    await browser.close();
  }
} finally {
  preview.kill('SIGTERM');
}
