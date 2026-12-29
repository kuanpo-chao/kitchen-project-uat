import { apiOrigin } from './api-config.js?v=c4e6a0b12296';
import { createApiClient } from './api-client.js?v=7c5c0afcd03f';
import { approvedTerms, contentHeight, tagExport, wrapText } from './image-export.js?v=114ce1650d84';
const $ = id => document.getElementById(id);
const selected = new Map();
const variants = new Map();
const previewColors = new Map();
const stages = [...document.querySelectorAll('.stage')];
const sceneLabels = { empty: '空廚房', existing: '有現有廚具', clutter: '有可移動雜物', retake: '需要重拍或補拍' };
let catalog = [];
let colors = [];
let filter = '全部';
let image = '';
let report;
let initialColor = 'green';
let activeColor = '';
let targetColor = '';
let baseColor = '';
let measuredWidth = null;
let busy = false;
let initialized = false;
let maxModules = 5;

let reconnecting = false;
const api = createApiClient({ origin: apiOrigin, onReconnect: active => { reconnecting = active; } });

async function recoverConnection(error) {
  message();
  $('error').hidden = false;
  const retry = button('重新連線', 'secondary', () => { message(); resolve(); });
  let resolve;
  const waiting = new Promise(done => { resolve = done; });
  $('error').replaceChildren(node('p', '', error.message), retry);
  await waiting;
}

async function readJob(path) {
  for (;;) {
    try { return await api(path); }
    catch (error) {
      if (!error.retryable) throw error;
      await recoverConnection(error);
    }
  }
}

async function aiJob(path, data, runningMessage) {
  const requestId = crypto.randomUUID();
  let submitted;
  try { submitted = await api(path, { ...data, requestId }); }
  catch (error) {
    if (!error.retryable) throw error;
    await recoverConnection(error);
    const status = await readJob('session');
    if (status.activeJob?.requestId !== requestId) throw new Error('服務已恢復，但未找到這次送出的任務。請重新送出。');
    submitted = status.activeJob;
  }
  const { id } = submitted;
  let timing;
  const receivedAt = Date.now();
  const visual = node('img', 'processing-mark');
  visual.src = './brand/favicon.svg';
  visual.alt = '';
  visual.setAttribute('aria-hidden', 'true');
  const content = node('div', 'processing-content');
  const title = node('strong', 'processing-title', runningMessage);
  title.setAttribute('role', 'status');
  const clock = node('p', 'processing-time', '正在取得預估時間…');
  clock.setAttribute('aria-live', 'off');
  const note = node('p', 'processing-note', '請保留此頁面，完成後會自動顯示結果。');
  const track = node('div', 'processing-track');
  track.setAttribute('aria-hidden', 'true');
  track.append(node('span'));
  content.append(title, clock, track, note);
  $('busy').replaceChildren(visual, content);
  $('busy').classList.add('processing');
  $('busy').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  const duration = seconds => seconds < 60 ? `${seconds} 秒`
    : `${Math.floor(seconds / 60)} 分${seconds % 60 ? ` ${seconds % 60} 秒` : '鐘'}`;
  const tick = () => {
    if (reconnecting) { clock.textContent = '連線短暫中斷，正在重新取得進度。後端仍會繼續處理，請保留頁面。'; return; }
    const elapsed = Math.max(0, Math.floor((Date.now() - (timing?.startedAt || receivedAt)) / 1000));
    if (!timing?.startedAt) {
      clock.textContent = `已等待 ${duration(elapsed)}${timing?.queueAhead ? ` · 前方 ${timing.queueAhead} 筆任務` : ''}，開始處理後顯示預估時間。`;
      return;
    }
    const [lower, upper] = timing.estimateSeconds;
    const remaining = elapsed < upper ? `預估還需 ${duration(Math.max(1, lower - elapsed))}–${duration(Math.max(1, upper - elapsed))}`
      : '處理時間超過初估，仍在進行中';
    clock.textContent = `已處理 ${duration(elapsed)} · ${remaining}`;
    if (timing.phase === 'repairing') clock.textContent = `已處理 ${duration(elapsed)} · 正在局部修正商品細節，完成後會重新檢查。`;
    if (timing.phase === 'verifying') {
      const phaseElapsed = Math.max(0, Math.floor((Date.now() - timing.phaseStartedAt) / 1000));
      clock.textContent = `已處理 ${duration(elapsed)} · ${phaseElapsed < 90 ? '正在檢查商品細節、透視與光影，檢查初估約 20–90 秒。' : '外觀檢查時間較長，仍在進行中。'}`;
    }
  };
  const timer = setInterval(tick, 1000);
  const labels = { queued: '已送出，正在排隊', preparing: '正在核對實品參考照片', analyzing: '正在辨識廚房與配置區', generating: runningMessage, repairing: '正在修正局部商品細節，保留已正確的配置', verifying: '正在檢查生成圖片的外觀一致性' };
  try {
    for (;;) {
      const result = await readJob(`jobs/${id}`);
      if (result.status === 'failed') {
        if (result.repairable) $(path === 'recolor' ? 'recolor' : 'generate').textContent = path === 'recolor' ? '再次修正改色圖' : '再次修正模擬圖';
        throw new Error(result.error || '本次模擬未能完成，請重試。');
      }
      if (result.status === 'completed') {
        $('completion-note').textContent = path === 'analyze' ? '照片分析完成。' : result.qualityRepairCount ? '圖片已完成局部修正，外觀一致性檢查已通過。' : '圖片已完成，外觀一致性檢查已通過。';
        $('completion-note').hidden = false;
        return result;
      }
      timing = result.timing;
      const label = labels[timing?.phase] || runningMessage;
      if (title.textContent !== label) title.textContent = label;
      $('busy').dataset.phase = timing?.phase || 'queued';
      tick();
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  } finally {
    clearInterval(timer);
    $('busy').classList.remove('processing');
    delete $('busy').dataset.phase;
  }
}

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value) element.textContent = value;
  return element;
}

