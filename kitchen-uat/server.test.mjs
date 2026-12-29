import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { test } from 'node:test';
import { createUatServer } from './server.mjs';
import { productViews, readProductImage, dimensionView } from './product-images.mjs';
import officialStore from './assets/store-catalog.json' with { type: 'json' };

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=';
const image = `data:image/png;base64,${png}`;
const renderedImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4XKAIAAPeAYVBDsdhAAAAAElFTkSuQmCC';
const repairedImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('public demo accepts only its configured HTTPS origin and issues secure cookies', async t => {
  const { url } = await session(t, { publicOrigin: 'https://demo.example.com', worker: { ready: async () => true } });
  const send = (host, origin) => new Promise((resolve, reject) => {
    const req = httpRequest(`${url}/api/sign-in`, { method: 'POST', headers: { Host: host, Origin: origin } }, res => {
      res.resume(); res.on('end', () => resolve({ status: res.statusCode, cookie: res.headers['set-cookie']?.[0] }));
    });
    req.on('error', reject); req.end();
  });
  const allowed = await send('demo.example.com', 'https://demo.example.com');
  assert.equal(allowed.status, 200);
  assert.match(allowed.cookie, /; Secure/);
  assert.equal((await send('demo.example.com', 'http://demo.example.com')).status, 403);
  assert.equal((await send('demo.example.com', 'https://untrusted.example')).status, 403);
  assert.equal((await send('untrusted.example', 'https://untrusted.example')).status, 403);
  assert.throws(() => createUatServer({ publicOrigin: 'http://demo.example.com' }));
});

test('GitHub Pages can authenticate without third-party cookies; other origins cannot', async t => {
  const frontendOrigin = 'https://kuanpo-chao.github.io';
  const { url } = await session(t, { frontendOrigin, worker: { ready: async () => true } });
  const preflight = await fetch(`${url}/api/sign-in`, { method: 'OPTIONS', headers: { Origin: frontendOrigin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), frontendOrigin);
  const login = await fetch(`${url}/api/sign-in`, { method: 'POST', headers: { Origin: frontendOrigin } });
  const { sessionToken } = await login.json();
  assert.match(sessionToken, /^[a-f0-9-]+$/);
  const status = await fetch(`${url}/api/session`, { headers: { Origin: frontendOrigin, Authorization: `Bearer ${sessionToken}` } });
  assert.equal((await status.json()).member, true);
  const rejected = await fetch(`${url}/api/sign-in`, { method: 'POST', headers: { Origin: 'https://evil.example' } });
  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.get('access-control-allow-origin'), null);
  for (const path of ['/flow-v2.html', '/flow-v2.svg', '/flow-v2.png', '/flow-v2.pdf']) assert.equal((await fetch(url + path)).status, 404);
});

