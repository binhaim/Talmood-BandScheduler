import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WHITEBOARD_LIMITS as LIMITS,
  normalizeCommentDraft,
  safeStoredWhiteboardComment,
} from '../whiteboard-core.js';

test('comment drafts normalize names and line endings without mutating the draft', () => {
  const draft = { name: '  민준\n 김  ', text: '  좋아요!\r\n또\r봐요\u0000  ' };
  assert.deepEqual(normalizeCommentDraft(draft), { name: '민준 김', text: '좋아요!\n또\n봐요' });
  assert.equal(draft.name, '  민준\n 김  ');
  assert.equal(draft.text, '  좋아요!\r\n또\r봐요\u0000  ');
  for (const name of [undefined, null, '', ' \n\t ']) {
    assert.deepEqual(normalizeCommentDraft({ name, text: '안녕' }), { name: '익명', text: '안녕' });
  }
});

test('comments accept exact name and text limits and reject oversize or blank content', () => {
  const max = normalizeCommentDraft({ name: '가'.repeat(24), text: '나'.repeat(500) });
  assert.equal(LIMITS.comment, 500);
  assert.equal(max.name.length, LIMITS.name);
  assert.equal(max.text.length, LIMITS.comment);
  assert.throws(() => normalizeCommentDraft({ name: '가'.repeat(25), text: 'hi' }), /24자/);
  assert.throws(() => normalizeCommentDraft({ text: '나'.repeat(501) }), /500자/);
  for (const draft of [null, [], 'hi', {}, { text: null }, { text: ' \r\n\t\0 ' }, { text: 1 }, { text: {} }, { name: false, text: 'hi' }, { name: {}, text: 'hi' }]) {
    assert.throws(() => normalizeCommentDraft(draft));
  }
});

test('comment drafts return only plain text fields and never accept image-only content', () => {
  const text = '<img src=x onerror=alert(1)> & "hello"';
  const result = normalizeCommentDraft({ name: '<b>익명</b>', text, image: 'javascript:alert(1)', color: 'red', html: '<script>bad()</script>', createdAt: 123 });
  assert.deepEqual(result, { name: '<b>익명</b>', text });
  assert.throws(() => normalizeCommentDraft({ image: { dataUrl: 'data:image/png;base64,AA==' } }), /댓글을 입력/);
});

test('remote comments whitelist fields and preserve text for escaped rendering', () => {
  const raw = { name: '  하빈  ', text: '<script>alert(1)</script>\r\n반가워요', createdAt: 123, image: 'https://example.com', color: 'mint', html: '<img onerror=alert(1)>', ownerToken: 'private' };
  assert.deepEqual(safeStoredWhiteboardComment('-Abc_123', raw), {
    id: '-Abc_123', name: '하빈', text: '<script>alert(1)</script>\n반가워요', createdAt: 123,
  });
  assert.equal(raw.name, '  하빈  ');
  assert.deepEqual(safeStoredWhiteboardComment('anonymous', { text: '안녕' }), {
    id: 'anonymous', name: '익명', text: '안녕', createdAt: 0,
  });
  assert.ok(safeStoredWhiteboardComment('x'.repeat(128), { name: '가'.repeat(24), text: '나'.repeat(500), createdAt: 0 }));
});

test('remote comments reject malformed keys, fields and timestamps', () => {
  for (const id of ['', '../path', 'a.b', 'a/b', 'a#b', 'a[b]', 'x'.repeat(129), null, 123]) {
    assert.equal(safeStoredWhiteboardComment(id, { text: 'hi' }), null);
  }
  for (const raw of [
    null, [], 'text', {}, { text: '' }, { text: ' \n ' }, { text: 1 }, { text: false }, { name: {}, text: 'hi' },
    { text: 'hi', createdAt: Infinity }, { text: 'hi', createdAt: NaN },
    { text: 'hi', createdAt: -1 }, { text: 'hi', createdAt: '123' }, { text: 'hi', createdAt: true },
    { hasImage: true }, { image: { dataUrl: 'https://example.com' } },
  ]) assert.equal(safeStoredWhiteboardComment('comment', raw), null);
});

test('remote bounds are checked before normalization can hide oversized payloads', () => {
  for (const raw of [
    { text: 'x'.repeat(501) }, { text: '\0'.repeat(500) + 'x' }, { text: ' '.repeat(500) + 'x' },
    { name: 'x'.repeat(25), text: 'hi' }, { name: '\0'.repeat(24) + 'x', text: 'hi' },
    { name: ' '.repeat(24) + 'x', text: 'hi' },
  ]) assert.equal(safeStoredWhiteboardComment('comment', raw), null);
});
