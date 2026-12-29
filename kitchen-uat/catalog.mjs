import spec from './assets/product-spec.json' with { type: 'json' };
import storeCatalog from './assets/store-catalog.json' with { type: 'json' };
import bundles from './assets/bundle-spec.json' with { type: 'json' };

export const store = 'https://www.kitchenproject.store';
export const maxModules = 5;
const colorIds = { GN: 'green', RD: 'red', BR: 'brown', BG: 'beige' };
const swatches = { GN: '#35766d', RD: '#a74139', BR: '#6f5043', BG: '#ded3b0' };
export const colors = spec.colors.map(color => ({ ...color, id: colorIds[color.code], hex: swatches[color.code] }));
const official = new Map(storeCatalog.products.map(product => [product.sku, product]));
const types = { PL: '料理台', SK: '水槽流理台', ST: '瓦斯爐台', EB: '嵌爐', GC: '瓦斯箱', CT: '轉角櫃' };
const descriptions = {
  PL: 'stainless steel worktop, no sink or cooktop',
  SK: 'sink cabinet, match the exact sink position and door layout in the attached references',
  ST: 'low stove support module, no sink',
  EB: 'built-in cooktop module, no sink',
  GC: 'closed gas cylinder cabinet, no visible cylinder',
  CT: 'corner cabinet module, use the reference shape to form a corner layout',
};
const singles = spec.models.filter(model => types[model.sku.split('-')[1]]).map(model => {
  const listing = official.get(model.sku);
  if (!listing) throw new Error(`Official product missing: ${model.sku}`);
  const size = spec.dimensions.find(row => row.sku === model.sku);
  const side = model.sku.endsWith('-L') ? ', sink basin on the left when facing the unit'
    : model.sku.endsWith('-R') ? ', sink basin on the right when facing the unit' : '';
  return { ...model, name: listing.name, type: types[model.sku.split('-')[1]],
    width: size?.width ?? null, height: size?.height ?? null, depth: size?.depth ?? null,
    description: descriptions[model.sku.split('-')[1]] + side, url: listing.url, moduleCount: 1, image: null };
});
const sets = bundles.map(bundle => {
  const listing = official.get(bundle.sku);
  if (!listing) throw new Error(`Official bundle missing: ${bundle.sku}`);
  return { ...bundle, name: listing.name, type: '組合', url: listing.url, image: null,
    description: `One complete ${bundle.moduleCount}-module ${bundle.layout === 'corner' ? 'L-shaped' : 'linear'} set: ${bundle.summary}. Follow the exact module order and sink orientation shown in the bundle photograph. Component dimensions in cm: ${bundle.components.map(part => `${part.sku || part.label} width ${part.width}`).join('; ')}. Cabinet depth is 56 cm; ${bundle.layout === 'corner' ? 'L-shaped footprint is 255 by 143 cm.' : `total run width is ${bundle.width} cm.`}` };
});
const positions = new Map();
const covers = ['green', 'beige', 'red', 'brown'];
export const products = [...singles, ...sets].map(product => {
  const index = positions.get(product.type) || 0;
  positions.set(product.type, index + 1);
  return { ...product, coverColor: covers[index % covers.length] };
});
