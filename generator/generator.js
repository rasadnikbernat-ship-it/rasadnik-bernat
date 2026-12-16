const { readFile, writeFile } = require('node:fs/promises');
const { rmSync, mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const pretty = require('pretty');
const browserify = require('browserify');
const CleanCSS = require('clean-css');
const minify = require('html-minifier').minify;
const { mapCommonTemplates } = require('./common/common');
const { normalizeSocial } = require('./contact/social');
const { createLocales } = require('./locales/locales');
const { keepNewlines, localizeHtml, rebaseHtml } = require('./common/lang');
const { resolveColor, normalizeTheme } = require('./common/theme');
const { getData } = require('./data');
const { mapProductsTemplate } = require('./products/products');
const { mapServicesTemplate } = require('./services/services');
const { mapContactTemplate } = require('./contact/contact');
const { mapAboutTemplate } = require('./about/about');
const { mapGalleryTemplate } = require('./gallery/gallery');
const { generatePriceList } = require('./priceList/priceList');
const { buildThemeCss } = require('./common/theme');
const { renderBannerButtons, sectionTokens, getSectionPlan, applySectionThemes, arrangeNav, applyMeta, applyTextTokens, buildSiteCss, buildJsonLd } = require('./common/site');
const { getDefaultImagePath, getDefaultImageMime, getDefaultImageRel } = require('./common/defaults');
const config = require('../config.json');
const crypto = require('node:crypto');
const { makeSocialImage, makeThumb } = require('./common/images');

const MINIFY_HTML = true;
const MINIFY_CSS = true;
const MINIFY_JS = true;

const indexHTMLTemplatePath = path.join(__dirname, './index.html');
const indexPath = path.join(__dirname, '../index.html');
const indexEnPath = path.join(__dirname, '../en/index.html');
const scriptTemplatePath = path.join(__dirname, './js/script.js');
const indexCSSTemplatePath = path.join(__dirname, './css/index.css');
// Ime skripte = hash sadržaja (stabilno dok se skripta ne promijeni; služi i kao cache-busting).
let scriptName = '';
let cssVersion = ''; // hash sadržaja css/index.css -> ?v=... u linku (cache-busting)
const scriptDirPath = path.join(__dirname, `../scripts`);
const cssIndexPath = path.join(__dirname, '../css/index.css');

(async () => {
  try {
    const data = getData();
    await createScripts(); // prvo: treba hash imena skripte za index.html
    await createIndexCSS(); // prvo: treba hash za link u index.html
    await createIndexHTML(data);
    createDocs(data);
  } catch (err) {
    console.error(err);
  }
})();

const LANGS = ['hr', 'en'];

async function createIndexHTML(data) {
  const { contact, ...rest } = data;
  const locales = createLocales(rest);
  // Slike koje dijele obje jezične verzije generiraju se jednom.
  const bannerRel = getDefaultImageRel('banner');
  let socialRel = bannerRel;
  try {
    if (await makeSocialImage(path.join(__dirname, '..', bannerRel), path.join(__dirname, '../images/social.jpg'))) socialRel = 'images/social.jpg';
  } catch (err) { console.warn('og:image nije generirana:', err.message); }
  const shared = { bannerRel, socialRel, logo: await getWebLogoPath() };
  for (const lang of LANGS) {
    const html = await buildPage(data, lang, locales[lang], shared);
    const outPath = lang === 'hr' ? indexPath : indexEnPath;
    mkdirSync(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, pretty(MINIFY_HTML ? minifyHTML(html) : html));
  }
}

// Jedna jezična verzija stranice: hr -> /index.html, en -> /en/index.html.
async function buildPage(data, lang, locale, shared) {
  const { contact, products, services, about } = data;
  const site = config.site || {};
  const en = lang === 'en';
  // Redoslijed i vidljivost sekcija (Postavke -> Sekcije).
  const indexHTMLTemplate = (await readFile(indexHTMLTemplatePath, { encoding: 'utf8' }))
    .replaceAll('{{sections.html}}', sectionTokens(site));
  const { hidden } = getSectionPlan(site);
  let indexHTML = await mapCommonTemplates(indexHTMLTemplate);
  indexHTML = arrangeNav(indexHTML, site);
  indexHTML = await mapContactTemplate(indexHTML, contact);
  indexHTML = await mapProductsTemplate(indexHTML, products);
  indexHTML = await mapServicesTemplate(indexHTML, services);
  indexHTML = await mapAboutTemplate(indexHTML, about);
  if (!hidden.includes('gallery')) indexHTML = await mapGalleryTemplate(indexHTML);
  indexHTML = indexHTML.replaceAll('{{currency}}', () => escapeCurrency(config.priceList.currency)).replaceAll('{{scriptName}}', scriptName).replaceAll('{{cssVersion}}', cssVersion);
  // Slike (logo, favicon), meta podaci i tekstovi iz editora.
  indexHTML = indexHTML
    .replaceAll('{{img:logo}}', shared.logo)
    .replaceAll('{{img:favicon.type}}', getDefaultImageMime('favicon'))
    .replaceAll('{{img:favicon}}', getDefaultImagePath('favicon'));
  indexHTML = indexHTML.replaceAll('{{bannerButtons}}', () => renderBannerButtons(site));
  indexHTML = applySectionThemes(indexHTML, site);
  // Preload naslovne slike ubrzava prikaz (LCP).
  indexHTML = indexHTML.replaceAll('{{bannerPreload}}', () => `<link rel="preload" as="image" href="./${shared.bannerRel.split('/').map(encodeURIComponent).join('/')}" fetchpriority="high">`);
  const meta = en && locale.meta ? { title: locale.meta.title, description: locale.meta.description } : undefined;
  indexHTML = applyMeta(indexHTML, site, { image: shared.socialRel, meta, path: en ? 'en/' : '', locale: en ? 'en_GB' : 'hr_HR' });
  indexHTML = indexHTML.replaceAll('{{themeColor}}', () => resolveColor(normalizeTheme(config.theme), 'navBg'));
  // Kontakt (s istim zadanim poveznicama kao u sekciji Kontakt).
  indexHTML = indexHTML.replaceAll('{{jsonLd}}', () => buildJsonLd({ ...(contact || {}), social: normalizeSocial((contact || {}).social) }));
  indexHTML = applyTextTokens(indexHTML, site, locale);
  // Aktivni jezik u izborniku.
  indexHTML = indexHTML.replace(`id="${lang}" class="nav-link nav-link-language"`, `id="${lang}" class="nav-link nav-link-language nav-link-language-active" aria-current="true"`);
  indexHTML = indexHTML.replaceAll('{{base}}', '');
  // (en: prijevod se primjenjuje prije očuvanja prijeloma redaka)
  if (en) {
    indexHTML = localizeHtml(indexHTML, locale).replace('<html lang="hr">', '<html lang="en">');
    indexHTML = rebaseHtml(indexHTML);
  }
  indexHTML = indexHTML.replaceAll('{{href:hr}}', en ? '../' : './').replaceAll('{{href:en}}', en ? './' : 'en/');
  return keepNewlines(indexHTML);
}

// Logo u izborniku prikazuje se 48 px, a logo.png može imati i više MB: za web se generira mala WebP verzija (PDF koristi original).
async function getWebLogoPath() {
  const original = getDefaultImagePath('logo');
  try {
    const rel = getDefaultImageRel('logo');
    if (/\.(svg|ico)$/i.test(rel)) return original;
    const dir = path.join(__dirname, '../images/logo-web');
    const name = await makeThumb(path.join(__dirname, '..', rel), dir, 192);
    for (const f of require('node:fs').readdirSync(dir)) if (f !== name) rmSync(path.join(dir, f), { force: true });
    return `./images/logo-web/${name}`;
  } catch (err) {
    console.warn('Web logo nije generiran:', err.message);
    return original;
  }
}

function minifyHTML(html) {
  return minify(html, {
    removeComments: true,
    removeCommentsFromCDATA: true,
    collapseWhitespace: true,
    collapseBooleanAttributes: true,
    removeAttributeQuotes: true,
    removeRedundantAttributes: true,
    useShortDoctype: true,
    removeEmptyAttributes: true,
  });
}

function escapeCurrency(c) {
  return String(c ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

async function createIndexCSS() {
  const cssIndex = await readFile(indexCSSTemplatePath, { encoding: 'utf8' });
  // Tema iz config.json (boje + font) — vidi common/theme.js.
  const { head, tail } = buildThemeCss(config.theme);
  const siteCss = buildSiteCss(config.site, { banner: getDefaultImageRel('banner') });
  const fullCss = head + cssIndex + '\n' + tail + siteCss;
  const outCss = MINIFY_CSS ? new CleanCSS({}).minify(fullCss).styles : fullCss;
  cssVersion = crypto.createHash('sha1').update(outCss).digest('hex').slice(0, 10);
  await writeFile(cssIndexPath, outCss);
}

async function createScripts() {
  await browserifyJS();
}

function createDocs(data) {
  const { products } = data;
  generatePriceList(products);
}

async function browserifyJS() {
  try {
    rmSync(scriptDirPath, { recursive: true, force: true });
    mkdirSync(scriptDirPath, { recursive: true });
    let jsMin = browserify(scriptTemplatePath);
    if (MINIFY_JS) jsMin = jsMin.transform(path.join(__dirname, './node_modules/@browserify/uglifyify'), { global: true });
    const code = await new Promise((resolve, reject) => {
      jsMin.bundle((err, buf) => (err ? reject(err) : resolve(buf)));
    });
    scriptName = `${crypto.createHash('sha1').update(code).digest('hex').slice(0, 16)}.js`;
    writeFileSync(path.join(scriptDirPath, scriptName), code);
  } catch (err) {
    console.error('Greška:', err);
    throw err;
  }
}