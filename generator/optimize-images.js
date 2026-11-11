/**
 * Jednokratna (ili ponovljiva) optimizacija postojećih slika: jpg/jpeg/png -> WebP, ograničena širina.
 * Ažurira reference u data.json i config.json (imageName, imageOrder, galleryOrder, zadane slike).
 *
 *   npm run optimize            (iz root foldera)   — pretvori i obriši izvornike
 *   npm run optimize -- --dry   — samo prikaži što bi se dogodilo
 *
 * Izvornici ostaju u git povijesti (git checkout vraća stanje prije optimizacije).
 * Nove slike dodane kroz editor optimiziraju se automatski; ovo je samo za slike koje su već u repozitoriju.
 */
const fs = require('node:fs');
const path = require('node:path');
const { optimizeImage } = require('./common/images');

const ROOT = path.join(__dirname, '..');
const DRY = process.argv.includes('--dry');
const DATA = path.join(ROOT, 'data.json');
const CONFIG = path.join(ROOT, 'config.json');

const IMG = path.join(ROOT, 'images');
// [mapa, vrsta slike, ključ za referencu]
function targets() {
  const out = [];
  const prodRoot = path.join(IMG, 'products');
  if (fs.existsSync(prodRoot)) {
    fs.readdirSync(prodRoot, { withFileTypes: true }).filter((d) => d.isDirectory()).forEach((d) => out.push({ dir: path.join(prodRoot, d.name), kind: 'products', scope: 'product:' + d.name }));
  }
  out.push({ dir: path.join(IMG, 'services'), kind: 'services', scope: 'services' });
  out.push({ dir: path.join(IMG, 'about'), kind: 'about', scope: 'about' });
  out.push({ dir: path.join(IMG, 'gallery', 'images'), kind: 'gallery', scope: 'gallery' });
  return out;
}

const fmt = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB');

(async () => {
  const renames = {}; // scope -> { 'stara.jpg': 'nova.webp' }
  let before = 0, after = 0, count = 0;

  async function convertFile(file, kind) {
    const buf = fs.readFileSync(file);
    const opt = await optimizeImage(path.basename(file), buf, kind);
    before += buf.length;
    if (!opt.converted || opt.after >= buf.length) { after += buf.length; return null; }
    let target = path.join(path.dirname(file), opt.name);
    let i = 1;
    while (fs.existsSync(target) && target !== file) {
      target = path.join(path.dirname(file), opt.name.replace(/\.webp$/, `-${i++}.webp`));
    }
    after += opt.after;
    count++;
    console.log(`  ${path.relative(ROOT, file)}  ${fmt(buf.length)} -> ${fmt(opt.after)}`);
    if (!DRY) {
      fs.writeFileSync(target, opt.buf);
      if (target !== file) fs.unlinkSync(file);
    }
    return path.basename(target);
  }

  for (const t of targets()) {
    if (!fs.existsSync(t.dir)) continue;
    for (const f of fs.readdirSync(t.dir)) {
      if (!/\.(jpe?g|png)$/i.test(f)) continue;
      const nw = await convertFile(path.join(t.dir, f), t.kind);
      if (nw) (renames[t.scope] = renames[t.scope] || {})[f] = nw;
    }
  }

  // Naslovna slika (banner-2.jpg -> banner-2.webp)
  const banner = path.join(IMG, 'banner-2.jpg');
  if (fs.existsSync(banner)) await convertFile(banner, 'banner');

  // Zadane slike iz editora (images/defaults/*; logo i favicon se ne diraju)
  const defs = path.join(IMG, 'defaults');
  const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  if (fs.existsSync(defs)) {
    for (const f of fs.readdirSync(defs)) {
      if (!/\.(jpe?g|png)$/i.test(f) || /^(logo|favicon)-/.test(f)) continue;
      const nw = await convertFile(path.join(defs, f), f.startsWith('banner-') ? 'banner' : 'products');
      if (nw && cfg.defaultImages) {
        Object.keys(cfg.defaultImages).forEach((k) => { if (cfg.defaultImages[k] === 'images/defaults/' + f) cfg.defaultImages[k] = 'images/defaults/' + nw; });
      }
    }
  }

  // Reference u data.json
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  (data.services || []).forEach((s) => { const m = (renames.services || {})[s.imageName]; if (m) s.imageName = m; });
  (data.about || []).forEach((a) => { const m = (renames.about || {})[a.imageName]; if (m) a.imageName = m; });
  (data.products || []).forEach((p) => {
    const m = renames['product:' + p.imageDir];
    if (m && Array.isArray(p.imageOrder)) p.imageOrder = p.imageOrder.map((n) => m[n] || n);
  });
  // Reference u config.json (redoslijed galerije)
  const g = renames.gallery || {};
  if (cfg.site && Array.isArray(cfg.site.galleryOrder)) cfg.site.galleryOrder = cfg.site.galleryOrder.map((n) => g[n] || n);

  if (!DRY) {
    fs.writeFileSync(DATA, JSON.stringify(data, null, 2) + '\n', 'utf8');
    fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  }
  console.log(`\n${DRY ? '[dry-run] ' : ''}Pretvoreno slika: ${count}. Veličina: ${fmt(before)} -> ${fmt(after)}.`);
  if (!DRY) console.log('Sada pokreni "Spremi i generiraj web" u editoru (ili npm run build).');
})();
