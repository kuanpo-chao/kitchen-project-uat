import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApiClient } from './public/api-client.js';

test('a dropped progress request and gateway HTML recover without resubmitting the job', async () => {
  let reads = 0;
  let posts = 0;
  const client = createApiClient({ pause: async () => {}, fetcher: async (url, options) => {
    if (options.method === 'POST') { posts++; return Response.json({ id: 'job-1' }); }
    reads++;
    if (reads === 1) throw new TypeError('Network failed');
    if (reads === 2) return new Response('<html>Bad Gateway</html>', { status: 502 });
    return Response.json({ status: 'completed', image: 'result' });
  } });
  await client('render', {});
  assert.equal((await client('jobs/job-1')).status, 'completed');
  assert.equal(posts, 1);
  assert.equal(reads, 3);
});

test('definite job errors are returned immediately; uncertain POSTs are never repeated', async () => {
  let calls = 0;
  const failed = createApiClient({ pause: async () => {}, fetcher: async () => { calls++; return Response.json({ error: '圖片未通過檢查' }, { status: 502 }); } });
  await assert.rejects(failed('jobs/failed'), /圖片未通過檢查/);
  assert.equal(calls, 1);
  const offline = createApiClient({ pause: async () => {}, fetcher: async () => { calls++; throw new TypeError('Offline'); } });
  await assert.rejects(offline('render', {}), error => error.retryable === true);
  assert.equal(calls, 2);
  await assert.rejects(offline('jobs/running'), error => error.retryable === true);
  assert.equal(calls, 8);
});
