import spec from './assets/product-spec.json' with { type: 'json' };

export const store = 'https://www.kitchenproject.store';
const colorIds = { GN: 'green', RD: 'red', BR: 'brown', BG: 'beige' };
const swatches = { GN: '#35766d', RD: '#a74139', BR: '#6f5043', BG: '#ded3b0' };
export const colors = spec.colors.map(color => ({ ...color, id: colorIds[color.code], hex: swatches[color.code] }));

// Existing verified Wix page paths. New model pages await their Wix mapping.
const slugs = {
  'KP-PL-040': 'kp-pl-040-40公分平台',
  'KP-PL-072': 'kp-pl-072-72公分平台',
  'KP-PL-100': 'kp-pl-100-100公分平台',
  'KP-PL-144': 'kp-pl-100-100公分平台-的複本',
  'KP-SK-100-L': 'kp-sk-100-l-100-公分洗台-左',
  'KP-SK-100-R': 'kp-sk-100-r-100-公分洗台-右',
  'KP-SK-144-L': 'kp-sk-144-l-144-公分洗台-左',
  'KP-SK-144-M': 'kp-sk-144-m-144-公分洗台-中',
  'KP-SK-144-R': 'kp-sk-144-r-144-公分洗台-右',
  'KP-ST-072': 'kp-st-072-72-公分爐台',
  'KP-EB-072': 'kp-eb-072-72-公分嵌爐台',
  'KP-GC-016': 'kp-gs-016-16kg瓦斯箱',
  'KP-GC-020': 'kp-gs-020-20kg瓦斯箱',
};
const descriptions = {
  PL: 'stainless steel worktop, no sink or cooktop',
  SK: 'sink cabinet, match the exact sink position and door layout in the attached references',
  ST: 'low stove support module, no sink',
  EB: 'built-in cooktop module, no sink',
  GS: 'closed gas cylinder cabinet, no visible cylinder',
  GC: 'closed gas cylinder cabinet, no visible cylinder',
  CT: 'corner cabinet module, use the reference shape to form a corner layout',
  WC: 'wall-mounted cabinet',
  HD: 'hood cabinet',
};

export const products = spec.models.map(model => {
  // Two wall-cabinet dimension rows omit SKU zero padding. Match their full official name.
  const size = spec.dimensions.find(row => row.sku === model.sku)
    || spec.dimensions.find(row => row.name === model.name);
  const side = model.sku.endsWith('-L') ? ', sink basin on the left when facing the unit'
    : model.sku.endsWith('-R') ? ', sink basin on the right when facing the unit' : '';
  return {
    ...model,
    width: size?.width ?? null,
    height: size?.height ?? null,
    depth: size?.depth ?? null,
    description: (descriptions[model.sku.split('-')[1]] || model.type) + side,
    url: slugs[model.sku] ? `${store}/product-page/${encodeURIComponent(slugs[model.sku])}` : null,
    image: null,
  };
});


