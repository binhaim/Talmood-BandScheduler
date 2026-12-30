import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as WhiteboardCore from '../whiteboard-core.js';
import * as WhiteboardUI from '../whiteboard-ui.js';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  .match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/, '');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const image = () => ({
  dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=',
  width: 1, height: 1,
});
const post = (extra = {}) => ({ name: '민준', text: '반가워요!', color: 'butter', createdAt: 123, hasImage: false, ...extra });
/* 게시판 창에 나오는 것 */
const shown = app => { app.state.homeTab = 'play'; app.openBoardBox(); return app.viewBoardBox(); };
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function appFixture({ posts = {}, images = {} } = {}) {
  let server = { whiteboard: { posts: clone(posts), images: clone(images) } };
  const options = { confirm: true };
  const calls = { updates: [], reads: [], push: [], subscriptions: [], messages: [], renders: [], confirmations: [], storage: new Map() };
  const getAt = path => path.split('/').reduce((value, key) => value?.[key], server) ?? null;
  const snapshot = value => ({ val: () => clone(value) });
  const firebase = {
    ref: (_, path) => path,
    push: path => { const key = `post_${calls.push.length + 1}`; calls.push.push({ path, key }); return { key }; },
    get: async path => {
      calls.reads.push(path);
      if (options.readGate) await options.readGate.promise;
      if (options.readError) throw new Error('read denied');
      return snapshot(getAt(path));
    },
    update: async (path, values) => {
      calls.updates.push({ path, values: clone(values) });
      if (options.writeGate) await options.writeGate.promise;
      if (options.writeError) throw new Error('write denied');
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
      const sub = { query: clone(query), onData, onError, unsubscribed: false };
      calls.subscriptions.push(sub);
      return () => { sub.unsubscribed = true; };
    },
  };
  const context = vm.createContext({
    document: { getElementById: () => null, querySelector: () => null },
    console: { error() {} }, setTimeout, clearTimeout,
    confirm: message => { calls.confirmations.push(message); return options.confirm; },
    localStorage: { getItem: key => calls.storage.get(key) ?? null, setItem: (key, value) => calls.storage.set(key, String(value)) },
    mockFirebase: firebase, mockCore: WhiteboardCore, mockUI: WhiteboardUI,
    mockRender: value => calls.renders.push(value), mockToast: value => calls.messages.push(value),
  });
  vm.runInContext(`${source}\nFB=mockFirebase;WhiteboardCore=mockCore;WhiteboardUI=mockUI;
    render=mockRender;toast=mockToast;syncWhiteboardDraft=()=>{};
    globalThis.app={state,saveWhiteboardPost,deleteWhiteboardPost,subscribeWhiteboard,whiteboardPosts,
      loadWhiteboardImage,handleWhiteboardAction,readHash,homeHash,goHomeTab,wallPosts,wallPhoto,openWallPost,openBoardBox,closeBoardBox,
      viewBoardBox,modalToken,layerDepth,escape,guest:on=>{GUEST=on;},stage:play=>{Play=play;}};`, context);
  const app = context.app;
  app.state.screen = 'landing';
  app.state.whiteboard.data = clone(posts);
  app.state.whiteboard.loading = false;
  return {
    ...app, options, calls, server: () => clone(server.whiteboard),
    draft: (value = {}) => app.state.whiteboard.composer = { name: '민준', text: '좋은 합주였어요!', color: 'mint', image: null, ...value },
    emit: (value = server.whiteboard.posts) => calls.subscriptions.at(-1).onData(snapshot(value)),
    failSubscription: (error = new Error('permission denied')) => calls.subscriptions.at(-1).onError(error),
    changeServer: change => change(server.whiteboard),
  };
}

