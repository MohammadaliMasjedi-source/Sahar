# tools/export: Sahar in other platforms

This tool repackages every **shipped** Sahar pack into offline formats that other education
systems can ingest. It uses only Node's built-in modules, has no dependencies and no build step,
and is deterministic: the same input always gives the same bytes.

```sh
node tools/export/export.js [--out <dir>] [--no-audio]    # default out: dist/export (gitignored)
npm run export                                            # same thing
npm run test:export                                       # the exporter's tests
```

The exporter never deletes anything. It stops if the output path already exists and is not an
empty directory, so remove the old `dist/export` yourself before you export again.

| Output | What it is | For |
|---|---|---|
| `kolibri/<packId>.zip` | HTML5 App: `index.html` at the zip root, inline fonts and SVG, plus the pack's draft `audio/*.mp3` (dropped with `--no-audio`) | Kolibri Studio upload or a ricecooker `HTMLZipFile` |
| `worksheets/<packId>.<fa\|en\|de>.html` | printable worksheet, no JS, print CSS, answer key on its own page; fa = `dir="rtl"` | paper, or a PDF via the browser's *Save as PDF*, e.g. for Darakht-e Danesh Library |
| `offline-site/` | shelf `index.html` + `apps/<packId>/` + `worksheets/` | Kiwix `zimwriterfs` input, a USB stick, any static host |
| `export-manifest.json` | packs exported, packs excluded, sha256 of every file | audit and provenance |

**Which packs.** The exporter takes every pack in `content/packs.manifest.json`, plus
`content/lc-*.json`. The teen draft (`packs/teen-critical-thinking/`) is deliberately excluded,
because it has not passed the do-no-harm gate.

**Content rule.** This tool never writes lesson content. Every word in its output comes, unchanged,
from one of three places:
- the pack JSON
- `app.js` `STRINGS` (the live app's own labels)
- teacher.html's existing honest note

To change what children see, edit the pack, which requires the review in
[`DO-NO-HARM.md`](../../DO-NO-HARM.md), and re-export. Never hand-edit the output.

Platform research, verified formats, and which formats are implemented versus only documented:
[`docs/INTEROP-PLATFORMS-2026-12-22.md`](../../docs/INTEROP-PLATFORMS-2026-12-22.md).
