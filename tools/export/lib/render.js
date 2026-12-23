/* Sahar — tools/export/lib/render.js
 * Pure renderers that RE-PACKAGE existing, already-reviewed Sahar packs into
 * two interoperable offline formats. Dependency-free (node: built-ins only).
 *
 *   renderKolibriApp(pack, ctx)        -> { html, assets: [{name, data}] }
 *       A self-contained index.html for a Kolibri "HTML5 App" zip node
 *       (ricecooker HTMLZipFile): index.html at the zip root, every reference
 *       relative or inline (fonts as data: URIs, pictures as inline SVG), no
 *       network requests. Optional draft audio files ride along under audio/.
 *   renderWorksheet(pack, lang, ctx)   -> html string
 *       A printable, offline worksheet: one file, print CSS, NO JavaScript,
 *       correct lang/dir (fa = rtl).
 *
 * HARD RULE (DO-NO-HARM.md): these functions never write, rewrite or
 * translate lesson content. Every child- or caregiver-facing word comes from
 * one of three existing, reviewed sources, verbatim:
 *   1. the pack JSON itself (title, intro, prompt, answer, caregiver, audioNote…)
 *   2. app.js STRINGS (the live app's own UI labels: listen, tryAgain, great…)
 *   3. teacher.html's existing "honest note" paragraph (adult-facing)
 * The only exporter-authored text is technical provenance metadata (pack id,
 * version, licence) and symbols (✓ ○ 🔊). Anything beyond that is a content
 * change and must go through the do-no-harm gate instead.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..', '..');
const LANGS = ['fa', 'en', 'de'];
const DIR = { fa: 'rtl', en: 'ltr', de: 'ltr' };
// Same labels as the live app's language switcher (index.html).
const LANG_LABEL = { fa: 'دری', en: 'EN', de: 'DE' };

// Mirrors app.js KIND_KEY (card.type -> STRINGS key). Not exported by app.js.
const KIND_KEY = {
  'fact-opinion': 'factOpinion', 'counting': 'counting', 'letter-sound': 'letterSound',
  'first-words': 'firstWords', 'thinking': 'thinking', 'science': 'science',
  'day-night': 'dayNight', 'guess-check': 'guessCheck', 'shapes': 'shapes',
  'health-safety': 'healthSafety', 'add-subtract': 'addSubtract',
  'plants-habitats': 'plantsHabitats', 'reading': 'reading'
};

/* ---------- load the existing sources (no content is authored here) ---------- */

function loadContext() {
  // app.js touches browser globals at load time; shim them exactly like
  // test/core.test.js does, then restore whatever was there.
  const saved = { localStorage: globalThis.localStorage, document: globalThis.document, window: globalThis.window };
  const store = new Map();
  globalThis.localStorage = globalThis.localStorage || {
    getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k), clear: () => store.clear()
  };
  globalThis.document = globalThis.document || { addEventListener() {} };
  globalThis.window = globalThis.window || {};
  const { STRINGS } = require(path.join(ROOT, 'app.js'));
  const { pictureFor } = require(path.join(ROOT, 'pictures.js'));
  for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete globalThis[k]; else globalThis[k] = saved[k]; }

  const teacher = fs.readFileSync(path.join(ROOT, 'teacher.html'), 'utf8');
  const m = teacher.match(/<p class="honest">([\s\S]*?)<\/p>/);
  if (!m) throw new Error('teacher.html honest note not found — exporter needs it verbatim');
  const honestNoteHtml = m[1].trim().replace(/\s+/g, ' ');

  return { STRINGS, pictureFor, honestNoteHtml, fontCss: buildFontCss() };
}

/* Vazirmatn (OFL-1.1, vendored in fonts/) inlined as data: URIs with the same
 * unicode-range split as styles.css, so the output needs no font files and no
 * network. Estedad (display font) is not needed for these plain layouts. */
