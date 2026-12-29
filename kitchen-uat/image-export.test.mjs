import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentHeight, tagExport } from './public/image-export.js';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=', 'base64');

test('export metadata remains a single marker after repeated exports', async () => {
  const once = await tagExport(new Blob([png]), 800, 600);
  const twice = await tagExport(once, 800, 600);
  const bytes = new Uint8Array(await twice.arrayBuffer());
  assert.equal(Buffer.from(bytes).toString().split('KitchenProject').length - 1, 1);
  assert.equal(contentHeight(bytes, 800, 750), 600);
  assert.equal(contentHeight(bytes, 801, 750), 750);
});

test('unmarked photos and invalid crop bounds retain the complete source image', async () => {
  assert.equal(contentHeight(png, 800, 750), 750);
  const invalid = await tagExport(new Blob([png]), 800, 900);
  assert.equal(contentHeight(new Uint8Array(await invalid.arrayBuffer()), 800, 750), 750);
  assert.equal(contentHeight(new Uint8Array([1, 2, 3]), 800, 750), 750);
});
