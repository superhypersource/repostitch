#!/usr/bin/env node
/**
 * Zero-dependency headless Chrome WCAG 2.2 SC 2.5.8 Target Size (Minimum) guard.
 *
 * Serves the built dist/ bundle, renders key RepoStitch routes in headless Chrome
 * via CDP, and fails if any visible interactive control violates the 24x24 CSS px
 * minimum target size (without a valid 24px spacing exception) or overlaps an
 * adjacent toolbar control.
 *
 * Usage:
 *   node scripts/check-target-size.mjs
 *   node scripts/check-target-size.mjs --screenshot-dir /tmp
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }

  for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
    try {
      const resolved = execFileSync('which', [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (resolved) return resolved;
    } catch {
      // continue
    }
  }
  return null;
}

function startStaticServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const safeRel = path.normalize(urlPath).replace(/^(\.\.(\/|\\|$))+/, '');
      let filePath = path.join(distDir, safeRel === '/' ? 'index.html' : safeRel);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function launchChrome(chromeBin) {
  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for Chrome DevTools URL.\n${stderr}`)), 15000);
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      const match = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderr);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early with code ${code}.\n${stderr}`));
    });
  });

  const port = new URL(wsUrl).port;
  const targetsRes = await fetch(`http://127.0.0.1:${port}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    proc.kill('SIGKILL');
    throw new Error('No page target found in headless Chrome.');
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', (err) => reject(err), { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(String(event.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });

  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  return {
    send,
    async close() {
      try {
        ws.close();
      } catch {
        // ignore
      }
      proc.kill('SIGTERM');
    },
  };
}

const AUDIT_EXPRESSION = `(() => {
  const MIN_SIZE = 24;
  const EPS = 0.5;
  const selector = 'button, a[href], [role="button"], [role="tab"], input:not([type="hidden"]), select, summary';
  const nodes = Array.from(document.querySelectorAll(selector));

  function isVisible(el) {
    if (el.closest('[aria-hidden="true"]')) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number.parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    return true;
  }

  function isInlineLink(el) {
    if (el.tagName !== 'A') return false;
    const style = window.getComputedStyle(el);
    if (style.display !== 'inline') return false;
    return Boolean(el.closest('p, li, dd, blockquote'));
  }

  const targets = [];
  for (const el of nodes) {
    if (!isVisible(el) || isInlineLink(el)) continue;
    let measureEl = el;
    if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
      const enclosingLabel = el.closest('label');
      if (enclosingLabel && isVisible(enclosingLabel)) {
        measureEl = enclosingLabel;
      }
    }
    const rect = measureEl.getBoundingClientRect();
    targets.push({
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') || '',
      label: (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
      className: typeof el.className === 'string' ? el.className.slice(0, 80) : '',
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
    });
  }

  function circleIntersectsRect(cx, cy, r, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < (r - 0.5) * (r - 0.5);
  }

  const violations = [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    if (t.width >= MIN_SIZE - EPS && t.height >= MIN_SIZE - EPS) continue;

    // WCAG 2.2 SC 2.5.8 spacing exception: 24px diameter circle (r = 12) centered on target
    let spacingPass = true;
    for (let j = 0; j < targets.length; j++) {
      if (i === j) continue;
      const other = targets[j];
      const otherUndersized = other.width < MIN_SIZE - EPS || other.height < MIN_SIZE - EPS;
      if (circleIntersectsRect(t.cx, t.cy, 12, other)) {
        spacingPass = false;
        break;
      }
      if (otherUndersized) {
        const dist = Math.hypot(t.cx - other.cx, t.cy - other.cy);
        if (dist < 24 - EPS) {
          spacingPass = false;
          break;
        }
      }
    }
    if (!spacingPass) {
      violations.push({
        tag: t.tag,
        role: t.role,
        label: t.label,
        width: Number(t.width.toFixed(1)),
        height: Number(t.height.toFixed(1)),
        className: t.className,
      });
    }
  }

  return { totalChecked: targets.length, violations };
})()`;

async function auditRoute(chrome, baseUrl, routePath, screenshotPath) {
  await chrome.send('Page.navigate', { url: `${baseUrl}${routePath}` });
  await new Promise((r) => setTimeout(r, 1400));

  const evalRes = await chrome.send('Runtime.evaluate', {
    expression: AUDIT_EXPRESSION,
    returnByValue: true,
  });

  if (evalRes.exceptionDetails) {
    throw new Error(`Evaluation failed on ${routePath}: ${JSON.stringify(evalRes.exceptionDetails)}`);
  }

  if (screenshotPath) {
    const shot = await chrome.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(screenshotPath, Buffer.from(shot.data, 'base64'));
  }

  return evalRes.result.value;
}

async function main() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error('dist/ not found. Run "npm run build" before checking target sizes.');
  }

  const chromeBin = findChromeBinary();
  if (!chromeBin) {
    if (process.env.CI) {
      throw new Error('Chrome/Chromium binary not found in CI environment.');
    }
    console.warn('[check-target-size] Chrome binary not found locally; skipping browser audit.');
    return;
  }

  const screenshotDirIdx = process.argv.indexOf('--screenshot-dir');
  const screenshotDir = screenshotDirIdx !== -1 ? process.argv[screenshotDirIdx + 1] : null;

  const { server, baseUrl } = await startStaticServer(DIST_DIR);
  const chrome = await launchChrome(chromeBin);

  try {
    await chrome.send('Page.enable');
    await chrome.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const routes = [
      { path: '/', shot: screenshotDir ? path.join(screenshotDir, 'repostitch-landing.png') : null },
      { path: '/workspace', shot: screenshotDir ? path.join(screenshotDir, 'repostitch-workspace.png') : null },
    ];

    let allViolations = [];
    for (const route of routes) {
      const result = await auditRoute(chrome, baseUrl, route.path, route.shot);
      console.log(
        `[check-target-size] ${route.path}: checked ${result.totalChecked} visible interactive controls, ${result.violations.length} violations`
      );
      if (result.violations.length > 0) {
        allViolations = allViolations.concat(result.violations.map((v) => ({ route: route.path, ...v })));
      }
    }

    if (allViolations.length > 0) {
      console.error('[check-target-size] WCAG 2.2 SC 2.5.8 target-size violations found:');
      for (const v of allViolations) {
        console.error(`  - [${v.route}] <${v.tag}> "${v.label}" measured ${v.width}x${v.height}px (${v.className})`);
      }
      process.exitCode = 1;
    }
  } finally {
    await chrome.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(`[check-target-size] Error: ${err.message}`);
  process.exit(1);
});
