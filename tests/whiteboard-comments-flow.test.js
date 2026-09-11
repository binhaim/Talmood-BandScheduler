import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as WhiteboardCore from '../whiteboard-core.js';
import * as WhiteboardUI from '../whiteboard-ui.js';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  .match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/, '');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const post = (extra = {}) => ({ name: '민준', text: '사진', color: 'butter', createdAt: 123, hasImage: false, ...extra });
const comment = (extra = {}) => ({ name: '지수', text: '확인했어요.', createdAt: 124, ...extra });
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve;
  const promise = new Promise(yes => { resolve = yes; });
  return { promise, resolve };
}

function appFixture({ posts = { a: post(), b: post({ text: '다른 글' }) }, comments = {} } = {}) {
  let server = { whiteboard: { posts: clone(posts), comments: clone(comments) } };
  const options = { confirm: true };
  const calls = { updates: [], reads: [], pushes: [], subscriptions: [], messages: [], renders: [], confirmations: [], storage: new Map() };
  const getAt = path => path.split('/').reduce((value, key) => value?.[key], server) ?? null;
  const snapshot = value => ({ val: () => clone(value), exists: () => value != null });
  const firebase = {
    ref: (_, path) => path,
    push: path => { const key = `comment_${calls.pushes.length + 1}`; calls.pushes.push({ path, key }); return { key }; },
    get: async path => {
      calls.reads.push(path);
      if (options.readGate) await options.readGate.promise;
      if (options.readError) throw new Error('read denied');
      return snapshot(getAt(path));
    },
    update: async (path, values) => {
      calls.updates.push({ path, values: clone(values) });
      if (options.writeGate) await options.writeGate.promise;
      if (options.writeError || (options.requireParent && !server.whiteboard.posts[path.split('/')[2]])) throw new Error('write denied');
      const next = clone(server);
      for (const [relative, value] of Object.entries(values)) {
        const parts = `${path}/${relative}`.split('/');
        let target = next;
        for (const part of parts.slice(0, -1)) target = target[part] ??= {};
        if (value === null) delete target[parts.at(-1)];
        else target[parts.at(-1)] = clone(value);
      }
      server = next;
    },
    limitToLast: limit => ({ kind: 'limitToLast', limit }),
    query: (path, limit) => ({ path, ...limit }),
    onValue: (query, onData, onError) => {
      const sub = { query: clone(query), path: typeof query === 'string' ? query : query.path, onData, onError, unsubscribed: false };
      calls.subscriptions.push(sub);
      return () => { sub.unsubscribed = true; };
    },
  };
  const context = vm.createContext({
    document: { getElementById: () => null }, console: { error() {} }, setTimeout, clearTimeout,
    confirm: message => { calls.confirmations.push(message); return options.confirm; },
    localStorage: { getItem: key => calls.storage.get(key) ?? null, setItem: (key, value) => calls.storage.set(key, String(value)) },
    mockFirebase: firebase, mockCore: WhiteboardCore, mockUI: WhiteboardUI,
    mockRender: value => calls.renders.push(value), mockToast: value => calls.messages.push(value),
  });
  vm.runInContext(`${source}\nFB=mockFirebase;WhiteboardCore=mockCore;WhiteboardUI=mockUI;
    render=mockRender;toast=mockToast;syncWhiteboardCommentDraft=()=>{};
    globalThis.app={state,openWhiteboardComments,closeWhiteboardComments,subscribeWhiteboardComments,
      whiteboardComments,saveWhiteboardComment,deleteWhiteboardComment};`, context);
  const app = context.app;
  app.state.screen = 'landing';
  app.state.whiteboard.data = clone(posts);
  app.state.whiteboard.loading = false;
  const latest = path => calls.subscriptions.findLast(sub => sub.path === path);
  const fixture = {
    ...app, options, calls, server: () => clone(server.whiteboard), latest,
    thread: () => app.state.whiteboard.thread,
    draft: (extra = {}) => Object.assign(app.state.whiteboard.thread.draft, { name: '민준', text: '댓글입니다.', ...extra }),
    emit: (path, value = getAt(path), sub = latest(path)) => sub.onData(snapshot(value)),
    fail: (path, sub = latest(path)) => sub.onError(new Error('permission denied')),
    changeServer: change => change(server.whiteboard),
    async open(id = 'a') {
      await app.openWhiteboardComments(id);
      fixture.emit(`whiteboard/posts/${id}`);
      fixture.emit(`whiteboard/comments/${id}`);
      return fixture.thread();
    },
  };
  return fixture;
}