function button(text, className, action) {
  const control = node('button', className, text);
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function go(step, focus = true) {
  for (const stage of stages) stage.hidden = stage.id !== `stage-${step}`;
  for (const entry of $('steps').children) {
    if (entry.dataset.step === String(step)) entry.setAttribute('aria-current', 'step');
    else entry.removeAttribute('aria-current');
  }
  if (focus) {
    $(`stage-${step}`).querySelector('h2:not([hidden])')?.focus({ preventScroll: true });
    $('steps').scrollIntoView({ block: 'start' });
  }
}

function message(text = '') {
  $('error').hidden = !text;
  $('error').textContent = text;
  if (text) $('error').scrollIntoView({ block: 'nearest' });
}

async function run(text, action) {
  if (busy) return;
  busy = true;
  message();
  $('completion-note').hidden = true;
  $('busy').textContent = text;
  $('busy').hidden = false;
  stages.forEach(stage => { stage.inert = true; });
  try { await action(); }
  catch (error) { message(error.message || '目前無法完成，請重試。'); }
  finally {
    busy = false;
    $('busy').hidden = true;
    stages.forEach(stage => { stage.inert = false; });
  }
}

const moduleCost = sku => catalog.find(product => product.sku === sku)?.moduleCount || 1;
const totalCount = () => [...selected].reduce((sum, [sku, quantity]) => sum + quantity * moduleCost(sku), 0);
const chosen = () => catalog.filter(product => selected.has(product.sku));
const totalWidth = () => chosen().reduce((sum, product) => sum + product.width * selected.get(product.sku), 0);
const colorName = id => colors.find(color => color.id === id)?.name || '';

function updateReady() {
  $('analyze').disabled = !image || !selected.size || !$('consent').checked;
  const missing = [];
  if (!selected.size) missing.push('點選商品卡上的「加入模擬」，至少選擇一項商品或組合');
  if (!image) missing.push('上傳廚房照片');
  if (!$('consent').checked) missing.push('勾選照片使用同意說明');
  $('analysis-requirements').hidden = missing.length === 0;
  $('analysis-requirements').textContent = missing.length ? `分析前請先${missing.join('，並')}。` : '';
  $('pick-products').hidden = selected.size > 0;
}

$('pick-products').onclick = () => {
  $('products').scrollIntoView({ block: 'start', behavior: 'smooth' });
  $('products').querySelector('.product:not(:disabled)')?.focus({ preventScroll: true });
};

function changeQuantity(sku, by) {
  if (by > 0 && totalCount() + moduleCost(sku) > maxModules) return;
  const quantity = (selected.get(sku) || 0) + by;
  if (quantity > 0) selected.set(sku, quantity);
  else selected.delete(sku);
  message();
  showCatalog();
  showSelection();
}

function showCatalog() {
  const types = ['全部', ...new Set(catalog.map(product => product.type))];
  $('filters').replaceChildren(...types.map(type => {
    const tab = button(type, 'pill', () => { filter = type; showCatalog(); $('filters').querySelector('[aria-pressed=true]')?.focus(); });
    tab.setAttribute('aria-pressed', String(filter === type));
    return tab;
  }));
  $('products').replaceChildren(...catalog.filter(product => filter === '全部' || product.type === filter).map(product => {
    const picked = selected.has(product.sku);
    const wrapper = node('article', 'product-card');
    wrapper.dataset.sku = product.sku;
    wrapper.dataset.selected = String(picked);
    const card = button('', 'product', () => {
      changeQuantity(product.sku, picked ? -selected.get(product.sku) : 1);
      const updated = [...$('products').children].find(element => element.dataset.sku === product.sku);
      updated?.querySelector('.product')?.focus();
    });
    card.dataset.sku = product.sku;
    card.setAttribute('aria-pressed', String(picked));
    const available = Object.values(product.images).some(Boolean);
    card.disabled = !available || !product.ready || (!picked && totalCount() + product.moduleCount > maxModules);
    card.setAttribute('aria-label', `${picked ? '移除' : '加入模擬'} ${product.name}`);
    const previewColor = previewColors.get(product.sku) || product.coverColor;
    const photo = product.image ? node('img', 'product-photo') : node('span', 'product-photo missing-photo', '照片待補');
    if (product.image) {
      photo.src = product.previews[previewColor];
      photo.alt = `${product.sku} ${colorName(previewColor)}實品照`;
      photo.loading = 'lazy';
    }
    const content = node('span');
    content.append(node('strong', '', product.name), node('small', '', product.layout === 'corner' ? `L 型配置 · 主邊 ${product.width} × 回邊 ${product.depth} cm` : `${product.width} × ${product.height} × ${product.depth} cm`));
    if (product.summary) content.append(node('small', 'bundle-summary', product.summary));
    if (!available) content.append(node('small', 'asset-warning', '實品照片待補，暫時無法模擬'));
    else if (!product.ready) content.append(node('small', 'asset-warning', '尺寸資料待確認'));
    content.append(node('span', `selection-action${picked ? ' selected' : ''}`, picked ? '✓ 已加入模擬・點選移除' : '+ 加入模擬'));
    card.append(photo, content);
    const label = node('p', 'product-preview-label', `預覽：${colorName(previewColor)}`);
    const previews = node('div', 'product-previews');
    previews.setAttribute('role', 'group');
    previews.setAttribute('aria-label', `${product.name}門板色預覽`);
    for (const color of colors) {
      const option = button('', 'preview-option', () => {
        previewColors.set(product.sku, color.id);
        photo.src = product.previews[color.id];
        photo.alt = `${product.sku} ${color.name}實品照`;
        label.textContent = `預覽：${color.name}`;
        for (const control of previews.children) control.setAttribute('aria-pressed', String(control.dataset.color === color.id));
      });
      option.dataset.color = color.id;
      option.setAttribute('aria-label', `預覽 ${product.name} ${color.name}`);
      option.setAttribute('aria-pressed', String(color.id === previewColor));
      option.disabled = !product.previews[color.id];
      const thumb = node('img');
      thumb.src = product.previews[color.id]; thumb.alt = ''; thumb.loading = 'lazy';
      option.append(thumb, node('span', '', color.name));
      previews.append(option);
    }
    wrapper.append(card, label, previews);
    return wrapper;
  }));
}

function showSelection() {
  $('selected-count').textContent = `${totalCount()} 件`;
  $('empty-selection').hidden = !!selected.size;
  $('selected').replaceChildren(...chosen().map(product => {
    const row = node('li');
    const quantity = selected.get(product.sku);
    const controls = node('div', 'qty');
    for (const delta of [-1, 1]) {
      const control = button(delta < 0 ? '−' : '+', '', () => {
        changeQuantity(product.sku, delta);
        const newRow = [...$('selected').children].find(element => element.dataset.sku === product.sku);
        (newRow?.querySelector(`button[data-delta="${delta}"]:not(:disabled)`) || newRow?.querySelector('button') || $('photo')).focus();
      });
      control.dataset.delta = delta;
      control.disabled = delta > 0 && totalCount() + product.moduleCount > maxModules;
      control.setAttribute('aria-label', `${delta > 0 ? '增加' : '減少'} ${product.name}`);
      controls.append(control);
      if (delta < 0) controls.append(node('span', '', String(quantity)));
    }
    row.dataset.sku = product.sku;
    row.append(node('span', '', product.name), controls);
    return row;
  }));
  updateReady();
}

function colorButtons(container, current, select) {
  $(container).replaceChildren(...colors.map(color => {
    const option = button('', 'swatch', () => { select(color.id); $(container).querySelector('[aria-pressed=true]')?.focus(); });
    option.setAttribute('aria-pressed', String(color.id === current));
    const missing = chosen().some(product => !product.images[color.id]);
    option.disabled = missing;
    if (missing) option.title = '所選商品的這款門板色照片尚未確認';
    const dot = node('span', 'dot');
    dot.dataset.color = color.id;
    dot.setAttribute('aria-hidden', 'true');
    option.append(dot, document.createTextNode(color.name));
    return option;
  }));
}

function showInitialColors() {
  $('generate').textContent = '生成廚房模擬圖 →';
  colorButtons('initial-colors', initialColor, color => { initialColor = color; showInitialColors(); });
  showReferences('reference-preview', initialColor);
  checkWidth();
}

function showReferences(container, color) {
  $(container).replaceChildren(...chosen().map(product => {
    const figure = node('figure');
    const reference = node('img');
    const source = product.images[color];
    if (source) reference.src = source;
    reference.alt = `${product.sku} ${colorName(color)}實品參考照`;
    figure.append(reference, node('figcaption', '', `${product.sku} · ${colorName(color)}`));
    return figure;
  }));
}

async function normalize(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('請選擇 JPG、PNG 或 WebP 照片。');
  if (file.size > 8 * 1024 * 1024) throw new Error('照片超過 8 MB，請縮小或另選一張。');
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error('無法讀取這張照片，請重新選檔。'); }
  try {
    const height = contentHeight(new Uint8Array(await file.arrayBuffer()), bitmap.width, bitmap.height);
    if (Math.min(bitmap.width, height) < 320) throw new Error('照片解析度太低。請重拍，並包含完整配置區。');
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, height));
    const canvas = node('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, bitmap.width, height, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .9);
  } finally { bitmap.close(); }
}

