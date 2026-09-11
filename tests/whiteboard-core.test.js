import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WHITEBOARD_LIMITS as LIMITS,
  normalizePostDraft,
  prepareWhiteboardImage,
  safeStoredWhiteboardPost,
} from '../whiteboard-core.js';

function raster(type = 'jpeg', bytes = 32) {
  const buffer = Buffer.alloc(bytes);
  if (type === 'jpeg') buffer.set([0xff, 0xd8, 0xff]);
  if (type === 'png') buffer.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (type === 'webp') { buffer.write('RIFF'); buffer.write('WEBP', 8); }
  return `data:image/${type};base64,${buffer.toString('base64')}`;
}
const picture = () => ({ dataUrl: raster(), width: 1200, height: 800 });

async function withGlobals(values, run) {
  const old = Object.fromEntries(Object.keys(values).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  try { return await run(); } finally {
    for (const key of Object.keys(values)) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else delete globalThis[key];
    }
  }
}

function imageEnvironment({ width = 4000, height = 3000, encoded = () => raster(), contextAvailable = true } = {}) {
  const calls = { close: 0, decode: 0, draws: [], fills: [], encode: [] };
  const context = {
    fillStyle: '',
    fillRect(...args) { calls.fills.push({ color: this.fillStyle, args }); },
    drawImage(...args) { calls.draws.push(args); },
  };
  const canvas = {
    width: 0, height: 0,
    getContext: () => contextAvailable ? context : null,
    toDataURL(type, quality) {
      const call = { type, quality, width: this.width, height: this.height };
      calls.encode.push(call);
      return encoded(call);
    },
  };
  const values = {
    createImageBitmap: async () => {
      calls.decode++;
      return { width, height, close: () => { calls.close++; } };
    },
    document: { createElement: type => { assert.equal(type, 'canvas'); return canvas; } },
  };
  return { calls, canvas, values };
}

test('new notes use plain text, trimmed names, and anonymous/default-color fallbacks', () => {
  const draft = { name: '  민준\n 김  ', text: '  안녕!\r\n오늘도\u0000 즐거운 합주  ', color: 'mint' };
  assert.deepEqual(normalizePostDraft(draft), { name: '민준 김', text: '안녕!\n오늘도 즐거운 합주', color: 'mint', image: null });
  assert.equal(draft.name, '  민준\n 김  ');
  assert.deepEqual(normalizePostDraft({ text: '반가워요' }), { name: '익명', text: '반가워요', color: 'butter', image: null });
  assert.equal(normalizePostDraft({ name: '  ', text: '인사' }).name, '익명');
});

test('note limits accept their boundary and reject oversized or invalid fields', () => {
  const max = normalizePostDraft({ name: '가'.repeat(LIMITS.name), text: '나'.repeat(LIMITS.text), color: 'lilac' });
  assert.equal(max.text.length, 500);
  assert.throws(() => normalizePostDraft({ text: '나'.repeat(501) }), /500자/);
  assert.throws(() => normalizePostDraft({ name: '가'.repeat(25), text: 'hi' }), /24자/);
  for (const draft of [null, [], {}, { text: ' \n ' }, { text: 123 }, { name: {}, text: 'hi' }, { text: 'hi', color: 'red' }]) {
    assert.throws(() => normalizePostDraft(draft));
  }
});

test('image-only notes accept bounded raster formats and clone image metadata', () => {
  for (const type of ['jpeg', 'png', 'webp']) {
    const image = { dataUrl: raster(type, LIMITS.imageBytes), width: LIMITS.maxEdge, height: 1 };
    const result = normalizePostDraft({ image, color: 'pink' });
    assert.deepEqual(result.image, image);
    assert.notEqual(result.image, image);
    assert.equal(result.text, '');
  }
});

test('images reject remote URLs, SVG, spoofed types, invalid base64, and oversized payloads', () => {
  for (const dataUrl of [
    'https://example.com/photo.jpg', 'javascript:alert(1)',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    raster('png').replace('image/png', 'image/jpeg'),
    'data:image/jpeg;base64,!!!!', 'data:image/jpeg;base64,/9j',
    raster('jpeg', LIMITS.imageBytes + 1),
  ]) {
    assert.throws(() => normalizePostDraft({ image: { dataUrl, width: 10, height: 10 } }), /사진/);
  }
  for (const size of [0, -1, 1441, 1.5, '200', NaN]) {
    assert.throws(() => normalizePostDraft({ image: { ...picture(), width: size } }), /사진/);
  }
});

test('remote metadata is whitelisted, supports image-only posts, and defaults missing names', () => {
  assert.deepEqual(safeStoredWhiteboardPost('-new_key', {
    text: '반가워요!', createdAt: 123, html: '<img onerror=alert(1)>', url: 'https://example.com', ownerToken: 'private',
  }), { id: '-new_key', name: '익명', text: '반가워요!', color: 'butter', createdAt: 123, hasImage: false });
  assert.deepEqual(safeStoredWhiteboardPost('photo', { hasImage: true }), {
    id: 'photo', name: '익명', text: '', color: 'butter', createdAt: 0, hasImage: true,
  });
  assert.equal(safeStoredWhiteboardPost('photo', { image: picture() }).hasImage, true);
});

