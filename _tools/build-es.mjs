// Builds the Spanish site (/es/...) from the English pages, plus sitemap.xml and robots.txt.
//
//   node _tools/build-es.mjs
//
// English is the source of truth: edit the English pages, add any new sentence to es-dictionary.mjs, run this.
// The script lists every piece of English text it could not translate, so nothing is published half-translated.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXT, VALUES, JS, SAME } from './es-dictionary.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') + '/';
const BASE = 'https://vanguardaz.com/';

// indexable: false keeps a page out of the sitemap (the page itself is marked noindex)
const PAGES = [
  { dir: '',            indexable: true,  h1: null },
  { dir: 'reviews/',    indexable: false, h1: null },
  { dir: 'welcome/',    indexable: true,  h1: null },
  { dir: 'websiteone/', indexable: true,  h1: 'clamp(1.9rem, 6.2vw, 5rem)' },
  { dir: 'websitetwo/', indexable: true,  h1: 'clamp(1.9rem, 3.8vw, 2.75rem)' },
  { dir: 'portfolio/',  indexable: true,  h1: 'clamp(1.9rem, 6.2vw, 5rem)' },
];

const norm = s => s.replace(/\s+/g, ' ').trim();
const read = f => fs.readFileSync(ROOT + f, 'utf8').replace(/\r\n/g, '\n');
const write = (f, s) => {
  fs.mkdirSync(path.dirname(ROOT + f), { recursive: true });
  fs.writeFileSync(ROOT + f, s.replace(/\n/g, '\r\n'));
};

const usedText = new Set();
const usedJs = new Set();
const missing = [];

function tr(raw, where) {
  const key = norm(raw);
  if (Object.hasOwn(TEXT, key)) { usedText.add(key); return TEXT[key]; }
  if (!key || !/[A-Za-z]{2,}/.test(key.replace(/&[a-z]+;/gi, ''))) return null;
  if (SAME.has(key)) return null;
  missing.push(`${where}: ${key.slice(0, 140)}`);
  return null;
}

function translateSegment(seg, where) {
  // text between tags
  seg = seg.replace(/>([^<>]+)</g, (m, t) => {
    const es = tr(t, where);
    if (es === null) return m;
    const lead = /^[.,;:!?]/.test(es) ? '' : t.match(/^\s*/)[0];
    return '>' + lead + es + t.match(/\s*$/)[0] + '<';
  });
  // attributes people read or hear
  seg = seg.replace(/\b(alt|aria-label|placeholder|title|aria-roledescription)="([^"]*)"/g, (m, a, v) => {
    const es = tr(v, where + ' @' + a);
    return es === null ? m : `${a}="${es}"`;
  });
  // search and social snippets
  seg = seg.replace(/(<meta (?:name|property)="(?:description|og:title|og:description)" content=")([^"]*)(">)/g, (m, a, v, c) => {
    const es = tr(v, where + ' @meta');
    return es === null ? m : a + es + c;
  });
  // form answers
  seg = seg.replace(/\bvalue="([^"]+)"/g, (m, v) => (Object.hasOwn(VALUES, v) ? `value="${VALUES[v]}"` : m));
  return seg;
}