$('photo').addEventListener('change', () => {
  const file = $('photo').files[0];
  $('photo').value = '';
  if (!file) return;
  void run('正在準備上傳預覽…', async () => {
    image = await normalize(file);
    $('consent').checked = false;
    $('upload-preview').src = image;
    $('upload-preview').hidden = false;
    $('upload-label').textContent = '更換照片';
    updateReady();
  });
});
$('consent').addEventListener('change', updateReady);
$('sign-in').onclick = () => run('正在開啟模擬會員工作階段…', async () => {
  if (!initialized) {
    try { await initialize(false); }
    catch { throw new Error('模擬服務尚未連線，請稍後再按「重新連線並繼續」。'); }
  }
  await api('sign-in', {});
  $('member-status').textContent = '模擬會員已登入';
  go(2, false);
});

$('analyze').onclick = () => run('AI 正在檢查照片與廚房狀況…', async () => {
  ({ report } = await aiJob('analyze', { image, consent: $('consent').checked }, '正在分析廚房照片…'));
  if (report.scene === 'retake') {
    $('completion-note').hidden = true;
    throw new Error(`請重拍或補拍。${report.note}`);
  }
  $('configure-photo').src = image;
  $('scene').textContent = sceneLabels[report.scene];
  $('scene-note').textContent = report.note;
  $('remove-row').hidden = !report.existing;
  $('clutter-row').hidden = !report.clutter;
  $('remove-existing').checked = false;
  $('clear-clutter').checked = false;
  $('total-width').textContent = totalWidth();
  showInitialColors();
  checkWidth();
  $('configure').hidden = false;
  $('results').hidden = true;
  go(3, false);
});