test('comments check their parent and save one child atomically, hiding local pending snapshots until acknowledgement', async () => {
  const app = appFixture(); const thread = await app.open();
  app.draft({ name: ' 민준 ' }); app.options.writeGate = deferred();
  const saving = app.saveWhiteboardComment();
  assert.equal(thread.saving, true);
  await tick();
  assert.deepEqual(app.calls.reads, ['whiteboard/posts/a']);
  assert.equal(app.calls.updates.length, 1);
  const update = app.calls.updates[0];
  assert.equal(update.path, 'whiteboard/comments/a');
  assert.deepEqual(Object.keys(update.values), ['comment_1']);
  assert.equal(update.values.comment_1.name, '민준');
  assert.equal(update.values.comment_1.text, '댓글입니다.');
  assert.ok(Number.isFinite(update.values.comment_1.createdAt));
  app.emit('whiteboard/comments/a', update.values);
  assert.equal(app.whiteboardComments(thread).length, 0);
  assert.equal(app.calls.messages.length, 0);
  app.options.writeGate.resolve(); await saving;
  assert.equal(app.whiteboardComments(thread).length, 1);
  assert.equal(thread.saving, false);
  assert.equal(thread.pending.comment_1, undefined);
  assert.equal(thread.draft.text, '');
  assert.equal(app.server().comments.a.comment_1.text, '댓글입니다.');
});

test('failed comments retain their draft and retry with the same ID and timestamp', async () => {
  const app = appFixture(); const thread = await app.open(); const draft = app.draft();
  app.options.writeError = true;
  await app.saveWhiteboardComment();
  assert.equal(thread.draft, draft);
  assert.equal(draft.text, '댓글입니다.');
  assert.ok(draft.error);
  assert.equal(thread.saving, false);
  assert.equal(app.whiteboardComments(thread).length, 0);
  assert.deepEqual(app.server().comments, {});
  const id = draft.id, createdAt = draft.createdAt;
  app.options.writeError = false;
  await app.saveWhiteboardComment();
  assert.equal(app.calls.pushes.length, 1);
  assert.equal(app.calls.updates.length, 2);
  assert.ok(app.calls.updates.every(update => update.values[id]?.createdAt === createdAt));
  assert.deepEqual(Object.keys(app.server().comments.a), [id]);
});

test('duplicate save calls are blocked both during parent validation and the comment write', async () => {
  const app = appFixture(); await app.open(); app.draft();
  app.options.readGate = deferred(); app.options.writeGate = deferred();
  const saving = app.saveWhiteboardComment();
  await app.saveWhiteboardComment();
  assert.equal(app.calls.reads.length, 1);
  assert.equal(app.calls.updates.length, 0);
  app.options.readGate.resolve(); await tick();
  await app.saveWhiteboardComment();
  assert.equal(app.calls.updates.length, 1);
  assert.equal(app.calls.pushes.length, 1);
  app.options.writeGate.resolve(); await saving;
});

test('concurrent comments survive another comment save and stay visible while its write is pending', async () => {
  const original = comment({ text: '기존 댓글' });
  const app = appFixture({ comments: { a: { existing: original } } });
  const thread = await app.open(); app.draft(); app.options.writeGate = deferred();
  const saving = app.saveWhiteboardComment(); await tick();
  const remote = comment({ text: '다른 사람 댓글', createdAt: 125 });
  app.changeServer(server => { server.comments.a.remote = remote; });
  app.emit('whiteboard/comments/a', { existing: original, remote, ...app.calls.updates[0].values });
  assert.deepEqual(Array.from(app.whiteboardComments(thread), item => item.id).sort(), ['existing', 'remote']);
  app.options.writeGate.resolve(); await saving;
  assert.deepEqual(Object.keys(app.server().comments.a).sort(), ['comment_1', 'existing', 'remote']);
  assert.deepEqual(app.server().comments.a.existing, original);
  assert.deepEqual(app.server().comments.a.remote, remote);
});

