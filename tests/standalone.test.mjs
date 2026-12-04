import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('web/ has zero workspace @phonedesk/shared imports and includes vercel.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(webRoot, 'package.json'), 'utf8'));
  assert.equal(Boolean(pkg.dependencies?.['@phonedesk/shared']), false);
  assert.ok(pkg.dependencies?.zod);

  const vercel = JSON.parse(fs.readFileSync(path.join(webRoot, 'vercel.json'), 'utf8'));
  assert.ok(Array.isArray(vercel.rewrites) && vercel.rewrites.length > 0);
  const allHeaders = JSON.stringify(vercel.headers);
  assert.match(allHeaders, /Content-Security-Policy/);
  assert.match(allHeaders, /X-Content-Type-Options/);
  assert.match(allHeaders, /Referrer-Policy/);
  assert.match(allHeaders, /Permissions-Policy/);
  assert.match(allHeaders, /no-cache/);

  const srcFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) srcFiles.push(full);
    }
  };
  walk(path.join(webRoot, 'src'));
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      content.includes('@phonedesk/shared'),
      false,
      `Found forbidden workspace import in ${file}`,
    );
    assert.equal(
      /\bBuffer\b|\brequire\s*\(|from\s+['"]node:/.test(content),
      false,
      `Found forbidden Node-only API in browser source ${file}`,
    );
  }
});

test('HTTPS hosted mode blocks ws:// and disables insecure LAN polling', () => {
  const storageSrc = fs.readFileSync(path.join(webRoot, 'src', 'storage.ts'), 'utf8');
  const sigSrc = fs.readFileSync(path.join(webRoot, 'src', 'signalingClient.ts'), 'utf8');
  assert.match(storageSrc, /window\.location\.protocol === 'https:'/);
  assert.match(sigSrc, /window\.location\.protocol === 'https:' && wsUrl\.startsWith\('ws:\/\/'\)/);
  assert.match(sigSrc, /if \(!isLanModeContext\(\)/);
  assert.match(sigSrc, /this\.currentChallenge = null/);
  assert.match(sigSrc, /hasActiveChallenge\(/);
});

test('PWA manifest, service worker, and built dist assets are valid', () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(webRoot, 'public', 'manifest.webmanifest'), 'utf8'),
  );
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((i) => i.sizes === '192x192'));
  assert.ok(manifest.icons.some((i) => i.sizes === '512x512'));
  assert.ok(fs.existsSync(path.join(webRoot, 'public', 'sw.js')));
  assert.ok(fs.existsSync(path.join(webRoot, 'public', 'icon-192.png')));
  assert.ok(fs.existsSync(path.join(webRoot, 'public', 'icon-512.png')));
});

test('TouchStage separates double-tap dblclick from double-tap-and-drag hold', () => {
  const touchSrc = fs.readFileSync(
    path.join(webRoot, 'src', 'components', 'TouchStage.tsx'),
    'utf8',
  );
  assert.match(touchSrc, /dragHoldCandidateRef/);
  assert.match(touchSrc, /action:\s*isDouble\s*\?\s*'dblclick'\s*:\s*'click'/);
  assert.match(touchSrc, /\{\s*passive:\s*false\s*\}/);
  const rtcSrc = fs.readFileSync(path.join(webRoot, 'src', 'webrtcClient.ts'), 'utf8');
  assert.match(rtcSrc, /256 \* 1024/);
});

test('V2 Trusted keys use non-extractable ECDSA P-256 in IndexedDB and lazy-loaded App Mode chunks exist', () => {
  const keysSrc = fs.readFileSync(path.join(webRoot, 'src', 'trustedKeys.ts'), 'utf8');
  assert.match(keysSrc, /generateTrustedKeyPair\(false\)/);
  assert.match(keysSrc, /indexedDB\.open/);

  const powerSrc = fs.readFileSync(path.join(webRoot, 'src', 'components', 'PowerSheet.tsx'), 'utf8');
  assert.match(powerSrc, /holdToConfirm/);
  assert.match(powerSrc, /cancel_shutdown/);

  const appSrc = fs.readFileSync(path.join(webRoot, 'src', 'App.tsx'), 'utf8');
  assert.match(appSrc, /updateDesktopRequired/);

  const assetsDir = path.join(webRoot, 'dist', 'assets');
  assert.ok(fs.existsSync(assetsDir));
  const files = fs.readdirSync(assetsDir);
  assert.ok(files.some((f) => f.startsWith('SessionView-')));
  assert.ok(files.some((f) => f.startsWith('AppModeView-')));
  assert.ok(files.some((f) => f.startsWith('WorkspaceExplorer-')));
});

test('PWA auto-update headers, service worker no-store strategy, and V2 protocol/server version diagnostics', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(webRoot, 'vercel.json'), 'utf8'));
  const headerBySource = Object.fromEntries(
    (vercel.headers || []).map((entry) => [
      entry.source,
      Object.fromEntries((entry.headers || []).map((h) => [h.key.toLowerCase(), h.value])),
    ]),
  );
  for (const route of ['/', '/index.html', '/sw.js']) {
    assert.ok(headerBySource[route], `Missing explicit header rule for ${route} in vercel.json`);
    assert.match(headerBySource[route]['cache-control'] || '', /no-cache.*no-store|no-store/i);
  }

  const swSrc = fs.readFileSync(path.join(webRoot, 'public', 'sw.js'), 'utf8');
  assert.match(swSrc, /CACHE_NAME\s*=\s*['"]phonedesk-shell-v2-/);
  assert.match(swSrc, /cache:\s*['"]no-store['"]/);
  assert.match(swSrc, /SKIP_WAITING/);
  assert.match(swSrc, /clients\.claim\(\)/);

  const mainSrc = fs.readFileSync(path.join(webRoot, 'src', 'main.tsx'), 'utf8');
  assert.match(mainSrc, /updateViaCache:\s*['"]none['"]/);
  assert.match(mainSrc, /phonedesk-sw-update/);

  const sigSrc = fs.readFileSync(path.join(webRoot, 'src', 'signalingClient.ts'), 'utf8');
  assert.match(sigSrc, /probeServerHealth/);
  assert.match(sigSrc, /SERVER_OUTDATED/);
  assert.match(sigSrc, /DESKTOP_OUTDATED/);
  assert.match(sigSrc, /protocolVersion:\s*PROTOCOL_VERSION/);

  const appSrc = fs.readFileSync(path.join(webRoot, 'src', 'App.tsx'), 'utf8');
  assert.match(appSrc, /APP_VERSION/);
  assert.match(appSrc, /PROTOCOL_VERSION/);
  assert.match(appSrc, /serverProtocolLabel/);
  assert.match(appSrc, /newVersionAvailable/);
  assert.match(appSrc, /SERVER_OUTDATED/);
});
