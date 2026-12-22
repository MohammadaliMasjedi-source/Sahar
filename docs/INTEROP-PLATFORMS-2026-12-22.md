# Sahar interop: which platforms it can plug into, and in what format

*Written 2026-12-22 (task `T-SAHAR-interop`). Code/format work only. **No lesson content was
changed, added, rewritten or translated.** The exporter re-packages the packs that already passed
the do-no-harm gate, word for word (see [`DO-NO-HARM.md`](../DO-NO-HARM.md)).*

## Why this exists

Sahar is a standalone PWA, but the out-of-school children it is for, Afghan girls first, are often
reached through systems that already exist: offline Kolibri servers in learning centres, Kiwix on
a USB stick or Raspberry Pi, teacher libraries such as Darakht-e Danesh, NGO Moodle instances, or
just paper. If Sahar can only be used as "install our app", it misses most of those children. This
note lists the real target platforms, what format each one takes in (checked against the
platform's own documentation on the date above), and which of those formats this repo now
produces.

The core stays the same in every format. The exported packs are the same reviewed packs, with the
same critical-thinking cards (fact vs guess, fact vs opinion, what is a question), the same secular
and non-political framing, the same no-shame feedback (a wrong tap only gets "try again"; there is
no score, timer or leaderboard), the same caregiver line on every card, and the same honest
disclosure about the draft machine voice.

## Summary

| Platform | What it ingests (verified) | Sahar status |
|---|---|---|
| **Kolibri** (Learning Equality) | HTML5 App = ZIP with `index.html` at the root, self-contained, relative links only, no network calls; also MP3, MP4/WEBM, PDF, ePub, H5P | ✅ **Implemented**: one HTML5 App zip per pack (`tools/export`) |
| **Paper / no device** | printable HTML → print or "Save as PDF" in any browser | ✅ **Implemented**: printable worksheet per pack × fa/en/de, no JS |
| **Kiwix** (openZIM) | `.zim` archive, built from a folder of self-contained HTML by `zimwriterfs` (zim-tools) or python-libzim | 🟡 **Input implemented, ZIM not built**: `offline-site/` is a ready `zimwriterfs` input; building the `.zim` needs zim-tools (C++/GPL) or python-libzim, both new dependencies |
| **Darakht-e Danesh Library** (DDL) | openly licensed resources (Dari/Pashto/English) submitted through a "Submit a Resource" web form by a registered user, then checked by DDL librarians; offline through DDL Lite | 🟡 **Artefacts ready, submission not done**: the worksheets (printed to PDF) fit DDL's print/digital criteria; submitting needs a human with a DDL account and the decision is Mo's |
| **H5P** (incl. Moodle, WordPress, Lumi, Kolibri) | `.h5p` = zip with `h5p.json` + `content/content.json` + the H5P library folders it uses | 📄 **Documented only** |
| **SCORM 1.2** (Moodle and most LMSs) | ZIP with `imsmanifest.xml` at the root that lists every file | 📄 **Documented only** (a small follow-up: wrap the existing HTML5 app) |
| **IMS Common Cartridge** (Moodle) | `.imscc`; Moodle imports only CC 1.0 and 1.1 | 📄 **Documented only** |
| **HURIDOCS / Uwazi** | document database for human-rights collections | ❌ **Not a target**: not a learning-delivery platform (see the end of this note) |

## 1. Kolibri (Learning Equality): implemented

**What Kolibri accepts.** Kolibri Studio's user guide lists the formats it currently accepts for
uploaded resources: MP4 and WEBM video, MP3 audio, PDF, ePub, and "ZIP – packaged HTML5". There is
an initial 500 MB storage limit per Studio account, and more can be requested.
([Kolibri Studio: Manage channel resources](https://kolibri-studio.readthedocs.io/en/latest/add_content.html))
The ricecooker library, used to build channels from code, also defines an `H5PFile` (`.h5p`) class.
([ricecooker: Files](https://ricecooker.readthedocs.io/en/latest/files.html))

**HTML5 App rules** ([ricecooker: HTML5 apps](https://ricecooker.readthedocs.io/en/latest/htmlapps.html)):
- The zip **must have `index.html` at its root**.
- Every `href`/`src` **must be a relative link to a file inside the zip**.
- The app **must not depend on network calls**, and analytics or tracking calls should be removed.
- The app runs **inside a sandboxed iframe**. Plugins such as Flash are not allowed.
- Zips should be **predictable**: ricecooker's `create_predictable_zip` strips timestamps so the
  content hash stays the same from one run to the next.

**What the exporter produces** (`node tools/export/export.js` → `dist/export/kolibri/<packId>.zip`)

Each of the 15 shipped packs becomes one zip. All of the rules above are met and are checked by
`test/export.test.js`:
- `index.html` sits at the zip root. Fonts (the vendored Vazirmatn, OFL) are inlined as `data:`
  URIs, pictures are the existing inline SVGs from `pictures.js`, and the only other files are the
  pack's draft `audio/*.mp3`, referenced by relative paths. The test resolves every `src`/`href`
  against the zip entries.
- No output contains `http(s)://`, `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`,
  `localStorage` or `indexedDB`. There is no analytics and nothing is stored.
- The page opens in Dari, right to left (`<html lang="fa" dir="rtl">`), with the live app's own
  دری / EN / DE switcher. `#en` or `#de` in the URL picks the language at load.
- Zips are byte-identical across runs: fixed timestamps, sorted entries, no OS metadata. This is
  the same idea as `create_predictable_zip`.
- Interaction matches the live app. The child taps a picture or a letter/number shape. A correct
  tap shows the app's own "آفرین!" and the card's answer line. A wrong tap shows the app's own
  "دوباره امتحان کن" (try again) and nothing is counted. Repeat-aloud cards use the app's "گفتم!"
  (I said it) button. The prompt, caregiver line and answer sit behind the app's own "برای
  بزرگ‌ترها" (for grown-ups) panel, so the child never has to read. This is the audio-first rule
  from the red-team passes.
- `--no-audio` makes about 100 KB zips without the draft machine-voice clips. The listen button
  then opens the grown-ups panel so an adult can read the line aloud.

**Not done or not possible without content or upstream work.**
- *Progress and mastery reporting to Kolibri.* An HTML5 App node is a free-practice resource; this
  export does not report scores to Kolibri. That suits Sahar's no-score design, but a Kolibri
  "exercise" with mastery tracking would need Kolibri's own exercise format and a separate
  decision.
- *Channel metadata* (licence = CC BY-SA, copyright holder, language, grade levels) is entered when
  the zips are uploaded in Studio or built with a ricecooker chef (Python). Neither is done here:
  uploading is outward-facing and is a decision for the owner.
- *Language tag.* Kolibri's node language would be `fa` (or `prs` for Dari if the channel uses it).
  Sahar's `fa-AF`/`fa-IR` split is still open task T-SAHAR-02.

## 2. Printable worksheets (no-device settings): implemented

The second output is `dist/export/worksheets/<packId>.<fa|en|de>.html`: one file per pack per
language. Each file is a single self-contained page with inline fonts and inline SVG, **no
JavaScript**, and `@media print` / `@page` CSS. Cards never break across pages, and the answer key
starts on a new page. The Dari file is `<html lang="fa" dir="rtl">`. Each card shows the prompt
for the adult to read aloud (🔊), the picture or shape choices with a ○ to circle, and the card's
existing caregiver line under the app's own "برای بزرگ‌ترها" label. teacher.html's existing honest
note ("a prototype, not yet ready for real learners without an adult present… read the caregiver
line below out loud to the child") is copied verbatim into every worksheet.

**PDF.** A browser's Print → *Save as PDF* turns any worksheet into a PDF, which is checked to
render correctly in headless Chrome. The repo does not generate PDFs itself. Correct Dari shaping
in a PDF writer needs a text-shaping engine (HarfBuzz or similar), which would be a new and heavy
dependency. A browser already does that shaping.

## 3. Kiwix (openZIM): input implemented, ZIM file documented

Kiwix reads `.zim` archives. `zimwriterfs` (part of [openzim/zim-tools](https://github.com/openzim/zim-tools),
C++, GPL-3.0, built on libzim) "creates ZIM files from a locally-stored directory containing
'self-sufficient' HTML content… The generated file can be opened with a ZIM reader; Kiwix is one
example." It needs a welcome page relative to the HTML directory, an illustration/favicon, and
metadata (language, title, description, creator, publisher).
([zim-tools README](https://github.com/openzim/zim-tools);
[zimwriterfs(1) man page](https://manpages.ubuntu.com/manpages/noble/man1/zimwriterfs.1.html);
format spec: [openZIM ZIM file format](https://wiki.openzim.org/wiki/ZIM_file_format))

The exporter also writes `dist/export/offline-site/`. This is exactly the "self-sufficient HTML
directory" that zimwriterfs expects: `index.html` (the shelf) plus `apps/<packId>/index.html` and
`worksheets/*.html`, with every link relative and nothing external. The same folder can be copied
to a USB stick or served by any static web server. Building the ZIM is one command on a machine
that has zim-tools:

```sh
zimwriterfs --welcome=index.html --illustration=<48x48 png> --language=fas \
  --title="Sahar" --description="..." --creator="Sahar" --publisher="..." \
  --name=sahar_fa_all dist/export/offline-site sahar.zim
```

The `.zim` is **not built in this repo**. Both supported routes, zim-tools (C++) and python-libzim
(`pip install libzim`), are new dependencies, and the repo has a no-dependency rule. A hand-written
pure-Node ZIM writer is possible in principle: the format is documented, and clusters may be left
uncompressed with the MD5 checksum from `node:crypto`. However, it could not be checked against
`zimcheck` here, and an unverified binary format is not something to put in front of a learning
centre. The `--illustration` PNG and the `--description`/`--publisher` text are also not in the
repo yet. They are metadata (not lesson content), but they still need the owner's choice of
wording.

## 4. Darakht-e Danesh Library (DDL): artefacts ready, submission is a human step

**What DDL is** (from its own pages). It is an open digital library for teachers and learners in
Afghanistan, run by Canadian Women for Women in Afghanistan (CW4WA). It commits to resources in
Dari/Farsi and Pashto as well as English, and it offers **DDL Lite**, an offline copy "installed
into a computer lab of any size" and updated periodically.
([About DDL](https://library.darakhtdanesh.org/page/15))

**How resources get in.** A registered user opens *Submit a Resource to the Library*, fills in a
form (required fields are starred) and saves it for review. "The librarians will be notified of
your submission and may send you questions regarding the resource", and users are told to read the
copyright guidelines first.
([Library Help](https://library.darakhtdanesh.org/index.php/ps/page/1275);
[Support the Library](https://library.darakhtdanesh.org/en/page/21)). Every resource then goes
through a quality-control review before it is accessioned.
([DDL Collection Policy](https://library.darakhtdanesh.org/page/3839))

**Licence.** DDL takes resources that are "in the public domain or openly licensed" with clear
attribution ([Collection Policy](https://library.darakhtdanesh.org/page/3839)). Its selection
guidelines define this as a licence "that permits their free use, reuse, modification, and sharing"
([Selection Guidelines](https://library.darakhtdanesh.org/page/3840)), and its own resources are
listed as "CC BY / CC BY-SA". Sahar content is CC-BY-SA-4.0 (`LICENSE-CONTENT.md`), so it fits.

**Formats.** DDL's pages do **not** publish a list of accepted file types. Resources appear as an
"Attachment" that opens in the browser and can be downloaded or printed. The criteria ask that
materials "can be served across platforms and devices, to be downloaded and used in digital or
print contexts", in "a variety of formats including video, audio, print, and html". **The best fit
is the worksheets, saved as PDF** (one per pack in Dari, plus English). They are
teacher/caregiver-mediated, which suits DDL's teacher audience. The Kolibri zip or `offline-site/`
folder could be offered as an "interactive" or "tool" resource if DDL accepts zip attachments.
That is unverified, so ask the DDL librarians.

**Honest gaps a DDL reviewer will see.**
1. DDL's criteria require resources to be "accurately translated". Sahar's `fa` is Dari-leaning
   but has not had the native-Dari editor pass. The draft audio uses an Iranian-Persian machine
   voice, not Dari, and says so in the pack.
2. There is no Pashto at all yet.
3. DDL asks for a "gender equitable perspective" and "critical thinking", which matches Sahar's
   charter. Its quality-control editors will make their own judgement.

All three are content questions for the do-no-harm gate, not for this exporter. **Submitting is
outward-facing and needs a registered DDL account, so it was not done.** It is listed as a human
step in `TASKS.md`.

## 5. H5P: documented only

An `.h5p` file is a zip with `h5p.json` (package metadata), `content/content.json` (the parameters
for one content type), and a folder for every H5P library it uses, named `machineName` or
`machineName-major.minor`, each with a `library.json`
([H5P specification: file structure](https://h5p.org/specification)). Sahar's tap-a-picture cards
map most naturally to *Image Choice*, *Multiple Choice* or *Image Hotspot Question*. An `.h5p` file
would be accepted by Moodle (H5P activity), WordPress, Lumi, and Kolibri (`H5PFile`).

**Why it is not implemented.** A valid `.h5p` has to bundle the H5P library code for each content
type used. Those libraries are a large third-party JS dependency, and their versions must match
what the receiving site already has installed. The Learning Equality community also reports that
H5P/Lumi exports are only "(partially) compatible" with Kolibri Studio
([community thread](https://community.learningequality.org/t/fyi-h5p-and-lumi-is-partially-compatible-with-kolibri-studio/1954)).
For Kolibri, the HTML5 App route is therefore more reliable. If an H5P-only partner turns up, the
JSON-to-`content.json` mapping is mechanical, but it needs real H5P installs to test against.

## 6. SCORM 1.2 and IMS Common Cartridge (Moodle and other LMSs): documented only

**SCORM.** A package is a ZIP with `imsmanifest.xml` at the root. The manifest lists the
resources (SCOs, or Assets, which do not talk to the LMS) and every file each one needs
([SCORM.com: content packaging](https://scorm.com/scorm-explained/technical-scorm/content-packaging/)).
Moodle supports **SCORM 1.2** fully ("passes all the tests in the ADL Conformance test suite 1.2.7")
but **does not support SCORM 2004**
([Moodle SCORM FAQ](https://docs.moodle.org/en/SCORM_FAQ)). So the target is SCORM 1.2.

**Follow-up path (small).** Each Kolibri zip already contains everything a SCORM 1.2 *Asset* needs.
Adding a generated `imsmanifest.xml` (one organization, one item, one `webcontent` resource listing
`index.html` and the `audio/*.mp3` files) would make it a valid SCORM 1.2 package with no runtime
API calls, which keeps the no-score design. It is not done here only to keep this PR to the two
formats in the brief.

**IMS Common Cartridge.** Moodle imports only CC **1.0 and 1.1** (through course restore), and its
own CC export covers only forums, labels, LTI, pages, quizzes (partly) and URLs
([Moodle: IMS CC import and export](https://docs.moodle.org/en/IMS_Common_Cartridge_import_and_export)).
CC adds nothing for Sahar that SCORM 1.2 or a plain file resource does not, so it is not
recommended for now.

## 7. HURIDOCS: not a target

HURIDOCS builds **Uwazi**, a database application "designed for human rights defenders to preserve
and manage collections of information", and supported AHRDO's online museum of the human cost of
war in Afghanistan ([huridocs.org](https://huridocs.org/)). That is documentation infrastructure
for adults and organisations, **not a platform that delivers lessons to children**. Sahar
packs do not belong there. The only possible link is a future adult-facing *rights* resource,
which would itself be new content and need the do-no-harm gate. No format work is warranted.

## What was deliberately left out

- **The teen pack** (`packs/teen-critical-thinking/`) is **excluded from every export**. It is an
  unreviewed AI-assisted draft, and its own `notShippedReason` and `DO-NO-HARM.md` forbid it from
  reaching learners. A test makes sure no export output ever contains it.
- **No new UI wording.** Every word in the exports comes from the pack JSON, app.js `STRINGS`, or
  teacher.html's existing honest note. The only text the exporter writes is a technical provenance
  line (pack id, version, licence, repo name) and symbols (✓ ○ 🔊). A proper in-page "prototype"
  disclaimer in Dari/Pashto, or any wording aimed at a host platform, would be new
  caregiver-facing text and has to go through the do-no-harm gate.
- **No upload anywhere.** Publishing to Kolibri Studio, DDL or a Kiwix library is outward-facing,
  so it is left to the owner.

## How to run

```sh
node tools/export/export.js            # -> dist/export/ (gitignored)
node tools/export/export.js --no-audio # smaller Kolibri zips, no draft machine voice
npm test                               # includes test/export.test.js
```

See [`tools/export/README.md`](../tools/export/README.md) for the output layout.
