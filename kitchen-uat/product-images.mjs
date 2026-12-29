import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import index from './assets/product-image-index.json' with { type: 'json' };

const root = new URL('./assets/product-images/', import.meta.url);
const confirmedColors = new Set(['green', 'red', 'brown', 'beige']);
const variants = new Map(index.entries.map(entry => [`${entry.sku}/${entry.color}`, entry]));
const dimensions = new Map((index.dimensions || []).map(view => [view.sku, view]));
const allowedFiles = new Map([...index.entries.flatMap(entry => [...entry.views, ...(entry.preview ? [entry.preview] : [])]), ...dimensions.values()].map(view => [view.filename, view]));

export function dimensionView(sku) { return dimensions.get(sku); }
export function previewView(sku, color) { return variants.get(`${sku}/${color}`)?.preview; }

export function productViews(sku, color) {
  if (!confirmedColors.has(color)) return [];
  return variants.get(`${sku}/${color}`)?.views || [];
}

export function productImageUrl(sku, color, view = 'front') {
  if (view === 'preview') return previewView(sku, color) ? `/api/product-image/${sku}/${color}/preview` : null;
  return productViews(sku, color).some(image => image.view === view)
    ? `/api/product-image/${sku}/${color}/${view}` : null;
}

export async function readProductImage(reference) {
  if (allowedFiles.get(reference.filename) !== reference) throw new Error('Unknown reference image');
  const bytes = await readFile(new URL(reference.filename, root));
  if (createHash('sha256').update(bytes).digest('hex') !== reference.sha256) throw new Error('Reference checksum mismatch');
  return bytes;
}