function checkWidth() {
  const field = $('width');
  const corner = chosen().some(product => product.sku === 'KP-CT-071' || product.layout === 'corner');
  if (corner) field.value = '';
  field.disabled = corner;
  const provided = field.value !== '';
  const short = provided && field.valueAsNumber < totalWidth();
  const invalid = !field.validity.valid || short;
  $('generate').disabled = invalid || chosen().some(product => !product.images[initialColor]);
  $('width-hint').textContent = corner ? '已選轉角配置，先依照片進行 L 型概念模擬，略過單面牆寬。' : short ? '牆寬小於目前模組的標稱總寬。請調整商品或略過量測，先看概念。'
    : invalid ? '請輸入 20 至 1,500 公分。' : provided ? '模擬將以這個寬度作為配置參考。' : '';
}
$('width').addEventListener('input', checkWidth);
$('back-upload').onclick = () => { message(); go(2); };

function showResult() {
  $('rendered').src = variants.get(activeColor);
  showReferences('result-references', activeColor);
  $('result-caption').textContent = `AI 模擬 · ${chosen().map(product => product.name).join('、')} · ${colorName(activeColor)}`;
  $('result-note').textContent = measuredWidth === null ? '概念預覽｜尺寸待確認' : `概念預覽｜已提供 ${measuredWidth} 公分牆寬作為參考`;
  $('download-note').hidden = true;
  $('variants').replaceChildren(...[...variants.keys()].map(color => {
    const option = button(colorName(color), 'pill', () => { activeColor = color; showResult(); $('variants').querySelector('[aria-pressed=true]')?.focus(); });
    option.setAttribute('aria-pressed', String(color === activeColor));
    return option;
  }));
  colorButtons('recolor-options', targetColor, color => { targetColor = color; showResult(); });
  $('recolor').disabled = !targetColor || targetColor === activeColor;
  $('recolor').textContent = variants.has(targetColor) ? '查看已生成版本' : '生成門板改色版本';
}

