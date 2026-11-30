import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function exists(relPath) {
  try {
    await access(path.resolve(ROOT_DIR, relPath));
    return true;
  } catch {
    return false;
  }
}

async function listSrcAssets(dirRel = 'src') {
  const dirAbs = path.resolve(ROOT_DIR, dirRel);
  const entries = await readdir(dirAbs, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const childRel = path.posix.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listSrcAssets(childRel)));
    } else if (entry.isFile() && (entry.name.endsWith('.js') || entry.name.endsWith('.css'))) {
      results.push(`./${childRel}`);
    }
  }
  return results;
}

test('manifest.webmanifest is valid, subpath-safe, and references existing icons', async () => {
  const raw = await readFile(path.join(ROOT_DIR, 'manifest.webmanifest'), 'utf8');
  const manifest = JSON.parse(raw);

  assert.equal(manifest.id, './');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.name, 'ChronoCiv');
  assert.equal(manifest.short_name, 'ChronoCiv');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#141619');
  assert.equal(manifest.background_color, '#141619');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);

  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('./'), `Icon src must be relative: ${icon.src}`);
    assert.equal(await exists(icon.src), true, `Missing icon file: ${icon.src}`);
  }
});

test('generated PNG icons have valid PNG headers and exact expected dimensions', async () => {
  const expected = [
    ['icons/icon-192.png', 192, 192],
    ['icons/icon-512.png', 512, 512],
    ['icons/icon-maskable-512.png', 512, 512],
    ['icons/apple-touch-icon.png', 180, 180],
    ['icons/og-image.png', 1200, 630],
  ];

  for (const [relPath, width, height] of expected) {
    const buf = await readFile(path.join(ROOT_DIR, relPath));
    assert.ok(buf.byteLength > 24, `${relPath} should be non-empty`);
    assert.equal(buf.subarray(0, 8).equals(PNG_SIGNATURE), true, `${relPath} missing PNG magic bytes`);
    assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', `${relPath} missing IHDR chunk`);
    assert.equal(buf.readUInt32BE(16), width, `${relPath} width mismatch`);
    assert.equal(buf.readUInt32BE(20), height, `${relPath} height mismatch`);
  }
});

test('sw.js uses chronociv- cache prefix, scopes fetches, and precaches all src assets', async () => {
  const swSource = await readFile(path.join(ROOT_DIR, 'sw.js'), 'utf8');

  assert.match(swSource, /const CACHE_PREFIX\s*=\s*'chronociv-'/);
  assert.match(swSource, /key\.startsWith\(CACHE_PREFIX\)\s*&&\s*key\s*!==\s*CACHE_NAME/);
  assert.match(swSource, /self\.registration\.scope/);

  const match = swSource.match(/const PRECACHE_ASSETS\s*=\s*(\[[\s\S]*?\]);/);
  assert.ok(match, 'sw.js should define PRECACHE_ASSETS array');

  const precacheList = Function(`"use strict"; return ${match[1]};`)();
  assert.ok(Array.isArray(precacheList) && precacheList.length > 0);

  for (const asset of precacheList) {
    assert.ok(asset.startsWith('./'), `Precache asset must be relative: ${asset}`);
    const checkPath = asset === './' ? './index.html' : asset;
    assert.equal(await exists(checkPath), true, `Missing precached asset: ${asset}`);
  }

  const srcAssets = await listSrcAssets('src');
  for (const srcAsset of srcAssets) {
    assert.equal(
      precacheList.includes(srcAsset),
      true,
      `Source asset missing from sw.js PRECACHE_ASSETS: ${srcAsset}`,
    );
  }
});

test('index.html includes PWA links, theme metadata, Open Graph tags, and relative asset paths', async () => {
  const html = await readFile(path.join(ROOT_DIR, 'index.html'), 'utf8');

  assert.match(html, /<link\s+rel="manifest"\s+href="\.\/manifest\.webmanifest"\s*\/?>/);
  assert.match(html, /<link\s+rel="icon"\s+type="image\/svg\+xml"\s+href="\.\/icons\/icon\.svg"\s*\/?>/);
  assert.match(html, /<link\s+rel="apple-touch-icon"[^>]*href="\.\/icons\/apple-touch-icon\.png"/);
  assert.match(html, /<link\s+rel="stylesheet"\s+href="\.\/src\/styles\/main\.css"\s*\/?>/);
  assert.match(html, /<script\s+type="module"\s+src="\.\/src\/main\.js"><\/script>/);
  assert.match(html, /<meta\s+name="theme-color"\s+content="#141619"\s*\/?>/);
  assert.match(html, /<meta\s+name="description"/);
  assert.match(html, /<meta\s+property="og:title"/);
  assert.match(html, /<meta\s+property="og:description"/);
  assert.match(html, /<meta\s+property="og:url"\s+content="https:\/\/kssilveira\.github\.io\/chronociv\/"\s*\/?>/);
  assert.match(html, /<meta\s+property="og:image"\s+content="https:\/\/kssilveira\.github\.io\/chronociv\/icons\/og-image\.png"\s*\/?>/);
  assert.match(html, /<meta\s+property="og:image:width"\s+content="1200"\s*\/?>/);
  assert.match(html, /<meta\s+property="og:image:height"\s+content="630"\s*\/?>/);
  assert.match(html, /<meta\s+name="twitter:card"\s+content="summary_large_image"\s*\/?>/);
  assert.match(html, /<meta\s+name="twitter:image"\s+content="https:\/\/kssilveira\.github\.io\/chronociv\/icons\/og-image\.png"\s*\/?>/);
  assert.equal(await exists('.nojekyll'), true, '.nojekyll should exist for GitHub Pages');
});