test('whiteboard text and image save together in one atomic update and appear only after acknowledgement', async () => {
  const app = appFixture();
  app.subscribeWhiteboard();
  const draft = app.draft({ name: ' 민준 ', image: image() });
  app.options.writeGate = deferred();
  const saving = app.saveWhiteboardPost();
  assert.equal(draft.saving, true);
  assert.equal(app.calls.updates.length, 1);
  const { path, values } = app.calls.updates[0];
  assert.equal(path, 'whiteboard');
  assert.deepEqual(Object.keys(values).sort(), ['images/post_1', 'posts/post_1']);
  assert.equal(values['posts/post_1'].name, '민준');
  assert.equal(values['posts/post_1'].hasImage, true);
  assert.deepEqual(values['images/post_1'], image());
  assert.equal(app.calls.messages.length, 0);
  // Firebase may emit its local cache before the server accepts the write.
  app.emit({ post_1: values['posts/post_1'] });
  assert.equal(app.whiteboardPosts().length, 0);
  app.options.writeGate.resolve(); await saving;
  assert.equal(app.whiteboardPosts().length, 1);
  assert.equal(app.state.whiteboard.composer, null);
  assert.equal(app.state.whiteboard.imageCache.post_1, image().dataUrl);
  assert.equal(app.state.whiteboard.pending.post_1, undefined);
  assert.equal(app.calls.messages.at(-1), '등록 완료');
  assert.deepEqual(app.server().images.post_1, image());
});

test('failed whiteboard saves keep the same draft and image, then retry the same post ID', async () => {
  const app = appFixture();
  const draft = app.draft({ image: image() });
  app.options.writeError = true;
  await app.saveWhiteboardPost();
  assert.equal(app.state.whiteboard.composer, draft);
  assert.deepEqual(draft.image, image());
  assert.equal(draft.text, '좋은 합주였어요!');
  assert.equal(draft.saving, false);
  assert.match(draft.error, /작성 내용은 유지/);
  assert.equal(app.whiteboardPosts().length, 0);
  assert.equal(app.calls.messages.length, 0);
  assert.deepEqual(app.server(), { posts: {}, images: {} });
  const id = draft.id;
  app.options.writeError = false;
  await app.saveWhiteboardPost();
  assert.equal(app.calls.push.length, 1);
  assert.equal(app.calls.updates.length, 2);
  assert.ok(app.calls.updates.every(write => write.values[`posts/${id}`]));
  assert.deepEqual(Object.keys(app.server().posts), [id]);
});

test('duplicate save calls are ignored during a write and during photo preparation', async () => {
  const app = appFixture(); const draft = app.draft();
  draft.processing = true;
  await app.saveWhiteboardPost();
  assert.equal(app.calls.updates.length, 0);
  draft.processing = false;
  app.options.writeGate = deferred();
  const saving = app.saveWhiteboardPost();
  await app.saveWhiteboardPost();
  assert.equal(app.calls.updates.length, 1);
  assert.equal(app.calls.push.length, 1);
  app.options.writeGate.resolve(); await saving;
  assert.equal(app.calls.updates[0].values['images/post_1'], null);
});

test('empty and invalid whiteboard drafts show validation without allocating or writing a post', async () => {
  for (const invalid of [{ text: ' ' }, { text: 'x'.repeat(501) }, { image: { dataUrl: 'https://example.com', width: 10, height: 10 } }]) {
    const app = appFixture(); const draft = app.draft(invalid);
    await app.saveWhiteboardPost();
    assert.ok(draft.error);
    assert.equal(app.state.whiteboard.composer, draft);
    assert.equal(app.calls.push.length, 0);
    assert.equal(app.calls.updates.length, 0);
  }
});

test('delete failure retains the card and photo; successful retry removes both database paths and closes preview', async () => {
  const original = post({ hasImage: true });
  const app = appFixture({ posts: { photo: original }, images: { photo: image() } });
  app.state.whiteboard.imageCache.photo = image().dataUrl;
  app.state.whiteboard.photo = app.whiteboardPosts()[0];
  app.options.writeError = true;
  await app.deleteWhiteboardPost('photo');
  assert.deepEqual(clone(app.state.whiteboard.data.photo), original);
  assert.equal(app.state.whiteboard.imageCache.photo, image().dataUrl);
  assert.equal(app.state.whiteboard.photo.id, 'photo');
  assert.equal(app.state.whiteboard.deleting, null);
  assert.match(app.calls.messages.at(-1), /삭제 실패/);
  app.options.writeError = false;
  await app.deleteWhiteboardPost('photo');
  assert.deepEqual(app.calls.updates[1], { path: 'whiteboard', values: { 'posts/photo': null, 'images/photo': null, 'comments/photo': null } });
  assert.deepEqual(app.server(), { posts: {}, images: {}, comments: {} });
  assert.equal(app.whiteboardPosts().length, 0);
  assert.equal(app.state.whiteboard.imageCache.photo, undefined);
  assert.equal(app.state.whiteboard.photo, null);
});

