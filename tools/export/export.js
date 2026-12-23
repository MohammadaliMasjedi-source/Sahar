#!/usr/bin/env node
/* Sahar — tools/export/export.js
 * Re-package every SHIPPED Sahar pack into interoperable offline formats.
 * Dependency-free (node: built-ins only), deterministic (same input -> same bytes).
 *
 *   node tools/export/export.js [--out <dir>] [--no-audio]   (default out: dist/export, gitignored)
 *   --no-audio  leave the draft machine-voice mp3s out of the Kolibri zips (smaller;
 *               the listen button then opens the grown-ups panel to read aloud)
 *
 * Output:
 *   <out>/kolibri/<packId>.zip        Kolibri "HTML5 App" (ricecooker HTMLZipFile):
 *                                     index.html at the zip root + bundled audio/
 *   <out>/worksheets/<packId>.<lang>.html   printable, no-JS worksheet per pack
 *                                     per language (fa = rtl, en/de = ltr)
 *   <out>/offline-site/               the same worksheets + unzipped HTML5 apps
 *                                     with an index page — input for Kiwix
 *                                     zimwriterfs, a USB stick, or any static host
 *   <out>/export-manifest.json        what was exported, with sha256 per file
 *
 * Which packs: every pack listed in content/packs.manifest.json (the single
 * source of truth the app, sw.js and the validator use) plus the shipped
 * language-course pack(s) content/lc-*.json. The teen pack in
 * packs/teen-critical-thinking/ is DELIBERATELY EXCLUDED: it is an unreviewed
 * draft that DO-NO-HARM.md forbids from reaching learners.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createZip } = require('./lib/zip.js');
const { loadContext, renderKolibriApp, renderWorksheet, LANGS, ROOT } = require('./lib/render.js');

const EXCLUDED = [{ path: 'packs/teen-critical-thinking/teen-critical-thinking.pack.json',
  reason: 'DRAFT — not shipped; awaits the DO-NO-HARM.md review gate' }];

function listPacks() {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'packs.manifest.json'), 'utf8'));
  const files = [];
  for (const band of manifest.bands) for (const p of band.packs) files.push({ file: p.file, band: band.band });
  for (const f of fs.readdirSync(path.join(ROOT, 'content')).sort()) {
    if (/^lc-.*\.json$/.test(f)) files.push({ file: f, band: null });
  }
  return files.map(({ file, band }) => {
    const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', file), 'utf8'));
    Object.defineProperty(pack, '__file', { value: file, enumerable: false });
    return { file, band, pack };
  });
}

function safeName(packId) { return String(packId).replace(/[^\w.\-]/g, '_'); }

/* The export never deletes anything. It writes only into a path that does not
 * exist yet, or into an empty directory; anything else is refused, so a wrong
 * --out (a home folder, the repo itself) cannot lose files. */
function assertFreshOutDir(outDir) {
  const st = fs.statSync(outDir, { throwIfNoEntry: false });
  if (st && (!st.isDirectory() || fs.readdirSync(outDir).length > 0)) {
    throw new Error('refusing to export: output path exists and is not an empty directory: ' + outDir +
      ' (choose a new --out, or remove it yourself)');
  }
}