async function session(t, options) {
  const server = createUatServer(options).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  async function call(path, data, origin = url) {
    const response = await fetch(url + path, data === undefined ? {} : {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(data),
    });
    cookie = response.headers.get('set-cookie')?.split(';')[0] || cookie;
    const result = { status: response.status, body: await response.json() };
    if (result.status !== 202) return result;
    for (;;) {
      const poll = await fetch(`${url}/api/jobs/${result.body.id}`, { headers: { Cookie: cookie } });
      const job = await poll.json();
      if (job.status === 'failed') return { status: job.code, body: job };
      if (!poll.ok || job.status === 'completed') return { status: poll.status, body: job };
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }
  return { call, url };
}

test('live UAT routes validate membership, photo inspection, rendering, recolor and catalog', async t => {
  const calls = [];
  let report = { scene: 'retake', existing: true, clutter: true, note: '請拍清楚牆角。' };
  const worker = {
    ready: async () => true,
    inspect: async (image, prompt, schema, references) => {
      calls.push({ kind: 'inspect', image, prompt, schema, references });
      return schema.properties.productMatch ? { productMatch: true, roomPreserved: true, realistic: true, noGraphicBranding: true, note: '通過。' } : report;
    },
    edit: async (source, prompt, references) => {
      calls.push({ kind: 'edit', image: source, prompt, references });
      return source === image ? renderedImage : image;
    },
  };
  const { call, url } = await session(t, { worker });
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(`${url}/app.js`)).status, 200);
  const { products, colors } = (await call('/api/catalog')).body;
  assert.equal(products.length, 22);
  assert.equal(new Set(products.filter(product => product.url).map(product => product.url)).size, products.filter(product => product.url).length);
  assert.deepEqual(colors.map(color => color.name), ['茄芷紅', '茄芷綠', '枕木咖', '蜜豆奶']);
  assert.equal(products.find(product => product.sku === 'KP-ST-072').height, 65);
  assert.ok(products.find(product => product.sku === 'KP-SK-072S-R').images.beige);
  assert.ok(products.find(product => product.sku === 'KP-PL-100').images.green);
  assert.equal(products.find(product => product.sku === 'KP-SK-072').ready, true);
  assert.equal((await call('/api/analyze', { image, consent: true })).status, 401);
  assert.equal((await call('/api/sign-in', {}, 'https://example.com')).status, 403);
  assert.equal((await call('/api/sign-in', {})).status, 200);
  assert.equal((await call('/api/analyze', { image })).status, 400);
  assert.equal((await call('/api/analyze', { image: 'data:image/png;base64,AAAA', consent: true })).status, 400);
  const initial = { image, color: 'green', width: null, items: [{ sku: 'KP-SK-100-R', quantity: 1 }, { sku: 'KP-PL-072', quantity: 1 }], removeExisting: true, clearClutter: false };
  assert.equal((await call('/api/analyze', { image, consent: true })).body.report.scene, 'retake');
  assert.equal((await call('/api/render', initial)).status, 409);
  report = { ...report, scene: 'existing', note: '看得到原有廚具。' };
  assert.equal((await call('/api/analyze', { image, consent: true })).body.report.scene, 'existing');
  assert.equal(calls.at(-1).schema.properties.scene.type, 'string');
  assert.equal((await call('/api/render', { ...initial, width: 160 })).status, 400);
  assert.equal((await call('/api/render', { ...initial, items: [{ sku: 'KP-SK-100-R', quantity: 6 }] })).status, 400);
  assert.equal((await call('/api/render', { ...initial, color: 'imaginary' })).status, 400);
  assert.equal((await call('/api/render', initial)).body.image, renderedImage);
  const { prompt, references, image: source } = calls.findLast(call => call.kind === 'edit');
  assert.match(prompt, /Remove only the existing cabinets/);
  assert.match(prompt, /Keep personal belongings/);
  assert.match(prompt, /sink basin on the right/);
  assert.equal(source, image);
  assert.equal(references.length, 6);
  assert.ok(references.every(reference => /^data:image\/(png|jpeg);base64,/.test(reference)));
  assert.match(prompt, /Input image 2 is KP-SK-100-R, 茄芷綠, front/);
  assert.match(prompt, /KP-SK-100-R, 茄芷綠, oblique/);
  assert.match(prompt, /BACKEND-ONLY technical dimension/);
  assert.match(calls.at(-1).prompt, /contact shadows/);
  assert.equal(calls.at(-1).references[0], image);
  assert.equal((await call('/api/recolor', { image: renderedImage, color: 'green' })).status, 400);
  assert.equal((await call('/api/recolor', { image: renderedImage, color: 'beige' })).body.image, image);
  const recolor = calls.findLast(call => call.kind === 'edit');
  assert.match(recolor.prompt, /ONLY.*蜜豆奶/);
  assert.equal(recolor.references.length, 6);
  assert.notEqual(recolor.references[0], references[0]);
  report = { scene: 'empty', existing: false, clutter: false, note: '空廚房。' };
  assert.equal((await call('/api/analyze', { image, consent: true })).body.report.scene, 'empty');
  assert.equal((await call('/api/recolor', { image: renderedImage, color: 'beige' })).status, 409);
  assert.equal((await call('/api/render', { ...initial, width: 220 })).status, 200);
  assert.match(calls.findLast(call => call.kind === 'edit').prompt, /Keep existing cabinets/);
  report = { scene: 'clutter', existing: false, clutter: true, note: '可辨識配置區。' };
  assert.equal((await call('/api/analyze', { image, consent: true })).body.report.scene, 'clutter');
  assert.equal((await call('/api/render', { ...initial, clearClutter: true })).status, 200);
  assert.match(calls.findLast(call => call.kind === 'edit').prompt, /Remove movable clutter/);
});