test('invalid comment drafts never read or write the database', async () => {
  for (const invalid of [{ text: ' \n ' }, { text: 'x'.repeat(10_000) }, { name: 'x'.repeat(25) }, { text: 42 }]) {
    const app = appFixture(); const thread = await app.open(); app.draft(invalid);
    await app.saveWhiteboardComment();
    assert.ok(thread.draft.error);
    assert.equal(thread.saving, false);
    assert.equal(app.calls.reads.length, 0);
    assert.equal(app.calls.updates.length, 0);
    assert.equal(app.calls.pushes.length, 0);
  }
});

test('a missing parent prevents comment writes and keeps the user draft', async () => {
  const app = appFixture(); const thread = await app.open(); const draft = app.draft();
  app.changeServer(server => { delete server.posts.a; });
  await app.saveWhiteboardComment();
  assert.equal(thread.missing, true);
  assert.equal(thread.draft, draft);
  assert.equal(draft.text, '댓글입니다.');
  assert.equal(thread.saving, false);
  assert.equal(app.calls.updates.length, 0);
  assert.deepEqual(app.server().comments, {});
});

test('read failures and a rejected write after concurrent parent deletion retain unsent text', async () => {
  const offline = appFixture(); const thread = await offline.open(); offline.draft();
  offline.options.readError = true;
  await offline.saveWhiteboardComment();
  assert.equal(thread.draft.text, '댓글입니다.');
  assert.ok(thread.draft.error);
  assert.equal(thread.saving, false);
  assert.equal(offline.calls.updates.length, 0);
  const deleted = appFixture(); const missingThread = await deleted.open(); deleted.draft();
  deleted.options.writeGate = deferred(); deleted.options.requireParent = true;
  const saving = deleted.saveWhiteboardComment(); await tick();
  deleted.changeServer(server => { delete server.posts.a; });
  deleted.options.writeGate.resolve(); await saving;
  assert.equal(missingThread.draft.text, '댓글입니다.');
  assert.ok(missingThread.draft.error);
  assert.equal(missingThread.saving, false);
  assert.deepEqual(deleted.server().comments, {});
});

test('comment deletion failure preserves the item, and retry removes only the selected child', async () => {
  const original = comment(), remote = comment({ text: '보존할 댓글', createdAt: 126 });
  const app = appFixture({ comments: { a: { original, remote } } });
  const thread = await app.open(); app.options.writeError = true;
  await app.deleteWhiteboardComment('original');
  assert.deepEqual(clone(thread.data.original), original);
  assert.equal(thread.deleting, null);
  assert.ok(app.calls.messages.at(-1));
  app.options.writeError = false;
  await app.deleteWhiteboardComment('original');
  assert.deepEqual(app.calls.updates.at(-1), { path: 'whiteboard/comments/a', values: { original: null } });
  assert.deepEqual(app.server().comments.a, { remote });
  assert.deepEqual(Array.from(app.whiteboardComments(thread), item => item.id), ['remote']);
});

test('comment delete waits for acknowledgement despite local snapshots and ignores duplicate calls', async () => {
  const app = appFixture({ comments: { a: { original: comment() } } });
  const thread = await app.open(); app.options.writeGate = deferred();
  const deleting = app.deleteWhiteboardComment('original');
  app.emit('whiteboard/comments/a', {});
  assert.equal(app.whiteboardComments(thread).length, 1);
  assert.equal(thread.deleting, 'original');
  await app.deleteWhiteboardComment('original');
  assert.equal(app.calls.updates.length, 1);
  assert.equal(app.calls.confirmations.length, 1);
  app.options.writeGate.resolve(); await deleting;
  assert.equal(app.whiteboardComments(thread).length, 0);
});

test('a failed comment delete does not resurrect the row after another client deletes it', async () => {
  const original = comment(), other = comment({ text: '다른 댓글', createdAt: 126 });
  const app = appFixture({ comments: { a: { original, other } } });
  const thread = await app.open();
  app.options.writeGate = deferred(); app.options.writeError = true;
  const deleting = app.deleteWhiteboardComment('original');
  app.changeServer(server => { delete server.comments.a.original; });
  app.emit('whiteboard/comments/a');
  assert.ok(thread.data.original, 'The pending deletion keeps its card until acknowledged.');
  app.options.writeGate.resolve(); await deleting;
  assert.equal(thread.data.original, undefined);
  assert.deepEqual(app.calls.reads, ['whiteboard/comments/a/original']);
  assert.equal(thread.deleting, null);
  assert.deepEqual(Array.from(app.whiteboardComments(thread), item => item.id), ['other']);
  assert.deepEqual(app.server().comments.a, { other });
});