test('deleting a card waits for acknowledgement through local subscription changes and ignores repeated deletes', async () => {
  const app = appFixture({ posts: { note: post() } });
  app.subscribeWhiteboard(); app.options.writeGate = deferred();
  const deleting = app.deleteWhiteboardPost('note');
  app.emit({});
  assert.equal(app.whiteboardPosts().length, 1);
  assert.equal(app.state.whiteboard.deleting, 'note');
  await app.deleteWhiteboardPost('note');
  assert.equal(app.calls.updates.length, 1);
  assert.equal(app.calls.confirmations.length, 1);
  app.options.writeGate.resolve(); await deleting;
  assert.equal(app.whiteboardPosts().length, 0);
  const cancel = appFixture({ posts: { note: post() } });
  cancel.options.confirm = false;
  await cancel.deleteWhiteboardPost('note');
  assert.equal(cancel.calls.updates.length, 0);
  assert.equal(cancel.whiteboardPosts().length, 1);
});

test('photo bytes load lazily, deduplicate requests, and reuse the validated cache', async () => {
  const app = appFixture({ posts: { photo: post({ hasImage: true }), text: post() }, images: { photo: image() } });
  assert.equal(app.calls.reads.length, 0);
  assert.equal(await app.loadWhiteboardImage('missing'), '');
  assert.equal(await app.loadWhiteboardImage('text'), '');
  assert.equal(app.calls.reads.length, 0);
  app.options.readGate = deferred();
  const first = app.loadWhiteboardImage('photo');
  const second = app.loadWhiteboardImage('photo');
  assert.deepEqual(app.calls.reads, ['whiteboard/images/photo']);
  app.options.readGate.resolve();
  assert.equal(await first, image().dataUrl);
  assert.equal(await second, image().dataUrl);
  assert.equal(await app.loadWhiteboardImage('photo'), image().dataUrl);
  assert.equal(app.calls.reads.length, 1);
});

test('unsafe or missing remote images are refused and can explicitly retry after being repaired', async () => {
  for (const invalid of [null, 'https://example.com/photo.png', { ...image(), dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }, { ...image(), width: 9000 }]) {
    const app = appFixture({ posts: { photo: post({ hasImage: true }) }, images: { photo: invalid } });
    assert.equal(await app.loadWhiteboardImage('photo'), '');
    assert.equal(app.state.whiteboard.imageCache.photo, false);
    assert.equal(await app.loadWhiteboardImage('photo'), '');
    assert.equal(app.calls.reads.length, 1);
    app.changeServer(server => { server.images.photo = image(); });
    assert.equal(await app.loadWhiteboardImage('photo', true), image().dataUrl);
    assert.equal(app.calls.reads.length, 2);
  }
});

test('photos deleted while loading are not restored into the image cache', async () => {
  const app = appFixture({ posts: { photo: post({ hasImage: true }) }, images: { photo: image() } });
  app.options.readGate = deferred();
  const loading = app.loadWhiteboardImage('photo');
  delete app.state.whiteboard.data.photo;
  app.options.readGate.resolve();
  assert.equal(await loading, '');
  assert.equal(app.state.whiteboard.imageCache.photo, undefined);
});

test('subscriptions request bounded metadata, replace listeners, validate posts, and preserve cards on read failure', () => {
  const app = appFixture();
  app.subscribeWhiteboard();
  assert.equal(app.state.whiteboard.loading, true);
  assert.deepEqual(app.calls.subscriptions[0].query, { path: 'whiteboard/posts', kind: 'limitToLast', limit: 24 });
  const incoming = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`note_${i}`, post({ createdAt: i })]));
  app.emit(incoming);
  assert.equal(app.state.whiteboard.hasMore, true);
  assert.equal(app.state.whiteboard.loading, false);
  assert.equal(app.whiteboardPosts()[0].createdAt, 23);
  app.failSubscription();
  assert.equal(app.whiteboardPosts().length, 24);
  assert.equal(app.state.whiteboard.error, '게시판을 볼 권한이 없습니다.');
  assert.match(shown(app), /반가워요!/);
  app.state.whiteboard.limit = 48;
  app.subscribeWhiteboard();
  assert.equal(app.calls.subscriptions[0].unsubscribed, true);
  assert.equal(app.calls.subscriptions[1].query.limit, 48);
  assert.equal(app.state.whiteboard.error, '');
  app.emit({ note: post(), invalid: { text: '<script>', image: 'https://example.com' } });
  assert.equal(app.whiteboardPosts().length, 1);
  assert.equal(app.state.whiteboard.hasMore, false);
  assert.equal(app.calls.reads.length, 0);
  assert.match(shown(app), /반가워요!/);
});

