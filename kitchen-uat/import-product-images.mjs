import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { products } from './catalog.mjs';

const source = process.argv[2];
if (!source) throw new Error('Provide the product image root directory.');
const destination = new URL('./assets/product-images/', import.meta.url);
await mkdir(destination, { recursive: true });
const colorCodes = { green: 'GN', red: 'RD', beige: 'BG', brown: 'BR' };
const entries = [];
const missing = [];
for (const product of products) {
  let files;
  try { files = await readdir(join(source, product.sku)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; files = []; }
  for (const [color, code] of Object.entries(colorCodes)) {
    const views = [];
    for (const [number, view, label] of [['01', 'front', '正視圖'], ['02', 'oblique', '斜側視圖']]) {
      const candidates = [`${product.sku}-${code}-${number}-${label}-01-實體Logo.png`, `${product.sku}-${code}-${number}-${label}-Logo.png`].filter(name => files.includes(name));
      if (candidates.length > 1) throw new Error(`Ambiguous product view: ${product.sku}/${code}/${view}`);
      const expected = candidates[0];
      // Exact original filename excludes size charts, drafts and similar SKUs.
      if (!expected) continue;
      const bytes = await readFile(join(source, product.sku, expected));
      const filename = `${product.sku}-${code}-${view}.png`;
      await writeFile(new URL(filename, destination), bytes);
      views.push({ view, filename, contentType: 'image/png', sourceFilename: expected, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
    if (views.some(image => image.view === 'front')) entries.push({ sku: product.sku, color, code, views });
    else missing.push({ sku: product.sku, color, reason: 'Missing exact front product photo' });
  }
}
await writeFile(new URL('../product-image-index.json', destination), JSON.stringify({ entries }, null, 2) + '\n');
console.log(JSON.stringify({ indexedVariants: entries.length, copiedImages: entries.reduce((count, entry) => count + entry.views.length, 0), missingSkus: [...new Set(missing.map(entry => entry.sku))] }));