test('remote malformed records cannot inject unexpected fields, oversized strings, or image sources', () => {
  for (const id of ['', '../path', 'a.b', 'a/b', 'a#b', 'a[b]', 'x'.repeat(129), null]) {
    assert.equal(safeStoredWhiteboardPost(id, { text: 'hi' }), null);
  }
  for (const raw of [
    null, [], 'text', {}, { text: 1 }, { name: {}, text: 'hi' },
    { text: 'x'.repeat(501) }, { text: '\0'.repeat(501) }, { text: 'hi', name: 'x'.repeat(25) },
    { text: 'hi', color: 'red' }, { hasImage: 'true' }, { text: 'hi', createdAt: Infinity },
    { text: 'hi', createdAt: -1 }, { text: 'hi', createdAt: 'now' },
    { image: 'https://example.com' }, { image: { dataUrl: 'https://example.com', width: 100, height: 100 } },
  ]) assert.equal(safeStoredWhiteboardPost('post', raw), null);
});

test('image preparation rejects unsupported or oversize files before decoding', async () => {
  const env = imageEnvironment();
  await withGlobals(env.values, async () => {
    for (const file of [null, {}, { type: 5 }, { type: 'image/svg+xml', size: 1 }, { type: 'image/heic', size: 1 }]) {
      await assert.rejects(prepareWhiteboardImage(file), /JPG.*PNG.*WebP.*GIF/);
    }
    await assert.rejects(prepareWhiteboardImage({ type: 'image/jpeg', size: LIMITS.inputBytes + 1 }), /10MB/);
    await assert.rejects(prepareWhiteboardImage({ type: 'image/jpeg', size: 0 }), /빈 사진/);
    assert.equal(env.calls.decode, 0);
  });
});

test('image preparation downscales, preserves aspect ratio, flattens transparency, and releases resources', async () => {
  const env = imageEnvironment();
  await withGlobals(env.values, async () => {
    const result = await prepareWhiteboardImage({ type: 'image/png', size: 1000 });
    assert.equal(result.width, 1440);
    assert.equal(result.height, 1080);
    assert.equal(env.calls.encode[0].type, 'image/jpeg');
    assert.equal(env.calls.fills[0].color, '#ffffff');
    assert.deepEqual(env.calls.fills[0].args, [0, 0, 1440, 1080]);
    assert.equal(env.calls.close, 1);
    assert.equal(env.canvas.width, 0);
    assert.equal(env.canvas.height, 0);
    assert.deepEqual(normalizePostDraft({ image: result }).image, result);
  });
});

test('small images are not enlarged, and GIFs become a static JPEG frame', async () => {
  const env = imageEnvironment({ width: 400, height: 200 });
  await withGlobals(env.values, async () => {
    const result = await prepareWhiteboardImage({ type: 'image/gif', size: 1000 });
    assert.equal(result.width, 400);
    assert.equal(result.height, 200);
    assert.match(result.dataUrl, /^data:image\/jpeg;base64,/);
  });
});

test('large encoded images retry quality before reducing dimensions', async () => {
  const env = imageEnvironment({ encoded: ({ quality }) => raster('jpeg', quality > 0.62 ? LIMITS.imageBytes + 1 : 1000) });
  await withGlobals(env.values, async () => {
    const result = await prepareWhiteboardImage({ type: 'image/jpeg', size: 1000 });
    assert.equal(result.width, 1440);
    assert.deepEqual(env.calls.encode.map(call => call.quality), [0.86, 0.74, 0.62]);
  });
});

test('dimension retries preserve original proportions until the image fits', async () => {
  const env = imageEnvironment({ width: 3000, height: 1000, encoded: ({ width }) => raster('jpeg', width > 1200 ? LIMITS.imageBytes + 1 : 1000) });
  await withGlobals(env.values, async () => {
    const result = await prepareWhiteboardImage({ type: 'image/webp', size: 1000 });
    assert.equal(result.width, 1152);
    assert.equal(result.height, 384);
    assert.equal(env.calls.encode.length, 6);
    assert.equal(env.calls.close, 1);
  });
});

test('decoding can fall back to a local object URL and always revokes it', async () => {
  for (const fail of [false, true]) {
    const env = imageEnvironment();
    const revoked = [];
    class LocalImage {
      naturalWidth = 640; naturalHeight = 480;
      set src(value) {
        if (value) queueMicrotask(() => fail ? this.onerror(new Error('bad file')) : this.onload());
      }
    }
    await withGlobals({
      ...env.values, createImageBitmap: async () => { throw new Error('unsupported decoder'); }, Image: LocalImage,
      URL: { createObjectURL: () => 'blob:local-test', revokeObjectURL: value => revoked.push(value) },
    }, async () => {
      const result = prepareWhiteboardImage({ type: 'image/png', size: 1000 });
      if (fail) await assert.rejects(result, /사진 읽기 실패/);
      else assert.equal((await result).width, 640);
      assert.deepEqual(revoked, ['blob:local-test']);
    });
  }
});

test('canvas errors preserve a readable retry message and release decoded images', async () => {
  const env = imageEnvironment({ contextAvailable: false });
  await withGlobals(env.values, async () => {
    await assert.rejects(prepareWhiteboardImage({ type: 'image/jpeg', size: 1000 }), /다시 시도/);
    assert.equal(env.calls.close, 1);
    assert.equal(env.canvas.width, 0);
  });
});
