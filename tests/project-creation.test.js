import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  .match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/\nstart\(\);\s*$/, '');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const projectIds = ['-Oas1Abc_D2eFgH3iJkL', '-Oas2mNo_P4qRsT5uVwX'];

function fixture() {
  let server = {
    projects: { ABC123: { config: { name: '기존 프로젝트' }, schedule: { keep: true } } },
    projectIndex: { ABC123: { name: '기존 프로젝트' } },
  };
  const initial = clone(server);
  const pushes = [], updates = [], commits = [], messages = [], options = {};
  const location = { pathname: '/Talmood-BandScheduler/', href: '/Talmood-BandScheduler/' };
  const firebase = {
    ref: (_db, path = '') => path,
    push: path => {
      const key = projectIds[pushes.length];
      assert.ok(key, 'unexpected additional project ID allocation');
      pushes.push({ path, key });
      return { key };
    },
    update: async (path, patch) => {
      updates.push({ path, patch: clone(patch) });
      if (options.pending) await options.pending;
      if (options.reject) throw new Error('write rejected');
      const next = clone(server);
      for (const [subpath, value] of Object.entries(patch)) {
        const segments = [path, subpath].filter(Boolean).join('/').split('/');
        let parent = next;
        for (const segment of segments.slice(0, -1)) parent = parent[segment] ??= {};
        parent[segments.at(-1)] = clone(value);
      }
      server = next;
      commits.push({ path, patch: clone(patch) });
    },
  };
  const context = vm.createContext({
    document: { getElementById: () => null },
    localStorage: { getItem: () => null, setItem() {} },
    console: { error() {} }, setTimeout, clearTimeout, location,
    mockFirebase: firebase, mockToast: message => messages.push(message),
  });
  vm.runInContext(`${source}\nFB=mockFirebase;toast=mockToast;
    render=()=>{};globalThis.app={createProject,revived,isCreating:()=>_creating};`, context);
  return { ...context.app, initial, pushes, updates, commits, messages, options, location, server: () => clone(server) };
}

test('project creation preserves a mixed-case push ID in one atomic write and its link', async () => {
  const app = fixture();
  await app.createProject();
  const pid = projectIds[0];
  assert.deepEqual(app.pushes, [{ path: 'projects', key: pid }]);
  assert.equal(app.updates.length, 1);
  assert.equal(app.updates[0].path, '');
  assert.deepEqual(Object.keys(app.updates[0].patch).sort(), [`projectIndex/${pid}`, `projects/${pid}/config`]);
  assert.equal(app.commits.length, 1);
  const saved = app.server();
  assert.equal(saved.projects[pid].config.name, saved.projectIndex[pid].name);
  assert.equal(saved.projects[pid].config.endHour, 33);
  assert.deepEqual(saved.projects[pid].config.people ?? {}, {});   // 자리만 차지하는 가짜 이름은 만들지 않는다
  assert.equal(Object.keys(saved.projects[pid].config.groups).length, 1);
  assert.deepEqual(saved.projects.ABC123, app.initial.projects.ABC123);
  assert.deepEqual(saved.projectIndex.ABC123, app.initial.projectIndex.ABC123);
  assert.equal(app.location.href, `/Talmood-BandScheduler/?p=${pid}`);
  assert.equal(app.messages.length, 0);
});

test('a rejected creation leaves no partial project and allows a successful retry', async () => {
  const app = fixture();
  app.options.reject = true;
  await app.createProject();
  assert.deepEqual(app.server(), app.initial);
  assert.equal(app.commits.length, 0);
  assert.equal(app.location.href, app.location.pathname);
  assert.equal(app.isCreating(), false);
  assert.equal(app.messages.length, 1);

  app.options.reject = false;
  await app.createProject();
  assert.equal(app.pushes.length, 2);
  assert.equal(app.updates.length, 2);
  assert.equal(app.commits.length, 1);
  assert.equal(app.server().projects[projectIds[0]], undefined);
  assert.equal(app.server().projectIndex[projectIds[0]], undefined);
  assert.ok(app.server().projects[projectIds[1]].config);
  assert.ok(app.server().projectIndex[projectIds[1]]);
  assert.equal(app.location.href, `/Talmood-BandScheduler/?p=${projectIds[1]}`);
});

test('a second creation attempt while saving allocates no additional ID or write', async () => {
  const app = fixture();
  let finish;
  app.options.pending = new Promise(resolve => { finish = resolve; });
  const first = app.createProject();
  assert.equal(app.isCreating(), true);
  await app.createProject();
  assert.equal(app.pushes.length, 1);
  assert.equal(app.updates.length, 1);
  assert.equal(app.commits.length, 0);
  assert.deepEqual(app.server(), app.initial);
  assert.equal(app.location.href, app.location.pathname);

  finish();
  await first;
  assert.equal(app.commits.length, 1);
  assert.deepEqual(Object.keys(app.server().projects).sort(), [projectIds[0], 'ABC123'].sort());
  assert.equal(app.location.href, `/Talmood-BandScheduler/?p=${projectIds[0]}`);
});

test('the new-project button works again on a page the browser revives after going back', async () => {
  const app = fixture();
  await app.createProject(); await app.createProject();
  assert.equal(app.pushes.length, 1, '넘어가는 사이에 또 눌러도 하나만 만든다');
  app.revived({ persisted: false }); await app.createProject(); assert.equal(app.pushes.length, 1);
  app.revived({ persisted: true }); await app.createProject();
  assert.equal(app.pushes.length, 2, '뒤로 돌아온 화면에서는 다시 만들 수 있다');
});
