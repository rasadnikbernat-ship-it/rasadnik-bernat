// Optimizacija slika: pretvorba u WebP + ograničenje veličine. Koristi ffmpeg-static (već je ovisnost generatora),
// pa nije potrebna dodatna instalacija. Ako pretvorba ne uspije, zadržava se izvorna slika (upload nikad ne pada zbog ovoga).
const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');

let ffmpegPath = null;
try { ffmpegPath = require('ffmpeg-static'); } catch { /* bez ffmpega -> bez optimizacije */ }

// Ulazni formati koji se pretvaraju. GIF se ne dira (može biti animiran).
const CONVERTIBLE = ['.jpg', '.jpeg', '.png', '.webp'];

// Najveća širina po vrsti slike (piksela). Slike se nikad ne povećavaju.
const MAX_WIDTH = { products: 1200, services: 1200, about: 1200, gallery: 1600, banner: 1920 };
const QUALITY = 78;

function runFfmpeg(args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    let err = '';
    child.stdout.on('data', (c) => out.push(c));
    child.stderr.on('data', (c) => { err += c.toString(); if (err.length > 20000) err = err.slice(-20000); });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(err.split('\n').filter(Boolean).pop() || `ffmpeg ${code}`))));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

// Pretvori sliku u WebP (EXIF rotacija se primjenjuje automatski, prozirnost PNG-a ostaje).
async function convertToWebp(buf, maxWidth, quality = QUALITY) {
  return runFfmpeg([
    '-v', 'error', '-i', 'pipe:0',
    '-vf', `scale='min(${maxWidth},iw)':-1`,
    '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6',
    '-f', 'webp', 'pipe:1',
  ], buf);
}

// optimizeImage('Foto 1.JPG', buffer, 'products') -> { name: 'foto-1.webp', buf, before, after, converted }
// Nepodržan format ili greška -> vraća izvorne podatke.
async function optimizeImage(fileName, buf, kind) {
  const ext = path.extname(fileName).toLowerCase();
  const same = { name: fileName, buf, before: buf.length, after: buf.length, converted: false };
  if (!ffmpegPath || !CONVERTIBLE.includes(ext)) return same;
  try {
    const out = await convertToWebp(buf, MAX_WIDTH[kind] || 1600);
    if (!out.length) return same;
    // Već optimiziran WebP koji bi postao veći: ostavi kakav je.
    if (ext === '.webp' && out.length >= buf.length) return same;
    return { name: fileName.slice(0, fileName.length - ext.length) + '.webp', buf: out, before: buf.length, after: out.length, converted: true };
  } catch (err) {
    console.warn(`Optimizacija slike "${fileName}" nije uspjela, zadržavam izvornik: ${err.message}`);
    return same;
  }
}

// Dimenzije slike { width, height } ili null (čita ih ffmpeg; koristi se za width/height atribute na webu).
const sizeCache = new Map();
function imageSize(file) {
  if (sizeCache.has(file)) return sizeCache.get(file);
  let size = null;
  if (ffmpegPath) {
    try {
      const r = spawnSync(ffmpegPath, ['-hide_banner', '-i', file], { encoding: 'utf8' });
      const line = String(r.stderr || '').split('\n').find((l) => /Video:/.test(l)) || '';
      const m = line.replace(/\[[^\]]*\]/g, '').replace(/(?<![0-9])0x[0-9a-f]+/gi, '').match(/\b(\d{2,5})x(\d{2,5})\b/);
      if (m) size = { width: Number(m[1]), height: Number(m[2]) };
    } catch { /* bez dimenzija */ }
  }
  sizeCache.set(file, size);
  return size;
}

function sizeAttrs(file) {
  const s = imageSize(file);
  return s ? ` width="${s.width}" height="${s.height}"` : '';
}

// Slika za dijeljenje linka (og:image): 1200x630 JPEG, jer je JPEG najsigurniji za Facebook/WhatsApp/LinkedIn.
async function makeSocialImage(srcFile, destFile) {
  if (!ffmpegPath) return false;
  const fs = require('node:fs');
  const src = fs.readFileSync(srcFile);
  const out = await runFfmpeg([
    '-v', 'error', '-i', 'pipe:0',
    '-vf', 'scale=1200:630:force_original_aspect_ratio=increase,crop=1200:630',
    '-frames:v', '1', '-q:v', '4', '-f', 'mjpeg', 'pipe:1',
  ], src);
  if (!out.length) return false;
  fs.writeFileSync(destFile, out);
  return true;
}

// Male slike za web (kartice sadnica, logo u izborniku): generiraju se pri buildu iz izvornika, izvornik ostaje netaknut.
// Ime datoteke = hash sadržaja + širina, pa se nepromijenjene slike ne generiraju ponovno.
async function makeThumb(srcFile, outDir, width, quality = 72) {
  const fs = require('node:fs');
  const crypto = require('node:crypto');
  const src = fs.readFileSync(srcFile);
  const name = crypto.createHash('sha1').update(src).update(`:${width}`).digest('hex').slice(0, 16) + '.webp';
  const out = path.join(outDir, name);
  if (!fs.existsSync(out)) {
    fs.mkdirSync(outDir, { recursive: true });
    const buf = await convertToWebp(src, width, quality);
    if (!buf.length) throw new Error('prazan izlaz');
    fs.writeFileSync(out, buf);
  }
  return name;
}

module.exports = { makeThumb, makeSocialImage, optimizeImage, convertToWebp, imageSize, sizeAttrs, CONVERTIBLE, MAX_WIDTH };
