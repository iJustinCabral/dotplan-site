#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || null;
}

async function waitForServer(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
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

const OG_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #040705;
    color: #e8fbee;
    font-family: "IBM Plex Sans", sans-serif;
    position: relative;
    background-image:
      radial-gradient(760px 440px at 26% 14%, rgba(99, 242, 140, 0.14), transparent 68%),
      radial-gradient(640px 400px at 84% 78%, rgba(182, 255, 208, 0.08), transparent 68%);
  }
  /* Subtle 1980s vector coordinate grid */
  .grid {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(to right, rgba(99, 242, 140, 0.065) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(99, 242, 140, 0.065) 1px, transparent 1px);
    background-size: 40px 40px;
    -webkit-mask-image: radial-gradient(ellipse 85% 85% at 50% 45%, #000 0%, transparent 82%);
  }
  /* CRT scanlines + vignette */
  .crt-scan {
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(
      to bottom,
      transparent 0px,
      transparent 2px,
      rgba(0, 0, 0, 0.28) 2px,
      rgba(0, 0, 0, 0.28) 3px
    );
    opacity: 0.36;
    pointer-events: none;
  }
  .crt-vig {
    position: absolute;
    inset: 0;
    background: radial-gradient(ellipse 105% 95% at 50% 50%, transparent 55%, rgba(0, 0, 0, 0.56) 100%);
    pointer-events: none;
  }
  .frame {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
    padding: 48px 54px;
    display: grid;
    grid-template-columns: 1.05fr 0.95fr;
    gap: 40px;
    align-items: center;
  }
  .left {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 100%;
  }
  .top-row {
    display: flex;
    align-items: center;
    gap: 14px;
    font-family: "IBM Plex Mono", monospace;
  }
  .sigil {
    font-size: 28px;
    font-weight: 700;
    color: #63f28c;
    text-shadow: 0 0 18px rgba(99, 242, 140, 0.5);
  }
  .sigil .dot { color: #b6ffd0; }
  .pill {
    font-size: 13px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #b6ffd0;
    border: 1px solid rgba(99, 242, 140, 0.45);
    background: rgba(99, 242, 140, 0.11);
    padding: 4px 12px;
    border-radius: 999px;
  }
  h1 {
    font-family: "Space Grotesk", sans-serif;
    font-size: 58px;
    font-weight: 700;
    line-height: 1.04;
    letter-spacing: -0.04em;
    color: #f0fff5;
    margin-top: 14px;
  }
  h1 .accent {
    background: linear-gradient(95deg, #63f28c 0%, #b6ffd0 100%);
    -webkit-background-clip: text;
    color: transparent;
    filter: drop-shadow(0 0 22px rgba(99, 242, 140, 0.35));
  }
  .sub {
    margin-top: 18px;
    font-size: 20px;
    line-height: 1.5;
    color: #8eb89b;
    max-width: 44ch;
  }
  .bottom-meta {
    display: flex;
    align-items: center;
    gap: 16px;
    font-family: "IBM Plex Mono", monospace;
    font-size: 15px;
    color: #63f28c;
  }
  .bottom-meta .muted { color: #5b7e66; }
  .chassis {
    border-radius: 18px;
    background: linear-gradient(165deg, rgba(16, 29, 20, 0.94) 0%, rgba(5, 10, 7, 0.98) 100%);
    border: 1px solid rgba(99, 242, 140, 0.42);
    box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.08),
      0 28px 65px rgba(0, 0, 0, 0.72),
      0 0 50px -16px rgba(99, 242, 140, 0.35);
    overflow: hidden;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 13px 18px;
    border-bottom: 1px solid rgba(99, 242, 140, 0.18);
    background: rgba(99, 242, 140, 0.04);
    font-family: "IBM Plex Mono", monospace;
    font-size: 12px;
    letter-spacing: 0.08em;
    color: #84aa8f;
  }
  .leds { display: flex; gap: 6px; align-items: center; }
  .led { width: 8px; height: 8px; display: inline-block; }
  .led.r { background: #ff5f6d; box-shadow: 0 0 6px #ff5f6d; }
  .led.a { background: #d8f279; box-shadow: 0 0 6px #d8f279; }
  .led.g { background: #63f28c; box-shadow: 0 0 6px #63f28c; }
  .bar-id { color: #63f28c; font-weight: 600; margin-left: 8px; }
  .well {
    margin: 16px;
    padding: 20px 22px;
    border-radius: 10px;
    background: #020403;
    border: 1px solid rgba(99, 242, 140, 0.16);
    font-family: "IBM Plex Mono", monospace;
    font-size: 14.5px;
    line-height: 1.66;
    white-space: pre;
    color: #e6faec;
  }
  .c-bold { font-weight: 700; color: #f0fff5; }
  .c-cyan { color: #b6ffd0; font-weight: 600; }
  .c-ok { color: #63f28c; font-weight: 700; }
  .c-fix { color: #b6ffd0; font-weight: 700; }
  .c-warn { color: #d8f279; font-weight: 700; }
  .c-dim { color: #54755e; }
  .ssh-strip {
    margin: 0 16px 16px;
    padding: 12px 16px;
    border-radius: 8px;
    background: rgba(99, 242, 140, 0.09);
    border: 1px solid rgba(99, 242, 140, 0.35);
    font-family: "IBM Plex Mono", monospace;
    font-size: 15px;
    color: #e8fbee;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .ssh-strip .p { color: #63f28c; font-weight: 700; margin-right: 8px; }
  .ssh-strip .tag { font-size: 11px; color: #b6ffd0; letter-spacing: 0.08em; }
</style>
</head>
<body>
  <div class="grid"></div>
  <div class="frame">
    <div class="left">
      <div class="top-row">
        <span class="sigil">&gt;<span class="dot">.</span></span>
        <span class="pill">PQ-SSH · MCP · ZERO DB</span>
      </div>
      <div>
        <h1>Your todo list.<br />Your build log.<br /><span class="accent">One plain-text file.</span></h1>
        <p class="sub">Carmack-style .plan files for the terminal &amp; AI era. Free $0 SSH hosting at plan.dotplan.sh.</p>
      </div>
      <div class="bottom-meta">
        <span>dotplan.sh</span>
        <span class="muted">·</span>
        <span class="muted">brew · cargo · curl</span>
        <span class="muted">·</span>
        <span class="muted">MIT</span>
      </div>
    </div>

    <div class="chassis">
      <div class="bar">
        <div class="leds">
          <span class="led r"></span><span class="led a"></span><span class="led g"></span>
          <span class="bar-id">TTY0 // PLAN.TXT</span>
        </div>
        <span>AUTO-SORTED</span>
      </div>
      <div class="well"><span class="c-bold">Login:</span> justin       <span class="c-bold">Project:</span> Bench v2
<span class="c-bold">Updated:</span> 2026-12-16

<span class="c-cyan">Plan:</span>
<span class="c-cyan">[2026-12-16]</span>
<span class="c-ok">*</span> Shipped Rust CLI &amp; PQ-SSH server
<span class="c-ok">*</span> Wired built-in stdio MCP for agents
<span class="c-fix">+</span> Fixed ETag 304 zero-byte polling
<span class="c-warn">-</span> Flash Pi OS &amp; test whisper.cpp
<span class="c-dim">Plain text in Git. Alive in 2050.</span></div>
      <div class="ssh-strip">
        <span><span class="p">$</span>ssh ring@plan.dotplan.sh</span>
        <span class="tag">TRY LIVE</span>
      </div>
    </div>
  </div>
  <div class="crt-scan"></div>
  <div class="crt-vig"></div>
</body>
</html>`;

const ICON_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@700&display=swap" rel="stylesheet" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 180px;
    height: 180px;
    background: #040705;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 6px solid rgba(99, 242, 140, 0.35);
    border-radius: 36px;
    background-image: radial-gradient(circle at 50% 45%, rgba(99, 242, 140, 0.18), transparent 72%);
  }
  .sigil {
    font-family: "IBM Plex Mono", monospace;
    font-size: 92px;
    font-weight: 700;
    letter-spacing: -0.04em;
    color: #63f28c;
    text-shadow: 0 0 24px rgba(99, 242, 140, 0.55);
  }
  .dot { color: #b6ffd0; }
</style>
</head>
<body><span class="sigil">&gt;<span class="dot">.</span></span></body>
</html>`;

const chromePath = findChromeBinary();
if (!chromePath) throw new Error('Chrome/Chromium binary not found');

const debugPort = 9335;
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
  await waitForServer(`http://127.0.0.1:${debugPort}/json/version`);
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  const cdp = await cdpClient(pageTarget.webSocketDebuggerUrl);

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    const renderHtml = async (html, width, height, outPath) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 2,
        mobile: false,
      });
      await cdp.send('Page.setDocumentContent', {
        frameId: pageTarget.id,
        html,
      });
      await new Promise((r) => setTimeout(r, 900));
      await cdp.send('Runtime.evaluate', {
        expression: 'document.fonts ? document.fonts.ready.then(() => true) : true',
        awaitPromise: true,
      });
      const { data } = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        clip: { x: 0, y: 0, width, height, scale: 1 },
      });
      await writeFile(outPath, Buffer.from(data, 'base64'));
    };

    await renderHtml(OG_HTML, 1200, 630, path.join(PUBLIC_DIR, 'og-image.png'));
    await renderHtml(ICON_HTML, 180, 180, path.join(PUBLIC_DIR, 'apple-touch-icon.png'));
    console.log('Generated public/og-image.png (1200x630) and public/apple-touch-icon.png (180x180)');
  } finally {
    cdp.close();
  }
} finally {
  chrome.kill('SIGTERM');
}