test('Codex worker failure is returned from the job and permits a retry', async t => {
  let loggedIn = false;
  const worker = {
    ready: async () => loggedIn,
    async inspect() {
      if (!loggedIn) throw Object.assign(new Error('請在本機以 ChatGPT 帳號登入 Codex'), { status: 503 });
      return { scene: 'empty', existing: false, clutter: false, note: '空廚房。' };
    },
  };
  const { call } = await session(t, { worker });
  const status = (await call('/api/session')).body;
  assert.equal(status.aiReady, false);
  assert.equal(status.provider, 'codex');
  await call('/api/sign-in', {});
  const result = await call('/api/analyze', { image, consent: true });
  assert.equal(result.status, 503);
  assert.match(result.body.error, /登入 Codex/);
  loggedIn = true;
  assert.equal((await call('/api/analyze', { image, consent: true })).body.report.scene, 'empty');
});

test('AI failure details use a successful status-resource envelope to survive public proxies', async t => {
  const origin = 'https://kuanpo-chao.github.io';
  const { url } = await session(t, { frontendOrigin: origin, worker: { ready: async () => true, inspect: async () => { throw Object.assign(new Error('外觀檢查未通過，已保留照片。'), { status: 502 }); } } });
  const login = await fetch(`${url}/api/sign-in`, { method: 'POST', headers: { Origin: origin } });
  const { sessionToken } = await login.json();
  const headers = { Origin: origin, Authorization: `Bearer ${sessionToken}`, 'Content-Type': 'application/json' };
  const submitted = await fetch(`${url}/api/analyze`, { method: 'POST', headers, body: JSON.stringify({ image, consent: true, requestId: '12345678-1234-1234-1234-123456789012' }) });
  const { id } = await submitted.json();
  const status = await fetch(`${url}/api/jobs/${id}`, { headers });
  assert.equal(status.status, 200);
  assert.equal(status.headers.get('access-control-allow-origin'), origin);
  assert.deepEqual(await status.json(), { status: 'failed', code: 502, error: '外觀檢查未通過，已保留照片。' });
  const recovered = await fetch(`${url}/api/session`, { headers });
  assert.deepEqual((await recovered.json()).activeJob, { id, requestId: '12345678-1234-1234-1234-123456789012' });
});

test('exact model and color images are required and read from the verified local index', async t => {
  let edits = 0;
  const worker = {
    ready: async () => true,
    inspect: async () => ({ scene: 'empty', existing: false, clutter: false, note: '空廚房。' }),
    edit: async () => { edits++; return renderedImage; },
  };
  const { call, url } = await session(t, { worker });
  await call('/api/sign-in', {});
  await call('/api/analyze', { image, consent: true });
  const input = { image, color: 'green', width: null, items: [{ sku: 'KP-WC-040', quantity: 1 }] };
  assert.equal((await call('/api/render', input)).status, 400);
  assert.equal((await call('/api/render', { ...input, items: [{ sku: 'KP-SK-072-S0', quantity: 1 }] })).status, 400);
  assert.equal(edits, 0);
  const front = productViews('KP-SK-100-R', 'beige')[0];
  assert.match(front.sourceFilename, /^KP-SK-100-R-BG-01-/);
  const actual = await readProductImage(front);
  const response = await fetch(`${url}/api/product-image/KP-SK-100-R/beige/front`);
  assert.equal(response.status, 200);
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(actual));
  assert.equal((await fetch(`${url}/api/product-image/KP-SK-100-L/beige/unknown`)).status, 404);
  await assert.rejects(readProductImage({ ...front, filename: '../secret' }), /Unknown reference/);
});