test('permission failures explain access without reporting a network failure or an empty board', () => {
  for (const error of [
    Object.assign(new Error('Access rejected'), { code: 'PERMISSION_DENIED' }),
    Object.assign(new Error('Access rejected'), { code: 'database/permission-denied' }),
    new Error('permission_denied at /whiteboard/posts: Client does not have permission'),
    new Error('Permission denied'),
  ]) {
    const app = appFixture();
    app.subscribeWhiteboard();
    app.failSubscription(error);
    assert.equal(app.state.whiteboard.loading, false);
    assert.equal(app.state.whiteboard.error, '게시판을 볼 권한이 없습니다.');
    const markup = shown(app);
    assert.match(markup, /role="alert"/);
    assert.match(markup, /data-act="wbretry"/);
    assert.doesNotMatch(markup, /연결을 확인|게시물이 없습니다|사진이 없습니다/);
  }
});

test('only known connection errors ask to check the connection', () => {
  for (const code of ['DISCONNECTED', 'NETWORK_ERROR', 'database/network-request-failed']) {
    const app = appFixture();
    app.subscribeWhiteboard();
    app.failSubscription(Object.assign(new Error('Failed'), { code }));
    assert.equal(app.state.whiteboard.error, '연결을 확인해 주세요.');
  }
  const app = appFixture();
  app.subscribeWhiteboard();
  app.failSubscription(new Error('Unexpected failure'));
  assert.equal(app.state.whiteboard.error, '게시판을 불러오지 못했습니다. 다시 시도해 주세요.');
  assert.doesNotMatch(shown(app), /게시물이 없습니다/);
  app.subscribeWhiteboard();
  app.emit({});
  assert.equal(app.state.whiteboard.error, '');
  assert.match(shown(app), /게시물이 없습니다/);
});

const act = (app, name, data = {}) => app.handleWhiteboardAction(name, { dataset: data });

test('the wall gets the newest twelve posts with nothing but what is drawn, and hears about every change', async () => {
  const app = appFixture(); let told = 0; app.stage({ notes: () => { told++; } });
  app.subscribeWhiteboard();
  app.emit(Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`note_${i}`, post({ createdAt: i, hasImage: i === 14, ownerToken: 'x' })])));
  assert.equal(told, 1);
  assert.deepEqual(clone(app.wallPosts().map(p => p.id)), Array.from({ length: 12 }, (_, i) => `note_${14 - i}`));
  assert.deepEqual(clone(app.wallPosts()[0]), { id: 'note_14', name: '민준', text: '반가워요!', color: 'butter', hasImage: true, createdAt: 14 });
  app.draft({ text: '새 글' });
  await app.saveWhiteboardPost();
  assert.equal(told, 2); assert.equal(app.wallPosts()[0].text, '새 글');
  await app.deleteWhiteboardPost(app.wallPosts()[0].id);
  assert.equal(told, 3); assert.equal(app.wallPosts()[0].id, 'note_14');
  app.stage({ notes() { throw new Error('벽이 잘못됨'); } });
  app.emit({ only: post() });
  assert.equal(app.wallPosts().length, 1, '벽을 그리다 잘못되어도 글은 받는다');
  app.stage(null); app.emit({});
});

test('the wall photo is read once and shared with the list', async () => {
  const app = appFixture({ posts: { photo: post({ hasImage: true }), note: post() }, images: { photo: image() } });
  assert.deepEqual(await Promise.all([app.wallPhoto('photo'), app.wallPhoto('photo')]), [image().dataUrl, image().dataUrl]);
  assert.equal(await app.wallPhoto('note'), ''); assert.equal(await app.wallPhoto('photo'), image().dataUrl);
  assert.equal(app.calls.reads.length, 1);
});