function exportAll(outDir, opts = {}) {
  assertFreshOutDir(outDir);
  const ctx = loadContext();
  ctx.noAudio = !!opts.noAudio;
  const packs = listPacks();
  const written = [];
  const write = (rel, data) => {
    const abs = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, data);
    written.push({ path: rel.split(path.sep).join('/'), bytes: Buffer.byteLength(data),
      sha256: crypto.createHash('sha256').update(data).digest('hex') });
  };
  const siteLinks = [];
  for (const { file, band, pack } of packs) {
    const id = safeName(pack.packId);
    const { html, assets } = renderKolibriApp(pack, ctx);
    const entries = [{ name: 'index.html', data: html }, ...assets].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    write(path.join('kolibri', id + '.zip'), createZip(entries));
    // Unzipped copy for the offline site (Kiwix / USB / static host).
    for (const e of entries) write(path.join('offline-site', 'apps', id, e.name), e.data);
    const sheets = {};
    for (const lang of LANGS) {
      const ws = renderWorksheet(pack, lang, ctx);
      write(path.join('worksheets', `${id}.${lang}.html`), ws);
      write(path.join('offline-site', 'worksheets', `${id}.${lang}.html`), ws);
      sheets[lang] = `worksheets/${id}.${lang}.html`;
    }
    siteLinks.push({ id, band, file, pack, sheets });
  }
  write(path.join('offline-site', 'index.html'), siteIndex(siteLinks, ctx));

  const manifest = {
    generator: 'sahar tools/export',
    audioIncluded: !ctx.noAudio,
    schemaVersion: 1,
    packs: siteLinks.map(({ id, band, file, pack }) => ({
      packId: pack.packId, version: pack.version, band, source: 'content/' + file, license: pack.license,
      kolibri: `kolibri/${id}.zip`, worksheets: LANGS.map((l) => `worksheets/${id}.${l}.html`)
    })),
    excluded: EXCLUDED,
    files: written.slice().sort((a, b) => (a.path < b.path ? -1 : 1))
  };
  const mjson = JSON.stringify(manifest, null, 2) + '\n';
  fs.writeFileSync(path.join(outDir, 'export-manifest.json'), mjson);
  return manifest;
}

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/* Index page for the offline site: titles come from the packs themselves;
 * the only other words are the live app's own labels (STRINGS.pick). */
function siteIndex(links, ctx) {
  const rows = links.map(({ id, band, pack, sheets }) => `<li>
<b lang="fa" dir="rtl">${esc(pack.title.fa)}</b> · ${esc(pack.title.en)} · ${esc(pack.title.de)}
<span class="m">${esc(band || pack.ageBand)} · ${esc(pack.packId)}</span><br>
<a href="apps/${id}/index.html">▶ HTML5</a> ·
${LANGS.map((l) => `<a href="${sheets[l]}" lang="${l}">🖨 ${l === 'fa' ? 'دری' : l.toUpperCase()}</a>`).join(' · ')}
</li>`).join('\n');
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>سحر · Sahar</title>
<style>${ctx.fontCss}
body{font-family:"Vazirmatn",system-ui,sans-serif;max-width:820px;margin:auto;padding:18px;line-height:1.6;color:#1c1430;background:#fff6ea}
h1{border-bottom:3px solid #f4a259}li{margin:0 0 12px}.m{font-size:.8rem;color:#6b5f52}a{color:#a9631f}</style>
</head>
<body>
<h1>سحر · Sahar</h1>
<p>${esc(ctx.STRINGS.fa.pick)} · ${esc(ctx.STRINGS.en.pick)} · ${esc(ctx.STRINGS.de.pick)}</p>
<ul>
${rows}
</ul>
<p class="m" dir="ltr" lang="en">${ctx.honestNoteHtml}</p>
</body>
</html>
`;
}

if (require.main === module) {
  const i = process.argv.indexOf('--out');
  const out = path.resolve(i > 0 ? process.argv[i + 1] : path.join(ROOT, 'dist', 'export'));
  const m = exportAll(out, { noAudio: process.argv.includes('--no-audio') });
  const zips = m.files.filter((f) => f.path.startsWith('kolibri/'));
  const sheets = m.files.filter((f) => f.path.startsWith('worksheets/'));
  console.log(`Sahar export -> ${out}`);
  console.log(`  ${m.packs.length} packs · ${zips.length} Kolibri HTML5 zips · ${sheets.length} worksheets · offline-site/index.html`);
  for (const z of zips) console.log(`  ${z.path}  ${(z.bytes / 1024).toFixed(0)} KB`);
  console.log(`  excluded: ${m.excluded.map((e) => e.path + ' (' + e.reason + ')').join('; ')}`);
}

module.exports = { exportAll, listPacks, EXCLUDED };