test('unchanged images and failed visual checks are withheld while preserving retry settings', async t => {
  let noChange = true;
  let acceptable = false;
  let qualityChecks = 0;
  let lastPrompt;
  const worker = {
    ready: async () => true,
    inspect: async (source, prompt, schema, refs) => {
      if (!schema.properties.productMatch) return { scene: 'empty', existing: false, clutter: false, note: '空廚房。' };
      qualityChecks++;
      assert.equal(source, acceptable ? repairedImage : renderedImage);
      assert.equal(refs[0], image);
      assert.equal(refs.length, 4);
      return { productMatch: acceptable, roomPreserved: true, realistic: acceptable, noGraphicBranding: true, note: acceptable ? '通過。' : '把手變形。' };
    },
    edit: async (source, prompt) => { lastPrompt = prompt; return noChange ? image : acceptable ? repairedImage : renderedImage; },
  };
  const { call } = await session(t, { worker });
  await call('/api/sign-in', {});
  await call('/api/analyze', { image, consent: true });
  const input = { image, color: 'green', width: null, items: [{ sku: 'KP-PL-040', quantity: 1 }] };
  const unchanged = await call('/api/render', input);
  assert.equal(unchanged.status, 502);
  assert.match(unchanged.body.error, /原始照片/);
  assert.equal(qualityChecks, 0);
  noChange = false;
  const failed = await call('/api/render', input);
  assert.equal(failed.status, 502);
  assert.match(failed.body.error, /把手變形/);
  assert.equal(failed.body.image, undefined);
  acceptable = true;
  const retry = await call('/api/render', input);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.qualityChecked, true);
  assert.equal(retry.body.image, repairedImage);
  assert.match(lastPrompt, /previous attempt.*failed visual review/);
  assert.match(lastPrompt, /把手變形/);
});

test('running jobs expose real phases and estimates and prevent duplicate submissions', async t => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const worker = {
    ready: async () => true,
    inspect: async () => { await gate; return { scene: 'empty', existing: false, clutter: false, note: '空廚房。' }; },
  };
  const server = createUatServer({ worker }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { release(); return new Promise(resolve => server.close(resolve)); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const signIn = await fetch(`${url}/api/sign-in`, { method: 'POST', headers: { Origin: url } });
  const cookie = signIn.headers.get('set-cookie').split(';')[0];
  const options = { method: 'POST', headers: { Origin: url, Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ image, consent: true }) };
  const submitted = await fetch(`${url}/api/analyze`, options);
  const { id } = await submitted.json();
  const poll = await fetch(`${url}/api/jobs/${id}`, { headers: { Cookie: cookie } });
  const job = await poll.json();
  assert.equal(job.status, 'running');
  assert.equal(job.timing.phase, 'analyzing');
  assert.deepEqual(job.timing.estimateSeconds, [20, 90]);
  assert.ok(job.timing.startedAt >= job.timing.queuedAt);
  assert.equal((await fetch(`${url}/api/analyze`, options)).status, 409);
  release();
});

test('all official singles and bundles have four previews, varied covers and private dimensions', async t => {
  const { call, url } = await session(t, { worker: { ready: async () => true } });
  const { products, maxModules } = (await call('/api/catalog')).body;
  assert.equal(maxModules, 5);
  assert.equal(products.length, 22);
  assert.equal(products.filter(product => product.type === '組合').length, 5);
  assert.ok(products.every(product => !['吊櫃', '機罩'].includes(product.type)));
  for (const product of products) {
    assert.equal(product.name, officialStore.products.find(record => record.sku === product.sku).name);
    assert.equal(Object.values(product.previews).filter(Boolean).length, 4);
    assert.equal(Object.values(product.images).filter(Boolean).length, 4);
    assert.equal(product.technicalApproved, undefined);
  }
  assert.equal(new Set(products.filter(product => product.type === '料理台').map(product => product.coverColor)).size, 4);
  const preview = await fetch(`${url}${products[0].previews.red}`);
  assert.equal(preview.headers.get('content-type'), 'image/webp');
  assert.equal(preview.status, 200);
  assert.ok(dimensionView('KP-PL-040'));
  assert.equal(dimensionView('KP-BD-03'), undefined);
  assert.equal(dimensionView('KP-BD-04'), undefined);
  assert.equal((await fetch(`${url}/api/product-image/KP-PL-040/green/dimensions`)).status, 404);
  assert.equal((await fetch(`${url}/assets/product-images/KP-PL-040-dimensions.jpg`)).status, 404);
});

