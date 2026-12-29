import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import { products } from './catalog.mjs';

const source = process.argv[2];
if (!source) throw new Error('Provide the product image root directory.');
const destination = new URL('./assets/product-images/', import.meta.url);
await mkdir(destination, { recursive: true });
const colorCodes = { green: 'GN', red: 'RD', beige: 'BG', brown: 'BR' };
const entries = [];
const dimensions = [];
const missing = [];
for (const product of products) {
  const folder = join(source, product.type === '組合' ? '組合圖' : product.sku);
  let files;
  try { files = await readdir(folder); }
  catch (error) { if (error.code !== 'ENOENT') throw error; files = []; }
  for (const [color, code] of Object.entries(colorCodes)) {
    const views = [];
    for (const [number, view, label] of [['01', 'front', '正視圖'], ['02', 'oblique', '斜側視圖']]) {
      const names = product.type === '組合'
        ? view === 'front' ? [`組合圖_${product.imageName}_${product.imageCount}_${code}-實體Logo.png`] : []
        : [`${product.sku}-${code}-${number}-${label}-01-實體Logo.png`, `${product.sku}-${code}-${number}-${label}-Logo.png`];
      const candidates = names.filter(name => files.includes(name));
      if (candidates.length > 1) throw new Error(`Ambiguous product view: ${product.sku}/${code}/${view}`);
      const expected = candidates[0];
      // Exact original filename excludes size charts, drafts and similar SKUs.
      if (!expected) continue;
      const bytes = await readFile(join(folder, expected));
      const filename = `${product.sku}-${code}-${view}.png`;
      await writeFile(new URL(filename, destination), bytes);
      views.push({ view, filename, contentType: 'image/png', sourceFilename: expected, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
    const front = views.find(image => image.view === 'front');
    if (front) {
      const filename = `${product.sku}-${code}-preview.webp`;
      const bytes = await sharp(await readFile(new URL(front.filename, destination))).resize({ width: 640, height: 480, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
      await writeFile(new URL(filename, destination), bytes);
      entries.push({ sku: product.sku, color, code, views, preview: { view: 'preview', filename, contentType: 'image/webp', sourceFilename: front.sourceFilename, sourceSha256: front.sha256, sha256: createHash('sha256').update(bytes).digest('hex') } });
    }
    else missing.push({ sku: product.sku, color, reason: 'Missing exact front product photo' });
  }
  const technicalNames = product.type === '組合'
    ? product.technicalApproved ? [`組合圖_${product.imageName}_尺寸標示圖-實體Logo.png`] : []
    : [`${product.sku}_尺寸標示圖.jpg`, `${product.sku}_尺寸標示圖-實體Logo.png`, `${product.sku}-尺寸標示圖-實體Logo.png`];
  const technical = technicalNames.filter(name => files.includes(name));
  if (technical.length > 1) throw new Error(`Ambiguous dimension reference: ${product.sku}`);
  if (technical[0]) {
    const bytes = await readFile(join(folder, technical[0]));
    const filename = `${product.sku}-dimensions${extname(technical[0])}`;
    await writeFile(new URL(filename, destination), bytes);
    dimensions.push({ sku: product.sku, view: 'dimensions', filename, contentType: extname(filename) === '.png' ? 'image/png' : 'image/jpeg', sourceFilename: technical[0], sha256: createHash('sha256').update(bytes).digest('hex') });
  }
}
if (missing.length) throw new Error(`Missing final product views: ${JSON.stringify(missing)}`);
await writeFile(new URL('../product-image-index.json', destination), JSON.stringify({ entries, dimensions }, null, 2) + '\n');
console.log(JSON.stringify({ indexedVariants: entries.length, copiedImages: entries.reduce((count, entry) => count + entry.views.length, 0), previews: entries.length, backendDimensions: dimensions.length }));