test('a failed delete keeps the original comment when the recovery read also fails', async () => {
  const original = comment();
  const app = appFixture({ comments: { a: { original } } });
  const thread = await app.open();
  app.options.writeError = true; app.options.readError = true;
  await app.deleteWhiteboardComment('original');
  assert.deepEqual(app.calls.reads, ['whiteboard/comments/a/original']);
  assert.deepEqual(clone(thread.data.original), original);
  assert.equal(thread.deleting, null);
  assert.deepEqual(app.server().comments.a, { original });
});

test('comment subscriptions are bounded, retain cached items on error, and discard malformed records', async () => {
  const app = appFixture(); const thread = await app.open();
  assert.deepEqual(app.latest('whiteboard/comments/a').query, { path: 'whiteboard/comments/a', kind: 'limitToLast', limit: 30 });
  const data = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`item_${i}`, comment({ createdAt: 100 + i })]));
  app.emit('whiteboard/comments/a', data);
  assert.equal(thread.hasMore, true);
  assert.equal(thread.loading, false);
  app.fail('whiteboard/comments/a');
  assert.ok(thread.error);
  assert.equal(app.whiteboardComments(thread).length, 30);
  const old = app.latest('whiteboard/comments/a');
  thread.limit = 60; app.subscribeWhiteboardComments(thread);
  assert.equal(old.unsubscribed, true);
  assert.equal(app.latest('whiteboard/comments/a').query.limit, 60);
  app.emit('whiteboard/comments/a', { valid: comment(), invalid: { text: 42 } });
  assert.equal(thread.error, '');
  assert.equal(thread.hasMore, false);
  assert.deepEqual(Array.from(app.whiteboardComments(thread), item => item.id), ['valid']);
});

test('switching and closing comments preserve drafts and caches while ignoring late listener callbacks', async () => {
  const app = appFixture({ comments: { a: { first: comment() } } });
  const first = await app.open('a'); app.draft({ text: '저장 전 A' });
  const oldComments = app.latest('whiteboard/comments/a'), oldParent = app.latest('whiteboard/posts/a');
  const second = await app.open('b'); app.draft({ text: '저장 전 B' });
  assert.equal(oldComments.unsubscribed, true);
  assert.equal(oldParent.unsubscribed, true);
  app.emit('whiteboard/comments/a', { late: comment() }, oldComments);
  app.emit('whiteboard/posts/a', null, oldParent);
  app.fail('whiteboard/comments/a', oldComments);
  assert.deepEqual(Object.keys(first.data), ['first']);
  assert.equal(first.missing, false);
  assert.equal(first.error, '');
  assert.equal(app.thread(), second);
  assert.equal(second.draft.text, '저장 전 B');
  const secondComments = app.latest('whiteboard/comments/b'), secondParent = app.latest('whiteboard/posts/b');
  app.closeWhiteboardComments();
  assert.equal(app.thread(), null);
  assert.equal(secondComments.unsubscribed, true);
  assert.equal(secondParent.unsubscribed, true);
  await app.openWhiteboardComments('a');
  assert.equal(app.thread(), first);
  assert.equal(app.thread().draft.text, '저장 전 A');
  assert.deepEqual(Object.keys(app.thread().data), ['first']);
  // Reusing the cached thread must not make the previous subscription valid again.
  app.emit('whiteboard/comments/a', { obsolete: comment() }, oldComments);
  app.emit('whiteboard/posts/a', null, oldParent);
  assert.deepEqual(Object.keys(app.thread().data), ['first']);
  assert.equal(app.thread().missing, false);
});

test('realtime parent deletion or invalid metadata disables new comments without discarding the draft', async () => {
  for (const removed of [null, { text: 42 }]) {
    const app = appFixture(); const thread = await app.open(); app.draft();
    app.emit('whiteboard/posts/a', removed);
    assert.equal(thread.missing, true);
    assert.equal(thread.draft.text, '댓글입니다.');
    await app.saveWhiteboardComment();
    assert.equal(app.calls.updates.length, 0);
    assert.equal(thread.draft.text, '댓글입니다.');
  }
});
