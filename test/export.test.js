/* Sahar — tests for tools/export (Kolibri HTML5 App zips + printable worksheets).
 * Pure node, no framework (node:assert only), same style as the other suites.
 *
 * Proves:
 *   - every shipped pack (packs.manifest.json + content/lc-*.json) is exported;
 *     the unreviewed teen draft is NOT
 *   - each Kolibri zip is a valid zip (CRCs check out) with index.html at the
 *     root and every src/href resolving INSIDE the zip (no network, no abs paths)
 *   - no output contains an http(s):// URL or a network/storage API call
 *   - worksheets carry the right lang + dir (fa = rtl) and contain no JS
 *   - content is re-packaged verbatim (every prompt/caregiver line appears)
 *   - the export is deterministic (two runs -> byte-identical files)
 *
 * Run:  node test/export.test.js
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { exportAll, listPacks } = require('../tools/export/export.js');
const { createZip, readZip } = require('../tools/export/lib/zip.js');

let passed = 0, failed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (err) { failed++; failures.push({ name, err }); console.log('  FAIL ' + name + '  -> ' + (err && err.message)); }
}

console.log('Sahar EXPORT tests (Kolibri HTML5 zip + printable worksheets)\n');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sahar-export-'));
const outA = path.join(tmp, 'a');
const outB = path.join(tmp, 'b');
const mA = exportAll(outA);
const mB = exportAll(outB);
const LANGS = ['fa', 'en', 'de'];

function htmlEsc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function tr(f, l) { return typeof f === 'string' ? f : (f[l] || f.en || f.fa || ''); }
const textFiles = mA.files.filter((f) => /\.(html|json)$/.test(f.path)).map((f) => f.path);
const zips = mA.files.filter((f) => f.path.startsWith('kolibri/')).map((f) => f.path);

test('zip writer round-trips (stored + deflated entries, UTF-8 names, CRC checked)', () => {
  const buf = createZip([{ name: 'index.html', data: '<p>سحر</p>' }, { name: 'audio/x.mp3', data: Buffer.from([1, 2, 3]) }]);
  const m = readZip(buf);
  assert.equal(m.get('index.html').toString('utf8'), '<p>سحر</p>');
  assert.deepEqual([...m.get('audio/x.mp3')], [1, 2, 3]);
  assert.throws(() => createZip([{ name: '../evil', data: 'x' }]));
  assert.throws(() => createZip([{ name: 'a', data: '1' }, { name: 'a', data: '2' }]));
});

test('every shipped pack is exported (manifest packs + lc packs), one zip + fa/en/de worksheets each', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'packs.manifest.json'), 'utf8'));
  const expected = new Set();
  for (const b of manifest.bands) for (const p of b.packs) expected.add(p.id);
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'content'))) {
    if (/^lc-.*\.json$/.test(f)) expected.add(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', f), 'utf8')).packId);
  }
  const got = new Set(mA.packs.map((p) => p.packId));
  assert.deepEqual([...got].sort(), [...expected].sort());
  assert.equal(listPacks().length, expected.size);
  for (const p of mA.packs) {
    assert.ok(fs.existsSync(path.join(outA, p.kolibri)), 'missing ' + p.kolibri);
    assert.equal(p.worksheets.length, 3);
    for (const w of p.worksheets) assert.ok(fs.existsSync(path.join(outA, w)), 'missing ' + w);
  }
});

test('the unreviewed teen draft pack is excluded (DO-NO-HARM gate)', () => {
  assert.ok(!mA.packs.some((p) => /^t4\./.test(p.packId)));
  assert.ok(mA.excluded.some((e) => /teen-critical-thinking/.test(e.path)));
  for (const f of mA.files) assert.ok(!/t4\.thinking/.test(f.path), 'teen output leaked: ' + f.path);
});

test('each Kolibri zip: valid, index.html at root, every src/href resolves inside the zip', () => {
  for (const z of zips) {
    const entries = readZip(fs.readFileSync(path.join(outA, z)));
    assert.ok(entries.has('index.html'), z + ': no index.html at zip root');
    for (const name of entries.keys()) assert.ok(!name.startsWith('/') && !name.includes('..'), z + ': unsafe entry ' + name);
    const html = entries.get('index.html').toString('utf8');
    const refs = [...html.matchAll(/(?<![\w-])(?:src|href)\s*=\s*"([^"]*)"/g)].map((m) => m[1]);
    for (const r of refs) {
      if (r.startsWith('#') || r.startsWith('data:')) continue;
      assert.ok(entries.has(r), `${z}: reference "${r}" not inside the zip`);
    }
  }
});

test('Kolibri index.html is RTL by default (fa), with lang switch, and its inline script parses', () => {
  for (const z of zips) {
    const html = readZip(fs.readFileSync(path.join(outA, z))).get('index.html').toString('utf8');
    assert.match(html, /<html lang="fa" dir="rtl"/, z);
    for (const l of LANGS) assert.ok(html.includes(`data-set-lang="${l}"`), z + ' missing lang button ' + l);
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.equal(scripts.length, 1, z + ': expected exactly one inline script');
    assert.doesNotThrow(() => new Function(scripts[0]), z + ': inline script does not parse');
  }
});

test('no output contains an http(s) URL, external @import, or a network/storage API', () => {
  const bad = /https?:\/\/|\/\/[a-z0-9.-]+\.[a-z]{2,}\/|@import|\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|localStorage|indexedDB|serviceWorker/i;
  const check = (label, text) => { const m = text.match(bad); assert.ok(!m, `${label}: forbidden "${m && m[0]}"`); };
  for (const f of textFiles) {
    if (f === 'export-manifest.json') continue;
    check(f, fs.readFileSync(path.join(outA, f), 'utf8'));
  }
  for (const z of zips) {
    for (const [name, data] of readZip(fs.readFileSync(path.join(outA, z)))) {
      if (name.endsWith('.html')) check(z + ':' + name, data.toString('utf8'));
    }
  }
});

test('worksheets: correct lang/dir attribute (fa=rtl, en/de=ltr), print CSS, no JavaScript', () => {
  for (const p of mA.packs) {
    for (const w of p.worksheets) {
      const lang = w.match(/\.(fa|en|de)\.html$/)[1];
      const html = fs.readFileSync(path.join(outA, w), 'utf8');
      assert.ok(html.includes(`<html lang="${lang}" dir="${lang === 'fa' ? 'rtl' : 'ltr'}">`), w + ': wrong lang/dir');
      assert.ok(html.includes('@media print'), w + ': no print CSS');
      assert.ok(!/<script/i.test(html), w + ': worksheet must not need JS');
      assert.ok(!/\son[a-z]+\s*=/i.test(html), w + ': inline event handler found');
    }
  }
});

test('content is re-packaged verbatim (every prompt + caregiver line, every language)', () => {
  for (const { pack } of listPacks()) {
    const id = pack.packId.replace(/[^\w.\-]/g, '_');
    for (const l of LANGS) {
      const ws = fs.readFileSync(path.join(outA, 'worksheets', `${id}.${l}.html`), 'utf8');
      assert.ok(ws.includes(htmlEsc(tr(pack.title, l))), `${id}.${l}: title missing`);
      for (const c of pack.cards || []) {
        assert.ok(ws.includes(htmlEsc(tr(c.prompt, l))), `${id}.${l}: prompt ${c.id} missing/altered`);
        assert.ok(ws.includes(htmlEsc(tr(c.caregiver, l))), `${id}.${l}: caregiver ${c.id} missing/altered`);
        assert.ok(ws.includes(htmlEsc(tr(c.answer, l))), `${id}.${l}: answer ${c.id} missing/altered`);
      }
      for (const it of pack.items || []) {
        assert.ok(ws.includes(htmlEsc(it.l1.text)) && ws.includes(htmlEsc(it.l2.text)), `${id}.${l}: item ${it.id} missing`);
        assert.ok(ws.includes(htmlEsc(tr(it.caregiver, l))), `${id}.${l}: caregiver ${it.id} missing`);
      }
    }
  }
});

test('deterministic: two exports produce byte-identical files', () => {
  assert.deepEqual(mA.files, mB.files);
  for (const z of zips) assert.ok(fs.readFileSync(path.join(outA, z)).equals(fs.readFileSync(path.join(outB, z))), z + ' differs');
});

test('--no-audio: zips hold only index.html and reference no audio files', () => {
  const outC = path.join(tmp, 'c');
  const mC = exportAll(outC, { noAudio: true });
  assert.equal(mC.audioIncluded, false);
  for (const p of mC.packs) {
    const entries = readZip(fs.readFileSync(path.join(outC, p.kolibri)));
    assert.deepEqual([...entries.keys()], ['index.html'], p.kolibri);
    assert.ok(!/<audio/.test(entries.get('index.html').toString('utf8')), p.kolibri + ': stale <audio> tag');
  }
});

test('refuses a non-empty output directory and leaves its files alone', () => {
  const busy = path.join(tmp, 'busy');
  fs.mkdirSync(busy);
  fs.writeFileSync(path.join(busy, 'keep.txt'), 'keep');
  assert.throws(() => exportAll(busy), /refusing to export/);
  assert.deepEqual(fs.readdirSync(busy), ['keep.txt']);
  assert.equal(fs.readFileSync(path.join(busy, 'keep.txt'), 'utf8'), 'keep');
  assert.throws(() => exportAll(outA), /refusing to export/);
});

test('refuses an output path that is a file', () => {
  const file = path.join(tmp, 'file');
  fs.writeFileSync(file, 'keep');
  assert.throws(() => exportAll(file), /refusing to export/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'keep');
});

test('accepts an existing empty output directory', () => {
  const empty = path.join(tmp, 'empty');
  fs.mkdirSync(empty);
  assert.equal(exportAll(empty).packs.length, mA.packs.length);
});

fs.rmSync(tmp, { recursive: true, force: true });

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) {
  for (const f of failures) console.error('\n' + f.name + '\n' + (f.err && f.err.stack));
  process.exit(1);
}