function buildFontCss() {
  const faces = [
    ['arabic', 400, 'U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFC, U+200C-200E'],
    ['arabic', 700, 'U+0600-06FF, U+0750-077F, U+FB50-FDFF, U+FE70-FEFC, U+200C-200E'],
    ['latin', 400, 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+2000-206F, U+20AC'],
    ['latin', 700, 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+2000-206F, U+20AC'],
    ['latin-ext', 400, 'U+0100-024F, U+1E00-1EFF, U+0304, U+0308'],
    ['latin-ext', 700, 'U+0100-024F, U+1E00-1EFF, U+0304, U+0308']
  ];
  return faces.map(([subset, w, range]) => {
    const b64 = fs.readFileSync(path.join(ROOT, 'fonts', `vazirmatn-${subset}-${w}-normal.woff2`)).toString('base64');
    return `@font-face{font-family:"Vazirmatn";font-style:normal;font-weight:${w};font-display:swap;` +
      `src:url(data:font/woff2;base64,${b64}) format("woff2");unicode-range:${range};}`;
  }).join('\n');
}

/* ---------- helpers ---------- */

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function tr(field, lang) {
  if (field == null) return '';
  if (typeof field === 'string') return field;
  return field[lang] || field.en || field.fa || '';
}
function hash(str) { // FNV-1a, for a deterministic (seeded) choice order
  let h = 0x811c9dc5;
  for (const ch of Buffer.from(str, 'utf8')) { h ^= ch; h = Math.imul(h, 0x01000193) >>> 0; }
  return h;
}
/** Deterministic stand-in for app.js's random shuffle: the answer is not
 *  always first, but two exports of the same pack are byte-identical. */
function orderChoices(seed, choices) {
  return [...(choices || [])].sort((a, b) => (hash(seed + '|' + a.id) - hash(seed + '|' + b.id)) || (a.id < b.id ? -1 : 1));
}
function choiceInner(c, lang, ctx) {
  const glyph = (c.glyph && typeof c.glyph === 'object') ? tr(c.glyph, lang) : c.glyph;
  if (glyph) {
    const word = [...String(glyph)].length > 2 ? ' glyph-word' : '';
    return `<span class="glyph${word}" dir="auto">${esc(glyph)}</span>`;
  }
  return ctx.pictureFor(c.pic);
}
function rounds(card) {
  return (card.interaction === 'match' && Array.isArray(card.rounds)) ? card.rounds : [card];
}
function isLanguageCourse(pack) { return pack.packType === 'language-course'; }
function audioPathsFor(pack) {
  const out = [];
  const add = (p) => { if (typeof p === 'string' && /^audio\/[\w.\-\/]+\.mp3$/.test(p) && fs.existsSync(path.join(ROOT, p))) out.push(p); };
  for (const c of pack.cards || []) if (c.audio) for (const l of LANGS) add(c.audio[l]);
  for (const it of pack.items || []) { add(it.l1 && it.l1.audio); add(it.l2 && it.l2.audio); }
  return [...new Set(out)].sort();
}
/** All three languages as sibling spans; CSS shows only the active one. */
function multi(field, opts = {}) {
  return LANGS.map((l) => {
    const t = tr(field, l);
    return `<span class="l" data-l="${l}" lang="${l}" dir="${DIR[l]}">${opts.html ? t : esc(t)}</span>`;
  }).join('');
}
function multiStr(ctx, key) {
  return LANGS.map((l) => `<span class="l" data-l="${l}" lang="${l}" dir="${DIR[l]}">${esc(ctx.STRINGS[l][key])}</span>`).join('');
}
function provenance(pack) {
  return `Sahar · ${esc(pack.packId)} v${esc(pack.version)} · ${esc(pack.license)} · ${esc(pack.attribution)} · source: github.com/MohammadaliMasjedi-source/Sahar (MIT code, CC-BY-SA-4.0 content)`;
}

/* ====================================================================
 * KOLIBRI HTML5 APP
 * ==================================================================== */

const APP_CSS = `
:root{--night:#0b1026;--night-2:#141a3a;--dusk:#3b2f63;--amber:#f4a259;--gold:#ffd89b;--cream:#fff6ea;--ink:#1c1430;--good:#6fcf97;--again:#f2994a;--tap:60px}
*{box-sizing:border-box}
html,body{margin:0;background:var(--night);color:var(--cream);font-family:"Vazirmatn","Segoe UI",system-ui,-apple-system,sans-serif;line-height:1.5}
.wrap{max-width:760px;margin-inline:auto;padding:16px 14px 48px}
.l{display:none}
html[data-lang="fa"] .l[data-l="fa"],html[data-lang="en"] .l[data-l="en"],html[data-lang="de"] .l[data-l="de"]{display:inline}
header{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;border-bottom:2px solid var(--amber);padding-bottom:10px;margin-bottom:14px}
h1{font-size:1.35rem;margin:0}
.langs button{min-width:48px;min-height:44px;border-radius:12px;border:1px solid var(--dusk);background:var(--night-2);color:var(--cream);font:inherit;cursor:pointer}
.langs button[aria-pressed="true"]{background:var(--amber);color:var(--ink);font-weight:700}
.note{background:var(--dusk);border-radius:12px;padding:8px 12px;font-size:.85rem;margin:0 0 14px}
.intro{margin:0 0 16px}
.card{background:var(--night-2);border-radius:18px;padding:14px;margin:0 0 16px}
.kind{font-size:.75rem;color:var(--gold);margin-bottom:6px}
.hero{display:flex;justify-content:center;margin:6px 0}
.hero svg{width:120px;height:120px}
.grid{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;margin:10px 0}
.choice{min-width:var(--tap);min-height:var(--tap);width:96px;height:96px;border-radius:18px;border:2px solid var(--dusk);background:var(--cream);color:var(--ink);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:6px}
.choice svg{width:100%;height:100%}
.choice.ok{border-color:var(--good);box-shadow:0 0 0 4px var(--good)}
.choice.wrong{border-color:var(--again)}
.glyph{font-size:2.4rem;font-weight:700}
.glyph-word{font-size:1.2rem}
.listen,.said{min-height:var(--tap);border-radius:30px;border:0;background:var(--amber);color:var(--ink);font:inherit;font-weight:700;padding:0 22px;cursor:pointer;margin:6px auto;display:block}
.fb{min-height:1.6em;text-align:center;font-size:1.1rem;font-weight:700;color:var(--gold)}
.fb .ans{display:block;font-weight:400;font-size:1rem;color:var(--cream)}
details{margin-top:8px;font-size:.92rem}
summary{cursor:pointer;color:var(--gold);min-height:44px;display:flex;align-items:center}
details p{margin:6px 0}
.round+.round{border-top:1px dashed var(--dusk);margin-top:10px;padding-top:10px}
.pair{display:flex;gap:16px;align-items:center;justify-content:center;flex-wrap:wrap}
.pair .w{font-size:1.4rem;font-weight:700}
.pair .t{font-size:.85rem;color:var(--gold)}
footer{font-size:.72rem;opacity:.75;margin-top:24px;text-align:center}
`;

// Inline player script. No network APIs (no fetch/XHR/WebSocket/beacon), no
// storage, no analytics. Only toggles language, plays bundled audio, and gives
// the same gentle feedback as the live app (great / tryAgain, never a score).
const APP_JS = `
(function(){
  var root=document.documentElement;
  function setLang(l){
    root.setAttribute('data-lang',l);root.setAttribute('lang',l);root.setAttribute('dir',l==='fa'?'rtl':'ltr');
    var bs=document.querySelectorAll('.langs button');
    for(var i=0;i<bs.length;i++)bs[i].setAttribute('aria-pressed',bs[i].getAttribute('data-set-lang')===l?'true':'false');
  }
  var h=(location.hash||'').replace('#','');
  if(h==='fa'||h==='en'||h==='de')setLang(h);
  function cur(){return root.getAttribute('data-lang')||'fa';}
  function pick(el){var x=el&&el.querySelector('[data-l="'+cur()+'"]');return x?x.innerHTML:'';}
  document.addEventListener('click',function(e){
    var t=e.target.closest('button');if(!t)return;
    if(t.hasAttribute('data-set-lang')){setLang(t.getAttribute('data-set-lang'));return;}
    var card=t.closest('.card');
    if(t.classList.contains('listen')){
      var a=t.parentNode.querySelector('audio[data-l="'+cur()+'"]');
      if(a){try{a.currentTime=0;a.play();}catch(_){}}
      else{var d=card&&card.querySelector('details');if(d)d.open=true;}
      return;
    }
    var fb=t.closest('.round')||card;fb=fb&&fb.querySelector('.fb');
    if(t.classList.contains('said')){
      if(fb)fb.innerHTML=pick(card.querySelector('.s-great'))+'<span class="ans">'+pick(card.querySelector('.s-answer'))+'</span>';return;
    }
    if(t.classList.contains('choice')){
      var r=t.closest('.round');
      var ok=t.getAttribute('data-id')===r.getAttribute('data-answer');
      if(ok){
        t.classList.add('ok');
        var last=!r.nextElementSibling||!r.nextElementSibling.classList.contains('round');
        fb.innerHTML=pick(card.querySelector('.s-great'))+(last?'<span class="ans">'+pick(card.querySelector('.s-answer'))+'</span>':'');
      }else{
        t.classList.add('wrong');setTimeout(function(){t.classList.remove('wrong');},500);
        fb.innerHTML=pick(card.querySelector('.s-try'));
      }
    }
  });
})();
`;

/** Localized glyph dicts ({fa,en,de} — e.g. a word to read in the learner's
 *  own script) get one span per language so the switcher swaps them. */
function appChoiceInner(c, ctx) {
  if (c.glyph && typeof c.glyph === 'object') {
    return LANGS.map((l) => `<span class="l" data-l="${l}" lang="${l}">${choiceInner(c, l, ctx)}</span>`).join('');
  }
  return choiceInner(c, 'fa', ctx);
}

function appCard(card, idx, pack, ctx) {
  const kindKey = KIND_KEY[card.type] || 'factOpinion';
  const audios = (card.audio && !ctx.noAudio) ? LANGS.filter((l) => card.audio[l] && fs.existsSync(path.join(ROOT, card.audio[l])))
    .map((l) => `<audio data-l="${l}" preload="none" src="${esc(card.audio[l])}"></audio>`).join('') : '';
  const listen = `<button type="button" class="listen">🔊 ${multiStr(ctx, 'listen')}</button>${audios}`;
  let body;
  if (card.interaction === 'repeat-aloud') {
    body = `<div class="round">${listen}<div class="fb" aria-live="polite"></div>` +
      `<button type="button" class="said">${multiStr(ctx, 'iSaidIt')}</button></div>`;
  } else {
    body = listen + `<p class="tap">${multiStr(ctx, 'tapPrompt')}</p>` + rounds(card).map((r, ri) => {
      const hero = r.heroPic ? `<div class="hero">${ctx.pictureFor(r.heroPic)}</div>` : '';
      const choices = orderChoices(card.id + ':' + ri, r.choices).map((c) =>
        `<button type="button" class="choice" data-id="${esc(c.id)}" aria-label="choice">${appChoiceInner(c, ctx)}</button>`).join('');
      return `<div class="round" data-answer="${esc(r.answerId)}">${hero}<div class="grid">${choices}</div><div class="fb" aria-live="polite"></div></div>`;
    }).join('');
  }
  return `<section class="card" id="${esc(card.id)}">
<div class="kind">${multiStr(ctx, kindKey)}</div>
${body}
<span hidden class="s-great">${multiStr(ctx, 'great')}</span><span hidden class="s-try">${multiStr(ctx, 'tryAgain')}</span><span hidden class="s-answer">${multi(card.answer)}</span>
<details><summary>${multiStr(ctx, 'caregiver')}</summary>
<p>${multi(card.prompt)}</p><p>${multi(card.caregiver)}</p><p>✓ ${multi(card.answer)}</p>
</details>
</section>`;
}

function appLcItem(item, pack, ctx) {
  const au = (p, l) => (p && !ctx.noAudio && fs.existsSync(path.join(ROOT, p))) ? `<audio data-l="${l}" preload="none" src="${esc(p)}"></audio>` : '';
  // The language-course pack pairs a Dari word (l1) with an English word (l2);
  // both are shown regardless of UI language, exactly as in bootstrap.js.
  return `<section class="card" id="${esc(item.id)}">
<div class="hero">${ctx.pictureFor(item.pic)}</div>
<div class="pair">
 <div lang="fa" dir="rtl"><div class="w">${esc(item.l1.text)}</div><div class="t">${esc(item.l1.translit || '')}</div></div>
 <div lang="en" dir="ltr"><div class="w">${esc(item.l2.text)}</div><div class="t">${esc(item.l2.translit || '')}</div></div>
</div>
<div class="round">
 <button type="button" class="listen" data-src="l1">🔊 ${esc(item.l1.text)}</button>${au(item.l1.audio, 'fa').replace('data-l="fa"', 'data-l="fa" data-k="l1"')}
 <button type="button" class="listen" data-src="l2">🔊 ${esc(item.l2.text)}</button>${au(item.l2.audio, 'en').replace('data-l="en"', 'data-l="en" data-k="l2"')}
</div>
<details><summary>${multiStr(ctx, 'caregiver')}</summary><p>${multi(item.caregiver)}</p></details>
</section>`;
}

// Language-course listen buttons play their own word (l1 or l2), not the UI language.
const LC_JS = `
document.addEventListener('click',function(e){
  var t=e.target.closest('button.listen[data-src]');if(!t)return;e.stopImmediatePropagation();
  var a=t.parentNode.querySelector('audio[data-k="'+t.getAttribute('data-src')+'"]');
  if(a){try{a.currentTime=0;a.play();}catch(_){}}
  else{var d=t.closest('.card').querySelector('details');if(d)d.open=true;}
},true);
`;

function renderKolibriApp(pack, ctx) {
  const audio = ctx.noAudio ? [] : audioPathsFor(pack);
  const lc = isLanguageCourse(pack);
  const note = (audio.length && pack.audioNote) ? `<p class="note">🔊 ${multi(pack.audioNote)}</p>` : '';
  const cards = lc ? (pack.items || []).map((it) => appLcItem(it, pack, ctx)).join('\n')
    : (pack.cards || []).map((c, i) => appCard(c, i, pack, ctx)).join('\n');
  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl" data-lang="fa">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(tr(pack.title, 'fa'))} — ${esc(tr(pack.title, 'en'))}</title>
<!-- ${provenance(pack)}
     Generated by tools/export (Kolibri HTML5 App). Content is re-packaged verbatim
     from content/${esc(pack.__file)}; do not edit here — edit the pack and re-export
     (content edits require the DO-NO-HARM.md review). No network requests. -->
<style>
${ctx.fontCss}
${APP_CSS}
</style>
</head>
<body>
<div class="wrap">
<header>
<h1>${multi(pack.title)}</h1>
<div class="langs" role="group">${LANGS.map((l) => `<button type="button" data-set-lang="${l}" aria-pressed="${l === 'fa'}" lang="${l}">${LANG_LABEL[l]}</button>`).join('')}</div>
</header>
${note}
<p class="intro">${multi(pack.intro)}</p>
${lc && pack.caregiverIntro ? `<p class="note">${multi(pack.caregiverIntro)}</p>` : ''}
${cards}
<details><summary>${multiStr(ctx, 'caregiver')}</summary><p lang="en" dir="ltr">${ctx.honestNoteHtml}</p></details>
<footer lang="en" dir="ltr">${provenance(pack)}</footer>
</div>
<script>${APP_JS}${lc ? LC_JS : ''}</script>
</body>
</html>
`;
  const assets = audio.map((p) => ({ name: p, data: fs.readFileSync(path.join(ROOT, p)) }));
  return { html, assets };
}

/* ====================================================================
 * PRINTABLE WORKSHEET (no JS)
 * ==================================================================== */

const SHEET_CSS = `
*{box-sizing:border-box}
html,body{margin:0;background:#fff;color:#1c1430;font-family:"Vazirmatn","Segoe UI",system-ui,-apple-system,sans-serif;line-height:1.55}
.wrap{max-width:800px;margin-inline:auto;padding:20px 18px 40px}
header{border-bottom:3px solid #f4a259;padding-bottom:8px;margin-bottom:12px}
h1{font-size:1.5rem;margin:0}
.meta{font-size:.78rem;color:#6b5f52;margin:2px 0 0}
.intro{margin:10px 0 14px}
.honest{border:1px solid #e7dcc9;border-radius:10px;padding:8px 12px;font-size:.8rem;margin:0 0 16px}
.card{border:1.5px solid #d9cdb8;border-radius:14px;padding:10px 14px;margin:0 0 12px;break-inside:avoid;page-break-inside:avoid}
.num{font-weight:700;font-size:1.05rem}
.kind{font-size:.78rem;color:#6b5f52;margin-inline-start:8px}
.prompt{margin:6px 0;font-size:1.05rem}
.hero{text-align:center}
.hero svg{width:96px;height:96px}
.grid{display:flex;flex-wrap:wrap;gap:14px;justify-content:center;margin:8px 0}
.tile{width:96px;text-align:center}
.tile .box{width:96px;height:96px;border:1.5px solid #bbb;border-radius:14px;display:flex;align-items:center;justify-content:center;padding:6px}
.tile svg{width:100%;height:100%}
.tile .mark{font-size:1.4rem;line-height:1.2}
.glyph{font-size:2.2rem;font-weight:700}
.glyph-word{font-size:1.1rem}
.cg{background:#fff6ea;border-radius:8px;padding:6px 10px;font-size:.88rem;margin-top:6px}
.cg b{display:block;font-size:.78rem;color:#6b5f52}
.say{font-size:2rem;text-align:center}
.round+.round{border-top:1px dashed #ccc;padding-top:6px}
.pair{display:flex;gap:22px;justify-content:center;align-items:center}
.pair .w{font-size:1.5rem;font-weight:700}
.pair .t{font-size:.8rem;color:#6b5f52}
.key{break-before:page;page-break-before:always;margin-top:24px}
.key h2{font-size:1.2rem;border-bottom:2px solid #f4a259}
.key li{margin:4px 0}
footer{margin-top:22px;font-size:.7rem;color:#6b5f52;text-align:center}
@page{margin:14mm}
@media print{.wrap{padding:0;max-width:none}a[href]::after{content:""}}
`;

function sheetCard(card, n, lang, ctx) {
  const kind = ctx.STRINGS[lang][KIND_KEY[card.type] || 'factOpinion'];
  let body;
  if (card.interaction === 'repeat-aloud') {
    body = `<div class="say" dir="ltr" aria-hidden="true">🔊 → 🗣</div>`;
  } else {
    body = rounds(card).map((r, ri) => {
      const hero = r.heroPic ? `<div class="hero">${ctx.pictureFor(r.heroPic)}</div>` : '';
      const tiles = orderChoices(card.id + ':' + ri, r.choices).map((c) =>
        `<div class="tile"><div class="box">${choiceInner(c, lang, ctx)}</div><div class="mark" aria-hidden="true">○</div></div>`).join('');
      return `<div class="round">${hero}<div class="grid">${tiles}</div></div>`;
    }).join('');
  }
  return `<section class="card">
<div><span class="num">${n}.</span><span class="kind">${esc(kind)}</span></div>
<p class="prompt">🔊 ${esc(tr(card.prompt, lang))}</p>
${body}
<div class="cg"><b>${esc(ctx.STRINGS[lang].caregiver)}</b>${esc(tr(card.caregiver, lang))}</div>
</section>`;
}

function sheetKeyItem(card, n, lang, ctx) {
  const picks = rounds(card).map((r) => {
    const c = (r.choices || []).find((x) => x.id === r.answerId);
    if (!c) return '';
    const glyph = (c.glyph && typeof c.glyph === 'object') ? tr(c.glyph, lang) : c.glyph;
    return glyph ? `<b dir="auto">${esc(glyph)}</b>` : `<span style="display:inline-block;width:28px;height:28px;vertical-align:middle">${ctx.pictureFor(c.pic)}</span>`;
  }).filter(Boolean).join(' ');
  return `<li>${n}. ${picks ? picks + ' — ' : ''}${esc(tr(card.answer, lang))}</li>`;
}

function sheetLcItem(item, n, lang, ctx) {
  return `<section class="card">
<div><span class="num">${n}.</span></div>
<div class="hero">${ctx.pictureFor(item.pic)}</div>
<div class="pair">
 <div lang="fa" dir="rtl"><div class="w">${esc(item.l1.text)}</div><div class="t">${esc(item.l1.translit || '')}</div></div>
 <div lang="en" dir="ltr"><div class="w">${esc(item.l2.text)}</div><div class="t">${esc(item.l2.translit || '')}</div></div>
</div>
<div class="cg"><b>${esc(ctx.STRINGS[lang].caregiver)}</b>${esc(tr(item.caregiver, lang))}</div>
</section>`;
}

function renderWorksheet(pack, lang, ctx) {
  const lc = isLanguageCourse(pack);
  const items = lc ? (pack.items || []).map((it, i) => sheetLcItem(it, i + 1, lang, ctx))
    : (pack.cards || []).map((c, i) => sheetCard(c, i + 1, lang, ctx));
  const key = lc ? '' : `<section class="key"><h2>✓ ${esc(tr(pack.title, lang))}</h2><ol style="list-style:none;padding:0">${
    (pack.cards || []).map((c, i) => sheetKeyItem(c, i + 1, lang, ctx)).join('')}</ol></section>`;
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${DIR[lang]}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(tr(pack.title, lang))}</title>
<!-- ${provenance(pack)}
     Generated by tools/export (printable worksheet, no JavaScript). Content is
     re-packaged verbatim from content/${esc(pack.__file)}; do not edit here. -->
<style>
${ctx.fontCss}
${SHEET_CSS}
</style>
</head>
<body>
<div class="wrap">
<header>
<h1>${esc(tr(pack.title, lang))}</h1>
<p class="meta" dir="ltr">Tier ${esc(pack.tier)} · ${esc(pack.ageBand)} · ${esc(pack.packId)}</p>
</header>
<p class="intro">${esc(tr(pack.intro, lang))}</p>
${lc && pack.caregiverIntro ? `<p class="cg">${esc(tr(pack.caregiverIntro, lang))}</p>` : ''}
<p class="honest" lang="en" dir="ltr">${ctx.honestNoteHtml}</p>
${items.join('\n')}
${key}
<footer dir="ltr">${provenance(pack)}</footer>
</div>
</body>
</html>
`;
}

module.exports = { loadContext, renderKolibriApp, renderWorksheet, audioPathsFor, LANGS, DIR, ROOT };