test('a guest never gets posts, photos or a window, even when data is already there', async () => {
  const app = appFixture({ posts: { photo: post({ hasImage: true }) }, images: { photo: image() } });
  app.state.homeTab = 'play'; app.guest(true); app.stage({ notes() { assert.fail('게스트의 무대에 알렸다'); } });
  assert.deepEqual(clone(app.wallPosts()), []); assert.equal(await app.wallPhoto('photo'), '');
  app.openBoardBox(true); app.openWallPost('photo');
  for (const name of ['wbopen', 'wbretry', 'wbphoto', 'wbcomments']) assert.equal(act(app, name, { id: 'photo' }), true);
  assert.equal(app.modalToken(), null); assert.equal(app.state.whiteboard.composer, null);
  assert.deepEqual([app.calls.reads.length, app.calls.subscriptions.length], [0, 0]);
});

test('the window opens only over the playground and closes one layer at a time', () => {
  const app = appFixture({ posts: { photo: post({ hasImage: true }), note: post() }, images: { photo: image() } }), board = app.state.whiteboard;
  app.state.homeTab = 'cal'; app.openBoardBox(); assert.equal(board.open, null, '놀이터가 아닌 데서는 열리지 않는다');
  app.state.homeTab = 'play'; app.openBoardBox(); assert.equal(app.modalToken(), board.open); assert.ok(board.open);
  assert.match(app.viewBoardBox(), /반가워요!/); assert.equal(app.viewBoardBox().match(/id="wb-title"/g).length, 1);
  act(app, 'wbcomments', { id: 'photo' }); assert.equal(app.modalToken(), board.thread); assert.equal(app.layerDepth(), 2);
  act(app, 'wbphoto', { id: 'photo' }); assert.equal(app.modalToken(), board.photo); assert.equal(app.layerDepth(), 3);
  app.escape(); assert.equal(app.modalToken(), board.thread, '댓글에서 연 사진을 닫으면 댓글이다');
  app.escape(); assert.equal(app.modalToken(), board.open); assert.ok(board.open);
  app.escape(); assert.equal(app.modalToken(), null); assert.equal(app.layerDepth(), 0);
  app.openWallPost('photo'); assert.equal(board.photo.id, 'photo'); act(app, 'wbcomments', { id: 'photo' }); assert.equal(board.photo, null); assert.equal(board.thread.id, 'photo');
  app.escape(); app.openWallPost('note'); assert.equal(board.thread.id, 'note'); app.escape(); assert.equal(app.modalToken(), null);
});

test('an unfinished post waits in the window, a cancelled or empty one does not', () => {
  const app = appFixture(), board = app.state.whiteboard; app.state.homeTab = 'play';
  app.openBoardBox(true); assert.equal(board.composer.text, ''); app.closeBoardBox(); assert.equal(board.composer, null, '빈 칸은 접는다');
  app.openBoardBox(true); board.composer.text = '줄 남습니다'; const draft = board.composer;
  app.closeBoardBox(); assert.equal(board.composer, draft, '창을 닫아도 남는다');
  board.composer = null; app.openBoardBox(); assert.equal(board.composer, draft, '다른 탭에 다녀와도 나온다');
  act(app, 'wbclose'); app.closeBoardBox(); app.openBoardBox(); assert.equal(board.composer, null);
  act(app, 'wbopen'); assert.equal(board.composer, draft, '글 남기기를 누르면 되살아난다');
});

test('a save that fails after the window was closed is told, and the text comes back with the window', async () => {
  const app = appFixture(), board = app.state.whiteboard; app.state.homeTab = 'play';
  app.openBoardBox(true); const draft = board.composer; draft.text = '줄 남습니다'; app.options.writeGate = deferred(); app.options.writeError = true;
  const saving = app.saveWhiteboardPost(); act(app, 'wbboxclose'); assert.equal(board.open, null);
  app.options.writeGate.resolve(); await saving;
  assert.match(app.calls.messages.at(-1), /저장하지 못했습니다/);
  app.openBoardBox(); assert.equal(board.composer, draft); assert.match(draft.error, /작성 내용은 유지/);
});