$('generate').onclick = () => run('AI 正在生成廚房模擬圖，請稍候…', async () => {
  const width = $('width').value === '' ? null : $('width').valueAsNumber;
  const result = await aiJob('render', { image, width, color: initialColor,
    items: chosen().map(product => ({ sku: product.sku, quantity: selected.get(product.sku) })),
    removeExisting: $('remove-existing').checked, clearClutter: $('clear-clutter').checked }, '正在生成廚房模擬圖…');
  measuredWidth = width;
  baseColor = initialColor;
  activeColor = baseColor;
  targetColor = '';
  variants.clear();
  variants.set(baseColor, result.image);
  $('original').src = image;
  $('configure').hidden = true;
  $('results').hidden = false;
  showResult();
  $('steps').scrollIntoView({ block: 'start' });
});

$('recolor').onclick = () => run('AI 正在局部修改門板顏色…', async () => {
  if (!variants.has(targetColor)) {
    const result = await aiJob('recolor', { image: variants.get(baseColor), color: targetColor }, '正在修改門板顏色…');
    variants.set(targetColor, result.image);
  }
  activeColor = targetColor;
  showResult();
});
$('edit-plan').onclick = () => { message(); $('results').hidden = true; $('configure').hidden = false; go(3); };

$('download').onclick = () => run('正在加入品牌浮水印與 T&C 字樣…', async () => {
  const preview = new Image();
  preview.src = variants.get(activeColor);
  await preview.decode();
  const pictureBytes = Uint8Array.from(atob(variants.get(activeColor).split(',')[1]), character => character.charCodeAt(0));
  const pictureHeight = contentHeight(pictureBytes, preview.naturalWidth, preview.naturalHeight);
  const logo = new Image();
  logo.src = './brand/logo-horizontal.svg';
  await logo.decode();
  const canvas = node('canvas');
  canvas.width = preview.naturalWidth;
  const unit = Math.min(preview.naturalWidth, pictureHeight) / 1000;
  const logoWidth = Math.min(preview.naturalWidth - 32, Math.max(190, 220 * unit));
  const logoHeight = logoWidth * logo.naturalHeight / logo.naturalWidth;
  const padding = Math.max(16, 20 * unit);
  const textSize = Math.max(12, 16 * unit);
  const ctx = canvas.getContext('2d');
  const terms = `T&C｜${approvedTerms}`;
  await document.fonts.load(`${textSize}px "Source Han Sans TW"`, terms);
  ctx.font = `${textSize}px "Source Han Sans TW", sans-serif`;
  const lines = wrapText(terms, canvas.width - padding * 2, text => ctx.measureText(text).width);
  const lineHeight = Math.ceil(textSize * 1.65);
  const footer = Math.ceil(logoHeight + padding * 3 + lineHeight * lines.length);
  canvas.height = pictureHeight + footer;
  ctx.drawImage(preview, 0, 0, preview.naturalWidth, pictureHeight, 0, 0, preview.naturalWidth, pictureHeight);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, pictureHeight, canvas.width, footer);
  ctx.drawImage(logo, padding, pictureHeight + padding, logoWidth, logoHeight);
  ctx.font = `${textSize}px "Source Han Sans TW", sans-serif`;
  ctx.fillStyle = '#1e242b';
  ctx.textBaseline = 'top';
  lines.forEach((line, index) => ctx.fillText(line, padding, pictureHeight + logoHeight + padding * 2 + index * lineHeight));
  const output = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!output) throw new Error('匯出圖片失敗，請重試。');
  const blob = await tagExport(output, preview.naturalWidth, pictureHeight);
  const link = node('a');
  link.href = URL.createObjectURL(blob);
  link.download = `Kitchen-Project-${activeColor}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  $('download-note').hidden = false;
});

$('shop').onclick = () => {
  message();
  $('shop-intro').textContent = '立即前往廚房計畫 Kitchen Project 選購';
  $('shop-list').replaceChildren(...chosen().map(product => {
    const row = node('li');
    const details = node('div');
    details.append(node('strong', '', product.name), node('div', 'muted small', `${product.sku} · ${selected.get(product.sku)} 件 · ${colorName(activeColor)}`));
    const link = node(product.url ? 'a' : 'span', product.url ? '' : 'muted small', product.url ? '前往查看商品 →' : '商品頁待串接');
    if (product.url) {
      link.href = product.url;
      link.target = '_blank';
      link.rel = 'noopener';
    }
    row.append(details, link);
    return row;
  }));
  go(4);
};
$('back-result').onclick = () => { message(); go(3, false); $('results-title').focus(); };

async function initialize(navigate = true) {
  const policy = { attempts: 2, timeoutMs: 8000 };
  const [config, session] = await Promise.all([api('catalog', undefined, policy), api('session', undefined, policy)]);
  ({ products: catalog, colors } = config);
  maxModules = config.maxModules;
  if (apiOrigin) catalog = catalog.map(product => ({ ...product,
    image: product.image ? apiOrigin + product.image : null,
    images: Object.fromEntries(Object.entries(product.images).map(([color, image]) => [color, image ? apiOrigin + image : null])),
    previews: Object.fromEntries(Object.entries(product.previews).map(([color, image]) => [color, image ? apiOrigin + image : null])),
  }));
  $('service-note').hidden = session.aiReady;
  showCatalog();
  showSelection();
  if (navigate) go(session.member ? 2 : 1, false);
  if (session.member) $('member-status').textContent = '模擬會員已登入';
  initialized = true;
  $('sign-in').textContent = '以測試會員繼續 →';
}

$('sign-in').textContent = '正在連線，請稍候…';
try {
  await initialize();
} catch {
  message('模擬服務尚未連線。請稍後按「重新連線並繼續」，無須重新整理頁面。');
  $('sign-in').textContent = '重新連線並繼續 →';
} finally {
  $('sign-in').disabled = false;
}