test('five-unit corner bundle uses its exact photos and technical guidance without duplicating modules', async t => {
  const edits = [];
  const worker = {
    ready: async () => true,
    inspect: async (_source, _prompt, schema) => schema.properties.productMatch ? { productMatch: true, roomPreserved: true, realistic: true, noGraphicBranding: true, note: '通過。' } : { scene: 'empty', existing: false, clutter: false, note: '空廚房。' },
    edit: async (source, prompt, references) => { edits.push({ prompt, references }); return source === image ? renderedImage : image; },
  };
  const { call } = await session(t, { worker });
  await call('/api/sign-in', {});
  await call('/api/analyze', { image, consent: true });
  const input = { image, color: 'red', width: null, items: [{ sku: 'KP-BD-05', quantity: 1 }] };
  assert.equal((await call('/api/render', { ...input, items: [...input.items, { sku: 'KP-PL-040', quantity: 1 }] })).status, 400);
  assert.equal((await call('/api/render', { ...input, width: 400 })).status, 400);
  assert.equal((await call('/api/render', input)).status, 200);
  const { prompt, references } = edits[0];
  assert.match(prompt, /5-module L-shaped/);
  assert.match(prompt, /COMPLETE selected bundle/);
  assert.match(prompt, /BACKEND-ONLY technical dimension/);
  assert.match(prompt, /Never draw dimension arrows/);
  assert.ok(references.length <= 9);
  const front = await readProductImage(productViews('KP-BD-05', 'red')[0]);
  assert.equal(references[0], `data:image/png;base64,${front.toString('base64')}`);
  assert.equal((await call('/api/recolor', { image: renderedImage, color: 'beige' })).status, 200);
  assert.match(edits[1].prompt, /ONLY.*蜜豆奶/);
});

test('a failed foot check triggers one local repair of the candidate before publishing', async t => {
  const edits = [];
  let checks = 0;
  const worker = {
    ready: async () => true,
    inspect: async (source, prompt, schema) => {
      if (!schema.properties.productMatch) return { scene: 'empty', existing: false, clutter: false, note: '可模擬。' };
      checks++;
      assert.match(prompt, /A foot hidden by perspective/);
      return { productMatch: checks > 1, roomPreserved: true, realistic: true, noGraphicBranding: true, note: checks > 1 ? '已補齊可見調整腳。' : '右側料理台左前方缺少獨立調整腳。' };
    },
    edit: async (source, prompt, references) => {
      edits.push({ source, prompt, references });
      return edits.length === 1 ? renderedImage : repairedImage;
    },
  };
  const { call } = await session(t, { worker });
  await call('/api/sign-in', {});await call('/api/analyze', { image, consent: true });
  const result = await call('/api/render', { image, width: null, color: 'red', items: [{ sku: 'KP-SK-072S-L', quantity: 1 }, { sku: 'KP-PL-040', quantity: 1 }] });
  assert.equal(result.status, 200);
  assert.equal(result.body.image, repairedImage);
  assert.equal(result.body.qualityRepairCount, 1);
  assert.equal(edits.length, 2);
  assert.equal(edits[1].source, renderedImage);
  assert.equal(edits[1].references[0], image);
  assert.match(edits[1].prompt, /LOCALLY REPAIR/);
  assert.match(edits[1].prompt, /右側料理台左前方缺少獨立調整腳/);
  assert.match(edits[1].prompt, /Keep all already correct modules/);
});

test('failed repairs remain blocked and the next request resumes from the retained candidate', async t => {
  const edits = [];
  let accept = false;
  const laterImage = `data:image/png;base64,${Buffer.concat([Buffer.from(repairedImage.split(',')[1], 'base64'), Buffer.from('next-test-output')]).toString('base64')}`;
  const worker = {
    ready: async () => true,
    inspect: async (_source, _prompt, schema) => schema.properties.productMatch ? { productMatch: accept, roomPreserved: true, realistic: true, noGraphicBranding: true, note: accept ? '完成。' : '仍缺少可見腳座。' } : { scene: 'empty', existing: false, clutter: false, note: '可模擬。' },
    edit: async (source, prompt) => { edits.push({source,prompt}); return edits.length === 1 ? renderedImage : edits.length === 2 ? repairedImage : laterImage; },
  };
  const { call } = await session(t, { worker });
  await call('/api/sign-in', {});await call('/api/analyze', { image, consent: true });
  const input = { image, width: null, color: 'red', items: [{sku:'KP-PL-040',quantity:1}], requestId:'11111111-1111-1111-1111-111111111111' };
  const rejected = await call('/api/render', input);
  assert.equal(rejected.status, 502);assert.equal(rejected.body.repairable, true);
  assert.equal(rejected.body.image, undefined);assert.equal(edits.length, 2);
  accept = true;
  const retry = await call('/api/render', {...input,requestId:'22222222-2222-2222-2222-222222222222'});
  assert.equal(retry.status, 200);assert.equal(edits.length, 3);
  assert.equal(edits[2].source, repairedImage);assert.match(edits[2].prompt,/仍缺少可見腳座/);
});