function buildPage(page) {
  const file = page.dir + 'index.html';
  const where = file;
  const depth = page.dir ? page.dir.split('/').filter(Boolean).length : 0;
  const urlEn = BASE + page.dir;
  const urlEs = BASE + 'es/' + page.dir;
  const relEn = depth ? '../../' + page.dir : '../';
  let html = read(file);

  // 1. translate text, attributes and scripts (script/style/comment blocks are protected from the text pass)
  const parts = html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->)/g);
  html = parts.map((part, i) => {
    if (i % 2 === 0) return translateSegment(part, where);
    if (part.startsWith('<script')) {
      if (part.includes('application/ld+json')) {
        return part
          .replace('"inLanguage": "en"', '"inLanguage": "es"')
          .replace(`"url": "${urlEn}"`, `"url": "${urlEs}"`)
          .replace(/("(?:name|description)": ")([^"]*)(")/g, (m, a, v, c) => { const es = tr(v, where + ' @ld'); return es === null ? m : a + es + c; });
      }
      let s = part;
      for (const [en, es] of JS) if (s.includes(en)) { usedJs.add(en); s = s.split(en).join(es); }
      return s;
    }
    return part;
  }).join('');

  // 2. language, canonical address and social locale
  const must = (s, a, b) => { if (!s.includes(a)) throw new Error(`${where}: expected "${a.slice(0, 70)}"`); return s.replace(a, () => b); };
  html = html.replace(/<html lang="en" data-alt-lang="es" data-alt-url="[^"]*">/, `<html lang="es" data-alt-lang="en" data-alt-url="${relEn}">`);
  if (!html.includes('<html lang="es"')) throw new Error(`${where}: <html> tag not patched`);
  html = must(html, `<link rel="canonical" href="${urlEn}">`, `<link rel="canonical" href="${urlEs}">`);
  html = must(html, `<meta property="og:url" content="${urlEn}">`, `<meta property="og:url" content="${urlEs}">`);
  html = must(html, '<meta property="og:locale" content="en_US">', '<meta property="og:locale" content="es_US">');
  html = must(html, '<meta property="og:locale:alternate" content="es_US">', '<meta property="og:locale:alternate" content="en_US">');

  // 3. language switch: Spanish is the current language here
  html = html.replace(/<div class="lang-switch"[\s\S]*?<\/div>/, m => {
    const ind = m.match(/^(\s*)/)[1];
    return `<div class="lang-switch" role="group" aria-label="Idioma">
${ind}  <a href="${relEn}" lang="en" hreflang="en" data-lang="en" title="English">EN</a>
${ind}  <a href="./" lang="es" hreflang="es" data-lang="es" aria-current="true" title="Español">ES</a>
${ind}</div>`;
  });

  // 4. paths: the Spanish page lives one level deeper but shares the English images
  if (page.dir === '') html = html.replace(/(?<![\w./-])img\//g, '../img/');
  else if (page.dir === 'reviews/') html = html.replace(/\.\.\/img\//g, '../../img/');
  else {
    html = html.replace(/(?<![\w./-])img\//g, `../../${page.dir}img/`);
    html = html.replace(/\.\.\/videos\//g, '../../videos/');
  }

  // video: use the Spanish cut if it exists, otherwise keep the English one and say so
  if (fs.existsSync(ROOT + 'videos/Vanguard_ES_45s_social.mp4')) {
    html = html.split('Vanguard_EN_45s_social.mp4').join('Vanguard_ES_45s_social.mp4')
      .replace('"inLanguage": "en-US"', '"inLanguage": "es-US"')
      .replace('<!-- video-note -->', '');
  } else {
    html = html.replace('<!-- video-note -->', '<p class="video-note">Video en inglés.</p>');
  }

  // 5. map embed in Spanish
  html = html.replace('&output=embed', '&output=embed&hl=es');

  // 6. the Spanish headline is longer, so it gets a slightly smaller size
  if (page.h1) {
    html = must(html, '  </style>', `    /* Spanish headline is longer */\n    .hero h1 { font-size: ${page.h1}; }\n  </style>`);
  }

  write('es/' + file, html);
  console.log('built es/' + file);
}

for (const p of PAGES) buildPage(p);

// ---- sitemap.xml and robots.txt ----
const today = new Date().toISOString().slice(0, 10);
const alt = dir => `    <xhtml:link rel="alternate" hreflang="en" href="${BASE}${dir}"/>
    <xhtml:link rel="alternate" hreflang="es" href="${BASE}es/${dir}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${BASE}${dir}"/>`;
const urls = PAGES.filter(p => p.indexable).flatMap(p => [BASE + p.dir, BASE + 'es/' + p.dir].map(loc =>
  `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n${alt(p.dir)}\n  </url>`));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`);
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${BASE}sitemap.xml\n`);
console.log('wrote sitemap.xml and robots.txt');

// ---- report ----
const unusedText = Object.keys(TEXT).filter(k => !usedText.has(k));
const unusedJs = JS.map(j => j[0]).filter(k => !usedJs.has(k));
if (unusedText.length) console.log(`\nDictionary entries not found in any English page (${unusedText.length}):\n  ` + unusedText.map(k => k.slice(0, 90)).join('\n  '));
if (unusedJs.length) console.log(`\nScript strings not found (${unusedJs.length}):\n  ` + unusedJs.join('\n  '));
if (missing.length) {
  console.log(`\nNOT TRANSLATED (${missing.length}):\n  ` + [...new Set(missing)].join('\n  '));
  process.exitCode = 2;
} else {
  console.log('\nEverything translated.');
}
