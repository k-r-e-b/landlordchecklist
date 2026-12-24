/**
 * Regenerates public/og-image.png (1200x630) from scripts/og-image.html.
 *
 *   node scripts/make-og-image.mjs
 *
 * Needs `npm install` (for the self-hosted font), Google Chrome (set CHROME_PATH if it is elsewhere)
 * and Python 3 with Pillow. Chrome is driven over its DevTools protocol because the simpler
 * --screenshot flag can hang in some environments.
 */
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WIDTH = 1200;
const HEIGHT = 630;
const SCALE = 3; // Render large, then downscale for crisp text.
const MAX_BYTES = 200_000;
const chromePath = process.env.CHROME_PATH ?? '/opt/google/chrome/chrome';
const template = new URL('./og-image.html', import.meta.url).href;
const out = fileURLToPath(new URL('../public/og-image.png', import.meta.url));

// The design is flat colour, so a 128-colour palette without dithering has no visible banding.
const OPTIMISE = `
import sys
from PIL import Image
src, out, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
image = Image.open(src).convert("RGB").resize((w, h), Image.Resampling.LANCZOS)
image.quantize(colors=128, dither=Image.Dither.NONE).save(out, optimize=True)
`;

async function capture(profile) {
  const chrome = spawn(chromePath, [
    '--headless=new', '--no-first-run', '--hide-scrollbars', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const exited = new Promise((done) => { chrome.once('close', done); });
  let timer;
  try {
    const failed = new Promise((_, reject) => {
      chrome.once('error', reject);
      chrome.once('exit', (code) => reject(new Error(`Chrome exited early (code ${code})`)));
      timer = setTimeout(() => reject(new Error('Chrome did not render within 20 seconds')), 20_000);
    });
    return await Promise.race([failed, screenshot(chrome)]);
  } finally {
    clearTimeout(timer);
    chrome.kill();
    if (chrome.pid) await exited;
  }
}

async function screenshot(chrome) {
  const endpoint = await new Promise((done) => {
    let log = '';
    chrome.stderr.on('data', (chunk) => {
      log += chunk;
      const match = /DevTools listening on (ws:\S+)/.exec(log);
      if (match) done(new URL(match[1]));
    });
  });
  const targets = await (await fetch(`http://${endpoint.host}/json/list`)).json();
  const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((done, reject) => { socket.onopen = done; socket.onerror = reject; });

  const pending = new Map();
  let onLoad;
  const loaded = new Promise((done) => { onLoad = done; });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Page.loadEventFired') onLoad();
    const call = pending.get(message.id);
    if (!call) return;
    if (message.error) call.reject(new Error(message.error.message));
    else call.done(message.result);
  };
  let id = 0;
  const send = (method, params = {}) => new Promise((done, reject) => {
    pending.set(++id, { done, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });

  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false });
  await send('Page.enable');
  await send('Page.navigate', { url: template });
  await loaded;
  const fonts = await send('Runtime.evaluate', {
    expression: 'document.fonts.ready.then((fonts) => [...fonts].map((f) => f.status).join())',
    awaitPromise: true,
    returnByValue: true,
  });
  if (fonts.result.value !== 'loaded') throw new Error('The site font did not load. Run npm install first.');
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  socket.close();
  return Buffer.from(data, 'base64');
}

const tmp = mkdtempSync(join(tmpdir(), 'og-image-'));
try {
  const shot = join(tmp, 'shot.png');
  writeFileSync(shot, await capture(join(tmp, 'profile')));
  execFileSync('python3', ['-c', OPTIMISE, shot, out, String(WIDTH), String(HEIGHT)], { stdio: 'inherit' });
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
const size = statSync(out).size;
if (size >= MAX_BYTES) throw new Error(`${out} is ${size} bytes; the limit is ${MAX_BYTES}`);
console.log(`Wrote ${out}: ${WIDTH}x${HEIGHT}, ${(size / 1000).toFixed(1)} KB`);
