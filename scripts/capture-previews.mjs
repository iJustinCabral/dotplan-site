#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEWS_DIR = path.join(ROOT, 'previews');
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

async function tryLoadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    try {
      const require = createRequire(import.meta.url);
      return require('playwright');
    } catch {
      return null;
    }
  }
}

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || null;
}

async function captureWithPlaywright(playwright) {
  const browser = await playwright.chromium.launch();
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await desktop.goto(URL, { waitUntil: 'networkidle' });
    const dOverflow = await desktop.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    await desktop.screenshot({ path: path.join(PREVIEWS_DIR, 'desktop.png'), fullPage: true });

    // Interactive check: switch to P3 Amber phosphor + Team Finger Ring showcase tab
    await desktop.click('[data-showcase-tab="team"]');
    await desktop.click('[data-phosphor-set="amber"]');
    await desktop.waitForTimeout(150);
    await desktop.screenshot({ path: path.join(PREVIEWS_DIR, 'desktop-amber.png'), fullPage: true });

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto(URL, { waitUntil: 'networkidle' });
    const mOverflow = await mobile.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    await mobile.screenshot({ path: path.join(PREVIEWS_DIR, 'mobile.png'), fullPage: true });

    return { dOverflow, mOverflow };
  } finally {
    await browser.close();
  }
}

async function cdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });
  return {
    send(method, params = {}) {
      const id = ++seq;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    close() {
      ws.close();
    },
  };
}

async function captureWithChromeCDP(chromePath) {
  const debugPort = 9333;
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  try {
    await waitForServer(`http://127.0.0.1:${debugPort}/json/version`, 10000);
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const cdp = await cdpClient(pageTarget.webSocketDebuggerUrl);

    try {
      await cdp.send('Page.enable');
      await cdp.send('Runtime.enable');

      const snap = async (width, height, filename, script = null) => {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 2,
          mobile: width < 500,
        });
        await cdp.send('Page.navigate', { url: URL });
        await new Promise((r) => setTimeout(r, 1200));
        await cdp.send('Runtime.evaluate', {
          expression: 'document.fonts ? document.fonts.ready.then(() => true) : true',
          awaitPromise: true,
        });
        if (script) {
          await cdp.send('Runtime.evaluate', { expression: script });
          await new Promise((r) => setTimeout(r, 250));
        }
        const metricsRes = await cdp.send('Runtime.evaluate', {
          expression: `JSON.stringify({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            scrollHeight: Math.ceil(document.documentElement.scrollHeight)
          })`,
          returnByValue: true,
        });
        const metrics = JSON.parse(metricsRes.result.value);
        const { data } = await cdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: true,
          clip: {
            x: 0,
            y: 0,
            width,
            height: metrics.scrollHeight,
            scale: 1,
          },
        });
        await writeFile(path.join(PREVIEWS_DIR, filename), Buffer.from(data, 'base64'));
        return metrics;
      };

      const dOverflow = await snap(1440, 900, 'desktop.png');
      await snap(
        1440,
        900,
        'desktop-amber.png',
        `document.querySelector('[data-showcase-tab="team"]')?.click(); document.querySelector('[data-phosphor-set="amber"]')?.click();`
      );
      const mOverflow = await snap(
        390,
        844,
        'mobile.png',
        `document.querySelector('[data-phosphor-set="green"]')?.click();`
      );
      return { dOverflow, mOverflow };
    } finally {
      cdp.close();
    }
  } finally {
    chrome.kill('SIGTERM');
  }
}

await mkdir(PREVIEWS_DIR, { recursive: true });

const preview = spawn('npx', ['astro', 'preview', '--host', '127.0.0.1', '--port', String(PORT)], {
  cwd: ROOT,
  stdio: 'ignore',
});

try {
  await waitForServer(URL);
  const playwright = await tryLoadPlaywright();
  let result;
  if (playwright) {
    result = await captureWithPlaywright(playwright);
  } else {
    const chromePath = findChromeBinary();
    if (!chromePath) {
      throw new Error('Neither playwright nor a local Chrome/Chromium binary was found.');
    }
    result = await captureWithChromeCDP(chromePath);
  }
  console.log('Saved previews/desktop.png, previews/desktop-amber.png, and previews/mobile.png');
  console.log('Desktop viewport check:', JSON.stringify(result.dOverflow));
  console.log('Mobile viewport check:', JSON.stringify(result.mOverflow));
} finally {
  preview.kill('SIGTERM');
}
